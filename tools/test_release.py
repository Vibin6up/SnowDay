#!/usr/bin/env python3
"""The release tools, start to finish, on this PC: build two releases from tags, put them on a make-believe host, switch, go
back, break an upload, and ask the site for its headers. No network, no real host. Needs git, php, unzip; about a minute.

Usage:  python3 tools/test_release.py              everything but the browser
        python3 tools/test_release.py --browser    also open the game and /teach/ from the make-believe host in Chrome
Exit code 1 when a check fails. The host is played by tools/release/apache_sim.py (read there what that proves)."""
import gzip, http.client, json, os, re, shutil, subprocess, sys, tempfile, threading, time, urllib.parse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools", "release")); sys.path.insert(0, os.path.join(ROOT, "tools"))
import apache_sim
from qa import driver

A, B = "v2027.01.1", "v2027.01.2"
bad = []
def ok(yes, what, more=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"\n        {str(more).strip()[-1500:]}" if more and not yes else ""), flush=True)
    if not driver.check(yes, what): bad.append(what)
    return yes

def run(*cmd, cwd=None, env=None, text=None):
    r = subprocess.run(cmd, cwd=cwd, env={**os.environ, **(env or {})}, input=text, capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr

def get(site, path, gz=True, method="GET", **headers):
    u = urllib.parse.urlsplit(site.url); c = http.client.HTTPConnection(u.hostname, u.port, timeout=30)
    c.request(method, path, headers={"Accept-Encoding": "gzip" if gz else "identity", **{k.replace("_", "-"): v for k, v in headers.items()}})
    r = c.getresponse(); body = r.read(); h = {}
    for k, v in r.getheaders(): h.setdefault(k.lower(), []).append(v)
    c.close(); return r.status, h, body

def folders(web): return sorted(f for f in os.listdir(os.path.join(web, "releases")) if f != "sw-off.js")

def build_of(site):
    s, h, b = get(site, "/", gz=False); m = re.search(rb'snowday-build" content="([^"]+)"', b)
    return m[1].decode() if s == 200 and m else f"answer {s}"

def owner_values(repo):
    """What an owner might type: nothing from the example, and one answer that tries to be code."""
    v = json.load(open(os.path.join(repo, "legal/values.example.json"), encoding="utf-8"))
    v["blanks"] = {k: f"test answer {i}" for i, k in enumerate(v["blanks"])}
    v["blanks"].update(operator_name="Owner <b>&\"' \\1 <script>alert(1)</script>", privacy_email="privacy@snowday.test", licence_words="-")
    for part in ("approved_pages", "approved_words"): v[part] = {k: "2026-12-30" for k in v[part]}
    return v

def legal_pages(repo, tmp):
    """The blanks of the privacy pages, on their own (tools/release/legal_fill.py)."""
    import legal_fill as lf
    legal = os.path.join(repo, "legal"); example = lf.load(lf.EXAMPLE)
    ok(lf.sheet(example=True) == example, "legal/values.example.json has every blank and approval (else: legal_fill.py example)")
    blanks, pages, words = lf.needed(legal)
    ok(set(blanks) == {b[0] for b in lf.BLANKS}, "every name is used on a page", {b[0] for b in lf.BLANKS} ^ set(blanks))
    guide = open(os.path.join(repo, "docs/RELEASE.md"), encoding="utf-8").read()
    ok(all(f"| `{k}` |" in guide for k in blanks), "docs/RELEASE.md explains every blank", [k for k in blanks if f"| `{k}` |" not in guide])
    left = [m for p in pages for m in lf.fill(p, lf.read_page(legal, p), example, example_ok=True)[1]]
    ok(not left, "the example fills every page", left)
    ok(any("made-up" in m for m in lf.fill("privacy.html", lf.read_page(legal, "privacy.html"), example)[1]), "but its made-up answers are refused for a real page")
    mine = owner_values(repo); page = lf.read_page(legal, "privacy.html")
    done, left = lf.fill("privacy.html", page, mine)
    ok(not left and "<script" not in done and "&lt;script&gt;alert(1)&lt;/script&gt;" in done and "\\1 " in done, "an answer cannot bring code onto a page", left)
    plain = lambda s: " ".join(re.sub(r"<[^>]+>", " ", s).split())
    kept = [t for t in (plain(x) for l in lf.BOX.sub("", page).replace(" (draft)", "").split("\n") for x in lf.MARK.split(l)[::3]) if t]
    ok(all(t in plain(done) for t in kept), "every other word of the page is unchanged", [t for t in kept if t not in plain(done)][:3])
    _, left = lf.fill("privacy.html", page.replace("for looking around", "for running the teacher page"), mine)
    ok(len(left) == 1 and "not approved" in left[0], "words changed after the approval need a new one", left)
    try: ok(any("no name yet" in m for m in lf.fill("privacy.html", page.replace("[OPERATOR PHONE]", "[SHOE SIZE]"), mine)[1]), "a blank nobody named stops a release")
    except ValueError as e: ok(False, "a blank nobody named stops a release", e)
    copy = os.path.join(tmp, "final"); shutil.copytree(legal, copy)
    ok(not lf.fill_site(copy, write(os.path.join(tmp, "v.json"), mine)), "the pages of the site are filled")
    code, out = run(sys.executable, os.path.join(copy, "check_legal.py"), "--final"); ok(code == 0, "check_legal.py --final accepts them", out)
    code, out = run(sys.executable, os.path.join(legal, "check_legal.py")); ok(code == 0, "and the pages in the project are untouched drafts", out)
    # the owner's own steps: make the file, keep what is typed, ask what is missing
    tool = [sys.executable, os.path.join(repo, "tools/release/legal_fill.py")]; f = os.path.join(tmp, "desk", "legal-values.json")
    code, out = run(*tool, "start", f); code2, out2 = run(*tool, "check", f); ok(code == 0 and code2 == 1 and "privacy_email is not filled in" in out2, "start makes the file, check lists what is missing", out + out2)
    v = json.load(open(f, encoding="utf-8")); v["blanks"]["state"] = "typed"; del v["blanks"]["operator_name"]; write(f, v); run(*tool, "start", f); v = json.load(open(f, encoding="utf-8"))
    ok(v["blanks"]["state"] == "typed" and v["blanks"]["operator_name"] == "" and os.stat(f).st_mode & 0o77 == 0, "start again keeps what is typed and adds what is new; only the owner can read the file")
    write(f, mine); code, out = run(*tool, "check", f); ok(code == 0 and "Owner" not in out, "check is content, and prints no answers", out)

def write(path, data):
    with open(path, "w", encoding="utf-8") as fh: json.dump(data, fh)
    return path

def main(tmp):
    # ---------- a copy of the project with two tagged versions. The files as they are now, committed or not. ----------
    repo = os.path.join(tmp, "repo"); os.makedirs(repo)
    names = subprocess.run(["git", "-C", ROOT, "ls-files", "-co", "--exclude-standard", "-z"], capture_output=True, check=True).stdout.decode().split("\0")
    for f in names:
        if f and not f.startswith(("RnD/", "shots/", "docs/history/")) and os.path.isfile(os.path.join(ROOT, f)):
            os.makedirs(os.path.dirname(os.path.join(repo, f)), exist_ok=True); shutil.copy2(os.path.join(ROOT, f), os.path.join(repo, f))
    def git(*a):
        code, out = run("git", *a, cwd=repo, env={"GIT_AUTHOR_NAME": "Test", "GIT_AUTHOR_EMAIL": "test@example.test", "GIT_COMMITTER_NAME": "Test", "GIT_COMMITTER_EMAIL": "test@example.test"})
        if code: raise RuntimeError(out)
        return out
    with open(os.path.join(repo, "server/brand_new.json"), "w") as fh: fh.write("{}\n")   # nobody told the release tools about it
    git("init", "-q"); git("add", "-A", "-f"); git("commit", "-qm", "one")
    legal_pages(repo, tmp)
    script = [sys.executable, os.path.join(repo, "tools/release/release.py")]
    values = os.path.join(tmp, "owner", "legal-values.json"); os.makedirs(os.path.dirname(values))
    with open(values, "w", encoding="utf-8") as fh: json.dump(owner_values(repo), fh)
    maker = [*script, "--legal-values", values]
    code, out = run(*maker); ok(code != 0 and "no version tag" in out, "no release from a commit without a tag", out)
    git("tag", A)
    with open(os.path.join(repo, "js/stray.js"), "w") as fh: fh.write("//\n")
    code, out = run(*maker); ok(code != 0 and "not committed" in out, "no release while a file is not committed", out)
    os.remove(os.path.join(repo, "js/stray.js"))
    with open(os.path.join(repo, "js/stray.log"), "w") as fh: fh.write("ignored by git\n")
    nobody = {"HOME": os.path.join(tmp, "nobody")}   # never this PC's own private file
    code, out = run(*script, env=nobody); ok(code != 0 and "part 2A" in out, "no release without the owner's private file", out)
    code, out = run(*script, "--legal-draft", env=nobody); ok(code != 0 and "practice only" in out, "no draft pages on the real site", out)
    code, out = run(*script, "--practice", env=nobody); ok(code != 0 and "--legal-draft" in out, "practice says how to go on without the file", out)
    code, out = run(*script, "--legal-values", os.path.join(repo, "legal/values.example.json")); ok(code != 0 and "inside a project" in out, "no private file from inside a project folder", out)
    gap = owner_values(repo); gap["blanks"]["operator_phone"] = ""; first = next(iter(gap["approved_words"])); gap["approved_words"][first] = ""
    with open(values + ".gap", "w", encoding="utf-8") as fh: json.dump(gap, fh)
    code, out = run(*script, "--legal-values", values + ".gap")
    ok(code != 0 and 'under "Who runs Snow Day": operator_phone is not filled in' in out and first in out and "Owner <b>" not in out and not os.path.exists(os.path.join(repo, "dist/release", A)),
       "a missing answer and an unapproved paragraph stop the release, with page, heading and name", out)
    code, out = run(*maker); ok(code == 0, f"release {A} is made from its clean tag", out)
    ok("To print for the school: it-sheet.html, school-letter-optional.html" in out and "<mark" not in open(os.path.join(repo, "dist/paper", A, "it-sheet.html")).read(), "the filled sheets for the school lie apart, for printing", out)
    rel = lambda n: os.path.join(repo, "dist/release", n)
    sums = open(os.path.join(rel(A), "SHA256SUMS")).read(); run(*maker)
    ok(open(os.path.join(rel(A), "SHA256SUMS")).read() == sums, "making it again gives exactly the same files")
    with open(os.path.join(repo, "js/main.js"), "a") as fh: fh.write("\n/* version two */\n")
    with open(os.path.join(repo, "server/src/autoload.php"), "a") as fh: fh.write("header('X-Test-Server: two');\n")
    git("commit", "-qam", "two"); git("tag", B)
    code, out = run(*maker); ok(code == 0, f"release {B} is made", out)
    # a word the server has not heard of: saves would lose it, so nothing may be released
    with open(os.path.join(repo, "js/main.js"), "a") as fh: fh.write('void "brandnewthing";\n')
    git("commit", "-qam", "three")
    code, out = run(*maker, "--practice"); ok(code != 0 and "words.json" in out, "no release while server/words.json is out of date", out)
    git("reset", "-q", "--hard", "HEAD~1")
    code, out = run(*script, "--practice", "--packed-models", "--legal-draft", env=nobody); ok(code == 0 and "release p-" in out, "a practice release needs no tag", out)
    P = re.search(r"release (p-\w+)", out)[1]

    # ---------- the make-believe host ----------
    home = os.path.join(tmp, "home"); app = os.path.join(home, "domains/example.test"); web = os.path.join(app, "public_html/game")
    os.makedirs(web); os.makedirs(os.path.join(app, "snowday-private"))
    conf = os.path.join(home, "both.conf")       # one make-believe site for both kinds of release here; "setup" makes the owner's own
    with open(conf, "w") as fh: fh.write(f"WEB={web}\nAPP={app}\n")
    private = os.path.join(app, "snowday-private/config.php")
    # no database answers here: the server's own "short break" reply still carries its headers
    with open(private, "w") as fh:
        fh.write("<?php return ['env' => 'local', 'db' => ['dsn' => 'mysql:host=127.0.0.1;port=1;dbname=none', 'user' => 'nobody', 'password' => 'placeholder', 'migrate_user' => 'nobody', 'migrate_password' => 'placeholder'],"
                 + "".join(f"'{k}' => str_repeat('x', 40)," for k in ("email_pepper", "ip_pepper", "csrf_key")) + "];\n")
    before = open(private).read()
    with open(os.path.join(web, ".htaccess"), "w") as fh: fh.write("# the panel's own line\nOptions -Indexes")   # no line end, as some panels leave it
    env = {"HOME": home, "SNOWDAY_RELEASE_CONF": "", "SNOWDAY_CONFIG": ""}; env["SNOWDAY_RELEASE_CONF"] = conf
    def upload(n):
        to = os.path.join(home, "snowday-uploads", n); shutil.rmtree(to, ignore_errors=True); shutil.copytree(rel(n), to); return to
    def switch(n, *what, **more): return run("sh", os.path.join(home, "snowday-uploads", n, "switch.sh"), *what, env={**env, **more})
    checker = os.path.join(repo, "tools/release/check_site.py")
    def check(site, n, *more): return run(sys.executable, checker, site.url, "--release", rel(n), "--no-api", *more)

    # ---------- the first steps, and two sites in one account ----------
    upload(A); upload(P); own = {"SNOWDAY_RELEASE_CONF": ""}
    code, out = switch(A, "install", **own); ok(code != 0 and "sh switch.sh setup" in out, "before the setup every step says to begin with it", out)
    code, out = switch(P, "setup", "practice.example", **own); ok(code != 0 and "as a website of its own" in out and not os.path.exists(os.path.join(home, "snowday-practice.conf")), "setup wants a folder of the address's own", out)
    for a in ("practice.example", "game.example"): os.makedirs(os.path.join(home, "domains", a, "public_html"))
    keys = []
    for n, a, kind in ((P, "practice.example", "staging"), (A, "game.example", "production")):
        code, out = switch(n, "setup", a, **own); at = os.path.join(home, "domains", a, "snowday-private"); text = open(os.path.join(at, "config.php")).read()
        ok(code == 0 and f"'env' => '{kind}'" in text and f"'https://{a}'" in text and [oct(os.stat(os.path.join(at, f)).st_mode & 0o777) for f in (".", "config.php", "backup.key")] == ["0o700", "0o600", "0o600"], f"setup makes the private folder of the {kind} site, only for this account", out)
        keys += re.findall(r"'([0-9a-f]{64})'", text) + [open(os.path.join(at, "backup.key")).read()]
        code, out = switch(n, "setup", a, **own); ok(code == 0 and open(os.path.join(at, "config.php")).read() == text, "again changes nothing", out)
        code, out = switch(n, "install", **own); code2, out2 = switch(n, "check", **own)
        ok(code == 0 and code2 == 1 and "the database: fill in dsn, user, password, migrate_user, migrate_password" in out2 and '"owner_email"' in out2 and not re.search("[0-9a-f]{64}", out2), "check names what is still blank, and shows no key", out + out2)
        code, out = switch(n, "migrate", **own); ok(code == 1 and "the database was not touched" in out, "with blanks left migrate does not begin", out)
    ok(len(set(keys)) == 8, "every key of both sites is another one")
    with open(os.path.join(home, "snowday-real.conf"), "w") as fh: fh.write(f"WEB={home}/domains/practice.example/public_html\nAPP={home}/domains/practice.example\n")
    code, out = switch(A, "install", **own); ok(code != 0 and "belongs to the practice site already" in out, "a real release in the practice site's folder: refused", out)
    os.remove(os.path.join(home, "snowday-practice.conf")); switch(A, "install", **own)
    code, out = switch(A, "migrate", **own); ok(code != 0 and "belongs to the PRACTICE site" in out, "and also when the note of the other site is gone: the release and the config do not fit", out)
    code, out = switch(A, "live", **own); ok(code != 0 and "Nothing has changed" in out, "nor can it go live there", out)
    shutil.rmtree(os.path.join(home, "domains/practice.example")); shutil.rmtree(os.path.join(home, "domains/game.example")); os.remove(os.path.join(home, "snowday-real.conf"))
    with apache_sim.Site(web, home, env={"SNOWDAY_CONFIG": ""}) as site:
        code, out = switch(A, "live"); ok(code != 0 and "Nothing has changed" in out, "a release that is not installed cannot go live", out)
        code, out = switch(A, "install"); ok(code == 0, "install the first release", out)
        code, out = run("php", os.path.join(repo, "tools/release/data_files_check.php"), os.path.join(app, f"snowday-app-{A}"))
        ok(code == 0, "the server code has every file it opens" + (": " + out.strip() if code == 0 else ""), out)
        have = set(os.listdir(os.path.join(app, f"snowday-app-{A}")))
        ok("brand_new.json" in have, "a new data file in server/ is shipped without being listed", have)
        ok(not have & {"tests", "seed", "dev.py", "dev-router.php", "README.md"}, "the local tools and the fake school are not shipped", have)
        ok(not [f for f in ("bin/seed.php", "bin/seed_reports.php") if os.path.exists(os.path.join(app, f"snowday-app-{A}", f))], "nor the commands that make made-up classes")
        ok(get(site, "/")[0] == 403, "installing shows visitors nothing")
        code, out = check(site, A, "--preview"); ok(code == 0, "check_site --preview passes before the switch", out)
        code, out = switch(A, "live"); ok(code != 0 and "Nothing has changed" in out and "sh switch.sh check" in out, "with a config whose database does not answer it cannot go live", out)
        os.rename(private, private + ".away")     # from here on: a site with the game only. server/tests/gate/setup_check.py has the databases
        code, out = switch(A, "live"); ok(code == 0 and build_of(site) == A, "the first release is live", out)
        ok(open(os.path.join(web, ".htaccess")).read().startswith("# the panel's own line\nOptions -Indexes\n"), "the panel's own lines are kept")
        code, out = check(site, A); ok(code == 0 and "note" not in out, "check_site passes on the live site", out)

        # ---------- headers, looked at here too, not only through check_site ----------
        s, h, _ = get(site, "/"); ok(h["cache-control"] == ["no-cache"] and "content-security-policy-report-only" not in h and len(h["content-security-policy"]) == 1 and "script-src 'self' https://accounts.google.com/gsi/client" in h["content-security-policy"][0], "game page: no-cache, the policy blocks", h)
        s, h, b = get(site, f"/js/main.js?v={A}"); ok(h["cache-control"] == ["public, max-age=31536000, immutable"] and h.get("content-encoding") == ["gzip"], "script: a year, compressed", h)
        s2, h2, b2 = get(site, f"/js/main.js?v={A}", If_None_Match=h["etag"][0]); ok(s2 == 304 and not b2, "asking again gives 304")
        s, h, b = get(site, "/assets/models/hero_cottage.glb"); ok(h.get("content-encoding") == ["gzip"] and gzip.decompress(b)[:4] == b"glTF" and len(b) < 200000, "model: compressed", h)
        s, h, _ = get(site, "/teach/js/main.js"); ok(h["cache-control"] == ["no-cache"] and len(h["content-security-policy"]) == 1 and "content-security-policy-report-only" not in h, "teach: its own headers win", h)
        s, h, b = get(site, "/legal/", gz=False); ok(s == 200 and b"<h1>Privacy policy" in b, "/legal/ opens the privacy policy", s)
        s, h, _ = get(site, "/teach/owner/"); ok(s == 200 and h["cache-control"] == ["no-cache"], "the owner page opens", s)
        s, h, b = get(site, "/legal/privacy.html", gz=False); ok(b"<mark" not in b and b"DRAFT" not in b and b"Owner &lt;b&gt;" in b, "with the owner's answers on it, and nothing yellow")
        ok(s == 200 and "x-frame-options" in h, "the privacy page opens with safe headers", s)
        s, h, b = get(site, "/api/v1/health"); ok(set(h["cache-control"]) == {"no-store"} and set(h["content-security-policy"]) == {"default-src 'none'; frame-ancestors 'none'"} and b[:1] == b"{", "server replies keep their own headers", (s, h, b[:200]))
        ok("x-test-server" not in h, "the first release runs its own server code")
        for path, want in (("/releases/", 403), (f"/releases/{A}/api/v1/health", 404), (f"/%72eleases/{A}/api/v1/health", 404), ("/.git/config", 403), ("/.htaccess", 403), ("/js/", 403), ("/js/nothing.js", 404)):
            s, h, _ = get(site, path); ok(s == want and "immutable" not in str(h.get("cache-control")), f"{path.replace(A, '<release>')} answers {want}", (s, h))

        # ---------- broken uploads ----------
        up = upload(B); z = os.path.join(up, "1-site.zip")
        with open(z, "r+b") as fh: fh.truncate(os.path.getsize(z) // 2)
        code, out = switch(B, "install"); ok(code != 0 and "Nothing has changed" in out and build_of(site) == A, "half an upload is refused, the site stays", out)
        ok(folders(web) == [A], "and leaves nothing behind", folders(web))
        up = upload(B); code, out = switch(B, "install"); ok(code == 0 and build_of(site) == A, "the second release is installed, the first still live", out)
        lost = os.path.join(web, "releases", B, "js/core/town.js"); keep = open(lost, "rb").read(); os.remove(lost)
        code, out = switch(B, "live"); ok(code != 0 and build_of(site) == A, "a release that lost a file cannot go live", out)
        code, out = check(site, B, "--preview"); ok(code != 0 and "town.js" in out, "check_site --preview finds the missing file", out)
        with open(lost, "wb") as fh: fh.write(keep[:-1])
        code, out = switch(B, "live"); ok(code != 0 and build_of(site) == A, "nor one with a cut-off file", out)
        with open(lost, "wb") as fh: fh.write(keep)

        # ---------- switching while visitors come in: every answer is one release or the other ----------
        seen, stop_it = [], threading.Event()
        def visitor():
            while not stop_it.is_set(): seen.append(build_of(site))
        crowd = [threading.Thread(target=visitor) for _ in range(4)]
        for t in crowd: t.start()
        time.sleep(0.3); outs = []
        for what in ("live", "back", "live", "back", "live"): outs.append(switch(B, what)); time.sleep(0.1)
        stop_it.set(); [t.join() for t in crowd]
        ok(all(c == 0 for c, _ in outs) and set(seen) == {A, B}, f"five switches under {len(seen)} visits: always one whole release", (outs, set(seen)))
        ok(build_of(site) == B and get(site, "/api/v1/health")[1].get("x-test-server") == ["two"], "game and server code changed together")
        ok(b"version two" not in get(site, f"/js/main.js?v={A}", gz=False)[2] and b"version two" in get(site, f"/js/main.js?v={B}", gz=False)[2], "a page opened before the switch still gets its own scripts")
        code, out = check(site, B); ok(code == 0, "check_site passes on the second release", out)
        code, out = check(site, A); ok(code != 0, "and notices when another release is live than you think")

        # ---------- going back ----------
        code, out = switch(B, "back"); ok(code == 0 and build_of(site) == A, "back: the first release is live again", out)
        code, out = switch(B, "back"); ok(code != 0 and build_of(site) == A, "back a second time does not go forward to the release you left", out)
        ok("x-test-server" not in get(site, "/api/v1/health")[1], "with its own server code"); code, out = check(site, A); ok(code == 0, "check_site passes after going back", out)
        text = open(os.path.join(web, ".htaccess")).read()   # by hand, as in the panel: one name on one line
        ok(text.count(f"releases/{A}/") == 1, "the live release is named on one line only")
        with open(os.path.join(web, ".htaccess"), "w") as fh: fh.write(text.replace(f"releases/{A}/", f"releases/{B}/"))
        ok(build_of(site) == B, "changing that line by hand switches too")
        with open(os.path.join(app, f"snowday-app-{B}/bin/hello.php"), "w") as fh: fh.write("<?php echo 'job of two ', $argv[1];")
        code, out = run("php", os.path.join(app, "snowday-run.php"), web, "hello", "x"); ok(code == 0 and out == "job of two x", "a scheduled job runs from the live release", out)
        code, _ = run("php", os.path.join(app, "snowday-run.php"), web, "../../x"); ok(code != 0, "and only from its bin folder")
        code, out = run("php", os.path.join(app, "snowday-run.php"), "NAME", "migrate"); ok(code != 0 and '"NAME" is no version' in out and A in out, "the word NAME left in: it says what belongs there", out)
        os.remove(os.path.join(app, f"snowday-app-{B}/bin/hello.php"))

        # ---------- a start without wifi: sw.js is always answered, by the release or by the file that takes the copies away ----------
        retire = lambda: b"registration.unregister()" in get(site, "/sw.js", gz=False)[2]; names = lambda: get(site, "/sw-live.txt", gz=False)[2]
        ok(not retire() and names() == f"snowday {B}\n".encode() and get(site, "/sw.js")[1]["cache-control"] == ["no-cache"], "a release has its worker, and says its name", names())
        old = os.path.join(web, "releases", A)                                     # A becomes a release from before there was a worker
        for f in ("sw.js", "sw-live.txt"): os.remove(os.path.join(old, f))
        sums = open(os.path.join(old, "files.sha256")).read().splitlines(True)
        with open(os.path.join(old, "files.sha256"), "w") as fh: fh.writelines(l for l in sums if l.rstrip("\n").split("  ")[1] not in ("sw.js", "sw-live.txt"))
        code, out = switch(A, "live"); ok(code == 0 and build_of(site) == A and retire() and b"snowday " not in names()[:8], "live, with a release that has none: the host answers with the file that takes the copies away", out)
        code, out = switch(B, "live"); ok(code == 0 and not retire(), "the release that has one: its own again", out)
        code, out = switch(B, "back"); ok(code == 0 and build_of(site) == A and retire() and b"snowday " not in names()[:8], "back to the release from before: the same, by itself", out); switch(B, "live")
        code, out = switch(B, "offline", "off"); ok(code == 0 and "switched off" in out and build_of(site) == B and retire() and b"snowday " not in names()[:8], "offline off: one command, the release stays", out)
        code, out = check(site, B); ok(code == 0 and "note  start without wifi is switched off" in out, "check_site says so and finds no fault", out)
        switch(B, "back"); switch(B, "live"); ok(build_of(site) == B and retire() and "start without wifi: switched off" in switch(B, "status")[1], "it stays off over back and live, and status says it")
        code, out = switch(B, "offline"); ok(code != 0 and retire(), "offline without a word: asks, changes nothing", out)
        code, out = switch(B, "offline", "on"); ok(code == 0 and not retire() and names() == f"snowday {B}\n".encode() and "status" and "switched off" not in switch(B, "status")[1], "offline on", out)
        code, out = check(site, B); ok(code == 0 and "note  start" not in out, "check_site is content", out)

        # ---------- models the host will not compress; tidying ----------
        upload(P); code, out = switch(P, "install"); code2, out2 = switch(P, "live"); ok(code == code2 == 0 and build_of(site) == P, "the practice release goes live", out + out2)
        code, out = check(site, P); ok(code == 0 and "note" not in out, "check_site passes with ready-made compressed models", out)
        s, h, b = get(site, "/legal/privacy.html", gz=False); ok(b"DRAFT: not yet approved." in b and b"<mark>[OPERATOR NAME]" in b, "the practice site shows the draft banner")
        s, h, b = get(site, "/assets/models/hero_cottage.glb", gz=False); ok(b[:4] == b"glTF" and "content-encoding" not in h, "a browser that takes no gzip gets the plain model", h)
        code, out = switch(P, "tidy"); ok(code == 0 and f"would go: {web}/releases/{A}" in out and len(folders(web)) == 3, "tidy first says what would go", out)
        code, out = switch(P, "tidy", "--yes"); left = folders(web); ok(code == 0 and left == sorted([B, P]), "tidy keeps the live and the previous release", (out, left))
        os.rename(private + ".away", private); ok(open(private).read() == before, "the private config was not touched")

    # ---------- hosts that lack something ----------
    with apache_sim.Site(web, home, litespeed=True, env={"SNOWDAY_CONFIG": ""}) as site:
        code, out = check(site, P); ok(code == 0 and "ok    3D models are compressed" in out, "a LiteSpeed-like host: all good with --packed-models", out)
        s, h, _ = get(site, "/api/v1/health"); ok(h["cache-control"] == ["no-store"], "and server replies are still never stored", h)
        os.rename(private, private + ".away"); switch(P, "back"); os.rename(private + ".away", private); code, out = check(site, B); ok(code == 0 and "note  3D models are sent uncompressed" in out, "without it: works, with a note about the models", out)
    for gone, want in (("mod_headers", 200), ("mod_deflate", 200), ("mod_filter", 200), ("mod_mime", 200), ("mod_rewrite", 403)):
        with apache_sim.Site(web, home, [gone]) as site:
            s, h, b = get(site, "/"); s2, _, m = get(site, "/assets/models/hero_cottage.glb")
            ok(s == want and (want != 200 or s2 == 200), f"a host without {gone}: the site {'opens' if want == 200 else 'does not open'}", (s, s2, b[:200]))

    code, out = run(sys.executable, os.path.join(repo, "tools/make_web.py"))
    with apache_sim.Site(os.path.join(repo, "dist/snowday"), home, ["mod_rewrite"]) as site:
        s, h, _ = get(site, "/"); s2, _, _ = get(site, "/js/main.js"); ok(code == 0 and s == s2 == 200, "the emergency copy (dist/snowday-web.zip) opens even without mod_rewrite", (out, s, s2))

    worst = os.path.join(tmp, "worst"); os.makedirs(worst); run("unzip", "-q", os.path.join(rel(B), "4-emergency-guests.zip"), "-d", worst)
    with apache_sim.Site(worst, home, ["mod_rewrite", "mod_headers"]) as site:
        ok(b"url=guests/" in get(site, "/", gz=False)[2] and get(site, "/guests/")[0] == 200 and get(site, "/guests/js/main.js")[0] == 200 and get(site, "/api/v1/bootstrap")[0] == 404 and sorted(os.listdir(worst)) == ["guests", "index.html"], "the emergency copy for guests opens on a host without anything, and holds no server")
    code, out = run(sys.executable, checker, "http://127.0.0.1:1", "--release", rel(B)); ok(code != 0 and "does not answer" in out and "Traceback" not in out, "check_site says in a sentence that nobody answers", out)
    # a test that is killed leaves no web server behind
    p = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools/release/apache_sim.py"), web, "--port", "0"], stdout=subprocess.PIPE, text=True); p.stdout.readline()
    mine = lambda: [d for d in os.listdir("/proc") if d.isdigit() and f"-t\0{web}\0".encode() in (open(f"/proc/{d}/cmdline", "rb").read() if os.path.exists(f"/proc/{d}/cmdline") else b"")]
    had = mine(); p.kill(); p.wait(); t = time.time()
    while mine() and time.time() - t < 10: time.sleep(0.1)
    ok(had and not mine(), "a killed test leaves no web server behind", (had, mine()))

    if "--browser" in sys.argv: browser(web, home, P)

def browser(web, home, practice):
    listen = "document.addEventListener('securitypolicyviolation',function(e){(window.__csp=window.__csp||[]).push(e.violatedDirective+' '+e.blockedURI)})"
    seed = {"players": [{"id": "t", "name": "Ada", "grade": 3, "subject": "both", "coins": 40, "look": {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}}], "settings": {"v": 3, "roamLimit": 0}}
    with apache_sim.Site(web, home, env={"SNOWDAY_CONFIG": ""}) as site:
        with driver.Browser({"w": 1366, "h": 600, "url": site.url + "/", "seed": seed}) as b:
            b.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": listen}); b.call("POST", "/refresh")
            ok(b.wait_for("window.SD && SD.App && SD.App.mode === 'title' && SD.Assets.status().pending.length === 0", 60), "browser: the game starts")
            st = b.ev("SD.Assets.status()"); ok(not st["failed"] and len(st["loaded"]) == 6, "browser: every model loads", st)
            b.ev("document.querySelector('#playerGrid button').click()"); ok(b.wait_for("SD.App.mode === 'hub'", 60), "browser: a player walks into town")
            for g in ("sled", "cocoa", "snowball", "snowman", "fishing", "skating", "studio", "delivery", "bakery"):
                b.ev(f"SD.App.startGame('{g}')"); ok(b.wait_for(f"SD.Games.current()==='{g}'", 40), f"browser: {g} starts"); time.sleep(3)
                b.ev("SD.Games.quit()"); b.wait_for("SD.App.mode === 'hub' && !document.getElementById('fade').classList.contains('on')", 40)
            b.ev("SD.UI.openCreator({kid:SD.App.kid,player:SD.save.player,startTab:'pets',onDone(){},onCancel(){}});0")
            for t in ("Clothes", "Suits", "Rides", "Porch", "Emotes", "Pets"):
                b.ev(f"[].filter.call(document.querySelectorAll('#ctabs .tab'),e=>e.textContent==='{t}').forEach(e=>e.click());0"); time.sleep(.5)
            b.ev("(b=>b&&b.click())(document.querySelector('.pet-name-btn'));0")
            ok(b.wait_for("SD.PET_NAMES", 10), "browser: the list of pet names is fetched under the policy")
            b.ev("(b=>b&&b.click())(document.querySelector('.pn-done'));0")
            b.ev("SD.Q.setLevels({math:'K',ela:'K'});0"); ok(b.wait_for("SD.Q.byId.m0_count", 15), "browser: so are the picture questions")
            b.ev("SD.save.cloud().then(()=>0)"); ok(b.ev("!!SD.Sync"), "browser: and the sync")
            b.expect(r"outside\.example/x\.png", "a picture from elsewhere, which the policy must block"); b.expect(r"(?i)inline script", "a script in the page itself, which the policy must block")
            b.ev("var i=document.createElement('img');i.src='https://outside.example/x.png';document.body.appendChild(i);var s=document.createElement('script');s.textContent='window.__hit=1';document.body.appendChild(s);0"); time.sleep(.5)
            csp = b.ev("window.__csp || []"); ok(b.ev("!window.__hit") and len(csp) == 2, "browser: nine games, the shop and the files fetched later break no rule of the policy; an inline script and an outside picture are blocked", csp); b.errors()
            err = [e for e in b.errors() if "error" in e.lower()]; ok(not err, "browser: no errors", err)
            for f in sorted(f for f in os.listdir(os.path.join(ROOT, "legal")) if f.endswith(".html")):
                s, h, _ = get(site, "/legal/" + f)
                if s != 200: continue                     # some are handed out on paper and not shipped
                b.call("POST", "/url", {"url": site.url + "/legal/" + f}); time.sleep(.6); csp = b.ev("window.__csp || []"); ok("content-security-policy" in h and not csp, f"browser: /legal/{f} breaks no rule", csp)
        with driver.Browser({"w": 1366, "h": 768, "url": site.url + "/legal/privacy.html"}) as b:
            ok(b.ev("document.querySelectorAll('mark,.draft').length") == 0 and "Owner <b>" in b.ev("document.body.innerText"), "browser: the finished privacy page shows the answers as plain words")
            b.call("POST", "/url", {"url": site.url + f"/releases/{practice}/legal/privacy.html"})
            ok("DRAFT: not yet approved." in b.ev("document.querySelector('.draft').innerText"), "browser: the practice copy shows the draft banner")
        with driver.Browser({"w": 1366, "h": 768, "url": site.url + "/teach/?backend=sample"}) as b:
            b.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": listen}); b.call("POST", "/refresh")
            ok(b.wait_for("document.querySelector('#app').innerText.length > 40", 30), "browser: the teacher page draws itself"); time.sleep(1); csp = b.ev("window.__csp || []"); ok(not csp, "browser: and breaks no rule of its own policy", csp)
            b.expect(r"\[request\] 503 .*/api/v1/bootstrap$", "this copy of the site has no server settings")
            b.call("POST", "/url", {"url": site.url + "/teach/owner/"}); time.sleep(2); csp = b.ev("window.__csp || []"); ok(not csp, "browser: nor does the owner page", csp)

def all_of_it():
    with tempfile.TemporaryDirectory(prefix="rel-") as tmp: main(os.path.realpath(tmp))
    print(f"\n{'FAILED: ' + str(len(bad)) if bad else 'ALL RELEASE CHECKS PASSED'}")
    sys.exit(1 if bad else 0)

if __name__ == "__main__": driver.main(all_of_it)
