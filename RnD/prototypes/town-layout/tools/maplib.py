"""Shared helpers for the town-layout study: geometry, walk grid, travel times, cost model, drawing.

Pure Python + Pillow. World axes match js/core/town.js: x = east, z = south, 1 unit = 1 metre. Maps are drawn north-up.
"""
import math, heapq, random
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------- real numbers taken from the game
WALK = 5.0                                   # town.js:78  (units per second on foot)
RIDES = [                                    # core/rides.js:28-33  (speed factor x WALK)
    ("boots", "Boots", 1.0), ("skates", "Skates", 1.45), ("skis", "Skis", 1.9),
    ("snowboard", "Board", 2.5), ("snowmobile", "Snowmobile", 3.3), ("reindeer", "Reindeer", 4.3)]
TODAY_BOUND = (-112, 112, -78, 78, 16)       # town.js:46
RAMP_G, RAMP_G_REINDEER = 21.0, 18.5          # town.js:3754


def ramp_jump(mul, reindeer=False):
    """Distance and height of today's ramp jump for a ride speed factor (town.js:3816, 3754)."""
    vy = 11.4 + min(3.6, mul * 0.85)
    g = RAMP_G_REINDEER if reindeer else RAMP_G
    t = 2 * vy / g
    return WALK * mul * t, vy * vy / (2 * g), t


# ---------------------------------------------------------------- geometry
def pol(R, deg, c=(0.0, 0.0)):
    """Point at compass bearing deg (0 = north, 90 = east) and distance R from c."""
    th = math.radians(deg)
    return (c[0] + R * math.sin(th), c[1] - R * math.cos(th))


def bearing_vec(deg):
    th = math.radians(deg)
    return (math.sin(th), -math.cos(th))


def catmull(pts, per_seg=14, closed=False):
    """Uniform Catmull-Rom through pts (what THREE.SplineCurve does), end points clamped."""
    n = len(pts)
    out = []
    segs = n if closed else n - 1
    for i in range(segs):
        if closed:
            p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        else:
            p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n - 1)]
        for k in range(per_seg):
            t = k / per_seg
            t2, t3 = t * t, t * t * t
            out.append(tuple(
                0.5 * ((2 * p1[a]) + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2
                       + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3) for a in (0, 1)))
    out.append(tuple(pts[0] if closed else pts[-1]))
    return out


def poly_len(p):
    return sum(math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) for i in range(len(p) - 1))


def resample(p, step):
    out = [p[0]]
    carry = 0.0
    for i in range(len(p) - 1):
        ax, az = p[i]
        bx, bz = p[i + 1]
        L = math.hypot(bx - ax, bz - az)
        if L < 1e-9:
            continue
        d = step - carry
        while d <= L:
            out.append((ax + (bx - ax) * d / L, az + (bz - az) * d / L))
            d += step
        carry = (carry + L) % step
    return out


def dist_seg(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    L2 = dx * dx + dz * dz or 1e-9
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / L2))
    return math.hypot(px - (ax + dx * t), pz - (az + dz * t))


def dist_poly(px, pz, p):
    return min(dist_seg(px, pz, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]) for i in range(len(p) - 1))


def in_poly(x, z, poly):
    c = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def rect_pts(cx, cz, w, d, rot=0.0):
    """Corners of a w (across) x d (deep) rectangle, rotated rot degrees clockwise (compass)."""
    th = math.radians(rot)
    c, s = math.cos(th), math.sin(th)
    out = []
    for lx, lz in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)):
        out.append((cx + lx * c - lz * s, cz + lx * s + lz * c))
    return out


def in_rect(x, z, cx, cz, w, d, rot=0.0, pad=0.0):
    th = math.radians(rot)
    c, s = math.cos(th), math.sin(th)
    dx, dz = x - cx, z - cz
    lx, lz = dx * c + dz * s, -dx * s + dz * c
    return abs(lx) <= w / 2 + pad and abs(lz) <= d / 2 + pad


