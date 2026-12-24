#!/usr/bin/env python3
"""kid_sheets.py: the review pictures of the new kid, photographed in the art viewer (the game's own three.js) and
laid out with Pillow. Nothing is drawn by hand and nothing is retouched: every cell is a browser picture.

    python3 tools/art_check/kid_sheets.py --out DIR            the seven owner sheets (large)
    python3 tools/art_check/kid_sheets.py --refs art/refs      the small reference pictures the direction book shows
    add --only 3,4 to make some sheets only; --keep to keep the single shots in DIR/shots

Set CHROME to the graphics-card launcher for speed; unset it for software drawing (same pictures, slower)."""
import json, os, shutil, sys, tempfile
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "art"))
import view_shot
import kitspec as K
from PIL import Image, ImageDraw, ImageFont

INK, PAPER = "#2B2440", "#FFF8EE"
F = lambda s: ImageFont.load_default(size=s)
BANDS = [("k1", "K-1"), ("g23", "grades 2-3"), ("g45", "grades 4-5")]
STYLES = ["crop", "sweep", "waves", "curls", "puffs", "braids"]
FACES = ["neutral", "smile", "big smile", "laugh", "surprised", "thinking", "sad", "determined", "worried", "blink", "look left", "look right", "look up", "look down"]
POSES = ["stand", "walk_a", "walk_b", "run", "throw", "sit_sled", "skate", "rod", "wave", "cheer", "think", "sad"]
BENDS = ["arms_up", "crouch", "chair", "sit_sled", "throw", "run"]


def tag(img, text, xy, size=20, anchor="ma", fill=INK, back="#FFFFFFD8"):
    d = ImageDraw.Draw(img, "RGBA")
    w = F(size).getlength(text)
    x0 = xy[0] - (w / 2 if anchor[0] == "m" else 0 if anchor[0] == "l" else w)
    d.rounded_rectangle([x0 - 7, xy[1] - 3, x0 + w + 7, xy[1] + size + 5], 8, fill=back)
    d.text((x0, xy[1]), text, font=F(size), fill=fill)


def stack(rows, gap=6, title=None, note=None, width=None):
    """Pictures under each other (each scaled to one width), with a heading."""
    width = width or max(r.size[0] for r in rows)
    rows = [r if r.size[0] == width else r.resize((width, round(r.size[1] * width / r.size[0])), Image.LANCZOS) for r in rows]
    head = (58 if title else 0) + (30 if note else 0)
    out = Image.new("RGB", (width, head + sum(r.size[1] for r in rows) + gap * (len(rows) - 1)), PAPER)
    d = ImageDraw.Draw(out)
    if title:
        d.text((18, 12), title, font=F(32), fill=INK)
    if note:
        d.text((18, head - 28), note, font=F(19), fill="#6B6480")
    y = head
    for r in rows:
        out.paste(r, (0, y))
        y += r.size[1] + gap
    return out


def beside(cols, gap=6):
    h = max(c.size[1] for c in cols)
    out = Image.new("RGB", (sum(c.size[0] for c in cols) + gap * (len(cols) - 1), h), PAPER)
    x = 0
    for c in cols:
        out.paste(c, (x, 0))
        x += c.size[0] + gap
    return out


def cells(img, names, y, step, size=18):
    """Name the columns of a sheet row: cell i is centred at width/2 + (i - (n-1)/2) * step."""
    for i, nm in enumerate(names):
        tag(img, nm, (img.size[0] / 2 + (i - (len(names) - 1) / 2) * step, y), size)
    return img


def save(img, path, width=None, quality=88):
    if width and img.size[0] > width:
        img = img.resize((width, round(img.size[1] * width / img.size[0])), Image.LANCZOS)
    img.convert("RGB").save(path, quality=quality, optimize=True, progressive=True)
    print(f"SHEET {os.path.basename(path):52s} {img.size[0]}x{img.size[1]}  {os.path.getsize(path):8d} bytes")


