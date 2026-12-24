"""D88: a teacher from the staff ending gets in without waiting."""
from lib import *
owner = Person("seed-owner")
try: print("RULE", json.dumps(owner("POST", "/owner/domain-rules", {"domain": "staff2.school.example", "outcome": "staff_approved", "note": "audit"}))[:200])
except Exception as e: print("RULE", str(e)[:300])
GOOGLE.on()
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, "wait 2\ngoogle g-teach-staff3 lee.staff@staff2.school.example Lee Staff staff2.school.example\nwait 3")
    print("-- staff teacher, first sign-in ::", re.sub(r"\s*\n\s*", " | ", b.text("body"))[:400])
    if b.press("I'm a teacher"): time.sleep(1.5)
    print("-- next ::", re.sub(r"\s*\n\s*", " | ", b.text("body"))[:400])
    b.ev("var c=document.querySelector('input[type=checkbox]');c&&c.click();0"); time.sleep(.5)
    if b.press("Make my account"): time.sleep(4)
    print("-- after the agreement ::", re.sub(r"\s*\n\s*", " | ", b.text("body"))[:400])
