#!/usr/bin/env python3
"""Open the art viewer in the test browser and print what the kit costs: draw calls, triangles, texture bytes, frame time.

    python3 tools/art_check/viewer_numbers.py [--shots DIR] [--throttle 4]

Runs with whatever browser tools/shot.py uses: set CHROME to the graphics-card launcher for card numbers, leave it
unset for software drawing (the honest stand-in for a weak Chromebook). Exit 1 if a page fails to load or reports an error,
or if the kit brings any texture of its own."""
import json, os, sys, time
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import shot

PAGES = [("empty_sky", "set=empty&preset=golden"), ("empty_sky_low", "set=empty&preset=golden&q=low"),
         ("props_day", "set=props&preset=golden"), ("props_night", "set=props&preset=aurora"),
         ("props_far", "set=props&preset=golden&lod=2"), ("props_x40", "set=props&preset=aurora&n=40"),
         ("heads_day", "set=heads&preset=golden"), ("heads_night", "set=heads&preset=aurora"),
         ("heads_mid", "set=heads&preset=golden&lod=1"),
         ("props_day_low", "set=props&preset=golden&q=low"), ("props_night_low", "set=props&preset=aurora&q=low"),
         ("props_x40_low", "set=props&preset=aurora&n=40&q=low&lod=1"), ("heads_day_low", "set=heads&preset=golden&q=low&lod=1"),
         ("compare_large", "set=compare&preset=golden&px=380&hud=0"), ("compare_large_night", "set=compare&preset=aurora&px=380&hud=0"),
         ("compare_closet", "set=compare&preset=golden&px=170&hud=0"), ("compare_town", "set=compare&preset=golden&px=36&hud=0"),
         ("compare_smile", "set=compare&preset=golden&px=380&ex=happy&hud=0"), ("compare_laugh", "set=compare&preset=golden&px=380&ex=laugh&hud=0"),
         ("compare_town_far", "set=compare&preset=golden&px=36&lod=2&hud=0")]


def main():
    a = sys.argv[1:]
    shots = a[a.index("--shots") + 1] if "--shots" in a else None
    throttle = float(a[a.index("--throttle") + 1]) if "--throttle" in a else 0
    out, bad = {}, 0
    with shot.Browser({"w": 1366, "h": 600, "outDir": shots or os.environ.get("TMPDIR", "/var/tmp"), "path": "art/viewer/index.html?" + PAGES[0][1]}) as b:
        b.call("POST", "/timeouts", {"script": 120000})
        gl = None
        for name, q in PAGES:
            b.ev(f"window.SDV = null; location.search = '?{q}'; 0")
            time.sleep(0.6)
            try:
                b.wait_for("window.SDV && (SDV.ok || SDV.error) ? 1 : 0", 40)
            except Exception as e:
                print(f"FAIL {name}: the page did not finish loading ({e})"); bad += 1; continue
            err = b.ev("SDV.error || ''")
            if err:
                print(f"FAIL {name}: {err[:300]}"); bad += 1; continue
            if throttle:
                b.cdp("Emulation.setCPUThrottlingRate", {"rate": throttle})
            b.ev("SDV.measure(6); 0")                                     # warm up (shader compile, uploads)
            r = json.loads(b.ev("JSON.stringify(SDV.measure(%d))" % (12 if throttle else 40)))
            if throttle:
                b.cdp("Emulation.setCPUThrottlingRate", {"rate": 1})
            gl = gl or b.ev("(function(){var g=SDV.renderer.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'?'})()")
            out[name] = r
            if r["kit_texture_bytes"] != 0:
                print(f"FAIL {name}: the kit brought textures"); bad += 1
            print(f"{name:20s} draws {r['draws']:4d} (kit {r['kit_draws']:3d})  tris {r['triangles']:7d}  textures {r['textures']} / {r['texture_bytes']:6d} B (kit 0)  "
                  f"kit vertex data {r['kit_vertex_bytes']:7d} B  frame {r['frame_ms_median']:6.2f} ms median, {r['frame_ms_p90']:6.2f} ms 90th")
            if shots:
                b.shot(name + ".png")
        errs = b.errors()
        print("renderer:", gl, "| cpu throttle x%g" % throttle if throttle else "| no cpu throttle")
        if errs:
            print("page errors:", errs[:5]); bad += 1
    if shots:
        json.dump(out, open(os.path.join(shots, "numbers.json"), "w"), indent=1)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
