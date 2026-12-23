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
        t0 = time.time(); b.ev(act + ";1"); 
        if delay: time.sleep(delay)
        t1 = time.time()
        try: b.call("POST", "/goog/cdp/execute", {"cmd": "Page.crash", "params": {}}, timeout=6)
        except Exception as e: pass
        t2 = time.time()
        try: b.call("DELETE", "/window", timeout=6)
        except Exception: pass
        to(first); time.sleep(2.5); b.ev("SD.save.sync();1"); after = disk()
        print(f"{name}: killed {int((t1 - t0) * 1000)}-{int((t2 - t0) * 1000)} ms after | before {before} | after {after}", flush=True)
    case("A award +7 in a tab that had not written for 3 s", None, "SD.save.addCoins(7)")
    case("B award +7 made 0.3 s after another write, killed at once", None, "SD.save.addCoins(1);SD.save.flush();new Promise(r=>setTimeout(()=>{SD.save.addCoins(7);r()},300))", 1.0)
    case("C same, killed 1.0 s later", None, "SD.save.addCoins(1);SD.save.flush();new Promise(r=>setTimeout(()=>{SD.save.addCoins(7);r()},300))", 1.0, 1.0)
    case("D same, killed 2.3 s later", None, "SD.save.addCoins(1);SD.save.flush();new Promise(r=>setTimeout(()=>{SD.save.addCoins(7);r()},300))", 1.0, 2.3)
    case("E purchase (trail:gold, 20), killed at once", None, "SD.save.buy('trail:gold',20)", 1.0)
    case("F purchase 0.3 s after another write, killed at once", None, "SD.save.addCoins(1);SD.save.flush();new Promise(r=>setTimeout(()=>{window.__r=SD.save.buy('pet:fox',20);r()},300))", 1.0)
    case("G golden snowflake (collectOnce +1), killed at once", None, "SD.save.collectOnce('flake2',1)", 1.0)
    case("H award in a tab that says it is hidden, 0.3 s after a write, killed 5 s later", "Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});1", "SD.save.addCoins(1);SD.save.flush();new Promise(r=>setTimeout(()=>{SD.save.addCoins(7);r()},300))", 1.0, 5.0)
    case("I same, killed 11 s later", "Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});1", "SD.save.addCoins(1);SD.save.flush();new Promise(r=>setTimeout(()=>{SD.save.addCoins(7);r()},300))", 1.0, 11.0)
    case("J end of a game: answer recorded, then +12 coins 0.8 s later, killed 0.5 s after the award", None, "SD.save.recordAnswer('add',true,400);new Promise(r=>setTimeout(()=>{SD.save.addCoins(12);SD.save.recordGame('sled',5,{type:'session',stars:1,maxStars:3});r()},800))", 3.0, 0.5)
