#!/usr/bin/env python3
"""Abuse and cost: the rate limit, hostile filter values on every call, paging, and a class of 40 with a whole year.
    python3 03_abuse.py            limit + hostile values + paging
    python3 03_abuse.py bigonly    only the big class
    python3 03_abuse.py big        also builds the big class, times every call and watches the memory of the PHP workers
Removes what it made."""
import datetime, threading
from common import *

BIG = "big" in sys.argv or "bigonly" in sys.argv
forget_limits()
T = Person("seed-report-teacher"); O = Person("seed-teacher-1")
ROOMS = {r[1]: (int(r[0]), r[2]) for r in sql("SELECT c.id, c.name, c.public_id FROM classes c")}
A_ID, A = ROOMS["Aurora Room"]; P1_ID, P1 = ROOMS["Pinecone Room"]
path = lambda cid, what: f"/teacher/classes/{cid}/reports/{what}"
K1 = sql("SELECT public_id FROM users WHERE google_sub = 'seed-report-001'")[0][0]
today = T.get(path(A, "options"))[1]["today"]
day = lambda n: (datetime.date.fromisoformat(today) + datetime.timedelta(n)).isoformat()


def clean():
    sql("""DELETE d FROM daily_skill_stats d JOIN classes c ON c.id = d.class_id JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE 'seed-rv-%';
           DELETE d FROM daily_student_stats d JOIN classes c ON c.id = d.class_id JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE 'seed-rv-%';
           DELETE d FROM daily_game_stats d JOIN classes c ON c.id = d.class_id JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE 'seed-rv-%';
           DELETE d FROM answer_events d JOIN classes c ON c.id = d.class_id JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE 'seed-rv-%';
           DELETE FROM classes WHERE owner_user_id IN (SELECT id FROM users WHERE google_sub LIKE 'seed-rv-%');
           DELETE FROM users WHERE google_sub LIKE 'seed-rv-%'; DELETE FROM rate_limits;""")


clean()
sql(person_sql("seed-rv-co", "Rv Co", "teacher", "approved") + f"INSERT INTO class_staff (class_id, user_id, staff_role, added_at) SELECT {A_ID}, id, 'coteacher', UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-rv-co';")
CO = Person("seed-rv-co")

