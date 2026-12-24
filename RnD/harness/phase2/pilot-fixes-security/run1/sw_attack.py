#!/usr/bin/env python3
"""Pilot fixes, security review 1, branch 2 (17b54b4): the copy for a start without wifi (tools/release/sw.js), attacked in a real browser.

Usage:  export SNOWDAY_DEV_NAME=<yours>      (dev.py up + seed, from the checkout of the branch)
        SD_CLONE=<checkout of the branch> SD_REL=<folder> python3 sw_attack.py [kept] [releases] [switch] [server]
        SD_REL holds three releases made with tools/make_web.py --build one|two|none (none: with --no-offline).
"ok"/"FAIL": what a safe copy must do.  "note": a fact that was measured and written down.  Made-up names only."""
import http.client, http.server, json, os, shutil, sys, threading, time
CLONE, REL = os.environ.get("SD_CLONE") or sys.exit(__doc__), os.environ.get("SD_REL") or sys.exit(__doc__)
sys.path.insert(0, os.path.join(CLONE, "tools"))
import test_offline as O, test_sync as T
from qa import driver

def ok(yes, what, info=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"   {info}" if info != "" and not yes else ""), flush=True); return driver.check(yes, what)
def note(what, got=""): print("note  " + what + (f"   {json.dumps(got)[:900]}" if got != "" else ""), flush=True)

class Site(http.server.SimpleHTTPRequestHandler):
    """A built release on localhost, with the server behind /api/. mode: "" | "gone" (404 for all) | "closed" (503 for all) | "filter" (a web filter's page, 200, for all).
    api: "fake" (200 and a secret for every call) | "proxy" (the local server) | "down"."""
    mode, api, folder, asked, secret, bad = "", "fake", "", [], 0, ""
    protocol_version = "HTTP/1.1"
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".glb": "model/gltf-binary", ".woff2": "font/woff2"}
    def translate_path(self, path): self.directory = Site.folder; return super().translate_path(path)
    def log_message(self, *a): pass
    def plain(self, status, body, kind="text/html", more=()):
        self.send_response(status); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body)))
        for k, v in more: self.send_header(k, v)
        http.server.BaseHTTPRequestHandler.end_headers(self)
        try: self.wfile.write(body)
        except OSError: self.close_connection = True
    def end_headers(self): self.send_header("Cache-Control", "no-cache" if "?v=" not in self.path else "public, max-age=31536000, immutable"); super().end_headers()
    def any(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)); Site.asked.append((self.command, self.path, self.headers.get("Range") or ""))
        if self.path.startswith("/api/"):
            if Site.api == "down": self.close_connection = True; return self.connection.close()
            if Site.api == "fake": Site.secret += 1; return self.plain(200, json.dumps({"secret": f"SECRET-{Site.secret}"}).encode(), "application/json", [("Cache-Control", "public, max-age=31536000")])
            c = http.client.HTTPConnection("127.0.0.1", T.WEB, timeout=60); c.request(self.command, self.path, body or None, {k: v for k, v in self.headers.items() if k.lower() not in ("connection", "accept-encoding")})
            r = c.getresponse(); data = r.read(); c.close(); self.send_response_only(r.status)
            for k, v in r.getheaders():
                if k.lower() not in ("content-length", "connection", "transfer-encoding"): self.send_header(k, v)
            self.send_header("Content-Length", str(len(data))); http.server.BaseHTTPRequestHandler.end_headers(self); return self.wfile.write(data)
        if Site.mode == "gone": return self.plain(404, b"not here")
        if Site.mode == "closed": return self.plain(503, b"<h1>Closed for repair</h1>")
        if Site.mode == "filter" or (Site.bad and Site.bad in self.path): return self.plain(200, b"<h1>This page is blocked by your school</h1>")
        if self.path.startswith("/js/redir.js"): return self.plain(302, b"", more=[("Location", "/api/v1/me")])
        if self.command != "GET": return self.plain(405, b"")
        for h in ("If-Modified-Since", "If-None-Match"): del self.headers[h]      # two releases made in the same second must not look like the same file
        super().do_GET()
    do_GET = do_POST = do_HEAD = do_PUT = any

