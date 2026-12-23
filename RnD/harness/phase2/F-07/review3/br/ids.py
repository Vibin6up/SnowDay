#!/usr/bin/env python3
"""Real Chrome: tab ids after reload and after duplicating a tab (window.open copies sessionStorage); back-forward cache."""
import json, os, sys, time, threading, functools, http.server
ROOT = os.path.abspath(sys.argv[1]); sys.path.insert(0, ROOT + "/tools")
import shot
shot.ROOT = ROOT
class H(http.server.SimpleHTTPRequestHandler):   # no "no-store" header: the page may go into the back-forward cache, as on a real host
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split("?")[0] == "/__blank":
            b = b"<!doctype html><title>blank</title>"; self.send_response(200); self.send_header("Content-Type", "text/html"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
O = f"http://127.0.0.1:{srv.server_address[1]}"
pl = lambda i, coins: {"id": f"p{i}", "name": f"Kid{i}", "grade": 3, "coins": coins, "created": 1}
seed = {"players": [pl(1, 0)], "settings": {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}}
with shot.Browser({"w": 1366, "h": 600, "url": O + "/__blank", "outDir": os.path.dirname(os.path.abspath(__file__)) + "/shots"}) as b:
    first = b.call("GET", "/window"); to = lambda h: b.call("POST", "/window", {"handle": h})
    def ready():
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.sync", 180): sys.exit("FAIL: the title did not come")
        b.ev("SD.save.player=SD.save.players[0];1")
    def go(): b.call("POST", "/url", {"url": O + "/index.html"}); ready()
    def tab():
        h = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(h); go(); return h
    disk = lambda: b.ev("(d=>({coins:d.players[0].coins,by:d.w&&d.w.by,seen:d.w&&Object.keys(d.w.seen).length}))(JSON.parse(localStorage.getItem('snowDay.v1')))")
    b.ev("localStorage.clear();localStorage.setItem('snowDay.v1',%s);1" % json.dumps(json.dumps(seed))); go()
    b.ev("sessionStorage.setItem('mark','A');SD.save.addCoins(5);SD.save.flush();1"); d1 = disk()
    go(); b.ev("SD.save.addCoins(1);SD.save.flush();1"); d2 = disk()
    print("PASS" if d1["by"] != d2["by"] and d2["coins"] == 6 else "FAIL", "reload: a new tab id, coins 6:", d1, d2, flush=True)
    hs0 = set(b.call("GET", "/window/handles")); b.ev("window.open(location.href);1"); time.sleep(1)
    new = [h for h in b.call("GET", "/window/handles") if h not in hs0]
    if new:
        to(new[0]); ready(); copied = b.ev("sessionStorage.getItem('mark')"); b.ev("SD.save.addCoins(2);SD.save.flush();1"); d3 = disk()
        to(first); time.sleep(1.5); b.ev("SD.save.addCoins(1);SD.save.flush();1"); time.sleep(3); d4 = disk()
        print("PASS" if d3["by"] not in (d1["by"], d2["by"]) and d4["coins"] == 9 else "FAIL", "duplicated tab (sessionStorage copied: %s): its own id, coins 9:" % copied, d3, d4, flush=True)
    else: print("SKIP duplicate: no window opened")
    # back-forward cache
    B = tab(); to(first); b.ev("SD.save.sync();window.__mem='kept';window.__shows=[];addEventListener('pageshow',e=>window.__shows.push(e.persisted));SD.save.addCoins(3);1")   # +3 not written yet when leaving
    c0 = disk()["coins"]; b.call("POST", "/url", {"url": O + "/__blank"}); time.sleep(1)
    to(B); time.sleep(1); b.ev("SD.save.sync();1"); mid = disk(); b.ev("SD.save.addCoins(10);SD.save.flush();1"); time.sleep(1)
    to(first); b.call("POST", "/back"); time.sleep(2)
    mem = b.ev("window.__mem||null"); shows = b.ev("window.__shows||null")
    if mem != "kept":
        ready(); why = b.ev("JSON.stringify((performance.getEntriesByType('navigation')[0]||{}).notRestoredReasons||null)")
        print("back-forward cache NOT used by Chrome for this page (it loaded again):", (why or "")[:500], flush=True)
    live = b.ev("SD.save.player.coins"); b.ev("SD.save.addCoins(1);SD.save.flush();1"); time.sleep(3); end = disk()
    to(B); liveB = b.ev("SD.save.player.coins")
    want = c0 + 3 + 10 + 1
    print("PASS" if end["coins"] == want and liveB == want else "FAIL", f"back-forward: memory kept {mem}, pageshow persisted {shows}; left with +3 unwritten -> disk {mid['coins']} (want {c0 + 3}); other tab +10; back: live {live}; +1 -> disk {end['coins']} want {want}; other tab {liveB}", flush=True)
srv.shutdown()
