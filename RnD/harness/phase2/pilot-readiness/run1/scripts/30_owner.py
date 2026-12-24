"""The owner's page, on a laptop and a phone: every part, as text."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"; part = sys.argv[2] if len(sys.argv) > 2 else "all"
GOOGLE.on()
with Page(size, "/teach/owner/", inject=GIS) as b:
    run(b, """
    wait 2
    google seed-owner owner@example.test Owner Snow
    wait 3
    dump main
    labels main button,main a,main input,main select
    pic owner-%s-needs
    """ % size)
    if size == "phone": print("phone nav:", [v[:6] for v in b.vis("nav a,nav button,header button,aside a")])
    for name in ["Teacher codes", "People", "School emails", "Site settings"]:
        if part not in ("all", name): continue
        print("=========", name)
        if not b.press(name, sel="nav a,nav button,aside a,aside button,header a,header button,a,button"): continue
        time.sleep(2); b.dump(name, "main", 6000); print([v[1] for v in b.vis("main button,main a,main input,main select,main summary")]); b.pic("owner-%s-%s" % (size, name.split()[0].lower()))
