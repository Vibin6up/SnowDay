"""Unhappy paths, one part per run. argv: part [size]
 api    the server does not answer at the start (the game's files do), then it comes back
 off    the network drops while a signed-in child plays, and returns
 gl     3D graphics are blocked       full   storage is full       nostore  storage is blocked
 mash   refresh in the middle of a question, Back, a fist on the keyboard"""
import sys
from lib import *
part = sys.argv[1]; size = sys.argv[2] if len(sys.argv) > 2 else "laptop"
def flat(b, sel="body", n=600): return re.sub(r"\s+", " ", b.text(sel) or "")[:n]
def title(b, what): print("--", what, "::", flat(b, "#title", 500), "| buttons:", [v[1][:28] for v in b.vis()][:12], "| said:", [x[:120] for x in b.said()[-1:]])
INJ = {"gl": "var g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t){if(/webgl/.test(t))return null;return g.apply(this,arguments)};",
       "full": "var si=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){throw new DOMException('full','QuotaExceededError')};",
       "nostore": "Object.defineProperty(window,'localStorage',{get:function(){throw new DOMException('denied','SecurityError')}});"}
with Page(size, None, inject=INJ.get(part, "") + (SPY if part in ("mash", "off") else "")) as b:
    if part == "api":
        b.cdp("Network.enable"); b.cdp("Network.setBlockedURLs", {"urls": ["*/api/v1/*"]}); b.go("/"); time.sleep(6)
        title(b, "the server does not answer"); b.pic("u-api-title")
        if b.press("I have a class code"):
            time.sleep(1.5)
            for ch in "2D3DFW": b.press(ch, exact=True, sel="#acctScreen button")
            b.press("Go", sel="#acctScreen button"); time.sleep(4); print("-- code typed ::", flat(b, ".acct-card", 400), "| said:", [x[:160] for x in b.said()[-1:]]); b.pic("u-api-code")
            b.press("Back", sel="#acctScreen button"); time.sleep(1)
        if b.press("New player"): time.sleep(2); print("-- New player ::", b.ev("SD.App.mode"), flat(b, "#create", 200))
        b.cdp("Network.setBlockedURLs", {"urls": []}); time.sleep(1); print("-- unblocked; waiting 40 s without touching"); time.sleep(40)
        print("   mode:", b.ev("[SD.App.mode,SD.Account.state]")); b.ev("location.reload();0"); time.sleep(5); title(b, "after a reload with the server back")
    elif part in ("gl", "full", "nostore"):
        b.go("/"); time.sleep(8); print("--", part, "::", flat(b, "body", 700)); print("   mode:", b.ev("window.SD&&SD.App&&SD.App.mode"), "| buttons:", [v[1][:28] for v in b.vis()][:10]); b.pic("u-" + part)
        if part != "gl":
            if b.press("I have a class code"): time.sleep(1.5); print("   code screen:", flat(b, ".acct-card", 200))
            print("   console:", [str(c)[:160] for c in b.con()[-3:]])
    elif part == "off":
        b.go("/"); card_signin(b, "Frost F."); print("town:", dress(b)); time.sleep(3)
        b.offline(True); print("-- offline now"); play(b, "cocoa", wrong=(), tag="u-off-", pics=0); time.sleep(3)
        print("-- town, offline ::", flat(b, "body", 300), "| account:", b.ev("[SD.Account.state,SD.save.player.coins]")); b.pic("u-off-town")
        b.ev("SD.App.startGame('fishing');0"); time.sleep(8); print("-- a second game, offline ::", b.ev("[SD.App.mode,SD.App.game&&SD.App.game.id]"), flat(b, "body", 200)); b.pic("u-off-game2")
        b.offline(False); time.sleep(20); print("-- online again ::", b.ev("[SD.Account.state,SD.save.player.coins]"), "| console:", [str(c)[:140] for c in b.con()[-3:]])
        b.offline(True); b.ev("location.reload();0"); time.sleep(5); print("-- a refresh while offline ::", flat(b, "body", 200) or b.ev("document.title")); b.pic("u-off-reload"); b.offline(False)
    elif part == "mash":
        b.go("/"); card_signin(b, "Flurry F."); print("town:", dress(b)); time.sleep(3)
        b.ev("SD.FirstRun&&SD.FirstRun.stop&&SD.FirstRun.stop();window.__done=null;SD.Q.round({count:3,retry:true}).then(function(r){window.__done=r});0"); time.sleep(1)
        for k in list("asdfjkl;1234 ") + ["Enter", "Escape", "Tab", "Enter", "ArrowDown", "Enter", " ", "a", "b", "c", "d"] * 2: b.key(k, 15)
        time.sleep(2); q = b.ev(QCARD) or {}
        print("-- after 35 keys in the first 2 s of a question ::", (q.get("all") or "")[:160], "| answer states:", [a["cls"] for a in q.get("ans", [])], "| done:", b.ev("window.__done"), "| rec:", b.ev("window.__rec"))
        b.ev("location.reload();0"); time.sleep(5); title(b, "refresh in the middle of a question")
        b.press("Play"); time.sleep(4); print("   after Play:", b.ev("[SD.App.mode,SD.save.player.coins]"))
        b.ev("history.back();0"); time.sleep(3); print("-- Back in the town ::", b.ev("location.href"), b.ev("window.SD&&SD.App&&SD.App.mode"))
        print("   console:", [str(c)[:160] for c in b.con()[-3:]])
