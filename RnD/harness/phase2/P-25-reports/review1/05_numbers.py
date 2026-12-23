#!/usr/bin/env python3
"""Are the numbers true? Everything is worked out again here, straight from answer_events with this file's own SQL and
arithmetic, and compared with what the report calls say. Nothing of server/src/Reports is used.
Part "keep" moves Blizzard Room's data back in time and deletes old answers as the nightly job will; run
`python3 server/dev.py seed-reports` afterwards (the script does)."""
import datetime, math, zoneinfo
from collections import defaultdict
from common import *

forget_limits()
T = Person("seed-report-teacher")
ROOMS = {r[1]: (int(r[0]), r[2], r[3]) for r in sql("SELECT c.id, c.name, c.public_id, c.tz FROM classes c")}
path = lambda cid, what: f"/teacher/classes/{cid}/reports/{what}"
calls = [0]


def get(cid, what):
    calls[0] += 1
    if calls[0] % 70 == 0:
        forget_limits()
    st, data, _ = T.get(path(cid, what))
    if st != 200:
        raise RuntimeError(f"{what}: {st} {data}")
    return data


# What counts (REPORTS.md / SCHEMA.md "Totals"), in my own words:
BASE = "a.ctx NOT IN ('lesson','placement') AND a.flags % 2 = 0"
Q = f"a.no_answer = 0 AND a.rushed = 0 AND {BASE}"                 # a counted question
NOW = "JOIN enrollments e ON e.user_id = a.user_id AND e.class_id = a.class_id AND e.status = 'active'"


def mine(cid_n, frm, to, group="", more=""):
    """My own counts from the single answers. Returns {group key: dict}."""
    cols = f"{group + ',' if group else ''}"
    rows = sql(f"""SELECT {cols} SUM({Q}), SUM(({Q}) AND a.correct_first = 1), SUM(({Q}) AND COALESCE(a.final_correct, a.correct_first) = 1),
        SUM(a.no_answer = 0 AND a.rushed = 1 AND {BASE}), SUM(a.no_answer = 1 AND {BASE}), SUM(IF({Q}, COALESCE(a.response_ms, 0), 0)), SUM(({Q}) AND a.response_ms IS NOT NULL),
        SUM(({Q}) AND a.hints_used > 0), SUM(({Q}) AND a.whiteboard = 1), COUNT(DISTINCT IF({Q}, a.user_id, NULL)), COUNT(DISTINCT IF({Q}, a.local_day, NULL))
        FROM answer_events a {NOW} JOIN skills s ON s.skill_key = a.skill_key
        WHERE a.class_id = {cid_n} AND a.local_day BETWEEN '{frm}' AND '{to}' {more} {'GROUP BY ' + group if group else ''}""")
    n = len(group.split(",")) if group else 0
    out = {}
    for r in rows:
        v = [int(0 if x in ("NULL", "") else x) for x in r[n:]]
        q, f, got, rushed, none, ms, timed, helped, board, who, days = v
        out[tuple(r[:n]) if n > 1 else (r[0] if n else "")] = {"questions": q, "right_first": f, "right_second": got - f, "wrong": q - got, "rushed": rushed, "no_answer": none,
            "first_try": None if q < 5 else int(math.floor(100 * f / q + 0.5)), "answer_s": (ms + 500) // 1000, "average_s": round(ms / timed / 1000, 1) if timed else None, "helped": helped, "whiteboard": board,
            "_who": who, "_days": days}
    return out


NAMES = ["questions", "right_first", "right_second", "wrong", "rushed", "no_answer", "first_try", "answer_s", "helped", "whiteboard"]
same = lambda a, b, names=NAMES: all(a.get(k) == b.get(k) for k in names)
diff = lambda a, b, names=NAMES: {k: (a.get(k), b.get(k)) for k in names if a.get(k) != b.get(k)}
ZERO = {k: 0 for k in NAMES} | {"first_try": None, "_who": 0, "_days": 0}

