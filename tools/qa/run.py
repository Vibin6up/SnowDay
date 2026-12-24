#!/usr/bin/env python3
"""Runs browser tests one after the other and says how each went:  python3 tools/qa/run.py test_tabs "test_workspace card sums" selftest
A name is a suite of this folder or a tools/test_*.py; words after it, in the same quotes, go to that test. Without a name: the list.

Each test is a program of its own, exactly as when it is started by hand, so tests that use qa/driver.py and tests that do not can stand side
by side. A test with the driver passes only with exit code 0 AND the line "RESULT pass" at its end; any other by its exit code alone. The
exit code here is 1 when any failed."""
import os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); TOOLS = os.path.dirname(HERE)
FILES = {f[:-3]: os.path.join(HERE, f) for f in os.listdir(HERE) if f.endswith(".py") and f not in ("run.py", "driver.py")}
FILES.update({f[:-3]: os.path.join(TOOLS, f) for f in os.listdir(TOOLS) if f.startswith("test_") and f.endswith(".py")})
def strict(name):
    with open(FILES[name], encoding="utf-8") as fh: return "driver.main(" in fh.read()

def one(name, args):
    print(f"\n== {name} {' '.join(args)}", flush=True); last, t0 = "", time.time()
    p = subprocess.Popen([sys.executable, FILES[name], *args], stdout=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    for line in p.stdout:
        print(line, end="", flush=True)
        if line.strip(): last = line.strip()
    code = p.wait(); good = code == 0 and (last.startswith("RESULT pass ") or not strict(name))
    why = "" if good else f", exit code {code}" + (", and no RESULT line at its end" if strict(name) and not last.startswith("RESULT ") else "")
    return good, f"{'ok  ' if good else 'FAIL'} {name:20} {time.time() - t0:6.0f} s  {last if strict(name) else 'without the driver'}{why}"

if __name__ == "__main__":
    want = [w.split() for w in sys.argv[1:]]
    if not want or any(not w or w[0] not in FILES for w in want):
        sys.exit(f"{__doc__}\n\nWith the driver: {', '.join(n for n in sorted(FILES) if strict(n))}\nWithout: {', '.join(n for n in sorted(FILES) if not strict(n)) or 'none'}")
    done = [one(w[0], w[1:]) for w in want]
    print("\n== result\n" + "\n".join(d[1] for d in done)); sys.exit(0 if all(d[0] for d in done) else 1)
