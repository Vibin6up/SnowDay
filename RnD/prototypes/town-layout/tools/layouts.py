"""The four town layouts as data: today's town (real coordinates read from js/core/town.js) and options A, B, C.

Every layout is a dict with the same keys so one renderer and one set of checks serve all four.
Coordinates: x = east, z = south, metres (1 game unit = 1 m), origin kept at the middle of the map.
"""
import math, random, re, os
from maplib import *

import os
TOWN_JS = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "snow-day", "js", "core", "town.js"))
HOUSE_W, HOUSE_D = 10.0, 6.0          # today's cabins are 9.4-10 wide and 5 deep; the collision box is 10.6 x 5.2


def facing_rot(fx, fz):
    """Rectangle rotation (degrees) whose local +z axis points along the facing vector."""
    return math.degrees(math.atan2(-fx, fz))


def game_ry(fx, fz):
    """Rotation value the game stores for a house: front faces (sin ry, cos ry) (town.js:67 houseWorld)."""
    return math.atan2(fx, fz)


def mk_lot(n, hx, hz, fx, fz, poly, setback_front=6.0, gate_d=None):
    """House centre, unit vector it faces, yard outline. Porch is on the front of the house, gate on the street edge."""
    porch = (hx + fx * (HOUSE_D / 2 + 1.6), hz + fz * (HOUSE_D / 2 + 1.6))
    gd = gate_d if gate_d is not None else 18.0
    gate = (hx + fx * gd, hz + fz * gd)
    return dict(n=n, x=hx, z=hz, fx=fx, fz=fz, poly=poly, porch=porch, gate=gate)


def wedge_poly(c, r0, r1, b0, b1, n=8):
    pts = [pol(r0, b0 + (b1 - b0) * k / n, c) for k in range(n + 1)]
    pts += [pol(r1, b1 - (b1 - b0) * k / n, c) for k in range(n + 1)]
    return pts


