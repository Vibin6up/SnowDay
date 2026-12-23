#!/usr/bin/env python3
"""S.load() time and time to title, real Chrome, 30 heavy players, 4x CPU slowdown. loadt.py <root> <label>"""
import json, os, sys, time, statistics as st
ROOT = os.path.abspath(sys.argv[1]); sys.path.insert(0, ROOT + "/tools")
import shot
shot.ROOT = ROOT
sk = {"skill_%d" % i: [30, 40] for i in range(60)}; day = lambda n: "2026-%02d-%02d" % (1 + n // 28, 1 + n % 28)
pl = lambda i, c: {"id": "p%d" % i, "name": "Kid%d" % i, "grade": 3, "coins": c, "created": 1, "stats": {"plays": {"sled": 9}, "best": {}, "skills": sk,
      "daily": {day(n): {"skills": {"skill_%d" % ((n + j) % 60): [4, 5, 30000] for j in range(20)}, "games": 4, "coins": 60} for n in range(70)}},
      "pendingSync": [{"type": "session", "game": "sled", "score": 3, "day": day(1), "t": j + 1, "stars": 1, "maxStars": 5, "secs": 60} for j in range(100)]}
seed = {"players": [pl(i, 100 + i) for i in range(30)], "settings": {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}}
HOOK = "window.SD={};Object.defineProperty(window.SD,'save',{configurable:true,enumerable:true,set(v){const L=v.load;v.load=function(){const t=performance.now();const r=L.apply(this,arguments);window.__loadMs=performance.now()-t;return r};Object.defineProperty(this,'save',{value:v,writable:true,configurable:true,enumerable:true})}});"
with shot.Browser({"w": 1366, "h": 600, "seed": seed, "inject": HOOK, "outDir": os.path.dirname(os.path.abspath(__file__)) + "/shots"}) as b:
    def ready():
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&window.__loadMs!=null", 180): sys.exit("FAIL: the title did not come")
    ready(); b.ev("SD.save.player=SD.save.players[4];SD.save.addCoins(1);SD.save.flush&&SD.save.flush();1"); time.sleep(5)
    kb = b.ev("localStorage.getItem('snowDay.v1').length>>10"); b.cdp("Emulation.setCPUThrottlingRate", {"rate": 4})
    ms = []
    for r in range(9):
        b.call("POST", "/url", {"url": b.url}); ready()
        if r: ms.append(b.ev("window.__loadMs"))
    print(f"{sys.argv[2]}: save {kb} KB; S.load ms at 4x CPU slowdown: median {st.median(ms):.0f} min {min(ms):.0f} max {max(ms):.0f} all {[round(x) for x in ms]}", flush=True)
