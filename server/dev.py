#!/usr/bin/env python3
"""Run Snow Day's server side on this computer: a private database, the PHP web server and the dashboard.

Usage:  python3 server/dev.py up         start everything (makes the database the first time)
        python3 server/dev.py seed       load the fake school (extra options go to bin/seed.php)
        python3 server/dev.py seed-reports   after "seed": add two classes with 8 weeks of play for the report pages
        python3 server/dev.py check      ask each part whether it works
        python3 server/dev.py status     what is running, and where
        python3 server/dev.py sql        open a database prompt (or pipe SQL in)
        python3 server/dev.py migrate    apply new files in server/migrations/
        python3 server/dev.py reset      empty the database, migrate, load the fake school
        python3 server/dev.py down       stop everything

Needs php (pdo_mysql, mbstring) and MariaDB's programs. No sudo: the database runs as you, on its own port, and never
touches the system's MariaDB service.

Two checkouts at once: give each its own copy with SNOWDAY_DEV_NAME=p04 python3 server/dev.py up. The default copy
uses ports 8080 and 3307; a named copy picks free ports the first time and keeps them.

Where things are:
  ~/.local/share/snowday-dev/<name>/   config.php with random local passwords, state, logs
  /var/tmp/snowday-dev-<uid>/<name>/   the database files. Not in the home folder, because Ubuntu's AppArmor profile
                                       for mariadbd refuses it there and allows your own files under /var/tmp.
                                       SNOWDAY_DEV_DB_DIR moves them. Never use the project drive (NTFS).
"""
import json, os, pwd, re, secrets, shutil, socket, stat, subprocess, sys, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = os.environ.get("SNOWDAY_DEV_NAME", "default")
if not re.fullmatch(r"[a-z0-9-]{1,20}", NAME): sys.exit("SNOWDAY_DEV_NAME: use a-z, 0-9 and -, at most 20")
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
DB_TOP = os.environ.get("SNOWDAY_DEV_DB_DIR", f"/var/tmp/snowday-dev-{os.getuid()}")
DB = os.path.join(DB_TOP, NAME)
DATA, SOCK, DB_LOG = os.path.join(DB, "data"), os.path.join(DB, "db.sock"), os.path.join(DB, "db.log")
STATE, CONFIG = os.path.join(HOME, "state.json"), os.path.join(HOME, "config.php")
DBNAME = "snowday_local"
# The database lets in the system user who made it. $USER can be missing (cron, containers), so ask the system.
ME = pwd.getpwuid(os.getuid()).pw_name
LOGIN = ["--no-defaults", f"--socket={SOCK}", f"--user={ME}"]

def private_dir(path):
    """Make a folder only this user can open. /var/tmp is shared, so a folder someone else put there is refused."""
    os.makedirs(path, mode=0o700, exist_ok=True)
    st = os.lstat(path)
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid(): sys.exit(f"{path} is not your own folder; stopping.")
    os.chmod(path, 0o700)

def write_private(path, text):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh: fh.write(text)

def port_free(port):
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try: s.bind(("127.0.0.1", port)); return True
        except OSError: return False

def any_port():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]

def load_state():
    try:
        with open(STATE, encoding="utf-8") as fh: return json.load(fh)
    except FileNotFoundError: return None

def save_state(st): write_private(STATE, json.dumps(st, indent=1))

def need_state():
    st = load_state()
    if not st: sys.exit("Nothing here yet. Run: python3 server/dev.py up")
    return st

# ---------- database ----------
def admin(sql, db=None):
    """Run SQL as the database's admin. The socket only lets in the user who made the database, so no password."""
    r = subprocess.run(["mariadb", *LOGIN, "-N", "-B", *([db] if db else [])],
                       input=sql, capture_output=True, text=True)
    if r.returncode: sys.exit("database: " + r.stderr.strip())
    return r.stdout.strip()

def db_up():
    """Can we log in and run SQL? ("mariadb-admin ping" says yes even when the login is refused.)"""
    if not os.path.exists(SOCK): return False
    return subprocess.run(["mariadb", *LOGIN, "-e", "SELECT 1"], capture_output=True).returncode == 0

def db_process():
    """The process id of the server using our data folder, whether or not it answers; None when there is none."""
    for line in subprocess.run(["ps", "-ww", "-eo", "pid=,args="], capture_output=True, text=True).stdout.splitlines():
        pid, _, args = line.strip().partition(" ")
        if "mariadbd" in args and f"--datadir={DATA} " in args + " ": return int(pid)
    return None

