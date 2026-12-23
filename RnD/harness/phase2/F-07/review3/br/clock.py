#!/usr/bin/env python3
"""Real Chrome: N tabs earn coins while Date (wall clock) jumps back/forward in some tabs; performance.now / timers untouched."""
import json, os, sys, time
ROOT = os.path.abspath(sys.argv[1]); N = int(sys.argv[2]); JUMPY = int(sys.argv[3]); SECS = int(sys.argv[4]); sys.path.insert(0, ROOT + "/tools")
import shot
shot.ROOT = ROOT
pl = lambda i, coins: {"id": f"p{i}", "name": f"Kid{i}", "grade": 3, "coins": coins, "created": 1}
seed = {"players": [pl(1, 0)], "settings": {"v": 3, "roamLimit": 0, "quality": "low", "sound": False, "music": False}}
JS = r"""
(() => { const S = SD.save; S.player = S.players[0];
  const RD = Date, real = RD.now.bind(RD); let off = 0, a = %d >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  class FD extends RD { constructor(...x) { if (x.length) super(...x); else super(real() + off); } static now() { return real() + off; } }
  window.Date = FD; window.__sum = 0; window.__jumps = []; window.__stop = false; window.__n = 0; window.__p0 = performance.now();
  const J = [-3 * 864e5, -5 * 36e5, -10 * 6e4, 10 * 6e4, 5 * 36e5, 3 * 864e5, -40 * 864e5, 40 * 864e5, -90 * 1000, 90 * 1000];
  const earn = () => { if (window.__stop) return; const c = 1 + Math.floor(rnd() * 5); S.addCoins(c); window.__sum += c; window.__n++;
    const q = rnd(); if (q < 0.12) S.flush(); else if (q < 0.2) S.recordAnswer("add", true, 400); setTimeout(earn, 20 + rnd() * 700); };
  const jump = () => { if (window.__stop) return; if (%s) { off += J[Math.floor(rnd() * J.length)]; window.__jumps.push(off); } setTimeout(jump, 300 + rnd() * 3000); };
  earn(); jump(); return 1; })()
"""
with shot.Browser({"w": 1366, "h": 600, "seed": seed, "outDir": os.path.dirname(os.path.abspath(__file__)) + "/shots"}) as b:
    first = b.call("GET", "/window"); to = lambda h: b.call("POST", "/window", {"handle": h})
    def ready():
        if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.sync", 180): sys.exit("FAIL: the title did not come")
    def tab():
        h = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(h); b.call("POST", "/url", {"url": b.url}); ready(); return h
    ready(); hs = [first] + [tab() for _ in range(N - 1)]
    hid = []
    for i, h in enumerate(hs):
        to(h); hid.append(b.ev("document.hidden")); b.ev(JS % (1000 + i * 77, "true" if i < JUMPY else "false"))
    print("tabs", N, "with a jumping clock", JUMPY, "document.hidden per tab", hid, flush=True)
    time.sleep(SECS)
    for h in hs: to(h); b.ev("window.__stop=true;1")
    time.sleep(16)
    sums, lives, jumps, ns, offs = [], [], [], [], []
    for h in hs:
        to(h); sums.append(b.ev("window.__sum")); lives.append(b.ev("SD.save.player.coins")); jumps.append(b.ev("window.__jumps.length")); ns.append(b.ev("window.__n"))
        offs.append(b.ev("Math.round((window.__jumps[window.__jumps.length-1]||0)/60000)"))
    d = b.ev("JSON.parse(localStorage.getItem('snowDay.v1'))"); p = d["players"][0]
    daily = sum(v["coins"] for v in p["stats"]["daily"].values())
    good = p["coins"] == sum(sums) and all(x == p["coins"] for x in lives)
    print("PASS" if good else "FAIL", f"disk {p['coins']} want {sum(sums)}; live per tab {sorted(set(lives))}; awards per tab {ns}; jumps per tab {jumps}; final clock offset (min) {offs}; daily days {len(p['stats']['daily'])} sum {daily}; seen tabs {len(d['w']['seen'])}", flush=True)
    # skewed clocks: two tabs buy different things in the same real instant, 100 coins left for one
    if N >= 2:
        for h in hs: to(h); b.ev("SD.save.sync();1")
        to(hs[0]); have = b.ev("SD.save.player.coins"); b.ev(f"SD.save.addCoins({100 - have});SD.save.flush();1") if have != 100 else None
        time.sleep(4); at = None
        to(hs[0]); real_at = b.ev("performance.timeOrigin+performance.now()") + 3000
        for h, item in ((hs[0], "trail:gold"), (hs[-1], "pet:fox")):
            to(h); b.ev(f"(()=>{{const w=()=>performance.timeOrigin+performance.now();setTimeout(()=>{{while(w()<{real_at});window.__r=SD.save.buy('{item}',80)}},Math.max(0,{real_at}-w()-40));return 1}})()")
        time.sleep(8); p = b.ev("JSON.parse(localStorage.getItem('snowDay.v1')).players[0]"); r = []
        for h in (hs[0], hs[-1]): to(h); r.append((b.ev("window.__r"), b.ev("SD.save.player.coins"), b.ev("SD.save.player.owned")))
        print("PASS" if p["coins"] == 20 and len(p["owned"]) == 1 and all(x[1] == 20 and x[2] == p["owned"] for x in r) else "FAIL", "skewed clocks, two purchases in one instant:", p["coins"], p["owned"], r, flush=True)
    bad = [x for x in b.errors() if "PAGE ERROR" in x or "console.error" in x]; print("errors", bad[:3])
