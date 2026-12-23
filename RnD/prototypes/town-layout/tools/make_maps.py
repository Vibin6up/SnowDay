#!/usr/bin/env python3
"""Draw today's town and the three layout options at one scale, and work out the numbers quoted in the write-up.

Run:  python3 tools/make_maps.py [today A B C]      (from RnD/prototypes/town-layout)
Writes today.png, option-A.png, option-B.png, option-C.png and numbers.json beside this folder.
"""
import sys, os, json, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from maplib import *
import layouts

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DISTRICT_LABELS = {
    "A": [("LODGE RISE", 62, -118), ("SLED HILL", 118, -92), ("MITTEN LAKE", 128, 112), ("SNOW PARK", -112, 108), ("TREAT STREET", -128, -78), ("PINE BELT", 60, 50)],
    "B": [("LODGE END", -172, -86), ("BACK WOODS", 52, -94), ("HILL END", 172, -80), ("LONG LAKE", -22, 58), ("SOUTH SHORE", 98, 90)],
    "C": [("HOME CIRCLE (head)", -124, -66), ("TOWN SQUARE (body)", -62, -98) , ("BIG LAKE (base)", 150, -62), ("TOP HAT (pines)", -200, -40), ("WHISPERING WOODS", 150, 96), ("STUNT PARK", 172, -92)],
}
ROAD_LABELS = {
    "today": [("Maple Crescent (north road)", -40, -29.5, 0), ("West Scenic Loop", -47, 22, 270), ("East Valley Curve", 78, 20, 90), ("South Riverbend", -26, 37, 180), ("creek", 16, 55, 270)],
    "A": [("Wreath Circle (the class street)", -21, 21, 225), ("Loop Trail", 104, 14, 90), ("creek", -100, 49, 180)],
    "B": [("Lantern Street (the class street)", -14, -57, 0), ("Lake Loop", 56, 82, 180), ("Back Woods Trail", -60, -83, 0)],
    "C": [("Snowman Circle (the class street)", -124, 22, 180), ("Scarf Road", -48, 0, 180), ("Lake Ring", 186, 2, 90), ("creek (the scarf)", -60, 44, 90), ("North Ridge Trail", 50, -72, 0), ("South Ridge Trail", 50, 72, 180)],
}


