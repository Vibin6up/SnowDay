#!/usr/bin/env python3
"""Who can read which report. Every call, as every kind of caller; wrong ids; moved, left and deleted children; archived class.
Prints one table and a list of checks. Removes what it made."""
import statistics, time
from common import *

forget_limits()
ROOMS = {r[1]: (r[0], r[2]) for r in sql("SELECT c.id, c.name, c.public_id FROM classes c")}
A_ID, A = ROOMS["Aurora Room"]; B_ID, B = ROOMS["Blizzard Room"]; P1_ID, P1 = ROOMS["Pinecone Room"]
kid = lambda sub: sql(f"SELECT id, public_id, display_name FROM users WHERE google_sub = '{sub}'")[0]
K1 = kid("seed-report-001")        # in Aurora
K26 = kid("seed-report-026")       # in Blizzard
K28 = kid("seed-report-028")       # came to Blizzard from Aurora
K51 = kid("seed-report-051")       # was in Aurora, in no class now
gone = sql(f"SELECT u.public_id, e.status, u.google_sub FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = {A_ID} AND e.status <> 'active'")
print("Aurora's children who are not active:", gone)


def clean():
    sql("""DELETE FROM classes WHERE owner_user_id IN (SELECT id FROM users WHERE google_sub LIKE 'seed-rv-%');
           DELETE FROM users WHERE google_sub LIKE 'seed-rv-%'; DELETE FROM rate_limits;""")


clean()
sql(person_sql("seed-rv-co", "Rv Co", "teacher", "approved") + person_sql("seed-rv-viewer", "Rv Viewer", "teacher", "approved")
    + person_sql("seed-rv-parent", "Rv Parent", "parent", "approved") + person_sql("seed-rv-waiting", "Rv Waiting", "teacher", "pending")
    + person_sql("seed-rv-revoked", "Rv Revoked", "teacher", "revoked") + person_sql("seed-rv-waitpar", "Rv Waitpar", "parent", "pending")
    + person_sql("seed-rv-child", "Rv Child")
    + f"""INSERT INTO class_staff (class_id, user_id, staff_role, added_at) SELECT {A_ID}, id, 'coteacher', UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-rv-co';
          INSERT INTO class_staff (class_id, user_id, staff_role, added_at) SELECT {A_ID}, id, 'viewer', UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-rv-viewer';""")

who = {"teacher": Person("seed-report-teacher"), "co-teacher": Person("seed-rv-co"), "viewer": Person("seed-rv-viewer"), "other teacher": Person("seed-teacher-1"),
       "parent": Person("seed-rv-parent"), "waiting teacher": Person("seed-rv-waiting"), "revoked teacher": Person("seed-rv-revoked"), "waiting parent": Person("seed-rv-waitpar"),
       "student": Person("seed-report-001"), "owner": Person("seed-owner"), "nobody": Person()}
for name, p in who.items():
    if p.who and p.sign_in[0] != 200:
        note(f"{name} could not sign in at all: {p.sign_in}")

# The parent's own class with one child.
st, home, _ = who["parent"].raw("POST", "/teacher/classes", {"name": "Rv Home", "grade": 2, "domain_lock": "any"}).status_code, None, None
home = sql("SELECT c.public_id, c.id FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub = 'seed-rv-parent'")
ok(bool(home), f"an approved parent can make a class of their own (POST gave {st})")
H, H_ID = home[0] if home else ("", 0)
if home:
    sql(f"INSERT INTO enrollments (class_id, user_id, status, joined_at) SELECT {H_ID}, id, 'active', UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-rv-child';")
RVCHILD = kid("seed-rv-child")

CALLS = ["options", "summary", "summary?safe=1", "daily", "daily?by=student", "skills", "students", "matrix", f"students/{K1[1]}", f"students/{K1[1]}/answers",
         "export.csv?kind=students", "export.csv?kind=class_days&safe=1"]
path = lambda cid, what: f"/teacher/classes/{cid}/reports/{what}"

print("\n== every call on Aurora Room, as everybody ==")
want = {"teacher": "200", "co-teacher": "200", "viewer": "200", "other teacher": "404 not_found", "parent": "404 not_found", "waiting teacher": "403 forbidden",
        "revoked teacher": "403 forbidden", "waiting parent": "403 forbidden", "student": "403 forbidden", "owner": "404 not_found", "nobody": "401 not_signed_in"}
