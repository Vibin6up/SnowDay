"""assets.py: the Snow Day sample set, as clay fields. Units = game units. Canonical body is 'proportions = 1'; grades come from GRADE."""
from clay import *
SL = dict(main=0, trim=1, pants=2, boot=3, dark=4, fluff=5, mitten=6, skin=7, hair=8, hat=9, hat2=10, metal=11, accent=12, fixed=255, glow=254)
hx = lambda h: tuple(((h >> s) & 255) / 255 for s in (16, 8, 0))

# ---------------- skeleton ----------------
HIPY, KNEE, ANK, SHY, NECK, HEADY, HIPX, SHX = 0.86, 0.47, 0.12, 1.31, 1.40, 1.665, 0.105, 0.185
ARM_A = 0.42                                             # A-pose: radians away from straight down
ad = A(math.sin(ARM_A), -math.cos(ARM_A), 0); UA, FA = 0.26, 0.25
EL = A(SHX, SHY, 0) + ad * UA; WR = EL + ad * FA
BONES = ["root", "hips", "spine", "head", "armL", "foreL", "armR", "foreR", "thighL", "shinL", "thighR", "shinR"]
PAR = dict(hips="root", spine="hips", head="spine", armL="spine", foreL="armL", armR="spine", foreR="armR", thighL="hips", shinL="thighL", thighR="hips", shinR="thighR")
J = dict(root=(0, 0, 0), hips=(0, HIPY, 0), spine=(0, HIPY + 0.06, 0), head=(0, HEADY, 0), armL=(SHX, SHY, 0), foreL=tuple(EL), thighL=(HIPX, HIPY, 0), shinL=(HIPX, KNEE, 0.01))
for a in ("arm", "fore", "thigh", "shin"): J[a + "R"] = (-J[a + "L"][0],) + tuple(J[a + "L"][1:])
SOCK = dict(crown=("head", (0, 0.312, 0)), brow=("head", (0, 0.10, 0.28)), earL=("head", (0.285, -0.02, -0.01)), earR=("head", (-0.285, -0.02, -0.01)), nape=("head", (0, -0.19, -0.22)), collar=("spine", (0, 1.42, 0)),
            back=("spine", (0, 1.20, -0.20)), seat=("hips", (0, 0.76, -0.04)), handL=("foreL", tuple(WR + ad * 0.06)), handR=("foreR", tuple((WR + ad * 0.06) * A(-1, 1, 1))), footL=("shinL", (HIPX, 0, 0.05)), footR=("shinR", (-HIPX, 0, 0.05)))
GRADE = {g: dict(leg=l, torso=t, arm=a, head=h, width=w) for g, l, t, a, h, w in [(1, .68, .77, .80, .99, .97), (2, .80, .83, .88, .95, .98), (3, .94, .90, .97, .91, .99), (4, 1.08, .97, 1.06, .875, 1.0), (5, 1.22, 1.04, 1.15, .84, 1.01)]}
CAPS = dict(hips=((-.06, .84, 0), (.06, .84, 0), .13), spine=((0, .98, 0), (0, 1.30, 0), .19), head=((0, 1.55, 0), (0, 1.75, 0), .2), armL=(J["armL"], J["foreL"], .07), foreL=(J["foreL"], tuple(WR + ad * .1), .07), thighL=((HIPX, HIPY - .06, 0), (HIPX, KNEE, 0), .09), shinL=((HIPX, KNEE, 0), (HIPX, .05, .03), .09))
for a in ("arm", "fore", "thigh", "shin"): CAPS[a + "R"] = tuple((-c[0], c[1], c[2]) if hasattr(c, "__len__") else c for c in CAPS[a + "L"])
def skin(p, bones, s=0.028):
    W = np.zeros((len(p["v"]), len(BONES)))
    if len(bones) == 1: W[:, BONES.index(bones[0])] = 1
    else:
        D = np.stack([cap(*CAPS[b])(p["v"]) for b in bones], 1); E = np.exp(-(D - D.min(1, keepdims=True)) / s); E[E < 0.03] = 0; E /= E.sum(1, keepdims=True)
        for i, b in enumerate(bones): W[:, BONES.index(b)] = E[:, i]
    p["w"] = W; return p
headp = lambda p: skin(xf(p, (0, HEADY, 0)), ["head"])

# ---------------- head: exact port of kid.js headPt so today's canvas-drawn face maps on unchanged ----------------
def headpt(d, face=True, chin="round", girl=False):
    G = lambda x, c, w: np.exp(-(x - c) ** 2 / w); x, y, z = d.T; t = np.maximum(-y, 0); up = np.maximum(y, 0); az = np.arctan2(x, z); aa = np.abs(az); el = np.arcsin(np.clip(y, -1, 1))
    temple = .068 * G(el, .22, .085) * G(aa, 1.05, .42); browFlat = .026 * G(el, .30, .10) * G(aa, 0, .36)
    r = 1 - .096 * G(el, .015, .036) * G(aa, .39, .064) - .038 * G(el, .10, .015) * G(az, 0, .048) + .064 * G(el, .215, .020) * G(aa, 0, .34) + .075 * G(el, -.21, .062) * G(aa, .56, .23) - .012 * G(el, -.06, .042) * G(aa, .90, .13)
    if face:
        c = d @ A(0, math.sin(-.168), math.cos(-.168)); a = np.arccos(np.clip(c, -1, 1)); r = r + np.where(c > .62, .088 * np.exp(-a * a / .048), 0)
        r = r + .040 * G(el, -.04, .026) * G(az, 0, .034) + .014 * G(el, -.19, .012) * G(aa, .11, .008) - .016 * G(el, -.255, .006) * G(az, 0, .036) + .006 * G(el, -.32, .016) * G(az, 0, .16) + .005 * G(el, -.44, .018) * G(az, 0, .18) - .004 * G(el, -.56, .030) * G(az, 0, .22)
    r = r + .058 * G(el, -.76, .068) * G(az, 0, .24); jt = t ** 1.32; fm = np.exp(-aa * aa / .34); cd = sstep(.42, .96, t) * fm; uj = sstep(.64, .98, t) * (1 - fm * .85) * .042
    sx = .908 * (1 - temple - .034 * sstep(.35, .92, up) * np.sin(aa) - .155 * jt); sy = lerp(.885, .990, sstep(-.18, .18, y)) - uj; sz = .946 * (1 - browFlat - .075 * t) + .032 * cd
    return np.stack([x * sx * r, y * sy * r, z * sz * r], 1) * .305
