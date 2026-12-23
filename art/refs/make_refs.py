#!/usr/bin/env python3
"""Re-render the direction book's reference pictures (tools/art.sh refs).

  make_refs.py KIT BLENDER OUT        KIT = folder of built .glb files (assets/kit), OUT = art/refs

Writes: palette_material_board.jpg, proportion_sheet.png, props_day_night.jpg, head_study.jpg (renders as JPEG: a third of the bytes)
Pictures are review material, not build products: the renders are not promised to be byte-identical.
Drawn with Pillow's built-in font; nothing is downloaded. Temp files go under $TMPDIR (never /tmp by default)."""
import json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
sys.path.insert(0, ART)
import palette as P
import kitspec as K
from PIL import Image, ImageDraw, ImageFont

INK, PAPER = "#2B2440", "#FFF8EE"
F = lambda s: ImageFont.load_default(size=s)


def blender(bl, script, *args, expr=None):
    cmd = [bl, "-b", "--factory-startup", "--python-exit-code", "3"] + (["--python-expr", expr] if expr else ["--python", script]) + ["--"] + list(args)
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if r.returncode:
        sys.exit("make_refs: Blender failed\n" + r.stdout[-3000:])


def bust(x, y, band, tone, shapes, lod=0, hat=False, ry=0.0):
    b = K.BANDS[band]
    s = dict(shapes)
    if b["head_shape"]:
        s[b["head_shape"]] = 1
    hy = y + 0.36 + b["neck"]
    it = [{"id": "kid_head_study", "lod": lod, "at": [x, hy, 0], "ry": ry, "shapes": s, "palette": tone},
          {"id": "hair_study_sweep." + ("cap" if hat else "open"), "lod": lod, "at": [x, hy, 0], "ry": ry, "palette": tone},
          {"id": "coat_bust_study", "lod": lod, "at": [x, y, 0], "ry": ry, "palette": tone}]
    if hat:
        it.append({"id": "hat_wool", "lod": lod, "at": [x, hy, 0], "ry": ry, "palette": tone})
    return it


TONE_A = {"skin": P.SKIN_TONES[2], "hair": "#6E4123", "eye": "#3F7FD0", "main": "#3FA7A0", "trim": "#FFF0D8"}
TONE_B = {"skin": P.SKIN_TONES[6], "hair": "#2A1E17", "eye": "#5A3620", "main": "#E4574F", "trim": "#FFC54D", "hat": "#8E5BD0", "hat2": "#FFF0D8"}
LAUGH = dict(K.EXPRESSIONS["happy"])


