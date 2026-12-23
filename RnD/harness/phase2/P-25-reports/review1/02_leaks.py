#!/usr/bin/env python3
"""What leaks: the projector form (safe=1), fields nobody should get, the headers of every reply, and formulas in the files.
Renames a few seeded children and one skill for the file test and puts the names back."""
import csv, io
from common import *

forget_limits()
T = Person("seed-report-teacher")
ROOMS = {r[1]: (int(r[0]), r[2]) for r in sql("SELECT c.id, c.name, c.public_id FROM classes c")}
path = lambda cid, what: f"/teacher/classes/{cid}/reports/{what}"


def walk(x, at=""):
    """Every (path, key, value) of a reply."""
    if isinstance(x, dict):
        for k, v in x.items():
            yield at, k, v
            yield from walk(v, f"{at}.{k}")
    elif isinstance(x, list):
        for v in x:
            yield from walk(v, at + "[]")


for room in ("Aurora Room", "Blizzard Room"):
    cid_n, cid = ROOMS[room]
    print(f"\n== safe=1 in {room} ==")
    forget_limits()
    opts = T.get(path(cid, "options"))[1]
    today = opts["today"]
    names = [s["name"] for s in opts["students"]]; pids = [s["id"] for s in opts["students"]]
    nums = [r[0] for r in sql(f"SELECT user_id FROM enrollments WHERE class_id = {cid_n}")]
    codes = {l["standard_code"] for s in opts["skills"] for l in s["levels"] if l["standard_code"]}
    import datetime
    start = (datetime.date.fromisoformat(today) - datetime.timedelta(89)).isoformat()
    rng = f"from={start}&to={today}"
    SAFE = ["summary", "daily?by=all", "daily?by=subject", "daily?by=skill", "daily?by=game", "skills", "export.csv?kind=class_skills", "export.csv?kind=class_days",
            "summary?subject=ela", "skills?subject=math", "daily?by=skill&game=" + opts["games"][0]["game"], "skills?game=" + opts["games"][0]["game"]]
    idhint = 0
    for call in SAFE:
        url = path(cid, call + ("&" if "?" in call else "?") + rng + "&safe=1")
        r = T.raw("GET", url); body = r.text
        if r.status_code != 200:
            ok(False, f"{call}: {r.status_code} {body[:200]}"); continue
        hit_name = [n for n in names if n in body]; hit_id = [p for p in pids if p in body]
        hit_code = [c for c in codes if c in body]
        words = re.findall(r"level|Level|Grade \d|standard|\bK\b", body)
        ok(not hit_name and not hit_id, f"{call}: no student name or id" + (f"  FOUND {hit_name[:3]} {hit_id[:3]}" if hit_name or hit_id else ""))
        # "levels":[] and "by_level":null are the two places where the word stands with nothing in it
        rest = [w for w in words]
        if "csv" not in call:
            data = r.json()
            keys = list(walk(data))          # every value, also each line of a list
            lv = {f"{at}.{k}": v for at, k, v in keys if re.search(r"level|standard|student(?!s)|\bname\b|\bid\b", k) and v not in (None, [], False)}
            lv = {k: v for k, v in lv.items() if not (k.endswith(".name") and isinstance(v, str))}       # names of skills, subjects, games: looked at below
            ok(not lv, f"{call}: no level, standard or student field with a value" + (f"  FOUND {dict(list(lv.items())[:4])}" if lv else ""))
            few = [(at, v) for at, k, v in keys if k == "students" and isinstance(v, int) and at.endswith("[]") and v < 5]
            ok(not few, f"{call}: no line about fewer than 5 students" + (f"  FOUND {few[:3]}" if few else ""))
            ids = {v for at, k, v in keys if k == "skill" and isinstance(v, str)}
            idhint += len([i for i in ids if re.match(r"^[me]\d_", i)])
        ok(not hit_code, f"{call}: no standard code" + (f"  FOUND {hit_code[:3]}" if hit_code else ""))
    ok(idhint == 0, f"safe=1 replies carry no skill id that begins with its subject and grade (m0_ = K, e2_ = grade 2): found {idhint} such ids")

    # ---- does the "fewer than 5" rule hold for the numbers that are NOT lines? One child alone at a level.
    forget_limits()
    lone = sql(f"""SELECT s.skill_id, COUNT(DISTINCT d.user_id) n, SUM(d.total) q FROM daily_skill_stats d JOIN skills s ON s.skill_key = d.skill_key
                   JOIN enrollments e ON e.user_id = d.user_id AND e.class_id = d.class_id AND e.status = 'active'
                   WHERE d.class_id = {cid_n} AND d.local_day >= '{start}' AND d.total > 0 GROUP BY 1 HAVING n < 5 ORDER BY n, q DESC LIMIT 3""")
    for skill, n, q in lone:
        s = T.get(path(cid, f"summary?{rng}&safe=1&skills={skill}"))[1]
        d = T.get(path(cid, f"daily?by=all&{rng}&safe=1&skills={skill}"))[1]
        shown = sum(c[1] for row in d["rows"] for c in row["cells"])
        # Review 2: the form now says "few" and gives null in place of every number
        hidden = s["few"] is True and s["totals"] is None and s["students_active"] is None and s["days_active"] is None and s["by_subject"] == [] and s["by_game"] == [] and d["rows"] == []
        ok(hidden and shown == 0, f"skill {skill}, practised by {n} student(s): the projector form gives no totals for them and says 'few'"
           + ("" if hidden else f"  GOT summary totals {s['totals']}, students_active {s['students_active']}; daily by=all shows {shown} questions"))
    # one day on which fewer than 5 children played at all
    thin = sql(f"""SELECT d.local_day, COUNT(DISTINCT d.user_id) n, SUM(d.total) FROM daily_skill_stats d JOIN enrollments e ON e.user_id = d.user_id AND e.class_id = d.class_id AND e.status = 'active'
                   WHERE d.class_id = {cid_n} AND d.local_day >= '{start}' AND d.total > 0 GROUP BY 1 HAVING n < 5 ORDER BY n LIMIT 1""")
    if thin:
        day, n, q = thin[0]
        d = T.get(path(cid, f"daily?by=all&from={day}&to={day}&safe=1"))[1]
        s = T.get(path(cid, f"summary?from={day}&to={day}&safe=1"))[1]
        got = sum(c[1] for row in d["rows"] for c in row["cells"])
        ok(got == 0 and s["totals"] is None and s["few"] is True, f"{day}, when only {n} student(s) answered: the projector form shows nothing of that day  GOT daily {got}, summary {s['totals']}")
    else:
        note("no day with fewer than 5 students in the seed")
    # a cell kept because 5 children have a row, though fewer have counted questions
    d = T.get(path(cid, f"daily?by=skill&{rng}&safe=1"))[1]
    keyof = {r[1]: r[0] for r in sql("SELECT skill_key, skill_id FROM skills")}
    # Review 2: the projector form names a skill by a code; the list of the filter bar says which skill that is
    keyof.update({k["code"]: keyof[k["skill"]] for k in T.get(path(cid, "options"))[1]["skills"] if k["skill"] in keyof})
    thin_cells = 0
    for row in d["rows"]:
        per = {r[0]: int(r[1]) for r in sql(f"""SELECT d.local_day, COUNT(DISTINCT d.user_id) FROM daily_skill_stats d JOIN enrollments e ON e.user_id = d.user_id AND e.class_id = d.class_id AND e.status = 'active'
                   WHERE d.class_id = {cid_n} AND d.skill_key = {keyof[row['skill']]} AND d.total > 0 AND d.local_day >= '{start}' GROUP BY 1""")}
        thin_cells += sum(1 for c in row["cells"] if c[1] > 0 and per.get(d["days"][c[0]], 0) < 5)
    ok(thin_cells == 0, f"daily?by=skill&safe=1: no day cell with questions of fewer than 5 students (found {thin_cells})")

