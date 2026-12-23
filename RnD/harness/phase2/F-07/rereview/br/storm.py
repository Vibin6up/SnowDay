#!/usr/bin/env python3
import json, os, sys, time
ROOT = os.path.abspath(sys.argv[1]); N = int(sys.argv[2]); sys.path.insert(0, ROOT + "/tools")
import shot
shot.ROOT = ROOT
pl = lambda i, coins: {"id": f"p{i}", "name": f"Kid{i}", "grade": 3, "coins": coins, "created": 1}
seed = {"players": [pl(1, 0)], "settings": {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}}
with shot.Browser({"w": 1366, "h": 600, "seed": seed, "outDir": os.path.dirname(os.path.abspath(__file__)) + "/shots"}) as b:
    first = b.call("GET", "/window"); to = lambda h: b.call("POST", "/window", {"handle": h})
    def ready():
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.sync", 120): sys.exit("FAIL: the title did not come")
    def tab():
        h = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(h); b.call("POST", "/url", {"url": b.url}); ready(); return h
    ready(); hs = [first] + [tab() for _ in range(N - 1)]
    for hidden in (False, True):
        at = int(time.time() * 1000) + 3000 + 400 * N
        for i, h in enumerate(hs):
            to(h); real = b.ev("document.hidden")
            b.ev("SD.save.player=SD.save.players[0];window.__w=0;if(!window.__hooked){window.__hooked=1;const st=Storage.prototype.setItem;Storage.prototype.setItem=function(k){if(k==='snowDay.v1')window.__w++;return st.apply(this,arguments)}};1")
            if hidden and i: b.ev("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});1")
            b.ev(f"setTimeout(()=>{{const e={at};while(Date.now()<e);SD.save.addCoins(1)}},Math.max(0,{at}-Date.now()-40));1")
            if i == 0: print("  really hidden per WebDriver tab:", real, flush=True)
        c0 = b.ev("JSON.parse(localStorage.getItem('snowDay.v1')).players[0].coins")
        time.sleep(max(0, at / 1000 - time.time()) + 12)
        w = []
        for h in hs: to(h); w.append(b.ev("window.__w"))
        c = b.ev("JSON.parse(localStorage.getItem('snowDay.v1')).players[0].coins")
        print(f"{N} tabs, {'all but one hidden' if hidden else 'all visible'}, each +1 in the same instant: coins {c0} -> {c} (want +{N}); writes of the save per tab {w}, total {sum(w)}", flush=True)