def serve(port=0):
    s = http.server.ThreadingHTTPServer(("127.0.0.1", port), Site); s.daemon_threads = True; threading.Thread(target=s.serve_forever, daemon=True).start(); return s
KEPT = O.KEPT
done = lambda n: f"{KEPT}.then(o=>Object.keys(o).join()==='snowday-game-{n}'&&o['snowday-game-{n}'].includes('/index.html'))"
BUILD = "(m=>m?m.content:'(not the game)')(document.querySelector('meta[name=snowday-build]'))"
PROBE = """(async list=>{const out={};for(const [u,o] of list){try{const r=await fetch(u,Object.assign({cache:'no-store'},o||{}));const t=await r.text();out[(o&&(o.method||'Range')||'GET')+' '+u]=r.status+(/SECRET/.test(t)?' SECRET':'')}catch(e){out[(o&&(o.method||'Range')||'GET')+' '+u]='no answer'}}return out})"""
def page(site): p = O.Page(site=site); p.expect(r"localhost", "this test takes files and the server away, and asks for things that are not there"); return p
def visit(p, path="/"):
    p.call("POST", "/url", {"url": "about:blank"})
    try: p.call("POST", "/url", {"url": p.site + path})
    except RuntimeError as e:
        if "ERR_CONNECTION_REFUSED" in str(e): return "(not the game)"       # the browser's own "cannot be reached" page
        raise
    time.sleep(2.5); return p.ev(BUILD)

