#!/usr/bin/env python3
"""Real Chrome tabs sharing one save: many tabs never multiply coins, a golden snowflake pays once, two purchases at once
stay paid for, a removed player's tab goes back to the title, and the notice after an unreadable save.
(tests/tabs.test.mjs covers the same rules without a browser, with more tabs.)

Usage:  python3 tools/test_tabs.py [--tabs 13] [--root DIR]      Exit code 0 = pass, 1 = fail.
"""
import argparse, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot

class OldAndNew(shot.Handler):
    """/old/ is the same game with the save.js from before F-07: what a tab left open over that update runs."""
    def do_GET(self):
        if self.path.startswith("/old/"):
            self.path = self.path[4:]
            if self.path.split("?")[0] == "/js/core/save.js": self.path = "/tests/fixtures/save-before-f07.js"
        super().do_GET()
shot.Handler = OldAndNew

FAILS = []
def ok(name, good, info=""):
    print("PASS" if good else "FAIL", name, info, flush=True)
    if not good: FAILS.append(name)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tabs", type=int, default=13)
    ap.add_argument("--root", default=shot.ROOT)
    a = ap.parse_args(); shot.ROOT = os.path.abspath(a.root)
    pl = lambda i, coins: {"id": f"p{i}", "name": f"Kid{i}", "grade": 3, "coins": coins, "created": 1}
    base = {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}
    save = lambda *p: {"players": list(p), "settings": base}
    with shot.Browser({"w": 1366, "h": 600, "seed": save(pl(1, 0)), "outDir": "test-results/tabs"}) as b:
        first, bad = b.call("GET", "/window"), []
        to = lambda h: b.call("POST", "/window", {"handle": h})
        def ready():
            if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.sync", 90): sys.exit("FAIL: the title did not come")
            b.ev("window.SD_TOWN_TEST={noIntro:true};SD.save.player=SD.save.players[0]||null;1")
        def tab():
            h = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(h); b.call("POST", "/url", {"url": b.url}); ready(); return h
        def errs(): bad.extend(x for x in b.errors() if "PAGE ERROR" in x or "console.error" in x)
        def only():
            for h in b.call("GET", "/window/handles"):
                if h != first: to(h); errs(); b.call("DELETE", "/window")
            to(first); errs()
        def start(d, extra={}):
            only(); b.call("POST", "/url", {"url": b.origin + "/__blank"}); b.ev("localStorage.clear()")
            for k, v in {"snowDay.v1": d if isinstance(d, str) else json.dumps(d), **extra}.items(): b.ev(f"localStorage.setItem({json.dumps(k)},{json.dumps(v)})")
            b.call("POST", "/url", {"url": b.url}); ready()
        disk = lambda: b.ev("JSON.parse(localStorage.getItem('snowDay.v1')).players[0]")
        ready()

        hs = [first] + [tab() for _ in range(a.tabs - 1)]
        for h in hs: to(h); b.ev("SD.save.player=SD.save.players[0];SD.save.addCoins(1)")
        time.sleep(3); c = [disk()["coins"]]; time.sleep(40); c.append(disk()["coins"])
        ok(f"{a.tabs} tabs earn 1 coin each: after 3 s and 43 s", c == [a.tabs] * 2, str(c))

        # clock set back 11 minutes in every tab between two of the first tab's writes, then 11 idle minutes (the clock set on)
        start(save(pl(1, 0))); second = tab()
        shift = lambda ms: [(to(h), b.ev(f"window.__n=window.__n||Date.now.bind(Date);window.__off=(window.__off||0)+({ms});Date.now=()=>window.__n()+window.__off;1")) for h in (first, second)]
        to(first); b.ev("SD.save.addCoins(10);SD.save.flush()"); shift(-660000); to(first); b.ev("SD.save.addCoins(1);SD.save.flush()"); shift(660000)
        to(second); b.ev("SD.save.addCoins(1);SD.save.flush()"); time.sleep(5); c = disk()["coins"]; ok("clock set back between writes: no coin twice", c == 12, str(c))

        start(save(pl(1, 100))); second = tab()
        for h in (first, second): to(h); b.ev("document.querySelector('#playerGrid button').click()"); ok("tab in town", b.wait_for("SD.App.mode==='hub'&&SD.App.kid", 90)); time.sleep(2)
        for h in (first, second):
            to(h); b.ev("SD.App.kid.goal=null;SD.App.kid.root.position.set(-38,SD.App.kid.root.position.y,60);1"); time.sleep(4)
        p = disk(); ok("one golden snowflake, two tabs: paid once", p["coins"] == 101 and p["townFound"]["ids"] == ["flake3"], str((p["coins"], p["townFound"])))

        start(save(pl(1, 100))); second = tab(); at = int(time.time() * 1000) + 3000
        for h, item, slot in ((first, "trail:gold", "trail"), (second, "pet:fox", "pet")):
            to(h); b.ev(f"setTimeout(()=>{{const e={at};while(Date.now()<e);window.__r=SD.save.buy('{item}',80);if(window.__r)SD.save.equipItem('{slot}','{item.split(':')[1]}')}},Math.max(0,{at}-Date.now()-40));1")
        time.sleep(7); p = disk(); ok("two plain purchases in the same instant: one stays", p["coins"] == 20 and len(p["owned"]) == 1, str((p["coins"], p["owned"])))
        told = []
        for h in (first, second): to(h); told.append(b.ev("!!document.getElementById('saveNotice')")); eq = b.ev("SD.save.player.equip"); ok("  only what is owned is on", [f"{k}:{v}" for k, v in eq.items()] == p["owned"], str(eq))
        ok("  one tab is told", sorted(told) == [False, True] and p["equip"] == eq, str(told))
        start(save(pl(1, 100))); second = tab()
        r = []
        for h, item in ((first, "ride:skis"), (second, "pet:fox")): to(h); b.ev(f"SD.save.buyAsync('{item}',80).then(v=>window.__r=v);1")
        time.sleep(2)
        for h in (first, second): to(h); r.append(b.ev("window.__r"))
        ok("buyAsync: second tab is told no", r == [True, False] and disk()["coins"] == 20, str(r))

        start(save(pl(1, 5), pl(2, 5))); second = tab(); to(first); b.ev("SD.save.players=SD.save.players.filter(p=>p.id!=='p1');SD.save.persist(true)")
        to(second); time.sleep(1); t = b.ev("(document.getElementById('saveNotice')||{}).textContent"); b.shot("removed.png"); time.sleep(12)
        ok("removed player: told, then back at the title", "taken off" in (t or "") and b.ev("SD.App.mode==='title'&&!SD.save.player&&SD.save.players.length===1"), str(t))

        good = json.dumps(save(*[pl(i, 100 + i) for i in range(1, 31)]))
        start(good[:-30], {"snowDay.v1.bak": "2026-12-21|" + good}); b.shot("corrupt.png")
        press = lambda w: b.ev("(e=>e?(e.click(),true):false)([...document.querySelectorAll('#saveNotice button')].find(x=>x.textContent.startsWith(%s)))" % json.dumps(w))
        press("Not now"); b.ev("SD.save.players.push(SD.save.normPlayer({name:'New'}));SD.save.persist()"); time.sleep(4)
        b.call("POST", "/url", {"url": b.url}); ready(); time.sleep(9)
        n = b.ev("(v=>JSON.parse(v.slice(v.indexOf('|')+1)).players.length)(localStorage.getItem('snowDay.v1.bak'))")
        press("Start fresh"); b.shot("fresh.png"); asked = b.ev("document.getElementById('saveNotice').textContent"); press("Go back")
        back = press("Bring back"); ok("unreadable save: spare copy kept, offered again, 30 players back", n == 30 and "cannot be undone" in asked and back and b.ev("SD.save.players.length") == 31, f"{n} {asked}")
        # an old-version tab writes over newer coins: put right at once, nothing lost or paid twice
        start(save(pl(1, 100))); to(first); b.call("POST", "/url", {"url": b.origin + "/old/index.html"})
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 90): sys.exit("FAIL: the old version's title did not come")
        b.ev("SD.save.player=SD.save.players[0];1"); old = b.ev("typeof SD.save.sync") == "undefined"; second = tab()
        b.ev("for(let i=0;i<10;i++){SD.save.addCoins(3);SD.save.flush()}SD.save.buy('pet:fox',80)"); time.sleep(1)
        to(first); b.ev("SD.save.addCoins(2);1"); time.sleep(3); p = disk(); to(second); b.ev("SD.save.addCoins(1);SD.save.flush();1"); time.sleep(1)
        to(first); b.ev("SD.save.recordAnswer('add',true,300);1"); time.sleep(3); q = disk()
        ok("old-version tab beside a new one", old and [p["coins"], q["coins"]] == [52, 53] and p["owned"] == q["owned"] == ["pet:fox"], str((p["coins"], q["coins"], q["owned"])))

        # a tab killed in the background (the browser may do that at any time) keeps what was earned
        def kill(h):
            to(h)
            try: b.call("POST", "/goog/cdp/execute", {"cmd": "Page.crash", "params": {}}, timeout=6)
            except Exception: pass
            try: b.call("DELETE", "/window", timeout=6)
            except Exception: pass
            to(first); time.sleep(1)
        start(save(pl(1, 100))); hide = "Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));"
        soon = lambda js, ms: f"new Promise(r=>setTimeout(()=>{{{js};r(1)}},{ms}))"
        h = tab(); b.ev(hide + "SD.save.addCoins(1);" + soon("SD.save.addCoins(7)", 300)); time.sleep(3); kill(h); c1 = disk()["coins"]
        h = tab(); b.ev("SD.save.addCoins(1);SD.save.flush();SD.save.addCoins(7);" + soon(hide, 500)); time.sleep(1); kill(h); c2 = disk()["coins"]
        ok("award in a hidden tab, and award just before the tab is hidden: stored when the tab is killed", [c1, c2] == [108, 116], str([c1, c2]))

        # no room: the shop says so and nothing changes; a newer version's save: the tab asks to be refreshed and never writes
        start(save(pl(1, 100))); r = b.ev("(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};const r=SD.save.buy('pet:fox',80);Storage.prototype.setItem=o;return [r,SD.save.player.coins,document.getElementById('saveNotice').textContent]})()")
        b.shot("notbought.png"); ok("full storage: nothing bought, child told", r[:2] == [False, 100] and "nothing was bought" in r[2], str(r))
        start(save(pl(1, 100))); second = tab(); new = '{"w":{"f":99},"players":"moved"}'; b.ev(f"localStorage.setItem('snowDay.v1',{json.dumps(new)})")
        to(first); time.sleep(1); t = b.ev("SD.save.addCoins(5),SD.save.flush(),(document.getElementById('saveNotice')||{}).textContent"); b.shot("update.png")
        ok("save of a newer version: refresh card, nothing written", "Snow Day was updated" in (t or "") and b.ev("localStorage.getItem('snowDay.v1')") == new, str(t))

        only(); ok("no page or console errors", not bad, str(bad[:3]))
    sys.exit(1 if FAILS else 0)

if __name__ == "__main__": main()
