#!/usr/bin/env python3
"""Pictures of the homes (A-38, A-57), all photographs of the viewer page: the renderer the game uses.

    python3 tools/art_check/house_sheets.py --owner DIR     the ten review pictures (the ladder at town distance and as six
                                                            black shapes, today's house beside the cabin, every theme with
                                                            its shape, the neighbourhood from above and from the middle in
                                                            three lights)
    python3 tools/art_check/house_sheets.py --refs art/refs the three small pictures the direction book shows
    python3 tools/art_check/house_sheets.py --film OUT.gif  the green at dusk with the idle motions and the children, a film that loops
                                                            [--size 800x400] [--secs 6] [--fps 10] [--colours 128]

"Today's house" is a screenshot of the running game (tools/shot.py), at the camera the town uses; the new homes are
taken with the same lens from the same distance. Set CHROME to the graphics-card launcher for speed."""
import json, os, shutil, subprocess, sys, tempfile
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)
import shot, view_shot
from PIL import Image, ImageDraw, ImageFont

INK, PAPER = (52, 46, 66), (255, 250, 242)
STEPS = ["Cozy Cabin", "Porch Lights", "Big Porch and Yard", "Star Roof", "Two-Storey House", "Snow Castle Trim"]
WALK = "set=street&cam=walk&at=3.6"
FILM = "set=green&cam=middle&kx=3&kz=19&yaw=-8"            # the green from the town's camera: the far row's idle motions, children who run rings round the snowman


def font(size):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def label(img, text, xy, size=26, anchor="ma"):
    d = ImageDraw.Draw(img)
    f = font(size)
    box = d.textbbox(xy, text, font=f, anchor=anchor)
    d.rounded_rectangle((box[0] - 10, box[1] - 6, box[2] + 10, box[3] + 6), 10, fill=PAPER)
    d.text(xy, text, font=f, fill=INK, anchor=anchor)
    return img


def stack(imgs, gap=6):
    w = max(i.width for i in imgs)
    imgs = [i if i.width == w else i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) for i in imgs]
    out = Image.new("RGB", (w, sum(i.height for i in imgs) + gap * (len(imgs) - 1)), PAPER)
    y = 0
    for i in imgs:
        out.paste(i, (0, y)); y += i.height + gap
    return out


def beside(imgs, gap=6):
    h = min(i.height for i in imgs)
    imgs = [i if i.height == h else i.resize((round(i.width * h / i.height), h), Image.LANCZOS) for i in imgs]
    out = Image.new("RGB", (sum(i.width for i in imgs) + gap * (len(imgs) - 1), h), PAPER)
    x = 0
    for i in imgs:
        out.paste(i, (x, 0)); x += i.width + gap
    return out


def take(tmp, pages):
    if view_shot.run(pages, tmp, (1600, 900)):
        sys.exit("house_sheets: a viewer page failed")
    return {n: Image.open(os.path.join(tmp, n + ".png")).convert("RGB") for n, _q, _s in pages}


def today(tmp, w=1200, h=800):
    """Today's house in the running game, from the town's own camera distance (home is at 0, -45.5, front to +Z)."""
    cfg = {"w": w, "h": h, "outDir": tmp, "seed": {"players": [{"id": "p1", "name": "Test", "grade": 3, "subject": "both", "coins": 0}],
                                                    "settings": {"roamLimit": 0, "unlockAllGames": True, "timeOfDay": "midday", "v": 3, "quality": "high"}},
           "steps": [{"waitFor": "window.SD&&SD.App", "timeout": 20000}, {"wait": 1000}, {"eval": "window.SD_TOWN_TEST={noIntro:true}"},
                     {"eval": "document.querySelector('#playerGrid button').click()"}, {"waitFor": "SD.App.mode==='hub'", "timeout": 30000}, {"wait": 3000},
                     {"eval": "SD.E.reduceMotion=true;(function(){const s=document.createElement('style');s.textContent='body>*:not(#stage){visibility:hidden!important}';document.head.appendChild(s)})()"},
                     {"eval": "SD.Town.test.place(30,-20,0)"}, {"eval": "SD.Town.test.cameraLook([4,5.4,-17],[1.2,2.3,-39.5])"}, {"wait": 1500}, {"shot": "today.png"}]}
    for attempt in (1, 2):
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "shot.py"), "-"], input=json.dumps(cfg), capture_output=True, text=True, cwd=ROOT)
        if not r.returncode and os.path.exists(os.path.join(tmp, "today.png")):
            return Image.open(os.path.join(tmp, "today.png")).convert("RGB")
    sys.exit("house_sheets: no screenshot of the game\n" + r.stdout[-1200:])


