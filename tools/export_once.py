#!/usr/bin/env python3
"""Write server/once.json: the once-only things a child can find, for the server's check of "collect" events.

Usage:  python3 tools/export_once.py           write the file
        python3 tools/export_once.py --check   change nothing; exit 1 when the file no longer matches the game

The sync takes a "collect" only for a key in this list, pays at most the coins written here and gives only the prize
written here. So a browser cannot invent finds, and a child's list of finds can never grow past this list.

  day    once each school day: the coin finds that js/core/town.js adds with Town.addSecret (the golden snowflakes)
  ever   once for good: every achievement ("ach:<id>") and the prize of each finished group ("reward:<group>"),
         from server/catalog.json, which tools/export_catalog.py reads out of the running game

Run it in the same commit as a new secret, achievement or prize. server/tests/sync/ fails while the file is stale.
It is a stopgap like export_catalog.py: G-07 turns the game's lists into data files that both sides read.
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOWN = os.path.join(ROOT, "js", "core", "town.js")
CATALOG = os.path.join(ROOT, "server", "catalog.json")
OUT = os.path.join(ROOT, "server", "once.json")
KEY = re.compile(r"^[a-z0-9][a-z0-9_.:-]{0,39}$")


def day_finds():
    """The lists that town.js hands to Town.addSecret with coins: [["flake1", [x, z]], ...].forEach(... coins: 1 ...)."""
    with open(TOWN, encoding="utf-8") as fh:
        text = fh.read()
    finds = {}
    for m in re.finditer(r"\[((?:\s*\[\"[a-z0-9_]+\",\s*\[[^\]]*\]\],?)+)\s*\]\.forEach\(\(\[id, pos\]\) => Town\.addSecret\(\{([^}]*)\}\)\)", text):
        coins = re.search(r"\bcoins:\s*(\d+)", m.group(2))
        if coins:
            for key in re.findall(r"\[\"([a-z0-9_]+)\",", m.group(1)):
                finds[key] = {"coins": int(coins.group(1))}
    # A secret added one at a time: Town.addSecret({ id: "x", ..., coins: n, ... })
    for m in re.finditer(r"Town\.addSecret\(\{\s*id:\s*\"([a-z0-9_]+)\"([^}]*)\}", text):
        coins = re.search(r"\bcoins:\s*(\d+)", m.group(2))
        if coins:
            finds[m.group(1)] = {"coins": int(coins.group(1))}
    if not finds:
        raise SystemExit("export_once.py: no coin find was read from js/core/town.js: the script no longer knows how town.js lists them")
    return finds


def wanted():
    with open(CATALOG, encoding="utf-8") as fh:
        catalog = json.load(fh)
    items = {i["id"]: i for i in catalog["items"]}
    ever = {"ach:" + a["id"]: {} for a in catalog["achievements"]}
    for r in catalog["achievement_rewards"]:
        item = next((i["id"] for i in catalog["items"] if r["item"] in [i["id"]] + i.get("aliases", [])), None)
        if item is None or items[item]["get"] != "achievement":
            raise SystemExit("export_once.py: the prize %r of group %r is no achievement prize in server/catalog.json" % (r["item"], r["group"]))
        ever["reward:" + r["group"]] = {"item": item}
    data = {
        "about": "Made by tools/export_once.py from js/core/town.js and server/catalog.json. Never edit by hand.",
        "day": dict(sorted(day_finds().items())),
        "ever": dict(sorted(ever.items())),
    }
    bad = [k for k in list(data["day"]) + list(data["ever"]) if not KEY.match(k)]
    if bad:
        raise SystemExit("export_once.py: keys the sync cannot carry: %r" % bad)
    return json.dumps(data, indent=1) + "\n"


def main(args):
    text = wanted()
    if "--check" in args:
        try:
            with open(OUT, encoding="utf-8") as fh:
                same = fh.read() == text
        except OSError:
            same = False
        print("server/once.json is up to date" if same else "server/once.json is out of date: run python3 tools/export_once.py")
        return 0 if same else 1
    with open(OUT, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    print("wrote server/once.json")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
