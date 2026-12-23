"""Review 2 of P-25: the edge of a school day in every report call, and "K" on the projector.

    SNOWDAY_REPO=<clone> MYTMP=<folder> python3 10_midnight_k.py          (add "nobrowser" to leave the page checks out)

The seed gives one child of Aurora Room (-003) an answer at 23:50 on a Friday and one at 00:10 on the Saturday after it, in the
class's own time. Every call must count the first on the Friday and the second on the Saturday, whatever zone the server or
the browser lives in.
"""
import csv, io, json, re, sys, time
from common import *

T = Person("seed-report-teacher")
A_ID, A, TZ = sql("SELECT id, public_id, tz FROM classes WHERE name = 'Aurora Room'")[0]
KID_N, KID = sql("SELECT id, public_id FROM users WHERE google_sub = 'seed-report-003'")[0]
edge = sql(f"""SELECT x.question_text, a.local_day, a.occurred_at, DATE(CONVERT_TZ(a.occurred_at, '+00:00', '{TZ}')) FROM answer_events a JOIN answer_details x ON x.answer_id = a.id
    WHERE a.user_id = {KID_N} AND x.question_text LIKE 'Midnight %' ORDER BY a.occurred_at""")
print("note  the two answers:", edge, "class zone", TZ)
ok(len(edge) == 2, "the seed has the two answers at the edge of a day")
FRI, SAT = edge[0][1], edge[1][1]
ok(edge[0][2][:10] == SAT and edge[0][1] != SAT and edge[1][2][:10] == SAT, f"23:50 in the class is {edge[0][2]} in UTC, already the next day; its school day is {FRI}")
Q = "a.no_answer = 0 AND a.rushed = 0 AND a.ctx NOT IN ('lesson','placement') AND a.flags % 2 = 0"
mine = {d: int(sql(f"SELECT COUNT(*) FROM answer_events a WHERE a.user_id = {KID_N} AND a.class_id = {A_ID} AND a.local_day = '{d}' AND {Q}")[0][0]) for d in (FRI, SAT)}
totals = {d: [int(sql(f"SELECT COALESCE(SUM({col}), 0) FROM {t} WHERE user_id = {KID_N} AND class_id = {A_ID} AND local_day = '{d}'")[0][0]) for t, col in
              (("daily_skill_stats", "total"), ("daily_student_stats", "answers"), ("daily_game_stats", "answers"))] for d in (FRI, SAT)}
ok(mine[SAT] == 1 and all(v == mine[d] for d in (FRI, SAT) for v in totals[d]), f"my count from the single answers: {mine}; the three tables of daily totals say the same {totals}")


def get(call, **q):
    qs = "&".join(f"{k}={v}" for k, v in q.items())
    st, data, _ = T.get(f"/teacher/classes/{A}/reports/{call}?{qs}")
    return data if st == 200 else {"_status": st, "_error": data}


def rows_of(kind, **q):
    qs = "&".join(f"{k}={v}" for k, v in q.items())
    r = T.raw("GET", f"/teacher/classes/{A}/reports/export.csv?kind={kind}&{qs}")
    rows = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
    return rows[0], rows[1:]


for d in (FRI, SAT):
    forget_limits()
    q = {"from": d, "to": d, "students": KID}
    got = {}
    got["summary"] = get("summary", **q)["totals"]["questions"]
    for by in ("all", "subject", "skill", "game", "level", "student"):
        x = get("daily", by=by, **q)
        got[f"daily by {by}"] = sum(r["total"]["questions"] for r in x["rows"])
        ok(x["days"] in ([d], []), f"{d}: daily by {by} names this day only {x['days']}")
    got["skills"] = sum(r["questions"] for r in get("skills", **q)["rows"])
    got["students"] = sum(r["questions"] for r in get("students", **q)["rows"])
    got["matrix"] = sum(c["questions"] for r in get("matrix", **q)["rows"] for c in r["cells"])
    one = get(f"students/{KID}", **{"from": d, "to": d})
    got["one student"] = one["totals"]["questions"]
    ok([x["day"] for x in one["days"]] in ([d], []), f"{d}: the student's report lists this day only")
    got["one student, games"] = sum(g["questions"] for g in one["games"])
    ans = get(f"students/{KID}/answers", **{"from": d, "to": d, "limit": 100})["answers"]
    got["answers"] = sum(1 for a in ans if a["counts"] and not a["rushed"] and a["result"] != "no_answer")
    ok(all(a["day"] == d for a in ans), f"{d}: every single answer of the list says this day")
    for kind, col in (("students", "Questions"), ("student_skills", "Questions"), ("student_days", "Questions"), ("class_skills", "Questions"), ("class_days", "Questions")):
        head, rows = rows_of(kind, **q)
        got[f"file {kind}"] = sum(int(r[head.index(col)]) for r in rows)
        if "Day" in head:
            ok(all(r[head.index("Day")] == d for r in rows), f"{d}: file {kind} names this day only")
    wrong = {k: v for k, v in got.items() if v != mine[d]}
    ok(not wrong, f"{d}: all {len(got)} calls and files count {mine[d]} question(s) for this child" + (f"  GOT {wrong}" if wrong else ""))
    edge_here = [a["question"][:14] for a in ans if a["question"].startswith("Midnight")]
    ok(edge_here == (["Midnight 23:50"] if d == FRI else ["Midnight 00:10"]), f"{d}: the answer at the edge that belongs here is here, the other is not {edge_here}")

