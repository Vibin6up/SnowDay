#!/usr/bin/env python3
"""The reports of a class (/teach/, "Reports"), driven in a real browser against the seeded classes.

Usage:  export SNOWDAY_DEV_NAME=p-26
        python3 server/dev.py up && python3 server/dev.py seed && python3 server/dev.py seed-reports
        python3 tools/test_reports.py              all checks, screenshots in shots/review/P-26/
        python3 tools/test_reports.py views map    only these parts (views filters few games map safe student paper files roles refused keys sizes)
        python3 tools/test_reports.py owner        the eleven pictures for the owner, in shots/review/reports-for-owner/
        python3 server/dev.py down

It uses the page driver of tools/test_teach.py and its made-up accounts (seed-p12-...), which it removes. The two report classes are
only read. Exit 1 when a check fails."""
import atexit, base64, gzip, json, os, re, subprocess, sys, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_teach as T
from test_teach import Page, Person, ok, sql
from qa import driver

OUT = T.OUT = os.path.join(T.ROOT, "shots/review/P-26")
OWNER = os.path.join(T.ROOT, "shots/review/reports-for-owner")
TEACHER = "seed-report-teacher"
READY = "!document.querySelector('.rp-ghost,.rp-frame.busy,.loading')&&!!document.querySelector('.rp-about,.reports .empty,.rp-calm')"
api = room = small = None
kids, answers = {}, {}

def get(what, cid=None): return api("GET", f"/teacher/classes/{cid or room}/reports/{what}")
def slow_again(): sql("DELETE FROM rate_limits;")
def month(): t = get("options")["today"]; return f"from={T_plus(t, -29)}&to={t}"
def T_plus(day, n):
    import datetime
    return (datetime.date.fromisoformat(day) + datetime.timedelta(n)).isoformat()
def opened(p, view="class", cid=None, wait=READY):
    p.ev(f"location.hash='#/c/{cid or room}/reports/{view}'"); time.sleep(.4); p.wait(wait, 20, f"the report {view}")
def start(w=1366, h=768, who=TEACHER, name="Blizzard Room"):
    slow_again(); p = Page(w, h, outDir=OUT); p.sign_in(who); p.sees(name); return p
def report(p): return p.ev("document.querySelector('.reports').innerText")
def tile(p, name): return p.ev(f"[...document.querySelectorAll('.rp-tile')].find(e=>e.innerText.startsWith({json.dumps(name)})).innerText")
def at(p): return p.ev("location.hash")
def fine(p, what, allowed=()): e = p.quiet(allowed); ok(not e, f"{what}: no errors in the console {e or ''}")
def picture(p, path, whole=False, most=2400):
    if not whole: open(path, "wb").write(base64.b64decode(p.cdp("Page.captureScreenshot", {})["data"])); return
    clip = {"x": 0, "y": 0, "width": p.ev("innerWidth"), "height": min(most, p.ev("document.documentElement.scrollHeight")), "scale": 1}
    open(path, "wb").write(base64.b64decode(p.cdp("Page.captureScreenshot", {"captureBeyondViewport": True, "clip": clip})["data"]))
def paper_of(p): return base64.b64decode(p.cdp("Page.printToPDF", {"printBackground": True, "preferCSSPageSize": True})["data"])
def pages(pdf): return len(re.findall(rb"/Type\s*/Page(?![a-zA-Z])", pdf))

