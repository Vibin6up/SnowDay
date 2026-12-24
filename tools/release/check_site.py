#!/usr/bin/env python3
"""Ask a running site whether the release on it is whole and is served the right way. Reads only; needs only Python 3.

Usage:  python3 tools/release/check_site.py https://game.example.test --release dist/release/v2027.01.1
        --preview     look at the release in its own folder, BEFORE it is made live (game and pages; not the server)
        --login NAME  for the password-protected practice site; the password is asked for and never shown or stored
                      (or, for the release workflow, read from SNOWDAY_CHECK_PASSWORD)
        --no-api      the server part is not set up yet

Every line says ok, FAIL or note. Exit code 1 when something failed. A "note" costs speed, not safety.
"""
import argparse, base64, getpass, gzip, hashlib, http.client, json, os, re, ssl, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor

YEAR = 31536000
GAME = {"strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff", "x-frame-options": "DENY",
        "referrer-policy": "strict-origin-when-cross-origin", "permissions-policy": "geolocation=()", "cross-origin-opener-policy": "same-origin-allow-popups"}
TEACH = GAME
API = {k: GAME[k] for k in ("strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy")}

class Site:
    def __init__(self, url, login=None):
        u = urllib.parse.urlsplit(url)
        if u.scheme not in ("http", "https") or not u.hostname: sys.exit("check_site: give the whole address, such as https://game.example.test")
        self.u, self.base, self.auth = u, u.path.rstrip("/"), {}
        if login:
            pair = f"{login}:{os.environ.get('SNOWDAY_CHECK_PASSWORD') or getpass.getpass('Password: ')}".encode()
            self.auth = {"Authorization": "Basic " + base64.b64encode(pair).decode()}
    def get(self, path, gz=True, scheme=None, **headers):
        """(status, headers, body as sent). Never follows a redirect."""
        secure = (scheme or self.u.scheme) == "https"
        c = (http.client.HTTPSConnection(self.u.hostname, self.u.port, timeout=60, context=ssl.create_default_context()) if secure
             else http.client.HTTPConnection(self.u.hostname, None if scheme else self.u.port, timeout=60))
        try:
            c.request("GET", self.base + path, headers={"Accept-Encoding": "gzip" if gz else "identity", "User-Agent": "release-check", **self.auth, **{k.replace("_", "-"): v for k, v in headers.items()}})
            r = c.getresponse(); body = r.read()
            h = {}
            for k, v in r.getheaders(): h[k.lower()] = h[k.lower()] + ", " + v if k.lower() in h else v
            return r.status, h, body
        finally: c.close()