def analyse(L):
    t0 = time.time()
    N = {}
    b = L["bound"]
    N["width"], N["height"] = b[1] - b[0], b[3] - b[2]
    N["area"] = round(bound_area(b))
    N["area_vs_today"] = round(bound_area(b) / bound_area(TODAY_BOUND), 2)
    free = build_grid(L)
    N["free_cells"] = sum(free)
    N["grid_cells"] = (N["width"] + 12) * (N["height"] + 12)
    tree = L["tree"]
    anchor = (tree[0], tree[1] + 7.0)
    dp = dijkstra(free, [pol(7.0, a, tree) for a in range(0, 360, 30)])      # "the tree" = anywhere on a 7 m ring round it
    reach = [d for k, d in enumerate(dp) if free[k]]
    unreachable = sum(1 for d in reach if d > 1e17)
    N["unreachable_cells"] = unreachable
    N["farthest_from_tree"] = round(max(d for d in reach if d < 1e17))
    rows = []
    dest = [(p["name"].split("\n")[0], p["ent"]) for p in L["places"] if p["kind"] in ("game", "shop")]
    if L.get("meadow"):
        m = L["meadow"]
        dest.append(("Snowball Meadow", (m[0], m[1] - m[3] / 2 - 2)))
    lotd = [(lot["n"], dist_at(free, dp, *lot["porch"])) for lot in L["lots"]]
    N["lot_to_tree"] = {str(n): round(d) for n, d in lotd}
    if L["key"] == "today":
        rows.append(("Home porch (lot 0) to the tree", lotd[0][1]))
        rows.append(("Farthest other house to the tree (lot %d)" % max(lotd, key=lambda t: t[1])[0], max(d for _, d in lotd)))
    else:
        nmin, nmax = min(lotd, key=lambda t: t[1]), max(lotd, key=lambda t: t[1])
        rows.append(("Home porch to the tree: nearest lot (%d)" % nmin[0], nmin[1]))
        rows.append(("Home porch to the tree: farthest lot (%d)" % nmax[0], nmax[1]))
    for name, ent in dest:
        rows.append(("Tree to " + name, dist_at(free, dp, *ent)))
    # longest door-to-door walk
    nodes = [("lot %d porch" % lot["n"], lot["porch"]) for lot in L["lots"]] + dest
    best = (0, "", "")
    for k, (na, pa) in enumerate(nodes):
        da = dijkstra(free, [pa])
        for nb, pb in nodes[k + 1:]:
            d = dist_at(free, da, *pb)
            if 1e17 > d > best[0]:
                best = (d, na, nb)
    rows.append(("Longest walk: %s to %s" % (best[1], best[2]), best[0]))
    N["longest"] = dict(m=round(best[0]), a=best[1], b=best[2])
    N["rows"] = [(n, round(d)) for n, d in rows]
    # Santa: how far is the nearest of the three present zones from anywhere a child can stand
    if L["santa"]:
        ds = dijkstra(free, [(s[0], s[1]) for s in L["santa"]])
        vals = [d for k, d in enumerate(ds) if free[k] and d < 1e17]
        N["santa_max_m"] = round(max(vals)); N["santa_mean_m"] = round(sum(vals) / len(vals))
        N["santa_max_s"] = round(max(vals) / WALK); N["santa_mean_s"] = round(sum(vals) / len(vals) / WALK)
        N["santa_from_lots_s"] = [round(dist_at(free, ds, *lot["porch"]) / WALK) for lot in L["lots"]]
    # ramps: clear landing fan (27 m, +-35 degrees), away from doors, lots and the edge
    bad = []
    for rm in L["ramps"]:
        if L["key"] == "today":
            continue
        hx, hz = bearing_vec(rm["hdg"])
        for r in [x * 1.5 for x in range(1, 19)]:
            for a in range(-35, 36, 7):
                vx, vz = bearing_vec(rm["hdg"] + a)
                x, z = rm["x"] + vx * r, rm["z"] + vz * r
                why = None
                if not in_bound(x, z, b, L.get("hill"), 2.0):
                    why = "edge"
                for s in L["solids"]:
                    if s[0] == "rect" and in_rect(x, z, s[1], s[2], s[3], s[4], s[5], 1.0): why = "building"
                    if s[0] == "circ" and math.hypot(x - s[1], z - s[2]) < s[3] + 1: why = "prop"
                for p in L["places"]:
                    if p["kind"] != "future" and math.hypot(x - p["ent"][0], z - p["ent"][1]) < 6: why = "door " + p["id"]
                for lot in L["lots"]:
                    if in_poly(x, z, lot["poly"]): why = "lot %d" % lot["n"]
                if L.get("meadow") and in_rect(x, z, *L["meadow"], 1): why = "meadow"
                if why:
                    bad.append((rm["n"], rm["name"], why, round(r, 1), a))
        if dist_at(free, dp, rm["x"], rm["z"]) > 1e17:
            bad.append((rm["n"], rm["name"], "unreachable", 0, 0))
    N["ramp_problems"] = sorted(set((n, nm, w) for n, nm, w, r, a in bad))
    # secrets: all reachable on foot, spread by district
    sp, per = [], {}
    for s in L["secrets"]:
        d = dist_at(free, dp, s["x"], s["z"])
        i, j = nearest_free(free, s["x"], s["z"])
        off = math.hypot(GX0 + i + 0.5 - s["x"], GZ0 + j + 0.5 - s["z"])
        if d > 1e17 or off > 2.5:
            sp.append((s["n"], s["name"], "not reachable" if d > 1e17 else "inside something (%.1f m)" % off))
        per[s["district"]] = per.get(s["district"], 0) + 1
    N["secret_problems"] = sp
    N["secrets_per_district"] = per
    N["secrets"] = len(L["secrets"])
    # counts
    N["counts"] = dict(lot_houses=len(L["lots"]), hat_trees=len(L.get("hat_trees", [])),
                       other_buildings=sum(1 for p in L["places"] if p.get("b")) + sum(1 for f in L["features"] if f.get("solid", 0) >= 2.5),
                       trees_inside=len(L["trees"]), trees_rim=len(L["rim_trees"]), lamps=len(L["lamps"]),
                       ramps=len(L["ramps"]), bridges=len(L["bridges"]),
                       props=sum(1 + f.get("props", 0) for f in L["features"]) + len(L["secrets"]) + 2 * len(L["lots"]) + 2 * sum(1 for p in L["places"] if p["kind"] != "future"))
    N["road_m"] = round(sum(poly_len(r["pts"]) for r in L["roads"] if r["kind"] == "road"))
    N["path_m"] = round(sum(poly_len(r["pts"]) for r in L["roads"] if r["kind"] != "road"))
    # cost model
    objs = layouts.cost_objects(L)
    N["cost"] = {}
    home = L["lots"][4 if L["key"] != "today" else 0]
    for tier in ("low", "medium"):
        worst_t, worst_d = None, None
        for j in range(0, GNZ, 8):
            for i in range(0, GNX, 8):
                if not free[j * GNX + i]:
                    continue
                x, z = GX0 + i + 0.5, GZ0 + j + 0.5
                for h in range(0, 360, 30):
                    d, t, n = view_cost(L, objs, x, z, h, tier)
                    if worst_t is None or t > worst_t[1]:
                        worst_t = (d, t, n, x, z, h)
                    if worst_d is None or d > worst_d[0]:
                        worst_d = (d, t, n, x, z, h)
        hv = best_view(L, objs, home["gate"][0], home["gate"][1], tier)
        pv = best_view(L, objs, anchor[0], anchor[1] + 12, tier)
        N["cost"][tier] = dict(
            worst_tris=dict(draws=worst_t[0], tris=int(round(worst_t[1], -2)), seen=worst_t[2], at=[round(worst_t[3]), round(worst_t[4])], heading=worst_t[5]),
            worst_draws=dict(draws=worst_d[0], tris=int(round(worst_d[1], -2)), at=[round(worst_d[3]), round(worst_d[4])], heading=worst_d[5]),
            home=dict(draws=hv[0], tris=int(round(hv[1], -2)), seen=hv[2]), plaza=dict(draws=pv[0], tris=int(round(pv[1], -2)), seen=pv[2]),
            budget=TIERS[tier]["budget"])
    # Map pins: closest two doors, in metres and in pixels on a 432 px high map panel
    ents = [(p["b"][0], p["b"][1]) if p.get("b") else p["ent"] for p in L["places"] if p["kind"] in ("game", "shop")]
    mind = min(math.hypot(a[0] - c[0], a[1] - c[1]) for k, a in enumerate(ents) for c in ents[k + 1:])
    scale = min(432.0 / (N["height"] + 14), 900.0 / (N["width"] + 14))
    N["pins_min_m"], N["map_px_per_m"], N["pins_min_px"] = round(mind, 1), round(scale, 2), round(mind * scale)
    N["analysis_seconds"] = round(time.time() - t0, 1)
    return N, free


