#!/usr/bin/env python3
"""Take pictures of the art viewer: one browser, many pages.

    python3 tools/art_check/view_shot.py --out DIR [--size 1366x600] NAME "set=kid&pose=wave" [NAME "QUERY" ...]

A NAME may carry its own size: NAME@900x700. Every page gets &hud=0 unless the query sets hud. Exit 1 if a page fails.
Set CHROME to the graphics-card launcher for speed; leave it unset for software drawing."""
import os, sys, time
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import shot


def run(pages, out, size=(1366, 600), wait=40):
    """pages = [(name, query, (w, h) or None)] -> number of failures. Pictures land in out/NAME.png."""
    os.makedirs(out, exist_ok=True)
    bad = 0
    with shot.Browser({"w": size[0], "h": size[1], "outDir": out, "path": "art/viewer/index.html?set=empty&hud=0"}) as b:
        b.call("POST", "/timeouts", {"script": 120000})
        cur = size
        for name, q, sz in pages:
            sz = sz or size
            if sz != cur:
                b.fit(sz[0], sz[1]); cur = sz
            if "hud=" not in q:
                q += "&hud=0"
            b.ev(f"window.SDV = null; location.search = '?{q}'; 0")
            time.sleep(0.5)
            try:
                b.wait_for("window.SDV && (SDV.ok || SDV.error) ? 1 : 0", wait)
            except Exception as e:
                print(f"FAIL {name}: the page did not finish loading ({e})"); bad += 1; continue
            err = b.ev("SDV.error || ''")
            if err:
                print(f"FAIL {name}: {err[:400]}"); bad += 1; continue
            b.ev("SDV.measure(3); 0")
            b.shot(name + ".png")
        errs = b.errors()
        if errs:
            print("page errors:", errs[:6]); bad += 1
    return bad


def main():
    a = sys.argv[1:]
    out = a[a.index("--out") + 1]
    size = tuple(int(x) for x in a[a.index("--size") + 1].split("x")) if "--size" in a else (1366, 600)
    rest = [x for i, x in enumerate(a) if x not in ("--out", "--size") and (i == 0 or a[i - 1] not in ("--out", "--size"))]
    pages = []
    for name, q in zip(rest[0::2], rest[1::2]):
        sz = None
        if "@" in name:
            name, s = name.split("@")
            sz = tuple(int(x) for x in s.split("x"))
        pages.append((name, q, sz))
    return 1 if run(pages, out, size) else 0


if __name__ == "__main__":
    sys.exit(main())