def jobs():
    props = [{"id": "prop_lantern", "lod": 0, "at": [-1.15, 0, 0.25], "ry": 0.5}, {"id": "prop_snowman", "lod": 0, "at": [0.0, 0, -0.2], "ry": 0.25}] + \
        bust(1.2, 0.0, "g23", TONE_B, {"x_smile": 0.8}, hat=True, ry=-0.35)
    lods = [{"id": i, "lod": l, "at": [x0 + l * dx, 0, 0], "ry": 0.4} for i, x0, dx in (("prop_lantern", -2.3, 0.5), ("prop_snowman", -0.4, 1.15)) for l in range(3)] + \
        [{"id": "hat_wool", "lod": l, "at": [2.75 + l * 0.6, 0.12, 0], "ry": 0.4} for l in range(3)]
    heads = []
    for bi, band in enumerate(("k1", "g23", "g45")):
        for ti, tone in enumerate((TONE_A, TONE_B)):
            for ei, sh in enumerate((dict(K.EXPRESSIONS["neutral"]), LAUGH)):
                heads += bust(((bi * 2 + ei) - 2.5) * 0.74 + (bi - 1) * 0.10, (1 - ti) * 1.0, band, tone, sh, ry=-0.3 if ei else 0.3)
    turn = sum((bust((i - 2) * 0.74, 0, "g23", TONE_A, sh, lod=l, ry=ry) for i, (ry, sh, l) in enumerate(
        ((0.0, {}, 0), (0.75, {}, 0), (1.5708, {}, 0), (0.3, {"x_blinkL": 1, "x_blinkR": 1, "x_smile": 0.5}, 0), (-0.3, dict(K.EXPRESSIONS["laugh"]), 0)))), [])
    cam = lambda y, d, fov, x=0.25: {"cam": [x, y + 0.25, d], "look": [0, y, 0], "fov": fov}
    return {"tiles": [
        dict(name="mat_day", preset="golden", w=1800, h=360, ground=True, items=[{"id": "ref_materials", "lod": 0, "at": [0, 0, 0]}], **cam(0.22, 7.5, 8.0, 0.0)),
        dict(name="mat_night", preset="aurora", w=1800, h=360, ground=True, items=[{"id": "ref_materials", "lod": 0, "at": [0, 0, 0]}], **cam(0.22, 7.5, 8.0, 0.0)),
        dict(name="props_day", preset="golden", w=1200, h=640, ground=True, items=props, **cam(0.88, 7.0, 19.0)),
        dict(name="props_night", preset="aurora", w=1200, h=640, ground=True, items=props, **cam(0.88, 7.0, 19.0)),
        dict(name="props_lods", preset="golden", w=2400, h=560, ground=True, items=lods, **{"cam": [0.9, 1.2, 11.0], "look": [0.9, 0.86, 0], "fov": 12.2}),
        dict(name="heads", preset="golden", w=1800, h=900, ground=False, items=heads, cam=[0, 0.95, 9.0], look=[0, 0.93, 0], fov=16.4),
        dict(name="turn", preset="golden", w=1800, h=470, ground=False, items=turn, cam=[0, 0.52, 9.0], look=[0, 0.47, 0], fov=6.3),
    ]}


def label(img, text, xy, size=22, fill=INK, anchor="la"):
    ImageDraw.Draw(img).text(xy, text, font=F(size), fill=fill, anchor=anchor)