def render(L, N, path):
    cv = Canvas()
    d = cv.d
    key = L["key"]
    b = L["bound"]
    # map background
    x0, y0 = MARGIN * SS, TITLE_H * SS
    d.rectangle([x0, y0, x0 + MAP_W * SS, y0 + MAP_H * SS], fill=C["outside"])
    if L.get("hill"):
        hx, hz, hr = L["hill"]
        cv.circle(hx, hz, hr, fill=C["hill"], outline=C["hill_edge"], width=2)
        for k in (0.72, 0.45, 0.2):
            cv.circle(hx, hz, hr * k, outline=C["hill_edge"], width=1)
    cv.poly(bound_poly(b), fill=C["snow"])
    if L.get("hill"):
        hx, hz, hr = L["hill"]
        cv.circle(hx, hz, hr - 1.3, fill=C["hill"], outline=C["hill_edge"], width=2)
        for k in (0.72, 0.45, 0.2):
            cv.circle(hx, hz, hr * k, outline=C["hill_edge"], width=1)
    cv.poly(bound_poly(b), outline=C["snow_edge"], width=3)
    if key != "today":
        tb = bound_poly(TODAY_BOUND)
        tb = [(x + L["tree"][0] - 4, z + L["tree"][1] - 4) for x, z in tb]
        cv.line(tb + [tb[0]], C["today"], 2, dash=(14, 9))
        fl = bound_poly(b, 12.0)
        cv.line(fl + [fl[0]], C["fly"], 2, dash=(3, 7))
    # trees
    for (x, z) in L["rim_trees"]:
        cv.dot_px(x, z, 9, C["tree_rim"])
    for (x, z) in L.get("hat_trees", []):
        cv.dot_px(x, z, 9.5, "#1E4D38", outline="#0E2A1E", width=1)
    for (x, z) in L["trees"]:
        cv.dot_px(x, z, 9.5, C["tree"], outline="#17382A", width=1)
    # water
    for ck in L["creeks"]:
        cv.line(ck, C["water_edge"], 3.4 * PXM)
        cv.line(ck, C["water"], 2.6 * PXM)
    for w in L["lakes"]:
        if w[0] == "ellipse":
            cv.ellipse(w[1], w[2], w[3] + 0.6, w[4] + 0.6, fill=C["water_edge"])
    for w in L["lakes"]:
        if w[0] == "ellipse":
            cv.ellipse(w[1], w[2], w[3], w[4], fill=C["water"])
        else:
            cv.poly(w[1], fill=C["water"], outline=C["water_edge"], width=3)
    # ice hatch so water differs from roads without colour
    hatch = Image.new("RGBA", cv.img.size, (0, 0, 0, 0))
    hd = ImageDraw.Draw(hatch)
    for w in L["lakes"]:
        if w[0] == "ellipse":
            bx0, bz0, bx1, bz1 = w[1] - w[3], w[2] - w[4], w[1] + w[3], w[2] + w[4]
        else:
            xs = [p[0] for p in w[1]]; zs = [p[1] for p in w[1]]
            bx0, bz0, bx1, bz1 = min(xs), min(zs), max(xs), max(zs)
        k = bx0 - (bz1 - bz0)
        while k < bx1:
            seg = []
            t = 0.0
            while t <= (bz1 - bz0):
                x, z = k + t, bz0 + t
                inside = in_water(x, z, {"lakes": [w]})
                if inside:
                    seg.append(cv.P(x, z))
                if (not inside or t + 1.0 > (bz1 - bz0)) and len(seg) > 1:
                    hd.line([seg[0], seg[-1]], fill=(255, 255, 255, 150), width=SS)
                    seg = []
                elif not inside:
                    seg = []
                t += 1.0
            k += 5.0
    cv.img.paste(hatch, (0, 0), hatch)
    cv.d = d = ImageDraw.Draw(cv.img, "RGBA")
    for f in L["features"]:
        if "Island" in f["name"]:
            cv.circle(f["x"], f["z"], f["r"], fill=C["snow"], outline=C["water_edge"], width=2)
    # meadow and greens
    pz = L["plaza"]
    if "c" in pz and pz.get("green", 0) > pz["r"]:
        cv.circle(pz["c"][0], pz["c"][1], pz["green"], fill=C["green"])
    for g in L.get("greens", []):
        cv.circle(g[0], g[1], g[2], fill=C["green"])
    if L.get("meadow"):
        m = L["meadow"]
        mp = rect_pts(*m)
        cv.poly(mp, fill=C["meadow"])
        cv.line(mp + [mp[0]], C["meadow_edge"], 2.5, dash=(10, 6))
    # lots (yards under the roads)
    for lot in L["lots"]:
        cv.poly(lot["poly"], fill=C["yard"])
        cv.line(lot["poly"] + [lot["poly"][0]], C["yard_edge"], 1.6, dash=(7, 5))
    # roads: edges first, then fills, so junctions join
    order = {"trail": 0, "path": 1, "road": 2}
    rs = sorted(L["roads"], key=lambda r: order[r["kind"]])
    for r in rs:
        cv.road(r["pts"], r["w"], C["road_edge"], edge=C["road_edge"], edge_px=1.5)
    for r in rs:
        cv.road(r["pts"], r["w"], C["road"] if r["kind"] != "path" else "#EADBC0")
    for r in rs:
        if r["kind"] == "trail":
            cv.line(r["pts"], C["trail"], 2.2, dash=(12, 9))
        elif r["kind"] == "path":
            cv.line(r["pts"], C["path"], 1.4, dash=(3, 6))
    for (bx, bz) in L["bridges"]:
        cv.circle(bx, bz, 3.4, fill=C["bridge"], outline="#2A1A0C", width=2)
        cv.dot_px(bx, bz, 8, "#D9BF94")
        cv.keepout(bx, bz, 20)
    # plaza
    if "c" in pz:
        cv.circle(pz["c"][0], pz["c"][1], pz["r"], fill=C["plaza"], outline=C["plaza_edge"], width=3)
        for k in (0.66, 0.36):
            cv.circle(pz["c"][0], pz["c"][1], pz["r"] * k, outline=C["plaza_edge"], width=1)
    else:
        cv.poly(rect_pts(*pz["rect"]), fill=C["plaza"], outline=C["plaza_edge"], width=3)
    tx, tz = L["tree"]
    cv.circle(tx, tz, 4.2, fill="#14532D", outline="#052E16", width=2)
    st = [pol(3.2 if k % 2 == 0 else 1.35, k * 36, (tx, tz)) for k in range(10)]
    cv.poly(st, fill="#FFD400")
    cv.keepout(tx, tz, 28)
    # district names (big, quiet)
    for (t, x, z) in DISTRICT_LABELS.get(key, []):
        fx, fy = cv.PF(x, z)
        w = cv.text_w(t, 26, True)
        d.text((fx * SS, fy * SS), t, font=font(26, True), fill="#44546E", anchor="mm", stroke_width=5 * SS, stroke_fill="#F7FAFD")
        cv.boxes.append((fx - w / 2 - 4, fy - 17, fx + w / 2 + 4, fy + 17))
    # lots: houses, porches, numbers
    for lot in L["lots"]:
        rot = layouts.facing_rot(lot["fx"], lot["fz"])
        cv.poly(rect_pts(lot["x"], lot["z"], layouts.HOUSE_W, layouts.HOUSE_D, rot), fill=C["house"], outline="#3F0E0C", width=2)
        px, pz_ = lot["x"] + lot["fx"] * (layouts.HOUSE_D / 2 + 1.0), lot["z"] + lot["fz"] * (layouts.HOUSE_D / 2 + 1.0)
        cv.poly(rect_pts(px, pz_, 5.4, 2.2, rot), fill=C["porch"], outline="#5A4400", width=1)
        cv.marker_text(lot["x"], lot["z"], str(lot["n"]), 25)
        cv.keepout(lot["x"], lot["z"], 34)
        cv.keepout(px, pz_, 16)
    # buildings and doors
    for p in L["places"]:
        if p.get("b"):
            fill = C["bldg"] if p["kind"] != "future" else "#5D6880"
            cv.poly(rect_pts(*p["b"]), fill=fill, outline="#000000", width=2)
            cv.keepout(p["b"][0], p["b"][1], max(p["b"][2], p["b"][3]) * PXM / 2 * 0.8)
        if p["kind"] == "future" and not p.get("b"):
            fp = rect_pts(p["ent"][0], p["ent"][1], 10, 8)
            cv.line(fp + [fp[0]], C["future"], 2.5, dash=(8, 6))
            cv.keepout(p["ent"][0], p["ent"][1], 28)
    for f in L["features"]:
        if "Island" in f["name"]:
            continue
        cv.circle(f["x"], f["z"], max(1.6, min(f["r"], 3.0)), fill="#C9B8A0", outline="#4A3B28", width=2)
        cv.keepout(f["x"], f["z"], 14)
    for (x, z) in L["lamps"]:
        cv.dot_px(x, z, 5.5, C["lamp"], outline=C["lamp_edge"], width=1.4)
    if key == "today":
        for (x, z) in L["santa_spots"]:
            fx, fy = cv.P(x, z)
            r = 7 * SS
            d.line([fx - r, fy - r, fx + r, fy + r], fill=C["santa"], width=3 * SS)
            d.line([fx - r, fy + r, fx + r, fy - r], fill=C["santa"], width=3 * SS)
        for pid, (x, z) in L["map_pins"].items():
            fx, fy = cv.P(x, z)
            r = 7 * SS
            d.rectangle([fx - r, fy - r, fx + r, fy + r], outline="#0B5CAD", width=3 * SS)
    # ramps: launch triangle + reach line (snowmobile jump, 22 m)
    for rm in L["ramps"]:
        hx, hz = bearing_vec(rm["hdg"])
        nx, nz = -hz, hx
        x, z = rm["x"], rm["z"]
        if key != "today":
            fan = [(x, z)] + [(x + bearing_vec(rm["hdg"] + a)[0] * 27, z + bearing_vec(rm["hdg"] + a)[1] * 27) for a in range(-35, 36, 7)]
            cv.line(fan + [fan[0]], C["ramp"], 1.6, dash=(6, 6))
        tri = [(x + hx * 4.2, z + hz * 4.2), (x - hx * 2.6 + nx * 2.8, z - hz * 2.6 + nz * 2.8), (x - hx * 2.6 - nx * 2.8, z - hz * 2.6 - nz * 2.8)]
        cv.poly(tri, fill=C["ramp"], outline=C["ramp_edge"], width=2)
        cv.keepout(x, z, 22)
    for k, s in enumerate(L["santa"]):
        cv.circle(s[0], s[1], s[2], outline=C["santa"], width=3.5, dash=(12, 7))
    for s in L["secrets"]:
        x, z = s["x"], s["z"]
        r = 2.5
        cv.poly([(x, z - r), (x + r, z), (x, z + r), (x - r, z)], fill=C["secret"], outline="#FFFFFF", width=1.5)
        cv.marker_text(x, z, str(s["n"]), 13.5)
        cv.keepout(x, z, 17)
    for p in L["places"]:
        if p["kind"] in ("game", "shop"):
            cv.circle(p["ent"][0], p["ent"][1], 2.3, fill=C["ent"], outline=C["ent_edge"], width=3.5)
            cv.dot_px(p["ent"][0], p["ent"][1], 4.5, C["ent_edge"])
            cv.keepout(p["ent"][0], p["ent"][1], 17)
    # ---- labels (most important first)
    hints = LABEL_HINTS.get(key, {})
    cv.label(tx, tz, "Plaza + big tree" if key != "today" else "Village Square + tree", 20, True, prefer=hints.get("tree", (0,)), r0=30)
    for p in L["places"]:
        nm = p["name"]
        if p["kind"] == "future":
            cv.label(p["ent"][0], p["ent"][1], nm, 15, False, prefer=hints.get(p["id"], (180, 0)), r0=26, fill="#374151")
        else:
            cv.label(p["ent"][0], p["ent"][1], nm, 20, True, prefer=hints.get(p["id"], (0, 180)), r0=17)
    if L.get("meadow"):
        m = L["meadow"]
        cv.label(m[0], m[1], "Snowball Meadow\n(opt-in, roped)", 16, True, prefer=hints.get("meadow", (180, 270)), r0=m[3] * PXM / 2 + 4, fill=C["meadow_edge"])
    for k, s in enumerate(L["santa"]):
        cv.label(s[0], s[1], "Santa zone %d" % (k + 1), 16, True, prefer=hints.get("santa%d" % (k + 1), (0, 180)), r0=s[2] * PXM + 4, fill=C["santa"])
    for rm in L["ramps"]:
        t = "R%d %s" % (rm["n"], rm["name"]) if key != "today" else rm["name"]
        cv.label(rm["x"], rm["z"], t, 15, True, prefer=hints.get("r%d" % rm["n"], ((rm["hdg"] + 180) % 360,)), r0=20, fill=C["ramp_edge"])
    for f in L["features"]:
        cv.label(f["x"], f["z"], f["name"], 15, False, prefer=hints.get(f["name"], (90, 270)), r0=max(14, min(f["r"], 3) * PXM + 6))
    for (t, x, z, a) in ROAD_LABELS.get(key, []):
        cv.label(x, z, t, 15, False, prefer=(a,), r0=10, fill="#4B3A1E", bg="#FFF8E7E6", leader=False)
    if key == "today":
        for s in L["secrets"]:
            cv.label(s["x"], s["z"], s["name"], 14, False, prefer=(0, 180), r0=16, fill=C["secret"])
        cv.label(126, -14, "Sled Hill (R 28, 17.5 high)\noutside the walkable area", 15, False, prefer=(180,), r0=40)
        cv.label(56, 48, "Pond (r 10.5): fishing", 15, False, prefer=(180, 90), r0=66)
        cv.label(34, 33, "Bridge", 14, False, prefer=(315, 0), r0=18)
        cv.label(L["lots"][0]["x"], L["lots"][0]["z"], "HOME (the child's own lot)", 17, True, prefer=(0,), r0=24)
        cv.label(L["lots"][7]["x"], L["lots"][7]["z"], "south cottage (scenery lot)", 14, False, prefer=(180,), r0=24)
        cv.label(L["lots"][8]["x"], L["lots"][8]["z"], "south cottage (scenery lot)", 14, False, prefer=(180,), r0=24)
    else:
        cv.label(L["tree"][0] - 4 + TODAY_BOUND[0] + 30, L["tree"][1] - 4 + TODAY_BOUND[2], "today's town outline, same scale", 14, False,
                 prefer=hints.get("todaybox", (0,)), r0=4, fill=C["today"], leader=False)
        fx, fz = hints.get("flyat", bound_poly(b, 12.0)[20])
        cv.label(fx, fz, "dotted blue: the reindeer turns back here", 14, False, prefer=hints.get("flyedge", (0, 180)), r0=6, fill=C["fly"], leader=False)
        if L.get("hill"):
            hx, hz, hr = L["hill"]
            cv.label(hx, hz, "Sled Hill (scenery beyond the edge)", 15, False, prefer=hints.get("hill", (180, 270)), r0=30)
    # ---- frame, title, panel
    d.rectangle([0, 0, IMG_W * SS, TITLE_H * SS - 1], fill="#FFFFFF")
    d.rectangle([0, (TITLE_H + MAP_H) * SS, IMG_W * SS, IMG_H * SS], fill="#FFFFFF")
    d.rectangle([0, TITLE_H * SS, MARGIN * SS - 1, (TITLE_H + MAP_H) * SS], fill="#FFFFFF")
    d.rectangle([(MARGIN + MAP_W) * SS + 1, TITLE_H * SS, IMG_W * SS, (TITLE_H + MAP_H) * SS], fill="#FFFFFF")
    d.rectangle([x0, y0, x0 + MAP_W * SS, y0 + MAP_H * SS], outline="#111827", width=2 * SS)
    cv.text_px(MARGIN, 18, L["title"], 44, True)
    cv.text_px(MARGIN, 72, L["tagline"], 23, False, fill="#374151")
    info = "Playable area %d x %d m = %s m2 (%.2f x today)   |   north is up   |   6 pixels = 1 m" % (N["width"], N["height"], format(N["area"], ","), N["area_vs_today"])
    cv.text_px(IMG_W - MARGIN, 76, info, 21, True, anchor="ra")
    # compass
    cxp, cyp = MARGIN + MAP_W - 60, TITLE_H + 70
    d.polygon([(cxp * SS, (cyp - 40) * SS), ((cxp - 13) * SS, (cyp + 6) * SS), ((cxp + 13) * SS, (cyp + 6) * SS)], fill="#111827")
    cv.text_px(cxp, cyp + 26, "N", 24, True, anchor="mm")
    panel(cv, L, N)
    out = cv.save(path)
    return out