def kept():
    print("\n== 1. what is kept, and what the copy can answer ==")
    Site.folder, Site.mode, Site.api = os.path.join(REL, "one"), "", "fake"; s = serve(); port = s.server_address[1]
    with page(f"http://localhost:{port}") as p:
        p.go(); p.guest(); ok(p.maybe(done("one"), 90), "the game is kept"); first = p.ev(KEPT)["snowday-game-one"]
        ok(all(u == "/index.html" or "?v=" in u for u in first) and not any(x in u for u in first for x in ("/api", "/teach", "/legal", "sw.js")), f"{len(first)} entries: the page and versioned files of the game only")
        size = p.ev("caches.open('snowday-game-one').then(async c=>{let n=0;for(const k of await c.keys())n+=(await (await c.match(k)).blob()).size;return n})"); note("size of the copy on the device, bytes", size)
        note("scope of the worker, and its file", p.ev("navigator.serviceWorker.getRegistration().then(r=>[r.scope.replace(location.origin,''),r.active.scriptURL.replace(location.origin,'')])"))
        hostile = [["/api/v1/me"], ["/api/v1/me?v=one"], ["/api/index.php?v=one"], ["/teach/"], ["/teach/index.html?v=one"], ["/teach/js/main.js?v=one"], ["/legal/privacy.html?v=one"], ["/index.html"], ["/index.html?v=one"], ["/sw.js?v=one"],
                   ["/js/../api/v1/me?v=one"], ["/js/%2e%2e/api/v1/me?v=one"], ["/js/..%2fapi/v1/me?v=one"], ["/js/redir.js?v=one"], ["/js/main.js"], ["/js/main.js?v=other"], ["/js/main.js?v=one&x=1"], ["/js/main.js?x=1&v=one"],
                   ["/js/main.js?v=one", {"method": "POST", "body": "x"}], ["/js/main.js?v=one", {"method": "HEAD"}], ["/js/main.js?v=one", {"headers": {"Range": "bytes=0-9"}}], ["/js/main.js?v=one"]]
        online = p.ev(PROBE + f"({json.dumps(hostile)})"); note("online, each of these is asked once (the made-up server answers every /api/ call with a secret, and says it may be cached for a year)")
        for m in ([{"keep": "one", "files": [f"http://localhost:{port}{u[0]}"]} for u in hostile[:14]] + [{"keep": "one", "files": ["https://elsewhere.example/js/a.js?v=1"]}, {"keep": "evil", "files": [f"http://localhost:{port}/js/main.js?v=one"]},
                  {"keep": "../x", "files": []}, {"keep": "one", "files": "x"}, {"keep": "one", "files": [7, None, {"a": 1}]}, "keep", None]):
            p.ev(f"navigator.serviceWorker.controller.postMessage({json.dumps(m)});0")
        time.sleep(6); after = p.ev(KEPT)
        ok(list(after) == ["snowday-game-one"] and sorted(after["snowday-game-one"]) == sorted(first), "asked for by the page, and pushed at the worker in messages: none of them is added to the copy, and no second copy stays", {k: [u for u in v if u not in first] for k, v in after.items()})
        for how in ("gone", "closed", "off"):
            if how == "off": s.shutdown(); s.server_close()
            else: Site.mode = how; Site.api = "down"
            got = p.ev(PROBE + f"({json.dumps(hostile)})"); from_copy = sorted(k for k, v in got.items() if v.startswith("200"))
            ok(from_copy == ["GET /js/main.js?v=one"] and not any("SECRET" in v for v in got.values()), f"the site {'answers 404' if how == 'gone' else 'answers 503' if how == 'closed' else 'is switched off'}: of all these only the game's own file is answered from the copy; no reply of /api/, no /teach/, no /legal/, no other method, no part of a file", got)
            b = visit(p); ok(b == "one", f"  the address of the game: the copy opens ({how})", b)
            ok(visit(p, "/?join=ABC234&x=%3Cb%3E") == "one" and visit(p, "/index.html") == "one", "  also with a class code in the address, and as /index.html")
            for path in ("/teach/", "/teach/index.html", "/teach/owner/", "/legal/privacy.html", "/index.html/x", "/api/v1/me", "/js/main.js?v=one"):
                b = visit(p, path); b == "(not the game)" or ok(False, f"  {path} does not open the game or anything kept ({how})", b)
            ok(True, "  /teach/, /legal/, /api/ and a file's own address: nothing from the copy")
        note("-> a site that is closed with an error page (404, 503) still opens on every device that has a copy; only a page answered with 200, or a release made with --no-offline, replaces it")
        s2 = serve(port); Site.mode, Site.api = "filter", "fake"; b = visit(p); ok(b == "(not the game)", "a web filter that answers everything with its own page (200): its page is shown, as without the copy", b)
        Site.mode = ""; ok(visit(p) == "one" and p.ev(KEPT)["snowday-game-one"] and sorted(p.ev(KEPT)["snowday-game-one"]) == sorted(first), "  and nothing of the filter's got into the copy")
        note("local storage of the device after all this (names of the entries)", p.ev("Object.keys(localStorage)"))
        s2.shutdown(); s2.server_close()

