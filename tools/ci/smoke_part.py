#!/usr/bin/env python3
"""One half of the smoke run, so that two machines can share it.  Usage: python3 tools/ci/smoke_part.py 1|2 [--jobs N]

Part 1 is the list below. Part 2 asks the game for its games and takes all the others, so a new game is never left out.
The list only balances the time: the first visit and the longest game beside two quick ones.
"""
import os, sys, types
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import smoke

PART_1 = ["app", "snowball", "studio", "fishing"]

def others():
    run = smoke.Run(types.SimpleNamespace(root="", browser=None), lambda stage, text: print(f"{stage}: {text}"))
    try:
        run.open(smoke.SEED)
        return [g for g in run.b.ev("SD.Games.list().map(function (g) { return g.id; })") if g not in PART_1]
    finally: run.close()

def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("1", "2"): sys.exit(__doc__)
    names = PART_1 if sys.argv[1] == "1" else others()
    if not names: sys.exit("smoke_part: nothing left for part 2")
    script = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "smoke.py")
    os.execv(sys.executable, [sys.executable, script, "--only", ",".join(names), *sys.argv[2:]])

if __name__ == "__main__":
    main()