def plain(h, body): return gzip.decompress(body) if h.get("content-encoding") == "gzip" else body

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("url"); ap.add_argument("--release", required=True); ap.add_argument("--login")
    ap.add_argument("--preview", action="store_true"); ap.add_argument("--no-api", action="store_true")
    a = ap.parse_args()
    site, bad = Site(a.url, a.login), []
    with open(os.path.join(a.release, "release.json"), encoding="utf-8") as fh: name = json.load(fh)["release"]
    with open(os.path.join(a.release, "site-files.sha256"), encoding="utf-8") as fh: files = dict(reversed(l.rstrip("\n").split("  ", 1)) for l in fh)
    top = f"/releases/{name}" if a.preview else ""
    def ok(yes, what, more=""):
        print(("ok    " if yes else "FAIL  ") + what + (f"  [{more}]" if more and not yes else ""), flush=True)
        if not yes: bad.append(what)
    def note(yes, what, else_): print("ok    " + what if yes else "note  " + else_, flush=True)
    def age(h):
        m = re.search(r"max-age=(\d+)", h.get("cache-control", "")); return int(m[1]) if m else -1
    def has(h, wanted, where):
        missing = [k for k, v in wanted.items() if v not in h.get(k, "")]
        ok(not missing, f"{where}: safe headers", "missing " + ", ".join(missing))

    try: status, h, body = site.get(top + "/")
    except ssl.SSLError as e: sys.exit(f"FAIL  {a.url} has no valid certificate yet ({e.reason}). Panel: SSL. A new one can take an hour.")
    except (OSError, http.client.HTTPException) as e: sys.exit(f"FAIL  {a.url} does not answer ({e}). Is it typed rightly? A new address can take some hours until it works everywhere.")
    if status == 401: sys.exit("FAIL  this address wants a password: add --login YOUR-PRACTICE-LOGIN")
    if status != 200: print(f"FAIL  the first page answers {status}. " + ("Is the release unpacked in the web folder?" if a.preview else "Going back: docs/RELEASE.md")); sys.exit(1)
    page = plain(h, body).decode("utf-8", "replace")
    built = re.search(r'name="snowday-build" content="([^"]*)"', page)
    ok(bool(built) and built[1] == name, f"the page is release {name}", f"it is {built[1] if built else 'something else'}")
    ok("no-cache" in h.get("cache-control", "") and age(h) < 0, "index.html is checked on every visit", h.get("cache-control", "none"))
    has(h, GAME, "game")
    ok("default-src 'self'" in h.get("content-security-policy", ""), "game: content policy blocks (a release made with --report-only-csp must not have accounts on)")

    links = re.findall(r'(?:src|href)="((?:js|css|lib)/[^"]+)"', page)
    ok(len(links) > 30 and all(l.endswith("?v=" + name) for l in links), f"all {len(links)} scripts and styles carry ?v={name}")
    first = {"page": len(body)}
    with ThreadPoolExecutor(6) as pool: got = list(pool.map(lambda l: site.get(f"{top}/{l}"), links))
    first["scripts and styles"] = sum(len(b) for _, _, b in got)
    short = [l for l, (s, h, _) in zip(links, got) if s != 200 or age(h) < YEAR]
    ok(not short, "scripts and styles are kept for a year", ", ".join(short[:3]))
    raw = [l for l, (_, h, _) in zip(links, got) if h.get("content-encoding") != "gzip"]
    ok(not raw, "scripts and styles are compressed", ", ".join(raw[:3]))

    # every file, byte for byte. The host never shows .htaccess, and runs .php: both are judged by what they do.
    names = [f for f in files if not f.endswith(".php") and not f.rsplit("/", 1)[-1].startswith(".")]
    def same(f):
        s, h, b = site.get(f"{top}/{urllib.parse.quote(f)}", gz=f.endswith((".js", ".html", ".css", ".json")))
        if f.endswith(".gz") and h.get("content-encoding") == "gzip": return s == 200 and hashlib.sha256(b).hexdigest() == files[f]
        try: return s == 200 and hashlib.sha256(plain(h, b)).hexdigest() == files[f]
        except (OSError, EOFError): return False
    with ThreadPoolExecutor(6) as pool: wrong = [f for f, y in zip(names, pool.map(same, names)) if not y]
    # Start without wifi switched off (sh switch.sh offline off), or not in this release: these two answer with the file that takes the copies away.
    if not a.preview and "sw.js" in files:
        off = b"registration.unregister()" in plain(*site.get("/sw.js")[1:]); note(not off, "start without wifi is on", "start without wifi is switched off (sh switch.sh offline off). On again: sh switch.sh offline on")
        if off: names = [f for f in names if f not in ("sw.js", "sw-live.txt")]; wrong = [f for f in wrong if f in names]
    ok(not wrong, f"all {len(names)} files arrived whole", f"{len(wrong)} are wrong or missing: " + ", ".join(wrong[:4]))

    models = [f for f in names if f.endswith(".glb")]
    sent = plain_size = 0; packed = whole_year = True
    for f in models:
        s, h, b = site.get(f"{top}/{f}"); sent += len(b); plain_size += len(plain(h, b))
        packed &= h.get("content-encoding") == "gzip"; whole_year &= age(h) >= YEAR
    ok(whole_year, "3D models are kept for a year")
    note(packed, f"3D models are compressed: {sent / 1e6:.2f} MB sent for {plain_size / 1e6:.2f} MB", f"3D models are sent uncompressed ({sent / 1e6:.2f} MB). The game works. Build again with --packed-models: docs/RELEASE.md")
    print(f"      first visit: page {first['page'] / 1e3:.0f} KB, scripts and styles {first['scripts and styles'] / 1e3:.0f} KB, models {sent / 1e3:.0f} KB")
    clip = next(f for f in names if f.endswith(".mp3"))
    s, h, b = site.get(f"{top}/{clip}", gz=False, Range="bytes=100-199")
    note(s == 206 and len(b) == 100, "parts of a sound file can be asked for", f"parts of a sound file cannot be asked for (answer {s}): L-27 must use whole packs")

    s, h, _ = site.get(f"{top}/teach/"); ok(s == 200, "the teacher page opens", str(s)); has(h, TEACH, "teach")
    ok("frame-ancestors 'none'" in h.get("content-security-policy", ""), "teach: content policy blocks")
    s, h, _ = site.get(f"{top}/teach/js/main.js"); ok("no-cache" in h.get("cache-control", "") and age(h) < 0, "teach: scripts are checked on every visit", h.get("cache-control", "none"))
    s, h, _ = site.get(f"{top}/js/no-such-file.js"); ok(s == 404, "a missing file is a 404", str(s))
    note(age(h) < 0, "and nobody remembers that it was missing", "browsers would remember a missing file for a year: never delete single files from a release")

    hidden = ["/.htaccess", "/.git/config", f"/releases/{name}/.htaccess", "/releases/", "/snowday-private/config.php", f"/snowday-app-{name}/src/autoload.php", "/server/src/autoload.php"]
    if a.preview: hidden.remove("/releases/")   # the file that hides this list is what the first switch puts there
    shown = [p for p in hidden if site.get(p)[0] == 200]
    ok(not shown, "private files and folder lists are not shown", ", ".join(shown))
    if a.preview:
        ok(site.get(f"{top}/api/v1/health")[0] == 404, "the server does not answer in the preview folder")
    else:
        s, h, _ = site.get("/teach"); ok(s in (301, 302) and h.get("location", "").endswith("/teach/") and "releases" not in h["location"], "/teach leads to /teach/", f"{s} {h.get('location')}")
        s, h, b = site.get("/api/v1/health"); has(h, API, "server")
        ok("no-store" in h.get("cache-control", ""), "server: replies are never stored", h.get("cache-control", "none"))
        jobs = (json.loads(plain(h, b)).get("jobs") if b[:1] == b"{" else None) or {}
        if not a.no_api and "new" in jobs.values():
            note(False, "", "FIRST RELEASE: the two night jobs have had no night yet. That is expected. Run them once now, on the host:\n"
                 f"        cd ~/snowday-uploads/{name}\n        sh switch.sh jobs")
        if not a.no_api: ok(s == 200, "the server and its database answer", f"{s} {plain(h, b)[:120]!r}")
        if site.u.scheme == "https" and not site.u.port:
            s, h, _ = site.get("/", scheme="http"); ok(s in (301, 302, 307, 308) and h.get("location", "").startswith("https://"), "http:// leads to https://", f"answer {s}: switch on Force HTTPS in the panel")
    print(f"\n{'ALL GOOD' if not bad else str(len(bad)) + ' FAILED'}: {name}{' (preview)' if a.preview else ''}")
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