for room in ("Aurora Room", "Blizzard Room"):
    cid_n, cid, tz = ROOMS[room]
    opts = get(cid, "options"); today = opts["today"]
    day = lambda n: (datetime.date.fromisoformat(today) + datetime.timedelta(n)).isoformat()
    print(f"\n==== {room} (today {today}, {tz}) ====")
    ok(today == datetime.datetime.now(zoneinfo.ZoneInfo(tz)).date().isoformat(), f"today is the day in the class's own time zone")
    kids = {r[1]: (int(r[0]), r[2], r[3]) for r in sql(f"SELECT u.id, u.public_id, u.display_name, u.google_sub FROM users u JOIN enrollments e ON e.user_id = u.id WHERE e.class_id = {cid_n} AND e.status = 'active'")}
    ok(len(opts["students"]) == len(kids) and {s["id"] for s in opts["students"]} == set(kids), f"options names the {len(kids)} children who are in the class now")

    for label, frm, to in (("default 14 days", day(-13), today), ("30 days", day(-29), today), ("8 weeks", day(-55), today), ("one day", day(-2), day(-2)), ("a week a month ago", day(-34), day(-28))):
        q = f"from={frm}&to={to}"
        s = get(cid, "summary?" + q) if label != "default 14 days" else get(cid, "summary")
        ok(s["range"]["from"] == frm and s["range"]["to"] == to, f"[{label}] the range is {frm} to {to}")
        m = mine(cid_n, frm, to).get("", ZERO)
        ok(same(s["totals"], m), f"[{label}] totals: {m['questions']} questions, {m['right_first']} right first, {m['right_second']} second, {m['wrong']} wrong, {m['rushed']} rushed, {m['no_answer']} no answer, {m['first_try']}%" + (f"  DIFF (report, mine) {diff(s['totals'], m)}" if not same(s["totals"], m) else ""))
        ok(s["totals"]["average_s"] == m["average_s"] or abs(s["totals"]["average_s"] - m["average_s"]) < 0.11, f"[{label}] average answer time {s['totals']['average_s']} s (mine {m['average_s']})")
        ok(s["students_active"] == m["_who"] and s["days_active"] == m["_days"] and s["students"] == len(kids), f"[{label}] {m['_who']} of {len(kids)} students active on {m['_days']} days")
        n = (datetime.date.fromisoformat(to) - datetime.date.fromisoformat(frm)).days + 1
        bf, bt = (datetime.date.fromisoformat(frm) - datetime.timedelta(n)).isoformat(), (datetime.date.fromisoformat(frm) - datetime.timedelta(1)).isoformat()
        b = mine(cid_n, bf, bt).get("", ZERO)
        # Review 2: skipped questions of a time before that reaches further back than single answers are kept: null, not a part of them
        if bf < s["range"]["today"] and (datetime.date.fromisoformat(s["range"]["today"]) - datetime.date.fromisoformat(bf)).days > 89:
            ok(s["before"]["no_answer"] is None, f"[{label}] the time before begins {bf}, before single answers are kept: its 'no answer' is null")
            b = dict(b, no_answer=None)
        ok(s["before"]["from"] == bf and s["before"]["to"] == bt and same(s["before"], b) and s["before"]["students_active"] == b["_who"], f"[{label}] the time before ({bf} to {bt}): {b['questions']} questions, {b['first_try']}%, {b['_who']} students" + ("" if same(s["before"], b) else f"  DIFF {diff(s['before'], b)}"))
        play = sql(f"SELECT COALESCE(SUM(a.games),0), COALESCE(SUM(a.play_secs),0), COALESCE(SUM(a.active_secs),0) FROM daily_student_stats a {NOW} WHERE a.class_id = {cid_n} AND a.local_day BETWEEN '{frm}' AND '{to}'")[0]
        ok([s["play"]["games"], s["play"]["play_s"], s["play"]["active_s"]] == [int(x) for x in play], f"[{label}] games and time in games as daily_student_stats has them")
        # lines
        bs = mine(cid_n, frm, to, "s.subject")
        ok(all(same(r, bs.get(r["subject"], ZERO)) and r["students"] == bs[r["subject"]]["_who"] for r in s["by_subject"]) and len(s["by_subject"]) == len([k for k, v in bs.items() if v["questions"] or v["rushed"] or v["no_answer"]]), f"[{label}] by subject")
        bl = mine(cid_n, frm, to, "a.question_grade")
        ok(all(same(r, bl.get(str(r["level"]), ZERO)) and r["students"] == bl[str(r["level"])]["_who"] for r in s["by_level"]) and len(s["by_level"]) == len(bl), f"[{label}] by question level ({sorted(bl)})")
        bg = mine(cid_n, frm, to, "a.game_id")
        gd = {r["game"]: r for r in s["by_game"]}
        bad_g = {g: (gd.get(g, {}).get("questions"), v["questions"], gd.get(g, {}).get("right_first"), v["right_first"]) for g, v in bg.items() if v["questions"] and (gd.get(g, {}).get("questions") != v["questions"] or gd.get(g, {}).get("right_first") != v["right_first"])}
        ok(not bad_g, f"[{label}] by game: questions and right first" + (f"  DIFF (report q, mine q, report right, mine right) {bad_g}" if bad_g else ""))
        ok(sum(r["questions"] for r in s["by_game"]) == m["questions"], f"[{label}] the games add up to the total ({sum(r['questions'] for r in s['by_game'])} / {m['questions']})")

        if label in ("30 days", "8 weeks"):
            # day by day
            d = get(cid, "daily?by=all&" + q); md = mine(cid_n, frm, to, "a.local_day")
            cells = {d["days"][c[0]]: c[1:] for c in d["rows"][0]["cells"]} if d["rows"] else {}
            want = {k: [v["questions"], v["right_first"], v["right_second"], v["wrong"], v["rushed"], v["no_answer"]] for k, v in md.items() if v["questions"] or v["rushed"] or v["no_answer"]}
            ok(cells == want, f"[{label}] day by day: {len(want)} days" + ("" if cells == want else f"  DIFF {[(k, cells.get(k), want.get(k)) for k in sorted(set(cells) | set(want)) if cells.get(k) != want.get(k)][:4]}"))
            for by, group, keyname in (("subject", "s.subject,a.local_day", "subject"), ("level", "a.question_grade,a.local_day", "level"), ("skill", "s.skill_id,a.local_day", "skill")):
                d = get(cid, f"daily?by={by}&" + q); md = mine(cid_n, frm, to, group)
                got = {(str(r[keyname]), d["days"][c[0]]): c[1:] for r in d["rows"] for c in r["cells"]}
                want = {k: [v["questions"], v["right_first"], v["right_second"], v["wrong"], v["rushed"], v["no_answer"]] for k, v in md.items() if v["questions"] or v["rushed"] or v["no_answer"]}
                ok(got == want, f"[{label}] day by day by {by}: {len(want)} cells" + ("" if got == want else f"  DIFF {[(k, got.get(k), want.get(k)) for k in sorted(set(got) | set(want)) if got.get(k) != want.get(k)][:4]}"))
            d = get(cid, "daily?by=student&limit=100&" + q); md = mine(cid_n, frm, to, "a.user_id,a.local_day")
            idn = {v[0]: k for k, v in kids.items()}
            got = {(r["id"], d["days"][c[0]]): c[1:] for r in d["rows"] for c in r["cells"]}
            want = {(idn[int(k[0])], k[1]): [v["questions"], v["right_first"], v["right_second"], v["wrong"], v["rushed"], v["no_answer"]] for k, v in md.items() if v["questions"] or v["rushed"] or v["no_answer"]}
            ok(got == want and len(d["rows"]) == len(kids), f"[{label}] day by day by student: {len(want)} cells, {len(d['rows'])} lines")
            d = get(cid, "daily?by=game&" + q); md = mine(cid_n, frm, to, "a.game_id,a.local_day")
            got = {(r["game"], d["days"][c[0]]): c[1:3] for r in d["rows"] for c in r["cells"]}
            want = {k: [v["questions"], v["right_first"]] for k, v in md.items() if v["questions"]}
            ok(got == want, f"[{label}] day by day by game: {len(want)} cells" + ("" if got == want else f"  DIFF {[(k, got.get(k), want.get(k)) for k in sorted(set(got) | set(want)) if got.get(k) != want.get(k)][:4]}"))

            # every student
            st = get(cid, "students?limit=100&" + q); ms = mine(cid_n, frm, to, "a.user_id"); msub = mine(cid_n, frm, to, "a.user_id,s.subject")
            act = defaultdict(dict)
            for (u, dd), v in mine(cid_n, frm, to, "a.user_id,a.local_day").items():
                if v["questions"]:
                    act[int(u)][dd] = v["questions"]
            wrong = []
            for r in st["rows"]:
                u = kids[r["id"]][0]; m1 = ms.get(str(u), ZERO)
                if not same(r, m1): wrong.append((r["name"], diff(r, m1)))
                if r["active_days"] != sum(1 for n_ in act[u].values() if n_ >= 5): wrong.append((r["name"], "active_days", r["active_days"]))
                if r["last_day"] != (max(act[u]) if act[u] else None): wrong.append((r["name"], "last_day", r["last_day"]))
                for sub in ("math", "ela"):
                    m2 = msub.get((str(u), sub), ZERO)
                    if [r[sub]["questions"], r[sub]["right_first"], r[sub]["first_try"]] != [m2["questions"], m2["right_first"], m2["first_try"]]: wrong.append((r["name"], sub))
            ok(not wrong and len(st["rows"]) == len(kids), f"[{label}] every student's line: counts, active days, last day, math and ELA" + (f"  DIFF {wrong[:4]}" if wrong else ""))

            # one game: from the single answers
            g = max(bg, key=lambda k: bg[k]["questions"])
            sg = get(cid, f"summary?{q}&game={g}"); mg = mine(cid_n, frm, to, more=f"AND a.game_id = '{g}'").get("", ZERO)
            ok(same(sg["totals"], mg), f"[{label}] only the game {g}: {mg['questions']} questions" + ("" if same(sg["totals"], mg) else f"  DIFF {diff(sg['totals'], mg)}"))
            # one subject and one level
            for flt, more in (("subject=ela", "AND s.subject = 'ela'"), ("levels=" + sorted(bl)[0].replace("0", "K"), f"AND a.question_grade = {sorted(bl)[0]}"), ("skills=" + get(cid, "skills?" + q)["rows"][0]["skill"], None)):
                if more is None:
                    more = f"AND s.skill_id = '{flt.split('=')[1]}'"
                sf = get(cid, f"summary?{q}&{flt}"); mf = mine(cid_n, frm, to, more=more).get("", ZERO)
                ok(same(sf["totals"], mf), f"[{label}] filter {flt}: {mf['questions']} questions" + ("" if same(sf["totals"], mf) else f"  DIFF {diff(sf['totals'], mf)}"))
                gsum = sum(r["questions"] for r in sf["by_game"])
                ok(gsum == mf["questions"], f"[{label}] filter {flt}: its games add up to its total ({gsum} / {mf['questions']})")

    # ---- the rule of five, everywhere
    def shares(x, at=""):
        if isinstance(x, dict):
            if "first_try" in x and "questions" in x:
                yield at, x["questions"], x["right_first"], x["first_try"]
            for k, v in x.items():
                yield from shares(v, at + "." + k)
        elif isinstance(x, list):
            for v in x:
                yield from shares(v, at + "[]")
    q = f"from={day(-55)}&to={today}"
    k_any = next(iter(kids))
    allr = [get(cid, w) for w in ("summary?" + q, "skills?" + q, "students?limit=100&" + q, "matrix?limit=100&" + q, "daily?by=skill&" + q, f"summary?from={day(-2)}&to={day(-2)}&skills=m3_area")] + [get(cid, f"students/{k}?{q}") for k in list(kids)[:6]]
    sh = [x for r in allr for x in shares(r)]
    wrongs = [x for x in sh if (x[1] < 5) != (x[3] is None) or (x[3] is not None and x[3] != int(math.floor(100 * x[2] / x[1] + 0.5)))]
    ok(not wrongs, f"a percentage stands exactly where there are 5 or more questions, and is right first / questions, rounded ({len(sh)} places, {sum(1 for x in sh if x[3] is None)} without one)" + (f"  WRONG {wrongs[:4]}" if wrongs else ""))

    # ---- mastery and trend, by hand
    def band_of(was, score, answers, days):
        ORDER = ["help", "getting", "ontrack", "mastered"]; FROM = {"help": 0, "getting": 50, "ontrack": 70, "mastered": 85}
        if answers == 0: return "none"
        if answers < 5: return "started"
        may = lambda b: b != "mastered" or (answers >= 15 and days >= 2)
        if was not in ORDER:
            at = 0
            for i, b in enumerate(ORDER):
                if score >= FROM[b] and may(b): at = i
            return ORDER[at]
        at = ORDER.index(was)
        while at < 3 and score >= FROM[ORDER[at + 1]] + 3 and may(ORDER[at + 1]): at += 1
        while at > 0 and score < FROM[ORDER[at]] - 3: at -= 1
        return ORDER[at]
    WORD = {"none": "none", "started": "not_enough", "help": "help", "getting": "getting", "ontrack": "ontrack", "mastered": "mastered"}

    def trend_of(days):
        """days: [(questions, right first)] oldest first. REPORTS.md: newer half against older half, cut between two days where the halves are most even."""
        allq = sum(d[0] for d in days); allr = sum(d[1] for d in days); n = r = 0; best = None
        for qq, rr in days:
            n += qq; r += rr
            if best is None or abs(2 * n - allq) < abs(2 * best[0] - allq): best = (n, r)
        n1, r1 = best or (0, 0); n2, r2 = allq - n1, allr - r1
        if n1 < 10 or n2 < 10: return "not_enough", None, None
        moved = r2 / n2 - r1 / n1; p = allr / allq
        real = abs(moved) * 100 >= 10 - 1e-9 and abs(moved) > 1.28 * math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))
        return ("steady" if not real else "improving" if moved > 0 else "slipping"), int(math.floor(100 * r1 / n1 + 0.5)), int(math.floor(100 * r2 / n2 + 0.5))

    frm, to = day(-55), today
    q = f"from={frm}&to={to}"
    since = (datetime.date.fromisoformat(to) - datetime.timedelta(179)).isoformat()
    raw = sql(f"""SELECT a.user_id, s.skill_id, a.question_grade, a.local_day, a.correct_first FROM answer_events a {NOW} JOIN skills s ON s.skill_key = a.skill_key
                  WHERE a.class_id = {cid_n} AND a.local_day BETWEEN '{since}' AND '{to}' AND {Q} ORDER BY a.user_id, a.occurred_at, a.id""")
    seq = defaultdict(list)
    for u, sk, lv, dd, cf in raw:
        seq[(int(u), sk, int(lv))].append((dd, int(cf)))
    mat = get(cid, "matrix?limit=100&" + q)
    cells = {(kids[r["id"]][0], c["skill"], c["level"]): c for r in mat["rows"] for c in r["cells"]}
    ok(set(cells) == set(seq), f"the map has a box for each student, skill and level with answers: {len(seq)}")
    worst = 0; off_band = []; off_trend = []; off_counts = []; exact_off = []; gaps = []
    for key, answers in seq.items():
        c = cells.get(key)
        if not c: continue
        # (1) the rule as REPORTS.md says it for builders: day by day, a day's right answers spread evenly
        S = N = 0.0; n = dcount = 0; band = "none"; per = defaultdict(lambda: [0, 0])
        for dd, cf in answers:
            per[dd][0] += 1; per[dd][1] += cf
        for dd in sorted(per):
            qd, rd = per[dd]; keep = 0.93 ** qd; w = (1 - keep) / (1 - 0.93)
            S = S * keep + w * rd / qd; N = N * keep + w; n += qd; dcount += 1
            band = band_of(band, 100 * (S + 1.5) / (N + 2), n, dcount)
        score = None if n < 5 else int(math.floor(100 * (S + 1.5) / (N + 2) + 0.5))
        if (c["score"], c["answers"], c["days"], c["last_day"]) != (score, n, dcount, max(per)): exact_off.append((key, c["score"], score, c["answers"], n))
        if c["band"] != WORD[band]: off_band.append((key, c["band"], WORD[band]))
        # (2) the rule in one sentence: answer by answer, in the order they were given
        S2 = N2 = 0.0
        for dd, cf in answers:
            S2 = 0.93 * S2 + cf; N2 = 0.93 * N2 + 1
        true = 100 * (S2 + 1.5) / (N2 + 2)
        if n >= 5:
            gaps.append(abs(c["score"] - true)); worst = max(worst, abs(c["score"] - true))
        inr = [tuple(per[dd]) for dd in sorted(per) if dd >= frm]
        t = trend_of(inr)[0]
        if c["trend"] != t: off_trend.append((key, c["trend"], t))
        if c["questions"] != sum(x[0] for x in inr) or c["right_first"] != sum(x[1] for x in inr): off_counts.append(key)
    ok(not exact_off, f"mastery score, answers, days and last day of all {len(seq)} boxes, worked out day by day as REPORTS.md says" + (f"  DIFF {exact_off[:4]}" if exact_off else ""))
    ok(not off_band, f"mastery band of all boxes (with the 3-point rule, and 'mastered' only from 15 answers on 2 days)" + (f"  DIFF {off_band[:4]}" if off_band else ""))
    ok(not off_trend, f"trend of all boxes" + (f"  DIFF {off_trend[:4]}" if off_trend else ""))
    ok(not off_counts, "questions and right first of all boxes")
    gaps.sort()
    print(f"note  against the answer-by-answer rule (the one sentence a teacher is told): the report's score is off by {sum(gaps) / len(gaps):.1f} points on average, {gaps[int(len(gaps) * .95)]:.1f} at the 95th percentile, {worst:.1f} at most ({len(gaps)} boxes with a score)")
    # against the server's own skill_state for children who were never elsewhere
    ss = {(int(r[0]), r[1], int(r[2])): (r[3], int(r[4]), int(r[5]), int(r[6])) for r in sql(f"""SELECT k.user_id, s.skill_id, k.question_grade, k.band, k.ew_right, k.ew_total, k.counted_total FROM skill_state k JOIN skills s ON s.skill_key = k.skill_key
          JOIN enrollments e ON e.user_id = k.user_id AND e.class_id = {cid_n} AND e.status = 'active' WHERE (SELECT COUNT(*) FROM enrollments x WHERE x.user_id = k.user_id) = 1""")}
    both = [(k, cells[k], v) for k, v in ss.items() if k in cells and cells[k]["answers"] == v[3]]
    bd = [(k, c["band"], WORD[v[0]]) for k, c, v in both if c["band"] != WORD[v[0]]]
    print(f"note  against skill_state (what the game itself keeps, answer by answer): {len(both)} boxes with the same number of answers, {len(bd)} with another band, e.g. {bd[:3]}")

    # ---- the children to look at
    stu = {r["id"]: r for r in get(cid, "students?limit=100&" + q)["rows"]}
    by_sub = {v[2]: k for k, v in kids.items()}
    def child(sub):
        pid = by_sub.get(sub)
        return pid and (pid, stu[pid], get(cid, f"students/{pid}?{q}"))
    for sub, what in (("seed-report-001", "ELA on the level K"), ("seed-report-002", "has barely played"), ("seed-report-026", "improving, far below level"), ("seed-report-027", "slipping in math"), ("seed-report-029", "moved up a level in math")):
        got = child(sub)
        if not got: continue
        pid, line, one = got; u = kids[pid][0]
        subj = {s["subject"]: s for s in one["subjects"]}
        print(f"note  {sub} ({what}): {line['questions']} questions, {line['first_try']}%, {line['active_days']} active days; math level {line['math']['level_name']} {line['math']['trend']} ({line['math']['before']}->{line['math']['now']}); ELA level {line['ela']['level_name']} {line['ela']['trend']} ({line['ela']['before']}->{line['ela']['now']}); bands {line['bands']}")
        for sname in ("math", "ela"):
            # my own: the level with most questions on the newest day of the subject, then the trend at that level over all its skills
            rows = sql(f"""SELECT a.question_grade, a.local_day, COUNT(*), SUM(a.correct_first) FROM answer_events a JOIN skills s ON s.skill_key = a.skill_key
                           WHERE a.user_id = {u} AND a.class_id = {cid_n} AND a.local_day BETWEEN '{frm}' AND '{to}' AND s.subject = '{sname}' AND {Q} GROUP BY 1, 2 ORDER BY 2""")
            if not rows:
                ok(line[sname]["level"] is None and line[sname]["trend"] == "not_enough", f"  {sub} {sname}: nothing, so no level and no trend"); continue
            last = max(r[1] for r in rows); lv = max((int(r[2]), int(r[0])) for r in rows if r[1] == last)[1]
            t = trend_of([(int(r[2]), int(r[3])) for r in rows if int(r[0]) == lv])
            ok((line[sname]["level"], line[sname]["trend"], line[sname]["before"], line[sname]["now"]) == (lv, *t) and (subj[sname]["level"], subj[sname]["trend"]) == (lv, t[0]),
               f"  {sub} {sname}: works at level {'K' if lv == 0 else lv}, trend {t[0]} ({t[1]}% to {t[2]}%)" + ("" if (line[sname]["level"], line[sname]["trend"]) == (lv, t[0]) else f"  REPORT {line[sname]}"))
        mo = mine(cid_n, frm, to, more=f"AND a.user_id = {u}").get("", ZERO)
        ok(same(one["totals"], mo) and one["active_days"] == line["active_days"], f"  {sub}: the student's own page has the same totals as my count ({mo['questions']} questions)" + ("" if same(one["totals"], mo) else f"  DIFF {diff(one['totals'], mo)}"))
        coins = sql(f"SELECT COALESCE(SUM(coins_earned),0), COALESCE(SUM(coins_spent),0), COALESCE(SUM(coins_gifted),0) FROM daily_student_stats WHERE user_id = {u} AND class_id = {cid_n} AND local_day BETWEEN '{frm}' AND '{to}'")[0]
        ok([one["play"]["coins_earned"], one["play"]["coins_spent"], one["play"]["coins_given"]] == [int(x) for x in coins], f"  {sub}: coins earned, spent and given")
    if "seed-report-001" in by_sub:
        pid, line, one = child("seed-report-001")
        ok(line["ela"]["level"] == 0 and line["ela"]["level_name"] == "K", "level 0 is called K")
        a0 = get(cid, f"summary?{q}&levels=0"); ak = get(cid, f"summary?{q}&levels=K"); akk = get(cid, f"summary?{q}&levels=k")
        ok(a0["totals"] == ak["totals"] == akk["totals"] and a0["totals"]["questions"] > 0, f"levels=0, K and k are the same filter ({a0['totals']['questions']} questions)")
        ok({"level": 0, "level_name": "K"} in opts["levels"], "the filter bar offers K")
        r = T.raw("GET", path(cid, f"export.csv?kind=student_skills&{q}&students={pid}"))
        ok('"K"' in r.text and '"Grade 0"' not in r.text, "the file says K, not Grade 0")
    if "seed-report-002" in by_sub:
        pid, line, one = child("seed-report-002")
        ok(all(s["mastery"]["band"] in ("not_enough", "none") and s["mastery"]["score"] is None for s in one["skills"] if s["mastery"]["answers"] < 5) and all(s["trend"]["trend"] == "not_enough" for s in one["skills"]),
           f"the child who barely played: no mastery number and no trend from {[s['mastery']['answers'] for s in one['skills']]} answers a skill")

    # ---- the single answers of one child against the table
    pid = by_sub.get("seed-report-001") or by_sub.get("seed-report-026"); u = kids[pid][0]
    rows = []; after = ""
    while True:
        d = get(cid, f"students/{pid}/answers?from={day(-13)}&to={today}&limit=100" + (f"&after={after}" if after else ""))
        rows += d["answers"]
        if not d["next"]: break
        after = d["next"]
    mineA = sql(f"""SELECT UNIX_TIMESTAMP(a.occurred_at), s.skill_id, a.question_grade, a.correct_first, COALESCE(a.final_correct, a.correct_first), a.no_answer, a.rushed, a.ctx, a.attempts, COALESCE(a.picked, ''), a.game_id
                    FROM answer_events a JOIN skills s ON s.skill_key = a.skill_key WHERE a.user_id = {u} AND a.class_id = {cid_n} AND a.local_day BETWEEN '{day(-13)}' AND '{today}' AND a.flags % 2 = 0""")
    res = lambda r: "no_answer" if r[5] == "1" else "right_first" if r[3] == "1" else "right_second" if r[4] == "1" else "wrong"
    want = sorted((r[1], int(r[2]), res(r), r[6] == "1", r[5] == "0" and r[6] == "0" and r[7] not in ("lesson", "placement"), int(r[8]), r[9], r[10]) for r in mineA)
    got = sorted((x["skill"], x["level"], x["result"], x["rushed"], x["counts"], x["tries"], x["picked"] or "", x["game"]) for x in rows)
    ok(got == want, f"the single answers of one child in 14 days: {len(want)} rows, each with its result, its tries and whether it counts")
    ok(sum(1 for x in rows if x["counts"]) == mine(cid_n, day(-13), today, more=f"AND a.user_id = {u}").get("", ZERO)["questions"], "the answers marked as counting are as many as the child's Questions")

