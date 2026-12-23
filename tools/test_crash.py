#!/usr/bin/env python3
"""Nothing freezes the picture: a throw in each game, in a timer and in a town updater; the graphics taken away and given back
in town, in the lodge and in a game; a pause nobody ended. Headless Chrome, 1 to 2 minutes.

Usage:  python3 tools/test_crash.py [--root DIR]      Exit code 0 = pass, 1 = fail.
Pictures go to test-results/crash/. Runs on the virtual clock of tools/playbot.py: __turbo = as fast as the computer can.
"""
import argparse, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot
from qa import driver
from PIL import Image, ImageChops

NAME = "Zebulon"
SEED = {"players": [{"id": "crash", "name": NAME, "grade": 3, "subject": "both", "coins": 40}],
        "settings": {"v": 3, "roamLimit": 0, "quality": "high", "sound": False, "music": False}}
FAILS = []
def ok(name, good, info=""):
    print("PASS" if good else "FAIL", name, "" if good else info, flush=True)
    if not driver.check(good, name): FAILS.append(name)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--root", default=""); a = ap.parse_args()
    out = os.path.join(shot.ROOT, "test-results", "crash")
    with driver.Browser({"w": 1366, "h": 600, "seed": SEED, "outDir": out, "root": a.root, "inject": playbot.CLOCK,
                       "args": ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"],
                       "expect": [[r'"game" .*Error: (boom|at once)', "thrown in a game by this test"], [r"Uncaught Error: dropped", "a promise this test drops"],
                                  [r'"updater" Error: updater of', "thrown in a town updater by this test"], [r"Uncaught RangeError: timer 12", "thrown in a timer by this test"],
                                  [r'"draw" Error: draw', "thrown while drawing by this test"], [r"the 3D picture was lost", "taken away by lose() below"]]}) as b:
        ev = b.ev
        def page(js):
            """Run as a script of the page: the browser hides a dropped promise of code that came in through the driver."""
            ev("(s=>{s.textContent=%s;document.head.appendChild(s);s.remove()})(document.createElement('script'))" % json.dumps(js))
        def need(expr, what, secs=60):
            if not b.wait_for(expr, secs): ok(what, False, "did not come: " + json.dumps(ev("SD.Diag.read().slice(-3)"))); sys.exit(1)
        faded = "!document.getElementById('fade').classList.contains('on')"
        town = lambda: need(f"SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&{faded}", "back in town")
        log = lambda: ev("SD.Diag.read()")
        def look():
            """The canvas as the child sees it, without the page's own moving parts."""
            return Image.open(b.shot("last.png")).convert("RGB").crop((300, 150, 1066, 500))
        def moving(what):
            f = ev("SD.E.renderer.info.render.frame"); need(f"SD.E.renderer.info.render.frame>{f}+3", what + ": frames are drawn")
            p, good = look(), False
            for _ in range(12):
                time.sleep(0.3); q = look()
                if ImageChops.difference(p, q).getbbox() and len(q.getcolors(1 << 20) or range(999)) > 200: good = True; break
            ok(what + ": the picture changes and is not blank", good)
        need("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", "the title")
        ev("window.SD_TOWN_TEST={noIntro:true};SD.Diag.clear();document.querySelector('#playerGrid button').click()"); town()
        b.errors()

        # a throw in each game: the round is closed kindly, once, with the coins its answers paid
        games = ev("SD.Games.list().map(g=>g.id)"); ok("nine games", len(games) == 9, str(games))
        ev("""window.__boom='';window.__ends=0;SD.Games.list().forEach(d=>{const enter=d.enter;
              d.enter=c=>{window.__ctx=c;c.every(()=>{if(__boom==='every')throw new TypeError('boom in '+SD.save.player.name)});return enter.call(d,c)};
              d.update=()=>{if(__boom==='update')throw new Error('boom "'+SD.save.player.name+'"')}});
              const f=SD.Games.finish;SD.Games.finish=function(){if(SD.Games.running())__ends++;return f.apply(this,arguments)};0""")
        for i, g in enumerate(games):
            ev(f"SD.Diag.clear();window.__boom='';window.__ends=0;window.__turbo=true;SD.App.startGame('{g}');0")
            need(f"SD.Games.current()==='{g}'&&{faded}", g)
            c0 = ev("SD.save.player.coins"); paid = ev("(q=>__ctx.Q.record(q,true,9000))(SD.Q.next({inWorld:true}))")
            how = "every" if i % 2 else "update"; ev(f"window.__boom='{how}';0")
            need("!SD.Games.running()&&!document.getElementById('results').hidden", g + ": the card", 20)
            card = ev("document.getElementById('resHead').textContent+' / '+document.getElementById('resLines').textContent")
            ev("window.__boom='';document.getElementById('resGo').click()"); town(); ev("window.__turbo=false;0")
            L = [x for x in log() if x["kind"] == "caught"]; s = ev("SD.save.player.pendingSync.slice(-1)[0]")
            coins = ev("SD.save.player.coins"); disk = ev("JSON.parse(localStorage.getItem('snowDay.v1')).players[0].coins")
            ok(f"{g} ({how}): back in town, coins kept", "another game" in card and "keep the coins" in card and paid == 2 and coins == disk == c0 + 2 and s["coins"] == 2 and s["game"] == g, str((card, paid, c0, coins, disk, s)))
            ok(f"{g}: one entry, one ending", len(L) == 1 and L[0]["n"] == 1 and L[0]["game"] == g and L[0]["scene"] == "game" and L[0]["build"] and ev("__ends") == 1 and ev("SD.save.player.haste.open") == 0, str((L, ev("__ends"))))
        moving("after nine broken games")

        # a game that throws at once, and a promise of its own that is dropped, end the same way
        ev("window.__was=SD.Games.get('sled').enter;SD.Games.get('sled').enter=()=>{throw new Error('at once')};SD.App.startGame('sled');0")
        need(f"!document.getElementById('results').hidden&&{faded}", "a game that throws at the start"); ev("document.getElementById('resGo').click()"); town()
        page("SD.Games.get('sled').enter=()=>{const e=new Error('dropped');e.stack='Error: dropped\\n at x (http://h/js/games/sled.js?v=1:5:1)';setTimeout(()=>Promise.reject(e),500)};SD.App.startGame('sled')")
        need("!document.getElementById('results').hidden", "a dropped promise of a game"); ev("document.getElementById('resGo').click();SD.Games.get('sled').enter=__was;0"); town()
        ok("a dropped promise is written down", any(x["kind"] == "promise" and x["at"] == "js/games/sled.js:5" for x in log()), str(log()))

        # updaters and timers in town: the others go on
        page("""SD.Diag.clear();window.__n=0;window.__a=SD.E.onUpdate(()=>{__n++});window.__b=SD.E.onUpdate(()=>{throw new Error('updater of '+SD.save.player.name)});window.__c=SD.E.onUpdate(()=>{__n++});
              SD.E.wait(0.1).then(()=>{throw new RangeError('timer 12')});SD.E.wait(0.2).then(()=>{window.__later=1})""")
        need("window.__later&&__n>40", "the other updaters and timers"); moving("a town updater that always throws")
        L = log(); ok("updater and timer: one entry each", sorted((x["kind"], x["where"]) for x in L) == [("caught", "updater"), ("promise", "page")] and [x for x in L if x["where"] == "updater"][0]["n"] > 10, str(L))
        ev("[__a,__b,__c].forEach(SD.E.offUpdate);window.__d=SD.E.scene.onBeforeRender;SD.E.scene.onBeforeRender=()=>{SD.E.scene.onBeforeRender=__d;throw new Error('draw')};0"); moving("a throw while drawing")

        # the graphics taken away and given back
        card = "(e=>!!e&&!e.hidden&&e.getClientRects().length>0)(document.getElementById('waitCard'))"
        btn = "(e=>!!e&&!e.hidden)(document.querySelector('#waitCard button'))"
        def lose(where, lower, wait=False):
            ev("SD.Diag.clear();window.__gl=SD.E.renderer.getContext().getExtension('WEBGL_lose_context');__gl.loseContext();0")
            need(card, where + ": One moment"); t = ev("SD.E.time")
            ok(where + ": no Reload button yet", not ev(btn))
            if wait: need(btn, where + ": the Reload button", 20); b.shot("lost.png")
            else: time.sleep(0.5)
            ok(where + ": game time stands still", ev("SD.E.time") == t and ev("SD.E.lost"))
            ev("__gl.restoreContext();0"); need("!SD.E.lost&&!" + card, where + ": the picture is back")
            need(f"SD.E.time>{t}", where + ": time goes on")
            q = ev("[SD.E.quality,SD.save.settings.quality]"); ok(f"{where}: one level lower, setting kept", q == [lower, "high"], str(q))
            ev("(g=>{while(g.getError());})(SD.E.renderer.getContext())")   # freeing what the lost graphics held is refused, which is harmless
            moving(where); e = ev("SD.E.renderer.getContext().getError()"); ok(where + ": drawing without graphics errors", e == 0, str(e)); b.shot("back-" + where.replace(" ", "-") + ".png")
            ok(where + ": written down", [x["where"] for x in log()] == ["graphics lost", "graphics back"], str(log()))
        lose("in town", "auto", wait=True)
        ev("SD.App.enterLodge();0"); need(f"SD.App.mode==='lodge'&&!document.getElementById('lodgeDock').hidden&&{faded}", "the lodge"); lose("in the lodge", "low")
        ev("document.getElementById('homeBtn').click()"); town()
        ev("SD.E.applyQuality('high');SD.App.startGame('sled');0"); need(f"SD.Games.current()==='sled'&&{faded}", "sled"); lose("in a game", "auto")
        ok("the game goes on", ev("SD.Games.current()") == "sled"); ev("SD.Games.quit();0"); town()

        # the watchdog: 60 seconds without a dialog; an open dialog may take as long as it likes
        ev("SD.Diag.clear();document.getElementById('confirm').hidden=false;SD.E.paused=true;window.__t=__vt();window.__turbo=true;0")
        need("__vt()>__t+130", "two minutes with a dialog", 240); ok("a pause with a dialog stays", ev("SD.E.paused") and not log(), str(log()))
        ev("document.getElementById('confirm').hidden=true;window.__t=__vt();window.__p=setInterval(()=>{if(!SD.E.paused){clearInterval(__p);window.__took=__vt()-__t}},50);0")
        need("window.__took", "a silent pause ends"); ev("window.__turbo=false;0"); took = ev("__took")
        ok("after about 60 s, written down", 59 < took < 64 and [x["where"] for x in log()] == ["pause without a dialog"], str((took, log()))); moving("after the silent pause")

        # the store: 50 entries at most, still there after a reload, nothing personal in it
        ev("""SD.Diag.clear();for(let i=0;i<70;i++)SD.Diag.soft('test '+i,new Error('x'));SD.Diag.soft('a',new SyntaxError('Unexpected token, "my typed words" is not JSON'));
              SD.Diag.soft('b',new TypeError("Cannot create property 'x' on string 'typed'"));SD.Diag.soft('c','typed');SD.Diag.soft('d',new Error('grade K, could not load js/skills/ela_k.js for zebulon'));0""")
        time.sleep(2); raw = ev("localStorage.getItem('snowDay.diag')"); b.call("POST", "/url", {"url": b.url}); need("window.SD&&SD.App&&SD.App.mode==='title'", "the title again")
        L = log(); text = json.dumps(L).lower()
        ok("50 entries at most, kept over a reload", len(L) == 50 and len(raw) <= 16000 and L[-1]["where"] == "d", str((len(L), len(raw), L[-1])))
        ok("nothing personal", not any(w in text for w in (NAME.lower(), "typed", "grade k", "ela_k")) and "<x>" in text, text[-900:])
    print("crash: " + (f"{len(FAILS)} FAILED" if FAILS else "all passed")); sys.exit(1 if FAILS else 0)

if __name__ == "__main__": driver.main(main)