def pages():
    P = []
    add = lambda name, q, w, h: P.append((name, q, (w, h)))
    # 1 and 2: beside today's kid
    for b, _ in BANDS:
        add(f"large_{b}", f"set=compare&px=150&band={b}", 840, 700)
        add(f"closet_{b}", f"set=compare&px=170&band={b}", 900, 800)
        add(f"town_{b}", f"set=compare&px=36&band={b}&lod=2", 330, 190)
        add(f"town1_{b}", f"set=compare&px=36&band={b}&lod=1", 330, 190)
    add("bands_front", "set=bands&today=0", 1500, 560)
    add("bands_34", "set=bands&today=0&view=34", 1500, 560)
    add("bands_side", "set=bands&today=0&view=side", 1500, 560)
    add("bands_sil", "set=bands&sil=1", 1500, 520)
    add("bands_bare", "set=bands&today=0&bare=1", 1500, 560)
    add("bands_heads", "set=bands&today=0&heads=0.88,1,1.10", 1500, 560)
    # 3: faces
    for i, tone in ((0, 3), (1, 6)):
        add(f"faces{i}", f"set=faces&px=215&row={i}&tone={tone}", 1500, 330)
    add("faces_far", "set=faces&px=36&lod=2&cols=14&tone=3", 1500, 90)
    add("faces_mid", "set=faces&px=36&lod=1&cols=14&tone=3", 1500, 90)
    # 4: poses
    add("poses0", "set=poses&band=g23&poses=" + ",".join(POSES[:6]) + "&cols=6", 1500, 540)
    add("poses1", "set=poses&band=g23&poses=" + ",".join(POSES[6:]) + "&cols=6", 1500, 540)
    for b, h in (("k1", 470), ("g45", 560)):
        add(f"poses0_{b}", f"set=poses&band={b}&poses=" + ",".join(POSES[:6]) + "&cols=6", 1500, h)
        add(f"poses1_{b}", f"set=poses&band={b}&poses=" + ",".join(POSES[6:]) + "&cols=6", 1500, h)
    add("bend_k1", "set=poses&band=k1&poses=" + ",".join(BENDS) + "&cols=6&turn=1.2", 1500, 480)
    add("bend_g45", "set=poses&band=g45&poses=" + ",".join(BENDS) + "&cols=6&turn=-2.4", 1500, 560)
    # 5: hair
    for i, (tone, view) in enumerate(((1, "front"), (4, "front"), (7, "front"), (2, "34"), (5, "34b"), (0, "side"))):
        add(f"hair{i}", f"set=hairs&px=215&tones={tone}&view={view}", 1366, 330)
    # 6: the fit proof
    for i, (b, tone, view) in enumerate((("k1", 1, "front"), ("g23", 5, "34"), ("g45", 3, "34b"))):
        add(f"phones{i}", f"set=hairs&px=215&ears=ear_phones&tones={tone}&band={b}&view={view}", 1366, 330)
    for i, (b, tone, view) in enumerate((("k1", 6, "front"), ("g23", 2, "34"), ("g45", 7, "side"))):
        add(f"beanie{i}", f"set=hairs&px=215&hat=hat_wool&tones={tone}&band={b}&view={view}", 1366, 330)
    add("both", "set=hairs&px=215&hat=hat_wool&ears=ear_phones&tones=4&band=g23&view=34", 1366, 330)
    # 7: ten in a row
    for nm, pr in (("day", "golden"), ("aurora", "aurora"), ("twilight", "twilight"), ("indoors", "indoors")):
        add(f"row_{nm}", f"set=row&px=36&lod=2&preset={pr}", 1200, 230)
    add("row_day_mid", "set=row&px=36&lod=1&preset=golden", 1200, 230)
    # 8: clips, as moments side by side
    for b, _ in BANDS:
        add(f"clip_walk_{b}", f"set=strip&clip=walk&n=8&view=side&band={b}", 1500, 360)
    for c, view in (("run", "side"), ("throw", "side"), ("jump", "34"), ("skate_push", "34"), ("skate_fall", "side"), ("skate_getup", "34"), ("cheer", "34"), ("pack_snow", "34")):
        add(f"clip_{c}", f"set=strip&clip={c}&n=8&view={view}", 1500, 360)
    for c in ("sled_sit", "sled_lean_l", "sled_brace"):
        add(f"clip_{c}", f"set=clips&clip={c}&t=0.1&turn={0.9 if c != 'sled_lean_l' else 0}", 750, 300)
    for c in ("face_right", "face_wrong", "face_surprised"):
        add(f"clip_{c}", f"set=strip&clip={c}&n=7&view=front&zoom=head&dx=0.62", 1500, 250)
    return P


