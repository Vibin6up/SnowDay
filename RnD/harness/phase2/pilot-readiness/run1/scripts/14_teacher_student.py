"""Teacher: three children's levels (through the page's own session), then what the panel and the list show."""
from lib import *
GOOGLE.on()
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, """
    wait 2
    google g-teach-new1 newteacher@school.example Robin Teacher school.example
    wait 3
    """)
    cls = inpage(b, "GET", "/teacher/classes")["body"]["classes"][0]; cid = cls["id"]
    studs = {s["display_name"]: s["id"] for s in inpage(b, "GET", f"/teacher/classes/{cid}/students")["body"]["students"]}
    json.dump({"cid": cid, "code": cls["code"], "students": studs}, open(os.path.join(os.path.dirname(__file__), "class.json"), "w"))
    for name, g, m, e in (("Acorn Ad.", 1, 0, 0), ("Birch B.", 3, 3, 3), ("Cedar C.", 5, 5, 5)):
        r = inpage(b, "PATCH", f"/teacher/classes/{cid}/students/{studs[name]}/settings", {"set": {"appearance_grade": g, "q_grade_math": m, "q_grade_ela": e}})
        print(name, r["status"], json.dumps(r["body"])[:200])
    cards = inpage(b, "GET", f"/teacher/classes/{cid}/roster/cards")["body"]
    json.dump(cards, open(os.path.join(os.path.dirname(__file__), "cards.json"), "w"))
    run(b, """
    press Mitten Room
    wait 2
    pic teach-roster-levels
    press A Acorn Ad.
    wait 2
    pic teach-panel-K
    """)
    print(b.ev("(function(){var t=document.body.innerText;var i=t.indexOf('Private: close');return t.slice(i,i+700)})()"))
