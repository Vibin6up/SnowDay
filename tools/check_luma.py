#!/usr/bin/env python3
"""Light check for the town: is anything blown out by day, and does the evening look like evening?

Usage:  python3 tools/check_luma.py [--keep folder]        (needs what tools/shot.py needs, plus PIL)

It drives tools/shot.py, takes the town at 1366x600 from four places with the falling snow and the buttons hidden, and
measures the pictures:
  midday    pixels at luminance 250 or more: under 2% of every view
  twilight  no road or footpath brighter than the lamp pools; open snow reads blue; roads stay darker than the snow
            beside them, so the way can be followed; every entrance ring is clearly brighter than the ground around it
Both on the "auto" quality (soft look) and on "low" (the plain look of the slowest Chromebooks).
To know which pixels are road, pool or open snow it takes every twilight picture twice, the second time with those meshes
painted in flat colors. Exit code 0 = all passed, 1 = something failed.
"""
import json, os, subprocess, sys, tempfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIEWS = {"gate": "SD.Town.test.teleport('home')", "plaza": "SD.Town.test.place(6,-16,-0.2)",
         "street": "SD.Town.test.place(-12,-31,-1.45)", "lodge": "SD.Town.test.place(-20,8,-2.5)"}
RINGS = ["snowball", "snowman", "sled", "fishing", "cocoa", "skating", "studio", "delivery", "bakery", "rideshop"]
TIERS = ("auto", "low")
MAX_CLIPPED = 2.0
RING_LIFT = 20      # luminance steps (0-255) between a ring and the ground around it
ROAD_CONTRAST = 10  # the same between open snow and the middle of a road
PLAYER = {"id": "p1", "name": "Test", "grade": 3, "subject": "both", "coins": 0}
SETTINGS = {"roamLimit": 0, "unlockAllGames": True, "timeOfDay": "midday", "v": 3, "quality": "auto"}
# Same flat colors in the page and here: open snow blue, roads and paths red, the inner quarter of each lamp pool green,
# entrance rings yellow, plaza and cocoa stand paving purple. Halos are hidden: they would tint the colors.
PAINT = """(function(){const T=THREE,flat=(c,f)=>new T.MeshBasicMaterial({color:c,fog:false,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:f});
const H=flat(0,0);H.visible=false;const P=flat(0xff00ff,-3);P.alphaTest=0.5;const G=flat(0x0000ff,0),R=flat(0xff0000,-3),L=flat(0x00ff00,-5);L.alphaTest=0.5;L.map=SD.E.canvasTex(64,64,g=>{g.fillStyle='#fff';g.beginPath();g.arc(32,32,8,0,7);g.fill()});const Y=flat(0xffff00,-6);Y.map=SD.E.canvasTex(64,64,g=>{g.fillStyle='#fff';g.beginPath();g.arc(32,32,31,0,7);g.fill()});Y.alphaTest=0.5;G.transparent=false;G.depthWrite=true;window.__back=[];
SD.E.world.traverse(o=>{if(!o.isMesh||!o.material)return;let m=null;
if(o.renderOrder===-3||o.renderOrder===-2)m=R;else if(o.renderOrder===-2.1||o.renderOrder===-2.5)m=P;else if(o.renderOrder===-0.5&&o.isInstancedMesh)m=L;
else if(o.renderOrder===2&&o.geometry.type==='PlaneGeometry'&&o.geometry.parameters.width>4)m=Y;
else if(o.geometry.type==='RingGeometry'&&o.geometry.parameters.outerRadius>200)m=G;
if(!m&&o.material.blending===T.AdditiveBlending)m=H;
if(m){__back.push([o,o.material]);o.material=m}});return __back.length})()"""
UNPAINT = "__back.forEach(b=>{b[0].material=b[1]})"