class RoadIndex:
    def __init__(self, roads):
        self.cells = {}
        for r in roads:
            for (x, z) in resample(r["pts"], 2.0):
                self.cells.setdefault((int(x // 12), int(z // 12)), []).append((x, z, r["w"] / 2))

    def clear(self, x, z, extra):
        cx, cz = int(x // 12), int(z // 12)
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for (rx, rz, hw) in self.cells.get((cx + a, cz + b), ()):
                    if math.hypot(x - rx, z - rz) < hw + extra:
                        return False
        return True


def finish(L, tree_zones, seed, rim=True, rim_step=7.0, lamp_road=18.0, lamp_path=30.0, auto_bridges=True):
    """Derive the things that follow from the hand-placed data: bridges, solids, lamps, trees."""
    rnd = random.Random(seed)
    L.setdefault("creeks", []); L.setdefault("lakes", []); L.setdefault("bridges", [])
    L.setdefault("features", []); L.setdefault("ramps", []); L.setdefault("secrets", []); L.setdefault("santa", [])
    # bridges wherever a road, path or trail crosses a creek outside the lakes
    if auto_bridges:
        for r in L["roads"]:
            rp = resample(r["pts"], 1.0)
            for ck in L["creeks"]:
                hit = None
                for (x, z) in rp:
                    if dist_poly(x, z, ck) < 0.8 and not in_water(x, z, L):
                        hit = (x, z)
                        if all(math.hypot(x - bx, z - bz) > 8 for bx, bz in L["bridges"]):
                            L["bridges"].append(hit)
    # solids for the walk grid
    S = []
    for lot in L["lots"]:
        S.append(("rect", lot["x"], lot["z"], HOUSE_W, HOUSE_D, facing_rot(lot["fx"], lot["fz"])))
    for p in L["places"]:
        if p.get("b"):
            S.append(("rect",) + tuple(p["b"]))
    for f in L["features"]:
        if f.get("solid"):
            S.append(("circ", f["x"], f["z"], f["solid"]))
    if L.get("tree"):
        S.append(("circ", L["tree"][0], L["tree"][1], 2.75))
    L["solids"] = S + L.get("extra_solids", [])
    ri = RoadIndex(L["roads"])
    # lamps: alternate sides along roads, sparser on footpaths, none on the adventure trails
    lamps = list(L.get("lamps", []))
    if not lamps:
        for r in L["roads"]:
            step = lamp_road if r["kind"] == "road" else (lamp_path if r["kind"] == "path" else 0)
            if not step:
                continue
            rp = resample(r["pts"], step)
            for k in range(1, len(rp)):
                ax, az = rp[k - 1]; bx, bz = rp[min(k + 1, len(rp) - 1)]
                tx, tz = bx - ax, bz - az
                tl = math.hypot(tx, tz) or 1
                both = "class street" in r.get("name", "")
                for side in ((1, -1) if k % 2 else (-1, 1)):
                    x = rp[k][0] - tz / tl * side * (r["w"] / 2 + 1.4)
                    z = rp[k][1] + tx / tl * side * (r["w"] / 2 + 1.4)
                    if not ri.clear(x, z, 0.9) or not in_bound(x, z, L["bound"], L.get("hill"), 2):
                        continue
                    if any(math.hypot(x - lx, z - lz) < 10 for lx, lz in lamps):
                        continue
                    if any(in_poly(x, z, lot["poly"]) for lot in L["lots"]) or in_water(x, z, L):
                        continue
                    if any(s_[0] == "rect" and in_rect(x, z, s_[1], s_[2], s_[3], s_[4], s_[5], 1.5) for s_ in L["solids"]):
                        continue
                    lamps.append((round(x, 1), round(z, 1)))
                    if not both:
                        break
    L["lamps"] = lamps

    def ok_tree(x, z, margin_in):
        if not ri.clear(x, z, 3.6):
            return False
        if in_water(x, z, L):
            return False
        for w in L["lakes"]:
            if w[0] == "ellipse" and ((x - w[1]) / (w[3] + 3)) ** 2 + ((z - w[2]) / (w[4] + 3)) ** 2 <= 1:
                return False
            if w[0] == "poly" and dist_poly(x, z, w[1] + [w[1][0]]) < 3:
                return False
        for ck in L["creeks"]:
            if dist_poly(x, z, ck) < 3.2:
                return False
        pz = L["plaza"]
        if "c" in pz and math.hypot(x - pz["c"][0], z - pz["c"][1]) < pz.get("green", pz["r"]) + 1:
            return False
        if "rect" in pz and in_rect(x, z, *pz["rect"], 0, 2):
            return False
        for g in L.get("greens", []):
            if math.hypot(x - g[0], z - g[1]) < g[2] + 1:
                return False
        for lot in L["lots"]:
            if in_poly(x, z, lot["poly"]) or math.hypot(x - lot["x"], z - lot["z"]) < 9:
                return False
        for s in L["solids"]:
            if s[0] == "rect" and in_rect(x, z, s[1], s[2], s[3], s[4], s[5], 4.5):
                return False
            if s[0] == "circ" and math.hypot(x - s[1], z - s[2]) < s[3] + 4:
                return False
        for p in L["places"]:
            if math.hypot(x - p["ent"][0], z - p["ent"][1]) < 8:
                return False
        for f in L["features"]:
            if math.hypot(x - f["x"], z - f["z"]) < f.get("r", 4) + 2.5:
                return False
        for rm in L["ramps"]:
            hx, hz = bearing_vec(rm["hdg"])
            dx, dz = x - rm["x"], z - rm["z"]
            along, lat = dx * hx + dz * hz, abs(-dx * hz + dz * hx)
            if -8 < along < 34 and lat < 6 + max(0, along) * 0.75:
                return False
        for s in L["secrets"]:
            if math.hypot(x - s["x"], z - s["z"]) < 4:
                return False
        for (sx, sz, sr) in L["santa"]:
            if math.hypot(x - sx, z - sz) < sr + 1:
                return False
        if L.get("meadow") and in_rect(x, z, *L["meadow"], 3):
            return False
        for kx, kz, kr in L.get("keep_clear", []):
            if math.hypot(x - kx, z - kz) < kr:
                return False
        return True

    trees = list(L.get("trees", []))
    b, hill = L["bound"], L.get("hill")
    for (test, spacing) in tree_zones:
        x = b[0]
        while x < b[1]:
            z = b[2]
            while z < b[3]:
                tx, tz = x + rnd.uniform(-0.38, 0.38) * spacing, z + rnd.uniform(-0.38, 0.38) * spacing
                if in_bound(tx, tz, b, hill, 3.5) and test(tx, tz) and ok_tree(tx, tz, 3.5):
                    if all(math.hypot(tx - ox, tz - oz) > 3.2 for ox, oz in trees[-60:]):
                        trees.append((round(tx, 1), round(tz, 1)))
                z += spacing
            x += spacing
    L["trees"] = trees
    rimt = list(L.get("rim_trees", []))
    if rim:
        outer = bound_poly(b, -9.0, 10)
        outer.append(outer[0])
        for (x, z) in resample(outer, rim_step):
            for k in range(2):
                tx, tz = x + rnd.uniform(-3.5, 3.5), z + rnd.uniform(-3.5, 3.5)
                if not in_bound(tx, tz, b, None, -3.0) and (not hill or math.hypot(tx - hill[0], tz - hill[1]) > hill[2] + 5):
                    if WX0 + 3 < tx < WX1 - 3 and WZ0 + 3 < tz < WZ1 - 3:
                        rimt.append((round(tx, 1), round(tz, 1)))
    L["rim_trees"] = rimt
    return L


def cost_objects(L):
    """Flat object list for the cost model: (kind, x, z, district tag)."""
    o = []
    for t in L["trees"]:
        o.append(("tree", t[0], t[1], ""))
    for t in L["rim_trees"] + L.get("hat_trees", []):
        o.append(("rim", t[0], t[1], ""))
    for lp in L["lamps"]:
        o.append(("lamp", lp[0], lp[1], ""))
    for lot in L["lots"]:
        o.append(("house", lot["x"], lot["z"], "homes"))
    for p in L["places"]:
        if p.get("b"):
            o.append(("bldg", p["b"][0], p["b"][1], p.get("district", p["id"])))
        if p["kind"] in ("game", "shop"):
            o.append(("ent", p["ent"][0], p["ent"][1], p.get("district", p["id"])))
    for f in L["features"]:
        o.append(("bldg" if f.get("big") else "prop", f["x"], f["z"], f.get("district", "")))
        for k in range(f.get("props", 0)):
            a = k * 2.4
            o.append(("prop", f["x"] + math.cos(a) * (2 + k % 3), f["z"] + math.sin(a) * (2 + k % 3), ""))
    for rm in L["ramps"]:
        o.append(("prop", rm["x"], rm["z"], ""))
    for bx, bz in L["bridges"]:
        o.append(("prop", bx, bz, ""))
    for s in L["secrets"]:
        o.append(("prop", s["x"], s["z"], ""))
    for lot in L["lots"]:                      # mailbox, gate lamp, fence run: instanced or merged, counted as two props
        o.append(("prop", lot["gate"][0], lot["gate"][1], ""))
        o.append(("prop", lot["gate"][0] + 2, lot["gate"][1] + 2, ""))
    if L.get("tree"):
        o.append(("hero", L["tree"][0], L["tree"][1], "plaza"))
    return o


# =============================================================================================== TODAY
def today():
    src = open(TOWN_JS).read().split("\n")
    num = r"-?\d+(?:\.\d+)?"
    HOME = (0, -51.5)
    HOUSES = [(0, -51.5, 0), (-27.0, -56.2, 0.16), (-53.5, -45.2, 0.26), (-79.5, -39.5, 0.42), (27.5, -47.2, -0.18),
              (54.0, -54.8, -0.25), (78.5, -40.5, -0.44), (-75.0, 55.2, math.pi - 0.28), (76.5, 56.8, math.pi + 0.18)]   # town.js:82-92
    ROAD_CURVES = [                                                                                                     # town.js:115-122
        ("Maple Crescent (north road)", [(-82, -20), (-56, -27), (-26, -31), (0, -31.5), (26, -31), (56, -27), (82, -20)]),
        ("West Scenic Loop", [(-58, -26), (-45, -17), (-40, -4), (-45, 14), (-49, 32), (-60, 39), (-74, 44)]),
        ("East Valley Curve", [(58, -26), (76, -18), (80, -4), (76, 12), (72, 28), (74, 43)]),
        ("South Riverbend", [(-49, 32), (-34, 37), (-18, 37), (-4, 28), (14, 24), (27, 27)]),
        ("Central connector", [(0, -31.5), (2.5, -15), (4, 4), (1.5, 19), (-4, 28)]),
        ("East connector", [(14, -4), (28, -2), (48, -6), (79, -4)])]
    roads = [dict(pts=catmull(p, 16), w=6.4, kind="road", name=n) for n, p in ROAD_CURVES]
    lots = []
    for i, (hx, hz, ry) in enumerate(HOUSES):
        fx, fz = math.sin(ry), math.cos(ry)
        fz_d = 13.5 if i == 0 else (10.6 if hz > -49 else 13.2) if i < 7 else 7.9        # town.js:1028 fence distance
        span = 1.8 + [5.6, 5.2, 5.6, 4.9, 5.5, 5.2, 5.4, 5.4, 5.6][i]
        tx, tz = fz, -fx
        poly = [(hx - tx * span - fx * 1.0, hz - tz * span - fz * 1.0), (hx + tx * span - fx * 1.0, hz + tz * span - fz * 1.0),
                (hx + tx * span + fx * fz_d, hz + tz * span + fz * fz_d), (hx - tx * span + fx * fz_d, hz - tz * span + fz * fz_d)]
        lot = mk_lot(i, hx, hz, fx, fz, poly, gate_d=fz_d)
        lot["porch"] = (hx + fx * 5.8, hz + fz * 5.8)
        lots.append(lot)
    # footpaths (town.js:446-472): door paths to the north road, then the named links
    paths = []
    north = roads[0]["pts"]
    for i, lot in enumerate(lots):
        step = lot["porch"]
        if i < 7:
            best = min(north, key=lambda p: math.hypot(p[0] - step[0], p[1] - step[1]))
            paths.append(dict(pts=[step, best], w=3.0 if i == 0 else 2.5, kind="path"))
        else:
            paths.append(dict(pts=[step, (lot["x"] + lot["fx"] * 12.2, lot["z"] + lot["fz"] * 12.2)], w=2.5, kind="path"))
    for (a, b, c, d, w) in [(-24.6, 0.4, -10.0, 2.5, 3.6), (-24.6, 0.4, -40.0, -4.0, 3.2), (-50.0, -3.0, -40.0, -4.0, 2.8),
                            (-45.0, 14.0, -64.0, 11.0, 3.0), (-64.0, 11.0, -76.0, 6.0, 3.0), (-48.0, 32.5, -48.0, 44.0, 3.4),
                            (-18.0, 37.0, -18.0, 47.0, 3.0), (-5.0, 28.5, -6.0, 35.5, 3.0), (27.0, 27.0, 31.6, 29.8, 3.0),
                            (36.4, 36.2, 46.5, 42.5, 3.0), (79.5, -10.5, 91.0, -14.0, 5.2), (76.0, 12.0, 86.0, 12.0, 3.0),
                            (72.5, 30.5, 84.5, 34.0, 3.0)]:
        paths.append(dict(pts=[(a, b), (c, d)], w=w, kind="path"))
    P = lambda id, name, ent, b=None, kind="game", **kw: dict(id=id, name=name, ent=ent, b=b, kind=kind, **kw)
    places = [                                                                                     # town.js:50-62 and the building blocks
        P("rideshop", "Lodge (shop)", (-24.6, 0.4), (-28, -8, 17.2, 12.4, -21.8), "shop"),
        P("snowball", "Snowball", (-48, 36)),
        P("snowman", "Snowman", (-76, 6), (-88, 0.5, 6.4, 4.8, -17.2)),
        P("sled", "Sled Hill", (88, -14), (95, -24, 5.0, 4.4, -14.3)),
        P("fishing", "Ice Fishing", (44, 41), (63, 53, 3.6, 3.6, 0)),
        P("cocoa", "Hot Cocoa", (33, 4), (37, 4.5, 3.7, 5.3, 0)),
        P("skating", "Skating", (-18, 40)),
        P("studio", "Beat Studio", (-50, -3), (-56, -8, 4.4, 3.4, -31.5)),
        P("delivery", "Delivery Rally", (84, 12)),
        P("bakery", "Cookie Bakery", (82, 34), (88.5, 34, 4.6, 5.6, 0))]
    feats = [dict(name="Fire pit", x=16.5, z=6.5, r=1.5, solid=1.45, props=3),
             dict(name="Gazebo + bell", x=-6, z=36, r=3, solid=2.9),
             dict(name="Playground", x=-66, z=12, r=4, solid=2.5),
             dict(name="Snowball forts", x=-48, z=48, r=7),
             dict(name="Rink (r 5)", x=-18, z=50, r=5)]
    creek = catmull([(4, 72), (13, 59), (23, 45), (30, 36), (34, 33), (39, 29), (46, 28), (53, 35), (56, 48)], 12)   # town.js:45
    # ramps: rampOnCurve(curve, u, lateral) (town.js:142-154)
    ramps = []
    for k, (ci, u, lat) in enumerate([(0, 0.36, 1.45), (0, 0.61, 1.45), (1, 0.60, 1.35), (2, 0.28, -1.35), (2, 0.84, 1.35), (3, 0.88, -1.25), (5, 0.90, 0)]):
        pts = catmull(ROAD_CURVES[ci][1], 60)
        tot = poly_len(pts)
        acc, target = 0.0, u * tot
        for i in range(len(pts) - 1):
            seg = math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
            if acc + seg >= target:
                f = (target - acc) / seg
                px, pz = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f
                tx, tz = (pts[i + 1][0] - pts[i][0]) / seg, (pts[i + 1][1] - pts[i][1]) / seg
                break
            acc += seg
        x, z = px - tz * lat, pz + tx * lat
        hdg = math.degrees(math.atan2(tx, -tz)) % 360
        ramps.append(dict(n=k + 1, name="Ramp %d" % (k + 1) + (" (Big Air)" if k == 6 else ""), x=round(x, 1), z=round(z, 1), hdg=hdg, ride="any", target=0))
    secrets = [dict(n=1, x=-90.0, z=-24.0, name="Golden snowflake 1", district="west"),               # town.js:4562
               dict(n=2, x=86.0, z=44.0, name="Golden snowflake 2", district="east"),
               dict(n=3, x=-38.0, z=60.0, name="Golden snowflake 3", district="south")]
    # tree lists are found by their marker comments, not by line number (the file is still being edited)
    va = next(i for i, l in enumerate(src) if "trees inside the village" in l)
    vb = next(i for i in range(va, len(src)) if "trees.push(t)" in src[i])
    fa = next(i for i, l in enumerate(src) if "[[98, 22, 1.35]" in l)
    fb = next(i for i in range(fa, len(src)) if "far.push(p)" in src[i])
    village = [tuple(map(float, m)) for m in re.findall(r"\[(%s), (%s), %s, \d\]" % (num, num, num), "\n".join(src[va:vb + 1]))]
    far = [tuple(map(float, m)) for m in re.findall(r"\[(%s), (%s), %s\]" % (num, num, num), "\n".join(src[fa:fb + 1]))]
    assert len(village) == 50 and len(far) == 44, (len(village), len(far))
    lamps = [(-68.0, -19.5), (-28.5, -26.8), (-12, -27.2), (12, -27.2), (26.5, -26.8), (62.0, -19.0), (-10.5, -6.8), (19.8, -6.8),
             (-8.5, 12.5), (17.0, 12.5), (-36.0, -4.0), (-40.0, 3.8), (86.5, -2.5), (70.5, 11.5), (-34.0, 32.5), (-14.0, 32.5), (2.5, 17.5)]   # town.js:93-98
    santa_spots = [(4, 18), (0, -18), (-34, -28), (34, -28), (-48, 26), (48, 26), (-26, 36), (20, 22), (-70, 24), (74, 2), (44, 38), (-16, -6)]   # town.js:108-112
    L = dict(key="today", title="TODAY: the town as built", tagline="224 x 156 m playable area. Nine house lots, one of them the child's.",
             bound=TODAY_BOUND, hill=(126, -14, 28), plaza=dict(rect=(4, 3.5, 34, 32)), tree=(4, 4),
             roads=roads + paths, lakes=[("ellipse", 56, 48, 10.5, 10.5)], creeks=[creek], bridges=[(34, 33)],
             lots=lots, places=places, features=feats, ramps=ramps, secrets=secrets, santa=[],
             santa_spots=santa_spots, lamps=lamps, trees=village, rim_trees=[t for t in far],
             map_pins={"home": (0, -45.5), "snowball": (-51, 51), "snowman": (-86, 5.5), "sled": (90, -18), "fishing": (47, 52),
                       "cocoa": (37, 4.5), "skating": (-18, 52), "studio": (-56, -12), "delivery": (88, 11), "bakery": (82, 36), "rideshop": (-25, -2.5)},
             extra_solids=[("rect", -53.6, 48, 1.8, 8.8, 0), ("rect", -42.4, 48, 1.8, 8.8, 0)])
    # perimeter pines made by edge() with the game's seeded random (town.js:1406-1419): same rule, positions approximate
    rnd = random.Random(11)
    b = TODAY_BOUND
    edge_pts = []
    x = b[0] + b[4]
    while x <= b[1] - b[4]:
        edge_pts += [(x, b[2], 0, -1), (x + 3.2, b[3], 0, 1)]; x += 10.5
    z = b[2] + b[4]
    while z <= b[3] - b[4]:
        edge_pts += [(b[0], z, -1, 0), (b[1], z + 3, 1, 0)]; z += 10.5
    for (x, z, nx, nz) in edge_pts:
        if math.hypot(x - 126, z + 14) < 34 or rnd.random() > 0.76:
            continue
        d = 5.8 + rnd.random() * 5.2
        L["rim_trees"].append((x + nx * d + rnd.uniform(-1.6, 1.6), z + nz * d + rnd.uniform(-1.6, 1.6)))
        if rnd.random() < 0.55:
            L["rim_trees"].append((x + nx * d + rnd.uniform(-2.8, 2.8), z + nz * d + rnd.uniform(-2.8, 2.8)))
    finish(L, [], 1, rim=False, auto_bridges=False)
    return L


# =============================================================================================== OPTION A: STAR WREATH
def option_a():
    c0 = (0.0, 0.0)
    bound = (-160, 160, -128, 128, 70)
    SPOKES = [0, 72, 144, 216, 288]
    NOOKS = [36, 108, 180, 252, 324]
    node_r = {0: 84, 72: 96, 144: 92, 216: 92, 288: 96}
    roads = []
    ring = [pol(30, a) for a in range(0, 361, 6)]
    roads.append(dict(pts=ring, w=8, kind="road", name="Wreath Circle (the class street)"))
    spoke_end = {0: 96, 72: 133, 144: 92, 216: 106, 288: 119}
    for a in SPOKES:
        roads.append(dict(pts=[pol(16, a), pol(34, a), pol(spoke_end[a], a)], w=7, kind="road", name="spoke %d" % a))
    for a in NOOKS:
        roads.append(dict(pts=[pol(34, a), pol(100, a)], w=3.6, kind="path", name="nook lane %d" % a))
    loop_r = {0: 84, 36: 100, 72: 96, 108: 104, 144: 92, 180: 100, 216: 92, 252: 104, 288: 96, 324: 100}
    loop = catmull([pol(loop_r[a], a) for a in range(0, 360, 36)], 16, closed=True)
    roads.append(dict(pts=loop, w=5, kind="trail", name="Loop Trail"))
    # short links from district hubs to doors
    links = [[pol(96, 72), (96, -52)], [pol(92, 144), (74, 83)], [pol(92, 144), (96, 75)], [pol(92, 216), (-64, 90)],
             [(-28, 92.5), (-28, 96)], [pol(96, 288), (-97, -47)], [pol(84, 0), (-30, -91)], [(30, 92), (44, 111)],
             [pol(92, 216), (-86, 78)]]
    for p in links:
        roads.append(dict(pts=p, w=3.6, kind="path"))
    lots = []
    # five pairs: each pair shares a 3.6 m nook lane, pairs are separated by the 7 m spoke roads
    for i in range(10):
        b = 72 * (i // 2) + (20 if i % 2 == 0 else 52)
        hx, hz = pol(51, b)
        fx, fz = bearing_vec(b + 180)
        lots.append(mk_lot(i, hx, hz, fx, fz, wedge_poly(c0, 36.2, 61, b - 12.5, b + 12.5), gate_d=14.8))
    P = lambda id, name, ent, b=None, kind="game", **kw: dict(id=id, name=name, ent=ent, b=b, kind=kind, **kw)
    places = [
        P("rideshop", "Lodge (shops)", (0, -97), (0, -108, 20, 13, 0), "shop", district="north"),
        P("studio", "Beat Studio", (-30, -91), (-36, -100, 8, 6, -20), district="north"),
        P("sled", "Sled Hill", pol(134, 72), (126, -58, 6, 5, 20), district="north-east"),
        P("delivery", "Delivery Rally", (96, -52), (99, -64, 10, 7, 0), district="north-east"),
        P("fishing", "Ice Fishing", (96, 75), (106, 88, 4, 4, 0), district="south-east"),
        P("skating", "Skating", (74, 83), (65, 80, 6, 4, 15), district="south-east"),
        P("snowball", "Snowball", (-64, 90), (-66, 105, 16, 9, 0), district="south-west"),
        P("snowman", "Snowman", (-28, 96), (-25, 107, 8, 6, 0), district="south-west"),
        P("cocoa", "Hot Cocoa", (-97, -47), (-101, -58, 6, 5, 0), district="north-west"),
        P("bakery", "Cookie Bakery", pol(121, 288), pol(133, 288) + (9, 7, 18), district="north-west"),
        P("weather", "future: Weather Station", (40, -100), None, "future", district="north"),
        P("post", "future: Snow Post Office", (-128, -18), None, "future", district="north-west")]
    feats = [dict(name="Sleigh Stop", x=5.5, z=-21, r=3, solid=1.6, props=2),
             dict(name="Fire ring", x=pol(21, 160)[0], z=pol(21, 160)[1], r=2.5, solid=1.4, props=4),
             dict(name="Bandstand + bell", x=pol(21, 200)[0], z=pol(21, 200)[1], r=3, solid=2.6, props=1),
             dict(name="Lookout", x=pol(80, 36)[0], z=pol(80, 36)[1] + 5, r=3, solid=1.2, props=1),
             dict(name="Snow maze", x=pol(80, 108)[0] + 5, z=pol(80, 108)[1] + 4, r=5, props=3),
             dict(name="Wishing well", x=5.5, z=68, r=2, solid=1.2),
             dict(name="Playground", x=pol(80, 252)[0] - 2, z=pol(80, 252)[1] - 8, r=5, solid=2.2, props=3),
             dict(name="Bird-feeder grove", x=pol(80, 324)[0] - 5, z=pol(80, 324)[1] + 4, r=3, props=2),
             dict(name="Lift tower", x=143, z=-49, r=2, solid=1.2)]
    creek = catmull([(-162, 22), (-138, 30), (-114, 44), (-90, 52), (-64, 57), (-41.4, 58.0), (-20, 72), (0, 82), (22, 91), (42, 99), (58, 102)], 14)
    ramps = [dict(n=1, name="Bunny Bump", x=-99.5, z=-10, hdg=186, ride="skates", target=8),
             dict(n=2, name="Ski Kicker", x=99.5, z=-10, hdg=174, ride="skis", target=11),
             dict(n=3, name="Board Table", x=95, z=38, hdg=216, ride="snowboard", target=15),
             dict(n=4, name="Big Air", x=124, z=-8, hdg=165, ride="snowmobile", target=21),
             dict(n=5, name="Creek Leap", x=-128, z=14, hdg=198, ride="any", target=6),
             dict(n=6, name="Lake Launch", x=46, z=112, hdg=80, ride="any", target=12),
             dict(n=7, name="Sky Ramp", x=-60, z=-84, hdg=276, ride="reindeer", target=0),
             dict(n=8, name="Twin Rollers", x=58, z=-85, hdg=80, ride="any", target=5)]
    sec = [("Star stone under the big tree", pol(8, 95), "plaza"), ("Humming lamp on Wreath Circle", pol(23.5, 108), "homes ring"),
           ("The class snowman's lost button", pol(21, 262), "homes ring"), ("Sleigh Stop bell", (9.5, -22), "plaza"),
           ("Lookout telescope", (pol(80, 36)[0] + 4, pol(80, 36)[1] + 2), "pine belt"), ("Middle of the snow maze", (pol(80, 108)[0] + 5, pol(80, 108)[1] + 4), "pine belt"),
           ("Wishing well coin", (9, 70), "pine belt"), ("Buried sled at the playground", (pol(86, 252)[0] - 4, pol(86, 252)[1] - 12), "pine belt"),
           ("Bird feeder to fill", (pol(80, 324)[0] - 9, pol(80, 324)[1] + 4), "pine belt"),
           ("Owl in the hollow pine", (-20, -118), "north"), ("Weather vane behind the Lodge", (20, -119), "north"), ("Music stones", (-48, -92), "north"),
           ("Fox den at the hill foot", (137, -22), "north-east"), ("Old sled in the drift", (112, -78), "north-east"), ("Paw prints by the garage", (84, -64), "north-east"),
           ("Frozen waterfall", (52, 106), "south-east"), ("Singing ice hole", (112, 100), "south-east"), ("Lantern rock", (126, 82), "south-east"),
           ("Snowman family", (-8, 112), "south-west"), ("Snow-angel field", (-84, 104), "south-west"), ("Lost mitten by the bridge", (-47, 64), "south-west"),
           ("End of the cookie-crumb trail", (-142, -30), "north-west"), ("Tower of cocoa cups", (-110, -72), "north-west"), ("Tiny door in the big pine", (-124, -4), "north-west"),
           ("Rabbit village", (-146, 36), "west woods")]
    secrets = [dict(n=k + 1, x=p[0], z=p[1], name=n, district=d) for k, (n, p, d) in enumerate(sec)]
    L = dict(key="A", title="OPTION A: STAR WREATH", tagline="Ten homes in a ring round the tree, in five pairs; five lit roads lead out like a star to five play districts.",
             bound=bound, hill=(176, -58, 36), plaza=dict(c=c0, r=16, green=26), tree=c0, roads=roads,
             lakes=[("ellipse", 96, 94, 24, 17), ("ellipse", 67, 102, 11, 8)], creeks=[creek],
             lots=lots, places=places, features=feats, meadow=(-101, 82, 28, 18, 0), ramps=ramps, secrets=secrets,
             santa=[pol(76, 330) + (9,), (76, 8, 9), pol(76, 240) + (9,)],
             districts=["plaza", "homes ring", "pine belt", "north", "north-east", "south-east", "south-west", "north-west", "west woods"])
    belt = lambda x, z: 63 < math.hypot(x, z) < 79
    outer = lambda x, z: math.hypot(x, z) >= 79
    finish(L, [(belt, 5.2), (outer, 10.5)], 21)
    return L


# =============================================================================================== OPTION B: LANTERN STREET
def option_b():
    bound = (-195, 195, -98, 98, 44)
    street = catmull([(-166, -36), (-120, -30), (-72, -32), (-26, -30), (0, -30), (26, -30), (72, -32), (120, -30), (164, -36)], 20)
    pc = (0.0, -30.0)

    def at_x(x):
        k = min(range(1, len(street) - 1), key=lambda i: abs(street[i][0] - x))
        tx, tz = street[k + 1][0] - street[k - 1][0], street[k + 1][1] - street[k - 1][1]
        tl = math.hypot(tx, tz)
        return street[k], (tx / tl, tz / tl)

    roads = [dict(pts=street, w=8, kind="road", name="Lantern Street (the class street)")]
    roads.append(dict(pts=[pol(15, a, pc) for a in range(0, 361, 8)], w=6, kind="road", name="round the tree"))
    lots = []
    order = [(-98, -1), (-74, -1), (-50, -1), (62, -1), (86, -1), (98, 1), (74, 1), (50, 1), (-62, 1), (-86, 1)]   # (x, side): -1 north, +1 south
    for i, (x, side) in enumerate(order):
        p, t = at_x(x)
        nx, nz = (t[1], -t[0]) if side < 0 else (-t[1], t[0])      # points away from the street on that side
        if (nz > 0) != (side > 0):
            nx, nz = -nx, -nz
        hx, hz = p[0] + nx * 20, p[1] + nz * 20
        fx, fz = -nx, -nz
        poly = [(p[0] + nx * a + t[0] * b, p[1] + nz * a + t[1] * b) for a, b in ((6.2, -11), (6.2, 11), (32, 11), (32, -11))]
        lots.append(mk_lot(i, hx, hz, fx, fz, poly, gate_d=15))
    P = lambda id, name, ent, b=None, kind="game", **kw: dict(id=id, name=name, ent=ent, b=b, kind=kind, **kw)
    places = [
        P("rideshop", "Lodge (shops)", (-167, -37), (-180, -40, 13, 20, 0), "shop", district="lodge end"),
        P("studio", "Beat Studio", (-138, -36.5), (-138, -49, 8, 6, 0), district="lodge end"),
        P("snowman", "Snowman", (-140, -23.5), (-140, -10, 8, 6, 0), district="lodge end"),
        P("cocoa", "Hot Cocoa", (136, -36), (136, -47, 6, 5, 0), district="hill end"),
        P("bakery", "Cookie Bakery", (140, -23), (140, -10, 9, 7, 0), district="hill end"),
        P("delivery", "Delivery Rally", (168, -26), (178, -14, 10, 7, 0), district="hill end"),
        P("sled", "Sled Hill", (171, -42), (164, -56, 6, 5, 0), district="hill end"),
        P("skating", "Skating", (0, 79), (0, 90, 9, 5, 0), district="south shore"),
        P("fishing", "Ice Fishing", (100, 68), (84, 60, 4, 4, 0), district="south shore"),
        P("snowball", "Snowball", (-118, 66), (-134, 76, 16, 9, -25), district="south shore"),
        P("post", "Mail carrier's cottage\n(future Snow Post Office)", (-38, -21), (-38, -10, 9, 6, 0), "future", district="homes"),
        P("guide", "Guide's cottage", (38, -39), (38, -50, 9, 6, 0), "future", district="homes"),
        P("weather", "future: Weather Station", (40, -66), None, "future", district="back woods")]
    lake = catmull([(-114, 34), (-100, 18), (-70, 13), (-36, 14), (-14, 12), (14, 12), (36, 14), (70, 13), (100, 18), (114, 34),
                    (108, 54), (84, 68), (50, 74), (16, 72), (-16, 72), (-50, 74), (-84, 68), (-108, 54)], 10, closed=True)[:-1]
    loop = catmull([(-124, 36), (-112, 12), (-70, 6), (-30, 6), (0, 4.5), (30, 6), (70, 6), (112, 12), (124, 36), (116, 62),
                    (88, 77), (50, 82), (0, 80), (-50, 82), (-88, 77), (-116, 62)], 12, closed=True)
    roads.append(dict(pts=loop, w=5, kind="trail", name="Lake Loop"))
    woods = catmull([(-166, -54), (-144, -74), (-116, -79), (-60, -78), (0, -78.5), (60, -78), (116, -79), (144, -74), (163, -55)], 14)
    roads.append(dict(pts=woods, w=5, kind="trail", name="Back Woods Trail"))
    for p in ([(-116, -79), (-116, -29), (-116, 10)], [(116, -79), (116, -29), (116, 10)], [(0, -54), (0, -78.5)],
              [(0, -6), (0, 21)], [(-138, -36.5), (-138, -30)], [(-140, -23.5), (-140, -30)], [(136, -36), (136, -30)], [(140, -23), (140, -30)],
              [(-116, 62), (-118, 66)], [(-124, 36), (-142, 40)]):
        roads.append(dict(pts=p, w=3.6 if abs(p[0][0]) != 116 else 5, kind="path"))
    feats = [dict(name="Sleigh Stop", x=-27, z=-43, r=3, solid=1.6, props=2),
             dict(name="Fire ring", x=13, z=-15, r=2.5, solid=1.4, props=4),
             dict(name="Bandstand + bell", x=-16, z=-13, r=3, solid=2.6, props=1),
             dict(name="Tree Pier", x=0, z=17, r=3, props=2),
             dict(name="Lantern Island", x=22, z=46, r=9, props=3),
             dict(name="Star Lookout", x=-6, z=-90, r=3, solid=1.2, props=1),
             dict(name="Playground", x=-158, z=-66, r=5, solid=2.2, props=3),
             dict(name="Lift tower", x=186, z=-58, r=2, solid=1.2)]
    creek_w = catmull([(-197, 10), (-172, 6), (-148, 12), (-128, 24), (-112, 34)], 12)
    creek_e = catmull([(112, 36), (130, 27), (150, 30), (174, 24), (197, 28)], 12)
    ramps = [dict(n=1, name="Bunny Bump", x=-141, z=-75.5, hdg=104, ride="skates", target=8),
             dict(n=2, name="Ski Kicker", x=14, z=-78.5, hdg=89, ride="skis", target=11),
             dict(n=3, name="Board Table", x=100, z=-79, hdg=92, ride="snowboard", target=15),
             dict(n=4, name="Big Air", x=121, z=40, hdg=266, ride="snowmobile", target=21),
             dict(n=5, name="Creek Leap", x=-160, z=-12, hdg=180, ride="any", target=6),
             dict(n=6, name="Jump Dock", x=-42, z=80, hdg=20, ride="any", target=12),
             dict(n=7, name="Sky Ramp", x=0, z=-57, hdg=0, ride="reindeer", target=0),
             dict(n=8, name="Twin Rollers", x=-84, z=42, hdg=100, ride="any", target=5)]
    sec = [("Owl in the hollow pine", (-184, -64), "lodge end"), ("Music stones", (-150, -58), "lodge end"), ("Snowman family", (-126, -4), "lodge end"),
           ("Buried sled at the playground", (-164, -72), "back woods"), ("Tiny door in the big pine", (-84, -90), "back woods"), ("Lookout telescope", (-10, -92), "back woods"),
           ("Bird feeder to fill", (46, -91), "back woods"), ("Old sled in the drift", (132, -86), "back woods"),
           ("Humming lamp on Lantern Street", (-80, -27.5), "homes"), ("Letter box for the mail carrier", (-31, -19), "homes"), ("The class snowman's lost button", (68, -38.5), "homes"),
           ("Star stone under the big tree", (8, -27), "plaza"), ("Sleigh Stop bell", (-23, -45), "plaza"), ("End of the Tree Pier", (0, 22), "plaza"),
           ("Lantern Island light", (25, 49), "lake"), ("Singing ice hole", (-60, 40), "lake"), ("Frozen waterfall", (-118, 26), "lake"), ("Skaters' figure-eight", (60, 34), "lake"),
           ("Lost mitten on the south shore", (-70, 86), "south shore"), ("Snow-angel field", (-150, 62), "south shore"), ("Lantern rock", (62, 86), "south shore"),
           ("Fox den at the hill foot", (150, -62), "hill end"), ("Paw prints by the garage", (187, 0), "hill end"), ("End of the cookie-crumb trail", (156, 6), "hill end"),
           ("Rabbit village", (150, 62), "hill end")]
    secrets = [dict(n=k + 1, x=p[0], z=p[1], name=n, district=d) for k, (n, p, d) in enumerate(sec)]
    L = dict(key="B", title="OPTION B: LANTERN STREET", tagline="One long lamp-lit street: five homes each side of the tree, the Lodge at one end, Sled Hill at the other, a long lake in front.",
             bound=bound, hill=(198, -50, 26), plaza=dict(c=pc, r=24, green=24), tree=pc, roads=roads,
             lakes=[("poly", lake)], creeks=[creek_w, creek_e], lots=lots, places=places, features=feats,
             meadow=(-156, 42, 28, 18, 0), ramps=ramps, secrets=secrets,
             santa=[(-126, 3, 8), (-13, 2.5, 6), (125, 3, 8)],
             keep_clear=[(22, 46, 10)],
             districts=["lodge end", "back woods", "homes", "plaza", "lake", "south shore", "hill end"])
    north = lambda x, z: z < -66
    rest = lambda x, z: z >= -66
    finish(L, [(north, 6.0), (rest, 10.5)], 22)
    return L


# =============================================================================================== OPTION C: SLEEPING SNOWMAN
def option_c():
    bound = (-200, 200, -104, 104, 50)
    Hc, Tc, Wc = (-124.0, 0.0), (-6.0, 0.0), (126.0, 2.0)
    roads = []
    roads.append(dict(pts=[pol(24, a, Hc) for a in range(0, 361, 8)], w=8, kind="road", name="Snowman Circle (the class street)"))
    roads.append(dict(pts=[pol(24, 90, Hc), (-66, 0), (-32, 0)], w=8, kind="road", name="Scarf Road"))
    roads.append(dict(pts=[pol(15, a, Tc) for a in range(0, 361, 8)], w=6, kind="road", name="round the tree"))
    roads.append(dict(pts=[(20, 0), (44, 0), (66, 1)], w=8, kind="road", name="Lake Road"))
    roads.append(dict(pts=[(-6, -26), (-6, -60), (-6, -90)], w=7, kind="road", name="North Arm"))
    roads.append(dict(pts=[(-6, 26), (-6, 60), (-6, 80)], w=7, kind="road", name="South Arm"))
    roads.append(dict(pts=[pol(28, 270, Hc), (-184, 0)], w=3.6, kind="path", name="hat path"))
    ring = catmull([pol(r, a, Wc) for a, r in ((270, 60), (300, 58), (330, 58), (0, 58), (30, 58), (60, 58), (90, 60), (120, 58), (150, 58), (180, 58), (210, 58), (240, 58))], 12, closed=True)
    roads.append(dict(pts=ring, w=5, kind="trail", name="Lake Ring"))
    ridge_n = catmull([(-6, -66), (26, -72), (62, -72), (96, -52)], 12)
    ridge_s = catmull([(-6, 62), (26, 70), (62, 72), (96, 56)], 12)
    roads.append(dict(pts=ridge_n, w=5, kind="trail", name="North Ridge Trail"))
    roads.append(dict(pts=ridge_s, w=5, kind="trail", name="South Ridge Trail"))
    stunt = catmull([pol(58, 30, Wc), (158, -62), (150, -76), (134, -80)], 10)
    roads.append(dict(pts=stunt, w=5, kind="trail", name="Stunt Park lane"))
    woods = catmull([pol(58, 150, Wc), (158, 64), (150, 78), (132, 82)], 10)
    roads.append(dict(pts=woods, w=3.6, kind="path", name="Whispering Woods path"))
    for p in ([(-6, -70), (-30, -80)], [(-6, -74), (8, -76)], [(-6, 62), (-26, 72)], [(-6, 62), (-34, 74), (-40, 77)], [(8, 68), (16, 74)],
              [pol(58, 340, Wc), (108, -44)], [pol(58, 200, Wc), (108, 50)]):
        roads.append(dict(pts=p, w=3.6, kind="path"))
    lots = []
    for i, b in enumerate([114, 147, 180, 213, 246, 294, 327, 0, 33, 66]):
        hx, hz = pol(47, b, Hc)
        fx, fz = bearing_vec(b + 180)
        lots.append(mk_lot(i, hx, hz, fx, fz, wedge_poly(Hc, 30.2, 57, b - 15, b + 15), gate_d=17.0))
    P = lambda id, name, ent, b=None, kind="game", **kw: dict(id=id, name=name, ent=ent, b=b, kind=kind, **kw)
    places = [
        P("rideshop", "Lodge (shops)", pol(35, 315, Tc), pol(48, 315, Tc) + (20, 13, -45), "shop", district="town square"),
        P("bakery", "Cookie Bakery", pol(34, 45, Tc), pol(44, 45, Tc) + (9, 7, 45), district="town square"),
        P("cocoa", "Hot Cocoa", pol(34, 135, Tc), pol(43, 135, Tc) + (6, 5, -45), district="town square"),
        P("studio", "Beat Studio", pol(34, 225, Tc), pol(44, 225, Tc) + (8, 6, 45), district="town square"),
        P("sled", "Sled Hill", (-6, -90), (-22, -92, 6, 5, 0), district="north arm"),
        P("delivery", "Delivery Rally", (8, -76), (20, -84, 10, 7, 0), district="north arm"),
        P("snowball", "Snowball", (-6, 80), (-6, 94, 16, 9, 0), district="south arm"),
        P("snowman", "Snowman", (16, 74), (24, 85, 8, 6, 0), district="south arm"),
        P("fishing", "Ice Fishing", (108, -44), (118, -28, 4, 4, 0), district="lake"),
        P("skating", "Skating", (108, 50), (98, 60, 9, 5, 25), district="lake"),
        P("weather", "future: Weather Station", (-30, -80), None, "future", district="north arm"),
        P("post", "future: Snow Post Office", (44, -12), None, "future", district="town square")]
    feats = [dict(name="Sleigh Stop (the carrot nose)", x=Hc[0], z=Hc[1] - 6, r=3, solid=1.6, props=2),
             dict(name="Class snowman", x=Hc[0] - 7, z=Hc[1] + 6, r=2, solid=1.0),
             dict(name="Fire ring", x=Tc[0] + 14, z=Tc[1] + 17, r=2.5, solid=1.4, props=4),
             dict(name="Bandstand + bell", x=Tc[0] - 15, z=Tc[1] + 17, r=3, solid=2.6, props=1),
             dict(name="Scarf Bridge (red roof)", x=-61, z=-8, r=2, props=1),
             dict(name="Lantern Island", x=140, z=6, r=10, props=3),
             dict(name="Lake pier", x=74, z=1, r=3, props=2),
             dict(name="Playground", x=-46, z=-58, r=5, solid=2.2, props=3),
             dict(name="Hat clearing", x=-187, z=0, r=4, props=1),
             dict(name="Lift tower", x=10, z=-97, r=2, solid=1.2)]
    creek = catmull([(-72, -106), (-63, -72), (-58, -38), (-61, 0), (-58, 38), (-64, 72), (-56, 106)], 14)
    ramps = [dict(n=1, name="Bunny Bump", x=36, z=-72.5, hdg=90, ride="skates", target=8),
             dict(n=2, name="Ski Kicker", x=44, z=71.5, hdg=90, ride="skis", target=11),
             dict(n=3, name="Board Table", x=140, z=-80, hdg=255, ride="snowboard", target=15),
             dict(n=4, name="Big Air", x=160, z=-58, hdg=350, ride="snowmobile", target=21),
             dict(n=5, name="Scarf Leap", x=-36, z=57, hdg=268, ride="any", target=6),
             dict(n=6, name="Lake Launch", x=80, z=40, hdg=58, ride="any", target=12),
             dict(n=7, name="Sky Ramp", x=152, z=72, hdg=255, ride="reindeer", target=0),
             dict(n=8, name="Twin Rollers", x=70, z=-70, hdg=112, ride="any", target=5)]
    sec = [("The class snowman's lost button", (Hc[0] + 9, Hc[1] + 8), "home circle"), ("Humming lamp on Snowman Circle", pol(19, 200, Hc), "home circle"),
           ("Sleigh Stop bell", (Hc[0] + 4, Hc[1] - 9), "home circle"), ("Tiny door in the big pine", (-188, 6), "home circle"),
           ("Rabbit village in the hat", (-190, -22), "home circle"),
           ("Lost mitten on Scarf Bridge", (-66, 5), "scarf creek"), ("Frozen waterfall", (-60, -52), "scarf creek"), ("Buried sled at the playground", (-50, -64), "scarf creek"),
           ("Star stone under the big tree", (3, 3), "town square"), ("Music stones", (-50, 22), "town square"), ("End of the cookie-crumb trail", (40, -44), "town square"),
           ("Tower of cocoa cups", (42, 28), "town square"),
           ("Fox den at the hill foot", (-40, -92), "north arm"), ("Lookout telescope", (-34, -84), "north arm"), ("Paw prints by the garage", (32, -90), "north arm"),
           ("Snowman family", (36, 92), "south arm"), ("Snow-angel field", (-58, 92), "south arm"), ("Bird feeder to fill", (-22, 50), "south arm"),
           ("Lantern Island light", (144, 9), "lake"), ("Singing ice hole", (150, -24), "lake"), ("End of the lake pier", (79, 1), "lake"), ("Skaters' figure-eight", (120, 30), "lake"),
           ("Old sled in the drift", (176, -70), "stunt park"), ("Owl in the hollow pine", (170, 80), "whispering woods"), ("Lantern rock", (190, 10), "whispering woods"),
           ("Wishing well coin", (124, 88), "whispering woods")]
    secrets = [dict(n=k + 1, x=p[0], z=p[1], name=n, district=d) for k, (n, p, d) in enumerate(sec)]
    L = dict(key="C", title="OPTION C: SLEEPING SNOWMAN", tagline="Three round rooms in a row: the home circle (head), the town square (body), the big lake (base). From the sky it is a snowman.",
             bound=bound, hill=(-6, -125, 22), plaza=dict(c=Tc, r=26, green=26), tree=Tc, greens=[(Hc[0], Hc[1], 20)], roads=roads,
             lakes=[("ellipse", 126, 2, 46, 44)], creeks=[creek], lots=lots, places=places, features=feats,
             meadow=(-40, 86, 28, 16, 0), ramps=ramps, secrets=secrets,
             santa=[(-90, -4, 0), (-6, 0, 0), (84, 12, 0)], santa_pre=True,
             keep_clear=[(140, 6, 11)],
             districts=["home circle", "scarf creek", "town square", "north arm", "south arm", "lake", "stunt park", "whispering woods"])
    L["santa"] = [(Hc[0] + 2, Hc[1] + 10, 7), (-6, 20.5, 4.5), (112, 4, 10)]
    hat = lambda x, z: x < -182 and abs(z) < 26 and abs(z) > 5
    belt = lambda x, z: (57 < math.hypot(x - Hc[0], z - Hc[1]) < 70) or (-70 < x < -52) or (150 < x and abs(z) > 50)
    rest = lambda x, z: True
    finish(L, [(hat, 6.0), (belt, 5.6), (rest, 10.5)], 23)
    # the top hat: a block of pines past the west edge, scenery only (seen from the sky)
    rnd = random.Random(5)
    L["rim_trees"] = [t for t in L["rim_trees"] if not (t[0] < -198 and abs(t[1]) < 36)]
    hat_trees = []
    x = -221.0
    while x < -205:
        z = -17.0
        while z <= 17:
            hat_trees.append((x + rnd.uniform(-0.8, 0.8), z + rnd.uniform(-0.8, 0.8)))
            z += 3.8
        x += 3.8
    for z in range(-30, 31, 3):
        hat_trees.append((-204.0, z))
    L["hat_trees"] = hat_trees
    return L