sdir = lambda th, ph: np.stack([np.sin(th) * np.sin(ph), np.cos(th), np.sin(th) * np.cos(ph)], 1)
def head(nu=30, nv=20):
    def vs(v): return np.where(v <= .5, v * 1.12, .56 + (v - .5) * .88)
    p = surf(nu, nv, lambda u, v: headpt(sdir(np.clip(vs(v), 1e-3, .999) * np.pi, (u - .5) * 2 * np.pi)), SL["skin"], flip=True)
    p["n"][np.einsum("ij,ij->i", p["n"], p["v"]) < 0] *= -1
    blush = np.exp(-((np.abs(p["v"][:, 0]) - .165) ** 2 + (p["v"][:, 1] + .075) ** 2) / .004) * (p["v"][:, 2] > .1); p["c"] = p["c"] * (1 - blush[:, None] * A(0, .07, .06))
    ear = U(.02, ell((.283, -.02, -.012), (.032, .062, .045)), ell((.300, -.015, -.018), (.022, .060, .044)));  ear = I(.014, ear, neg(ell((.325, -.015, .004), (.024, .036, .024))))
    ears = mesh(sym(ear), (-.36, -.12, -.09), (.36, .09, .07), .008, 260, SL["skin"], lambda v: 1 - np.exp(-((np.abs(v[:, 0]) - .31) ** 2 + (v[:, 1] + .015) ** 2 + (v[:, 2]) ** 2) / .0006)[:, None] * A(.10, .22, .22))
    neck = mesh(cap((0, -.36, -.02), (0, -.18, -.02), .088), (-.12, -.42, -.14), (.12, -.1, .10), .015, 90, SL["skin"], (.86, .80, .82))
    return headp(join(p, ears, neck))
def brows():
    P = []
    for s in (1, -1):
        t = np.linspace(0, 1, 8); dx = lerp(46 - 16, 46 + 16, t); ph = s * dx * 1.42 / 256 * 1.54; th = 1.142 + (lerp(1.6, 2.0, t) - 4.2 * np.sin(t * np.pi)) * .0073 - .05
        q = headpt(sdir(th, ph)) * 1.03; P.append(tube(q, .0075 * (.35 + .65 * np.sin(t ** .7 * np.pi)) * 1.15, 6, SL["hair"], (.92, .92, .92)))
    return headp(join(*P))
def face(nu=20, nv=14):
    p = surf(nu, nv, lambda u, v: headpt(sdir(.85 + v * 1.35, (u - .5) * 1.54)) * 1.018, SL["skin"], flip=True); p["n"][np.einsum("ij,ij->i", p["n"], p["v"]) < 0] *= -1; p["uv"][:, 1] = 1 - p["uv"][:, 1]; return headp(p)

# ---------------- clothes ----------------
ELLZ = .86
def sqz(f): return lambda p: f(p / A(1, 1, ELLZ)) * ELLZ
puffs = lambda t, a, b: a * np.abs(np.sin(np.pi * t / b)) ** .55
def jacket():
    tor = sqz(U(.10, cap((0, .93, 0), (0, 1.19, 0), .222, .192), cap((-.10, 1.265, 0), (.10, 1.265, 0), .118)))
    tor = I(.03, tor, neg(plane((0, 1, 0), .775))); torq = disp(tor, lambda p: puffs(p[:, 1] - .775, .022, .118))
    s, e = A(SHX - .02, SHY - .03, 0), WR - ad * .005
    def sleeve(p):
        t = np.clip((p - s) @ ad, 0, None); return cap(s, e, .092, .082)(p) - puffs(t + .02, .020, .108)
    body = U(.035, torq, sym(sleeve)); body = I(.02, body, neg(plane((0, 1, 0), .775)))
    seam = lambda v: np.where(np.abs(v[:, 0]) < SHX + .02, np.abs(np.sin(np.pi * (v[:, 1] - .775) / .118)), 1)
    P = [mesh(body, (-.60, .72, -.30), (.60, 1.46, .30), .013, 1500, SL["main"], lambda v: lerp(.80, 1.0, sstep(0, .55, seam(v)))[:, None])]
    P.append(mesh(U(.02, sqz(torus((0, 1.395, .005), .118, .050, sq=(1, 1.25, 1))), sqz(torus((0, 1.36, .0), .125, .045))), (-.24, 1.26, -.22), (.24, 1.50, .22), .012, 260, SL["trim"]))
    P.append(mesh(sqz(torus((0, .790, 0), .205, .030, sq=(1, 1.2, 1))), (-.26, .73, -.24), (.26, .85, .24), .011, 220, SL["trim"]))
    zy = np.linspace(.80, 1.34, 14); zz = np.array([-(lambda F: next((z for z in np.arange(-.30, 0, .002) if F(A([0, y, -z]))[0] < 0), -.18))(body) for y in zy])
    zz = np.convolve(np.pad(zz, 1, "edge"), [.25, .5, .25], "valid"); P.append(tube(np.stack([0 * zy, zy, zz + .004], 1), .014, 6, SL["trim"], ry=.009))
    P.append(mesh(sym(U(.01, I(.012, box((.112, .955, .165), (.052, .040, .035), .018, (0, .45, 0)), neg(plane((0, 0, -1), -.13))))), (-.19, .89, .10), (.19, 1.02, .23), .009, 160, SL["trim"]))
    j = join(*P); j = ao(j, [], .30); return skin(grade_y(j, .90, 1.0), ["spine", "hips", "armL", "foreL", "armR", "foreR"], .022)