# ---------- the parts ----------
def views():
    print("\n== every view, against the server's own numbers ==")
    q = month(); s = get("summary?" + q); n = lambda x: f"{x:,}"
    with start() as p:
        p.press("Blizzard Room"); p.sees("Acorn S."); p.press("Reports"); p.wait(READY, 20)
        ok("/reports" in at(p), "one click from the class page to its reports")
        for name, want in (("Questions answered", n(s["totals"]["questions"])), ("Right first try", f"{s['totals']['first_try']}%"), ("Active students", f"{s['students_active']} of {s['students']}")):
            ok(want in tile(p, name).replace("\n", " "), f"tile “{name}”: {want}")
        more = s["students_active"] - s["before"]["students_active"]
        for name, change in (("Questions answered", s["totals"]["questions"] - s["before"]["questions"]), ("Right first try", s["totals"]["first_try"] - s["before"]["first_try"]), ("Active students", more)):
            t = tile(p, name); ok("the 30 days before" in t and (n(abs(change)) in t if change else "Same as" in t), f"and its change from the time before ({change:+})")
        ok("the 30 days before" in tile(p, "Time on questions"), "time on questions has one too")
        d = get("daily?by=all&" + q)
        p.press("Show as a table"); rows = p.ev("[...document.querySelectorAll('.rp-astable[open] tbody tr')].map(r=>[...r.cells].slice(1).map(c=>+c.textContent.replace(/,/g,'')))")
        ok(rows == [c[1:5] for c in d["rows"][0]["cells"]], f"the days as a table: {len(rows)} days, each as the server says"); p.press("Show as a table")
        skills = sorted((r for r in get("skills?" + q)["rows"] if r["first_try"] is not None), key=lambda r: r["first_try"])
        shown = p.ev("[...document.querySelectorAll('.rp-skills tbody .rp-rate b')].map(e=>parseInt(e.textContent))")
        ok(shown == [r["first_try"] for r in skills[:7]], f"skills to look at first, worst at the top: {shown}")
        games = p.ev("[...document.querySelectorAll('.rp-rates')].pop().tBodies[0].rows.length"); ok(games == len(s["by_game"]), f"{games} games")
        ok("Level" not in report(p), "no question level is said before somebody asks"); ok(p.ev("[...document.querySelectorAll('.rp-rates')][0].innerText").count("%") == 2, "math and ELA")
        p.press("Show question levels"); p.wait(READY); ok(all(f"Level {r['level_name']}" in report(p) for r in s["by_level"]), "a click shows the questions by level")
        for split, many in (("By subject", 2), ("By game", len(s["by_game"])), ("By level", len(s["by_level"]))):
            p.pick("Show the days", split); time.sleep(.5); p.wait(f"document.querySelectorAll('.rp-many .rp-chart').length==={many}"); ok(True, f"the days {split.lower()}: {many} charts")
        fine(p, "class overview")
        opened(p, "skills"); p.wait("document.querySelector('.rp-grid')")
        p.press("Show all"); grid = p.ev("[...document.querySelectorAll('.rp-grid tbody tr')].map(r=>[...r.cells].slice(1).map(c=>c.innerText.trim().split('/').map(Number)))")
        whole = [sum(c[1] for r in grid for c in r[1:] if len(c) > 1), sum(r[0][1] for r in grid), sum(r[0][0] for r in grid)]
        ok(whole == [s["totals"]["questions"]] * 2 + [s["totals"]["right_first"]], f"skill by day: the days of all skills add up to the totals {whole}")
        p.pick("Columns", "Weeks"); again = p.ev("[...document.querySelectorAll('.rp-grid tbody tr')].map(r=>[...r.cells].slice(2).map(c=>+(c.innerText.trim().split('/')[1]||0)).reduce((a,b)=>a+b,0)).reduce((a,b)=>a+b,0)")
        ok(again == s["totals"]["questions"], "and by week as well")
        p.pick("Sort the skills", "A to Z"); names = p.ev("[...document.querySelectorAll('.rp-skills tbody th a')].map(e=>e.textContent)"); ok(names == sorted(names, key=str.lower) and "sort=name" in at(p), "sorted A to Z")
        opened(p, "students"); rows = p.ev("[...document.querySelectorAll('.rp-students tbody tr')].map(r=>[r.cells[0].innerText.trim(),+r.cells[1].innerText])")
        ok(rows == [[r["name"], r["questions"]] for r in get("students?" + q)["rows"]], f"the list of students: {len(rows)}, with their questions")
        fine(p, "skills and students")

def filters():
    print("\n== one filter bar, and the address ==")
    with start() as p:
        p.refused("422", r"teacher/classes/\w+/reports/(daily|skills|summary)", "an address with a subject that does not exist")
        opened(p); p.pick("Subject", "Math"); time.sleep(.4); p.wait(READY); s = get("summary?subject=math&" + month())
        ok("subject=math" in at(p) and f"{s['totals']['questions']:,}" in tile(p, "Questions answered"), "math only: in the address and in the numbers")
        p.press("DatesLast 30 days"); picture(p, os.path.join(OUT, "dates-open.png")); p.press("Last 7 days"); time.sleep(.5); p.wait(READY); ok("days=7" in at(p) and "subject=math" in at(p), "the last 7 days beside it")
        p.press("SkillsAll skills"); p.fill("Find a skill", "decimal"); ticks = p.ev("document.querySelectorAll('.rp-panel .tick').length"); ok(1 < ticks < 9, f"the search leaves {ticks} skills"); b = p.ev("[...document.querySelectorAll('.rp-panel .btn')].pop().getBoundingClientRect().bottom"); ok(b < 768, f"“Done” is on the screen ({b:.0f})")
        p.press("Decimal operations"); before = at(p); p.key("Escape"); time.sleep(.3); ok(at(p) == before and not p.ev("!!document.querySelector('.rp-panel')"), "Escape leaves a list as it was")
        p.press("SkillsAll skills"); p.fill("Find a skill", "decimal"); p.press("Decimal operations"); p.press("Decimal place value"); p.press("Done"); time.sleep(.6); p.wait(READY)
        ok(re.search(r"skills=\w+,\w+", at(p)) and "2 skills" in report(p), "two skills"); link = at(p); seen = tile(p, "Questions answered")
        p.press("StudentsEveryone"); p.press("Badger S."); p.press("Done"); time.sleep(.6); p.wait(READY); ok(f"students={kids['Badger S.']}" in at(p) and tile(p, "Questions answered") != seen, "one student")
        p.ev("history.back()"); time.sleep(.6); p.wait(READY); ok(at(p) == link and tile(p, "Questions answered") == seen, "Back takes the last filter off, and the numbers with it")
        p.press("Mastery map"); time.sleep(.5); p.wait(READY); ok("skills=" in at(p) and "days=7" in at(p) and p.ev("document.querySelectorAll('.rp-map .sk').length") == 2, "the filters stay on another view")
        p.call("POST", "/refresh"); p.wait(READY, 20); ok(p.ev("document.querySelectorAll('.rp-map .sk').length") == 2 and "2 skills" in report(p), "and after loading the page again: a bookmark works")
        p.press("Clear filters"); time.sleep(.5); p.wait(READY); ok("skills" not in at(p) and "subject" not in at(p) and not p.ev("!!document.querySelector('.rp-clear')"), "“Clear filters” takes all of them off")
        opened(p, "class"); p.ev("(function(){var s=document.querySelector('.rp-native select');s.value='sled';s.dispatchEvent(new Event('change',{bubbles:true}))})()"); time.sleep(.6); p.wait(READY)
        ok("game=sled" in at(p) and f"{get('summary?game=sled&' + month())['totals']['questions']:,}" in tile(p, "Questions answered"), "one game")
        opened(p, "map?game=sled"); ok("not kept for one game" in report(p), "the map says that it has no single games")
        t = get("options")["today"]; opened(p, f"class?from={T_plus(t, -20)}&to={T_plus(t, -14)}"); r = get(f"summary?from={T_plus(t, -20)}&to={T_plus(t, -14)}"); ok(f"{r['totals']['questions']:,}" in tile(p, "Questions answered"), "dates of one's own")
        opened(p, "class?from=2019&to=x&days=5&subject=art%22%3E"); time.sleep(.3); ok("do not fit" in report(p) and p.ev("!!document.querySelector('.rp-filters')"), "a broken address: a calm word, and the filter bar is there"); p.press("Clear filters"); time.sleep(.5); p.wait(READY); ok("Questions answered" in report(p), "and a way out")
        opened(p, "class?days=today"); ok("No questions in these dates" in report(p), "a day without questions: said so, with a way on"); p.press("Show the last 90 days"); time.sleep(.5); p.wait(READY); ok("days=90" in at(p) and "Questions answered" in report(p), "which works")
        top = lambda: p.ev("[...document.querySelectorAll('.rp-tiles,.rp-card')].map(e=>Math.round(e.getBoundingClientRect().top+scrollY)).slice(0,2)")
        p.ev("window.scrollTo(0,300)"); a = top(); p.ev("window.__moves=[];new MutationObserver(()=>{var e=document.querySelector('.rp-tiles');__moves.push(e?Math.round(e.getBoundingClientRect().top+scrollY):-1)}).observe(document.querySelector('.reports'),{subtree:true,childList:true,attributes:true});1")
        p.pick("Subject", "ELA"); time.sleep(.9); p.wait(READY); moves = set(p.ev("__moves")); ok(moves == {a[0]} or max(moves) - min(moves) <= 24 and -1 not in moves, f"new numbers come without a jump (tiles at {sorted(moves)})")
        fine(p, "filters", ("422",))

