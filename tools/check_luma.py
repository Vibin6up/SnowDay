#!/usr/bin/env python3
"""Light check for the town: is anything blown out by day, and does the evening look like evening?

Usage:  python3 tools/check_luma.py [--keep folder]        (needs what tools/shot.py needs, plus PIL)

It drives tools/shot.py, takes the town at 1366x600 from four places with the falling snow and the buttons hidden, and
measures the pictures:
  midday    pixels at luminance 250 or more: under 2% of every view
  twilight  no road or footpath brighter than the lamp pools; open snow reads blue
To know which pixels are road, pool or open snow it takes every twilight view twice, the second time with those meshes
painted in flat colors. Exit code 0 = all passed, 1 = something failed.
"""
import json, os, subprocess, sys, tempfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIEWS = {"gate": "SD.Town.test.teleport('home')", "plaza": "SD.Town.test.place(6,-16,-0.2)",
         "street": "SD.Town.test.place(-12,-31,-1.45)", "lodge": "SD.Town.test.place(-20,8,-2.5)"}
MAX_CLIPPED = 2.0
PLAYER = {"id": "p1", "name": "Test", "grade": 3, "subject": "both", "coins": 0}
SETTINGS = {"roamLimit": 0, "unlockAllGames": True, "timeOfDay": "midday", "v": 3, "quality": "auto"}
# Same flat colors in the page and here: open snow blue, roads and paths red, the inner quarter of each lamp pool green.
PAINT = """(function(){const T=THREE,flat=(c,f)=>new T.MeshBasicMaterial({color:c,fog:false,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:f});
const G=flat(0x0000ff,0),R=flat(0xff0000,-3),L=flat(0x00ff00,-5);L.alphaTest=0.5;L.map=SD.E.canvasTex(64,64,g=>{g.fillStyle='#fff';g.beginPath();g.arc(32,32,8,0,7);g.fill()});G.transparent=false;G.depthWrite=true;window.__back=[];
SD.E.world.traverse(o=>{if(!o.isMesh||!o.material)return;let m=null;
if(o.renderOrder===-3||o.renderOrder===-2)m=R;else if(o.renderOrder===-0.5&&o.isInstancedMesh)m=L;
else if(o.geometry.type==='RingGeometry'&&o.geometry.parameters.outerRadius>200)m=G;
if(m){__back.push([o,o.material]);o.material=m}});return __back.length})()"""
UNPAINT = "__back.forEach(b=>{b[0].material=b[1]})"

def take(folder):
    steps = [{"waitFor": "window.SD&&SD.App", "timeout": 20000}, {"wait": 1000}, {"eval": "window.SD_TOWN_TEST={noIntro:true}"},
             {"eval": "document.querySelector('#playerGrid button').click()"}, {"waitFor": "SD.App.mode==='hub'", "timeout": 30000}, {"wait": 2500},
             {"eval": "SD.E.cycleTimeOfDay(false);SD.E.snow.visible=false;(function(){const s=document.createElement('style');"
                      "s.textContent='body>*:not(#stage){visibility:hidden!important}';document.head.appendChild(s)})()"}]
    for tod in ("midday", "twilight"):
        steps.append({"eval": f"SD.E.env('{tod}')"})
        for v, place in VIEWS.items():
            steps += [{"eval": "SD.E.applyQuality('auto');" + place}, {"wait": 1000}, {"shot": f"{tod}-{v}.png"}]
            if tod == "twilight": steps += [{"eval": PAINT, "print": True}, {"wait": 500}, {"shot": f"mask-{v}.png"}, {"eval": UNPAINT}]
    cfg = {"w": 1366, "h": 600, "outDir": folder, "seed": {"players": [PLAYER], "settings": SETTINGS}, "steps": steps}
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "shot.py"), "-"], input=json.dumps(cfg), capture_output=True, text=True, cwd=ROOT)
    missing = [n for n in [f"{t}-{v}.png" for t in ("midday", "twilight") for v in VIEWS] + [f"mask-{v}.png" for v in VIEWS] if not os.path.exists(os.path.join(folder, n))]
    if r.returncode or missing: print(r.stdout[-2000:] + r.stderr[-2000:]); sys.exit(f"screenshots failed (missing: {missing})")

def load(folder, name):
    im = Image.open(os.path.join(folder, name)).convert("RGB")
    b = im.tobytes()
    return im, list(zip(b[0::3], b[1::3], b[2::3])), list(im.convert("L").tobytes())

def pct(v, p): v = sorted(v); return v[min(len(v) - 1, int(len(v) * p))]

def main():
    keep = sys.argv[sys.argv.index("--keep") + 1] if "--keep" in sys.argv else None
    tmp = None if keep else tempfile.TemporaryDirectory()
    folder = os.path.abspath(keep) if keep else tmp.name
    os.makedirs(folder, exist_ok=True)
    for n in os.listdir(folder):   # never judge pictures left from an earlier run
        if n.startswith(("midday-", "twilight-", "mask-")) and n.endswith(".png"): os.remove(os.path.join(folder, n))
    take(folder); bad = 0
    def say(ok, text):
        nonlocal bad
        bad += not ok; print(("ok    " if ok else "FAIL  ") + text)
    for v in VIEWS:
        _, _, lum = load(folder, f"midday-{v}.png"); share = 100 * sum(x >= 250 for x in lum) / len(lum)
        say(share < MAX_CLIPPED, f"midday {v}: {share:.2f}% of pixels at 250+ (limit {MAX_CLIPPED}%)")
    roads, pools, snow = [], [], []
    for v in VIEWS:
        _, rgb, lum = load(folder, f"twilight-{v}.png"); _, mask, _ = load(folder, f"mask-{v}.png")
        r = [l for l, m in zip(lum, mask) if m == (255, 0, 0)]; p = [l for l, m in zip(lum, mask) if m == (0, 255, 0)]
        roads += r; pools += p; s = [c for c, m in zip(rgb, mask) if m == (0, 0, 255)]; snow += s
        if r: print(f"      twilight {v}: road pixels {len(r)}, brightest {max(r)}, typical {pct(r, .5)}")
        if s: c = [pct([q[i] for q in s], .5) for i in range(3)]; say(c[2] > c[0] + 40 and c[2] > c[1] + 20, f"twilight {v}: open snow is #{c[0]:02x}{c[1]:02x}{c[2]:02x} (must be clearly blue)")
    if not roads or not pools or not snow: say(False, f"mask found road {len(roads)}, pool {len(pools)}, snow {len(snow)} pixels"); sys.exit(1)
    heart = pct(pools, .5)   # typical brightness in the middle of a pool
    say(max(roads) < heart, f"twilight: brightest road pixel {max(roads)}, heart of the lamp pools {heart}")
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