def cuffs_mitts():
    w = WR; h = w + ad * .085
    def one(p):
        return U(.022, ell(h, (.066, .084, .074), (0, 0, ARM_A)), cap(h + A(-.012, .015, .045), h + A(-.030, -.028, .080), .026, .023))(p)
    m = mesh(one, h - .14, h + .14, .010, 230, SL["mitten"]); c = mesh(torus(w + ad * .016, .064, .036, (0, 0, ARM_A), (1, 1.05, 1)), w - .15, w + .15, .010, 170, SL["fluff"])
    L = skin(ao(join(m, c), [], .12), ["foreL"]); R = flipx(L); return join(L, skin(R, ["foreR"]))
def pants():
    f = U(.05, sqz(cap((-.045, .845, 0), (.045, .845, 0), .150)), sym(cap((HIPX, .80, 0), (HIPX + .003, .30, .012), .102, .084))); f = disp(f, lambda p: .006 * np.sin(p[:, 1] * 62) * sstep(.46, .34, p[:, 1]))
    f = I(.02, f, neg(plane((0, 1, 0), .24))); return skin(grade_y(ao(mesh(f, (-.26, .22, -.2), (.26, 1.0, .2), .013, 560, SL["pants"]), [], .25), .85, 1), ["hips", "thighL", "shinL", "thighR", "shinR"], .03)
def boots():
    x = HIPX + .003; up = U(.05, cap((x, .27, .005), (x, .12, .0), .088, .086), ell((x + .004, .095, .085), (.092, .078, .118))); up = I(.012, up, neg(plane((0, 1, 0), .038)))
    up = disp(up, lambda p: -.006 * np.exp(-((p[:, 1] - .155 + (p[:, 2] - .06) * .3) / .008) ** 2))
    sole = I(.012, U(.05, ell((x, .03, -.012), (.096, .05, .104)), ell((x + .004, .03, .090), (.100, .05, .122))), box((x, .026, .04), (.2, .026, .3), .01))
    P = [mesh(up, (0, .02, -.13), (.24, .34, .24), .010, 330, SL["boot"]), mesh(sole, (-.01, -.01, -.14), (.24, .07, .25), .009, 170, SL["dark"]),
         mesh(disp(torus((x, .275, .004), .080, .040, sq=(1, 1.02, 1)), lambda p: .003 * np.sin(np.arctan2(p[:, 0] - x, p[:, 2]) * 7)), (-.05, .2, -.15), (.26, .34, .16), .010, 190, SL["fluff"]),
         tube([(x - .045, .205, .080), (x, .213, .098), (x + .045, .205, .080)], .011, 5, SL["fluff"]), tube([(x - .042, .165, .112), (x, .175, .130), (x + .042, .165, .112)], .011, 5, SL["fluff"])]
    L = skin(ao(join(*P), [], .15, ground=True), ["shinL"]); return join(L, skin(flipx(L), ["shinR"]))

# ---------------- hair: fields, so hats can ask "where is the surface?" ----------------
SK = (.281, .308, .291); skull = ell((0, 0, 0), SK)
def knots(x, K): K = np.array(K); return np.interp(x, K[:, 0], K[:, 1])
def hairline(K):
    def f(p):
        r = np.linalg.norm(p, axis=1) + 1e-9; el = np.arcsin(np.clip(p[:, 1] / r, -1, 1)); return (knots(np.abs(np.arctan2(p[:, 0], p[:, 2])), K) - el) * np.minimum(r, .34)
    return f
HL = [(0, .60), (.6, .56), (.95, .34), (1.18, -.02), (1.32, -.10), (1.42, .22), (1.75, .24), (1.95, -.35), (2.4, -.62), (math.pi, -.66)]
def fib(n, c, r):
    i = np.arange(n) + .5; y = 1 - 2 * i / n; a = i * 2.39996; s = np.sqrt(1 - y * y); return A(*c) + np.stack([s * np.cos(a), y, s * np.sin(a)], 1) * A(*r)
def blobs(C, r, k):
    def f(p):                                           # union of curl balls, smooth, chunked
        d = np.full(len(p), 9.0)
        for c in C: d = smin(d, np.linalg.norm(p - c, axis=1) - r, k)
        return d
    return f
