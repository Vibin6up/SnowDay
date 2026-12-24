"""Review 2 of P-25: what somebody in front of the board can work out by looking, with two clicks of the teacher.

    SNOWDAY_REPO=<clone> MYTMP=<folder> python3 11_two_clicks.py

The projector view of Aurora Room, last 90 days. First the skills filter holds "Letter names" (one child of the class works
on it) together with a skill many children have; then "Letter names" is taken out. The two "Questions answered" tiles are read
from the page as a person would, and subtracted. Exits 1 when the difference is that one child's own count.
"""
import json, re, sys, time
from common import *
sys.path.insert(0, os.path.join(REPO, "tools"))
import test_teach as TT
from test_teach import Page
TT.OUT = os.path.join(os.environ.get("MYTMP") or sys.exit("Set MYTMP."), "shots"); os.makedirs(TT.OUT, exist_ok=True)

T = Person("seed-report-teacher")
A = sql("SELECT public_id FROM classes WHERE name = 'Aurora Room'")[0][0]
o = T.get(f"/teacher/classes/{A}/reports/options")[1]
today = o["today"]
import datetime
frm = (datetime.date.fromisoformat(today) - datetime.timedelta(89)).isoformat()
lone = next(k for k in o["skills"] if k["name"] == "Letter names")
truth = T.get(f"/teacher/classes/{A}/reports/summary?from={frm}&skills={lone['skill']}")[1]
rows = T.get(f"/teacher/classes/{A}/reports/skills?from={frm}&subject=ela")[1]["rows"]
big = max(rows, key=lambda r: r["students"])
big = next(k for k in o["skills"] if k["skill"] == big["skill"])
print(f"note  \"Letter names\": {truth['students_active']} child, {truth['totals']['questions']} questions, {truth['totals']['right_first']} right first try (the teacher's own screen)")
forget_limits()


def tiles(p):
    text = re.sub(r"\s+", " ", p.ev("document.querySelector('.reports').innerText"))
    q = re.search(r"Questions answered\s*([\d,]+)", text); r = re.search(r"Right first try\s*(\d+)%", text); s = re.search(r"Active students\s*(\d+)\s*of\s*(\d+)", text)
    return (int(q.group(1).replace(",", "")) if q else None, int(r.group(1)) if r else None, s.group(0) if s else None, "Too few students" in text, "Safe to project" in text)


with Page(1366, 900) as p:
    p.sign_in("seed-report-teacher"); p.sees("Aurora Room")
    seen = {}
    for what, codes in (("alone", [lone["code"]]), ("both", [lone["code"], big["code"]]), ("other", [big["code"]])):
        p.ev(f"location.hash={json.dumps(f'#/c/{A}/reports/class?days=90&big=1&skills=' + ','.join(codes))}"); time.sleep(2.5)
        seen[what] = tiles(p)
        p.shot(f"two-clicks-{what}.png")
        print(f"note  projector, skills = {what}: questions {seen[what][0]}, right first try {seen[what][1]}%, {seen[what][2]}; 'too few' card: {seen[what][3]}; says 'Safe to project': {seen[what][4]}")
ok(seen["alone"][3] and seen["alone"][0] is None, "\"Letter names\" alone on the board: no number, 'Too few students to show on the board'")
if seen["both"][0] is not None and seen["other"][0] is not None:
    worked = seen["both"][0] - seen["other"][0]
    ok(worked != truth["totals"]["questions"], f"\"Letter names\" together with \"{big['name']}\" ({seen['both'][0]} questions), then \"{big['name']}\" alone ({seen['other'][0]}): "
       f"the difference {worked} is not the one child's own count ({truth['totals']['questions']})")
else:
    ok(True, "one of the two views is withheld, so nothing can be subtracted")
forget_limits()
done()