# ---------- fields ----------
print("\n== every field of every reply (Aurora) ==")
forget_limits()
cid_n, cid = ROOMS["Aurora Room"]
k1 = sql("SELECT public_id FROM users WHERE google_sub = 'seed-report-001'")[0][0]
allkeys = set(); text = ""
CALLS = ["options", "summary", "daily", "daily?by=student", "daily?by=level", "skills", "students", "matrix", f"students/{k1}", f"students/{k1}/answers?limit=100"]
for c in CALLS:
    st, data, _ = T.get(path(cid, c)); text += json.dumps(data)
    allkeys |= {k for _, k, _ in walk(data)}
print("note  keys:", " ".join(sorted(allkeys)))
ok(not [k for k in allkeys if re.search(r"mail|google|_sub$|^sub$|^hd$|domain|^pin|_pin|picture|badge|token|csrf|hash|^ip$|_ip$", k)], "no key that smells of an address, a Google id, a picture login or a secret")
subs = [r[0] for r in sql(f"SELECT CONCAT_WS('|', u.google_sub, COALESCE(r.pin_pictures, '')) FROM users u LEFT JOIN roster_credentials r ON r.user_id = u.id JOIN enrollments e ON e.user_id = u.id WHERE e.class_id = {cid_n}")]
ok(not any(s.split("|")[0] in text for s in subs), "no Google id value in any reply")
ok(not re.search(r"[\w.+-]+@[\w-]+\.[\w.]+", text), "no address value in any reply")
ans = T.get(path(cid, f"students/{k1}/answers?limit=100"))[1]["answers"]
print("note  one answer:", json.dumps(ans[0])[:600])
rt = sql(f"SELECT response_type, COUNT(*) FROM answer_events WHERE class_id = {cid_n} GROUP BY 1")
print("note  response types in the seed:", rt, "| longest picked:", sql(f"SELECT MAX(CHAR_LENGTH(picked)), MAX(CHAR_LENGTH(second_picked)) FROM answer_events WHERE class_id = {cid_n}"))

