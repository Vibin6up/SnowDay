"""Sections: how large can a reply get? Unknown section names are answered one by one. Also: revisions at the edges,
values the checks let through that read like a sentence or a level, and deep or wide documents.
Run: SD_PORT=<port> SD_NAME=<instance> python3 r9_sections.py"""
import json, time
from lib import *
set_flag('accounts_mode', 'optional'); set_flag('answers_upload', 'on')
forget_limits()
A = User("seed-student-061"); ua = A.uid()
cfg = A.sync([])[1]["config"]["version"]
for n in (5, 1000, 20000, 28000):
    secs = {f"s{i}": 0 for i in range(n)}
    body = json.dumps({"account": A.id, "client_time": now_ms(), "events": [], "config_version": cfg, "sections": secs}, separators=(",", ":"))
    t = time.time(); st, js, hd, data = A.post("/sync", body)
    print(f"{n} unknown section names: body {len(body)} B -> {st}, reply {len(data)} B in {time.time() - t:.2f}s (stated largest idle reply: 12 KB; largest of all: 96 KB)")
forget_limits()
long = {("n" * 60 + str(i)): {"rev": 0} for i in range(3500)}
body = json.dumps({"account": A.id, "client_time": now_ms(), "events": [], "config_version": cfg, "sections": long}, separators=(",", ":")); st, js, hd, data = A.post("/sync", body)
print(f"3500 long names: body {len(body)} B -> {st}, reply {len(data)} B")
def sec(name, entry):
    forget_limits(); st, js, *_ = A.sync([], sections={name: entry}); return (js or {}).get("sections", {}).get(name, js)
cur = A.get("/me/save")[1]["sections"]
print("rev edges:", {k: sec("look", {"rev": v, "value": {"a": 1}}) for k, v in {"-1": -1, "1.5": 1.5, "text": "0", "2^53": 2**53, "2^63": 2**63, "null": None}.items()})
r = cur["prefs"]["rev"]
print("a sentence without spaces:", sec("prefs", {"rev": r, "value": {"motto": "you.are.a.big.poo.head-signed.by.me", "i_hate": "mr_smith_at_pine_school", "x": "call/me/at/555-0100"}}))
r = A.get("/me/save")[1]["sections"]["progress"]["rev"]
print("level words as keys and values:", sec("progress", {"rev": r, "value": {"level": 5, "mathLevel": "K", "qLevel": 2, "gradeBand": "3-5", "my_grade": 4, "Grade": 1, "skill": "mult", "standard": "x"}}))
print("  ... 'grade' itself:", sec("progress", {"rev": r + 1, "value": {"grade": 4}}), "| q_grade:", sec("progress", {"rev": r + 1, "value": {"q_grade_math": 4}}), "| a standard code as a value:", sec("progress", {"rev": r + 1, "value": {"x": "3.C.2"}}),
      "| a skill id:", sec("progress", {"rev": r + 1, "value": {"x": "m3_mult"}}), "| the id inside a longer word:", sec("progress", {"rev": r + 1, "value": {"x": "m3_multX", "y": "xm3_mult"}}))
r = A.get("/me/save")[1]["sections"]["porch"]["rev"]
wide = {f"k{i}": i for i in range(900)}
print("wide (900 keys):", sec("porch", {"rev": r, "value": wide}), "| 9 deep:", sec("porch", {"rev": r + 1, "value": {"a": {"a": {"a": {"a": {"a": {"a": {"a": {"a": {"a": 1}}}}}}}}}}),
      "| list of 2000 numbers:", sec("porch", {"rev": r + 1, "value": {"l": list(range(1500))}}))
print("/me/save now:", len(A.get("/me/save")[3]), "B")
