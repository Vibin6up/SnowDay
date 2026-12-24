"""Review 2 of P-25: can a number about fewer than 5 children be read from the projector form (safe=1)?

    SNOWDAY_REPO=<clone> python3 09_differencing.py            the two seeded classes
    SNOWDAY_REPO=<clone> python3 09_differencing.py six        Blizzard Room cut down to 6 children first (put back afterwards)

Truth is the plain reply of the same call (the teacher's own screen); 05_numbers.py compares that one with answer_events.
Part 1 and 2: a figure straight in a reply (FAIL when found). Part 3: figures worked out from two or more replies
("differencing"); these are counted and printed as "found", and the script exits 1 when any is found.
"""
import csv, datetime, io, sys
from common import Person, done, forget_limits, note, ok, sql, bad

FEW = 5
T = Person("seed-report-teacher")
calls = 0


def get(cid, call, **q):
    global calls
    calls += 1
    if calls % 70 == 0:
        forget_limits()
    qs = "&".join(f"{k}={v}" for k, v in q.items() if v not in (None, ""))
    st, data, _ = T.get(f"/teacher/classes/{cid}/reports/{call}" + ("?" + qs if qs else ""))
    return data if st == 200 else {"_status": st, "_error": data}


def rng(a, b):
    return {"from": a.isoformat(), "to": b.isoformat()}


def few(n):
    return 0 < n < FEW


found = []                      # (class, how, group size, what came out, truth)


def minus(a, *others):
    return {k: a[k] - sum(o[k] for o in others) for k in ("questions", "right_first", "wrong")}


def brief(t):
    return {k: t[k] for k in ("questions", "right_first", "wrong")}


