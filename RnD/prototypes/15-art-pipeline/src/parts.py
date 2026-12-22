"""parts.py: builds every module once and caches it (pickle) keyed by the source text, so a re-run is fast."""
import sys, os, pickle, hashlib, time, inspect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clay, assets
from assets import *
CACHE = os.environ.get("CLAY_CACHE", os.path.expanduser("~/.cache/snowday-tools/clay")); os.makedirs(CACHE, exist_ok=True)
DEFS = dict(head=head, face=face, brows=brows, jacket=jacket, mitts=cuffs_mitts, pants=pants, boots=boots, beanie=beanie, chair=wheelchair, fox=fox, pine=pine, bench=bench, lamp=lamp, cabin=cabin)
for s in STY:
    for v in ("open", "band", "cap"): DEFS[f"hair_{s}.{v}"] = (lambda s=s, v=v: hair(s, v, 2000 if s != "sweep" else 1500))
    DEFS[f"earmuffs.{s}"] = (lambda s=s: earmuffs(s)); DEFS[f"ci_L.{s}"] = (lambda s=s: cochlear(s, 1)); DEFS[f"ci_R.{s}"] = (lambda s=s: cochlear(s, -1))
src = open(clay.__file__).read().encode(); asrc = open(assets.__file__).read().encode(); KEY = hashlib.md5(src + asrc).hexdigest()[:10]
def get(name, force=False):
    f = f"{CACHE}/{name}.{KEY}.pkl"
    if os.path.exists(f) and not force: return pickle.load(open(f, "rb"))
    t = time.time(); p = DEFS[name](); pickle.dump(p, open(f, "wb")); n = sum(len(q["t"]) for q in (p if isinstance(p, tuple) else (p,))); print(f"BUILT {name:18s} {n:5d} tris {time.time() - t:5.1f}s", flush=True); return p
if __name__ == "__main__":
    from multiprocessing import Pool
    names = [a for a in sys.argv[sys.argv.index("--") + 1:]] if "--" in sys.argv else list(DEFS)
    for n in names:
        try: get(n)
        except Exception as e: import traceback; print("FAIL", n, repr(e)); traceback.print_exc(limit=-3)