def in_bound(x, z, b, hill=None, inset=0.0):
    x0, x1, z0, z1, r = b
    x0 += inset; x1 -= inset; z0 += inset; z1 -= inset
    r = max(1.0, r - inset)
    dx = max(x0 + r - x, 0, x - (x1 - r))
    dz = max(z0 + r - z, 0, z - (z1 - r))
    if math.hypot(dx, dz) > r:
        return False
    if hill and math.hypot(x - hill[0], z - hill[1]) <= hill[2] - 1.3:
        return False
    return True


def bound_poly(b, inset=0.0, n=14):
    x0, x1, z0, z1, r = b
    x0 += inset; x1 -= inset; z0 += inset; z1 -= inset
    r = max(1.0, r - inset)
    pts = []
    for cx, cz, a0 in ((x1 - r, z0 + r, -90), (x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def bound_area(b):
    x0, x1, z0, z1, r = b
    return (x1 - x0) * (z1 - z0) - (4 - math.pi) * r * r


# ---------------------------------------------------------------- walk grid (1 m cells, like town.js CELL = 1.0)
GX0, GZ0, GNX, GNZ = -225, -150, 450, 300


def gi(x):
    return int(math.floor(x - GX0))


def gj(z):
    return int(math.floor(z - GZ0))


def build_grid(L):
    """Free-cell grid for a layout: inside the bound, not in a building, not in the creek away from a bridge."""
    free = bytearray(GNX * GNZ)
    b, hill = L["bound"], L.get("hill")
    for j in range(GNZ):
        z = GZ0 + j + 0.5
        for i in range(GNX):
            x = GX0 + i + 0.5
            if in_bound(x, z, b, hill):
                free[j * GNX + i] = 1
    PAD = 0.45

    def block_rect(cx, cz, w, d, rot):
        R = math.hypot(w, d) / 2 + 1
        for j in range(max(0, gj(cz - R)), min(GNZ, gj(cz + R) + 1)):
            for i in range(max(0, gi(cx - R)), min(GNX, gi(cx + R) + 1)):
                if in_rect(GX0 + i + 0.5, GZ0 + j + 0.5, cx, cz, w, d, rot, PAD):
                    free[j * GNX + i] = 0

    def block_circ(cx, cz, r):
        for j in range(max(0, gj(cz - r - 1)), min(GNZ, gj(cz + r + 1) + 1)):
            for i in range(max(0, gi(cx - r - 1)), min(GNX, gi(cx + r + 1) + 1)):
                if math.hypot(GX0 + i + 0.5 - cx, GZ0 + j + 0.5 - cz) < r + PAD:
                    free[j * GNX + i] = 0

    for o in L["solids"]:
        if o[0] == "rect":
            block_rect(*o[1:])
        else:
            block_circ(*o[1:])
    # creek: blocked except at bridges and where it runs under lake ice
    for ck in L.get("creeks", []):
        for (x, z) in resample(ck, 1.0):
            if any(math.hypot(x - bx, z - bz) < 3.6 for bx, bz in L.get("bridges", [])):
                continue
            if in_water(x, z, L):
                continue
            block_circ(x, z, 1.35)
    return free


def in_water(x, z, L):
    for w in L.get("lakes", []):
        if w[0] == "ellipse":
            _, cx, cz, rx, rz = w
            if ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 <= 1:
                return True
        elif w[0] == "poly" and in_poly(x, z, w[1]):
            return True
    return False


def nearest_free(free, x, z):
    i0, j0 = gi(x), gj(z)
    if 0 <= i0 < GNX and 0 <= j0 < GNZ and free[j0 * GNX + i0]:
        return i0, j0
    for r in range(1, 40):
        best = None
        for j in range(j0 - r, j0 + r + 1):
            for i in range(i0 - r, i0 + r + 1):
                if max(abs(i - i0), abs(j - j0)) != r or not (0 <= i < GNX and 0 <= j < GNZ):
                    continue
                if free[j * GNX + i]:
                    d = math.hypot(i - i0, j - j0)
                    if best is None or d < best[0]:
                        best = (d, i, j)
        if best:
            return best[1], best[2]
    return i0, j0


def dijkstra(free, sources):
    """Walking distance in metres from the nearest source to every free cell (8 neighbours, no corner cutting)."""
    INF = 1e18
    dist = [INF] * (GNX * GNZ)
    heap = []
    for (x, z) in sources:
        i, j = nearest_free(free, x, z)
        n = j * GNX + i
        dist[n] = 0.0
        heap.append((0.0, n))
    heapq.heapify(heap)
    SQ = 1.41421356
    while heap:
        d, n = heapq.heappop(heap)
        if d > dist[n]:
            continue
        i = n % GNX
        j = n // GNX
        for di, dj, c in ((1, 0, 1), (-1, 0, 1), (0, 1, 1), (0, -1, 1), (1, 1, SQ), (1, -1, SQ), (-1, 1, SQ), (-1, -1, SQ)):
            u, v = i + di, j + dj
            if u < 0 or v < 0 or u >= GNX or v >= GNZ:
                continue
            m = v * GNX + u
            if not free[m]:
                continue
            if di and dj and not (free[j * GNX + u] and free[v * GNX + i]):
                continue
            nd = d + c
            if nd < dist[m]:
                dist[m] = nd
                heapq.heappush(heap, (nd, m))
    return dist


def dist_at(free, dist, x, z):
    i, j = nearest_free(free, x, z)
    return dist[j * GNX + i]


# ---------------------------------------------------------------- Chromebook cost model
# Triangle allowances per object come from plan/A-art-characters-ui.md "Budgets" (near / mid / far):
#   tree 1,500 / 600 / 200, building 6,000 / 2,500 / 800, small prop 800 / 400 / 150,
# lot houses from M-07 (ten decorated houses: at most 40,000 triangles and about 14 draws on the low tier),
# avatars from M-05 (13 remotes: about 14 draws and 10,000 triangles on the low tier), own kid 8,000, ride 3,500, pet 2,500.
# Tier distances from 01-architecture-performance.md "Adaptive quality": low = cull 60 m / LOD 30 m, medium = 85 / 45.
TIERS = {
    "low": dict(cull=60.0, lod=30.0, full_houses=2, house_full=8000, house_street=3000, house_dot=24,
                tree=(600, 600, 200), bldg=(2500, 2500, 800), prop=(400, 400, 150), hero=(6000, 2500, 2500),
                base_tris=10000, base_draws=12, own_tris=14000, own_draws=4, remote_tris=10000 + 5000, remote_draws=14 + 6,
                fx_draws=4, budget=(75, 100000)),
    "medium": dict(cull=85.0, lod=45.0, full_houses=3, house_full=12000, house_street=4500, house_dot=24,
                   tree=(1500, 600, 200), bldg=(6000, 2500, 800), prop=(800, 400, 150), hero=(6000, 6000, 2500),
                   base_tris=16000, base_draws=14, own_tris=14000, own_draws=4, remote_tris=31400, remote_draws=24,
                   fx_draws=6, budget=(130, 185000)),
}
HFOV = math.radians(82.4)      # 42 degree vertical field of view (engine.js:14) on a 1366 x 600 play area
CAM_BACK = 10.0                # camera sits about 10 m behind the child (town.js:3597 CAM_D 11.5; A-35 proposes 9.5)


def view_cost(L, objs, px, pz, hdg_deg, tier):
    T = TIERS[tier]
    hx, hz = bearing_vec(hdg_deg)
    cx, cz = px - hx * CAM_BACK, pz - hz * CAM_BACK
    cosh = math.cos(HFOV / 2)
    tris = T["base_tris"] + T["own_tris"] + T["remote_tris"]
    houses, chunks, kinds = [], set(), set()
    n = dict(tree=0, bldg=0, prop=0, lamp=0, house=0, ent=0)
    far_districts = set()
    for (kind, x, z, tag) in objs:
        dx, dz = x - cx, z - cz
        d = math.hypot(dx, dz)
        if d > 1.0 and (dx * hx + dz * hz) / d < cosh:
            continue
        if kind == "house":
            houses.append(d)
            continue
        if d > T["cull"]:
            if kind in ("bldg", "hero") and d < 260:
                far_districts.add(tag)
            continue
        band = 0 if d < 22 else (1 if d < T["lod"] else 2)
        if kind == "rim":
            tris += 40; kinds.add("rim")
        elif kind == "tree":
            tris += T["tree"][band]; n["tree"] += 1
            kinds.add("tree_" + (("near", "mid", "far")[band] if tier == "medium" else ("mid", "mid", "far")[band]))
        elif kind == "bldg":
            tris += T["bldg"][band]; n["bldg"] += 1; chunks.add((int(x // 48), int(z // 48)))
        elif kind == "hero":
            tris += T["hero"][band]; kinds.add("hero")
        elif kind == "lamp":
            tris += T["prop"][2]; n["lamp"] += 1; kinds.add("lamp")
        elif kind == "ent":
            tris += T["prop"][band]; n["ent"] += 1; chunks.add((int(x // 48), int(z // 48)))
        else:
            tris += T["prop"][band]; n["prop"] += 1; chunks.add((int(x // 48), int(z // 48)))
    houses.sort()
    full = 0
    hdraw = 0
    for d in houses:
        if d < 22 and full < T["full_houses"]:
            tris += T["house_full"]; full += 1; hdraw += 3
        elif d <= max(60.0, T["cull"]):
            tris += T["house_street"]
        else:
            tris += T["house_dot"]
        n["house"] += 1
    if houses:
        hdraw += 3 + 2           # two shared street meshes + far dots, plus the child's own house extras
    draws = (T["base_draws"] + T["own_draws"] + T["remote_draws"] + T["fx_draws"]
             + int(math.ceil(len(chunks) * 1.5))             # merged static chunk + its glow parts
             + 2 * len([k for k in kinds if k.startswith("tree")]) + (2 if "lamp" in kinds else 0)
             + (2 if "hero" in kinds else 0) + (1 if "rim" in kinds else 0) + 2 * n["ent"] + hdraw
             + min(4, len(far_districts)))                     # one skyline card per far district
    tris += 400 * min(4, len(far_districts))
    return draws, tris, n


def best_view(L, objs, x, z, tier):
    best = None
    for h in range(0, 360, 15):
        d, t, n = view_cost(L, objs, x, z, h, tier)
        if best is None or t > best[1]:
            best = (d, t, n, h)
    return best


# ---------------------------------------------------------------- drawing
PXM, SS = 6, 2                   # final pixels per metre; supersample factor
WX0, WX1, WZ0, WZ1 = -225, 225, -150, 150
MARGIN, TITLE_H, PANEL_H = 30, 110, 640
MAP_W, MAP_H = (WX1 - WX0) * PXM, (WZ1 - WZ0) * PXM
IMG_W, IMG_H = MAP_W + 2 * MARGIN, TITLE_H + MAP_H + PANEL_H

FONT_R = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
_fonts = {}


def font(size, bold=False):
    k = (size, bold)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(FONT_B if bold else FONT_R, int(size * SS))
    return _fonts[k]


# colours chosen so the classes also differ in lightness (greyscale): see legend
C = dict(
    outside="#B4BFCE", snow="#F7FAFD", snow_edge="#3D4B63", hill="#DCE6F3", hill_edge="#7C8CA6",
    road="#D9BF94", road_edge="#6E5836", path="#8A6E44", trail="#B0562A",
    water="#86BEE6", water_edge="#1F5E96", plaza="#F4DC8A", plaza_edge="#7A5E12", green="#E3F1E0",
    yard="#DDEED6", yard_edge="#4F7F52", house="#A8322D", porch="#FFD24A",
    bldg="#1F2A47", ent="#FFFFFF", ent_edge="#1F2A47",
    tree="#2F6B4F", tree_rim="#6F9C84", lamp="#FFC400", lamp_edge="#5A4400",
    ramp="#E86A12", ramp_edge="#6A2C00", secret="#6B2FB3", santa="#C2152B",
    text="#111827", today="#6B7280", fly="#2B6CA3", meadow="#F7C6D9", meadow_edge="#A2255A",
    future="#9AA3B2", bridge="#5B3A1E")


class Canvas:
    def __init__(self):
        self.img = Image.new("RGB", (IMG_W * SS, IMG_H * SS), "#FFFFFF")
        self.d = ImageDraw.Draw(self.img, "RGBA")
        self.boxes = []          # placed label boxes and marker keep-outs, final-pixel units

    # world -> supersampled pixel
    def P(self, x, z):
        return ((MARGIN + (x - WX0) * PXM) * SS, (TITLE_H + (z - WZ0) * PXM) * SS)

    def PF(self, x, z):          # world -> final pixel
        return (MARGIN + (x - WX0) * PXM, TITLE_H + (z - WZ0) * PXM)

    def S(self, m):
        return m * PXM * SS

    def poly(self, pts, fill=None, outline=None, width=1):
        pp = [self.P(*p) for p in pts]
        if fill:
            self.d.polygon(pp, fill=fill)
        if outline:
            self.d.line(pp + [pp[0]], fill=outline, width=int(width * SS), joint="curve")

    def line(self, pts, fill, width_px, dash=None):
        pp = [self.P(*p) for p in pts]
        w = max(1, int(round(width_px * SS)))
        if not dash:
            self.d.line(pp, fill=fill, width=w, joint="curve")
            return
        on, off = dash[0] * SS, dash[1] * SS
        acc, draw_on = 0.0, True
        for i in range(len(pp) - 1):
            ax, ay = pp[i]
            bx, by = pp[i + 1]
            L = math.hypot(bx - ax, by - ay)
            pos = 0.0
            while pos < L - 1e-6:
                lim = on if draw_on else off
                stepl = min(lim - acc, L - pos)
                if draw_on:
                    self.d.line([(ax + (bx - ax) * pos / L, ay + (by - ay) * pos / L),
                                 (ax + (bx - ax) * (pos + stepl) / L, ay + (by - ay) * (pos + stepl) / L)], fill=fill, width=w)
                pos += stepl
                acc += stepl
                if acc >= lim - 1e-6:
                    acc, draw_on = 0.0, not draw_on

    def road(self, pts, width_m, fill, edge=None, edge_px=2):
        pp = [self.P(*p) for p in pts]
        w = self.S(width_m)
        if edge:
            self.d.line(pp, fill=edge, width=int(w + 2 * edge_px * SS), joint="curve")
            for p in (pp[0], pp[-1]):
                r = w / 2 + edge_px * SS
                self.d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=edge)
        self.d.line(pp, fill=fill, width=int(w), joint="curve")
        for p in (pp[0], pp[-1]):
            r = w / 2
            self.d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=fill)

    def circle(self, x, z, r_m, fill=None, outline=None, width=1, dash=None):
        if dash:
            pts = [(x + r_m * math.cos(a * math.pi / 60), z + r_m * math.sin(a * math.pi / 60)) for a in range(121)]
            if fill:
                self.poly(pts[:-1], fill=fill)
            self.line(pts, outline, width, dash)
            return
        cx, cy = self.P(x, z)
        r = self.S(r_m)
        self.d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill, outline=outline, width=int(width * SS))

    def ellipse(self, x, z, rx, rz, fill=None, outline=None, width=1):
        cx, cy = self.P(x, z)
        self.d.ellipse([cx - self.S(rx), cy - self.S(rz), cx + self.S(rx), cy + self.S(rz)], fill=fill, outline=outline, width=int(width * SS))

    def dot_px(self, x, z, r_px, fill, outline=None, width=1):
        cx, cy = self.P(x, z)
        r = r_px * SS
        self.d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill, outline=outline, width=int(width * SS))

    def keepout(self, x, z, r_px):
        fx, fy = self.PF(x, z)
        self.boxes.append((fx - r_px, fy - r_px, fx + r_px, fy + r_px))

    def text_px(self, fx, fy, s, size, bold=False, fill=None, anchor="la"):
        self.d.text((fx * SS, fy * SS), s, font=font(size, bold), fill=fill or C["text"], anchor=anchor)

    def text_w(self, s, size, bold=False):
        return font(size, bold).getlength(s) / SS

    def marker_text(self, x, z, s, size, fill="#FFFFFF", bold=True):
        fx, fy = self.PF(x, z)
        self.d.text((fx * SS, fy * SS), s, font=font(size, bold), fill=fill, anchor="mm")

    def label(self, x, z, s, size=19, bold=False, prefer=(0,), r0=14, fill=None, bg="#FFFFFFE6", leader=True, force=None):
        """Place a label near world point (x, z) without overlapping earlier labels or markers. prefer = bearings to try first."""
        ax, ay = self.PF(x, z)
        lines = s.split("\n")
        f = font(size, bold)
        w = max(f.getlength(t) for t in lines) / SS + 10
        lh = size * 1.22
        h = lh * len(lines) + 6
        lo_x, hi_x = MARGIN + 4, MARGIN + MAP_W - 4
        lo_y, hi_y = TITLE_H + 4, TITLE_H + MAP_H - 4
        cand = []
        if force is not None:
            cand.append(force)
        angs = list(prefer) + [a for a in (0, 90, 180, 270, 45, 135, 225, 315, 22, 67, 112, 157, 202, 247, 292, 337) if a not in prefer]
        for extra in (0, 14, 30, 50, 75, 105, 140, 180, 230, 290):
            for a in angs:
                cand.append((a, r0 + extra))
        chosen = None
        for (a, r) in cand:
            vx, vy = math.sin(math.radians(a)), -math.cos(math.radians(a))
            # box centre so that the box edge sits r px from the anchor in direction a
            cx = ax + vx * (r + w / 2 * abs(vx) + (h / 2) * (1 - abs(vx)) * 0)
            cy = ay + vy * (r + h / 2)
            if abs(vx) > 0.3:
                cx = ax + vx * (r + w / 2)
                cy = ay + vy * (r + h / 2) * (abs(vy) > 0.3)
            box = (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
            if box[0] < lo_x or box[2] > hi_x or box[1] < lo_y or box[3] > hi_y:
                continue
            if any(not (box[2] + 3 < b[0] or box[0] - 3 > b[2] or box[3] + 3 < b[1] or box[1] - 3 > b[3]) for b in self.boxes):
                continue
            chosen = (box, r)
            break
        if chosen is None:
            print("   !! no room for label:", s.replace("\n", " / "))
            return
        box, r = chosen
        self.boxes.append(box)
        if leader and r > 26:
            tx = min(max(ax, box[0]), box[2])
            ty = min(max(ay, box[1]), box[3])
            self.d.line([(ax * SS, ay * SS), (tx * SS, ty * SS)], fill="#374151", width=int(1.4 * SS))
        self.d.rounded_rectangle([box[0] * SS, box[1] * SS, box[2] * SS, box[3] * SS], radius=5 * SS, fill=bg, outline="#6B7280", width=SS)
        for k, t in enumerate(lines):
            self.d.text(((box[0] + 5) * SS, (box[1] + 3 + k * lh) * SS), t, font=f, fill=fill or C["text"])

    def save(self, path):
        out = self.img.resize((IMG_W, IMG_H), Image.LANCZOS)
        out.save(path, optimize=True)
        return out


def fmt_s(metres, mul):
    s = metres / (WALK * mul)
    return ("%d s" % round(s)) if s < 99.5 else ("%d:%02d" % (int(round(s)) // 60, int(round(s)) % 60))
