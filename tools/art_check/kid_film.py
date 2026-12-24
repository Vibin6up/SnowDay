#!/usr/bin/env python3
"""A short looping film of the three kids, made of the viewer's own pictures (no encoder, nothing downloaded).

    python3 tools/art_check/kid_film.py OUT.gif [--size 480x300] [--fps 12.5] [--colours 96]

The viewer's clip page is stepped by a fixed time per picture (SDV.step), each picture is a browser screenshot, and
Pillow writes them as one GIF. The kids walk, stop, wave, throw, cheer and start walking again; the last picture
leads into the first, so the film loops. Set CHROME to the graphics-card launcher for speed."""
import os, shutil, sys, tempfile
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import shot
from PIL import Image

# (clip, seconds to show, fade in seconds, play it again and again)
PLAN = [("walk", 2.0, 0.0, True), ("stop", 0.56, 0.0, False), ("wave", 1.44, 0.10, False), ("throw", 1.04, 0.10, False), ("cheer", 1.36, 0.10, False), ("start", 0.40, 0.08, False)]


def main():
    a = sys.argv[1:]
    out = a[0]
    w, h = (int(x) for x in (a[a.index("--size") + 1] if "--size" in a else "480x300").split("x"))
    fps = float(a[a.index("--fps") + 1]) if "--fps" in a else 12.5
    colours = int(a[a.index("--colours") + 1]) if "--colours" in a else 96
    tmp = tempfile.mkdtemp(prefix="kid-film-", dir=os.environ.get("TMPDIR") or "/var/tmp")
    frames = []
    try:
        with shot.Browser({"w": w, "h": h, "outDir": tmp, "path": "art/viewer/index.html?set=clips&clip=walk&t=0&hud=0&turn=0.45"}) as b:
            b.call("POST", "/timeouts", {"script": 120000})
            b.wait_for("window.SDV && (SDV.ok || SDV.error) ? 1 : 0", 90)
            err = b.ev("SDV.error || ''")
            if err:
                print("FAIL:", err[:300]); return 1
            n = 0
            for clip, secs, fade, again in PLAN:
                b.ev("SDV.setClip('%s', { at: 0, fade: %g, again: %s, spot: true }); 0" % (clip, fade, "true" if again else "false"))
                for i in range(int(round(secs * fps))):
                    b.ev("SDV.step(%g); 0" % (0.0 if i == 0 and not fade else 1.0 / fps))
                    b.shot("f%03d.png" % n)
                    frames.append(os.path.join(tmp, "f%03d.png" % n)); n += 1
            errs = b.errors()
            if errs:
                print("page errors:", errs[:4]); return 1
        ims = [Image.open(f).convert("RGB") for f in frames]
        pal = Image.new("RGB", (ims[0].width * 4, ims[0].height))       # one palette for the whole film, from four spread pictures
        for i, k in enumerate((0, len(ims) // 3, len(ims) // 2, len(ims) - 8)):
            pal.paste(ims[k], (i * ims[0].width, 0))
        pal = pal.quantize(colours, method=Image.MEDIANCUT)
        q = [im.quantize(palette=pal, dither=Image.NONE) for im in ims]
        q[0].save(out, save_all=True, append_images=q[1:], duration=int(round(1000 / fps)), loop=0, optimize=False, disposal=1)
        print(f"FILM {out}: {len(q)} pictures, {w}x{h}, {fps:g} a second, {os.path.getsize(out)} bytes")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
