"""sheet.py: contact sheet renderer (EEVEE). python sheet.py -- out.png name [name...]  see SETS"""
import os, sys, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import get, KEY; from rig import *
HEX = lambda h: A(*hx(h))
LOOKS = {"mia": dict(skin=0xD8A072, hair=0x2B1B17, main=0xE4574F, trim=0xFFC54D, pants=0x3B5B9A, boot=0x8A5A3A, dark=0x3A2D3A, fluff=0xFFF3E4, mitten=0xFFC54D, hat=0x3FA7A0, hat2=0xFFF0D8, metal=0xB8C4D6, accent=0x8E5BD0, face="a"),
 "leo": dict(skin=0x87512F, hair=0x33201A, main=0x2F8F8A, trim=0xF6E7C8, pants=0x46507E, boot=0xC1443F, dark=0x33293A, fluff=0xFFF3E4, mitten=0xE4574F, hat=0xE4574F, hat2=0xFFE2B0, metal=0xB8C4D6, accent=0x2F9BE6, face="b"),
 "sam": dict(skin=0xF5CFB0, hair=0x8A4B22, main=0x4C7FD0, trim=0xF9D35B, pants=0x4A4F63, boot=0x6E4630, dark=0x33293A, fluff=0xFFF3E4, mitten=0xF08A3C, hat=0xF08A3C, hat2=0xFFF0D8, metal=0xB8C4D6, accent=0xE4574F, face="c"),
 "zuri": dict(skin=0x663C22, hair=0x1F1512, main=0xF2B23A, trim=0x8E5BD0, pants=0x6A4C93, boot=0x3B5B9A, dark=0x33293A, fluff=0xFFF3E4, mitten=0x8E5BD0, hat=0x8E5BD0, hat2=0xF9D35B, metal=0xB8C4D6, accent=0xF25C9A, face="d")}
def paint(p, look):
    q = dict(p); pal = np.ones((256, 3)); [pal.__setitem__(SL[k], HEX(v)) for k, v in look.items() if k in SL]; q["c"] = p["c"] * pal[p["s"]]; return q
def kid(look, g=3, hair="puffs", var="open", extra=(), R=RELAX, root=(0, 0, 0), wear=("jacket", "mitts", "pants", "boots")):
    L = LOOKS[look]; ps = [get(n) for n in ("head", "brows", f"hair_{hair}.{var}") + tuple(wear) + tuple(extra)]; b = [pose(bind(p, g), g, R, root) for p in ps]
    return [paint(join(*b), L), dict(pose(bind(get("face"), g), g, R, root), tex=L["face"], base=HEX(L["skin"]))]
def seat_root(g):
    j, o, S = joints(g); return (0, .585 * chair_scale(g) - o["hips"][1] + .02, -.03 - .0)
chair_scale = lambda g: {1: .86, 2: .92, 3: .98, 4: 1.04, 5: 1.10}[g]
def chair(look, g):
    b, w = get("chair"); s = chair_scale(g); L = LOOKS[look]; P = [xf(b, s=s)]
    for q in (1, -1): x = w if q > 0 else flipx(w); P.append(xf(x, (WHEEL[0] * q * s, WHEEL[1] * s, WHEEL[2] * s), s=s))
    return [paint(join(*P), dict(L, trim=0x3F4A6B))]
