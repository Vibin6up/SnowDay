#!/usr/bin/env python3
"""Write server/words.json: every id word of the game, for the server's check of what a save may hold.

Usage:  python3 tools/export_words.py           write the file
        python3 tools/export_words.py --check   change nothing; exit 1 when the file no longer matches the game

A save section (look, equipped things, porch, preferences, progress) is made of the game's own ids: "ponytail",
"mini_pine", "celesta". The sync keeps a text or a field name of a section only when it is one of these words, an id of
server/catalog.json or server/once.json, a colour or a number. Anything else is stored as "other", so nothing a child
typed (a pet's name, a sentence in a made-up field) can sit in a save or reach another screen.

The words are read from the game's scripts as they are written: every quoted text that is one word, and every field
name. The question banks (js/skills/, questions.js and the lesson texts) are left out: they are a dictionary of
English, and their ids say which skill a child works on.

Run it in the same commit as a new look, item, place or save field. server/tests/sync/ fails while the file is stale.
It is a stopgap like export_catalog.py: G-07 turns the game's lists into data files that both sides read.
"""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "server", "words.json")
SKIP = ("js/lib/", "js/skills/", "js/core/questions.js", "js/core/standards_lessons.js", "js/core/remediation.js", "js/core/math_tools.js",
        "js/core/perf.js")   # the speed numbers (F-09): nothing of them is ever in a save
WORD = r"[A-Za-z][A-Za-z0-9_]{0,31}"
# Save fields that the server must keep whatever this copy of the game writes: the practice record of the K questions
# ({n, at}, js/core/save.js) and the first-time tour (townSeen.tour = {v, step, done}, js/core/town.js).
ALWAYS = {"practice", "n", "at", "townSeen", "tour", "v", "step", "done"}
FOUND = re.compile(r"(?<![A-Za-z0-9_\\])(?:\"(" + WORD + r")\"|'(" + WORD + r")'|`(" + WORD + r")`|(" + WORD + r")\s*:(?!:))")


def wanted():
    words = set(ALWAYS)
    files = sorted(glob.glob(os.path.join(ROOT, "js", "**", "*.js"), recursive=True))
    for path in files:
        name = os.path.relpath(path, ROOT).replace(os.sep, "/")
        if name.startswith(SKIP + ("js/boot/",)):   # js/boot: the start screens (Q-04), never in a save
            continue
        with open(path, encoding="utf-8") as fh:
            for m in FOUND.finditer(fh.read()):
                words.add(next(g for g in m.groups() if g))
    if len(words) < 500:
        raise SystemExit("export_words.py: only %d words were read from js/: the script no longer knows how the game writes its ids" % len(words))
    return {"words": sorted(words)}


def main():
    text = json.dumps(wanted(), indent=0, ensure_ascii=True) + "\n"
    if "--check" in sys.argv:
        old = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else ""
        if old != text:
            print("server/words.json is stale: run python3 tools/export_words.py")
            return 1
        print("server/words.json is up to date")
        return 0
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(text)
    print("wrote server/words.json: %d words" % len(json.loads(text)["words"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