# the time before: the Saturday as "the day before" of the Sunday
import datetime
sun = (datetime.date.fromisoformat(SAT) + datetime.timedelta(1)).isoformat()
b = get("summary", **{"from": sun, "to": sun, "students": KID})["before"]
ok(b and b["from"] == SAT and b["questions"] == 1, f"the day before {sun} is {SAT} with its one question")

# ---------- K on the projector ----------
print("\n== K in the form for the projector ==")
forget_limits()
o = get("options")
ks = [k for k in o["skills"] if any(l["level"] == 0 for l in k["levels"])]
note(f"{len(ks)} skills of the list have a level K; the class has a child on K: " + str(sql(f"SELECT COUNT(DISTINCT user_id) FROM daily_skill_stats WHERE class_id = {A_ID} AND question_grade = 0")[0][0]))
hits = []
n = 0
for call in ("summary", "skills", "daily?by=all", "daily?by=subject", "daily?by=skill", "daily?by=game"):
    for extra in ("", "&subject=ela", "&subject=math", "&game=sled") + tuple("&skills=" + k["code"] for k in ks):
        for days in (13, 55):
            n += 1
            if n % 70 == 0:
                forget_limits()
            frm = (datetime.date.fromisoformat(o["today"]) - datetime.timedelta(days)).isoformat()
            r = T.raw("GET", f"/teacher/classes/{A}/reports/{call}{'&' if '?' in call else '?'}safe=1&from={frm}{extra}")
            text = r.text
            m = re.findall(r'"level[a-z_]*":(?!null|\[\])[^,}]+|"K"|"standard_code":"[^"]+"|"[me]\d_\w+"|\bGrade [K\d]\b|\blevel K\b|\bLevel K\b', text)
            if r.status_code == 200 and m:
                hits.append((call + extra, m[:3]))
ok(not hits, f"{n} projector replies of the class with a child on K: no level, no \"K\", no standard code, no skill id" + (f"  GOT {hits[:3]}" if hits else ""))
for kind in ("class_skills", "class_days"):
    head, rows = rows_of(kind, safe=1)
    text = "\n".join(",".join(r) for r in [head] + rows)
    ok(not re.search(r"\bK\b|Grade \d|[Ll]evel|\b[me]\d_", text), f"file {kind} for the projector: no K, no level")
forget_limits()

if "nobrowser" in sys.argv:
    done()

# ---------- the page: the hour of the answer at the edge, read in a browser that lives in another zone ----------
print("\n== the page ==")
sys.path.insert(0, os.path.join(REPO, "tools"))
import test_teach as TT
from test_teach import Page
TT.OUT = os.path.join(os.environ.get("MYTMP") or sys.exit("Set MYTMP."), "shots"); os.makedirs(TT.OUT, exist_ok=True)
with Page(1366, 900) as p:
    p.cdp("Emulation.setTimezoneOverride", {"timezoneId": "Pacific/Kiritimati"})
    p.sign_in("seed-report-teacher"); p.sees("Aurora Room")
    for d, hour in ((FRI, "11:50"), (SAT, "12:10")):
        p.ev(f"location.hash={json.dumps(f'#/c/{A}/reports/student/{KID}?from={d}&to={d}')}"); time.sleep(2.5)
        text = p.ev("(document.querySelector('.rp-answers')||document.body).innerText")
        line = next((l for l in re.split(r"\n(?=\w{3} \d|\w+ \d)", text) if "Midnight" in l), "")
        when = re.findall(r"\d{1,2}:\d\d\s*[AP]M", text)
        ok(any(w.startswith(hour) for w in when), f"browser in Kiritimati, school day {d}: the answer at the edge shows the class's hour {hour}  GOT {when[:4]}")
    # the projector view of the class with a child on K
    for view in ("class", "skills", "map"):
        forget_limits()
        p.ev(f"location.hash={json.dumps(f'#/c/{A}/reports/{view}?days=90&big=1')}"); time.sleep(2.2)
        html = re.sub(r"<script[\s\S]*?</script>", "", p.ev("document.documentElement.outerHTML")) + p.ev("location.href") + p.ev("document.title")
        m = re.findall(r"[Ll]evel\s+(?:K|\d)\b|>\s*L?K\s*<|levels=|\b[me]\d_[a-z]\w+|aria-label=\"[^\"]*\bK\b[^\"]*\"|title=\"[^\"]*\bK\b[^\"]*\"", html)
        ok(not m, f"projector, {view}, class with a child on K: no K and no level in the page, its attributes or its address" + (f"  GOT {m[:4]}" if m else ""))
        p.cdp("Emulation.setEmulatedMedia", {"media": "print"}); time.sleep(.3)
        seen = p.ev("document.body.innerText")
        ok(not re.search(r"[Ll]evel\s+(K|\d)\b|\bK\b", seen), f"projector, {view}: the paper form has no K")
        p.cdp("Emulation.setEmulatedMedia", {"media": ""})
forget_limits()
done()