for name, p in who.items():
    forget_limits()
    got = [p.code(path(A, c)) for c in CALLS]
    ok(all(g == want[name] for g in got), f"{name:16} every call: {want[name]}" + ("" if all(g == want[name] for g in got) else f"  GOT {dict(zip(CALLS, got))}"))

print("\n== the parent ==")
forget_limits()
ok(who["parent"].code(path(H, "summary")) == "200", "a parent reads the reports of the class they made")
ok(who["parent"].code(path(H, f"students/{RVCHILD[1]}")) == "200", "and of the child in it")
ok(who["parent"].code(path(H, f"students/{K1[1]}")) == "404 not_found", "but not a child of a school class through their own class's address")
ok(who["parent"].code(path(H, f"summary?students={K1[1]}")).startswith("422"), "nor by naming that child in students=")
ok(who["teacher"].code(path(H, "summary")) == "404 not_found", "a teacher does not read a parent's class")

print("\n== wrong ids ==")
T, O = who["teacher"], who["other teacher"]
forget_limits()
never = "zzzzzzzzzzzz"
a = O.get(path(A, "summary")); b = O.get(path(never, "summary"))
ok(a[0] == b[0] == 404 and a[1] == b[1], "another teacher: a class that exists and one that does not give the same body")
hd = lambda h: {k: v for k, v in h.items() if k.lower() not in ("x-request-id", "date")}
ok(hd(a[2]) == hd(b[2]), "and the same headers" + ("" if hd(a[2]) == hd(b[2]) else f" {hd(a[2])} / {hd(b[2])}"))
for odd in ("", "%20", "a" * 300, "Ä", "'%20OR%201=1", "..%2F..%2Fx", "58", str(A_ID)):
    got = O.code(path(odd, "summary"))
    ok(got.startswith("404"), f"class id {odd[:20]!r}: {got}")
ok(T.code(path(str(A_ID), "summary")).startswith("404"), "the class's own database number is not an address, also for its teacher")

def timed(p, url, n=80):
    out = []
    for _ in range(n):
        t = time.perf_counter(); p.raw("GET", url); out.append((time.perf_counter() - t) * 1000)
    return statistics.median(out)
forget_limits()
t_real, t_none = timed(O, path(A, "summary")), timed(O, path(never, "summary"))
t_real2, t_none2 = timed(O, path(A, "summary")), timed(O, path(never, "summary"))
print(f"note  timing as another teacher, median of 80: existing class {t_real:.2f} / {t_real2:.2f} ms, no such class {t_none:.2f} / {t_none2:.2f} ms")
ok(abs((t_real + t_real2) - (t_none + t_none2)) / 2 < 1.5, "no timing difference above 1.5 ms between 'not yours' and 'does not exist'")

forget_limits()
r_never = T.get(path(A, "students/zzzzzzzzzzzz")); r_other = T.get(path(A, f"students/{K26[1]}")); r_other_teacher = T.get(path(A, f"students/{RVCHILD[1]}"))
ok(r_never[0] == r_other[0] == r_other_teacher[0] == 404 and r_never[1] == r_other[1] == r_other_teacher[1], "student id: never existed, in my other class, in a stranger's class: the same 404")
for kind, (pid, status, sub) in (("left/removed", g) for g in gone):
    got = T.code(path(A, f"students/{pid}")); got2 = T.code(path(A, f"students/{pid}/answers"))
    ok(got == got2 == "409 not_in_class" or got.startswith("404"), f"a child who {status} ({sub}): {got}, answers {got2}")
    got = T.get(path(A, f"summary?students={pid}"))
    ok(got[0] == 422, f"  and students= with that child: {got[0]} {got[1].get('error', {}).get('fields') if isinstance(got[1], dict) else ''}")
w1 = T.get(path(A, "summary?students=zzzzzzzzzzzz"))[1]; w2 = T.get(path(A, f"summary?students={K26[1]}"))[1]; w3 = T.get(path(A, f"summary?students={gone[0][0]}"))[1] if gone else w1
ok(w1 == w2 == w3, "students=: never existed, elsewhere and left give the same words")
for odd in ("%27%20OR%201%3D1--", "a,b,c", K1[0], "x" * 2100, "%C3%84"):
    ok(T.code(path(A, f"summary?students={odd}")).startswith("422"), f"students={odd[:24]}: refused")