def lock(pts, r, flat=1.0): return path(pts, r)
onsk = lambda th, ph, m: tuple(A(SK[0] * math.sin(th) * math.sin(ph), SK[1] * math.cos(th), SK[2] * math.sin(th) * math.cos(ph)) * m)
def hair_field(style, var="open"):
    """var: open | band (volumes moved off the band arc) | cap (top volume removed, sides and nape kept)"""
    if style == "sweep":
        sh = I(.045, off(skull, .040), hairline(HL)); part = (.115, .30, .02); L = []
        for i, (ph, l, w) in enumerate([(.62, .88, .040), (.30, .98, .046), (-.04, 1.00, .050), (-.38, 1.00, .050), (-.72, 1.06, .046), (-1.02, 1.20, .040)]):     # fringe swept to one side
            L.append(lock([onsk(.38, .75, 1.10), onsk(.62, lerp(.75, ph, .45), 1.17), onsk(lerp(.7, l, .75), ph, 1.17), onsk(l + .06, ph - .22, 1.09)], [.030, w * 1.12, w, .010]))
        for ph, l in [(1.05, 1.18), (1.9, 1.72), (2.3, 1.98), (2.75, 2.08), (-3.1, 2.12), (-2.7, 2.06), (-2.25, 1.98), (-1.85, 1.72)]:
            L.append(lock([onsk(.40, ph * .9, 1.12), onsk(.95, ph, 1.15), onsk(l * .82, ph, 1.12), onsk(l, ph + .16, 1.05)], [.050, .060, .046, .012]))
        L.append(lock([onsk(.55, 2.6, 1.12), onsk(.25, 2.4, 1.24), onsk(.30, 1.2, 1.36)], [.05, .036, .008])); h = U(.022, sh, *L)
    elif style == "puffs":
        gro = lambda p: .010 * np.abs(np.sin(np.arctan2(p[:, 1] - .16, p[:, 2] + .03) * 9)) - .020 * np.exp(-(p[:, 0] / .010) ** 2) * (p[:, 1] > 0)
        sh = I(.03, disp(off(skull, .020), gro), hairline([(0, .72), (.6, .66), (.95, .42), (1.18, .02), (1.30, -.02), (1.42, .24), (1.75, .24), (1.95, -.35), (2.4, -.58), (math.pi, -.60)]))
        c = {"open": (.262, .245, -.050), "band": (.262, .225, -.135), "cap": (.300, -.150, -.110)}[var]; r = .152 if var != "cap" else .118
        h = U(.014, sh, sym(U(.02, ell(c, r * .93), blobs(fib(30, c, (r * .86,) * 3), r * .37, .020))))
        baby = sym(U(.01, path([onsk(.80, .42, 1.055), onsk(.92, .62, 1.06), onsk(1.02, .72, 1.05)], [.012, .013, .004]))); h = U(.012, h, baby)
    else:
        c, r = (0, .085, -.050), (.385, .345, .355); V = U(.03, ell(c, r), blobs(fib(84, c, A(*r) * .945), .086, .030)); cut = hairline([(0, .58), (.6, .52), (.95, .26), (1.2, -.12), (1.45, -.30), (1.9, -.50), (2.4, -.66), (math.pi, -.70)])
        h = I(.05, V, cut)
        h = I(.05, h, neg(U(.05, sym(ell((.36, -.03, .055), (.10, .10, .07))), lambda p: p[:, 1] * 0 + 9)))
    if var == "cap":                                   # automatic hat variant: nothing may stick out above the cuff
        H = cuffh; h = I(.05, h, lambda p: skull(p) - lerp(.012, .40, sstep(.010, -.17, H(p) + .055)))
    return h
STY = ("sweep", "puffs", "afro")
cuffh = lambda p: (p[:, 1] - .062) - p[:, 2] * .36      # height over the beanie cuff plane (front high: brows stay visible)
def hair_col(style):
    def c(v):
        if style == "sweep": a = np.arctan2(v[:, 0], v[:, 2]); s = .90 + .10 * np.sin(a * 15 + v[:, 1] * 9)
        else: s = np.full(len(v), .97)
        return (s * lerp(.80, 1.0, sstep(-.25, .30, v[:, 1])))[:, None]
    return c
def outer(f, d, r1=.62, r0=.26):
    """radius of the outermost surface of field f along direction d"""
    rr = np.arange(r1, r0, -.003); q = f(rr[:, None] * d); i = np.nonzero(q < 0)[0]; return rr[i[0]] if len(i) else r0
TILT = dict(sweep=.02, puffs=.36, afro=.10); PRESS = dict(sweep=.85, puffs=.95, afro=.62)
def band_arc(style, n=25):
    """ear-to-ear band over THIS hair: the fit-system table (n radii). Convex-smoothed so the band never dips."""
    f = hair_field(style, "band"); t = TILT[style]; a = np.linspace(-1.62, 1.62, n); D = np.stack([np.sin(a), np.cos(a) * math.cos(t), np.cos(a) * math.sin(t)], 1)
    rs = np.array([outer(skull, d) for d in D]); 
    def shell(d):                                      # puffs: follow the scalp hair, not the twin volumes
        return outer(I(.03, off(skull, .03), lambda p: p[:, 1] * 0 - 1) if style == "puffs" else f, d)
    rh = np.array([shell(d) for d in D]); r = rs + np.maximum((rh - rs) * PRESS[style], .014)
    r = np.maximum(r, r[::-1]); m = np.maximum.reduce([np.pad(r, 2, "edge")[i:i + n] for i in range(5)]); m = np.convolve(np.pad(m, 3, "edge"), np.ones(7) / 7, "valid"); return D, m + .010
def hair(style, var, tris=1500):
    f = hair_field(style, var)
    if var == "band":
        D, r = band_arc(style); g = path([tuple(x) for x in (D * (r + .012)[:, None])[::3]], [.034] * 9); f = I(.040, f, neg(g))
        e = [D[0] * (r[0] + .0), D[-1] * (r[-1] + .0)]
        for q in e: f = I(.05, f, neg(ell(q + A(0, -.02, 0), (.055, .085, .080))))
    big = style == "afro"; f2 = I(.012, f, neg(off(skull, -.035)))          # hollow: no hidden inside faces near the scalp
    p = mesh(f2, (-.54, -.36, -.48), (.54, .54, .42), .0125 if not big else .014, tris, SL["hair"], hair_col(style)); 
    keep = skull(p["v"][p["t"]].mean(1)) > -.030; p["t"] = p["t"][keep]; p = prune(p)
    P = [p]
    if style == "puffs" and var != "cap":
        c = A(*{"open": (.262, .245, -.050), "band": (.262, .225, -.135)}[var]); d = c / np.linalg.norm(c); q = c - d * .128
        th = math.atan2(math.hypot(d[0], d[2]), d[1]); R = (th, 0, 0); az = math.atan2(d[0], d[2]); M = rotm(0, az, 0) @ rotm(th, 0, 0); a = np.linspace(0, 2 * np.pi, 15)[:-1]
        P += [flipx(x) if s < 0 else x for s in (1, -1) for x in [tube((np.stack([np.sin(a), 0 * a, np.cos(a)], 1) * .066) @ M.T + q, .020, 7, SL["accent"], closed=True)]]
    return headp(ao(join(*P), [HEADM()], .16, 40, .80, tint=(.60, .52, .66)))
