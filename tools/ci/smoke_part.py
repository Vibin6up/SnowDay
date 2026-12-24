#!/usr/bin/env python3
"""One part of the smoke run, so that three machines can share it.
Usage: python3 tools/ci/smoke_part.py 1|2|3 [--jobs N]     run one part
       python3 tools/ci/smoke_part.py --check               only check that every case is in exactly one part

Parts 1 and 2 are the lists below; they only balance the time. The last part takes everything else, so a new game is never
left out. Every run first asks smoke.py for its full list of cases and stops if one is in no part, or in two.
"""
import os, sys, types
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import smoke
from qa import driver

FIXED = [["app", "snowball"], ["loops", "cocoa", "skating"]]

def share(cases):
    """The parts, or an exit with what is wrong with them."""
    named = [c for part in FIXED for c in part]
    parts = FIXED + [[c for c in cases if c not in named]]
    wrong = [f"{c} is in {n} parts" for c in cases if (n := sum(p.count(c) for p in parts)) != 1]
    wrong += [f"{c} is not a case of smoke.py" for c in named if c not in cases]
    if not all(parts): wrong.append("a part is empty")
    if wrong: sys.exit("smoke_part: " + "; ".join(wrong))
    return parts

def all_cases():
    run = smoke.Run(types.SimpleNamespace(root="", browser=None), lambda stage, text: driver.RUN.fail(f"{stage}: {text}") or print(f"{stage}: {text}"))
    try:
        run.open(smoke.SEED)
        return smoke.cases(run.b)
    finally: run.close()

def main():
    want = sys.argv[1] if len(sys.argv) > 1 else ""
    if want != "--check" and want not in [str(i + 1) for i in range(len(FIXED) + 1)]: sys.exit(__doc__)
    parts = share(all_cases())
    for i, p in enumerate(parts): print(f"part {i + 1}: {', '.join(p)}", flush=True)
    if want == "--check": return
    script = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "smoke.py")
    os.execv(sys.executable, [sys.executable, script, "--only", ",".join(parts[int(want) - 1]), *sys.argv[2:]])

if __name__ == "__main__":
    driver.main(main)