def small():
    # ---------- the limit ----------
    print("== the limit on reports ==")
    forget_limits()
    while int(time.time()) % 60 > 40:            # all of it inside one minute of the clock
        time.sleep(1)
    codes = [T.raw("GET", path(A, "summary")).status_code for _ in range(95)]
    first = codes.index(429) + 1 if 429 in codes else None
    ok(first == 91, f"the 91st report inside a minute is refused (first refusal: number {first})")
    r = T.raw("GET", path(A, "summary"))
    ok(r.status_code == 429 and r.headers.get("Retry-After", "").isdigit() and 1 <= int(r.headers["Retry-After"]) <= 60, f"429 with Retry-After {r.headers.get('Retry-After')}: {r.text[:120]}")
    ok(CO.code(path(A, "summary")) == "200", "a co-teacher of the same class is not slowed by it (the limit is per account)")
    ok(O.code(path(P1, "summary")) == "200", "nor another teacher")
    ok(T.code(f"/teacher/classes/{A}/students") == "200", "the teacher's other pages still answer")
    ok(T.code(path(A, "export.csv?kind=students")) == "200", "a file is counted apart (rule 'export')")
    ok(T.code(path(A, "daily?by=nope")).startswith("422"), "a refused 'by' is answered before the limit is asked")
    n0 = int(sql("SELECT COALESCE(SUM(hits),0) FROM rate_limits WHERE bucket LIKE 'report:%'")[0][0])
    O.get(path(A, "summary")); Person().get(path(A, "summary")); Person("seed-report-001").get(path(A, "summary"))
    n1 = int(sql("SELECT COALESCE(SUM(hits),0) FROM rate_limits WHERE bucket LIKE 'report:%'")[0][0])
    ok(n1 == n0, "a stranger, a student and nobody are turned away before anything is counted or read")
    forget_limits()
    codes = [T.raw("GET", path(A, "export.csv?kind=class_days")).status_code for _ in range(32)]
    ok(codes.index(429) == 30 if 429 in codes else False, f"the 31st file inside an hour is refused (first refusal at {codes.index(429) + 1 if 429 in codes else None})")
    forget_limits()
    # does it fail open? Take the counter's table away for a moment.
    sql("RENAME TABLE rate_limits TO rate_limits_rv;")
    try:
        r = T.raw("GET", path(A, "summary"))
        ok(r.status_code >= 500, f"without its counter a report is refused, not served ({r.status_code} {r.text[:80]})")
    finally:
        sql("RENAME TABLE rate_limits_rv TO rate_limits;")

    # ---------- hostile values ----------
    print("\n== hostile values in every filter ==")
    EVIL = ["'", "\"", "\\", "' OR '1'='1", "1 OR 1=1", "1;DROP TABLE users--", "1) UNION SELECT email,2,3 FROM users--", "%00", "\x00", "a" * 2001, "a" * 1999, "Ä", "💥", "-1", "0", "1e9", "0x41", "2026-02-30", "9999-12-31",
            "2026-12-01T00:00", " ", ",", ",,,", "K,k,0,00,05,99,100", "math,ela", "true", "null", "[]", "{}", "../../etc/passwd", "<script>alert(1)</script>", "${7*7}", "%s%s%n", "user_id", "a.user_id; --", "local_day DESC"]
    PARAMS = ["from", "to", "students", "subject", "skills", "levels", "game", "safe", "by", "limit", "offset", "after", "kind", "sort", "order", "class_id", "user_id", "students[]", "skills[0]", "from[a]"]
    CALLS = ["options", "summary", "daily", "daily?by=student", "daily?by=game", "skills", "students", "matrix", f"students/{K1}", f"students/{K1}/answers", "export.csv?kind=students", "export.csv?kind=class_days"]
    import urllib.parse
    seen = {}; worst = []; n = 0
    for call in CALLS:
        for prm in PARAMS:
            for v in EVIL:
                if n % 80 == 0:
                    forget_limits()
                n += 1
                url = path(A, call) + ("&" if "?" in call else "?") + urllib.parse.quote(prm, safe="[]") + "=" + urllib.parse.quote(v)
                r = T.raw("GET", url)
                seen[r.status_code] = seen.get(r.status_code, 0) + 1
                if r.status_code >= 500 or (r.status_code == 200 and v.strip(" ,") != "" and prm in ("students", "class_id", "user_id", "sort", "order", "students[]", "skills[0]", "from[a]")):      # a list of nothing is "no filter"
                    worst.append((call, prm, v[:30], r.status_code))
    print(f"note  {n} calls, by status: {seen}")
    ok(not [w for w in worst if w[3] >= 500], "no hostile value makes the server fail (5xx)" + (f"  GOT {worst[:8]}" if worst else ""))
    ok(not [w for w in worst if w[3] == 200], "a filter the report does not know, or a student filter with junk, is never simply ignored" + (f"  GOT {[w for w in worst if w[3] == 200][:8]}" if worst else ""))
    forget_limits()
    for q, want in (("skills=" + ",".join(["m1_add20"] * 80), "200"), ("skills=" + ",".join(f"x{i}" for i in range(61)), "422"), ("students=" + ",".join(f"x{i}" for i in range(61)), "422"), ("levels=" + ",".join(str(i % 6) for i in range(200)), "200"),
                    (f"from={day(-365)}&to={today}", "200"), (f"from={day(-366)}&to={today}", "422"), ("from=2020-01-01&to=2020-12-31", "200"), ("from=2099-01-01", "422"), (f"to=2099-01-01", "200"), ("from=1999-01-01&to=1999-02-01", "422"),
                    (f"from={today}&to={day(-1)}", "422")):
        got = T.code(path(A, "summary?" + q))
        ok(got.startswith(want), f"summary?{q[:60]}: {got}")
    st, d, _ = T.get(path(A, "summary?to=2099-01-01"))
    ok(d["range"]["to"] == today, f"a last day in the future becomes today ({d['range']['to']})")
    log = os.path.expanduser(f"~/.local/share/snowday-dev/{os.environ.get('SNOWDAY_DEV_NAME', 'default')}/php-error.log")
    tail = open(log, errors="replace").read()[-3000:] if os.path.exists(log) else ""
    print("note  the PHP error log ends with:", tail[-600:].replace("\n", " | ") or "(nothing)")

    # ---------- paging ----------
    print("\n== paging ==")
    forget_limits()
    for q, want in (("limit=100", "200"), ("limit=101", "422"), ("limit=0", "422"), ("limit=-1", "422"), ("limit=1e2", "422"), ("after=zz", "422"), ("after=" + "f" * 32, "200"), ("after=" + "f" * 33, "422"), ("offset=5", "422")):
        got = T.code(path(A, f"students/{K1}/answers?{q}"))
        ok(got.startswith(want), f"answers?{q}: {got}")
    for q, want in (("limit=100", "200"), ("limit=101", "422"), ("limit=0", "422"), ("offset=9999", "200"), ("offset=10000", "422"), ("offset=-1", "422")):
        got = T.code(path(A, f"matrix?{q}"))
        ok(got.startswith(want), f"matrix?{q}: {got}")
    # every answer exactly once through the pages
    seen_at = []; after = ""; pages = 0
    total = int(sql(f"SELECT COUNT(*) FROM answer_events a JOIN users u ON u.id = a.user_id WHERE u.public_id = '{K1}' AND a.class_id = {A_ID} AND a.flags % 2 = 0 AND a.local_day BETWEEN '{day(-89)}' AND '{today}'")[0][0])
    while True:
        d = T.get(path(A, f"students/{K1}/answers?from={day(-89)}&to={today}&limit=100" + (f"&after={after}" if after else "")))[1]
        seen_at += [(x["at"], x["skill"], x["question"], x["picked"]) for x in d["answers"]]; pages += 1
        if not d["next"] or pages > 60:
            break
        after = d["next"]
        if pages % 40 == 0:
            forget_limits()
    ok(len(seen_at) == total, f"the pages of one child's answers hold each answer once: {len(seen_at)} of {total} in {pages} pages")
    ok(all(seen_at[i][0] >= seen_at[i + 1][0] for i in range(len(seen_at) - 1)), "newest first, all the way")


