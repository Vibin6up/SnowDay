#!/usr/bin/env python3
"""Run Snow Day + live Neighborhood Multiplayer on your home Wi-Fi (local only, zero prod changes).

Starts an isolated local MariaDB, PHP web server (0.0.0.0:8088), and Node binary WS relay (0.0.0.0:8089),
enables accounts_mode=optional, picture_login=on, neighborhoods=live, and mp_snowball=on in this local DB
only, and creates a ready-to-play "Family Snow Street" class (code WNT-246) with 4 picture-login kids.

Usage:
  python3 server/dev_lan.py up [--host IP] [--web-port 8088] [--rt-port 8089] [--db-port 3308]
  python3 server/dev_lan.py status
  python3 server/dev_lan.py down

All keys and passwords are generated randomly at runtime and kept under ~/.local/share/snowday-dev/lan/
(mode 0700/0600, never inside this repository). Stop cleanly with "python3 server/dev_lan.py down".
"""
import argparse, json, os, pwd, secrets, shutil, signal, socket, stat, subprocess, sys, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = "lan"
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
DB_TOP = os.environ.get("SNOWDAY_DEV_DB_DIR", f"/var/tmp/snowday-dev-{os.getuid()}")
DB = os.path.join(DB_TOP, NAME)
DATA, SOCK, DB_LOG = os.path.join(DB, "data"), os.path.join(DB, "db.sock"), os.path.join(DB, "db.log")
STATE, CONFIG = os.path.join(HOME, "state.json"), os.path.join(HOME, "config.php")
DBNAME = "snowday_lan"
ME = pwd.getpwuid(os.getuid()).pw_name
LOGIN = ["--no-defaults", f"--socket={SOCK}", f"--user={ME}"]

FAMILY_CODE = "WNT246"
FAMILY_CODE_SHOW = "WNT-246"
FAMILY_KIDS = [
    ("lanfrost0001", "Frost",  ["snowman", "star", "fox"]),
    ("lanpip000002", "Pip",    ["penguin", "sled", "cookie"]),
    ("lanclover003", "Clover", ["owl", "tree", "cocoa"]),
    ("lanmilo00004", "Milo",   ["mitten", "fish", "gift"]),
]
PIN_LABELS = {"gift": "shovel", "cocoa": "cup of cocoa"}

def private_dir(path):
    os.makedirs(path, mode=0o700, exist_ok=True)
    st = os.lstat(path)
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid():
        sys.exit(f"{path} is not your own folder; stopping.")
    os.chmod(path, 0o700)

def write_private(path, text):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(text)

def detect_lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        # RFC 5737 TEST-NET-1: no packets leave the machine; OS picks the active LAN interface IP.
        s.connect(("192.0.2.1", 80))
        ip = s.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    finally:
        s.close()
    return "127.0.0.1"

def find_node():
    found = shutil.which("node")
    if found:
        return found
    alt = os.path.expanduser("~/.local/bin/node")
    return alt if os.path.isfile(alt) and os.access(alt, os.X_OK) else None

def port_free(port, host="0.0.0.0"):
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False