def games():
    print("\n== by game, further back than single answers are kept ==")
    with start() as p:
        t = get("options")["today"]; since = get("options")["answers_from"]; opened(p, f"class?from={T_plus(t, -170)}&to={t}&subject=math"); note = p.ev("[...document.querySelectorAll('.rp-since')].map(e=>e.innerText).join(' ')")
        ok("90 days only" in note and str(int(since[8:])) + ", " + since[:4] in note, f"the page says where “By game” begins: {note}")
        p.pick("Show the days", "By game"); time.sleep(.8); p.wait(READY); ok(p.ev("document.querySelectorAll('.rp-since').length") == 2, "the days by game say it too")
        opened(p, f"class?from={T_plus(t, -170)}&to={t}"); ok(not p.ev("!!document.querySelector('.rp-since')"), "without a filter there is nothing to say"); fine(p, "by game")

def few():
    print("\n== not enough answers yet ==")
    one = next(s for s in get("options", small)["students"] if s["name"].startswith("Badger"))
    with start() as p:
        opened(p, f"student/{one['id']}?days=90", small); t = report(p)
        ok("not enough answers yet" in t.lower(), "a student with six questions: “Not enough answers yet”"); ok(not re.search(r"(?<!\d)0%", t), "and never 0%")
        opened(p, f"class?students={one['id']}&days=30", small); t = report(p); r = get(f"summary?students={one['id']}&" + month(), small)["totals"]
        want = "No questions" if not r["questions"] else "Not enough answers yet" if r["first_try"] is None else f"{r['first_try']}%"; ok(want in t and not re.search(r"(?<!\d)0%", t), f"the class view about that student alone says “{want}”")
        ok(p.ev("[...document.querySelectorAll('.rp-rate.none')].every(e=>!/%/.test(e.textContent))"), "no percentage stands in such a line"); fine(p, "few answers")