LABEL_HINTS = {
    "today": {"tree": (0,), "rideshop": (270, 315), "cocoa": (90,), "studio": (270,), "snowman": (180, 270), "sled": (0, 315), "delivery": (90,), "bakery": (90,),
              "fishing": (270, 180), "skating": (180,), "snowball": (270,), "Fire pit": (90,), "Gazebo + bell": (90,), "Playground": (180,), "Snowball forts": (180,), "Rink (r 5)": (180,)},
    "A": {"tree": (270,), "rideshop": (90,), "studio": (270,), "sled": (180, 90), "delivery": (270, 0), "fishing": (0, 90), "skating": (270, 0), "snowball": (90, 270), "snowman": (90,),
          "cocoa": (90, 0), "bakery": (0, 180), "weather": (0, 90), "post": (180,), "meadow": (270, 180), "santa1": (90,), "santa2": (270, 90), "santa3": (270,),
          "todaybox": (0,), "hill": (180,), "flyat": (0, 116), "Bird-feeder grove": (270,), "Lookout": (90,)},
    "B": {"tree": (0,), "rideshop": (0, 180), "studio": (0, 90), "snowman": (180,), "cocoa": (0,), "bakery": (180,), "delivery": (180, 90), "sled": (0, 270), "skating": (270, 90),
          "fishing": (90,), "snowball": (90, 0), "post": (180,), "guide": (0,), "weather": (90,), "meadow": (180,), "santa1": (0,), "santa2": (180,), "santa3": (0,), "hill": (270,), "flyat": (60, 86)},
    "C": {"tree": (0,), "rideshop": (270, 0), "bakery": (90, 0), "cocoa": (90, 180), "studio": (270, 180), "sled": (270,), "delivery": (90,), "snowball": (270,), "snowman": (90,),
          "fishing": (0, 270), "skating": (180, 270), "weather": (270,), "post": (90,), "meadow": (180, 270), "santa1": (180,), "santa2": (90,), "santa3": (180,), "hill": (90,), "flyat": (60, 92)},
}


