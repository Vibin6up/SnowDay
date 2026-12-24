#!/usr/bin/env python3
"""Proves the teacher's skill switches hold: plays the real games with most skills switched off and fails if a
switched-off skill is ever asked. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_skill_switches.py [--plays 3] [--root DIR]
--root tests another copy of the game (for example an older commit). Exit code 0 = pass, 1 = fail.

How: tools/playbot.py plays the games on a virtual clock and answers right and wrong in turn. A question counts as asked when it goes on the whiteboard's "current question" (every game and
the card do that) or is recorded.
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot
from qa import driver

INWORLD = ["sled", "skating", "fishing", "delivery", "cocoa"]
CARD = ["snowball", "snowman", "bakery", "studio"]
# name, grade, skills left on, games, times each in-world game is played (None = --plays), refresher left waiting
# (a skill id: the lesson and practice question that open back in town after five misses)
CASES = [
    ("only Area (no in-world form)", 3, ["m3_area"], INWORLD + CARD, None, None),
    ("only Multiplication (in-world form)", 3, ["m3_mult"], INWORLD, None, None),
    ("only Commas (no in-world form)", 4, ["e4_commas"], INWORLD, None, None),
    ("only Rhyming words (in-world form)", 1, ["e1_rhyme"], INWORLD, None, None),
    ("only a grade 3 skill, grade 1 player", 1, ["e3_mainidea"], INWORLD, None, None),
    ("Area and Multiplication", 3, ["m3_area", "m3_mult"], INWORLD, None, None),
    ("every skill off", 3, [], INWORLD + CARD, 1, None),
    ("refresher waiting for a skill now off", 3, ["m3_area"], ["sled"], 1, "m3_mult"),
    ("refresher waiting for a skill still on", 3, ["m3_area"], ["sled"], 1, "m3_area"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plays", type=int, default=3)
    ap.add_argument("--root", default=shot.ROOT)
    a = ap.parse_args()
    shot.ROOT = os.path.abspath(a.root)
    st = {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low"}
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": look}], "settings": st}
    fails, table = [], {}
    with driver.Browser({"w": 1366, "h": 600, "seed": seed, "inject": playbot.INJECT}) as b:
        def need(expr, secs, what):
            if not b.wait_for(expr, secs): sys.exit(f"FAIL: {what} did not come within {secs} s")
        need("window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60, "the title")
        b.ev("window.SD_TOWN_TEST={noIntro:true};__setup();document.querySelector('#playerGrid button').click()")
        need("SD.App.mode==='hub'", 60, "the town")
        b.ev("window.__turbo=true")
        sweep = b.ev("__sweep(40)")
        print(f"each skill alone: {sweep['combos']} skill-grade pairs, {sweep['draws']} draws, {sweep['leaking']} skills leaked others")
        if sweep["leaking"]: fails.append("the pickers drew switched-off skills")
        for i, (name, grade, on, games, plays, wait) in enumerate(CASES):
            for g in games:
                row = table[(i, g)] = {"plays": 0, "on": 0, "off": {}, "notes": 0, "refreshers": 0}
                for _ in range(1 if g in CARD else plays or a.plays):
                    b.ev(f"window.__r=null;__set({grade},{json.dumps(on)});__play('{g}',{json.dumps(wait)}).then(r=>{{window.__r=r}});0")
                    need("window.__r", 240, f"the end of {g} ({name})")
                    r = b.ev("__r")
                    row["plays"] += 1; row["notes"] += r["notes"]; row["refreshers"] += r["refreshers"]
                    for k, v in r["asked"].items():
                        if k in on: row["on"] += v
                        else: row["off"][k] = row["off"].get(k, 0) + v
                    if not r["ok"]: fails.append(f"{g} did not finish ({name})")
                fails += [f"{g}: {line[:300]}" for line in b.errors()]
    for i, (name, grade, on, games, _, wait) in enumerate(CASES):
        print(f"\n{name}, grade {grade}")
        for g in games:
            r = table.get((i, g))
            if not r: continue
            print(f"  {g:9} plays {r['plays']}  allowed asked {r['on']:3}  switched-off asked {sum(r['off'].values()):3}"
                  + (f"  refreshers {r['refreshers']}" if wait else "")
                  + (f"  teacher note {r['notes']}" if r["notes"] else "") + (f"  {sorted(r['off'])}" if r["off"] else ""))
            if r["off"]: fails.append(f"{g}: switched-off skills asked ({name})")
            if on and not r["on"]: fails.append(f"{g}: asked nothing ({name})")
            if wait and r["refreshers"] != int(wait in on): fails.append(f"{g}: refresher shown {r['refreshers']} times ({name})")
            if not on and not r["notes"]: fails.append(f"{g}: no teacher note with every skill off")
    print("\n" + ("PASS" if not fails else "FAIL"))
    for f in fails: driver.RUN.fail(f)
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    driver.main(main)