if "bigonly" not in sys.argv:
    small()

if not BIG:
    clean(); done()

# ---------- a class of 40 with a whole year ----------
print("\n== a class of 40 with a whole year ==")
sql(person_sql("seed-rv-big", "Rv Big", "teacher", "approved"))
BT = Person("seed-rv-big")
r = BT.raw("POST", "/teacher/classes", {"name": "Rv Big Room", "grade": 3, "domain_lock": "any"})
big = sql("SELECT c.id, c.public_id FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub = 'seed-rv-big'")[0]
BID, BIGC = int(big[0]), big[1]
sql("".join(person_sql(f"seed-rv-kid{i:02d}", f"Kid {i:02d}", public=f"rvkid{i:02d}00000") for i in range(40))
    + f"INSERT INTO enrollments (class_id, user_id, status, joined_at) SELECT {BID}, id, 'active', UTC_TIMESTAMP() FROM users WHERE google_sub LIKE 'seed-rv-kid%';")
keys = [r[0] for r in sql("SELECT skill_key FROM skills WHERE skill_id LIKE 'm3%' OR skill_id LIKE 'e3%' ORDER BY skill_key LIMIT 12")]
t0 = time.time()
sql(f"""INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade, total, right_first, got_there, rapid_count, attempts_sum, ms_sum, ms_count, help_count, wb_count)
        SELECT u.id, DATE_SUB('{today}', INTERVAL d.seq DAY), {BID}, k.skill_key, 3, 6, 4, 5, 1, 8, 30000, 6, 1, 0
        FROM users u JOIN seq_0_to_365 d JOIN (SELECT skill_key FROM skills WHERE skill_key IN ({','.join(keys)})) k WHERE u.google_sub LIKE 'seed-rv-kid%';
        INSERT INTO daily_student_stats (user_id, local_day, class_id, answers, right_first, games, play_secs, active_secs) SELECT u.id, DATE_SUB('{today}', INTERVAL d.seq DAY), {BID}, 72, 48, 5, 900, 1200
        FROM users u JOIN seq_0_to_365 d WHERE u.google_sub LIKE 'seed-rv-kid%';
        INSERT INTO daily_game_stats (user_id, local_day, class_id, game_id, plays, secs, answers, right_first) SELECT u.id, DATE_SUB('{today}', INTERVAL d.seq DAY), {BID}, g.g, 1, 180, 14, 9
        FROM users u JOIN seq_0_to_365 d JOIN (SELECT 'snowball' g UNION SELECT 'sled' UNION SELECT 'bakery' UNION SELECT 'fishing' UNION SELECT 'skating') g WHERE u.google_sub LIKE 'seed-rv-kid%';
        INSERT INTO answer_events (user_id, eid, class_id, occurred_at, local_day, skill_key, subject, question_grade, correct_first, final_correct, no_answer, rushed, response_ms, game_id, received_at)
        SELECT u.id, UNHEX(MD5(CONCAT(u.id, '-', d.seq, '-', n.seq, '-', k.skill_key))), {BID}, DATE_SUB('{today} 15:00:00', INTERVAL d.seq DAY), DATE_SUB('{today}', INTERVAL d.seq DAY), k.skill_key, 'math', 3, n.seq % 3 <> 0, 1, n.seq % 30 = 0, n.seq % 17 = 0, 5000,
               ELT(1 + n.seq % 5, 'snowball', 'sled', 'bakery', 'fishing', 'skating'), UTC_TIMESTAMP()
        FROM users u JOIN seq_0_to_89 d JOIN seq_0_to_5 n JOIN (SELECT skill_key FROM skills WHERE skill_key IN ({','.join(keys)})) k WHERE u.google_sub LIKE 'seed-rv-kid%';""")
