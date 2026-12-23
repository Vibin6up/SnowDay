"""D60/D73: everything a child's browser receives from /sync and /me/save (ok, flagged, refused, held, conflict, errors):
search each reply for skill ids, standard codes and level words."""
import json, re
from lib import *
forget_limits()
A = User("seed-student-001")
skill_ids = [r["skill_id"] for r in rows("SELECT skill_id FROM skills;")]
codes = [r["standard_code"] for r in rows("SELECT DISTINCT standard_code FROM skill_standards WHERE standard_code IS NOT NULL;")]
names = [r["name"] for r in rows("SELECT name FROM skills;")]
print(len(skill_ids), "skill ids,", len(codes), "codes")
replies = []
def keep(name, r):
    st, js, hd, data = r
    replies.append((name, st, data.decode("utf-8", "replace"), hd)); return r
keep("me/save", A.get("/me/save"))
keep("sync empty", A.sync([]))
keep("sync cfg none", A.sync([], more={"config_version": "nope"}))
evs = [A.answer(), A.answer({"skill": "deadbeef"}), A.answer({"skill": "m3_mult"}), A.answer({"skill": fnv("m3_mult:3"), "item": "m3_mult.3.OA.7", "err": "grade3"}),
       A.coins(500), A.coins(3, place="nowhere"), A.ev("purchase", {"item": "ride:skates", "price": 1}), A.ev("collect", {"key": "flake1", "coins": 400}),
       A.ev("santa", {"flyby": "x1", "coins": 400}), A.ev("game_end", {"sid": uuid7(), "game": "sled", "secs": 10}), A.ev("nonsense", {}), {"id": "zz"}, 5, None]
keep("sync mixed", A.sync(evs))
keep("sync mixed again", A.sync(evs))
keep("sections", A.sync([], sections={"look": {"rev": 0, "value": {"hair": "m3_mult"}}, "prefs": {"rev": 0, "value": {"grade": 3}}, "progress": {"rev": 0, "value": {"q_grade_math": 3}},
                                         "porch": {"rev": 7, "value": {"a": "b"}}, "equip": {"rev": 3}, "bogus": {"rev": 0}}))
keep("bad account", A.sync([], account="nosuchperson"))
keep("bad body", A.post("/sync", '{"account": 5}'))
keep("too many", A.sync([A.coins(1) for _ in range(201)]))
keep("not json", A.post("/sync", 'x'))
bad = 0
for name, st, text, hd in replies:
    low = text.lower()
    hits = [s for s in skill_ids if re.search(r'(?<![a-z0-9_])' + re.escape(s.lower()) + r'(?![a-z0-9_])', low)]
    hits += [c for c in codes if c and c.lower() in low]
    hits += [n for n in names if n.lower() in low]
    words = sorted(set(re.findall(r'"[^"]*(?:grade|level|standard|strand|subject|mastery|band)[^"]*"', low)))
    print(f"{name:18s} {st} {len(text):6d}B hits={hits[:6]} words={words[:8]}")
    bad += len(hits)
js = json.loads(replies[2][2]); cfg = js["config"]
print("config keys:", list(cfg.keys()), "| skills sample:", json.dumps(cfg.get("skills"))[:300])
print("TOTAL skill-id/standard-code/name hits:", bad)