def mastery_map():
    print("\n== the mastery map ==")
    m = get("matrix?limit=100&" + month())
    with start() as p:
        opened(p, "map"); cells = p.ev("[...document.querySelectorAll('.rp-map tbody td')].map(e=>[e.className,e.getAttribute('aria-label'),e.innerText.trim(),!!e.querySelector('svg')])")
        ok(len(cells) == len(m["rows"]) * len(m["skills"]), f"{len(m['rows'])} students by {len(m['skills'])} skills")
        ok(all(c[3] or c[2] == "·" for c in cells) and all(re.search(r"\d", c[2]) for c in cells if "b-" in c[0] and "not_enough" not in c[0]), "every box has a shape and a number beside its colour")
        want = {(r["name"], s["name"]): max((c for c in r["cells"] if c["skill"] == s["skill"]), key=lambda c: (c["last_day"] or "", c["answers"]), default=None) for r in m["rows"] for s in m["skills"]}
        wrong = [k for k, c in want.items() if not any(x[1].startswith(f"{k[0]}, {k[1]}: ") and x[1].endswith(str(c["score"]) if c and c["score"] is not None else "yet" if c else "practised") for x in cells)]
        ok(not wrong, f"and every one says what the server says {wrong[:3] or ''}")
        p.ev("(function(){var b=document.querySelector('.rp-mapbox');b.scrollTop=400;b.scrollLeft=300})()"); time.sleep(.3)
        stuck = p.ev("(function(){var b=document.querySelector('.rp-mapbox').getBoundingClientRect(),h=document.querySelector('.rp-map thead').getBoundingClientRect(),n=[...document.querySelectorAll('.rp-map tbody .stick')].pop().getBoundingClientRect();return [Math.round(h.top-b.top),Math.round(n.left-b.left)]})()")
        ok(max(map(abs, stuck)) <= 4, f"names and skills stay in sight while scrolling {stuck}"); p.ev("(function(){var b=document.querySelector('.rp-mapbox');b.scrollTop=0;b.scrollLeft=0})()")
        first = lambda: p.ev("[...document.querySelectorAll('.rp-map tbody th')].map(e=>e.innerText.trim())")
        a = first(); p.pick("Sort the students", "Needs help first"); b = first(); ok(a == sorted(a) and b != a and sorted(b) == a and "sort=help" in at(p), "sorted by who needs help")
        p.ev("document.querySelector('.rp-map .sk button').click()"); time.sleep(.2); scores = p.ev("[...document.querySelectorAll('.rp-map tbody tr')].map(r=>r.cells[1].innerText.trim()).filter(t=>/\\d/.test(t)).map(Number)"); ok(scores == sorted(scores) and len(scores) > 3, "a click on a skill: the weakest first")
        p.ev("document.querySelector('.rp-map tbody td[tabindex=\"0\"]').focus()"); p.key("ArrowDown"); p.key("ArrowRight"); time.sleep(.2)
        ok(p.ev("document.activeElement.dataset.r+','+document.activeElement.dataset.c") == "1,1" and p.ev("!!document.querySelector('.rp-note')"), "the arrow keys walk through the map, and the note shows")
        ok("level" not in report(p).lower().replace("question levels", "").replace("question level\n", ""), "no level is said here"); p.press("Question levels"); time.sleep(.3); ok(p.ev("document.querySelectorAll('.rp-map td small').length") > 50, "a click shows the levels")
        p.ev("document.querySelector('.rp-map tbody td:not(.none)').click()"); time.sleep(.5); p.wait(READY); ok("/student/" in at(p) and "skills=" in at(p), "a box opens the student's work on that skill"); fine(p, "mastery map")