def start_db(st):
    """Start the database unless it runs already. True when this call started it."""
    if db_up(): return False
    stuck = db_process()
    if stuck: sys.exit(f"A database (process {stuck}) is using {DATA} but does not let us in. See {DB_LOG}")
    if not port_free(st["db_port"]): sys.exit(f"Port {st['db_port']} is in use by another program. Try SNOWDAY_DEV_NAME=<name>.")
    private_dir(DB_TOP); private_dir(DB)
    ready = os.path.join(DB, "ready")
    if not os.path.exists(ready):
        print("making the database (first time only) ...", flush=True)
        shutil.rmtree(DATA, ignore_errors=True)      # only ever a half-made one, and no server is using it (checked above)
        r = subprocess.run(["mariadb-install-db", "--no-defaults", f"--datadir={DATA}", "--skip-test-db",
                            "--auth-root-authentication-method=socket", f"--auth-root-socket-user={ME}"],
                           capture_output=True, text=True)
        if r.returncode: sys.exit("mariadb-install-db failed:\n" + r.stdout[-1500:] + r.stderr[-1500:])
    # Systems tidy /var/tmp by age; fresh dates keep a database that is in use from losing old files.
    for base, _, files in os.walk(DATA):
        for f in files: os.utime(os.path.join(base, f))
    server = shutil.which("mariadbd") or "/usr/sbin/mariadbd"
    proc = subprocess.Popen([server, "--no-defaults", f"--datadir={DATA}", f"--socket={SOCK}", f"--port={st['db_port']}",
                      "--bind-address=127.0.0.1", "--skip-name-resolve", f"--pid-file={DB}/db.pid", f"--log-error={DB_LOG}",
                      "--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci",
                      "--default-time-zone=+00:00", "--innodb-buffer-pool-size=64M", "--max-connections=50"],
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True, cwd=DB)
    for _ in range(120):
        if db_up():
            open(ready, "w").close()     # only now is it known to be usable
            return True
        if proc.poll() is not None: sys.exit(f"The database stopped by itself. See {DB_LOG}\nTo begin again, delete {DB}")
        time.sleep(0.25)
    ask_db_to_stop()
    sys.exit(f"The database did not answer within 30 s. See {DB_LOG}")

def make_users(st):
    """The same two users as the real host: one that only reads and writes rows, one that may change tables."""
    sql = f"CREATE DATABASE IF NOT EXISTS {DBNAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n"
    for user, rights in (("snowday_app", "SELECT, INSERT, UPDATE, DELETE"), ("snowday_migrate", "ALL PRIVILEGES")):
        who = f"'{user}'@'127.0.0.1'"
        sql += (f"CREATE USER IF NOT EXISTS {who}; ALTER USER {who} IDENTIFIED BY '{st['passwords'][user]}';\n"
                f"GRANT {rights} ON {DBNAME}.* TO {who};\n")
    admin(sql)

def ask_db_to_stop():
    """Returns "" once the server is gone, else what went wrong. Asked over the socket, not with a signal: AppArmor can
    refuse signals to mariadbd."""
    pid = db_process()
    if not pid: return ""
    r = subprocess.run(["mariadb-admin", *LOGIN, "shutdown"], capture_output=True, text=True)
    if r.returncode: return f"the database (process {pid}) would not stop: {r.stderr.strip()}"
    for _ in range(120):
        if not db_process(): return ""
        time.sleep(0.25)
    return f"the database (process {pid}) is still stopping after 30 s. See {DB_LOG}"

def stop_db():
    if not db_process(): return False
    wrong = ask_db_to_stop()
    if wrong: sys.exit(wrong)
    return True

# ---------- config, PHP, web server ----------
def write_config(st):
    """Made from config.example.php on every start, so a new setting there reaches this copy too."""
    mine = {"env": "local",
            "db": {"dsn": f"mysql:host=127.0.0.1;port={st['db_port']};dbname={DBNAME};charset=utf8mb4",
                   "user": "snowday_app", "password": st["passwords"]["snowday_app"],
                   "migrate_user": "snowday_migrate", "migrate_password": st["passwords"]["snowday_migrate"]},
            **st["keys"], "cookie": {"secure": False}}
    code = ('$c = array_replace_recursive(require $argv[1], json_decode(stream_get_contents(STDIN), true));'
            'echo "<?php\\n// Written by server/dev.py. Local passwords only.\\nreturn " . var_export($c, true) . ";\\n";')
    r = subprocess.run(["php", "-r", code, "--", os.path.join(ROOT, "server", "config.example.php")],
                       input=json.dumps(mine), capture_output=True, text=True)
    if r.returncode: sys.exit("could not write the local config: " + r.stdout + r.stderr)
    write_private(CONFIG, r.stdout)