def prune(p):
    u, inv = np.unique(p["t"], return_inverse=True); q = {k: (p[k][u] if k in ("v", "n", "c", "s", "uv") else p[k]) for k in p}; q["t"] = inv.reshape(-1, 3); return q
_hm = {}
def HEADM():
    if "h" not in _hm: h = head(); _hm["h"] = xf(h, (0, -HEADY, 0))
    return _hm["h"]

# ---------------- headwear and devices ----------------
def earmuffs(style):
    D, r = band_arc(style); P = [tube(D * r[:, None], .023, 8, SL["hat2"], ry=.036)]
    P.append(tube((D * (r + .016)[:, None])[3:-3], .012, 6, SL["hat"], ry=.024))
    for s, i in ((1, -1), (-1, 0)):
        c = D[i] * (r[i] + .008) + A(0, -.022, 0); f = disp(ell(c, (.052, .092, .092)), lambda p: .005 * np.sin(p[:, 0] * 90) * np.sin(p[:, 1] * 80) * np.sin(p[:, 2] * 80))
        P += [mesh(f, c - .13, c + .13, .011, 330, SL["hat"]), mesh(ell(c + A(s * .046, 0, 0), (.022, .056, .056)), c - .12, c + .12, .010, 130, SL["hat2"])]
    return headp(ao(join(*P), [HEADM()], .14, 32, .6))
def beanie():
    H = cuffh; dome = I(.02, ell((0, .045, -.004), (.330, .368, .345)), lambda p: -(H(p) + .02)); az = lambda p: np.arctan2(p[:, 0], p[:, 2])
    rib = lambda k, h: (lambda p: h * np.abs(np.cos(az(p) * k / 2)) ** .6 * sstep(0, .10, np.hypot(p[:, 0], p[:, 2])))
    cuff = I(.040, off(skull, .092), lambda p: np.abs(H(p)) - .066); hollow = neg(off(skull, .004))
    P = [mesh(I(.008, disp(dome, rib(22, .012)), hollow), (-.42, -.14, -.42), (.42, .46, .42), .0125, 900, SL["hat"], lambda v: lerp(.84, 1, np.abs(np.cos(az(v) * 11)) ** .6)[:, None]),
         mesh(I(.008, disp(cuff, rib(30, .010)), hollow), (-.44, -.24, -.44), (.44, .36, .44), .0125, 760, SL["hat2"], lambda v: lerp(.86, 1, np.abs(np.cos(az(v) * 15)) ** .6)[:, None])]
    c = (0, .455, -.004); P.append(mesh(blobs(fib(46, c, (.066,) * 3), .030, .012), (-.13, .33, -.13), (.13, .58, .13), .010, 420, SL["fluff"]))
    for q in P[:2]: k = skull(q["v"][q["t"]].mean(1)) > .010; q["t"] = q["t"][k]
    return headp(ao(join(*[prune(q) for q in P]), [HEADM()], .16, 32, .65))
def cochlear(style, side):
    """behind-the-ear processor + cable + round coil. side +1 = the kid's left."""
    f = hair_field(style); d = A(.80, .34, -.50); d /= np.linalg.norm(d); rs = outer(skull, d); rh = min(outer(f, d), rs + .10); n = grad(skull, (d * rs)[None])[0]; c = d * rh + n * .004
    bean = path([(.302, .048, .022), (.312, .062, -.014), (.318, .040, -.052), (.316, -.012, -.070), (.304, -.052, -.062)], [.013, .017, .024, .026, .017])
    P = [mesh(bean, (.25, -.10, -.12), (.36, .10, .06), .007, 260, SL["fluff"]), mesh(path([(.327, .030, -.058), (.327, -.012, -.071), (.318, -.040, -.066)], [.018, .023, .016]), (.28, -.09, -.12), (.37, .08, .0), .007, 150, SL["accent"])]
    y = n; x = np.cross(y, A(0, 1, 0)); x /= np.linalg.norm(x); z = np.cross(x, y); M = np.stack([x, y, z], 1)
    disc = lambda pr, s: (lambda q: dict(q, v=q["v"] @ M.T + c, n=q["n"] @ M.T))(lathe(pr, 18, s))
    P += [disc([(.054, -.030), (.056, .006), (.048, .016), (.036, .018)], SL["accent"]), disc([(.037, .017), (.030, .021), (.015, .023), (.0005, .024)], SL["fluff"])]
    P.append(tube(np.array([(.322, .052, -.050), A(.345, .085, -.085), c + n * .034 + A(0, -.03, .03), c + n * .012]), .0075, 5, SL["dark"]))
    p = join(*P); p = flipx(p) if side < 0 else p; return headp(ao(p, [HEADM()], .08, 24, .5))

