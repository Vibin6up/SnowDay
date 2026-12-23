#!/usr/bin/env python3
"""Real Chrome: one tab runs main's game (old save.js, under /old/), one the new game, same storage."""
import json, os, sys, time
ROOT = os.path.abspath(sys.argv[1]); sys.path.insert(0, ROOT + "/tools")
import shot
shot.ROOT = ROOT
pl = lambda i, coins: {"id": f"p{i}", "name": f"Kid{i}", "grade": 3, "coins": coins, "created": 1}
seed = {"players": [pl(1, 100)], "settings": {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}}
with shot.Browser({"w": 1366, "h": 600, "seed": seed, "outDir": os.path.dirname(os.path.abspath(__file__)) + "/shots"}) as b:
    first = b.call("GET", "/window"); to = lambda h: b.call("POST", "/window", {"handle": h})
    def ready():
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.load", 180): sys.exit("FAIL: the title did not come")
        b.ev("SD.save.player=SD.save.players[0];1")
    def tab(path):
        h = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(h); b.call("POST", "/url", {"url": b.origin + path}); ready(); return h
    disk = lambda: b.ev("(d=>({coins:d.players[0].coins,owned:d.players[0].owned||[],marks:!!d.w}))(JSON.parse(localStorage.getItem('snowDay.v1')))")
    b.call("POST", "/url", {"url": b.origin + "/old/index.html"}); ready(); O = first
    print("old tab: has the new save code?", b.ev("typeof SD.save.sync"), "| new tab:", end=" ")
    N = tab("/index.html"); print(b.ev("typeof SD.save.sync"), flush=True)
    for i in range(10): b.ev("SD.save.addCoins(3);SD.save.flush();1"); time.sleep(.2)
    ok = b.ev("SD.save.buy('pet:fox',80)"); time.sleep(3); print("new tab earned 30 and bought a fox:", ok, disk(), flush=True)
    to(O); b.ev("SD.save.addCoins(2);1"); time.sleep(6); d = disk()
    to(N); live = b.ev("[SD.save.player.coins,SD.save.player.owned]"); note = b.ev("(document.getElementById('saveNotice')||{}).textContent")
    print("old tab earns 2 -> disk", d, "| new tab now", live, "| new tab is told:", note, flush=True)
    b.ev("SD.save.addCoins(1);SD.save.flush();1"); time.sleep(3); print("new tab +1:", disk(), end=" ")
    to(O); b.ev("SD.save.recordAnswer('add',true,300);1"); time.sleep(6); print("| old tab answers one question:", disk(), "(earned in all 133)", flush=True)
