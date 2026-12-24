"""The board, the wrong-answer wording and the refresher: four one-question breaks on one skill, a miss each. argv: size name"""
import sys
from lib import *
size, who = sys.argv[1], sys.argv[2]
kind = "touch" if size != "laptop" else "mouse"
with Page(size, "/", inject=SPY) as b:
    card_signin(b, who); print("town:", dress(b)); time.sleep(3)
    b.ev("SD.FirstRun&&SD.FirstRun.stop&&SD.FirstRun.stop();0")
    b.ev("var sk=SD.Q.pool({}).filter(function(s){return s.subject==='math'})[0];window.__sk=sk&&sk.id;0")
    for n in range(1, 5):
        b.ev("window.__done=null;SD.Q.round({count:1,retry:true,question:SD.Q.fromSkill(window.__sk,SD.Q.grade())}).then(function(r){window.__done=r});0"); time.sleep(3)
        q = b.ev(QCARD)
        if not q: print("no card", n); break
        print("Q%d: %s" % (n, q["all"][:160]))
        if n == 1:
            b.press("Work it out on the board", sel="#qCard button"); time.sleep(2.5)
            print("   BOARD:", re.sub(r"\s+", " ", b.text("#mathBoard") or "")[:400]); print("   board buttons:", [v[1][:22] for v in b.vis("#mathBoard button")][:45]); b.pic("g5-%s-board" % size)
            b.ev("(function(){var m=document.getElementById('mathBoard');var x=[].filter.call(m.querySelectorAll('button'),function(e){return /close|done|back/i.test((e.getAttribute('aria-label')||'')+e.innerText)})[0];if(x)x.click()})();0"); time.sleep(1.5)
            print("   board closed:", b.ev("document.getElementById('mathBoard').hidden"))
        ci = q.get("correct"); okt = q["ans"][ci]["t"]; w = [a for a in q["ans"] if a["t"] != okt][0]
        b.click(w["x"], w["y"], kind); time.sleep(2.5)
        print("   wrong %r -> card: %s | said %s" % (w["t"][:14], re.sub(r"\s+", " ", b.text("#qCard"))[:300], [x[:200] for x in b.said()[-1:]]))
        if n == 1: b.pic("g5-%s-wrong" % size)
        q = b.ev(QCARD); ok = [a for a in q["ans"] if a["t"] == okt][0]
        b.click(ok["x"], ok["y"], kind); time.sleep(2.5)
        print("   right -> card: %s | said %s" % (re.sub(r"\s+", " ", b.text("#qCard") or "")[:200], [x[:200] for x in b.said()[-1:]]))
        for _ in range(10):
            if b.ev("!!window.__done"): break
            b.ev("var n=document.getElementById('qNext');if(n&&!n.disabled&&n.getClientRects().length)n.click();0"); time.sleep(1)
    print("streak:", b.ev("JSON.stringify(SD.save.player.skillStreaks||{})")[:120])
    b.ev("SD.Remediation.maybeShow(SD.save.player);0"); time.sleep(3)
    m = "#remediationModal"
    print("REFRESHER:", re.sub(r"\s+", " ", b.text(m) or "")[:900]); print("   buttons:", [v[1][:30] for v in b.vis(m + " button")], "| said:", [x[:300] for x in b.said()[-1:]]); b.pic("g5-%s-refresher" % size)
    b.press("Not now", sel=m + " button"); time.sleep(1.5); print("after Not now: hidden =", b.ev("document.getElementById('remediationModal').hidden"))
    print("console:", b.con()[-3:])