ok(T.code(path(A, f"students/{K1[0]}")).startswith("404"), "a child's database number is not an address")

print("\n== the child who moved (seed-report-028: Aurora, then Blizzard) ==")
forget_limits()
rows = sql(f"SELECT class_id, COUNT(*), MIN(local_day), MAX(local_day) FROM answer_events WHERE user_id = {K28[0]} GROUP BY class_id")
print("note  raw answers of that child by class:", rows)
in_b = int(sql(f"SELECT COALESCE(SUM(total),0) FROM daily_skill_stats WHERE user_id = {K28[0]} AND class_id = {B_ID}")[0][0])
in_a = int(sql(f"SELECT COALESCE(SUM(total),0) FROM daily_skill_stats WHERE user_id = {K28[0]} AND class_id = {A_ID}")[0][0])
today = T.get(path(B, "options"))[1]["today"]
import datetime
year = (datetime.date.fromisoformat(today) - datetime.timedelta(364)).isoformat()
got = T.get(path(B, f"students/{K28[1]}?from={year}&to={today}"))[1]
ok(got["totals"]["questions"] == in_b and in_a > 0, f"Blizzard's report of the child: {got['totals']['questions']} questions = the {in_b} done in Blizzard, not the {in_a} done in Aurora")
first = min(d["day"] for d in got["days"]) if got["days"] else None
print(f"note  first day in Blizzard's report: {first}")
ok(T.code(path(A, f"students/{K28[1]}")) == "409 not_in_class", "Aurora cannot open the child any more (409 not_in_class)")
a_sum = T.get(path(A, f"summary?from={year}&to={today}"))[1]["totals"]["questions"]
a_now = int(sql(f"SELECT COALESCE(SUM(d.total),0) FROM daily_skill_stats d JOIN enrollments e ON e.user_id = d.user_id AND e.class_id = d.class_id AND e.status = 'active' WHERE d.class_id = {A_ID}")[0][0])
a_all = int(sql(f"SELECT COALESCE(SUM(total),0) FROM daily_skill_stats WHERE class_id = {A_ID}")[0][0])
ok(a_sum == a_now and a_all > a_now, f"Aurora's class total {a_sum} = children there now ({a_now}); with those who left it would be {a_all}")
ans = T.get(path(B, f"students/{K28[1]}/answers?from={year}&to={today}&limit=100"))[1]
days = {x["day"] for x in ans["answers"]}
print(f"note  answers call for the child in Blizzard: {len(ans['answers'])} rows, days {min(days)}..{max(days)}")
# mastery must not carry over: compare with skill_state, which follows the child
cells_b = {(s["skill"], s["level"]): s["mastery"]["answers"] for s in got["skills"]}
raw_b = {(r[0], int(r[1])): int(r[2]) for r in sql(f"SELECT s.skill_id, d.question_grade, SUM(d.total) FROM daily_skill_stats d JOIN skills s ON s.skill_key = d.skill_key WHERE d.user_id = {K28[0]} AND d.class_id = {B_ID} GROUP BY 1, 2")}
ok(all(cells_b.get(k) == v for k, v in raw_b.items() if v), "mastery of the moved child counts only answers given in Blizzard")

print("\n== a child moved to ANOTHER teacher's class, by hand ==")
sql(f"""UPDATE enrollments SET status = 'left', ended_at = UTC_TIMESTAMP(), end_reason = 'moved' WHERE class_id = {A_ID} AND user_id = {K1[0]};
        INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ({P1_ID}, {K1[0]}, 'active', UTC_TIMESTAMP());""")