# ---------------- wheelchair ----------------
SEATY = .47
def wheelchair():
    M, K, D = SL["accent"], SL["metal"], SL["dark"]; body = []; X = .235
    body.append(mesh(box((0, SEATY, .02), (.215, .038, .235), .034), (-.27, .40, -.27), (.27, .54, .31), .014, 260, SL["trim"]))
    bk = lambda p: box((0, .72, -.215), (.205, .175, .030), .030, (-.10, 0, 0))(p) - .008 * np.cos(p[:, 0] * 14) ; body.append(mesh(bk, (-.27, .50, -.32), (.27, .95, -.12), .014, 260, SL["trim"]))
    for s in (1, -1):
        x = s * X
        body.append(tube(rnd([(x, .93, -.36), (x, .93, -.255), (x, .43, -.205), (x, .43, .235), (x * .86, .30, .335), (x * .72, .135, .40)], .06), .019, 8, M))
        body.append(tube([(x, .93, -.40), (x, .93, -.30)], .026, 8, D)); body.append(tube(rnd([(x, .43, -.14), (x, .20, -.10), (x * .95, .20, .235), (x, .42, .20)], .06), .015, 7, M))
        ag = mesh(box((s * (X + .012), .575, -.03), (.022, .020, .155), .018), (s * X - .06, .52, -.22), (s * X + .08, .63, .16), .011, 90, D); body += [ag, tube([(x, .44, -.13), (x, .565, -.13)], .013, 6, K), tube([(x, .44, .08), (x, .565, .08)], .013, 6, K)]
        body.append(tube([(x * .95, .20, .235), (x * .95, .085, .255)], .013, 6, K)); a = np.linspace(0, 2 * np.pi, 13)[:-1]; body.append(tube(np.stack([0 * a + x * .95, .055 + .040 * np.cos(a), .26 + .040 * np.sin(a)], 1), .020, 7, D, closed=True))
        body.append(mesh(box((x * .95, .055, .26), (.014, .034, .034), .012), (x * .95 - .05, 0, .2), (x * .95 + .05, .12, .33), .012, 40, K))
    body.append(mesh(box((0, .120, .455), (.165, .014, .085), .014, (.18, 0, 0)), (-.2, .06, .34), (.2, .18, .58), .012, 130, D)); body.append(tube([(-X * .72, .135, .40), (X * .72, .135, .40)], .014, 7, K)); body.append(tube([(-X, .33, -.09), (X, .33, -.09)], .016, 7, K))
    R = .325; a = np.linspace(0, 2 * np.pi, 29)[:-1]; ring = lambda rr, x: np.stack([0 * a + x, rr * np.cos(a), rr * np.sin(a)], 1)
    w = [tube(ring(R - .024, 0), .026, 8, D, closed=True), tube(ring(R - .052, 0), .014, 6, M, closed=True), tube(ring(R - .062, .044), .010, 6, K, closed=True), tube([(-.02, 0, 0), (.055, 0, 0)], .034, 10, M)]
    for i in range(10):
        t = i / 10 * 2 * math.pi; w.append(tube([(0, .02 * math.cos(t), .02 * math.sin(t)), (0, (R - .05) * math.cos(t + .18), (R - .05) * math.sin(t + .18))], .0055, 4, K))
    guard = lathe([(.05, .010), (.12, .012), (.185, .010), (.19, .004)], 5 * 4, M); wheel = join(*w)
    return ao(join(*body), [], .22, 32, .7, ground=True), ao(wheel, [], .06, 24, .5)
WHEEL = (.300, .325, -.085)
def rnd(pts, r, n=4):
    """polyline with rounded corners"""
    P = [A(*p) for p in pts]; O = [P[0]]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]; u = (a - b); v = (c - b); lu, lv = np.linalg.norm(u), np.linalg.norm(v); k = min(r, lu * .45, lv * .45); s, e = b + u / lu * k, b + v / lv * k
        O += [(1 - t) ** 2 * s + 2 * t * (1 - t) * b + t * t * e for t in np.linspace(0, 1, n)]
    return np.array(O + [P[-1]])

# ---------------- pet: fox pup ----------------
def fox():
    O, O2, CR, BR, BK = map(lambda h: A(*hx(h)), (0xF08A3C, 0xD96A22, 0xFFF3E2, 0x5A3A2E, 0x2A2030))
    hd = U(.05, ell((0, .455, .150), (.172, .150, .150)), sym(ell((.095, .415, .175), (.085, .072, .085))), cap((0, .415, .25), (0, .405, .325), .062, .040))
    ear = sym(lambda p: I(.01, cap((.098, .555, .115), (.142, .715, .090), .068, .020), neg(cap((.105, .565, .170), (.145, .700, .125), .040, .006)))(p)); body = U(.06, ell((0, .235, -.075), (.118, .115, .185)), ell((0, .27, .050), (.105, .120, .095)), ell((0, .235, -.17), (.112, .115, .10)))
    legs = U(.02, sym(cap((.066, .20, .070), (.068, .045, .080), .046, .040)), sym(cap((.070, .18, -.185), (.074, .045, -.175), .058, .040)), sym(ell((.068, .032, .098), (.044, .034, .056))), sym(ell((.074, .032, -.155), (.044, .034, .056))))
    tail = path([(0, .26, -.24), (.05, .24, -.36), (.10, .33, -.46), (.10, .47, -.47), (.06, .57, -.40)], [.035, .070, .098, .088, .014]); f = I(.006, U(.030, U(.035, hd, body), ear, legs, tail), neg(plane((0, 1, 0), .004)))
    def col(v):
        x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]; c = lerp(O2, O, sstep(.05, .45, y)[:, None]); m = lambda k, t: c * (1 - k[:, None]) + t * k[:, None]
        isT = (z < -.27) | ((z < -.22) & (y > .33)); c = m(sstep(.455, .475, y) * isT, CR)
        ck = sstep(.014, -.014, ell((.105, .375, .22), (.085, .078, .13))(np.stack([x, y, z], 1))) * (z > .05); c = m(np.maximum(ck, sstep(.012, -.012, ell((0, .385, .32), (.065, .042, .10))(v))), CR)
        ch = sstep(.012, -.012, ell((0, .25, .15), (.075, .115, .08))(v)) * (y < .37); c = m(ch, CR); c = m(sstep(.115, .095, y) * (~isT), BR)
        c = m(sstep(.635, .66, y) * (z > 0), BR); inn = sstep(.010, -.004, cap((.105, .575, .150), (.140, .680, .120), .030, .006)(np.stack([x, y, z], 1))); return m(inn, A(1, .80, .74))
    P = [mesh(f, (-.26, -.01, -.62), (.26, .78, .42), .0115, 3000, SL["fixed"], col)]
    e = [ell((.074, .462, .278), (.027, .034, .019), (0, .32, 0)), ell((.083, .476, .2965), (.009, .010, .006)), ell((0, .424, .366), (.021, .015, .014))]
    for g, c, n in ((sym(e[0]), BK, 200), (sym(e[1]), A(1, 1, 1), 40), (e[2], BK, 60)): P.append(mesh(g, (-.13, .38, .22), (.13, .53, .40), .0055, n, SL["fixed"], tuple(c)))
    P[1]["n"] = P[1]["n"]; return ao(join(*P), [], .22, 48, .55, ground=True, tint=(.80, .62, .66))