def row_labels(img, names, y=None, size=24, spread=1.04):
    n = len(names)
    for i, t in enumerate(names):
        label(img, t, (img.width / 2 + (i - (n - 1) / 2) * img.width / (n * spread), y if y is not None else img.height - 52), size)
    return img


LADDER = ["cabin", "porch_lights", "big_porch", "star_roof", "two_storey", "castle_trim"]
GREEN = "set=green&hud=0"
MID = GREEN + "&cam=middle"
THEMES = [("cat", "cat house"), ("dog", "dog house"), ("snowfort", "snow fort"), ("icecastle", "ice castle"), ("workshop", "toy workshop"), ("aquarium", "aquarium house")]


def ladder_pages(size=(640, 470), extra=""):
    """Each step alone from across the road (the town's own 42 degree lens, 34 m off so that the tallest is whole), in colour and as a flat black shape."""
    out = []
    for i in range(6):
        q = "set=house&view=road&hud=0&t=1.2&steps=" + ",".join(LADDER[:i + 1]) + extra
        out += [(f"L{i}", q, size), (f"S{i}", q + "&sil=1", size)]
    return out


def ladder_sheet(S, title=True):
    top = beside([label(S[f"L{i}"], f"{i + 1}. {n}", (S[f"L{i}"].width / 2, S[f"L{i}"].height - 44), 22) for i, n in enumerate(STEPS)], 4)
    return stack([top, beside([S[f"S{i}"] for i in range(6)], 4)], 4)


def theme_pages(size=(760, 560)):
    out = []
    for t, _n in THEMES:
        out += [(f"T{t}", f"set=house&theme={t}&view=road&hud=0&t=1.2", size), (f"X{t}", f"set=house&theme={t}&view=road&hud=0&t=1.2&sil=1", size), (f"N{t}", f"set=house&theme={t}&view=road&hud=0&t=1.2&preset=aurora", size)]
    return out


def theme_sheet(S, pair):
    return stack([beside([label(S["T" + t], n + ": from across the road", (S["T" + t].width / 2, 14), 24), S["X" + t], S["N" + t]], 4) for t, n in pair], 4)


def owner(out):
    """Round two: at most ten pictures. Every one is a photograph of the viewer (or of the running game, for today's house)."""
    os.makedirs(out, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="house-sheets-", dir=os.environ.get("TMPDIR") or "/var/tmp")
    big = (1600, 900)
    try:
        S = take(tmp, ladder_pages() + theme_pages() + [("cabin", "set=house&view=street&preset=midday&hud=0", (1200, 800)), ("ladder_dusk", "set=ladder&preset=twilight&hud=0&t=1.2", (2200, 600)),
                       ("above", GREEN + "&cam=above&t=1.2", big), ("mid", MID + "&t=1.2", big), ("above_dusk", GREEN + "&cam=above&t=1.2&preset=twilight", big), ("mid_dusk", MID + "&t=2.2&preset=twilight&yaw=55&kx=3", big),
                       ("above_night", GREEN + "&cam=above&t=1.2&preset=aurora", big), ("mid_night", MID + "&t=1.2&preset=aurora&yaw=-55&kx=-3", big), ("mid_dusk2", MID + "&t=1.2&preset=twilight", big)])
        ladder_sheet(S).save(os.path.join(out, "01_ladder_at_town_distance_and_six_silhouettes.png"))
        t = today(tmp)
        beside([label(t, "today's house, in the game", (t.width / 2, 20)), label(S["cabin"], "new: step 1, Cozy Cabin (viewer, same lens and distance)", (600, 20))]).save(os.path.join(out, "02_todays_house_beside_the_starting_cabin.png"))
        for k, name in ((0, "03_themes_cat_and_dog"), (2, "04_themes_snow_fort_and_ice_castle"), (4, "05_themes_toy_workshop_and_aquarium")):
            theme_sheet(S, THEMES[k:k + 2]).save(os.path.join(out, name + ".png"))
        label(S["above"], "the neighbourhood from above the way in: ten homes, every door faces the green", (800, 16), 26).save(os.path.join(out, "06_neighbourhood_from_above_day.png"))
        label(S["mid"], "from the middle, the town's own camera", (800, 16), 26).save(os.path.join(out, "07_neighbourhood_from_the_middle_day.png"))
        stack([S["above_dusk"], S["mid_dusk"]]).save(os.path.join(out, "08_neighbourhood_evening.png"))
        stack([S["above_night"], S["mid_night"]]).save(os.path.join(out, "09_neighbourhood_northern_lights.png"))
        stack([S["ladder_dusk"], S["mid_dusk2"].resize((2200, 1238), Image.LANCZOS)]).save(os.path.join(out, "10_evening_windows_and_string_lights.png"))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print("house_sheets: 10 pictures in", out)
    return 0


