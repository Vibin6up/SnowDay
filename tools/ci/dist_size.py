#!/usr/bin/env python3
"""Sizes of the built copy, after "npm run build". Usage: python3 tools/ci/dist_size.py [out.json]"""
import gzip, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SITE, ZIP = os.path.join(ROOT, "dist", "snowday"), os.path.join(ROOT, "dist", "snowday-web.zip")
# Not part of the game: the build must leave these out (tools/make_web.py SKIP_PATHS / SHIP). assets/kit/ ships since
# js/core/kit_loader.js loads it (behind ?kit=1); its sources in art/ never do.
NOT_YET = ("art/",)

def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "test-results", "dist-size.json")
    if not os.path.isfile(ZIP): sys.exit("dist_size: no dist/snowday-web.zip. Run: npm run build")
    top, text = {}, {"files": 0, "bytes": 0, "gzip_bytes": 0}
    for base, _, files in os.walk(SITE):
        for f in files:
            path = os.path.join(base, f); rel = os.path.relpath(path, SITE).replace(os.sep, "/")
            part = rel.split("/")[0] if "/" in rel else "(top)"
            n = os.path.getsize(path)
            t = top.setdefault(part, {"files": 0, "bytes": 0}); t["files"] += 1; t["bytes"] += n
            if f.endswith((".html", ".js", ".css", ".json")):   # what the host sends compressed
                with open(path, "rb") as fh: text["gzip_bytes"] += len(gzip.compress(fh.read(), 6))
                text["files"] += 1; text["bytes"] += n
    early = [r for r in (os.path.relpath(os.path.join(b, f), SITE).replace(os.sep, "/") for b, _, fs in os.walk(SITE) for f in fs) if r.startswith(NOT_YET)]
    if early: sys.exit(f"dist_size: {len(early)} files that no page loads yet are in the built copy (first: {early[0]}). tools/make_web.py must skip them.")
    size = {"total_bytes": sum(t["bytes"] for t in top.values()), "zip_bytes": os.path.getsize(ZIP), "parts": top, "text": text}
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh: json.dump(size, fh, indent=1)
    print(json.dumps(size, indent=1))

if __name__ == "__main__":
    main()