sizes = sql(f"SELECT (SELECT COUNT(*) FROM daily_skill_stats WHERE class_id = {BID}), (SELECT COUNT(*) FROM answer_events WHERE class_id = {BID})")[0]
print(f"note  built in {time.time() - t0:.0f} s: {sizes[0]} rows of daily totals by skill, {sizes[1]} single answers")


def workers():
    """The PHP web server of the dev copy and its worker processes."""
    home = os.path.expanduser(f"~/.local/share/snowday-dev/{os.environ.get('SNOWDAY_DEV_NAME', 'default')}/state.json")
    pid = str(json.load(open(home))["web_pid"])
    kids = subprocess.run(["pgrep", "-P", pid], capture_output=True, text=True).stdout.split()
    return [pid] + kids


def rss():
    n = 0
    for p in workers():
        try:
            n = max(n, int(re.search(r"VmRSS:\s+(\d+)", open(f"/proc/{p}/status").read()).group(1)))
        except Exception:
            pass
    return n / 1024


def watched(p, url):
    top = [rss()]; stop = threading.Event()
    def look():
        while not stop.is_set():
            top[0] = max(top[0], rss()); time.sleep(0.02)
    before = rss(); th = threading.Thread(target=look); th.start()
    t = time.perf_counter(); r = p.raw("GET", url); ms = (time.perf_counter() - t) * 1000
    stop.set(); th.join()
    return r, ms, before, top[0]


year = f"from={day(-365)}&to={today}"; q90 = f"from={day(-89)}&to={today}"
kid0 = "rvkid0000000"
rows = []
for name, url in (("options", "options"), ("summary 90d", "summary?" + q90), ("summary 1y", "summary?" + year), ("daily all 1y", "daily?by=all&" + year), ("daily skill 1y", "daily?by=skill&" + year),
                  ("daily student 1y", "daily?by=student&limit=100&" + year), ("daily game 1y", "daily?by=game&" + year), ("skills 1y", "skills?" + year), ("students 1y", "students?limit=100&" + year),
                  ("matrix 1y", "matrix?limit=100&" + year), ("one student 1y", f"students/{kid0}?" + year), ("answers 90d", f"students/{kid0}/answers?limit=100&" + q90),
                  ("summary game 90d", "summary?game=snowball&" + q90), ("skills game 90d", "skills?game=snowball&" + q90), ("daily game+subject 90d", "daily?by=game&subject=math&" + q90),
                  ("summary levels 1y", "summary?levels=3&" + year), ("answers game none", f"students/{kid0}/answers?game=town&" + q90),
                  ("file students 1y", "export.csv?kind=students&" + year), ("file student_skills 1y", "export.csv?kind=student_skills&" + year), ("file class_days 1y", "export.csv?kind=class_days&" + year),
                  ("file student_days 90d", "export.csv?kind=student_days&" + q90), ("file student_days 1y", "export.csv?kind=student_days&" + year)):
    forget_limits()
    r, ms, before, top = watched(BT, path(BIGC, url))
    rows.append((name, r.status_code, ms, len(r.content), before, top))
    print(f"note  {name:26} {r.status_code}  {ms:7.0f} ms  {len(r.content) / 1024:9.0f} KB  worker memory {before:5.0f} -> {top:5.0f} MB" + ("" if r.status_code == 200 else "  " + r.text[:160]))
ok(all(r[1] == 200 for r in rows), "every call answers for the big class")
# Review 2: 2 s for what a page waits for; a file of a whole year (30 an hour at most, made on disk) may take 10 s.
slow = [(r[0], round(r[2])) for r in rows if r[2] > (10000 if r[0].startswith("file") else 2000)]
busy = os.getloadavg()[0] > (os.cpu_count() or 1)
if busy:
    print(f"note  the computer is busy with other work (load {os.getloadavg()[0]:.0f} on {os.cpu_count()} cores): times say nothing now  {slow}")
else:
    ok(not slow, f"no report takes over 2 s and no file over 10 s on this computer" + (f"  GOT {slow}" if slow else ""))
heavy = [(r[0], round(r[5])) for r in rows if r[5] > 128]
ok(not heavy, "no worker grows past 128 MB (a usual limit on shared hosting)" + (f"  GOT {heavy}" if heavy else ""))
# several at once, as an impatient teacher with five tabs would
forget_limits()
import concurrent.futures
t = time.perf_counter()
with concurrent.futures.ThreadPoolExecutor(8) as ex:
    res = list(ex.map(lambda i: BT.raw("GET", path(BIGC, "export.csv?kind=student_days&" + year + f"&subject={'math' if i % 2 else 'ela'}")).status_code, range(8)))
took = time.perf_counter() - t
t = time.perf_counter(); st_other = O.code(path(P1, "summary")); other_ms = (time.perf_counter() - t) * 1000
print(f"note  8 year files at once: {res} in {took:.1f} s; another teacher's summary right after: {st_other} in {other_ms:.0f} ms")
clean()
done()
