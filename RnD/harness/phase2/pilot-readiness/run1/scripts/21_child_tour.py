"""The grade 1 (K level) child: from the card through dressing into the town and the first-time tour, tapping what Fox points at."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"; who = sys.argv[2] if len(sys.argv) > 2 else "Acorn Ad."
with Page(size, "/") as b:
    card_signin(b, who); print("town:", dress(b)); t0 = time.time(); seen = []
    print(b.ev("({qs:SD.save.player.qs,grade:SD.save.player.grade,name:SD.save.player.name,cfg:SD.Account.config&&{s:SD.Account.config.settings,qs:SD.Account.config.qs,n:Object.keys(SD.Account.config.skills||{}).map(k=>k+':'+SD.Account.config.skills[k].length)}})"))
    last = None
    while time.time() - t0 < 240:
        st = state(b); T = st["tour"]
        view = T and T.get("view")
        if (view, st["mode"]) != last:
            last = (view, st["mode"]); seen.append(view)
            print("%5.0fs" % (time.time() - t0), st, "| card:", b.ev("(document.querySelector('.fr-text')||{}).textContent"), "| said:", b.said()[-1:], flush=True)
            b.pic("c-%s-tour-%02d-%s" % (size, len(seen), view or st["mode"]), 45)
        if st["mode"] != "hub" or (not T and len(seen) > 2): break
        r = b.ev("(function(){var e=document.querySelector('.fr-ring');if(!e||!e.getClientRects().length)return null;var r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.width]})()")
        if r and r[2] > 4: b.tap(r[0], r[1])
        time.sleep(1.5)
    print("views", seen, "console", b.con())
    b.dump("page at the end"); print(b.vis()); b.pic("c-%s-tour-end" % size)
