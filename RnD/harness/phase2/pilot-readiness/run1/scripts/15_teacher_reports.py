"""A teacher after weeks of play (seed-reports): the class page's parts, the reports, the big view."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"
GOOGLE.on()
with Page(size, "/teach/", inject=GIS) as b:
    run(b, """
    wait 2
    google seed-report-teacher report.teacher@example.test Report Teacher
    wait 3
    dump main
    labels
    pic rep-%s-home
    """ % size)
    links = b.ev("[].map.call(document.querySelectorAll('main a[href]'),function(a){return a.innerText.trim().slice(0,40)+' -> '+a.getAttribute('href')})")
    print("LINKS", links[:20])
    b.ev("location.hash='#/c/ym77x5x637pf';0"); time.sleep(3)
    tabs = [v[1] for v in b.vis("main [role=tab],main nav a,main .tabs a,main .tabs button")]
    print("TABS", tabs)
    b.dump("class page", "main", 1800); b.pic("rep-%s-class" % size)
    want = sys.argv[2].split(",") if len(sys.argv) > 2 else tabs
    for t in want:
        if not b.press(t, sel="main [role=tab],main nav a,main .tabs a,main .tabs button,main a,main button"): continue
        time.sleep(3); print("=========", t, b.ev("location.hash")); b.dump(t, "main", 3800)
        print("   controls:", [v[1][:40] for v in b.vis("main button,main a,main select,main summary")][:60]); b.pic("rep-%s-%s" % (size, re.sub(r"\W+", "", t.lower())[:12]))
    print("console:", b.con()[-5:])