def compose(S, out, refs, only):
    I = lambda n: Image.open(os.path.join(S, n + ".png")).convert("RGB")
    want = lambda k: not only or k in only
    big = lambda im, k: im.resize((im.size[0] * k, im.size[1] * k), Image.NEAREST)
    if want(1):
        tiles = []
        for b, nm in BANDS:
            im = I(f"large_{b}")
            tag(im, f"{nm}: today's kid (left), the new kid (right)", (420, 12), 22)
            tiles.append(im)
        row = beside(tiles)
        fr, tq, sd, sil, bare = I("bands_front"), I("bands_34"), I("bands_side"), I("bands_sil"), I("bands_bare")
        trial = I("bands_heads")
        tag(trial, "the trial that was turned down: head size scaled with the body (0.88, 1, 1.10). The ages flatten.", (18, 12), 20, "la")
        for im, t in ((fr, "the three bands to one scale: K-1, grades 2-3, grades 4-5 (one head size, three bodies)"), (tq, "three-quarter"), (sd, "side"),
                      (sil, "silhouettes: today's kid and the new kid, per band"), (bare, "under the clothes: the base body with hands")):
            tag(im, t, (18, 12), 20, "la")
        sheet = stack([row, fr, beside([tq.resize((1260, 470), Image.LANCZOS), sd.resize((1260, 470), Image.LANCZOS)]), beside([sil.resize((1260, 437), Image.LANCZOS), bare.resize((1260, 470), Image.LANCZOS)]),
                       beside([fr.resize((1260, 470), Image.LANCZOS), trial.resize((1260, 470), Image.LANCZOS)])],
                      title="1. Today's kid beside the new kid: whole body, three grade bands", note="Browser pictures from art/viewer, golden-hour light. Both drawn to the same height per band.")
        if out:
            save(sheet, os.path.join(out, "01_today_and_new_kid_three_bands_large.jpg"))
        if refs:
            save(stack([row, fr, sil]), os.path.join(refs, "kid_bands.jpg"), 1000, 58)
    if want(2):
        tiles = []
        for b, nm in BANDS:
            im = I(f"closet_{b}")
            tag(im, f"{nm}: closet size (head 170 px), true pixels", (450, 10), 20)
            tiles.append(im)
        closet = beside(tiles)
        town = []
        for b, nm in BANDS:
            far, mid = I(f"town_{b}"), I(f"town1_{b}")
            col = Image.new("RGB", (904, 190 + 6 + 380 + 6 + 380), PAPER)
            col.paste(far, (100, 0)); col.paste(mid, (474, 0))
            col.paste(big(far, 2), (122, 196)); col.paste(big(mid, 2), (122, 196 + 386))
            tag(col, f"{nm}: town size (head 36 px), true pixels: far level (left pair), mid level (right pair)", (452, 2), 15)
            tag(col, "far level, twice as large", (452, 200), 16)
            tag(col, "mid level, twice as large", (452, 586), 16)
            town.append(col)
        sheet = stack([closet, beside(town)], title="2. The same at closet size and at town size", note="Left of each pair: today's kid. Right: the new kid. True pixels first, then enlarged without smoothing.")
        if out:
            save(sheet, os.path.join(out, "02_closet_and_town_size.jpg"), quality=92)
        if refs:
            save(stack([closet.resize((1200, 355), Image.LANCZOS), beside([t.crop((0, 0, 904, 580)) for t in town]).resize((1200, 256), Image.LANCZOS)]), os.path.join(refs, "kid_sizes.jpg"), 1000, 60)
    if want(3):
        r0, r1 = cells(I("faces0"), FACES[:7], 298, 214.3), cells(I("faces1"), FACES[7:], 298, 214.3)
        far, mid = I("faces_far"), I("faces_mid")
        small = stack([far, mid, big(far, 2).crop((750, 0, 2250, 180)), big(mid, 2).crop((750, 0, 2250, 180))])
        tag(small, "town size (head 36 px), true pixels: far level, then mid level; below: twice as large", (18, 2), 16, "la")
        sheet = stack([r0, r1, small], title="3. Expressions, blink and gaze", note="Nine expressions as weights over twelve face shapes; the eyes turn on two bones. Same order in the small rows.")
        if out:
            save(sheet, os.path.join(out, "03_expressions.jpg"))
        if refs:
            save(stack([r0, r1]), os.path.join(refs, "kid_faces.jpg"), 1000, 60)
    if want(4):
        T = json.load(open(os.path.join(ROOT, "art", "viewer", "poses.json")))["poses"]
        names = {n: T[n]["title"].split(" (")[0].replace("Bend test: ", "") for n in POSES + BENDS}
        names.update(think="Thinking", sad="Sad (soft, brief)")
        p0, p1 = cells(I("poses0"), [names[n] for n in POSES[:6]], 504, 234.4, 17), cells(I("poses1"), [names[n] for n in POSES[6:]], 504, 234.4, 17)
        bk, bg = cells(I("bend_k1"), [names[n] for n in BENDS], 444, 234.4, 17), cells(I("bend_g45"), [names[n] for n in BENDS], 524, 234.4, 17)
        tag(bk, "K-1, seen from the side: bending tests", (18, 10), 19, "la")
        tag(bg, "grades 4-5, seen from behind: bending tests", (18, 10), 19, "la")
        tag(p0, "grades 2-3", (18, 10), 19, "la")
        more = []
        for b, nm, h in (("k1", "K-1", 470), ("g45", "grades 4-5", 560)):
            q0, q1 = cells(I(f"poses0_{b}"), [names[n] for n in POSES[:6]], h - 36, 234.4, 17), cells(I(f"poses1_{b}"), [names[n] for n in POSES[6:]], h - 36, 234.4, 17)
            tag(q0, nm + ": the same poses", (18, 10), 19, "la")
            more += [q0, q1]
        sheet = stack([p0, p1, bk, bg] + more, title="4. Poses: shoulders, elbows, hips and knees bend cleanly", note="Review poses on the kid's skeleton (not game animation). The hand closes round a snowball, a rod and a sled rope.")
        if out:
            save(sheet, os.path.join(out, "04_poses.jpg"))
        if refs:
            save(stack([p0, p1, bk]), os.path.join(refs, "kid_poses.jpg"), 1000, 56)
    if want(5):
        rows = [I(f"hair{i}") for i in range(6)]
        cells(rows[0], STYLES, 8, 227.7)
        for r, t in zip(rows[3:], ("three-quarter", "from behind", "side")):
            tag(r, t, (18, 292), 17, "la")
        sheet = stack(rows, title="5. Six hair styles on six of the eight skin tones", note="Short crop, straight sweep, wavy bob, curls, two puffs, braids. Any hair colour on any child.")
        if out:
            save(sheet, os.path.join(out, "05_hair_styles_and_skin_tones.jpg"))
        if refs:
            save(stack(rows[:4]), os.path.join(refs, "kid_hair.jpg"), 900, 56)
    if want(6):
        ph, bn = [I(f"phones{i}") for i in range(3)], [I(f"beanie{i}") for i in range(3)]
        for r, (b, nm) in zip(ph, BANDS):
            tag(r, f"headphones, {nm}", (18, 292), 17, "la")
        for r, (b, nm) in zip(bn, BANDS):
            tag(r, f"beanie, {nm}", (18, 292), 17, "la")
        cells(ph[0], STYLES, 8, 227.7)
        both = I("both")
        tag(both, "beanie and headphones together", (18, 292), 17, "la")
        sheet = stack(ph + bn + [both], title="6. Headphones and a beanie on every hair style and every band",
                      note="Each style has four shapes (open, band, cap, perch). Two puffs: the band goes over the top, the puffs sit behind it; under a hat they move low.")
        if out:
            save(sheet, os.path.join(out, "06_headphones_and_beanie_on_every_hair.jpg"))
        if refs:
            save(stack([ph[0], ph[2], bn[1]]), os.path.join(refs, "kid_hair_fit.jpg"), 900, 56)
    if want(7):
        rows = []
        for nm, t in (("day", "day, far level"), ("aurora", "northern lights, far level"), ("twilight", "evening"), ("indoors", "indoor"), ("day_mid", "day, mid level")):
            r = I("row_" + nm)
            tag(r, t + ": true pixels (head 36 px)", (18, 6), 16, "la")
            rows.append(r)
        z = [big(I("row_day"), 2).crop((300, 0, 2100, 460)), big(I("row_aurora"), 2).crop((300, 0, 2100, 460))]
        sheet = stack(rows[:2] + [x.resize((1200, 307), Image.NEAREST) for x in z] + rows[2:], title="7. Ten classmates at town size", note="Skin stays skin-coloured in every light. Rows 3 and 4: the middle of rows 1 and 2, enlarged.")
        if out:
            save(sheet, os.path.join(out, "07_ten_kids_town_size_day_and_northern_lights.jpg"), quality=92)
        if refs:
            save(stack(rows[:2]), os.path.join(refs, "kid_row_town.jpg"), 1200, 62)
    if want(8):
        clip_sheets(I, out, refs)