try:
    forget_limits()
    ok(T.code(path(A, f"students/{K1[1]}")) == "409 not_in_class", "old teacher: the child's report is closed")
    ok(T.code(path(A, f"students/{K1[1]}/answers")) == "409 not_in_class", "old teacher: the child's answers are closed")
    ok(K1[2] not in json.dumps(T.get(path(A, "options"))[1]), "old teacher: the child is not in the filter bar")
    ok(K1[1] not in T.raw("GET", path(A, "export.csv?kind=students")).text and K1[2] + '"' not in T.raw("GET", path(A, f"export.csv?kind=student_days&from={year}&to={today}")).text, "old teacher: not in the files")
    new = O.get(path(P1, f"students/{K1[1]}?from={year}&to={today}"))
    ok(new[0] == 200 and new[1]["totals"]["questions"] == 0 and not new[1]["skills"] and not new[1]["days"], f"new teacher: an empty page for the child ({new[0]}, {new[1]['totals']['questions'] if new[0] == 200 else ''} questions, {len(new[1].get('skills', []))} skills)")
    na = O.get(path(P1, f"students/{K1[1]}/answers?from={year}&to={today}"))
    ok(na[0] == 200 and na[1]["answers"] == [], "new teacher: no single answer from the old class")
    mx = O.get(path(P1, f"matrix?students={K1[1]}&from={year}&to={today}"))[1]
    ok(mx["rows"][0]["cells"] == [], "new teacher: no mastery from the old class in the map")
finally:
    sql(f"""DELETE FROM enrollments WHERE class_id = {P1_ID} AND user_id = {K1[0]};
            UPDATE enrollments SET status = 'active', ended_at = NULL, end_reason = NULL WHERE class_id = {A_ID} AND user_id = {K1[0]};""")

print("\n== an account marked deleted, enrollment still there ==")
sql(f"UPDATE users SET status = 'deleted' WHERE id = {K1[0]};")
try:
    forget_limits()
    roster = T.get(f"/teacher/classes/{A}/students")
    in_roster = K1[1] in json.dumps(roster[1])
    in_opts = K1[1] in json.dumps(T.get(path(A, "options"))[1])
    one = T.code(path(A, f"students/{K1[1]}"))
    print(f"note  users.status = 'deleted': in the roster call: {in_roster}; in report options: {in_opts}; own report: {one}")
    ok(in_opts == in_roster, "reports and roster agree about a child whose account is marked deleted")
finally:
    sql(f"UPDATE users SET status = 'active' WHERE id = {K1[0]};")

print("\n== an archived class ==")
sql(f"UPDATE classes SET status = 'archived' WHERE id = {A_ID};")
try:
    forget_limits()
    got = {c: T.code(path(A, c)) for c in CALLS}
    ok(all(g == "409 class_archived" for g in got.values()), f"every call: 409 class_archived" + ("" if all(g == "409 class_archived" for g in got.values()) else f"  GOT {got}"))
    ok(who["viewer"].code(path(A, "summary")) == "409 class_archived", "also for a viewer")
    ok(O.code(path(A, "summary")) == "404 not_found", "a stranger still learns nothing (404)")
finally:
    sql(f"UPDATE classes SET status = 'active' WHERE id = {A_ID};")
sql(f"UPDATE classes SET status = 'deleted' WHERE id = {A_ID};")
try:
    forget_limits()
    got = {c: T.code(path(A, c)) for c in CALLS}
    ok(all(not g.startswith("200") for g in got.values()), f"a class marked deleted gives no report: {sorted(set(got.values()))}")
finally:
    sql(f"UPDATE classes SET status = 'active' WHERE id = {A_ID};")

print("\n== ids ==")
ids = [r[0] for r in sql("SELECT public_id FROM users WHERE google_sub LIKE 'seed-report-0%' ORDER BY id LIMIT 6")]
print("note  six neighbouring children's public ids:", ids, "| classes:", A, B)
body = json.dumps([T.get(path(A, c))[1] for c in ("options", "summary", "daily?by=student", "skills", "students", "matrix", f"students/{K1[1]}", f"students/{K1[1]}/answers")])
nums = [r[0] for r in sql(f"SELECT google_sub FROM users WHERE id IN (SELECT user_id FROM enrollments WHERE class_id = {A_ID})")]
ok(not any(n in body for n in nums) and "seed-report" not in body, "no Google id in any reply")
ok("@" not in body.replace("@", "@") or not re.search(r"[\w.]+@[\w.]+\.\w+", body), "no address in any reply")

# Does a wrong method or a changing call exist?
for m in ("POST", "PUT", "DELETE"):
    r = T.raw(m, path(A, "summary"))
    ok(r.status_code in (404, 405), f"{m} on a report: {r.status_code}")

clean()
done()