def study(name, cid):
    o = get(cid, "options")
    today = datetime.date.fromisoformat(o["today"])
    day = lambda n: today - datetime.timedelta(days=n)
    ranges = {"today": (today, today), "7 days": (day(6), today), "14 days": (day(13), today), "30 days": (day(29), today), "56 days": (day(55), today)}
    singles = {f"day {day(n)}": (day(n), day(n)) for n in range(0, 21)}
    games = [g["game"] for g in o["games"]]
    skills = o["skills"]

    # ---------- 1. straight in a reply: summary ----------
    wrong = shown = hidden = 0
    filters = [{}] + [{"subject": s} for s in ("math", "ela")] + [{"game": g} for g in games]
    plan = [(r, f) for r in {**ranges, **singles}.items() for f in filters] + [(r, {"skills": k["code"]}) for r in list(ranges.items())[2:] + list(singles.items())[:3] for k in skills]
    seen = {}
    for (rname, (a, b)), f in plan:
        plain, safe = get(cid, "summary", **rng(a, b), **f), get(cid, "summary", **rng(a, b), **f, safe=1)
        if "_status" in plain or "_status" in safe:
            if plain.get("_status") != safe.get("_status"):
                wrong += 1; note(f"{name} {rname} {f}: plain {plain.get('_status')}, safe {safe.get('_status')}")
            continue
        seen[(rname, tuple(f.items()))] = (plain, safe)
        n = plain["students_active"]
        if few(n):
            hidden += 1
            if safe["totals"] is not None or safe["students_active"] is not None or safe["by_subject"] or safe["by_game"] or any((safe["play"] or {}).values()) or safe["days_active"] is not None:
                wrong += 1; note(f"{name} {rname} {f}: {n} children, and the projector form shows {safe['totals']}")
        else:
            shown += 1
            # nobody with a counted question, but somebody hurried or skipped: the form withholds that too, which is the careful way
            if safe["totals"] != plain["totals"] and not (n == 0 and safe["totals"] is None and safe["few"]):
                wrong += 1; note(f"{name} {rname} {f}: {n} children, totals differ or are missing")
        for line in (safe["by_subject"] or []) + (safe["by_game"] or []):
            if line["students"] < FEW:
                wrong += 1; note(f"{name} {rname} {f}: a line of {line['students']} children")
        pb = plain["before"]
        if pb and few(pb["students_active"]) and safe["before"] is not None:
            wrong += 1; note(f"{name} {rname} {f}: time before of {pb['students_active']} children is shown")
        if safe["by_level"] is not None:
            wrong += 1
    ok(wrong == 0, f"{name}: summary safe=1, {len(plan)} filters and dates: nothing straight about fewer than {FEW} children ({hidden} withheld as a whole, {shown} shown)")

    # ---------- 2. straight in a reply: day by day, and the remainder inside one list ----------
    def children(a, b, **f):
        """day -> set of children with a counted question, from the teacher's own 'by student'."""
        d = get(cid, "daily", by="student", limit=100, **rng(a, b), **f)
        out = {}
        for r in d.get("rows", []):
            for c in r["cells"]:
                if c[1]:
                    out.setdefault(d["days"][c[0]], set()).add(r["id"])
        return out

    wrong = cells = rest_small = 0
    for rname in ("14 days", "56 days"):
        a, b = ranges[rname]
        for by, lines in (("all", [({}, None)]), ("subject", [({"subject": s}, s) for s in ("math", "ela")]), ("game", [({"game": g}, g) for g in games]), ("skill", [({"skills": k["code"]}, k["code"]) for k in skills])):
            safe = get(cid, "daily", by=by, safe=1, **rng(a, b))
            key = {"all": None, "subject": "subject", "game": "game", "skill": "skill"}[by]
            for f, want in lines:
                row = next((r for r in safe["rows"] if key is None or r.get(key) == want), None)
                if row is None:
                    continue
                who = children(a, b, **f)
                everyone = set().union(*who.values()) if who else set()
                if len(everyone) < FEW:
                    wrong += 1; note(f"{name} {rname} by {by} {want}: a line of {len(everyone)} children")
                shown_days = set()
                for c in row["cells"]:
                    d = safe["days"][c[0]]; shown_days.add(d); cells += 1
                    if len(who.get(d, ())) < FEW:
                        wrong += 1; note(f"{name} {rname} by {by} {want} {d}: a day of {len(who.get(d, ()))} children is shown")
                left = set().union(*[v for d, v in who.items() if d not in shown_days]) if set(who) - shown_days else set()
                if few(len(left)) and shown_days:
                    rest_small += 1; note(f"{name} {rname} by {by} {want}: total minus the days shown is about {len(left)} children")
    ok(wrong == 0, f"{name}: daily safe=1 by all, subject, game, skill: {cells} day boxes, none about fewer than {FEW} children")
    ok(rest_small == 0, f"{name}: in no line is 'total minus the days shown' about fewer than {FEW} children")

    # lines of one filter inside another: by game within a subject, by subject and by skill within one game
    wrong = cells = 0
    a, b = ranges["56 days"]
    for by, key, base, lines in (("game", "game", {"subject": "math"}, [({"game": g}, g) for g in games]), ("subject", "subject", {"game": "sled"}, [({"subject": x}, x) for x in ("math", "ela")]),
                                 ("skill", "skill", {"game": "sled"}, [({"skills": k["code"]}, k["code"]) for k in skills])):
        safe = get(cid, "daily", by=by, safe=1, **rng(a, b), **base)
        for f, want in lines:
            row = next((r for r in safe.get("rows", []) if r.get(key) == want), None)
            if row is None:
                continue
            who = children(a, b, **base, **f)
            for c in row["cells"]:
                cells += 1
                if len(who.get(safe["days"][c[0]], ())) < FEW:
                    wrong += 1; note(f"{name} by {by} within {base} {want} {safe['days'][c[0]]}: a day of {len(who.get(safe['days'][c[0]], ()))} children is shown")
    ok(wrong == 0, f"{name}: daily safe=1, lines within another filter: {cells} day boxes, none about fewer than {FEW} children")
    # a filter that leaves fewer than five children: no call may answer with a line
    wrong = tried = 0
    for k in skills:
        n = get(cid, "summary", **rng(a, b), skills=k["code"]).get("students_active")
        if n is None or not few(n):
            continue
        tried += 1
        for call, more in (("daily", {"by": "all"}), ("daily", {"by": "subject"}), ("daily", {"by": "skill"}), ("daily", {"by": "game"}), ("skills", {})):
            got = get(cid, call, safe=1, **rng(a, b), skills=k["code"], **more)
            if got.get("rows"):
                wrong += 1; note(f"{name} {call} {more} of \"{k['name']}\" ({n} children): {str(got['rows'])[:160]}")
    ok(wrong == 0, f"{name}: {tried} skills of 1 to 4 children over 56 days: day by day (four ways) and /skills answer with no line at all")

    # the lists of the summary and of /skills: total minus the lines shown
    wrong = 0
    for rname, (a, b) in {**ranges, **dict(list(singles.items())[:7])}.items():
        plain, safe = get(cid, "summary", **rng(a, b)), get(cid, "summary", **rng(a, b), safe=1)
        if safe.get("totals") is None:
            continue
        for part, key in (("by_subject", "subject"), ("by_game", "game")):
            gone = [l for l in plain[part] if l[key] not in {x[key] for x in safe[part]} and l["questions"]]
            if gone and safe[part] and sum(l["students"] for l in gone) < FEW:
                wrong += 1; note(f"{name} {rname} {part}: what is left out is about {sum(l['students'] for l in gone)} children at most: {[l[key] for l in gone]}")
        ps, ss = get(cid, "skills", **rng(a, b)), get(cid, "skills", **rng(a, b), safe=1)
        if any(r["students"] < FEW for r in ss["rows"]):
            wrong += 1; note(f"{name} {rname} skills: a line of fewer than {FEW}")
        names = {r["name"] for r in ss["rows"]}
        gone = [r for r in ps["rows"] if r["name"] not in names and r["questions"]]
        if gone and ss["rows"] and sum(r["students"] for r in gone) < FEW:
            wrong += 1; note(f"{name} {rname} skills: the lines left out are about {sum(r['students'] for r in gone)} children at most: {sorted({r['name'] for r in gone})}")
    ok(wrong == 0, f"{name}: summary lists and /skills: 'total minus the lines shown' is never about fewer than {FEW} children")

    # ---------- 3. worked out from more than one reply ----------
    S = lambda a, b, **f: get(cid, "summary", **rng(a, b), **f, safe=1)
    P = lambda a, b, **f: get(cid, "summary", **rng(a, b), **f)

    def tell(how, n, got, truth):
        found.append((name, how, n, got, brief(truth)))
        if got != brief(truth):
            note(f"   (worked out {got}, the truth is {brief(truth)}: not exact)")

    # (a) the whole class minus one subject = the other subject
    for rname, (a, b) in {**ranges, **singles}.items():
        whole = S(a, b)
        if whole.get("totals") is None:
            continue
        for s, other in (("math", "ela"), ("ela", "math")):
            one, truth = S(a, b, subject=s), P(a, b, subject=other)
            if one.get("totals") is not None and few(truth["students_active"]):
                tell(f"(a) {rname}: all subjects minus {s} = {other}", truth["students_active"], minus(whole["totals"], one["totals"]), truth["totals"])

    # (b) the whole class minus every game that may be shown alone = the game of a few
    for rname, (a, b) in {**ranges, **dict(list(singles.items())[:10])}.items():
        whole = S(a, b)
        if whole.get("totals") is None:
            continue
        alone = {g: S(a, b, game=g) for g in games}
        truth = {g: P(a, b, game=g) for g in games}
        dark = [g for g in games if alone[g].get("totals") is None and truth[g].get("totals", {}).get("questions")]
        if len(dark) == 1 and few(truth[dark[0]]["students_active"]) and all("_status" not in v for v in alone.values()):
            tell(f"(b) {rname}: all games minus each game shown alone = {dark[0]}", truth[dark[0]]["students_active"],
                 minus(whole["totals"], *[v["totals"] for g, v in alone.items() if v.get("totals")]), truth[dark[0]]["totals"])

    # (c) a subject minus "every skill but one" = that one skill
    for rname in ("14 days", "56 days"):
        a, b = ranges[rname]
        rows = get(cid, "skills", **rng(a, b))["rows"]
        per = {}
        for r in rows:
            per.setdefault(r["skill"], set())
        for s in ("math", "ela"):
            whole = S(a, b, subject=s)
            if whole.get("totals") is None:
                continue
            mine = [k for k in skills if k["subject"] == s]
            for k in mine:
                truth = P(a, b, skills=k["skill"])
                if "_status" in truth or not few(truth["students_active"]):
                    continue
                others = [x["code"] for x in mine if x is not k]
                parts = [S(a, b, skills=",".join(others[i:i + 60])) for i in range(0, len(others), 60)]
                if all(p.get("totals") is not None for p in parts):
                    tell(f"(c) {rname}: {s} minus every other skill = \"{k['name']}\"", truth["students_active"], minus(whole["totals"], *[p["totals"] for p in parts]), truth["totals"])

    # (c2) the same with two clicks: a skill of a few together with a skill of many, then the skill of many alone
    for rname in ("14 days", "56 days"):
        a, b = ranges[rname]
        for s in ("math", "ela"):
            mine = [k for k in skills if k["subject"] == s]
            sizes = {k["code"]: (P(a, b, skills=k["code"]).get("students_active") or 0) for k in mine}
            big = max(mine, key=lambda k: sizes[k["code"]])
            if sizes[big["code"]] < FEW:
                continue
            alone = S(a, b, skills=big["code"])
            for k in mine:
                if few(sizes[k["code"]]):
                    both = S(a, b, skills=k["code"] + "," + big["code"])
                    if both.get("totals") is not None and alone.get("totals") is not None:
                        tell(f"(c2) {rname}: \"{k['name']}\" and \"{big['name']}\" together, minus the second alone", sizes[k["code"]], minus(both["totals"], alone["totals"]), P(a, b, skills=k["code"])["totals"])

    # (d) two date ranges that differ by one day = that day
    for n in range(0, 56):
        d = day(n)
        truth = P(d, d)
        if not few(truth.get("students_active") or 0):
            continue
        for k in (1, 2, 3, 6, 13):
            longer, shorter = S(day(n + k), d), S(day(n + k), day(n + 1))
            if longer.get("totals") is not None and shorter.get("totals") is not None:
                tell(f"(d) {day(n + k)} to {d} minus {day(n + k)} to {day(n + 1)} = the day {d}", truth["students_active"], minus(longer["totals"], shorter["totals"]), truth["totals"])
                break

    # (e) on one page, no filter touched: the chart "by day" of the class against the same chart by subject
    for rname in ("7 days", "14 days", "30 days"):
        a, b = ranges[rname]
        plain, safe, parts = get(cid, "daily", by="all", **rng(a, b)), get(cid, "daily", by="all", safe=1, **rng(a, b)), get(cid, "daily", by="subject", safe=1, **rng(a, b))
        if not safe["rows"]:
            continue
        who = children(a, b)
        shown = {safe["days"][c[0]]: c[1] for c in safe["rows"][0]["cells"]}
        dark = [d for d in plain["days"] if d not in shown]
        both = {}
        for r in parts["rows"]:
            for c in r["cells"]:
                both.setdefault(parts["days"][c[0]], []).append(c[1])
        truth_day = {plain["days"][c[0]]: c[1] for c in plain["rows"][0]["cells"]}
        known = {d: sum(both[d]) for d in dark if len(both.get(d, [])) == 2 or (d in both and sum(both[d]) == truth_day[d])}
        rest = [d for d in dark if d not in known]
        if len(rest) == 1 and few(len(who.get(rest[0], ()))):
            got = safe["rows"][0]["total"]["questions"] - sum(shown.values()) - sum(known.values())
            found.append((name, f"(e) {rname}, chart by day against chart by subject: the day {rest[0]}", len(who[rest[0]]), {"questions": got}, {"questions": truth_day[rest[0]]}))

    # ---------- 4. the two files of the projector view ----------
    forget_limits()
    a, b = ranges["14 days"]
    for kind in ("class_skills", "class_days"):
        r = T.raw("GET", f"/teacher/classes/{cid}/reports/export.csv?kind={kind}&safe=1&from={a}&to={b}")
        text = r.content.decode("utf-8-sig")
        rows = list(csv.reader(io.StringIO(text)))
        head = rows[0]
        ok(r.status_code == 200 and not any(w in " ".join(head).lower() for w in ("level", "standard", "student name")), f"{name}: file {kind} safe=1 has no column for a level or a standard: {head[:6]}...")
        import re
        ok(not re.search(r"\b[me]\d_\w+|\b[0-9a-f]{8}\b|\bGrade \d|\bK\b|\b\d\.[A-Z]{1,4}\.\d", text), f"{name}: file {kind} safe=1 has no skill id, code, level word or standard code")
        if kind == "class_skills":
            at = head.index("Students")
            ok(all(int(x[at]) >= FEW for x in rows[1:]), f"{name}: file class_skills safe=1: every line is about {FEW} children or more ({len(rows) - 1} lines)")
            small = sum(1 for x in rows[1:] for v in x[head.index("Students with not enough answers"):] if v not in ("", "0") and int(v) < FEW)
            note(f"{name}: file class_skills safe=1 has {small} boxes that count 1 to 4 children in a mastery group or trend (the same boxes are on the page)")
        else:
            by = {}
            for k in skills:
                for d, v in children(a, b, skills=k["code"]).items():
                    by[(d, k["name"])] = max(len(v), by.get((d, k["name"]), 0))
            ok(all(by.get((x[0], x[2]), 0) >= FEW for x in rows[1:]), f"{name}: file class_days safe=1: every day box is about {FEW} children or more ({len(rows) - 1} lines)")
    for kind in ("students", "student_skills", "student_days"):
        st = T.raw("GET", f"/teacher/classes/{cid}/reports/export.csv?kind={kind}&safe=1").status_code
        ok(st == 422, f"{name}: file {kind} with safe=1 is refused ({st})")
    forget_limits()


