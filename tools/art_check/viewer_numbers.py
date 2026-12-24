#!/usr/bin/env python3
"""Open the art viewer in the test browser and print what the kit costs: draw calls, triangles, texture bytes, frame time.

    python3 tools/art_check/viewer_numbers.py [--shots DIR] [--throttle 4]      every page, with timings
                                              [--size 1366x768]                 the window (1366x600 if not given)
                                              [--only anim,class30] [--frames 60]   some pages, more frames each
    python3 tools/art_check/viewer_numbers.py --selftest                        the viewer's own check: fewer frames, same rules

Runs with whatever browser tools/shot.py uses: set CHROME to the graphics-card launcher for card numbers, leave it
unset for software drawing (the honest stand-in for a weak Chromebook). Exit 1 if a page fails to load or reports an
error, if the kit brings any texture of its own, or if a kid breaks a rule the contract gives the assembler: two draw
calls near and mid, one far; the dressed-kid triangle budget; the contract's bones. The `anim` pages play clips on every
kid (anim_ms = the time the clip player itself takes per frame; the rest of the difference to the still page is
three.js rebuilding and sending the bone matrices)."""
import json, os, sys, time
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "art"))
import shot
import kitspec as K

TOWN = "px=36&lod=2&q=low&hud=0"            # a classmate in town on a weak Chromebook: head 36 px, far level, low quality
PAGES = [("empty_sky", "set=empty&preset=golden"), ("empty_sky_low", "set=empty&preset=golden&q=low"),
         ("props_day", "set=props&preset=golden"), ("props_night", "set=props&preset=aurora"),
         ("props_far", "set=props&preset=golden&lod=2"), ("props_x40", "set=props&preset=aurora&n=40"),
         ("props_day_low", "set=props&preset=golden&q=low"), ("props_x40_low", "set=props&preset=aurora&n=40&q=low&lod=1"),
         ("kid_near", "set=kid&preset=golden"), ("kid_mid", "set=kid&preset=golden&lod=1"), ("kid_far", "set=kid&preset=golden&lod=2"),
         ("kid_k1_hat_phones", "set=kid&band=k1&hair=hair_puffs&ears=ear_phones&pose=wave&preset=indoors"),
         ("kid_g45_beanie", "set=kid&band=g45&hair=hair_braids&hat=hat_wool&pose=throw&preset=twilight"),
         ("bands", "set=bands&preset=golden"), ("poses", "set=poses&preset=golden&lod=1"), ("faces", "set=faces&preset=golden"),
         ("hairs_phones", "set=hairs&ears=ear_phones&preset=morning&lod=1"), ("hairs_beanie_far", "set=hairs&hat=hat_wool&preset=midday&lod=2"),
         ("compare_large", "set=compare&preset=golden&px=150&hud=0"), ("compare_town", "set=compare&preset=golden&px=36&lod=2&hud=0"),
         ("row10_town_day", "set=row&preset=golden&" + TOWN), ("row10_town_aurora", "set=row&preset=aurora&" + TOWN),
         ("kid1_town_low", "set=row&n=1&preset=golden&" + TOWN), ("class30_town_low", "set=crowd&n=30&preset=golden&" + TOWN),
         ("class10_town_low", "set=crowd&n=10&preset=golden&" + TOWN),
         ("anim1_town_low", "set=crowd&n=1&anim=1&preset=golden&" + TOWN), ("anim10_town_low", "set=crowd&n=10&anim=1&preset=golden&" + TOWN),
         ("anim30_town_low", "set=crowd&n=30&anim=1&preset=golden&" + TOWN), ("anim30_town_low_every2", "set=crowd&n=30&anim=1&every=2&preset=golden&" + TOWN),
         ("anim30_town_low_every3", "set=crowd&n=30&anim=1&every=3&preset=golden&" + TOWN), ("clips_near", "set=clips&clip=cheer&layer=face_right&preset=golden"),
         ("class30_town_low_aurora", "set=crowd&n=30&preset=aurora&" + TOWN), ("class30_mid_high", "set=crowd&n=30&preset=golden&px=36&lod=1&hud=0"),
         ("home_cabin", "set=house&preset=golden"), ("home_top_step_far", "set=house&steps=all&lod=2&view=far&preset=golden"),
         ("home_ladder_mid", "set=ladder&preset=twilight&lod=1"), ("home_themes", "set=themes&preset=golden"), ("home_roofs_far", "set=roofs&preset=golden&lod=2"),
         ("street_town", "set=street&cam=walk&at=3.6&preset=golden"), ("street_town_low", "set=street&cam=walk&at=3.6&preset=golden&q=low&hud=0"),
         ("street_town_low_aurora", "set=street&cam=walk&at=3.6&preset=aurora&q=low&hud=0"), ("street_town_low_still", "set=street&cam=walk&at=3.6&preset=golden&q=low&hud=0&still=1"),
         ("street_all_ten_low", "set=street&cam=wide&preset=golden&q=low&hud=0"), ("street_all_ten_low_far", "set=street&cam=wide&preset=golden&q=low&hud=0&lod=2"),
         # the neighbourhood: ten lots round the green, yards dressed, ten children (three run, three walk, four stand), the real mix of detail levels
         ("green_middle_low", "set=green&cam=middle&preset=golden&q=low&hud=0"), ("green_middle_low_aurora", "set=green&cam=middle&preset=aurora&q=low&hud=0"),
         ("green_middle_low_side", "set=green&cam=middle&yaw=55&kx=3&preset=golden&q=low&hud=0"), ("green_above_low", "set=green&cam=above&preset=golden&q=low&hud=0"),
         ("green_middle_low_nokids", "set=green&cam=middle&preset=golden&q=low&hud=0&kids=0"), ("green_middle_high", "set=green&cam=middle&preset=golden&hud=0"),
         ("green_middle_low_far46", "set=green&cam=middle&preset=golden&q=low&hud=0&near=24&mid=46"), ("green_middle_low_aurora_noglow", "set=green&cam=middle&preset=aurora&q=low&hud=0&glow=0"),
         ("empty_sky_low_aurora", "set=empty&preset=aurora&q=low")]
