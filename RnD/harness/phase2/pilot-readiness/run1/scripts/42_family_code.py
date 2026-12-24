"""A school child types a parent's class code, and a card child's code pad meets it."""
from lib import *
GOOGLE.on()
with Page("laptop", "/", inject=GIS) as b:
    b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 60, "title"); time.sleep(2)
    google(b, "g-stu-birch", "birch.baker@student.school.example", "Birch", "Baker", "student.school.example"); time.sleep(2.5)
    for m, p, body in [("POST", "/me/class/look", {"code": "V4FX2C", "i_am_student": True}), ("POST", "/me/class/join", {"code": "V4FX2C"}), ("GET", "/me", None)]:
        r = inpage(b, m, p, body); print(m, p, "->", r["status"], json.dumps(r["body"].get("error") or {k: r["body"].get(k) for k in ("class", "moved", "from")})[:300])
import requests
r = requests.post(SITE + "/api/v1/auth/roster/names", json={"code": "V4FX2C"}, headers={"Origin": SITE}); print("card pad with the parent's code ->", r.status_code, r.text[:200])