ALLTEXT = "(function(){var o=[],r=document.querySelector('#main');r.querySelectorAll('*').forEach(function(e){for(var a of e.attributes)o.push(a.value);e.childNodes.forEach(function(n){if(n.nodeType===3)o.push(n.data)});if('value' in e)o.push(String(e.value))});return o.join('\\n')})()"
def safe():
    print("\n== what may stand on a projector ==")
    names = [n for n in kids]; codes = [l["standard_code"] for k in get("options")["skills"] for l in k["levels"] if l["standard_code"]]
    def clean_page(p, what):
        t = p.ev(ALLTEXT).replace("Grade 5", "", 1)
        found = [n for n in names + list(kids.values()) if n in t] + [c for c in codes if re.search(r"(?<![\w.])" + re.escape(c) + r"(?!\w)", t)] + re.findall(r"(?i)\blevels? (?:[K\d]\b)|\bgrade [K\d]\b", t)
        ok(not found, f"{what}: no name, no level, no standard code {sorted(set(found))[:4] or ''}")
    asked = "performance.getEntriesByType('resource').map(e=>e.name).filter(u=>/reports\\/(summary|daily|skills|students|matrix)/.test(u))"
    with start() as p:
        opened(p, "map"); p.ev("performance.clearResourceTimings()"); p.press("Projector view"); time.sleep(.5); p.wait(READY); ok("big=1" in at(p) and "How well the class knows each skill" in report(p), "the map becomes a count of students"); clean_page(p, "mastery map, projector view")
        for v in ("class", "skills"): p.ev(f"[...document.querySelectorAll('.rp-views a')].find(a=>/\\/{v}\\?/.test(a.hash)).click()"); time.sleep(.6); p.wait(READY); clean_page(p, f"{v}, projector view")
        p.press("Class overview"); time.sleep(.4); p.wait(READY)
        for split in ("By subject", "By game"): p.pick("Show the days", split); time.sleep(.7); clean_page(p, "the days " + split.lower())
        calls = p.ev(asked); ok(calls and all("safe=1" in u for u in calls), f"all {len(calls)} calls asked for the form for a projector")
        p.ev("[...document.querySelectorAll('.rp-views a')].pop().click()"); time.sleep(.4); ok("For your own screen only" in report(p), "the list of students stays closed"); clean_page(p, "the closed list")
        p.press("Turn projector view off"); time.sleep(.5); p.wait(READY); ok("Acorn S." in report(p), "and opens when the projector view is off")
        # "Hide names" of the whole app switches it on
        opened(p, f"map?levels=5&students={kids['Acorn S.']},{kids['Badger S.']}"); ok("Badger S." in report(p), "names shown"); p.press("Hide names"); time.sleep(.6); p.wait(READY)
        ok(p.ev("document.querySelector('.reports').classList.contains('safe')&&!!document.querySelector('.rp-safemap')"), "“Hide names” is on: the projector view is on by itself"); t = p.ev("document.querySelector('.reports').innerText"); ok(not any(n in t for n in names) and "rest meanwhile" in t, "no names, and the filters for students and levels rest")
        opened(p, f"student/{kids['Acorn S.']}", wait="document.body.innerText.includes('For your own screen only')"); ok(not any(n in p.ev("document.querySelector('.reports').innerText") for n in names), "a student's own report stays closed too"); p.press("Show names"); time.sleep(.6); p.wait(READY); ok("Acorn S. answered" in report(p), "until names are shown again")
        fine(p, "projector view")
        # what only one child has done: no number of it, on any view, and nothing in the page or its address that says a level
        lone = next(k for k in get("options", small)["skills"] if k["skill"] == "e0_letters"); acorn = next(s for s in get("options", small)["students"] if s["name"] == "Acorn R.")
        hints = lambda: re.findall(r"\b[me]\d_\w+|levels=|students=\w+|" + acorn["id"], p.ev("document.documentElement.outerHTML+location.href"))
        for v in ("class", "skills", "map"):
            opened(p, f"{v}?days=90&skills=e0_letters&big=1", small); t = report(p); ok("Too few students to show on the board" in t and not p.ev("document.querySelectorAll('.rp-tiles,.rp-chart,.rp-table').length"), f"{v}, a skill only one student has: “Too few students to show on the board”, and no number")
            ok(not hints() and lone["code"] in at(p), f"{v}: the address and the page have the skill's code, no id {hints()[:3] or ''}")
        # subtracting two screens (review 2), and groups of one
        big = max(get("skills?subject=ela&" + month(), small)["rows"], key=lambda r: r["students"])["skill"]
        for v in ("class", "skills", "map"):
            opened(p, f"{v}?days=90&skills=e0_letters,{big}&big=1", small); t = report(p); ok("Too few students to show on the board" in t and "choice of skills" in t and not p.ev("document.querySelectorAll('.rp-tiles,.rp-chart,.rp-table').length"), f"{v}, that skill beside a common one: withheld too, with the reason")
        opened(p, f"class?days=90&skills={big}&big=1", small); ok("Questions answered" in report(p), "the common skill alone is shown")
        opened(p, "map?big=1"); cells = p.ev("[...document.querySelectorAll('.rp-safemap tbody tr')].map(r=>[...r.cells].slice(1).map(c=>c.innerText.trim()))")
        ok(cells and not [c for r in cells for c in r if c.isdigit() and 0 < int(c) < 5] and all(r.count("some") != 1 for r in cells) and any("some" in r for r in cells), f"groups on the board: “some” and no number from 1 to 4, never one alone {cells[0]}")
        opened(p, "skills?big=1"); told = p.ev("[...document.querySelectorAll('.rp-bands')].map(e=>e.getAttribute('aria-label')+[...e.children].map(c=>c.title+c.innerText).join())"); ok(told and not re.search(r"(?<!\d)[1-4] students?\b", " ".join(told)) and "some students" in " ".join(told), "the bars say the same, also to a screen reader")
        opened(p, "map"); ok(p.ev("document.querySelector('.rp-map tfoot').innerText").strip() != "", "the teacher's own map keeps its numbers")
        opened(p, f"class?days=90&levels=K&students={acorn['id']}", small); ok("levels=K" in at(p) and acorn["id"] in at(p), "a student and a level picked"); p.press("Projector view"); time.sleep(.7); p.wait(READY); ok(not hints() and "rest meanwhile" in report(p), f"projector view: neither is in the address or the page {hints()[:3] or ''}")
        p.press("Mastery map"); time.sleep(.6); p.wait(READY); ok(not hints(), "nor after going to another view"); p.press("Projector view"); time.sleep(.7); p.wait(READY); ok("levels=K" in at(p) and acorn["id"] in at(p) and "Acorn R." in report(p), "they come back when it is turned off")
        opened(p, f"student/{acorn['id']}?days=90", small); ok("Level K" in report(p) or "level K" in report(p), "that student's own report says level K"); p.press("Hide names"); time.sleep(.7); p.wait(READY); ok(not hints() and "about one student" in report(p), "names hidden: the student's id is gone from the address"); p.press("Show names", 0) if p.ev("[...document.querySelectorAll('.reports button')].some(b=>b.textContent.includes('Show names'))") else None; time.sleep(.7); p.wait(READY); ok("Acorn R. answered" in report(p), "and back")
        fine(p, "too few students")
    # After signing out nothing of the reports is left in the page's memory. In a page of its own, counted only at the end: what the driver has
    # pressed or counted it holds on to, and that would be found again.
    with start() as p:
        for v in (f"student/{acorn['id']}", "class?days=90", "map", "map?big=1", "students", "skills"): opened(p, v, small)
        p.press("Your account"); p.press("Sign out"); p.wait("document.querySelector('.test-in')"); time.sleep(1)
        proto = p.cdp("Runtime.evaluate", {"expression": "Object.prototype"})["result"]["objectId"]; objs = p.cdp("Runtime.queryObjects", {"prototypeObjectId": proto})["objects"]["objectId"]
        left = p.cdp("Runtime.callFunctionOn", {"objectId": objs, "returnByValue": True, "functionDeclaration": "function(){var n=0;for(var i=0;i<this.length;i++){try{if(/^[A-Z][a-z]+ R\\.$/.test(this[i].name))n++}catch(e){}}return n}"})["result"]["value"]
        ok(left == 0, f"after signing out no student is left in the page's memory ({left})")