def panel(cv, L, N):
    d = cv.d
    key = L["key"]
    top = TITLE_H + MAP_H + 22
    # ---------- legend (left)
    x, y = MARGIN, top
    cv.text_px(x, y, "LEGEND", 22, True)
    y += 40
    items = [
        ("lot", "House lot: yard (dashed), house with lot number, yellow porch faces the street"),
        ("bldg", "Game, shop or townsfolk building"),
        ("ent", "Door / game entrance (also a Map fast-travel pin)"),
        ("road", "Road for rides and wheelchairs (6.4 to 8 m wide)"),
        ("path", "Footpath, step-free (2.5 to 3.6 m)"),
        ("trail", "Ride trail (5 m), dashed centre line") if key != "today" else None,
        ("water", "Frozen lake or creek (ice is walkable, the creek is crossed at bridges)"),
        ("bridge", "Bridge (flat, railed)"),
        ("plaza", "Plaza paving; star on dark disc = the big tree"),
        ("tree", "Tree (dark = inside the map, pale = rim forest beyond the edge)"),
        ("lamp", "Street lamp"),
        ("ramp", "Ramp; triangle points the way you jump" + ("; dashed fan = 27 m landing area kept clear" if key != "today" else "")),
        ("secret", "Secret spot (numbered, listed in options.md)" if key != "today" else "Golden snowflake (3 fixed spots)"),
        ("santa", "Santa present zone (one present lands in each)" if key != "today" else "Santa drop spot (12 fixed candidates)"),
        ("pin", "Map screen pin position") if key == "today" else ("meadow", "Snowball Meadow: opt-in, roped, teacher can close it"),
        ("todaybox", "Grey dashes: today's town at the same scale; blue dots: flying edge") if key != "today" else None,
    ]
    for it in items:
        if not it:
            continue
        k, txt = it
        sx, sy = (x + 22) * SS, (y + 13) * SS
        if k == "lot":
            d.rectangle([sx - 20 * SS, sy - 12 * SS, sx + 20 * SS, sy + 12 * SS], fill=C["yard"], outline=C["yard_edge"], width=SS)
            d.rectangle([sx - 12 * SS, sy - 8 * SS, sx + 12 * SS, sy + 4 * SS], fill=C["house"])
            d.rectangle([sx - 6 * SS, sy + 4 * SS, sx + 6 * SS, sy + 9 * SS], fill=C["porch"])
        elif k == "bldg":
            d.rectangle([sx - 14 * SS, sy - 9 * SS, sx + 14 * SS, sy + 9 * SS], fill=C["bldg"])
        elif k == "ent":
            d.ellipse([sx - 11 * SS, sy - 11 * SS, sx + 11 * SS, sy + 11 * SS], fill=C["ent"], outline=C["ent_edge"], width=3 * SS)
            d.ellipse([sx - 4 * SS, sy - 4 * SS, sx + 4 * SS, sy + 4 * SS], fill=C["ent_edge"])
        elif k in ("road", "path", "trail"):
            w = {"road": 9, "path": 5, "trail": 7}[k]
            d.line([sx - 22 * SS, sy, sx + 22 * SS, sy], fill=C["road_edge"], width=(2 * w + 3) * SS)
            d.line([sx - 22 * SS, sy, sx + 22 * SS, sy], fill=C["road"] if k != "path" else "#EADBC0", width=2 * w * SS)
            if k == "trail":
                for q in (-20, -4, 12):
                    d.line([sx + q * SS, sy, sx + (q + 9) * SS, sy], fill=C["trail"], width=2 * SS)
            if k == "path":
                for q in range(-20, 21, 8):
                    d.line([sx + q * SS, sy, sx + (q + 3) * SS, sy], fill=C["path"], width=int(1.4 * SS))
        elif k == "water":
            d.rectangle([sx - 20 * SS, sy - 10 * SS, sx + 20 * SS, sy + 10 * SS], fill=C["water"], outline=C["water_edge"], width=2 * SS)
            for q in (-14, -2, 10):
                d.line([sx + q * SS, sy - 9 * SS, sx + (q + 9) * SS, sy + 9 * SS], fill="#FFFFFFB0", width=SS)
        elif k == "bridge":
            d.ellipse([sx - 11 * SS, sy - 11 * SS, sx + 11 * SS, sy + 11 * SS], fill=C["bridge"], outline="#2A1A0C", width=2 * SS)
            d.ellipse([sx - 5 * SS, sy - 5 * SS, sx + 5 * SS, sy + 5 * SS], fill="#D9BF94")
        elif k == "plaza":
            d.ellipse([sx - 20 * SS, sy - 12 * SS, sx - 2 * SS, sy + 12 * SS], fill=C["plaza"], outline=C["plaza_edge"], width=2 * SS)
            d.ellipse([sx + 2 * SS, sy - 10 * SS, sx + 22 * SS, sy + 10 * SS], fill="#14532D")
            d.polygon([((sx + 12 * SS) + math.sin(math.radians(a * 36)) * (8 if a % 2 == 0 else 3.4) * SS, sy - math.cos(math.radians(a * 36)) * (8 if a % 2 == 0 else 3.4) * SS) for a in range(10)], fill="#FFD400")
        elif k == "tree":
            d.ellipse([sx - 16 * SS, sy - 8 * SS, sx, sy + 8 * SS], fill=C["tree"], outline="#17382A", width=SS)
            d.ellipse([sx + 4 * SS, sy - 8 * SS, sx + 20 * SS, sy + 8 * SS], fill=C["tree_rim"])
        elif k == "lamp":
            d.ellipse([sx - 6 * SS, sy - 6 * SS, sx + 6 * SS, sy + 6 * SS], fill=C["lamp"], outline=C["lamp_edge"], width=int(1.4 * SS))
        elif k == "ramp":
            d.polygon([(sx + 14 * SS, sy), (sx - 10 * SS, sy - 11 * SS), (sx - 10 * SS, sy + 11 * SS)], fill=C["ramp"], outline=C["ramp_edge"])
        elif k == "secret":
            d.polygon([(sx, sy - 13 * SS), (sx + 13 * SS, sy), (sx, sy + 13 * SS), (sx - 13 * SS, sy)], fill=C["secret"])
            d.text((sx, sy), "7", font=font(13, True), fill="#FFFFFF", anchor="mm")
        elif k == "santa":
            if key == "today":
                d.line([sx - 8 * SS, sy - 8 * SS, sx + 8 * SS, sy + 8 * SS], fill=C["santa"], width=3 * SS)
                d.line([sx - 8 * SS, sy + 8 * SS, sx + 8 * SS, sy - 8 * SS], fill=C["santa"], width=3 * SS)
            else:
                for a in range(0, 360, 40):
                    d.arc([sx - 12 * SS, sy - 12 * SS, sx + 12 * SS, sy + 12 * SS], a, a + 24, fill=C["santa"], width=3 * SS)
        elif k == "pin":
            d.rectangle([sx - 8 * SS, sy - 8 * SS, sx + 8 * SS, sy + 8 * SS], outline="#0B5CAD", width=3 * SS)
        elif k == "meadow":
            d.rectangle([sx - 20 * SS, sy - 10 * SS, sx + 20 * SS, sy + 10 * SS], fill=C["meadow"], outline=C["meadow_edge"], width=2 * SS)
        elif k == "todaybox":
            for q in (-20, -4, 12):
                d.line([sx + q * SS, sy - 5 * SS, sx + (q + 10) * SS, sy - 5 * SS], fill=C["today"], width=2 * SS)
            for q in range(-20, 21, 7):
                d.line([sx + q * SS, sy + 6 * SS, sx + (q + 2) * SS, sy + 6 * SS], fill=C["fly"], width=2 * SS)
        cv.text_px(x + 56, y + 2, txt, 17)
        y += 35
    # ---------- scale and speeds (middle)
    x = MARGIN + 800
    y = top
    cv.text_px(x, y, "SCALE AND SPEEDS", 22, True)
    y += 46
    bar = 100 * PXM
    for k in range(4):
        d.rectangle([(x + k * bar / 4) * SS, y * SS, (x + (k + 1) * bar / 4) * SS, (y + 14) * SS], fill="#111827" if k % 2 == 0 else "#FFFFFF", outline="#111827", width=SS)
    for m in (0, 25, 50, 75, 100):
        cv.text_px(x + m * PXM, y + 20, "%d m" % m, 17, True, anchor="ma")
    y += 56
    cv.text_px(x, y, "Time to cover that 100 m (speeds from core/rides.js; walk = 5 m per second):", 16)
    y += 28
    for (rid, nm, mul) in RIDES:
        w = 250 / mul                       # shorter bar = less time
        cv.text_px(x, y - 2, "%s: %.1f m/s, 100 m in %.0f s" % (nm, WALK * mul, 100 / (WALK * mul)), 17)
        d.rectangle([(x + 370) * SS, y * SS, (x + 370 + w) * SS, (y + 16) * SS], fill="#4B5563")
        y += 25
    y += 14
    cv.text_px(x, y, "KEY NUMBERS", 22, True)
    y += 36
    c = N["counts"]
    lines = [
        "Playable area: %d x %d m, %s m2, %.2f x today" % (N["width"], N["height"], format(N["area"], ","), N["area_vs_today"]),
        ("Walk grid at 1 m cells: about %s cells (today 39,176)" % format(N["grid_cells"], ",")) if key != "today" else "Walk grid: 236 x 166 cells of 1 m = 39,176 cells",
        "House lots %d, other buildings %d, lamps %d" % (c["lot_houses"], c["other_buildings"], c["lamps"]),
        "Trees: %d inside + %d rim.  Ramps %d, bridges %d" % (c["trees_inside"], c["trees_rim"], c["ramps"], c["bridges"]),
        "Roads %s m, paths and trails %s m" % (format(N["road_m"], ","), format(N["path_m"], ",")),
        "Farthest standing point from the tree: %d m (%d s on foot)" % (N["farthest_from_tree"], round(N["farthest_from_tree"] / WALK)),
    ]
    if "santa_max_s" in N:
        lines.append("Santa: nearest present zone at most %d s on foot (average %d s)" % (N["santa_max_s"], N["santa_mean_s"]))
    lo, me = N["cost"]["low"], N["cost"]["medium"]
    if key != "today":
        lines.append("Estimated worst view, 10 houses + 11 avatars:")
        lines.append("   low tier %d draws / %sk triangles (budget 75 / 100k)" % (lo["worst_draws"]["draws"], round(lo["worst_tris"]["tris"] / 1000)))
        lines.append("   medium   %d draws / %sk triangles (budget 130 / 185k)" % (me["worst_draws"]["draws"], round(me["worst_tris"]["tris"] / 1000)))
    else:
        lines.append("Measured today (file 01): 179 draws / 224k triangles at spawn,")
        lines.append("   188 to 212 draws in far-corner views; 230 / 250k with 10 kids")
    for t in lines:
        cv.text_px(x, y, t, 17)
        y += 25
    # ---------- travel table (right)
    x = MARGIN + 1490
    y = top
    cv.text_px(x, y, "WALKING AND RIDING TIMES (shortest step-free route on the 1 m walk grid)", 22, True)
    y += 40
    cols = [x + 590] + [x + 590 + 62 + k * 104 for k in range(6)]
    cv.text_px(cols[0], y, "metres", 16, True, anchor="ra")
    for k, (rid, nm, mul) in enumerate(RIDES):
        cv.text_px(cols[k + 1] + 40, y + 1, nm, 14.5, True, anchor="ra")
    y += 26
    d.line([x * SS, y * SS, (x + 1238) * SS, y * SS], fill="#111827", width=SS)
    y += 5
    for k, (name, m) in enumerate(N["rows"]):
        if k % 2 == 0:
            d.rectangle([x * SS, (y - 2) * SS, (x + 1238) * SS, (y + 25) * SS], fill="#EEF2F7")
        nm = name if len(name) < 62 else name[:60] + ".."
        cv.text_px(x + 6, y, nm, 16.5, k < 2 or k == len(N["rows"]) - 1)
        cv.text_px(cols[0], y, "%d" % m, 16.5, anchor="ra")
        for q, (rid, rn, mul) in enumerate(RIDES):
            cv.text_px(cols[q + 1] + 40, y, fmt_s(m, mul), 16.5, anchor="ra")
        y += 27
    y += 6
    cv.text_px(x, y, "Reindeer times are ground speed; flying in a straight line is shorter still. Trees and small props are left out of the grid.", 14.5, fill="#4B5563")