def clip_sheets(I, out, refs):
    """8: the clips, as pose strips."""
    def row(name, text):
        r = I("clip_" + name)
        tag(r, text, (18, 6), 16, "la")
        return r
    walk = [row(f"walk_{b}", f"walk, {t}: one cycle") for b, t in BANDS]
    gait = [row("run", "run: both feet off the ground twice a cycle"), row("throw", "throw: wind-up, release, follow-through"), row("jump", "jump")]
    ice = [row("skate_push", "skate: push and glide"), row("skate_fall", "skate: a soft fall"), row("skate_getup", "and up again")]
    sled = beside([row("sled_sit", "sled: sit"), row("sled_lean_l", "lean"), row("sled_brace", "brace")][:2])
    face = [row("face_right", "right answer"), row("face_wrong", "wrong answer, shown kindly"), row("face_surprised", "surprised")]
    if out:
        save(stack(walk + gait, title="8a. Clips: walk on each band, run, throw, jump", note="Moments of each clip, first to last. The kid stays on the spot; the game moves it."), os.path.join(out, "08a_clips_walk_run_throw.jpg"), quality=90)
        save(stack(ice + [sled, row("sled_brace", "sled: brace")], title="8b. Clips: skating and the sled"), os.path.join(out, "08b_clips_skate_sled.jpg"), quality=90)
        save(stack(face + [row("cheer", "cheer"), row("pack_snow", "pack a snowball")], title="8c. Clips: reactions without words"), os.path.join(out, "08c_clips_reactions.jpg"), quality=90)
    if refs:
        save(stack([walk[1], gait[1], ice[0], face[1]]), os.path.join(refs, "kid_clips.jpg"), 1000, 56)


def main():
    a = sys.argv[1:]
    out = a[a.index("--out") + 1] if "--out" in a else None
    refs = a[a.index("--refs") + 1] if "--refs" in a else None
    only = [int(x) for x in a[a.index("--only") + 1].split(",")] if "--only" in a else None
    if not out and not refs:
        print(__doc__)
        return 2
    for d in (out, refs):
        if d:
            os.makedirs(d, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="kid-sheets-", dir=os.environ.get("TMPDIR") or "/var/tmp")
    try:
        need = {1: ("large_", "bands_"), 2: ("closet_", "town"), 3: ("faces",), 4: ("poses", "bend_"), 5: ("hair",), 6: ("phones", "beanie", "both"), 7: ("row_",), 8: ("clip_",)}
        P = [p for p in pages() if not only or any(p[0].startswith(x) for k in only for x in need[k])]
        bad = view_shot.run(P, tmp, (1366, 600), wait=90)
        if bad:
            print(f"kid sheets: {bad} pages failed")
            return 1
        compose(tmp, out, refs, only)
        if "--keep" in a and out:
            shutil.copytree(tmp, os.path.join(out, "shots"), dirs_exist_ok=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