def php(script, *args):
    r = subprocess.run(["php", os.path.join(ROOT, "server", "bin", script), *args], env=dict(os.environ, SNOWDAY_CONFIG=CONFIG))
    if r.returncode: sys.exit(r.returncode)

def migrate():
    php("migrate.php")
    php("guards.php")        # triggers are a step of their own: a host may refuse them, and migrations must not wait

def drop_database():
    admin(f"DROP DATABASE IF EXISTS {DBNAME}; CREATE DATABASE {DBNAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")

def web_pid(st):
    """The web server's process id, but only while that number still belongs to our PHP server."""
    pid = st.get("web_pid")
    if not pid: return None
    args = subprocess.run(["ps", "-o", "args=", "-p", str(pid)], capture_output=True, text=True).stdout
    return pid if f"127.0.0.1:{st['web_port']}" in args and "dev-router.php" in args else None

def fetch(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as r: return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e: return e.code, e.read().decode("utf-8", "replace")
    except OSError as e: return 0, str(e)

def start_web(st):
    if web_pid(st):
        if st.get("web_root") == ROOT: return
        sys.exit(f"This copy is already serving {st['web_root']}.\nStop it there, or use SNOWDAY_DEV_NAME=<name> for a second one.")
    if not port_free(st["web_port"]): sys.exit(f"Port {st['web_port']} is in use by another program. Try SNOWDAY_DEV_NAME=<name>.")
    log = open(os.path.join(HOME, "web.log"), "w")
    p = subprocess.Popen(["php", "-d", "display_errors=0", "-d", "log_errors=1", "-d", f"error_log={HOME}/php-error.log",
                          "-d", "expose_php=0", "-S", f"127.0.0.1:{st['web_port']}", "-t", ROOT, os.path.join(ROOT, "server", "dev-router.php")],
                         env=dict(os.environ, SNOWDAY_CONFIG=CONFIG, PHP_CLI_SERVER_WORKERS="4"),
                         stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True, cwd=ROOT)
    st.update(web_pid=p.pid, web_root=ROOT); save_state(st)
    for _ in range(40):
        if fetch(f"http://127.0.0.1:{st['web_port']}/teach/")[0] == 200: return
        time.sleep(0.25)
    sys.exit(f"The web server did not answer. See {HOME}/web.log")

def strays():
    """Every PHP web server that writes its errors into this copy's folder: those of tests that were killed, and ours when state.json
    has lost its number. Read from /proc, so only on Linux; elsewhere there are none to see."""
    out = []
    for d in os.listdir("/proc") if os.path.isdir("/proc") else []:
        if not d.isdigit(): continue
        try:
            with open(f"/proc/{d}/cmdline", "rb") as fh: args = fh.read().decode("utf-8", "replace").split("\0")
        except OSError: continue
        if "-S" in args and any(a.startswith(f"error_log={HOME}/") for a in args): out.append(int(d))
    return out

def stop_strays():
    """How many were stopped."""
    first = strays()
    for sig in (15, 9):
        for pid in strays():
            try: os.kill(pid, sig)
            except OSError: pass
        for _ in range(20):
            if not strays(): return len(first)
            time.sleep(0.1)
    sys.exit(f"These web servers would not stop: {strays()}")

def stop_web(st):
    pid = web_pid(st)
    if pid:
        os.killpg(pid, 15)       # its own group: PHP's helper processes stop with it
        for _ in range(40):
            if port_free(st["web_port"]): break
            time.sleep(0.25)
        else: sys.exit(f"The web server (process {pid}) is still running.")
    st.pop("web_pid", None); st.pop("web_root", None); save_state(st)
    return bool(pid)

# ---------- commands ----------
def up():
    for tool in ("php", "mariadb", "mariadb-admin", "mariadb-install-db"):
        if not shutil.which(tool): sys.exit(f"{tool} is not installed.")
    if os.getuid() == 0: sys.exit("Run this as a normal user: MariaDB refuses to run as root.")
    private_dir(HOME)
    st = load_state()
    if not st:
        first = NAME == "default"
        st = {"web_port": 8080 if first else any_port(), "db_port": 3307 if first else any_port(),
              "passwords": {u: secrets.token_hex(16) for u in ("snowday_app", "snowday_migrate")},
              "keys": {k: secrets.token_hex(32) for k in ("email_pepper", "ip_pepper", "csrf_key")}}
        save_state(st)
    had_web = web_pid(st)
    started_db = start_db(st)
    try:
        make_users(st); write_config(st); migrate(); start_web(st)
    except BaseException:                # Ctrl+C too: leave nothing behind that this run started
        print("up failed: stopping what it started", file=sys.stderr, flush=True)
        if not had_web: stop_web(st)
        wrong = ask_db_to_stop() if started_db else ""
        if wrong: print(wrong, file=sys.stderr)
        raise
    status()

def status():
    st = need_state()
    base = f"http://localhost:{st['web_port']}"
    web = web_pid(st)
    print(f"database   {'running' if db_up() else 'stopped'}   127.0.0.1:{st['db_port']}  ({DB})")
    print(f"web        {'running' if web else 'stopped'}   {base}/" + (f"  from {st['web_root']}" if web else ""))
    if web: print(f"dashboard  {base}/teach/\nhealth     {base}/api/v1/health")

def check():
    st = need_state()
    base = f"http://127.0.0.1:{st['web_port']}"
    bad = 0
    def say(ok, what):
        nonlocal bad
        bad += not ok
        print(("ok    " if ok else "FAIL  ") + what)
    code, body = fetch(base + "/api/v1/health")
    say(code == 200 and json.loads(body).get("ok") is True, f"health answers: {code} {body[:120]}")
    for path, want in (("/", 200), ("/teach/", 200), ("/teach/js/main.js", 200), ("/js/main.js", 200), ("/api/v1/nothing", 404),
                       ("/server/config.example.php", 404), ("/server/catalog.json", 404), ("/.git/config", 404), ("/tools/shot.py", 404),
                       ("/teach/../server/dev.py", 404), ("/teach/%2e%2e/server/dev.py", 404), ("/STATE.md", 404)):
        code = fetch(base + path)[0]
        say(code == want, f"{path} gives {want}" + ("" if code == want else f" (got {code})"))
    try: n = int(admin("SELECT COUNT(*) FROM users WHERE google_sub LIKE 'seed-student-%'", DBNAME)) if admin("SHOW TABLES LIKE 'users'", DBNAME) else 0
    except ValueError: n = 0
    say(n == 150, f"seed data: {n} students" + ("" if n else " (run: python3 server/dev.py seed)"))
    # Asked as the database's admin, who can see triggers; the API reads the recorded word in app_kv instead.
    have_kv = admin("SHOW TABLES LIKE 'app_kv'", DBNAME)
    for guard, names in (("ledger", ("wallet_ledger_no_update", "wallet_ledger_no_delete")), ("class_delete", ("classes_no_orphans",))):
        found = admin("SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema = DATABASE() AND trigger_name IN ('%s')" % "','".join(names), DBNAME)
        noted = admin(f"SELECT v FROM app_kv WHERE k = 'guard.{guard}'", DBNAME) if have_kv else ""
        active = found == str(len(names))
        say(active and noted == "active", f"{guard} guard: {'active' if active else 'missing'}" + ("" if noted == ("active" if active else "missing") else f" (but recorded as {noted or 'nothing'}: run migrate)"))
    sys.exit(1 if bad else 0)

def down():
    st = need_state()
    web = stop_web(st)
    left = stop_strays()             # before the database: they may still ask it
    db = stop_db()
    print(f"web {'stopped' if web else 'was not running'}, database {'stopped' if db else 'was not running'}" + (f", and {left} web server(s) that a test had left behind" if left else ""))

def main():
    cmd, rest = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if cmd == "up": up()
    elif cmd == "down": down()
    elif cmd == "status": status()
    elif cmd in ("seed", "seed-reports", "migrate", "reset", "sql", "check"):
        need_state()
        if not db_up(): sys.exit("The database is not running. Run: python3 server/dev.py up")
        if cmd == "seed": php("seed.php", *rest)
        elif cmd == "seed-reports": php("seed_reports.php", *rest)
        elif cmd == "migrate": migrate()
        elif cmd == "reset": drop_database(); migrate(); php("seed.php", *rest)
        elif cmd == "sql": sys.exit(subprocess.run(["mariadb", *LOGIN, DBNAME, *rest]).returncode)
        else: check()
    else: sys.exit(__doc__)

if __name__ == "__main__":
    main()