def export(L, N):
    return dict(
        key=L["key"], title=L["title"], bound=dict(x0=L["bound"][0], x1=L["bound"][1], z0=L["bound"][2], z1=L["bound"][3], cornerRadius=L["bound"][4]),
        plaza=L["plaza"], tree=L["tree"],
        lots=[dict(lot=l["n"], x=round(l["x"], 2), z=round(l["z"], 2), ry=round(layouts.game_ry(l["fx"], l["fz"]), 3),
                   porch=[round(v, 2) for v in l["porch"]], gate=[round(v, 2) for v in l["gate"]]) for l in L["lots"]],
        places=[dict(id=p["id"], name=p["name"].replace("\n", " "), kind=p["kind"], door=[round(v, 1) for v in p["ent"]],
                     building=[round(v, 1) for v in p["b"]] if p.get("b") else None, district=p.get("district")) for p in L["places"]],
        features=[dict(name=f["name"], x=round(f["x"], 1), z=round(f["z"], 1)) for f in L["features"]],
        meadow=L.get("meadow"), ramps=[dict(n=r["n"], name=r["name"], x=r["x"], z=r["z"], headingDeg=round(r["hdg"], 1), sizedFor=r["ride"], targetM=r["target"]) for r in L["ramps"]],
        secrets=[dict(n=s["n"], name=s["name"], x=round(s["x"], 1), z=round(s["z"], 1), district=s["district"]) for s in L["secrets"]],
        santaZones=[dict(x=round(s[0], 1), z=round(s[1], 1), r=s[2]) for s in L["santa"]],
        bridges=[[round(v, 1) for v in bz] for bz in L["bridges"]], lamps=len(L["lamps"]), numbers=N)


