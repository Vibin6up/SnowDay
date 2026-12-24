"""The owner approves the parent as a parent; what the parent's page offers; can they reach a school class or child."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"
K = json.load(open(os.path.join(HERE, "class.json")))
owner = Person("seed-owner")
pend = owner("GET", "/owner/pending"); print("PENDING", json.dumps(pend)[:400])
rows = pend.get("pending") or pend.get("people") or pend.get("items") or []
for r in rows:
    print("APPROVE", json.dumps(owner("POST", "/owner/pending/%s/approve" % r["id"], {}))[:300])
GOOGLE.on()
with Page(size, "/teach/", inject=GIS) as b:
    run(b, "wait 2\ngoogle g-parent-1 pat.parent@mail.example Pat Parent\nwait 4")
    print("PAGE ::", re.sub(r"\s*\n\s*", " | ", b.text("body"))[:1500]); b.pic("parent-%s-home" % size)
    print("  controls:", [v[1][:36] for v in b.vis()][:40])
    me = inpage(b, "GET", "/me"); print("ME", json.dumps(me)[:300])
    for m, p, body in [("GET", "/teacher/classes", None), ("GET", "/teacher/classes/%s" % K["cid"], None), ("GET", "/teacher/classes/%s/students" % K["cid"], None),
                       ("GET", "/teacher/classes/%s/reports/overview" % K["cid"], None), ("POST", "/me/class/look", {"code": K["code"]}), ("POST", "/me/class/join", {"code": K["code"]}),
                       ("POST", "/teacher/classes", {"name": "Home", "grade": 1})]:
        print(m, p, "->", json.dumps(inpage(b, m, p, body))[:260])
