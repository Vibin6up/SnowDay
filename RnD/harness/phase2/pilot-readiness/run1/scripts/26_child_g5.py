"""A grade 5 (or 3) child: a question break with wrong answers, the board, the refresher, Not now. argv: size name"""
import sys
from lib import *
size, who = sys.argv[1], sys.argv[2]
def card(b): return b.ev(QCARD)
with Page(size, "/", inject=SPY) as b:
    card_signin(b, who); print("town:", dress(b)); time.sleep(3)
    b.ev("SD.FirstRun&&SD.FirstRun.stop&&SD.FirstRun.stop();0")
    b.ev("window.__done=null;var sk=SD.Q.pool({}).filter(function(s){return s.subject==='math'})[0];window.__sk=sk&&sk.id;SD.Q.round({count:5,retry:true,question:SD.Q.fromSkill(window.__sk,SD.Q.grade())}).then(function(r){window.__done=r});0"); time.sleep(3)
    print("skill forced first:", b.ev("window.__sk"))
    for n in range(1, 6):
        q = card(b)
        if not q: print("no card", n); break
        print("Q%d: %s | answers %s | extra %s" % (n, q["all"][:200], [(a["t"][:20], "%dx%d" % (a["w"], a["h"])) for a in q["ans"]], q["inputs"][:8]), "| said:", [x[:140] for x in b.said()[-1:]])
        if n == 1:
            b.pic("g5-%s-q1" % size)
            b.press("Board", sel="#qCard button"); time.sleep(2)
            print("   BOARD:", re.sub(r"\s+", " ", b.text("#mathBoard") or "")[:500]); print("   board buttons:", [v[1][:24] for v in b.vis("#mathBoard button")][:40]); b.pic("g5-%s-board" % size)
            b.press("Done", sel="#mathBoard button") or b.press("Close", sel="#mathBoard button") or b.key("Escape"); time.sleep(1.5)
        # wrong first, then right
        for tries in range(6):
            q = card(b)
            if not q or q["next"]: break
            ans = [a for a in q["ans"] if "wrong" not in a["cls"] and "right" not in a["cls"]]
            if not ans: break
            ci = q.get("correct"); okt = q["ans"][ci]["t"] if ci is not None and 0 <= ci < len(q["ans"]) else None
            wrongs = [a for a in ans if a["t"] != okt]
            pick = (wrongs or ans)[0] if tries == 0 and n != 5 else ([a for a in ans if a["t"] == okt] or ans)[0]
            b.click(pick["x"], pick["y"], "touch" if size != "laptop" else "mouse"); time.sleep(2.2)
            q2 = card(b) or {}
            print("   tapped %r -> feed=%r next=%s said=%s" % (pick["t"][:20], (q2.get("feed") or "")[:220], q2.get("next"), [x[:160] for x in b.said()[-1:]]))
            if n == 1 and tries == 0: b.pic("g5-%s-wrong" % size)
        time.sleep(1)
        for _ in range(12):
            q = card(b)
            if q and q["next"]: b.ev("document.getElementById('qNext').click();0"); time.sleep(1.5); break
            time.sleep(1)
        time.sleep(1.5)
    print("round:", b.ev("window.__done"), "| streaks:", b.ev("JSON.stringify(SD.save.player.skillStreaks||{})")[:200], "| pending:", b.ev("JSON.stringify((SD.save.player.remediation||SD.save.player.pendingLessons||null))")[:200])