# ---------------- props ----------------
SNOW, SNOW2 = A(*hx(0xEEF4FB)), A(*hx(0xB9CDEB))
def snowcol(v, n=None): return np.tile(SNOW, (len(v), 1))
def pine(seed=0, H=3.3, layers=5):
    P = []; g0, g1 = A(*hx(0x1F5A48)), A(*hx(0x4C9E77)); rng = np.random.default_rng(seed + 5); F = []
    for i in range(layers):
        t = i / (layers - 1); y0 = lerp(.42, H * .70, t ** .92); h = lerp(1.15, .95, t); R = lerp(1.02, .40, t ** .9); ph = rng.uniform(0, 6.28); n = [9, 8, 7, 6, 5][i]
        def layer(p, y0=y0, h=h, R=R, ph=ph, n=n):
            az = np.arctan2(p[:, 0], p[:, 2]); rho = np.hypot(p[:, 0], p[:, 2]); lob = np.sqrt(np.cos((az * n + ph) / 2) ** 2 + .02); u = np.clip((p[:, 1] - y0) / h, -.4, 1)
            prof = R * (1 - np.clip(u, 0, 1)) ** .82 * (1 - .20 * (1 - lob) * (1 - np.clip(u, 0, 1))); side = (rho - prof) * .72; droop = y0 - .10 * lob * (rho / R) ** 2 + .16 * (1 - (rho / R)) ** 1.0; return smax(smax(side, (droop - p[:, 1]) * .8, .11), p[:, 1] - y0 - h * .97, .10) - .025
        F.append((layer, y0, h, R, ph, n))
    for i, (f, y0, h, R, ph, n) in enumerate(F):
        lo, hi = (-R - .16, y0 - .25, -R - .16), (R + .16, y0 + h + .35, R + .16); keep = F[i + 1][0] if i + 1 < len(F) else None; vx = .032 if R > .6 else .024
        q = mesh(f, lo, hi, vx, int(lerp(620, 260, i / 4)), SL["fixed"], lambda v, y0=y0, h=h, R=R: lerp(g0, g1, (sstep(y0 - .1, y0 + h * .45, v[:, 1]) * .45 + .55 * sstep(R * .35, R, np.hypot(v[:, 0], v[:, 2])))[:, None])); P.append(q)
        wob = lambda p, y0=y0, h=h, ph=ph, n=n: y0 + h * ((.24 if y0 < H * .6 else .36) - .07 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * n + ph) + .035 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 3 + ph))
        s = I(.09, off(f, .055), lambda p, w=wob: (w(p) - p[:, 1]) * .8); q = mesh(s, lo, hi, vx, int(lerp(560, 260, i / 4)), SL["fixed"], snowcol)
        P.append(q)
    for i in range(len(P)):                             # drop triangles buried in the next layer up
        k = i // 2
        if k + 1 < len(F): m = F[k + 1][0](P[i]["v"][P[i]["t"]].mean(1)) > -.05; P[i]["t"] = P[i]["t"][m]; P[i] = prune(P[i])
    P.append(lathe([(.17, 0), (.13, .12), (.11, .5)], 9, SL["fixed"], tuple(hx(0x7A4F35)))); P.append(mesh(I(.02, ell((0, -.02, 0), (.34, .13, .32)), neg(plane((0, 1, 0), 0))), (-.4, -.02, -.4), (.4, .16, .4), .03, 90, SL["fixed"], snowcol))
    return ao(join(*P), [], .7, 40, .8, ground=True, tint=(.50, .66, .92))
def bench():
    W0, W1, IR = 0xB9774A, 0x9A5E38, tuple(hx(0x3B4668)); P = []; rng = np.random.default_rng(2)
    for i in range(3): P.append(mesh(box((0, .455, -.17 + i * .165), (.80, .030, .072), .024), (-.85, .4, -.27), (.85, .52, .27), .02, 110, SL["fixed"], tuple(A(*hx(W0)) * rng.uniform(.92, 1.05))))
    for i in range(2): P.append(mesh(box((0, .69 + i * .19, -.275 - i * .035), (.80, .075, .028), .024, (-.18, 0, 0)), (-.85, .55, -.4), (.85, 1.0, -.2), .02, 110, SL["fixed"], tuple(A(*hx(W0)) * rng.uniform(.92, 1.05))))
    for s in (1, -1):
        x = s * .62; P += [tube(rnd([(x, 0, .22), (x, .40, .19), (x, .42, -.20), (x, 1.00, -.335)], .08), .032, 8, SL["fixed"], IR), tube(rnd([(x, 0, -.30), (x, .42, -.20)], .05), .032, 8, SL["fixed"], IR), tube(rnd([(x, .42, .20), (x * 1.0, .66, .24), (x, .68, -.02), (x, .66, -.25)], .08), .028, 8, SL["fixed"], IR)]
    seat = I(.03, U(.08, ell((-.30, .475, .0), (.42, .085, .23)), ell((.30, .475, -.03), (.36, .060, .20)), ell((.62, .475, -.02), (.18, .05, .2))), neg(plane((0, 1, 0), .478)))
    top = U(.05, *[ell((x, .985, -.33), (.17, r, .055)) for x, r in ((-.68, .035), (-.42, .055), (-.12, .045), (.18, .060), (.46, .042), (.69, .035))]); P += [mesh(seat, (-.85, .44, -.3), (.85, .6, .3), .018, 260, SL["fixed"], snowcol), mesh(top, (-.9, .9, -.42), (.9, 1.07, -.24), .015, 260, SL["fixed"], snowcol)]
    return ao(join(*P), [], .40, 40, .75, ground=True, tint=(.55, .58, .86))
