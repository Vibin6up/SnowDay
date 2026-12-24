"""The new teacher after day one: reports of a class that played on main, show big, the projector view, hide names, a lost card, taking a child out, help."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"; parts = (sys.argv[2] if len(sys.argv) > 2 else "rep,big,proj,hide,lost,out,acct").split(",")
K = json.load(open(os.path.join(HERE, "class.json")))
GOOGLE.on()
def short(b, what, sel="main", n=900): print("----", what, "::", re.sub(r"\s*\n\s*", " | ", (b.text(sel) or ""))[:n])
with Page(size, "/teach/", inject=GIS) as b:
    run(b, "wait 2\ngoogle g-teach-new1 newteacher@school.example Robin Teacher school.example\nwait 3")
    b.ev("location.hash='#/c/%s';0" % K["cid"]); time.sleep(3)
    short(b, "class page top", "main", 500)
    if "rep" in parts:
        b.press("Reports", sel="main a,main button"); time.sleep(3); short(b, "reports, class that played today on main", "main", 1500); b.pic("t1-%s-reports-empty" % size)
    if "proj" in parts:
        b.ev("location.hash='#/c/ym77x5x637pf/reports';0"); time.sleep(1)
    if "big" in parts:
        b.ev("location.hash='#/c/%s';0" % K["cid"]); time.sleep(2)
        b.press("Show big", sel="main a,main button"); time.sleep(2); short(b, "show big", "body", 700); print("  buttons:", [v[1][:40] for v in b.vis()][:20]); b.pic("t1-%s-big" % size)
        b.key("Escape"); time.sleep(1)
    if "hide" in parts:
        b.ev("location.hash='#/c/%s';0" % K["cid"]); time.sleep(2)
        b.press("Hide names"); time.sleep(1.5); short(b, "names hidden", "main table,main [role=table],main", 500); b.pic("t1-%s-hidden" % size); b.press("Show names") or b.press("Hide names")
    if "lost" in parts:
        b.ev("location.hash='#/c/%s';0" % K["cid"]); time.sleep(2); b.press("Names hidden"); time.sleep(1)
        b.press("More for Badger B."); time.sleep(1); print("  menu:", [v[1] for v in b.vis("[role=menu] *,[role=menuitem]")][:12])
        b.press("New pictures", sel="[role=menuitem],[role=menu] button,button"); time.sleep(1.5); print("  all buttons:", [v[1][:30] for v in b.vis("button")][-8:]); short(b, "new pictures", "[role=dialog],dialog,.modal,main", 700); print("  buttons:", [v[1][:40] for v in b.vis("[role=dialog] button,dialog button")][:10]); b.pic("t1-%s-newpics" % size)
    if "out" in parts:
        b.ev("location.reload();0"); time.sleep(4); b.ev("location.hash='#/c/%s';0" % K["cid"]); time.sleep(2)
        b.press("More for Bramble B."); time.sleep(1)
        b.press("Take out of the class", sel="[role=menuitem],[role=menu] button,button"); time.sleep(1.5); print("  all buttons:", [v[1][:30] for v in b.vis("button")][-8:]); short(b, "take out", "[role=dialog],dialog,.modal", 900); print("  buttons:", [v[1][:40] for v in b.vis("[role=dialog] button,dialog button")][:10]); b.pic("t1-%s-takeout" % size)
    if "acct" in parts:
        b.ev("location.reload();0"); time.sleep(4)
        b.press("Your account"); time.sleep(1.5); short(b, "your account", "[role=menu],[role=dialog],dialog,main", 900); print("  buttons:", [v[1][:40] for v in b.vis("[role=menu] *,[role=dialog] button,dialog button")][:20])
    print("console:", b.con()[-4:])