# ---------- days: which zone, and the edge of a day ----------
print("\n==== days ====")
cid_n, cid, tz = ROOMS["Blizzard Room"]
rows = sql(f"SELECT DATE_FORMAT(occurred_at, '%Y-%m-%d %H:%i:%s'), local_day FROM answer_events WHERE class_id = {cid_n}")
z = zoneinfo.ZoneInfo(tz); offd = 0; late = 0
for at, ld in rows:
    loc = datetime.datetime.strptime(at, "%Y-%m-%d %H:%M:%S").replace(tzinfo=datetime.timezone.utc).astimezone(z)
    offd += loc.date().isoformat() != ld; late += loc.hour >= 19 or loc.hour < 5
ok(offd == 0, f"local_day of all {len(rows)} seeded answers is the date in {tz} of the moment they were given ({offd} are not); {late} of them lie in the evening or night, where UTC is already the next day")
for zone in ("Pacific/Kiritimati", "Pacific/Pago_Pago", "America/Los_Angeles"):
    sql(f"UPDATE classes SET tz = '{zone}' WHERE id = {cid_n};")
    try:
        t = get(cid, "options")["today"]; s = get(cid, "summary")
        ok(t == datetime.datetime.now(zoneinfo.ZoneInfo(zone)).date().isoformat() and s["range"]["to"] == t, f"a class in {zone}: today is {t}, and the default range ends there")
    finally:
        sql(f"UPDATE classes SET tz = '{tz}' WHERE id = {cid_n};")