def lamp():
    N, N2 = tuple(hx(0x33406B)), tuple(hx(0x46568C)); F = SL["fixed"]; P = [lathe([(.20, 0), (.20, .06), (.165, .09), (.15, .20), (.085, .26), (.060, .34), (.045, .50), (.040, 1.0), (.040, 1.90), (.062, 1.93), (.062, 1.98), (.040, 2.02), (.05, 2.14), (.15, 2.20), (.165, 2.24)], 12, F, N)]
    P.append(lathe([(.125, 2.24), (.165, 2.42), (.185, 2.60)], 6, SL["glow"], tuple(hx(0xFFC766))))
    for i in range(6): a = i / 6 * 2 * math.pi; P.append(tube([(.135 * math.sin(a), 2.23, .135 * math.cos(a)), (.195 * math.sin(a), 2.61, .195 * math.cos(a))], .016, 6, F, N2))
    P.append(lathe([(.215, 2.585), (.235, 2.60), (.225, 2.635), (.12, 2.78), (.03, 2.84), (.030, 2.90), (.0005, 2.92)], 12, F, N))
    s = I(.03, ell((0, 2.665, 0), (.250, .215, .250)), neg(lambda p: p[:, 1] - 2.665 - .02 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 4))); P.append(mesh(s, (-.3, 2.6, -.3), (.3, 2.95, .3), .018, 300, F, snowcol))
    w = blobs(fib(1, (0, 9, 0), (0, 0, 0)), .01, .01); a = np.linspace(0, 2 * np.pi, 13)[:-1]; wc = np.stack([.125 * np.sin(a), 1.62 + .125 * np.cos(a), 0 * a + .055], 1); P.append(mesh(blobs(wc, .047, .012), (-.2, 1.42, -.02), (.2, 1.82, .13), .012, 420, F, tuple(hx(0x2F7A5B))))
    bow = U(.012, sym(ell((.050, 1.500, .108), (.046, .030, .020), (0, 0, .35))), ell((0, 1.497, .115), (.020, .020, .020)), sym(cap((.012, 1.49, .108), (.042, 1.41, .108), .016, .020))); P.append(mesh(bow, (-.12, 1.36, .06), (.12, 1.56, .16), .008, 240, F, tuple(hx(0xC1443F))))
    P.append(mesh(I(.02, ell((0, -.02, 0), (.33, .11, .33)), neg(plane((0, 1, 0), 0))), (-.4, -.02, -.4), (.4, .14, .4), .03, 90, F, snowcol)); return ao(join(*P), [], .40, 40, .7, ground=True, tint=(.55, .58, .86))
def cabin():
    """corner of a log cabin for the style scene: warm window, snowy roof edge"""
    P = []; F = SL["fixed"]; L0 = A(*hx(0xA8653C)); rng = np.random.default_rng(1)
    for i in range(9):
        y = .14 + i * .27; c = tuple(L0 * rng.uniform(.90, 1.06)); P.append(tube([(-.18, y, 0), (.9, y, 0), (2.6, y, 0)], .145, 9, F, c)); P.append(tube([(0, y + .135, .18), (0, y + .135, -1.0), (0, y + .135, -2.2)], .145, 9, F, tuple(A(*c) * .92)))
    fr = tuple(hx(0xFFF1DC)); P.append(mesh(box((1.35, 1.35, .13), (.42, .46, .03), .02), (.85, .8, .05), (1.85, 1.9, .2), .03, 60, SL["glow"], tuple(hx(0xFFC766))))
    for c, h in (((1.35, 1.84, .16), (.52, .055, .06)), ((1.35, .86, .17), (.56, .06, .09)), ((.88, 1.35, .16), (.055, .5, .06)), ((1.82, 1.35, .16), (.055, .5, .06)), ((1.35, 1.35, .16), (.028, .46, .045)), ((1.35, 1.38, .16), (.42, .028, .045))): P.append(mesh(box(c, h, .025), A(*c) - A(*h) - .05, A(*c) + A(*h) + .05, .022, 60, F, fr))
    P.append(mesh(I(.03, U(.06, ell((1.15, .93, .19), (.30, .075, .085)), ell((1.55, .93, .19), (.28, .060, .085))), neg(plane((0, 1, 0), .915))), (.7, .85, .05), (2, 1.05, .32), .022, 160, F, snowcol))
    slope = .62; P.append(mesh(box((1.15, 2.66, -.35), (1.75, .07, 1.05), .05, (slope * .62, 0, 0)), (-.75, 1.9, -1.6), (3.0, 3.5, .9), .05, 160, F, tuple(hx(0x7C4630))))
    sn = lambda p: box((1.15, 2.80, -.37), (1.80, .13, 1.10), .11, (slope * .62, 0, 0))(p) - .035 * np.sin(p[:, 0] * 5) * sstep(.2, .7, p[:, 2]); P.append(mesh(sn, (-.85, 1.9, -1.7), (3.1, 3.7, 1.0), .05, 700, F, snowcol))
    for i, x in enumerate(np.linspace(-.5, 2.8, 12)): l = [.16, .28, .20, .34, .15, .24][i % 6]; z = .60; P.append(tube([(x, 2.36, z), (x, 2.36 - l, z)], [.032, .004], 6, F, tuple(hx(0xDCEBFA))))
    return ao(join(*P), [], .6, 40, .8, ground=True, tint=(.52, .50, .82))