def load_state():
    try:
        with open(STATE, encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        return None

def save_state(st):
    write_private(STATE, json.dumps(st, indent=1))

def fetch(url):
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except OSError as e:
        return 0, str(e)

def pid_alive_cmd(pid, needle):
    if not pid:
        return False
    r = subprocess.run(["ps", "-o", "args=", "-p", str(pid)], capture_output=True, text=True)
    return r.returncode == 0 and needle in r.stdout

def stop_group(pid, needle, label):
    if not pid_alive_cmd(pid, needle):
        return False
    try:
        os.killpg(pid, signal.SIGTERM)
    except OSError:
        return False
    for _ in range(40):
        if not pid_alive_cmd(pid, needle):
            return True
        time.sleep(0.15)
    try:
        os.killpg(pid, signal.SIGKILL)
    except OSError:
        pass
    for _ in range(20):
        if not pid_alive_cmd(pid, needle):
            return True
        time.sleep(0.1)
    sys.exit(f"{label} (process {pid}) would not stop.")

# ---------- database ----------
def admin(sql, db=None):
    r = subprocess.run(["mariadb", *LOGIN, "-N", "-B", *([db] if db else [])],
                       input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit("database: " + r.stderr.strip())
    return r.stdout.strip()

def db_up():
    if not os.path.exists(SOCK):
        return False
    return subprocess.run(["mariadb", *LOGIN, "-e", "SELECT 1"], capture_output=True).returncode == 0

def db_process():
    for line in subprocess.run(["ps", "-ww", "-eo", "pid=,args="], capture_output=True, text=True).stdout.splitlines():
        pid, _, args = line.strip().partition(" ")
        if "mariadbd" in args and f"--datadir={DATA} " in args + " ":
            return int(pid)
    return None

def start_db(st):
    if db_up():
        return False
    stuck = db_process()
    if stuck:
        sys.exit(f"A database (process {stuck}) is using {DATA} but does not let us in. See {DB_LOG}")
    if not port_free(st["db_port"], "127.0.0.1"):
        sys.exit(f"Database port {st['db_port']} is in use. Pass --db-port <port>.")
    private_dir(DB_TOP)
    private_dir(DB)
    ready = os.path.join(DB, "ready")
    if not os.path.exists(ready):
        print("creating local LAN database (first time only)...", flush=True)
        shutil.rmtree(DATA, ignore_errors=True)
        r = subprocess.run(["mariadb-install-db", "--no-defaults", f"--datadir={DATA}", "--skip-test-db",
                            "--auth-root-authentication-method=socket", f"--auth-root-socket-user={ME}"],
                           capture_output=True, text=True)
        if r.returncode:
            sys.exit("mariadb-install-db failed:\n" + r.stdout[-1500:] + r.stderr[-1500:])
    for base, _, files in os.walk(DATA):
        for f in files:
            os.utime(os.path.join(base, f))
    server = shutil.which("mariadbd") or "/usr/sbin/mariadbd"
    proc = subprocess.Popen(
        [server, "--no-defaults", f"--datadir={DATA}", f"--socket={SOCK}", f"--port={st['db_port']}",
         "--bind-address=127.0.0.1", "--skip-name-resolve", f"--pid-file={DB}/db.pid", f"--log-error={DB_LOG}",
         "--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci",
         "--default-time-zone=+00:00", "--innodb-buffer-pool-size=64M", "--max-connections=50"],
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        start_new_session=True, cwd=DB,
    )
    for _ in range(120):
        if db_up():
            open(ready, "w").close()
            return True
        if proc.poll() is not None:
            sys.exit(f"Database stopped by itself. See {DB_LOG}")
        time.sleep(0.25)
    ask_db_to_stop()
    sys.exit(f"Database did not answer within 30 s. See {DB_LOG}")

def make_users(st):
    sql = f"CREATE DATABASE IF NOT EXISTS {DBNAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n"
    for user, rights in (("snowday_app", "SELECT, INSERT, UPDATE, DELETE"), ("snowday_migrate", "ALL PRIVILEGES")):
        who = f"'{user}'@'127.0.0.1'"
        sql += (f"CREATE USER IF NOT EXISTS {who}; ALTER USER {who} IDENTIFIED BY '{st['passwords'][user]}';\n"
                f"GRANT {rights} ON {DBNAME}.* TO {who};\n")
    admin(sql)

def ask_db_to_stop():
    pid = db_process()
    if not pid:
        return ""
    r = subprocess.run(["mariadb-admin", *LOGIN, "shutdown"], capture_output=True, text=True)
    if r.returncode:
        return f"database (process {pid}) would not stop: {r.stderr.strip()}"
    for _ in range(120):
        if not db_process():
            return ""
        time.sleep(0.25)
    return f"database (process {pid}) is still stopping after 30 s. See {DB_LOG}"

def stop_db():
    if not db_process():
        return False
    wrong = ask_db_to_stop()
    if wrong:
        sys.exit(wrong)
    return True

# ---------- config & seed ----------
def generate_rt_keys():
    code = (
        f"require '{ROOT}/server/src/autoload.php';"
        "$pair = SnowDay\\Rt\\TicketSigner::generateKeypair();"
        "echo json_encode(['private_b64' => base64_encode($pair['secret']),"
        " 'public_spki' => SnowDay\\Rt\\TicketSigner::publicKeySpkiBase64($pair['public'])]);"
    )
    r = subprocess.run(["php", "-r", code], capture_output=True, text=True)
    if r.returncode:
        sys.exit("could not generate Ed25519 keys: " + r.stdout + r.stderr)
    return json.loads(r.stdout)

def allowed_origins(st):
    ip, wp = st["host"], st["web_port"]
    out = [f"http://localhost:{wp}", f"http://127.0.0.1:{wp}"]
    if ip not in ("localhost", "127.0.0.1"):
        out.insert(0, f"http://{ip}:{wp}")
    return out

def write_config(st):
    origins = allowed_origins(st)
    mine = {
        "env": "local",
        "db": {
            "dsn": f"mysql:host=127.0.0.1;port={st['db_port']};dbname={DBNAME};charset=utf8mb4",
            "user": "snowday_app",
            "password": st["passwords"]["snowday_app"],
            "migrate_user": "snowday_migrate",
            "migrate_password": st["passwords"]["snowday_migrate"],
        },
        **st["keys"],
        "cookie": {"secure": False},
        "lan_origins": origins,
        "rt": {
            "url": f"ws://{st['host']}:{st['rt_port']}/ws",
            "internal_url": f"http://127.0.0.1:{st['rt_port']}",
            "kid": "k1",
            "private_key": st["rt_keys"]["private_b64"],
            "hmac_secret": st["rt_hmac_secret"],
            "ttl_s": 60,
        },
    }
    code = (
        "$c = array_replace_recursive(require $argv[1], json_decode(stream_get_contents(STDIN), true));"
        "echo \"<?php\\n// Written by server/dev_lan.py. Local LAN passwords & keys only.\\nreturn \" . var_export($c, true) . \";\\n\";"
    )
    r = subprocess.run(["php", "-r", code, "--", os.path.join(ROOT, "server", "config.example.php")],
                       input=json.dumps(mine), capture_output=True, text=True)
    if r.returncode:
        sys.exit("could not write local LAN config: " + r.stdout + r.stderr)
    write_private(CONFIG, r.stdout)

def php_bin(script, *args):
    r = subprocess.run(["php", os.path.join(ROOT, "server", "bin", script), *args],
                       env=dict(os.environ, SNOWDAY_CONFIG=CONFIG))
    if r.returncode:
        sys.exit(r.returncode)

def seed_family_class():
    kids_json = json.dumps([{"public_id": pid, "name": name, "pins": pins} for pid, name, pins in FAMILY_KIDS])
    php_code = r'''
require $argv[1] . '/server/src/autoload.php';
$root = $argv[1];
$code = $argv[2];
$kids = json_decode(stream_get_contents(STDIN), true, 16, JSON_THROW_ON_ERROR);
$config = SnowDay\Core\PrivateConfig::load($root . '/server', '');
$db = new SnowDay\Core\Db($config);
$now = gmdate('Y-m-d H:i:s');
$today = gmdate('Y-m-d');

$teacher = $db->one("SELECT id FROM users WHERE role = 'teacher' AND approval = 'approved' AND status = 'active' ORDER BY id LIMIT 1");
if (!$teacher) {
    fwrite(STDERR, "No seeded teacher found.\n");
    exit(1);
}
$tid = (int) $teacher['id'];

$cls = $db->one("SELECT id FROM classes WHERE join_code = ?", [$code]);
if (!$cls) {
    $year = (int) gmdate('Y') - ((int) gmdate('n') < 7 ? 1 : 0);
    $db->run(
        "INSERT INTO classes (public_id, owner_user_id, name, grade, join_code, login_mode, domain_lock, tz, school_year, status, created_at, updated_at)
         VALUES (?, ?, 'Family Snow Street', 3, ?, 'both', 'any', 'America/Indiana/Indianapolis', ?, 'active', ?, ?)",
        ['lanfamily001', $tid, $code, $year, $now, $now]
    );
    $cls = $db->one("SELECT id FROM classes WHERE join_code = ?", [$code]);
}
$cid = (int) $cls['id'];
$db->run("UPDATE classes SET login_mode = 'both', status = 'active', updated_at = ? WHERE id = ?", [$now, $cid]);
$db->run("INSERT IGNORE INTO class_staff (class_id, user_id, staff_role, added_by, added_at) VALUES (?, ?, 'owner', ?, ?)", [$cid, $tid, $tid, $now]);
$db->run(
    "INSERT INTO class_settings (class_id, appearance_grade, q_grade_math, q_grade_ela, game_json, updated_by, updated_at)
     VALUES (?, 3, 3, 3, '{}', ?, ?) ON DUPLICATE KEY UPDATE updated_at = VALUES(updated_at)",
    [$cid, $tid, $now]
);
$db->run(
    "INSERT INTO class_pictures (class_id, pin_length, updated_at) VALUES (?, 3, ?)
     ON DUPLICATE KEY UPDATE pin_length = 3, updated_at = VALUES(updated_at)",
    [$cid, $now]
);
SnowDay\Rt\Neighborhoods::ensureDefaultStreet($db, $cid, $now);

// Ensure all 3 rotating street layouts exist so families can try Pine Loop, Aurora Lane, and Maple Crescent right away.
$streetDefs = [
    [1, 1, 'street_1', 8],
    [2, 2, 'street_2', 6],
    [3, 0, 'street_3', 4],
];
foreach ($streetDefs as [$seq, $layoutIdx, $nameKey, $defaultLights]) {
    $st = $db->one("SELECT id, tree_lights FROM neighborhoods WHERE class_id = ? AND seq = ?", [$cid, $seq]);
    if (!$st) {
        $db->run(
            "INSERT INTO neighborhoods (class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at)
             VALUES (?, ?, ?, ?, ?, 20, ?)",
            [$cid, $seq, $layoutIdx, $nameKey, $defaultLights, $now]
        );
    } elseif ((int) $st['tree_lights'] === 0) {
        $db->run("UPDATE neighborhoods SET tree_lights = ? WHERE id = ?", [$defaultLights, (int) $st['id']]);
    }
}

$uidByPublic = [];
foreach ($kids as $k) {
    $u = $db->one("SELECT id FROM users WHERE public_id = ?", [$k['public_id']]);
    if (!$u) {
        $db->run(
            "INSERT INTO users (public_id, google_sub, role, role_source, approval, display_name, status, created_at, last_active_day)
             VALUES (?, NULL, 'student', 'roster', 'none', ?, 'active', ?, ?)",
            [$k['public_id'], $k['name'], $now, $today]
        );
        $u = $db->one("SELECT id FROM users WHERE public_id = ?", [$k['public_id']]);
    }
    $uid = (int) $u['id'];
    $uidByPublic[$k['public_id']] = $uid;
    $db->run("INSERT INTO wallets (user_id, balance, updated_at) VALUES (?, 0, ?) ON DUPLICATE KEY UPDATE updated_at = updated_at", [$uid, $now]);
    $enr = $db->one("SELECT class_id FROM enrollments WHERE class_id = ? AND user_id = ?", [$cid, $uid]);
    if (!$enr) {
        $db->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', ?)", [$cid, $uid, $now]);
    } else {
        $db->run("UPDATE enrollments SET status = 'active' WHERE class_id = ? AND user_id = ?", [$cid, $uid]);
    }
    $sealed = SnowDay\Auth\Pictures::seal($k['pins'], $uid, $config);
    $db->run(
        "INSERT INTO roster_credentials (user_id, pin_pictures, failed_count, locked_until, rotated_at)
         VALUES (?, ?, 0, NULL, ?)
         ON DUPLICATE KEY UPDATE pin_pictures = VALUES(pin_pictures), failed_count = 0, locked_until = NULL, rotated_at = VALUES(rotated_at)",
        [$uid, $sealed, $now]
    );
    SnowDay\Auth\Badges::give($db, $cid, $uid);
}

// Pre-claim 3 welcoming starter houses on Street 1 (Pine Loop) if Street 1 is completely empty.
// Milo stays unclaimed so a live playtest can claim a free lot immediately!
$s1 = $db->one("SELECT id FROM neighborhoods WHERE class_id = ? AND seq = 1", [$cid]);
if ($s1) {
    $s1Id = (int) $s1['id'];
    $hCount = (int) ($db->one("SELECT COUNT(*) AS n FROM houses WHERE neighborhood_id = ?", [$s1Id])['n'] ?? 0);
    if ($hCount === 0) {
        $starters = [
            ['lanfrost0001', 8, 2, '#d95b5b', 'woolhat', 'warm', '[{"n":60,"t":0,"d":0.25},{"n":64,"t":0.25,"d":0.25},{"n":67,"t":0.5,"d":0.35}]'],
            ['lanpip000002', 9, 2, '#4e8cd9', 'candy',   'frost', '[{"n":64,"t":0,"d":0.22},{"n":67,"t":0.22,"d":0.22},{"n":72,"t":0.44,"d":0.38}]'],
            ['lanclover003', 3, 3, '#3c9a68', 'star',    'warm', '[{"n":62,"t":0,"d":0.24},{"n":66,"t":0.24,"d":0.24},{"n":69,"t":0.48,"d":0.34}]'],
        ];
        foreach ($starters as [$pubId, $lotNo, $tier, $colour, $roof, $theme, $jingle]) {
            if (!isset($uidByPublic[$pubId])) continue;
            $db->run(
                "INSERT IGNORE INTO houses (neighborhood_id, lot_no, user_id, tier, colour, roof, theme, porch_json, jingle_json, moved_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, '{\"lights\":true,\"wreath\":true}', ?, ?, ?)",
                [$s1Id, $lotNo, $uidByPublic[$pubId], $tier, $colour, $roof, $theme, $jingle, $now, $now]
            );
        }
    }
}
'''
    r = subprocess.run(["php", "-r", php_code, "--", ROOT, FAMILY_CODE],
                       input=kids_json, env=dict(os.environ, SNOWDAY_CONFIG=CONFIG),
                       capture_output=True, text=True)
    if r.returncode:
        sys.exit("family class seed failed:\n" + r.stdout + r.stderr)

# ---------- servers ----------
def start_relay(st):
    node = find_node()
    if not node:
        sys.exit("node >= 22 is required for the multiplayer relay (not found in PATH or ~/.local/bin).")
    if pid_alive_cmd(st.get("rt_pid"), "server/rt/index.js"):
        return
    if not port_free(st["rt_port"], "0.0.0.0"):
        sys.exit(f"Relay port {st['rt_port']} is in use. Pass --rt-port <port>.")
    log = open(os.path.join(HOME, "rt.log"), "w")
    env = dict(os.environ)
    env.update({
        "RT_HOST": "0.0.0.0",
        "RT_PORT": str(st["rt_port"]),
        "RT_PUBLIC_KEYS_JSON": json.dumps({"k1": st["rt_keys"]["public_spki"]}),
        "RT_HMAC_SECRET": st["rt_hmac_secret"],
        "RT_ALLOWED_ORIGINS": ",".join(allowed_origins(st)),
        "RT_ALLOW_NO_ORIGIN": "0",
    })
    p = subprocess.Popen([node, os.path.join(ROOT, "server", "rt", "index.js")],
                         env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                         start_new_session=True, cwd=ROOT)
    st["rt_pid"] = p.pid
    save_state(st)
    for _ in range(40):
        code, body = fetch(f"http://127.0.0.1:{st['rt_port']}/healthz")
        if code == 200 and '"ok":true' in body.replace(" ", ""):
            return
        if p.poll() is not None:
            sys.exit(f"Relay stopped by itself. See {HOME}/rt.log")
        time.sleep(0.2)
    sys.exit(f"Relay did not answer /healthz. See {HOME}/rt.log")

def start_web(st):
    if pid_alive_cmd(st.get("web_pid"), "dev-router.php"):
        return
    if not port_free(st["web_port"], "0.0.0.0"):
        sys.exit(f"Web port {st['web_port']} is in use. Pass --web-port <port>.")
    log = open(os.path.join(HOME, "web.log"), "w")
    p = subprocess.Popen(
        ["php", "-d", "display_errors=0", "-d", "log_errors=1", "-d", f"error_log={HOME}/php-error.log",
         "-d", "expose_php=0", "-S", f"0.0.0.0:{st['web_port']}", "-t", ROOT,
         os.path.join(ROOT, "server", "dev-router.php")],
        env=dict(os.environ, SNOWDAY_CONFIG=CONFIG, PHP_CLI_SERVER_WORKERS="6"),
        stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True, cwd=ROOT,
    )
    st["web_pid"] = p.pid
    st["web_root"] = ROOT
    save_state(st)
    for _ in range(40):
        if fetch(f"http://127.0.0.1:{st['web_port']}/api/v1/health")[0] == 200:
            return
        if p.poll() is not None:
            sys.exit(f"Web server stopped by itself. See {HOME}/web.log")
        time.sleep(0.2)
    sys.exit(f"Web server did not answer /api/v1/health. See {HOME}/web.log")

def print_summary(st):
    ip, wp, rp = st["host"], st["web_port"], st["rt_port"]
    web_ok = pid_alive_cmd(st.get("web_pid"), "dev-router.php")
    rt_ok = pid_alive_cmd(st.get("rt_pid"), "server/rt/index.js")
    print(f"database   {'running' if db_up() else 'stopped'}   127.0.0.1:{st['db_port']}  ({DB})")
    print(f"relay      {'running' if rt_ok else 'stopped'}   ws://{ip}:{rp}/ws")
    print(f"web        {'running' if web_ok else 'stopped'}   http://{ip}:{wp}/")
    if web_ok and rt_ok:
        print()
        print("Family Snow Street is live on your home Wi-Fi!")
        print(f"  Kids (pilot look):    http://{ip}:{wp}/")
        print(f"  Kids (Pixar 3D kit):  http://{ip}:{wp}/?kit=1")
        print(f"  Teacher dashboard:    http://localhost:{wp}/teach/   (this PC only)")
        print(f"  Class code:           {FAMILY_CODE_SHOW}")
        print("  Picture-login cards:")
        for _, name, pins in FAMILY_KIDS:
            print(f"    - {name:<7}  {' -> '.join(PIN_LABELS.get(p, p) for p in pins)}")
        print()
        print(f"Note: if your PC firewall (e.g. ufw) is active, allow TCP {wp} and {rp} from your home LAN.")
        print("Stop with: python3 server/dev_lan.py down")

# ---------- commands ----------
def cmd_up(args):
    for tool in ("php", "mariadb", "mariadb-admin", "mariadb-install-db"):
        if not shutil.which(tool):
            sys.exit(f"{tool} is not installed.")
    if not find_node():
        sys.exit("node >= 22 is not installed.")
    if os.getuid() == 0:
        sys.exit("Run this as a normal user: MariaDB refuses to run as root.")
    private_dir(HOME)
    st = load_state()
    host = args.host or (st["host"] if st and st.get("host") else detect_lan_ip())
    if not st:
        st = {
            "host": host,
            "web_port": args.web_port if args.web_port is not None else 8088,
            "rt_port": args.rt_port if args.rt_port is not None else 8089,
            "db_port": args.db_port if args.db_port is not None else 3308,
            "passwords": {u: secrets.token_hex(16) for u in ("snowday_app", "snowday_migrate")},
            "keys": {k: secrets.token_hex(32) for k in ("email_pepper", "ip_pepper", "csrf_key")},
            "rt_keys": generate_rt_keys(),
            "rt_hmac_secret": secrets.token_hex(32),
        }
    else:
        st["host"] = host
        if args.web_port is not None:
            st["web_port"] = args.web_port
        if args.rt_port is not None:
            st["rt_port"] = args.rt_port
        if args.db_port is not None:
            st["db_port"] = args.db_port
    save_state(st)

    started_db = start_db(st)
    try:
        make_users(st)
        write_config(st)
        php_bin("migrate.php")
        php_bin("guards.php")
        count = int(admin("SELECT COUNT(*) FROM users", DBNAME) or "0")
        if count == 0:
            print("loading fake school seed data (first time only)...", flush=True)
            php_bin("seed.php")
        for flag, val in (("accounts_mode", "optional"), ("picture_login", "on"), ("neighborhoods", "live"), ("mp_snowball", "on")):
            php_bin("flags.php", flag, val)
        seed_family_class()
        start_relay(st)
        start_web(st)
    except BaseException:
        print("up failed: stopping what it started", file=sys.stderr, flush=True)
        stop_group(st.get("web_pid"), "dev-router.php", "web server")
        stop_group(st.get("rt_pid"), "server/rt/index.js", "relay")
        if started_db:
            wrong = ask_db_to_stop()
            if wrong:
                print(wrong, file=sys.stderr)
        raise
    print_summary(st)

def cmd_status():
    st = load_state()
    if not st:
        sys.exit("Nothing here yet. Run: python3 server/dev_lan.py up")
    print_summary(st)

def cmd_down():
    st = load_state()
    if not st:
        sys.exit("Nothing here yet. Run: python3 server/dev_lan.py up")
    web = stop_group(st.get("web_pid"), "dev-router.php", "web server")
    rt = stop_group(st.get("rt_pid"), "server/rt/index.js", "relay")
    db = stop_db()
    st.pop("web_pid", None)
    st.pop("rt_pid", None)
    st.pop("web_root", None)
    save_state(st)
    print(f"web {'stopped' if web else 'was not running'}, relay {'stopped' if rt else 'was not running'}, database {'stopped' if db else 'was not running'}")

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    up = sub.add_parser("up", help="Start local LAN MariaDB, PHP web server, and Node relay")
    up.add_argument("--host", default=None, help="LAN IP to advertise (default: auto-detect)")
    up.add_argument("--web-port", type=int, default=None, help="HTTP web port (default: 8088)")
    up.add_argument("--rt-port", type=int, default=None, help="WS relay port (default: 8089)")
    up.add_argument("--db-port", type=int, default=None, help="Local MariaDB port (default: 3308)")
    sub.add_parser("status", help="Show running status and kids' URLs/PINs")
    sub.add_parser("down", help="Stop local LAN web server, relay, and database")
    args = ap.parse_args()
    if args.cmd == "up":
        cmd_up(args)
    elif args.cmd == "status":
        cmd_status()
    else:
        cmd_down()

if __name__ == "__main__":
    main()