def student():
    print("\n== one student ==")
    sid = kids["Acorn S."]; q = month(); d = get(f"students/{sid}?{q}")
    with start() as p:
        opened(p, f"student/{sid}"); p.wait("document.querySelectorAll('.rp-answers li').length===20"); t = report(p)
        ok(f"{d['totals']['questions']}" in tile(p, "Questions answered") and f"{d['totals']['first_try']}%" in tile(p, "Right first try") and f"{d['play']['coins_earned']:,}" in tile(p, "Coins earned"), "tiles: questions, first try, coins")
        lv = p.ev("[...document.querySelectorAll('.rp-level')].map(e=>e.innerText.replace(/\\s+/g,' '))"); ok(all(f"Question level {s['level_name']}" in x for s, x in zip(d["subjects"], lv)) and len(lv) == 2, f"the question levels stand here: {[x[:22] for x in lv]}")
        ok(all(s["name"] in t for s in d["next_steps"] + d["strongest"]), "skills to work on, and the strongest")
        ok(p.ev("document.querySelectorAll('.rp-every tbody tr').length") == len(d["skills"]), f"every skill with mastery and trend ({len(d['skills'])})")
        box = p.ev("[...document.querySelectorAll('.rp-grid tbody tr')][0].innerText.replace(/\\s+/g,' ')"); top = max(d["skills"], key=lambda s: s["questions"]); ok(f"{top['right_first']}/{top['questions']}" in box, f"right answers beside all, by skill and day: {box[:60]}")
        a = get(f"students/{sid}/answers?limit=20&{q}")["answers"]; first = p.ev("document.querySelector('.rp-answers li').innerText"); ok(a[0]["question"] in first and str(a[0]["picked"] or "No answer") in first, "the newest question, with what was asked and answered")
        p.press("Show older questions"); ok(p.wait("document.querySelectorAll('.rp-answers li').length===40"), "older ones follow, twenty at a time")
        opened(p, f"student/{sid}?days=90"); better = [s["name"] for s in get(f"students/{sid}?from={T_plus(get('options')['today'], -89)}")["skills"] if s["trend"]["trend"] == "improving"]; print("      improving in 90 days:", better); ok(not better or better[0] in p.ev("[...document.querySelectorAll('.rp-three section')][1].innerText"), "the skills that get better")
        p.ev(f"(function(){{var s=document.querySelector('.rp-who select');s.value={json.dumps(kids['Badger S.'])};s.dispatchEvent(new Event('change',{{bubbles:true}}))}})()"); time.sleep(.6); p.wait(READY); ok("Badger S. answered" in report(p) and "days=90" in at(p), "another student from the list, the dates stay")
        opened(p, f"student/{sid}?game=sled"); ok("Not known for one game" in report(p) and "Days active" in report(p), "one game: no mastery, no coins, and said so"); fine(p, "student report")

def paper():
    print("\n== on paper ==")
    with start() as p:
        for v, most in (("class", 2), ("skills", 2), ("map", 2), ("students", 2), (f"student/{kids['Acorn S.']}", 2)):
            opened(p, v); time.sleep(.6); pdf = paper_of(p); n = pages(pdf); name = v.split("/")[0]; open(os.path.join(OUT, name + ".pdf"), "wb").write(pdf); ok(1 <= n <= most, f"{name}: {n} page(s)")
        opened(p, "class?subject=math"); p.cdp("Emulation.setEmulatedMedia", {"media": "print"}); time.sleep(.3)
        see = lambda q: p.ev(f"[...document.querySelectorAll({json.dumps(q)})].some(e=>e.getClientRects().length>0)")
        head = p.ev("document.querySelector('.rp-paper').innerText"); o = get("options"); ok("Blizzard Room" in head and "Subject: Math" in head and o["today"][:4] in head and " to " in head, "the top says class, dates and filters: " + head.replace("\n", " / ")[:130])
        ok(not any(see(q) for q in (".rail", ".top", ".rp-filters", ".rp-head", ".tabbar", ".code-tile", ".reports button")), "no buttons, no menus, no class code"); ok(see(".rp-tiles") and see(".rp-plot svg") and not see(".rp-paper img"), "numbers and charts are there, and no logo")
        p.cdp("Emulation.setEmulatedMedia", {"media": ""}); ok(not see(".rp-paper"), "on the screen that top is not shown"); fine(p, "paper")

def files():
    print("\n== files for a spreadsheet ==")
    grab = "window.__f=[];(function(){var c=URL.createObjectURL;URL.createObjectURL=function(b){b.text().then(function(t){__f.push(t)});return c.call(URL,b)};var k=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download)__f.push('name '+this.download);else k.call(this)}})();1"
    with start() as p:
        p.ev(grab); opened(p, "class?subject=math"); s = get("summary?subject=math&" + month())["totals"]
        p.press("Download"); items = p.ev("[...document.querySelectorAll('[role=menuitem]')].map(e=>e.innerText.trim())"); ok(len(items) == 5, f"five files: {items}"); p.key("Escape")
        import csv, io
        for i, item in enumerate(items):
            p.ev("__f.length=0"); p.press("Download"); p.press(item); p.wait("__f.length>1", 15); got = p.ev("__f"); text = next(x for x in got if not x.startswith("name ")); name = next(x for x in got if x.startswith("name "))
            rows = list(csv.DictReader(io.StringIO(text.lstrip("\ufeff")))); ok(sum(int(r["Questions"] or 0) for r in rows) == s["questions"] and name.endswith(".csv"), f"{item}: {len(rows)} lines add up to the number on the page ({name[5:]})")
        opened(p, "class?big=1"); p.press("Download"); ok(p.ev("[...document.querySelectorAll('[role=menuitem]')].map(e=>e.innerText.trim())") == items[:2], "in the projector view: only the two without students"); p.key("Escape")
        opened(p, f"student/{kids['Acorn S.']}"); p.ev("__f.length=0"); p.press("Download"); p.press("This student by skill"); p.wait("__f.length>1", 15); text = " ".join(p.ev("__f")); ok("Acorn S." in text and "Badger S." not in text, "a student's report: a file about that student only"); fine(p, "files")

