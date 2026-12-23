#!/usr/bin/env python3
"""Runs suites of this folder:  python3 tools/qa/run.py [suite ...]     Without a name: which suites there are.
A suite is a file here with a main() that uses qa/driver.py. Each one runs by itself; the exit code is 1 when any failed."""
import os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SUITES = sorted(f[:-3] for f in os.listdir(HERE) if f.endswith(".py") and f not in ("run.py", "driver.py"))
if __name__ == "__main__":
    want = sys.argv[1:]
    if not want or any(w not in SUITES for w in want): sys.exit(f"{__doc__}\nSuites: {', '.join(SUITES)}")
    bad = [w for w in want if subprocess.run([sys.executable, os.path.join(HERE, w + ".py")]).returncode]
    print(f"{len(want) - len(bad)} of {len(want)} suites passed" + (": failed " + ", ".join(bad) if bad else "")); sys.exit(1 if bad else 0)