def at(ps, t=(0, 0, 0), ry=0, s=1): return [xf(p, t, (0, ry, 0), s) for p in ps]
def solo(n, **k): return [paint(get(n), dict(k))]
# ---- scene
def material(name, glow=False, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = .75; b.inputs["Specular IOR Level"].default_value = .25
    at = nt.nodes.new("ShaderNodeVertexColor"); at.layer_name = "Col"; g = nt.nodes.new("ShaderNodeGamma"); g.inputs[1].default_value = 2.2; nt.links.new(at.outputs[0], g.inputs[0]); src = g.outputs[0]
    if tex:
        im = nt.nodes.new("ShaderNodeTexImage"); im.image = bpy.data.images.load(tex); mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; nt.links.new(im.outputs["Alpha"], mx.inputs[0]); nt.links.new(src, mx.inputs[6]); nt.links.new(im.outputs["Color"], mx.inputs[7]); src = mx.outputs[2]
    nt.links.new(src, b.inputs["Base Color"])
    b.inputs["Subsurface Weight"].default_value = 0
    if glow: nt.links.new(src, b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1.6
    return m
def render(path, items, W, H, cam, look, span, sun=(-.5, .9, .8), bg=0xDCE7F3, ground=False, samples=16):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; M = {}
    for i, p in enumerate(items):
        tex = p.pop("tex", None) if "tex" in p else None
        if tex: p["c"] = np.tile(p["base"], (len(p["v"]), 1))
        if tex: to_obj(f"o{i}", p, material("f", tex=os.path.join(os.path.dirname(os.path.abspath(__file__)), "../web/faces", f"face_{tex}.png")), uv=True); continue
        gl = p["s"][p["t"][:, 0]] == SL["glow"]
        for k in (False, True):
            t = p["t"][gl == k]
            if len(t): M.setdefault(k, material("m%d" % k, k)); to_obj(f"o{i}{k}", dict(p, t=t), M[k])
    B = lambda v: Vector((v[0], -v[2], v[1]))
    if ground: bpy.ops.mesh.primitive_plane_add(size=80); o = bpy.context.object; m = bpy.data.materials.new("g"); m.use_nodes = True; m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*[x ** 2.2 for x in hx(bg)], 1); m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1; o.data.materials.append(m)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (*[x ** 2.2 for x in hx(bg)], 1); w.node_tree.nodes["Background"].inputs[1].default_value = .75
    for d, e, c in ((sun, 2.6, (1, .93, .82)), ((.9, .3, .5), .5, (.7, .8, 1)), ((.2, .5, -1), 1.1, (.8, .88, 1))):
        l = bpy.data.lights.new("s", "SUN"); l.energy = e; l.color = c; l.angle = .15; o = bpy.data.objects.new("s", l); o.rotation_euler = B(d).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(o)
    c = bpy.data.cameras.new("c"); c.type = "ORTHO"; c.ortho_scale = span; o = bpy.data.objects.new("c", c); o.location = B(cam); o.rotation_euler = (B(cam) - B(look)).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(o); sc.camera = o
    sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = samples; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.view_settings.view_transform = "Standard"; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
def row(*groups, dx=1.1, ry=.0):
    n = len(groups); return [p for i, g in enumerate(groups) for p in at(g, ((i - (n - 1) / 2) * dx, 0, 0), ry)]
def S_kids():
    a = row(kid("mia", 1, "puffs", "band", ["earmuffs.puffs"]), kid("sam", 1, "sweep", "open", ["ci_L.sweep"]), kid("leo", 3, "afro", "band", ["earmuffs.afro"], WAVE), kid("sam", 5, "sweep", "cap", ["beanie"]), kid("zuri", 5, "puffs", "open", ["ci_R.puffs"]), ry=.35)
    return a, 1500, 640, (0, 1.5, 8), (0, 1.0, 0), 5.6
def S_heads():
    G = []
    for s, l in (("puffs", "mia"), ("afro", "leo"), ("sweep", "sam")):
        for v, e in (("open", ["ci_L." + s]), ("band", ["earmuffs." + s]), ("cap", ["beanie"])): G.append(kid(l, 3, s, v, e, wear=("jacket",)))
    a = [p for i, g in enumerate(G) for p in at(g, ((i - 4) * .95, .0, 0), .55)] + [p for i, g in enumerate(G) for p in at(g, ((i - 4) * .95, -1.25, 0), 2.2)]
    return a, 1700, 560, (0, 1.05, 8), (0, .98, 0), 8.7
def S_chair():
    a = []
    for i, (l, g, h, ry) in enumerate((("mia", 1, "puffs", .6), ("sam", 5, "sweep", .6), ("zuri", 3, "afro", 1.5), ("leo", 3, "puffs", 2.5))): a += at(kid(l, g, h, "open", ["ci_L." + h], SIT, seat_root(g)) + chair(l, g), ((i - 1.5) * 1.35, 0, 0), ry)
    return a, 1500, 620, (0, 1.9, 8), (0, .85, 0), 5.6
def S_props():
    a = at(solo("fox"), (-3.1, 0, .6), .6, 1.6) + at(solo("fox"), (-1.9, 0, .6), 2.4, 1.6) + at(solo("bench"), (-.3, 0, .3), .35) + at(solo("lamp"), (1.2, 0, 0), .3) + at(solo("pine"), (2.9, 0, -.3))
    return a, 1500, 720, (0, 2.6, 8), (0, 1.6, 0), 7.9
def S_cabin(): return solo("cabin"), 900, 700, (-1, 2.2, 8), (1.1, 1.6, 0), 5
if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]
    for n in a[1:]: render(f"{a[0]}/{n}.png", *globals()["S_" + n](), ground=False)