# ---------- headers ----------
print("\n== headers ==")
forget_limits()
O = Person("seed-teacher-1")
checks = [(T, c) for c in CALLS + ["export.csv?kind=students", "export.csv?kind=class_days&safe=1", "summary?from=bad", "students/zzzzzzzzzzzz", "export.csv?kind=nope"]] + [(O, "summary"), (Person(), "summary")]
for p, c in checks:
    r = p.raw("GET", path(cid, c)); h = r.headers
    good = h.get("Cache-Control") == "no-store" and h.get("X-Content-Type-Options") == "nosniff" and "ETag" not in h and "Last-Modified" not in h and "Expires" not in h
    ok(good, f"{r.status_code} {c[:44]:44} Cache-Control {h.get('Cache-Control')!r}, nosniff, no ETag" + ("" if good else f"  GOT {dict(h)}"))
r = T.raw("GET", path(cid, "export.csv?kind=students"))
print("note  file headers:", {k: v for k, v in r.headers.items() if k.lower() in ("content-type", "content-disposition", "cache-control", "content-security-policy", "x-content-type-options", "cross-origin-resource-policy", "x-frame-options", "pragma", "vary")})
ok(r.headers["Content-Type"] == "text/csv; charset=utf-8" and re.fullmatch(r'attachment; filename="snow-day-students-\d{4}-\d\d-\d\d-to-\d{4}-\d\d-\d\d\.csv"', r.headers["Content-Disposition"]) is not None, "the file: text/csv, attachment, a file name made of the kind and two dates only")
ok(r.content[:3] == b"\xef\xbb\xbf", "the file begins with the UTF-8 mark")
r2 = T.raw("GET", path(cid, "export.csv?kind=students&from=2026-12-01%22%0d%0aX-Evil:%201&to=2026-12-02"))
ok(r2.status_code == 422 and "X-Evil" not in r2.headers, f"a date that tries to break the file name header is refused ({r2.status_code})")
audit = sql("SELECT action, COUNT(*) FROM audit_log WHERE action LIKE 'report%' GROUP BY 1")
print("note  audit rows for files:", audit)

