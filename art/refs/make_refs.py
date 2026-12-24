#!/usr/bin/env python3
"""Re-render the direction book's reference pictures (tools/art.sh refs).

  make_refs.py KIT BLENDER OUT        KIT = folder of built .glb files (assets/kit), OUT = art/refs

Writes: palette_material_board.jpg and props_day_night.jpg (Blender renders, saved as JPEG: a third of the bytes).
The pictures of the child (kid_*.jpg) are photographs of the viewer page, because that is the renderer the game uses:
tools/art.sh refs makes them next with tools/art_check/kid_sheets.py --refs.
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


def jobs():
    props = [{"id": "prop_lantern", "lod": 0, "at": [-1.15, 0, 0.25], "ry": 0.5}, {"id": "prop_snowman", "lod": 0, "at": [0.0, 0, -0.2], "ry": 0.25},
             {"id": "hat_wool", "lod": 0, "at": [1.2, -0.05, 0.1], "ry": -0.35, "palette": {"hat": "#8E5BD0", "hat2": "#FFF0D8"}}]
    lods = [{"id": i, "lod": l, "at": [x0 + l * dx, 0, 0], "ry": 0.4} for i, x0, dx in (("prop_lantern", -2.3, 0.5), ("prop_snowman", -0.4, 1.15)) for l in range(3)] + \
        [{"id": "hat_wool", "lod": l, "at": [2.75 + l * 0.6, 0.12, 0], "ry": 0.4} for l in range(3)]
    cam = lambda y, d, fov, x=0.25: {"cam": [x, y + 0.25, d], "look": [0, y, 0], "fov": fov}
    return {"tiles": [
        dict(name="mat_day", preset="golden", w=1800, h=360, ground=True, items=[{"id": "ref_materials", "lod": 0, "at": [0, 0, 0]}], **cam(0.22, 7.5, 8.0, 0.0)),
        dict(name="mat_night", preset="aurora", w=1800, h=360, ground=True, items=[{"id": "ref_materials", "lod": 0, "at": [0, 0, 0]}], **cam(0.22, 7.5, 8.0, 0.0)),
        dict(name="props_day", preset="golden", w=1200, h=640, ground=True, items=props, **cam(0.88, 7.0, 19.0)),
        dict(name="props_night", preset="aurora", w=1200, h=640, ground=True, items=props, **cam(0.88, 7.0, 19.0)),
        dict(name="props_lods", preset="golden", w=2400, h=560, ground=True, items=lods, **{"cam": [0.9, 1.2, 11.0], "look": [0.9, 0.86, 0], "fov": 12.2}),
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
    label(img, "Surface families: one shader, a recipe each. Left to right: clay, snow, wool, wood, iron, brass, ice, glow, skin, hair, gloss, shell", (40, y), 22)
    y += 36
    for nm, cap_ in (("mat_day", "golden-hour day"), ("mat_night", "northern-lights night (the glow ball lights its neighbours)")):
        t = Image.open(os.path.join(tiles, nm + ".png")).convert("RGB")
        img.paste(t, (0, y))
        label(img, cap_, (40, y + 8), 20, "#FFFFFF" if "night" in nm else INK)
        y += t.size[1] + 6
    save_photo(img.crop((0, 0, W, y)), os.path.join(out, "palette_material_board.jpg"))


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
        two = Image.new("RGB", (2400, 640))
        two.paste(Image.open(os.path.join(tiles, "props_day.png")), (0, 0)); two.paste(Image.open(os.path.join(tiles, "props_night.png")), (1200, 0))
        two.save(os.path.join(tiles, "props_pair.png"))
        strip(tiles, ["props_pair", "props_lods"], "props_day_night.jpg", out,
              ["Blender review render: golden-hour day and northern-lights night", "Detail levels, near / mid / far: lantern 742 / 400 / 128 triangles, snowman 786 / 392 / 148, wool hat 576 / 282 / 84"])
        if os.environ.get("ART_KEEP_TILES"):
            shutil.copytree(tiles, os.environ["ART_KEEP_TILES"], dirs_exist_ok=True)
        for f in sorted(os.listdir(out)):
            if f.endswith((".png", ".jpg")):
                print(f"REF {f:32s} {os.path.getsize(os.path.join(out, f)):8d} bytes")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