def main():
    want = [a for a in sys.argv[1:]] or ["today", "A", "B", "C"]
    makers = {"today": layouts.today, "A": layouts.option_a, "B": layouts.option_b, "C": layouts.option_c}
    files = {"today": "today.png", "A": "option-A.png", "B": "option-B.png", "C": "option-C.png"}
    npath = os.path.join(OUT, "numbers.json")
    allN = json.load(open(npath)) if os.path.exists(npath) else {}
    for k in want:
        L = makers[k]()
        N, free = analyse(L)
        print("==", L["title"], "| area", N["area"], "x%.2f" % N["area_vs_today"], "| analysis", N["analysis_seconds"], "s")
        for r in N["rows"]:
            print("   %-70s %4d m  %s" % (r[0][:70], r[1], fmt_s(r[1], 1)))
        print("   counts", N["counts"], "roads", N["road_m"], "paths", N["path_m"], "bridges", L["bridges"])
        print("   santa", {q: N[q] for q in N if q.startswith("santa")})
        print("   ramp problems", N["ramp_problems"])
        print("   secret problems", N["secret_problems"], N["secrets_per_district"])
        print("   unreachable cells", N["unreachable_cells"], "pins", N["pins_min_m"], "m", N["pins_min_px"], "px")
        for tier in ("low", "medium"):
            cst = N["cost"][tier]
            print("   cost %-6s worst tris %s | worst draws %s | home %s | plaza %s" % (tier, cst["worst_tris"], cst["worst_draws"], (cst["home"]["draws"], cst["home"]["tris"]), (cst["plaza"]["draws"], cst["plaza"]["tris"])))
        render(L, N, os.path.join(OUT, files[k]))
        allN[k] = export(L, N)
    json.dump(allN, open(npath, "w"), indent=1)


if __name__ == "__main__":
    main()
