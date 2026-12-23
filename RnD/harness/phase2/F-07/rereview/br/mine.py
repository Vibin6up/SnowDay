#!/usr/bin/env python3
"""Re-review browser checks: corrupt-save bar buttons, removed player mid-game, same-instant purchase with equip."""
import json, os, sys, time
ROOT = os.path.abspath(sys.argv[1]); sys.path.insert(0, ROOT + "/tools")
import shot
shot.ROOT = ROOT
OUT = os.path.abspath(os.path.dirname(__file__)) + "/shots"
FAILS = []
def ok(name, good, info=""):
    print("PASS" if good else "FAIL", name, info, flush=True)
    if not good: FAILS.append(name)
pl = lambda i, coins: {"id": f"p{i}", "name": f"Kid{i}", "grade": 3, "coins": coins, "created": 1}
base = {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}
save = lambda *p: {"players": list(p), "settings": base}
with shot.Browser({"w": 1366, "h": 600, "seed": save(pl(1, 0)), "outDir": OUT}) as b:
    first, bad = b.call("GET", "/window"), []
    to = lambda h: b.call("POST", "/window", {"handle": h})
    def ready():
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.sync", 120): sys.exit("FAIL: the title did not come")
        b.ev("window.SD_TOWN_TEST={noIntro:true};1")
    def tab():
        h = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(h); b.call("POST", "/url", {"url": b.url}); ready(); return h
    def errs(tag=""):
        e = [x for x in b.errors() if "PAGE ERROR" in x or "console.error" in x]; bad.extend(tag + ": " + x for x in e); return e
    def only():
        for h in b.call("GET", "/window/handles"):
            if h != first: to(h); errs(); b.call("DELETE", "/window")
        to(first); errs()
    def start(d, extra={}):
        only(); b.call("POST", "/url", {"url": b.origin + "/__blank"}); b.ev("localStorage.clear()")
        for k, v in {"snowDay.v1": d if isinstance(d, str) else json.dumps(d), **extra}.items(): b.ev(f"localStorage.setItem({json.dumps(k)},{json.dumps(v)})")
        b.call("POST", "/url", {"url": b.url}); ready()
    reload = lambda: (b.call("POST", "/url", {"url": b.url}), ready())
    disk = lambda: b.ev("JSON.parse(localStorage.getItem('snowDay.v1'))")
    bar = lambda: b.ev("(e=>e?{text:e.firstChild.textContent,buttons:[...e.querySelectorAll('button')].map(x=>x.textContent)}:null)(document.getElementById('saveNotice'))")
    press = lambda w: b.ev("(e=>e?(e.click(),true):false)([...document.querySelectorAll('#saveNotice button')].find(x=>x.textContent.startsWith(%s)))" % json.dumps(w))
    spare = lambda: b.ev("(v=>{try{return JSON.parse(v.slice(v.indexOf('|')+1)).players.length}catch(e){return 'unreadable'}})(localStorage.getItem('snowDay.v1.bak')||'')")
    ready()

    # ---- 1. corrupt save, good spare copy: first review's sequence, then Start fresh for real
    good = json.dumps(save(*[pl(i, 100 + i) for i in range(1, 31)]))
    start(good[:-30], {"snowDay.v1.bak": "2026-12-21|" + good}); time.sleep(1); b0 = bar(); b.shot("c1-offer.png"); print("  bar:", b0, flush=True)
    ok("offer shown with three choices", b0 and len(b0["buttons"]) == 3 and "2026-12-21" in b0["buttons"][0], str(b0))
    press("Not now"); b.ev("SD.save.players.push(SD.save.normPlayer({name:'New'}));SD.save.persist()"); time.sleep(4)
    seen = []
    for i in range(3):
        reload(); time.sleep(9); seen.append((spare(), bool(bar()), len(disk()["players"])))
        if i == 0: press("Not now")
    ok("3 reloads, 9 s each: copy still 30, asked each time", seen == [(30, True, 1)] * 3, str(seen))
    press("Start fresh"); c = bar(); b.shot("c2-confirm.png"); print("  confirm:", c, flush=True)
    ok("second question in grown-up words, nothing decided yet", c and "Grown-ups" in c["text"] and "cannot be undone" in c["text"] and b.ev("localStorage.getItem('snowDay.v1.corruptDone')") is None, str(c))
    press("Go back"); g = bar(); ok("Go back returns to the offer", g and len(g["buttons"]) == 3, str(g))
    press("Start fresh"); press("Yes, start fresh"); time.sleep(1)
    ok("Yes: bar gone, decision stored, copy not yet touched", bar() is None and b.ev("+localStorage.getItem('snowDay.v1.corruptDone')>0") and spare() == 30)
    reload(); time.sleep(9)
    ok("after Start fresh: not asked again, copy replaced by today's save (1 player), damaged text still kept", bar() is None and spare() == 1 and b.ev("Object.keys(localStorage).filter(k=>k.startsWith('snowDay.v1.corrupt.')).length") == 1, str((bar(), spare())))

    # ---- 1b. Bring back via the button, then reload
    start(good[:-30], {"snowDay.v1.bak": "2026-12-21|" + good}); time.sleep(1)
    b.ev("SD.save.players.push(SD.save.normPlayer({name:'New'}));SD.save.persist()"); press("Bring back"); time.sleep(1); bb = bar(); b.shot("c3-back.png")
    ok("Bring back: 31 players on disk and on the title", len(disk()["players"]) == 31 and b.ev("document.querySelectorAll('#playerGrid button').length") >= 30 and bb and "Players are back: 30" in bb["text"], str((bb, b.ev("document.querySelectorAll('#playerGrid button').length"))))
    press("OK"); reload(); time.sleep(3); ok(" then not asked again", bar() is None and len(disk()["players"]) == 31)

    # ---- 1c. spare copy unreadable too
    start(good[:-30], {"snowDay.v1.bak": "2026-12-21|" + good[:-50]}); time.sleep(1); u = bar(); b.shot("c4-both-bad.png"); print("  both bad:", u, flush=True)
    ok("both unreadable: told, one OK button, no false offer", u and u["buttons"] == ["OK"] and "copy is kept" in u["text"], str(u))
    reload(); time.sleep(8); ok(" asked again until OK; damaged spare text untouched", bar() is not None and spare() == "unreadable" and b.ev("localStorage.getItem('snowDay.v1.bak').length") == len("2026-12-21|" + good[:-50]))

    # ---- 2. removed player in the middle of a game
    for where in ("town", "game"):
        start(save(pl(1, 5), pl(2, 5))); second = tab()
        b.ev("document.querySelector('#playerGrid button').click()"); ok(f"[{where}] tab 2 in town as Kid1", b.wait_for("SD.App.mode==='hub'&&SD.App.kid", 120) and b.ev("SD.save.player.id") == "p1"); time.sleep(2)
        if where == "game":
            b.ev("void SD.App.startGame('sled')"); ok("  sled game running", b.wait_for("SD.App.mode==='game'", 120)); time.sleep(3)
        errs(where + " before")
        to(first); b.ev("SD.save.players=SD.save.players.filter(p=>p.id!=='p1');SD.save.persist(true)")
        to(second); time.sleep(1.5); t = bar(); b.shot(f"r-{where}.png")
        st = b.ev("({paused:SD.E.paused,mode:SD.App.mode})")
        b.ev("try{SD.save.addCoins(7);SD.save.recordAnswer('add',true,300);SD.save.recordGame('sled',3,{stars:3,maxStars:3});SD.save.flush();1}catch(e){String(e)}")
        d1 = [p["id"] for p in disk()["players"]]
        ok(f"[{where}] told, game paused, nothing written for the removed player", t and "taken off" in t["text"] and st["paused"] and d1 == ["p2"], str((t, st, d1)))
        time.sleep(11); back = b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&!SD.save.player&&SD.save.players.length===1", 90)
        e = errs(where + " after"); d2 = disk()
        ok(f"[{where}] back at the title by itself, no page errors, save has only Kid2 with 5 coins", back and not e and [(p["id"], p["coins"]) for p in d2["players"]] == [("p2", 5)], str((back, e[:2], [(p["id"], p["coins"]) for p in d2["players"]])))

    # ---- 3. two purchases in the same instant, each followed by equip as the shop does
    res = []
    for rnd in range(3):
        start(save(pl(1, 100))); second = tab(); at = int(time.time() * 1000) + 4000
        for h, item, slot, idv in ((first, "trail:stars", "trail", "stars"), (second, "pet:fox", "pet", "fox")):
            to(h); b.ev("SD.save.player=SD.save.players[0];1")
            b.ev(f"setTimeout(()=>{{const e={at};while(Date.now()<e);window.__r=SD.save.buy('{item}',80);if(window.__r)SD.save.equipItem('{slot}','{idv}');window.__t0=performance.now();const iv=setInterval(()=>{{if(!SD.save.player.owned.includes('{item}')){{window.__gone=performance.now()-window.__t0;clearInterval(iv)}}}},5)}},Math.max(0,{at}-Date.now()-40));1")
        time.sleep(9); p = disk()["players"][0]; info = []
        for h in (first, second): to(h); info.append((b.ev("window.__r"), b.ev("window.__gone==null?null:Math.round(window.__gone)"), (bar() or {}).get("text"), b.ev("SD.save.player.equip")))
        b.shot(f"buy-{rnd}.png")
        res.append({"coins": p["coins"], "owned": p["owned"], "equip": p.get("equip"), "tabs": info})
        print("  round", rnd, json.dumps(res[-1]), flush=True)
    ok("same-instant purchases: one item, 20 coins, never below zero", all(r["coins"] == 20 and len(r["owned"]) == 1 for r in res))
    ghost = [r for r in res if any(k in ("pet", "trail") and (k + ":" + v) not in r["owned"] for k, v in (r["equip"] or {}).items())]
    ok("the item that went back to the shop is not left equipped", not ghost, f"{len(ghost)} of {len(res)} rounds: " + json.dumps(ghost[:1]))
    only(); ok("no page or console errors overall", not bad, str(bad[:3]))
print("FAILS", len(FAILS), FAILS)
