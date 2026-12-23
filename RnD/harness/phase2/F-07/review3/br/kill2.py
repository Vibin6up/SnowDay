#!/usr/bin/env python3
"""Real Chrome: a tab's process is killed (Page.crash) right after an award / a purchase / a golden snowflake. What is on the disk?"""
import json, os, sys, time
ROOT = os.path.abspath(sys.argv[1]); sys.path.insert(0, ROOT + "/tools")
import shot
shot.ROOT = ROOT
pl = lambda i, coins: {"id": f"p{i}", "name": f"Kid{i}", "grade": 3, "coins": coins, "created": 1}
seed = {"players": [pl(1, 100)], "settings": {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}}
with shot.Browser({"w": 1366, "h": 600, "seed": seed, "outDir": os.path.dirname(os.path.abspath(__file__)) + "/shots"}) as b:
    first = b.call("GET", "/window"); to = lambda h: b.call("POST", "/window", {"handle": h})
    def ready():
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.sync", 180): sys.exit("FAIL: the title did not come")
        b.ev("SD.save.player=SD.save.players[0];1")
    def tab():
        h = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(h); b.call("POST", "/url", {"url": b.url}); ready(); return h
    disk = lambda: b.ev("(p=>({coins:p.coins,owned:p.owned||[],found:(p.townFound||{}).ids||[]}))(JSON.parse(localStorage.getItem('snowDay.v1')).players[0])")
    ready()
    def case(name, prep, act, wait_before=3.0, delay=0.0):
        to(first); b.ev("SD.save.sync();1"); before = disk()
        h = tab(); time.sleep(1)
        if prep: b.ev(prep)
        time.sleep(wait_before)
        # the change and the time it was made, then the crash as soon as the driver can send it
        b.ev(act); t0 = time.time()
        if delay: time.sleep(delay)
        t1 = time.time()
        try: b.call("POST", "/goog/cdp/execute", {"cmd": "Page.crash", "params": {}}, timeout=6)
        except Exception as e: pass
        t2 = time.time()
        try: b.call("DELETE", "/window", timeout=6)
        except Exception: pass
        to(first); time.sleep(2.5); b.ev("SD.save.sync();1"); after = disk()
        print(f"{name}: killed {int((t1 - t0) * 1000)}-{int((t2 - t0) * 1000)} ms after | before {before} | after {after}", flush=True)
    P = "SD.save.addCoins(1);SD.save.flush();new Promise(r=>setTimeout(()=>{%s;r(1)},300))"
    case("B award +7 made 0.3 s after another write, killed at once", None, P % "SD.save.addCoins(7)", 1.0)
    case("B2 same, killed 1.5 s after the award", None, P % "SD.save.addCoins(7)", 1.0, 1.5)
    case("B3 same, killed 2.0 s after the award", None, P % "SD.save.addCoins(7)", 1.0, 2.0)
    case("F purchase (pet:fox 20) 0.3 s after another write, killed at once", None, P % "window.__r=SD.save.buy('pet:fox',20)", 1.0)
    case("G2 golden snowflake 0.3 s after another write, killed at once", None, P % "SD.save.collectOnce('flake1',1)", 1.0)
    case("J end of a game: answer, 0.8 s later +12 coins and the game record; killed at once", None, "SD.save.recordAnswer('add',true,400);new Promise(r=>setTimeout(()=>{SD.save.addCoins(12);SD.save.recordGame('sled',5,{type:'session',stars:1,maxStars:3});r(1)},800))", 3.0)
    case("J2 same, killed 1.0 s after the award", None, "SD.save.recordAnswer('add',true,400);new Promise(r=>setTimeout(()=>{SD.save.addCoins(12);SD.save.recordGame('sled',5,{type:'session',stars:1,maxStars:3});r(1)},800))", 3.0, 1.0)
    case("H hidden tab: award 0.3 s after a write, killed 9 s after the award", "Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});1", P % "SD.save.addCoins(7)", 1.0, 9.0)
