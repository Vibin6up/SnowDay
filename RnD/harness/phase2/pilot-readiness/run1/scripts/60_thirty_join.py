"""A class signs in within the same minute from one network: every card child asks for the names, signs in, and loads /me and /me/config, all at once; then five children mistype."""
import json, os, time, threading, requests
HERE = os.path.dirname(os.path.abspath(__file__)); BASE = "http://localhost:35989/api/v1"
K = json.load(open(os.path.join(HERE, "class.json"))); cards = json.load(open(os.path.join(HERE, "cards.json")))["cards"]
out = []; lock = threading.Lock()
def child(c, wrong=0):
    s = requests.Session(); s.headers["Origin"] = "http://localhost:35989"; t0 = time.time(); steps = []
    try:
        r = s.post(BASE + "/auth/roster/names", json={"code": K["code"]}, timeout=30); steps.append(("names", r.status_code))
        names = r.json().get("students") or r.json().get("names") or []
        h = [n for n in names if n.get("display_name") == c["display_name"] or n.get("name") == c["display_name"]]
        handle = (h[0].get("handle") or h[0].get("id")) if h else None
        for i in range(wrong):
            r = s.post(BASE + "/auth/roster/sign-in", json={"code": K["code"], "handle": handle, "pictures": ["star", "star", "star"]}, timeout=30); steps.append(("wrong", r.status_code, (r.json().get("error") or {}).get("code")))
        r = s.post(BASE + "/auth/roster/sign-in", json={"code": K["code"], "handle": handle, "pictures": c["pictures"]}, timeout=30); steps.append(("in", r.status_code, (r.json().get("error") or {}).get("code") if r.status_code >= 400 else None))
        for p in ("/me", "/me/config"):
            r = s.get(BASE + p, timeout=30); steps.append((p, r.status_code))
    except Exception as e: steps.append(("EXC", repr(e)[:80]))
    with lock: out.append((c["display_name"], round(time.time() - t0, 2), steps))
print("first reply shape:", json.dumps(requests.post(BASE + "/auth/roster/names", json={"code": K["code"]}, headers={"Origin": "http://localhost:35989"}).json())[:260])
for rnd, wrong in (("all at once", 0), ("again, 5 children mistype twice first", 2)):
    out.clear(); th = [threading.Thread(target=child, args=(c, wrong if i < 5 else 0)) for i, c in enumerate(cards)]
    t0 = time.time(); [t.start() for t in th]; [t.join() for t in th]
    bad = [o for o in out if any((s[1] if isinstance(s[1], int) else 599) >= 400 and s[0] != "wrong" for s in o[2])]
    print("%s: %d children in %.1f s; slowest %.1f s; failed %d" % (rnd, len(out), time.time() - t0, max(o[1] for o in out), len(bad)))
    for o in bad[:4]: print("   ", o)
    if wrong: print("    a mistyper:", [o for o in out if any(s[0] == "wrong" for s in o[2])][0])