# ---------- formulas in the files ----------
print("\n== formulas in the files ==")
EVIL = ["=1+1", "+1+1", "-1+1", "@SUM(1)", "\t=1+1", "\r=1+1", " =1+1", "\n=HYPERLINK(\"//x.ex\")", "=cmd|' /C calc'!A0", "\"=1+1", "'=1+1", "＝1+1", "\u00a0=1+1", "\u200b=1+1",
        "Ann, \"B\"", "Zoë\nX", "a;=1+1", "%0A=1", "\ufeff=1+1", "\u202e=1+1"]
kids = sql(f"SELECT u.id, u.display_name FROM users u JOIN enrollments e ON e.user_id = u.id AND e.status = 'active' WHERE e.class_id = {cid_n} ORDER BY u.id LIMIT {len(EVIL)}")
skill = sql(f"SELECT s.skill_key, s.name FROM skills s JOIN daily_skill_stats d ON d.skill_key = s.skill_key WHERE d.class_id = {cid_n} GROUP BY 1, 2 ORDER BY SUM(d.total) DESC LIMIT 1")[0]
esc = lambda s: s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t")
try:
    sql("".join(f"UPDATE users SET display_name = '{esc(e)}' WHERE id = {k[0]};" for k, e in zip(kids, EVIL)) + f"UPDATE skills SET name = '=2+5+cmd|\\' /C calc\\'!A0' WHERE skill_key = {skill[0]};")
    forget_limits()
    stored = [r[0] for r in sql(f"SELECT HEX(display_name) FROM users WHERE id IN ({','.join(k[0] for k in kids)}) ORDER BY id")]
    start = (datetime.date.fromisoformat(today) - datetime.timedelta(60)).isoformat()
    for kind in ("students", "student_skills", "student_days", "class_skills", "class_days"):
        r = T.raw("GET", path(cid, f"export.csv?kind={kind}&from={start}&to={today}"))
        if r.status_code != 200:
            ok(False, f"{kind}: {r.status_code} {r.text[:200]}"); continue
        raw = r.content.decode("utf-8")
        ok(raw.startswith("\ufeff") and "\r\n" in raw and "\n" not in raw.replace("\r\n", ""), f"{kind}: UTF-8, lines end in CR LF, no bare line break inside a cell")
        rows = list(csv.reader(io.StringIO(raw[1:], newline="")))
        widths = {len(x) for x in rows}
        ok(len(widths) == 1, f"{kind}: every line has the same number of cells ({sorted(widths)}), {len(rows)} lines")
        danger = [c for row in rows for c in row if re.match(r"^[\s\u00a0\u200b\ufeff\u202e\"]*[=+\-@＝＋－＠]", c) and not re.fullmatch(r"-?\d+(\.\d+)?", c)]
        ok(not danger, f"{kind}: no cell begins with = + - @ (also after blanks)" + (f"  FOUND {danger[:5]!r}" if danger else ""))
        made = [c for row in rows for c in row if c.startswith("'")]
        print(f"note  {kind}: {len(made)} cells were made harmless, for example {sorted(set(made))[:4]!r}")
    # numbers that could be read as formulas: negative numbers stand bare
    neg = [c for row in rows for c in row if re.fullmatch(r"-\d+(\.\d+)?", c)]
    print("note  bare negative numbers in the last file:", neg[:5])
finally:
    sql("".join(f"UPDATE users SET display_name = '{esc(k[1])}' WHERE id = {k[0]};" for k in kids) + f"UPDATE skills SET name = '{esc(skill[1])}' WHERE skill_key = {skill[0]};")
forget_limits()
done()