def roles():
    print("\n== parents and colleagues who may look ==")
    T.person("look", "Avery P.", "teacher", "approved"); T.person("home", "Robin P.", "parent", "approved"); T.person("alien", "Casey T.", "teacher", "approved")
    sql(f"INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) SELECT c.id, u.id, 'viewer', c.owner_user_id, UTC_TIMESTAMP() FROM classes c JOIN users u ON u.google_sub = 'seed-p12-look' WHERE c.public_id = '{room}';")
    mine = Person("seed-p12-home")("POST", "/teacher/classes", {"name": "Our Home", "grade": 2})["id"]
    with start(who="seed-p12-look") as p:
        p.refused("404", rf"teacher/classes/{room}(/\w+)?", "somebody else's class")
        opened(p); ok("Questions answered" in report(p) and "You can look, not change" in p.text(), "a colleague who may look sees the reports"); opened(p, "map"); ok("Badger S." in report(p), "with the students of that class"); fine(p, "colleague")
        p.restart("seed-p12-home"); p.sees("Our Home"); opened(p, "class", mine); ok("Reports are switched off" in report(p), "a parent's own new class: an honest empty page, which says that answers are switched off for the whole site")
        switch = lambda v: sql(f"REPLACE INTO app_kv VALUES ('flag.answers_upload', '{v}', UTC_TIMESTAMP());"); switch("on"); p.call("POST", "/refresh"); p.sees("Our Home"); ok(p.sees("No answers yet"), "and once they are on, that there are none yet"); switch("off")
        p.ev(f"location.hash='#/c/{room}/reports/class'"); ok(p.wait("/could not find|not open to you/i.test(document.querySelector('#main').innerText)"), "a parent in somebody else's class: a calm no"); ok(not re.search("Badger|Questions answered", p.ev("document.querySelector('#main').innerHTML")), "and nothing of it on the page")
        p.restart("seed-p12-alien"); p.sees("three steps"); p.ev(f"location.hash='#/c/{room}/reports/map'"); ok(p.wait("/could not find|not open to you/i.test(document.querySelector('#main').innerText)"), "a teacher of another class: the same"); fine(p, "roles", ("404", "403", "401"))

def refused():
    print("\n== a report that does not come ==")
    fake = """(function(){var f=window.fetch;window.__no=null;window.fetch=function(u,o){if(__no&&/reports\\/summary/.test(u)){if(!__no.status)return Promise.reject(new TypeError('x'));return Promise.resolve(new Response(JSON.stringify({error:__no.error}),{status:__no.status,headers:{'Content-Type':'application/json'}}))}return f(u,o)}})();1"""
    with start() as p:
        p.refused("404", r"teacher/classes/\w+/reports/students/abcdefghjkmn", "a student who does not exist")
        p.ev(fake); opened(p, "skills")
        for i, (no, words) in enumerate((({"status": 403, "error": {"code": "forbidden", "message": "x"}}, "not open to you"), ({"status": 404, "error": {"code": "not_found", "message": "x"}}, "could not find"), ({"status": 409, "error": {"code": "class_archived", "message": "x"}}, "archived"),
                ({"status": 500, "error": {"code": "server_error", "message": "Something went wrong. Try again in a moment."}}, "did not load"), ({"status": 0}, "No connection"))):
            p.ev(f"__no={json.dumps(no)};1"); opened(p, f"class?days={['7', '90', 'today'][i % 3]}&subject={'math' if i > 2 else 'ela'}"); ok(words in report(p) and p.ev("!!document.querySelector('.rp-filters')"), f"{no['status'] or 'no answer'}: “{words}”, and the filter bar stays")
        p.ev("__no=null;1"); p.press("Try again"); p.wait(READY); ok("Questions answered" in report(p), "“Try again” brings it back")
        p.ev('__no={status:429,error:{code:"slow_down",message:"x",retry_after:3}};1'); opened(p, "class?subject=ela"); ok("One moment, please" in report(p), "429: one moment, please"); p.ev("__no=null;1"); ok(p.wait("document.querySelector('.rp-tiles')", 12), "and it comes back by itself")
        opened(p, "student/abcdefghjkmn"); ok(p.ev("!!document.querySelector('.rp-calm')"), "a student who is not in the class: a calm word"); fine(p, "refusals", ("404", "403"))

def keys():
    print("\n== with the keyboard, and for a screen reader ==")
    with start() as p:
        opened(p); p.ev("document.querySelector('.rp-plot').focus()"); p.key("ArrowLeft"); time.sleep(.2); a = p.ev("document.querySelector('.rp-chart [aria-live]').textContent"); p.key("ArrowLeft"); time.sleep(.2); b = p.ev("document.querySelector('.rp-chart [aria-live]').textContent")
        ok(a != b and "question" in b and p.ev("!!document.querySelector('.rp-note')"), f"the arrow keys read the chart: {b}"); p.key("Escape"); time.sleep(.1); ok(not p.ev("!!document.querySelector('.rp-note')"), "Escape closes the note")
        ok("Questions each day" in p.ev("document.querySelector('.rp-plot').getAttribute('aria-label')"), "the chart has a name")
        r = p.ev("(function(){var r=document.querySelector('.rp-plot').getBoundingClientRect();return [r.left+r.width*.5,r.top+80]})()"); p.cdp("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": r[0], "y": r[1]}); time.sleep(.2); ok(p.ev("!!document.querySelector('.rp-note')"), "the pointer shows the same note")
        bare = []
        for v in ("class", "skills", "map", "students", f"student/{kids['Acorn S.']}"):
            opened(p, v); time.sleep(.3); bare += [f"{v}: {x}" for x in p.ev("[...document.querySelectorAll('.reports button,.reports a,.reports select,.reports input')].filter(e=>!(e.getAttribute('aria-label')||e.textContent.trim()||(e.labels&&e.labels[0]))).map(e=>e.outerHTML.slice(0,80))")]
        ok(not bare, f"every control has a name {bare[:3] or ''}"); fine(p, "keyboard")