def take(folder):
    steps = [{"waitFor": "window.SD&&SD.App", "timeout": 20000}, {"wait": 1000}, {"eval": "window.SD_TOWN_TEST={noIntro:true}"},
             {"eval": "document.querySelector('#playerGrid button').click()"}, {"waitFor": "SD.App.mode==='hub'", "timeout": 30000}, {"wait": 2500},
             {"eval": "SD.E.reduceMotion=true;SD.E.cycleTimeOfDay(false);SD.E.snow.visible=false;(function(){const s=document.createElement('style');"
                      "s.textContent='body>*:not(#stage){visibility:hidden!important}';document.head.appendChild(s)})()"}]
    names = []
    def shot(name):
        names.append(name + ".png"); steps.append({"shot": name + ".png"})
    def masked(name, kind):
        shot(f"{name}"); steps.append({"eval": PAINT}); steps.append({"wait": 400}); shot(name.replace(kind, "mask", 1)); steps.append({"eval": UNPAINT})
    for q in TIERS:
        for tod in ("midday", "twilight"):
            steps.append({"eval": f"SD.E.env('{tod}')"})
            for v, place in VIEWS.items():
                steps += [{"eval": f"SD.E.applyQuality('{q}');" + place}, {"wait": 1000}]
                if tod == "twilight": masked(f"twilight-{q}-{v}", "twilight")
                else: shot(f"midday-{q}-{v}")
        for g in RINGS:   # looking down on each ring from the side a child walks up from
            steps += [{"eval": f"SD.E.applyQuality('{q}');(function(){{const p=SD.Town.PLACES['{g}'],e=p.ent,d=p.dir;SD.Town.test.teleport('{g}',7);"
                               "SD.Town.test.cameraLook([e[0]-d[0]*8,5,e[1]-d[1]*8],[e[0],0,e[1]])})()"}, {"wait": 800}]
            masked(f"ring-{q}-{g}", "ring")
            steps.append({"eval": "SD.Town.test.resetCamera()"})
    cfg = {"w": 1366, "h": 600, "outDir": folder, "seed": {"players": [PLAYER], "settings": SETTINGS}, "steps": steps}
    for attempt in (1, 2):   # a busy machine can time a screenshot out: one second try
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "shot.py"), "-"], input=json.dumps(cfg), capture_output=True, text=True, cwd=ROOT)
        missing = [n for n in names if not os.path.exists(os.path.join(folder, n))]
        if not r.returncode and not missing: return
        print(f"attempt {attempt}: screenshots failed (missing {len(missing)})\n" + r.stdout[-1500:] + r.stderr[-1500:])
    sys.exit("no complete set of screenshots")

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
        if n.startswith(("midday-", "twilight-", "mask-", "ring-")) and n.endswith(".png"): os.remove(os.path.join(folder, n))
    take(folder); bad = 0
    def say(ok, text):
        nonlocal bad
        bad += not ok; print(("ok    " if ok else "FAIL  ") + text)
    for q in TIERS:
        for v in VIEWS:
            _, _, lum = load(folder, f"midday-{q}-{v}.png"); share = 100 * sum(x >= 250 for x in lum) / len(lum)
            say(share < MAX_CLIPPED, f"{q} midday {v}: {share:.2f}% of pixels at 250+ (limit {MAX_CLIPPED}%)")
        roads, pools = [], []
        for v in VIEWS:
            _, rgb, lum = load(folder, f"twilight-{q}-{v}.png"); _, mask, _ = load(folder, f"mask-{q}-{v}.png")
            r = [l for l, m in zip(lum, mask) if m == (255, 0, 0)]; pools += [l for l, m in zip(lum, mask) if m == (0, 255, 0)]
            s = [c for c, m in zip(rgb, mask) if m == (0, 0, 255)]; sl = [l for l, m in zip(lum, mask) if m == (0, 0, 255)]
            if not r or not s: say(False, f"{q} twilight {v}: found no road or no snow"); continue
            roads += r; c = [pct([p[i] for p in s], .5) for i in range(3)]; road, snow = pct(r, .3), pct(sl, .5)
            say(c[2] > c[0] + 40 and c[2] > c[1] + 20, f"{q} twilight {v}: open snow is #{c[0]:02x}{c[1]:02x}{c[2]:02x} (must be clearly blue)")
            say(snow - road >= ROAD_CONTRAST, f"{q} twilight {v}: snow {snow}, road {road} (at least {ROAD_CONTRAST} apart)")
        heart = pct(pools, .5) if pools else 0   # typical brightness in the middle of a pool
        top = pct(roads, .999) if roads else 999   # the last 0.1% are edge pixels shared with a snow cap or a lamp foot
        say(top < heart, f"{q} twilight: brightest road {top}, heart of the lamp pools {heart}")
        for g in RINGS:
            im, _, lum = load(folder, f"ring-{q}-{g}.png"); _, mask, _ = load(folder, f"mask-{q}-{g}.png"); w = im.width
            at = [i for i, m in enumerate(mask) if m == (255, 255, 0)]
            # only the ring asked for: the one around the middle of the picture
            at = [i for i in at if abs(i % w - w / 2) < 260 and abs(i // w - im.height / 2) < 160]
            if len(at) < 3000: say(False, f"{q} ring {g}: only {len(at)} pixels in view"); continue
            x0, x1, y0, y1 = min(i % w for i in at) - 90, max(i % w for i in at) + 90, min(i // w for i in at) - 30, max(i // w for i in at) + 45
            near = [lum[i] for i, m in enumerate(mask) if m in ((0, 0, 255), (255, 0, 0), (255, 0, 255)) and x0 < i % w < x1 and y0 < i // w < y1]
            ring, ground = pct([lum[i] for i in at], .5), pct(near, .5) if near else 255
            say(ring >= ground + RING_LIFT, f"{q} ring {g}: {ring}, ground around it {ground} (at least {RING_LIFT} brighter)")
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