# ---------- an answer stored twice, an unlikely one ----------
print("\n==== twice, and not believed ====")
one = sql(f"SELECT id, user_id, HEX(eid) FROM answer_events WHERE class_id = {cid_n} AND no_answer = 0 AND rushed = 0 AND ctx = 'break' ORDER BY id DESC LIMIT 1")[0]
try:
    sql(f"INSERT INTO answer_events (user_id, eid, class_id, occurred_at, local_day, skill_key, subject, question_grade, correct_first, game_id, received_at) SELECT user_id, eid, class_id, occurred_at, local_day, skill_key, subject, question_grade, correct_first, game_id, received_at FROM answer_events WHERE id = {one[0]};")
    ok(False, "the database refuses the same event id of the same child twice")
except RuntimeError as e:
    ok("uq_ans_eid" in str(e), "the database refuses the same event id of the same child twice (uq_ans_eid)")
today = get(cid, "options")["today"]
before = get(cid, f"summary?from={today}&to={today}&game=sled")["totals"]
kid = sql(f"SELECT user_id FROM enrollments WHERE class_id = {cid_n} AND status = 'active' LIMIT 1")[0][0]
sql(f"""INSERT INTO answer_events (user_id, eid, class_id, occurred_at, local_day, skill_key, subject, question_grade, correct_first, game_id, received_at, flags)
        VALUES ({kid}, UNHEX(MD5('rv-implausible')), {cid_n}, UTC_TIMESTAMP(), '{today}', 1, 'math', 1, 1, 'sled', UTC_TIMESTAMP(), 1), ({kid}, UNHEX(MD5('rv-implausible-2')), {cid_n}, UTC_TIMESTAMP(), '{today}', 1, 'math', 1, 0, 'sled', UTC_TIMESTAMP(), 3);""")