def sizes():
    print("\n== sizes ==")
    for w, h in ((1366, 768), (768, 1024), (390, 844)):
        with start(w, h) as p:
            for v in ("class", "skills", "map", "students", f"student/{kids['Acorn S.']}", "map?big=1"):
                opened(p, v); time.sleep(.5); over = p.ev("document.documentElement.scrollWidth-innerWidth"); tiny = p.ev("[...document.querySelectorAll('.reports svg text')].filter(e=>parseFloat(getComputedStyle(e).fontSize)<12).length"); name = re.sub(r"\W.*", "", v) + ("-safe" if "big" in v else "")
                ok(over <= 0 and not tiny, f"{w} wide, {name}: nothing sticks out, no tiny words in a chart ({over}, {tiny})"); picture(p, os.path.join(OUT, f"{name}-{w}.png"), True, 3400)
            if w == 1366:
                files = sorted({u.split("?")[0] for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if "/reports" in u and u.split("?")[0].endswith((".js", ".css"))}); raw = [open(os.path.join(T.ROOT, f.replace(T.SITE + "/", "")), "rb").read() for f in files]
                a, z = sum(map(len, raw)), sum(len(gzip.compress(r)) for r in raw); ok(z < 45000, f"the reports, fetched when they are opened: {len(files)} files, {a:,} bytes raw, {z:,} gzip")

def owner():
    print("\n== eleven pictures for the owner ==")
    os.makedirs(OWNER, exist_ok=True); f = lambda n: os.path.join(OWNER, n)
    with start() as p:
        opened(p); time.sleep(.6); picture(p, f("1-class-overview.png"), True)
        opened(p, "skills"); time.sleep(.6); picture(p, f("2-by-skill.png"), True)
        opened(p, "map"); time.sleep(.6); picture(p, f("3-mastery-map.png"), True)
        opened(p, "map?big=1"); time.sleep(.6); picture(p, f("4-mastery-map-projector.png"), True)
        opened(p, f"student/{kids['Acorn S.']}"); p.wait("document.querySelectorAll('.rp-answers li').length>5"); picture(p, f("5-student-report.png"), True, 4200)
        opened(p, "class?subject=math"); p.press("SkillsAll skills"); time.sleep(.3); picture(p, f("6-filters-open.png"))
        opened(p); time.sleep(.6); open(os.path.join(OUT, "owner.pdf"), "wb").write(paper_of(p))
    subprocess.run(["pdftoppm", "-r", "90", "-png", "-f", "1", "-l", "1", "-singlefile", os.path.join(OUT, "owner.pdf"), f("7-print-preview")], check=True)
    with start(390, 844) as p: opened(p); time.sleep(.6); picture(p, f("8-phone.png"), True)
    with start() as p:
        both = "e0_letters," + max(get("skills?subject=ela&" + month(), small)["rows"], key=lambda r: r["students"])["skill"]; opened(p, f"class?days=90&skills={both}&big=1", small); picture(p, f("9-too-few-students.png"))
        kid = next(s["id"] for s in get("options", small)["students"] if s["name"] == "Acorn R."); opened(p, f"student/{kid}", small); p.wait("document.querySelectorAll('.rp-answers li').length>5"); picture(p, f("10-student-on-level-K.png"), True, 4200)
        opened(p, "map?big=1"); picture(p, f("11-board-with-hidden-groups.png"), True)
    ok(len([x for x in os.listdir(OWNER) if x.endswith(".png")]) == 11, "eleven pictures in " + OWNER)

PARTS = dict(views=views, filters=filters, few=few, games=games, map=mastery_map, safe=safe, student=student, paper=paper, files=files, roles=roles, refused=refused, keys=keys, sizes=sizes)
def main():
    global api, room, small
    want = sys.argv[1:] or list(PARTS); every = dict(PARTS, owner=owner)
    if any(w not in every for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    subprocess.run(["php", os.path.join(T.ROOT, "server/bin/flags.php"), "accounts_mode", "optional"], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(T.HOME, "config.php")), check=True, stdout=subprocess.DEVNULL)
    T.clean(); atexit.register(T.clean)
    try: api = Person(TEACHER)
    except RuntimeError: sys.exit("The report classes are not there: run  python3 server/dev.py seed-reports  first.")
    of = {c["name"]: c["id"] for c in api("GET", "/teacher/classes")["classes"]}; room, small = of["Blizzard Room"], of["Aurora Room"]
    kids.update({s["name"]: s["id"] for s in get("options")["students"]})
    for w in want:
        slow_again()
        try: every[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    others = [u for u in T.urls if not u.startswith((T.SITE + "/", "about:", "data:", "blob:"))]
    ok(not others, f"nothing was asked of another host {others or ''}")
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)

if __name__ == "__main__": driver.main(main)
