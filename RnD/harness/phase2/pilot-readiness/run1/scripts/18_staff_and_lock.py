"""D88: a teacher from the staff ending gets in without waiting. A card locked after five wrong tries: what the child and the teacher see. Escape in a question."""
from lib import *
import requests
owner = Person("seed-owner")
try: print("RULE", json.dumps(owner("POST", "/owner/domain-rules", {"domain": "staff.school.example", "outcome": "teacher", "note": "audit"}))[:200])
except Exception as e: print("RULE", str(e)[:200])
GOOGLE.on()
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, "wait 2\ngoogle g-teach-staff2 sam.staff@staff.school.example Sam Staff staff.school.example\nwait 3")
    print("-- staff teacher, first sign-in ::", re.sub(r"\s*\n\s*", " | ", b.text("body"))[:500])
    for lab in ("I'm a teacher",):
        if b.press(lab): time.sleep(1.5); b.ev("var c=document.querySelector('input[type=checkbox]');c&&c.click();0"); time.sleep(.5); b.press("Make my account"); time.sleep(3)
    print("-- after the agreement ::", re.sub(r"\s*\n\s*", " | ", b.text("body"))[:500]); b.pic("teach-staff-in")
K = json.load(open(os.path.join(HERE, "class.json"))); cards = {c["display_name"]: c for c in json.load(open(os.path.join(HERE, "cards.json")))["cards"]}
H = {"Origin": SITE}; names = requests.post(SITE + "/api/v1/auth/roster/names", json={"code": K["code"]}, headers=H).json()["names"]
h = [n["handle"] for n in names if n["display_name"] == "Wuffin W."][0]
for i in range(6):
    r = requests.post(SITE + "/api/v1/auth/roster/sign-in", json={"code": K["code"], "handle": h, "pictures": ["star", "star", "star"]}, headers=H); print("wrong try", i + 1, "->", r.status_code, r.text[:170])
r = requests.post(SITE + "/api/v1/auth/roster/sign-in", json={"code": K["code"], "handle": h, "pictures": cards["Wuffin W."]["pictures"]}, headers=H); print("the right pictures now ->", r.status_code, r.text[:200])
with Page("laptop", "/") as b:
    b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 60, "title"); time.sleep(1.5); b.press("I have a class code"); time.sleep(1.5)
    for ch in "2D3DFW": b.press(ch, exact=True, sel="#acctScreen button")
    b.press("Go", sel="#acctScreen button"); time.sleep(2.5); b.press("Wuffin W.", sel="#acctScreen button"); time.sleep(2)
    pics = [v for v in b.vis("#acctScreen button") if v[1] and v[1] not in ("Not me", "Go", "Read it to me", "Erase", "Back")]
    for want in cards["Wuffin W."]["pictures"]:
        m = [v for v in pics if want.lower() in v[1].lower()]
        if m: b.click(m[0][2] + m[0][4] / 2, m[0][3] + m[0][5] / 2, "mouse"); time.sleep(.5)
    b.press("Go", sel="#acctScreen button"); time.sleep(3)
    print("-- the locked child, right pictures, on screen ::", re.sub(r"\s+", " ", b.text(".acct-card") or "")[:400], "| said:", [x[:200] for x in b.said()[-1:]]); b.pic("c-locked")
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, "wait 2\ngoogle g-teach-new1 newteacher@school.example Robin Teacher school.example\nwait 3")
    b.ev("location.hash='#/c/%s';0" % K["cid"]); time.sleep(3.5)
    t = re.sub(r"\s*\n\s*", " | ", b.text("main")); i = t.find("Wuffin"); print("-- teacher's class page, top ::", t[:420]); print("   Wuffin's row ::", t[max(0, i - 60):i + 160]); b.pic("t-locked")
    print("   buttons with lock/unlock:", [v[1][:40] for v in b.vis("main button,main a") if re.search("lock|Unlock|help|tries", v[1], re.I)][:8])