try:
    forget_limits()
    after = get(cid, f"summary?from={today}&to={today}&game=sled")["totals"]
    pid = sql(f"SELECT public_id FROM users WHERE id = {kid}")[0][0]
    lst = get(cid, f"students/{pid}/answers?from={today}&to={today}&game=sled")["answers"]
    ok(before == after and not lst, f"an answer the server did not believe (flags 1 or 3) is in no count from the single answers and not in the child's list ({before['questions']} -> {after['questions']})")
finally:
    sql("DELETE FROM answer_events WHERE eid IN (UNHEX(MD5('rv-implausible')), UNHEX(MD5('rv-implausible-2')));")

if "keep" not in sys.argv:
    done()

# ---------- how far back: after the nightly delete ----------
print("\n==== after 90 days (Blizzard moved 60 days back, old single answers deleted) ====")
B = 60
try:
    for t, cols in (("daily_skill_stats", ["local_day"]), ("daily_student_stats", ["local_day"]), ("daily_game_stats", ["local_day"])):
        sql(f"UPDATE {t} SET local_day = DATE_SUB(local_day, INTERVAL {B} DAY) WHERE class_id = {cid_n} ORDER BY local_day;")
    sql(f"UPDATE answer_events SET local_day = DATE_SUB(local_day, INTERVAL {B} DAY), occurred_at = DATE_SUB(occurred_at, INTERVAL {B} DAY) WHERE class_id = {cid_n};")
    day = lambda n: (datetime.date.fromisoformat(today) + datetime.timedelta(n)).isoformat()
    whole = mine(cid_n, day(-179), today).get("", ZERO)                       # before the delete: what was really done
    whole_g = mine(cid_n, day(-179), today, "a.game_id"); whole_math = mine(cid_n, day(-179), today, more="AND s.subject = 'math'").get("", ZERO)
    cut = day(-89)                                                              # Filters::RAW_DAYS: single answers of this day and later are all there
    gone = int(sql(f"SELECT COUNT(*) FROM answer_events WHERE class_id = {cid_n} AND local_day < '{cut}'")[0][0])
    sql(f"DELETE FROM answer_events WHERE class_id = {cid_n} AND local_day < '{cut}';")
    left = mine(cid_n, day(-179), today).get("", ZERO)
    print(f"note  {gone} single answers older than {cut} deleted; {left['questions']} counted questions are left of {whole['questions']}")
    forget_limits()
    q = f"from={day(-179)}&to={today}"
    s = get(cid, "summary?" + q)
    names = [n for n in NAMES if n != "no_answer"]
    ok(same(s["totals"], whole, names), f"180 days: the totals are still everything that was done ({whole['questions']} questions)" + ("" if same(s["totals"], whole, names) else f"  DIFF {diff(s['totals'], whole, names)}"))
    ok(s["totals"]["no_answer"] == left["no_answer"] and s["range"]["no_answer_from"] == cut, f"'no answer' is only what is left ({left['no_answer']} of {whole['no_answer']}), and the reply says from when ({s['range']['no_answer_from']})")
    ok(sum(r["questions"] for r in s["by_game"]) == whole["questions"], f"by game adds up to the total without a filter ({sum(r['questions'] for r in s['by_game'])})")
    # Review 2: "by game" of a part of the questions comes from the single answers. It may begin later than the page, and must say so.
    left_math = mine(cid_n, cut, today, more="AND s.subject = 'math'").get("", ZERO)
    sm = get(cid, "summary?subject=math&" + q)
    gsum = sum(r["questions"] for r in sm["by_game"])
    ok(sm["totals"]["questions"] == whole_math["questions"], f"subject=math over 180 days: the total is everything that was done ({whole_math['questions']})")
    ok(sm.get("by_game_from") == cut and sm["range"]["from"] == day(-179), f"subject=math over 180 days: the reply says that the games begin on {sm.get('by_game_from')} (the page on {sm['range']['from']})")
    ok(gsum == left_math["questions"], f"subject=math over 180 days: the games add up to what was done from that day on  GOT games {gsum}, mine {left_math['questions']}")
    dg = get(cid, "daily?by=game&subject=math&" + q)
    dsum = sum(r["total"]["questions"] for r in dg["rows"])
    ok(dg["range"]["from"] == cut and dg["range"]["asked_from"] == day(-179) and dsum == left_math["questions"], f"daily?by=game&subject=math over 180 days: {dsum} questions, mine {left_math['questions']}; the reply says its range begins {dg['range']['from']}")
    old = get(cid, f"summary?subject=math&from={day(-179)}&to={day(-120)}")
    ok(old.get("by_game_from", 0) is None and old["by_game"] == [], "subject=math, dates all older than the single answers: no games, and by_game_from says null")
    ok(T.code(f"/teacher/classes/{cid}/reports/daily?by=game&subject=math&from={day(-179)}&to={day(-120)}") == "422 invalid", "and the days by game refuse such dates")
    nf = get(cid, "summary?" + q)
    ok(nf.get("by_game_from") == day(-179), "without a filter the games reach as far back as the page")
    sg = get(cid, "summary?game=sled&" + q)
    ok(sg["range"]["from"] == cut and sg["range"]["asked_from"] == day(-179) and sg["before"] is None, f"game=sled: the reply says it begins on {sg['range']['from']} and gives no 'time before'")
    s90 = get(cid, f"summary?from={day(-89)}&to={today}")
    b = s90["before"]
    ok(b["no_answer"] is None and b["questions"] > 0, f"90 days: 'no answer' of the time before is null, since its single answers are gone (questions {b['questions']})")
    whole_b = get(cid, f"summary?from={day(-29)}&to={today}")["before"]
    ok(whole_b["no_answer"] is not None, "30 days: the time before is whole, so its 'no answer' is a number")
    pid = sql(f"SELECT u.public_id FROM users u WHERE u.google_sub = 'seed-report-026'")[0][0]
    one = get(cid, f"students/{pid}?{q}"); onem = get(cid, f"students/{pid}?subject=ela&{q}")
    ok(sum(g["questions"] for g in one["games"]) == one["totals"]["questions"], "one student, 180 days: games add up to the total")
    uid = sql("SELECT id FROM users WHERE google_sub = 'seed-report-026'")[0][0]
    mine_ela = mine(cid_n, cut, today, more=f"AND s.subject = 'ela' AND a.user_id = {uid}").get("", ZERO)
    ok(onem.get("games_from") == cut and sum(g["questions"] for g in onem["games"]) == mine_ela["questions"], f"one student, subject=ela, 180 days: the games begin on {onem.get('games_from')} and add up to what was done since  GOT {sum(g['questions'] for g in onem['games'])}, mine {mine_ela['questions']}, total {onem['totals']['questions']}")
    mat = get(cid, "matrix?limit=100&" + q)
    ok(sum(c["questions"] for r in mat["rows"] for c in r["cells"]) == whole["questions"], "the map still counts every question of the 180 days")
finally:
    out = dev("seed-reports")
    print("note  seeded again:", out.strip().splitlines()[-1])
forget_limits()
done()