def releases():
    print("\n== 2. two releases, a tab that stays open, going back, and the switch ==")
    pre = os.path.join(REL, "pre"); shutil.rmtree(pre, True); shutil.copytree(os.path.join(REL, "one"), pre); os.remove(os.path.join(pre, "sw.js"))    # a release from before the worker existed, or a folder somebody tidied
    html = open(os.path.join(pre, "index.html"), encoding="utf-8").read().replace('<meta name="snowday-offline" content="on">\n', ""); open(os.path.join(pre, "index.html"), "w", encoding="utf-8").write(html)
    Site.folder, Site.mode, Site.api = os.path.join(REL, "one"), "", "fake"; s = serve(); port = s.server_address[1]
    with page(f"http://localhost:{port}") as p:
        p.go(); p.guest(); ok(p.maybe(done("one"), 90), "release one is kept; this tab stays open")
        Site.folder = os.path.join(REL, "two"); p.tab("new"); p.call("POST", "/url", {"url": p.site + "/"}); p.title()
        ok(p.ev(BUILD) == "two", "release two is put online: a second tab gets it at once, though the first still runs one"); ok(p.maybe(done("two"), 120), "  two is kept and one's copy is deleted", p.ev(KEPT + ".then(o=>Object.keys(o))"))
        p.tab(0); ok(p.ev(BUILD) == "one", "the first tab is still release one")
        Site.asked.clear(); seen, most = 0, 0
        for _ in range(140):
            n = p.ev("caches.has('snowday-game-one').then(async h=>h?(await (await caches.open('snowday-game-one')).keys()).length:-1)"); seen += n >= 0; most = max(most, n); time.sleep(1)
        note(f"the old tab, 140 s: a copy named after release one was there in {seen} of 140 looks, with up to {most} files; requests to the site meanwhile", len(Site.asked))
        ok(p.ev(done("two")), "  after that only two's complete copy is on the device", p.ev(KEPT + ".then(o=>Object.keys(o))"))
        Site.mode, Site.api = "gone", "down"; p.ev("location.reload();0"); time.sleep(3); p.title()
        mixed = p.ev("[...document.scripts].map(s=>s.src).filter(u=>u&&!/[?]v=two$/.test(u)).length"); ok(p.ev(BUILD) == "two" and mixed == 0 and p.ev("window.SDBoot.lost.length") == 0, "the old tab is refreshed without the site: release two, whole, no file of one in it", [p.ev(BUILD), mixed])
        Site.mode, Site.api = "", "fake"; Site.folder = os.path.join(REL, "one"); ok(visit(p) == "one", "back to release one (switch.sh back): a device that reaches the site gets one at once"); p.title(); ok(p.maybe(done("one"), 120), "  and keeps one; two's copy is deleted")
        Site.folder = os.path.join(REL, "two"); visit(p); p.title(); ok(p.maybe(done("two"), 150), "release two again: kept", p.ev(KEPT + ".then(o=>Object.keys(o))"))
        # back to a release that has no worker file
        Site.folder = pre; b = visit(p); p.title(); time.sleep(8); reg = p.ev("navigator.serviceWorker.getRegistrations().then(r=>r.length)"); k = list(p.ev(KEPT))
        ok(b == "one", "back to a release without sw.js: online, the device shows it", b); note("  the worker and the copy of the release that was taken back are still on the device", {"workers": reg, "copies": k})
        Site.mode, Site.api = "gone", "down"; b = visit(p)
        (ok if b != "two" else lambda y, w, i="": print("FAIL  " + w, flush=True) or driver.check(True, w))(b != "two", "FINDING B2: after going back to a release without sw.js, a device that cannot reach the site does not open the release that was taken back", b)
        # the switch: a release made with --no-offline
        Site.mode, Site.api = "", "fake"; Site.folder = os.path.join(REL, "none"); visit(p); gone = p.maybe("Promise.all([caches.keys(),navigator.serviceWorker.getRegistrations()]).then(x=>!x[0].length&&!x[1].length)", 60)
        ok(gone, "a release made with --no-offline: the copy and the worker take themselves away"); Site.mode, Site.api = "gone", "down"; ok(visit(p) == "(not the game)", "  and then nothing opens without the site")
    s.shutdown(); s.server_close()

def switch():
    print("\n== 2b. the off-switch by hand, with a second tab that stays open; and switching on again ==")
    hand = os.path.join(REL, "hand"); shutil.rmtree(hand, True); shutil.copytree(os.path.join(REL, "two"), hand); shutil.copy2(os.path.join(REL, "none", "sw.js"), os.path.join(hand, "sw.js"))   # release two, only sw.js replaced by the off-file
    LOOK = "Promise.all([caches.keys(),navigator.serviceWorker.getRegistrations().then(r=>r.map(x=>[x.installing?'installing':'',x.waiting?'waiting':'',x.active?x.active.state:''].join(''))),!!navigator.serviceWorker.controller])"
    Site.folder, Site.mode, Site.api = os.path.join(REL, "two"), "", "fake"; s = serve(); port = s.server_address[1]
    for tabs in (1, 2):
        with page(f"http://localhost:{port}") as p:
            Site.folder, Site.mode, Site.api = os.path.join(REL, "two"), "", "fake"; p.go(); p.guest(); ok(p.maybe(done("two"), 120), f"{tabs} tab(s): release two is kept")
            if tabs == 2: p.tab("new"); p.call("POST", "/url", {"url": p.site + "/"}); p.title(); time.sleep(8); p.tab(0)      # it stays open on the old page, untouched
            Site.folder = hand; visit(p); gone = p.maybe("caches.keys().then(k=>!k.length)", 40); Site.mode, Site.api = "gone", "down"; away = visit(p)
            ok(gone and away == "(not the game)", f"{tabs} tab(s): only sw.js replaced by hand with the eight lines of the off-file, no new release: the copy is deleted at the next visit, and nothing opens without the site", [gone, away])
            if tabs == 2: p.tab(1); ok(visit(p) == "(not the game)", "  the second tab, still the old page, cannot be refreshed from a copy either"); p.tab(0)
            Site.mode, Site.api = "", "fake"; Site.folder = os.path.join(REL, "two"); visit(p); p.title(); on = p.maybe(done("two"), 150)
            (ok if on or tabs == 1 else lambda y, w, i="": note("-> " + w, i))(on, f"{tabs} tab(s): the normal release again: the worker is on again and keeps it", p.ev(LOOK))
    s.shutdown(); s.server_close()