def refs(out):
    tmp = tempfile.mkdtemp(prefix="house-refs-", dir=os.environ.get("TMPDIR") or "/var/tmp")
    try:
        S = take(tmp, ladder_pages((560, 410)) + [("themes", "set=themes&steps=cabin&hud=0&t=1.2", (2200, 560)), ("themes_sil", "set=themes&steps=cabin&hud=0&t=1.2&sil=1", (2200, 560)), ("roofs", "set=roofs&per=8&hud=0", (2200, 520)),
                       ("above", GREEN + "&cam=above&t=1.2", (1500, 844)), ("dusk", MID + "&t=1.2&preset=twilight", (1500, 844))])
        def save(img, name, width, q):
            img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
            img.save(os.path.join(out, name), quality=q, optimize=True, progressive=True)
        save(stack([ladder_sheet(S), row_labels(S["roofs"], ["plain", "star", "candy", "rainbow", "toadstool", "aurora", "ice crown", "wool hat"], size=22)]), "home_ladder_roofs.jpg", 1200, 52)
        save(stack([row_labels(S["themes"], ["cat", "dog", "snow fort", "ice castle", "toy workshop", "aquarium"]), S["themes_sil"]]), "home_themes.jpg", 1200, 56)
        save(beside([S["above"], S["dusk"]]), "home_street.jpg", 1300, 56)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


def film(out, size=(800, 400), secs=6.0, fps=10.0, colours=128):
    tmp = tempfile.mkdtemp(prefix="house-film-", dir=os.environ.get("TMPDIR") or "/var/tmp")
    frames = []
    try:
        with shot.Browser({"w": size[0], "h": size[1], "outDir": tmp, "path": f"art/viewer/index.html?{FILM}&preset=twilight&hud=0&t=0&loop={secs:g}"}) as b:
            b.call("POST", "/timeouts", {"script": 120000})
            b.wait_for("window.SDV && (SDV.ok || SDV.error) ? 1 : 0", 120)
            err = b.ev("SDV.error || ''")
            if err:
                print("FAIL:", err[:300]); return 1
            n = int(round(secs * fps))
            for i in range(n):
                b.ev("SDV.step(%g); 0" % (1.0 / fps))
                b.shot("f%03d.png" % i)
                frames.append(Image.open(os.path.join(tmp, "f%03d.png" % i)).convert("RGB"))
        pal = frames[0].quantize(colours, method=Image.MEDIANCUT, dither=Image.NONE)
        q = [f.quantize(palette=pal, dither=Image.NONE) for f in frames]
        q[0].save(out, save_all=True, append_images=q[1:], duration=int(round(1000 / fps)), loop=0, optimize=False, disposal=1)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"house_sheets: {out}: {len(frames)} pictures, {os.path.getsize(out)} bytes")
    return 0


def main():
    a = sys.argv[1:]
    opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    if "--owner" in a:
        return owner(opt("--owner", None))
    if "--refs" in a:
        return refs(opt("--refs", None))
    if "--film" in a:
        return film(opt("--film", None), tuple(int(x) for x in opt("--size", "800x400").split("x")), float(opt("--secs", 6)), float(opt("--fps", 10)), int(opt("--colours", 128)))
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