rooms = sql("SELECT public_id, name, id FROM classes WHERE name IN ('Aurora Room', 'Blizzard Room') ORDER BY name;")
six = "six" in sys.argv
try:
    if six:
        cid = rooms[1][2]
        sql(f"CREATE TABLE IF NOT EXISTS rv_enr AS SELECT * FROM enrollments WHERE class_id = {cid};")
        keep = [r[0] for r in sql(f"SELECT user_id FROM enrollments WHERE class_id = {cid} AND status = 'active' ORDER BY user_id LIMIT 6;")]
        sql(f"UPDATE enrollments SET status = 'left', ended_at = UTC_TIMESTAMP(), end_reason = 'moved' WHERE class_id = {cid} AND status = 'active' AND user_id NOT IN ({','.join(keep)});")
        note(f"Blizzard Room has {len(keep)} children now")
        rooms = rooms[1:]
    for pid, name, _ in rooms:
        study(name + (" (6 children)" if six else ""), pid)
finally:
    if six:
        sql(f"UPDATE enrollments e JOIN rv_enr r ON r.class_id = e.class_id AND r.user_id = e.user_id SET e.status = r.status, e.ended_at = r.ended_at, e.end_reason = r.end_reason; DROP TABLE rv_enr;")
    forget_limits()

print()
kinds = {}
for room, how, n, got, truth in found:
    kinds.setdefault((room, how[:how.index(")") + 1]), []).append((how, n, got, truth))
for (room, k), items in sorted(kinds.items()):
    exact = sum(1 for i in items if i[2] == i[3] or i[2].get("questions") == i[3].get("questions"))
    print(f"found {room} {k}: {len(items)} times a number of 1 to 4 children can be worked out ({exact} exact); of 1 child alone: {sum(1 for i in items if i[1] == 1)}")
    for how, n, got, truth in items[:3]:
        print(f"        {how}: {n} child(ren): {got}")
ok(not found, f"no number about fewer than {FEW} children can be worked out from two or more projector replies ({len(found)} found, {calls} calls)")
done()