def small(img, colours=160):
    """Fewer colours: the committed drawings stay small."""
    return img.convert("RGB").quantize(colours, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def save_photo(img, path, width=1120):
    """Rendered sheets: scaled to a reading size and saved as JPEG."""
    if img.size[0] > width:
        img = img.resize((width, round(img.size[1] * width / img.size[0])), Image.LANCZOS)
    img.convert("RGB").save(path, quality=70, optimize=True, progressive=True)


def palette_board(tiles, out):
    W = 1800
    img = Image.new("RGB", (W, 2200), PAPER)
    d = ImageDraw.Draw(img)
    label(img, "Snow Day art direction: palette and materials", (40, 28), 38)
    label(img, "Storybook Clay Winter by day, Northern Lights Glow at night (D23). Values are exact: art/palette.py", (40, 78), 22)
    y = 130
    label(img, "World colours (named roles)", (40, y), 26)
    roles = list(P.ROLE.items())
    cw, ch, per = 150, 74, 11
    for i, (name, hx) in enumerate(roles):
        x, yy = 40 + (i % per) * (cw + 8), y + 44 + (i // per) * (ch + 34)
        d.rounded_rectangle([x, yy, x + cw, yy + ch], 14, fill=hx, outline="#00000022")
        label(img, name, (x + 2, yy + ch + 2), 15)
        label(img, hx, (x + cw - 2, yy + ch + 2), 13, "#6B6480", "ra")
    y = y + 44 + ((len(roles) - 1) // per + 1) * (ch + 34) + 6
    label(img, "Colours a player can change (palette slots) and the choices offered", (40, y), 26)
    y += 44
    for i, (sid, name, default, note) in enumerate(P.SLOTS[1:]):
        x = 40 + i * 116
        d.rounded_rectangle([x, y, x + 106, y + 60], 12, fill=default, outline="#00000022")
        label(img, f"{sid} {name}", (x + 2, y + 62), 15)
    y += 96
    for title, cols in (("skin: 8 tones", P.SKIN_TONES), ("hair: 10", P.HAIR_COLOURS), ("eyes: 6", P.EYE_COLOURS)):
        label(img, title, (40, y + 12), 18)
        for i, hx in enumerate(cols):
            d.rounded_rectangle([200 + i * 66, y, 200 + i * 66 + 58, y + 46], 10, fill=hx, outline="#00000022")
        y += 56
    y += 8
    label(img, "Light presets: sun colour, lit side, shade side (never grey), rim, sky top / middle / horizon, ground", (40, y), 26)
    y += 44
    for i, (name, pr) in enumerate(P.PRESETS.items()):
        x = 40 + i * 290
        night = name in ("twilight", "aurora")
        d.rounded_rectangle([x, y, x + 276, y + 150], 16, fill="#1B2A5C" if night else "#FFFFFF", outline="#00000022")
        label(img, name + ("  (night)" if night else ""), (x + 12, y + 8), 20, "#FFFFFF" if night else INK)
        cols = [pr["lit"], pr["shade"], pr["rim"]] + list(pr["sky"]) + [pr["ground"], pr["lamp"]]
        for j, hx in enumerate(cols):
            d.rounded_rectangle([x + 12 + j * 32, y + 44, x + 12 + j * 32 + 28, y + 96], 8, fill=hx)
        label(img, f"lamps x{pr['lamp_power']:.1f}  glow x{pr['glow']:.1f}", (x + 12, y + 108), 16, "#FFFFFF" if night else INK)
    y += 172
    label(img, "Surface families: one shader, ten recipes. Left to right: clay, snow, wool, wood, iron, brass, ice, glow, skin, hair, gloss", (40, y), 22)
    y += 36
    for nm, cap_ in (("mat_day", "golden-hour day"), ("mat_night", "northern-lights night (the glow ball lights its neighbours)")):
        t = Image.open(os.path.join(tiles, nm + ".png")).convert("RGB")
        img.paste(t, (0, y))
        label(img, cap_, (40, y + 8), 20, "#FFFFFF" if "night" in nm else INK)
        y += t.size[1] + 6
    save_photo(img.crop((0, 0, W, y)), os.path.join(out, "palette_material_board.jpg"))


def proportion_sheet(out):
    """Drawn from the numbers in kitspec.BANDS: the same head on three bodies. One unit = one head height."""
    W, H = 1800, 1000
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    label(img, "Grade bands: one head, three bodies (never a scaled copy)", (40, 26), 36)
    label(img, "Students never see grade numbers. Bands differ in body height, leg share, shoulder width, neck, hands, feet and the lower face.", (40, 78), 19)
    label(img, "The skull, eyes, ears and hat line do not change, so every hat, pair of glasses and headset fits all three. Starting values: package A-14 tunes them.", (40, 104), 19)
    ground, scale = 900, 345                      # pixels per game unit
    hh = K.HEAD_HEIGHT
    names = {"k1": "K-1", "g23": "grades 2-3", "g45": "grades 4-5"}
    for i, (key, b) in enumerate(K.BANDS.items()):
        cx = 330 + i * 560
        top = ground - b["height"] * scale
        for k in range(0, 6):                     # head-unit ruler
            yy = top + k * hh * scale
            if yy < ground:
                d.line([cx - 215, yy, cx - 190, yy], fill="#B9A8C8", width=2)
                label(img, str(k), (cx - 222, yy), 15, "#8E84A6", "rm")
        leg = b["legs"] * b["height"] * scale
        hip_y = ground - leg
        chin_y = top + hh * scale
        sh_y = chin_y + b["neck"] * scale
        sw, tw = b["shoulder"] * scale / 2, b["shoulder"] * scale / 2 * 0.86 * b["torso_w"]
        skin, coat, legs_c, boot = P.SKIN_TONES[3], "#3FA7A0", "#3A4A7A", "#5A3D2E"
        foot_w, foot_h = 0.105 * b["foot"] * scale, 0.085 * scale
        lw = 0.082 * scale * b["torso_w"]
        for sx in (-1, 1):                        # legs and boots
            d.rounded_rectangle([cx + sx * tw * 0.52 - lw, hip_y - 12, cx + sx * tw * 0.52 + lw, ground - foot_h + 6], 26, fill=legs_c)
            d.rounded_rectangle([cx + sx * tw * 0.52 - foot_w, ground - foot_h, cx + sx * tw * 0.52 + foot_w, ground], 20, fill=boot)
        arm = (hip_y - sh_y) * 0.98
        hand = 0.062 * b["hand"] * scale
        for sx in (-1, 1):                        # arms, mittens
            ax = cx + sx * (sw + 0.035 * scale)
            d.rounded_rectangle([ax - 0.058 * scale, sh_y + 6, ax + 0.058 * scale, sh_y + arm], 24, fill=coat)
            d.ellipse([ax - hand, sh_y + arm - hand * 0.6, ax + hand, sh_y + arm + hand * 1.4], fill="#E4574F")
        d.rounded_rectangle([cx - sw, sh_y, cx + sw, hip_y + 0.10 * scale], 60, fill=coat)       # coat
        d.rounded_rectangle([cx - 0.075 * scale, chin_y - 20, cx + 0.075 * scale, sh_y + 16], 16, fill=skin)   # neck
        d.rounded_rectangle([cx - sw * 0.62, sh_y - 12, cx + sw * 0.62, sh_y + 22], 16, fill="#FFF0D8")         # collar
        # the head: skull (same for all), lower face from the band's chin
        chin = K.HEAD_BAND_ANCHORS["chin"][key][1]
        pivot = top + (0.395) * scale                                 # head-space y = 0 line
        r = K.FIT_SKULL["radii"]; c = K.FIT_SKULL["centre"]
        d.ellipse([cx - 0.178 * scale, pivot - 0.11 * scale, cx + 0.178 * scale, pivot - chin * scale + 3], fill=skin)   # lower face
        d.ellipse([cx - r[0] * scale, pivot - (c[1] + r[1]) * scale, cx + r[0] * scale, pivot - (c[1] - r[1]) * scale], fill=skin)
        for sx in (-1, 1):
            ex, ey = cx + sx * 0.088 * scale, pivot - 0.105 * scale
            d.ellipse([ex - 0.047 * scale, ey - 0.039 * scale, ex + 0.047 * scale, ey + 0.039 * scale], fill="#FFFFFF")
            d.ellipse([ex - 0.031 * scale, ey - 0.031 * scale, ex + 0.031 * scale, ey + 0.031 * scale], fill="#5A3620")
            d.ellipse([ex - 0.014 * scale, ey - 0.014 * scale, ex + 0.014 * scale, ey + 0.014 * scale], fill="#1B1626")
            d.ellipse([ex - 0.018 * scale, ey - 0.022 * scale, ex - 0.004 * scale, ey - 0.008 * scale], fill="#FFFFFF")
            d.ellipse([cx + sx * 0.205 * scale - 14, ey - 4, cx + sx * 0.205 * scale + 14, ey + 34], fill=skin)   # ears
        d.arc([cx - 0.05 * scale, pivot + 0.004 * scale, cx + 0.05 * scale, pivot + 0.040 * scale], 20, 160, fill="#7A2E3A", width=4)
        d.ellipse([cx - 9, pivot - 0.052 * scale, cx + 9, pivot - 0.034 * scale], fill="#C97862")
        d.pieslice([cx - (r[0] + 0.03) * scale, pivot - (c[1] + r[1] + 0.035) * scale, cx + (r[0] + 0.03) * scale, pivot - (c[1] - r[1]) * scale + 20], 180, 360, fill="#6E4123")
        d.line([cx - 240, ground, cx + 240, ground], fill="#B9A8C8", width=3)
        d.line([cx + 232, top, cx + 232, ground], fill="#8E84A6", width=2)
        label(img, f"{b['height']:.2f} units", (cx + 240, (top + ground) / 2), 18, "#6B6480", "lm")
        label(img, names[key], (cx, ground + 14), 30, anchor="ma")
        label(img, f"{b['heads']:.2f} heads tall · legs {int(b['legs'] * 100)} % · shoulders {b['shoulder']:.2f} · neck {b['neck']:.3f}", (cx, ground + 52), 17, "#6B6480", "ma")
    small(img, 64).save(os.path.join(out, "proportion_sheet.png"), optimize=True)


def strip(tiles, names, out_name, out, captions, width=1800, colours=220):
    ims = [Image.open(os.path.join(tiles, n + ".png")).convert("RGB") for n in names]
    ims = [im.resize((width, round(im.size[1] * width / im.size[0])), Image.LANCZOS) for im in ims]
    sheet = Image.new("RGB", (width, sum(i.size[1] for i in ims) + 6 * (len(ims) - 1)), PAPER)
    y = 0
    for im, cap_ in zip(ims, captions):
        sheet.paste(im, (0, y))
        if cap_:
            ImageDraw.Draw(sheet).rounded_rectangle([14, y + 12, 34 + F(22).getlength(cap_), y + 46], 10, fill="#FFFFFFD0")
            label(sheet, cap_, (24, y + 15), 22)
        y += im.size[1] + 6
    save_photo(sheet, os.path.join(out, out_name))


def main():
    kit, bl, out = sys.argv[1], sys.argv[2], sys.argv[3]
    os.makedirs(out, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="art-refs-", dir=os.environ.get("TMPDIR") or "/var/tmp")
    try:
        tk, tiles = os.path.join(tmp, "kit"), os.path.join(tmp, "tiles")
        shutil.copytree(kit, tk)
        blender(bl, None, expr=f"import sys; sys.path.insert(0, {ART!r}); import build; build.build_one('ref_materials', {os.path.join(HERE, 'ref_materials.py')!r}, {tk!r})")
        rep = os.path.join(ART, ".build", "ref_materials.json")          # reference only: keep it out of the manifest
        if os.path.exists(rep):
            os.remove(rep)
        job = os.path.join(tmp, "job.json")
        json.dump(jobs(), open(job, "w"))
        blender(bl, os.path.join(ART, "sheet.py"), tk, tiles, job)
        palette_board(tiles, out)
        proportion_sheet(out)
        two = Image.new("RGB", (2400, 640))
        two.paste(Image.open(os.path.join(tiles, "props_day.png")), (0, 0)); two.paste(Image.open(os.path.join(tiles, "props_night.png")), (1200, 0))
        two.save(os.path.join(tiles, "props_pair.png"))
        strip(tiles, ["props_pair", "props_lods"], "props_day_night.jpg", out,
              ["Blender review render: golden-hour day and northern-lights night", "Detail levels, near / mid / far: lantern 742 / 400 / 128 triangles, snowman 786 / 392 / 148, wool hat 576 / 282 / 84"])
        strip(tiles, ["heads", "turn"], "head_study.jpg", out,
              ["Sculpted head, designed face: K-1, grades 2-3, grades 4-5 · two skin tones · neutral and big smile", "Front, three-quarter, side, blink, laugh"])
        if os.environ.get("ART_KEEP_TILES"):
            shutil.copytree(tiles, os.environ["ART_KEEP_TILES"], dirs_exist_ok=True)
        for f in sorted(os.listdir(out)):
            if f.endswith((".png", ".jpg")):
                print(f"REF {f:32s} {os.path.getsize(os.path.join(out, f)):8d} bytes")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