QUICK = ("empty_sky", "props_day", "kid_near", "kid_mid", "kid_far", "kid_k1_hat_phones", "kid_g45_beanie", "faces", "hairs_phones", "hairs_beanie_far", "row10_town_aurora", "class30_town_low", "anim30_town_low_every3", "clips_near",
         "home_cabin", "home_top_step_far", "home_themes", "street_town_low", "green_middle_low")


def main():
    a = sys.argv[1:]
    quick = "--selftest" in a
    shots = a[a.index("--shots") + 1] if "--shots" in a else None
    throttle = float(a[a.index("--throttle") + 1]) if "--throttle" in a else 0
    frames = int(a[a.index("--frames") + 1]) if "--frames" in a else 0
    pages = [p for p in PAGES if not quick or p[0] in QUICK]
    if "--only" in a:
        pages = [p for p in PAGES if any(w in p[0] for w in a[a.index("--only") + 1].split(","))]
    out, bad = {}, 0
    size = [int(x) for x in a[a.index("--size") + 1].split("x")] if "--size" in a else [1366, 600]
    with shot.Browser({"w": size[0], "h": size[1], "outDir": shots or os.environ.get("TMPDIR", "/var/tmp"), "path": "art/viewer/index.html?" + pages[0][1]}) as b:
        b.call("POST", "/timeouts", {"script": 120000})
        gl = None
        for name, q in pages:
            b.ev(f"window.SDV = null; location.search = '?{q}'; 0")
            time.sleep(0.6)
            try:
                b.wait_for("window.SDV && (SDV.ok || SDV.error) ? 1 : 0", 60)
            except Exception as e:
                print(f"FAIL {name}: the page did not finish loading ({e})"); bad += 1; continue
            err = b.ev("SDV.error || ''")
            if err:
                print(f"FAIL {name}: {err[:300]}"); bad += 1; continue
            if throttle:
                b.cdp("Emulation.setCPUThrottlingRate", {"rate": throttle})
            b.ev("SDV.measure(%d); 0" % (2 if quick else 6))               # warm up (shader compile, uploads)
            r = json.loads(b.ev("JSON.stringify(SDV.measure(%d))" % (frames or (4 if quick else 12 if throttle else 40))))
            if throttle:
                b.cdp("Emulation.setCPUThrottlingRate", {"rate": 1})
            gl = gl or b.ev("(function(){var g=SDV.renderer.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'?'})()")
            out[name] = r
            if r["kit_texture_bytes"] != 0:
                print(f"FAIL {name}: the kit brought textures"); bad += 1
            if r["kids"]:
                lod = r["lod"]
                if r["kid_draws_max"] > (1 if lod == 2 else K.KID_DRAW_CALLS):
                    print(f"FAIL {name}: a kid costs {r['kid_draws_max']} draw calls at level {lod}; the contract allows {1 if lod == 2 else K.KID_DRAW_CALLS}"); bad += 1
                if r["kid_over_budget"] > 0:
                    print(f"FAIL {name}: a dressed kid is {r['kid_over_budget']} triangles over its budget at level {lod} ({K.KID_DRESSED_TRIS[lod]} with one head item; see kitspec.kid_budget)"); bad += 1
                if r["kid_bones"] != len(K.KID_BONES):
                    print(f"FAIL {name}: the kid has {r['kid_bones']} bones; the contract's skeleton has {len(K.KID_BONES)}"); bad += 1
            if r.get("homes"):
                if r["home_draws_max"] > 1 + K.HOUSE_MOVERS_MAX:
                    print(f"FAIL {name}: a home costs {r['home_draws_max']} draw calls; the contract allows one and one for each of at most {K.HOUSE_MOVERS_MAX} moving pieces"); bad += 1
                if r["home_far_draws_max"] > 1:
                    print(f"FAIL {name}: a far home costs {r['home_far_draws_max']} draw calls; at the far level a home is one"); bad += 1
                if r["home_tris_max"] > K.HOUSE_HOME_TRIS[0] + K.HOUSE_DRESS_TRIS[0] + K.HOUSE_FENCE_TRIS[0]:
                    print(f"FAIL {name}: a home has {r['home_tris_max']} triangles; the budget is {K.HOUSE_HOME_TRIS[0]}, {K.HOUSE_DRESS_TRIS[0]} for its decorations and {K.HOUSE_FENCE_TRIS[0]} for its fence"); bad += 1
            kid = f"  kids {r['kids']:2d} (most: {r['kid_tris_max']} tris, {r['kid_draws_max']} draws)" if r["kids"] else ""
            if r.get("homes"):
                kid += f"  homes {r['homes']:2d} ({r['home_draws']} draws, {r['home_tris']} tris; most: {r['home_tris_max']} tris, {r['home_draws_max']} draws)"
            if r.get("animated"):
                kid += f"  clips on {r['animated']}: {r['anim_ms_median']:.3f} ms"
            if "anim" in name and not r.get("animated"):
                print(f"FAIL {name}: no kid is playing a clip"); bad += 1
            print(f"{name:24s} draws {r['draws']:4d} (kit {r['kit_draws']:3d})  tris {r['triangles']:7d}  textures {r['textures']} / {r['texture_bytes']:6d} B (kit 0)  "
                  f"kit vertex data {r['kit_vertex_bytes']:7d} B  frame {r['frame_ms_median']:6.2f} ms median, {r['frame_ms_p90']:6.2f} ms 90th{kid}")
            if shots:
                b.shot(name + ".png")
        errs = b.errors()
        print("renderer:", gl, "| cpu throttle x%g" % throttle if throttle else "| no cpu throttle")
        if errs:
            print("page errors:", errs[:5]); bad += 1
    if shots:
        json.dump(out, open(os.path.join(shots, "numbers.json"), "w"), indent=1)
    if quick:
        print(f"viewer selftest: {len(pages)} pages, {bad} problems")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