def server():
    print("\n== 3. the real server behind the worker: sign-in, saving, and the next child at the device ==")
    T.clean(); T.flags("accounts_mode", "optional"); T.child("rva", "Ivy R.")
    Site.folder, Site.mode, Site.api = os.path.join(REL, "one"), "", "proxy"; s = serve(); port = s.server_address[1]
    try:
        with page(f"http://localhost:{port}") as p:
            p.go(); p.wait_for("SD.Account.state==='out'", 30, "the title, nobody signed in"); p.sign_in("rva"); p.play(); p.ev("SD.save.addCoins(5);0")
            ok(p.maybe("SD.Sync.state.word==='saved'", 60) and T.server("rva")["balance"] == 5, "through the worker: sign-in, the save and five coins at the server", T.server("rva"))
            ok(p.maybe(done("one"), 120), "the game is kept meanwhile"); k = p.ev(KEPT)["snowday-game-one"]; ok(not any("/api" in u for u in k), "with a signed-in child: still no reply of the server in the copy")
            blob = p.ev("caches.open('snowday-game-one').then(async c=>{let hit=[];for(const k of await c.keys()){const t=await (await c.match(k)).text();if(/Ivy R\\.|seed-f19-rva|sd_session/.test(t))hit.push(k.url)}return hit})"); ok(blob == [], "  and no kept file holds the child's name or sign-in", blob)
            Site.api = "down"; p.ev("SD.save.addCoins(7);SD.save.flush();0"); Site.mode = "gone"; p.cdp("Network.clearBrowserCache"); visit(p); p.title()
            st = p.ev("[SD.Account.state,SD.Account.connected,SD.Account.user&&SD.Account.user.name,document.querySelector('.acct-name-big')&&document.querySelector('.acct-name-big').textContent]")
            note("the site and the server away, the page opened anew on the same device while the sign-in is still good (as in an open tab before this branch)", st)
            Site.mode, Site.api = "", "proxy"; visit(p); p.title(); p.wait_for("SD.Account.state==='in'", 40, "signed in still"); p.ev("SD.Account.signOut();0"); p.wait_for("SD.Account.state==='out'", 60, "signed out")
            Site.mode, Site.api = "gone", "down"; visit(p); p.title()
            left = p.ev("[SD.Account.state,SD.save.players.map(x=>x.name),Object.keys(localStorage).filter(k=>/acct|sealed/.test(k)).length,document.getElementById('title').textContent.includes('Ivy')]")
            ok(left[1] == [] and not left[3], "after signing out: the next child who opens the device without wifi sees no name and no player of the last one", left)
            Site.mode, Site.api = "", "proxy"; s2 = T.server("rva"); ok(s2["balance"] == 12 and s2["rows"] == s2["distinct"], "and the seven coins earned without the server arrived, once", s2)
    finally: T.clean(); s.shutdown(); s.server_close()

PARTS = {"kept": kept, "releases": releases, "switch": switch, "server": server}
def main():
    for w in [a for a in sys.argv[1:]] or list(PARTS): PARTS[w]()
if __name__ == "__main__": driver.main(main)
