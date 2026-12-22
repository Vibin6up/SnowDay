"""export.py: parts -> GLB (Blender's own glTF exporter, EXT_meshopt_compression). Also writes sizes.json, rig.json, fit.json."""
import os, sys, json, gzip; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import get; from rig import *
from mathutils import Euler, Matrix
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../out"); os.makedirs(OUT, exist_ok=True); REP = {}
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True); m = bpy.data.materials.new("clay"); m.use_nodes = True; return m
def lod(p, r):
    """LOD1: decimate, then take normals / colour / weights from the nearest full-detail vertex"""
    v, t = _dec(p["v"], p["t"], max(12, int(len(p["t"]) * r))); from mathutils.kdtree import KDTree; k = KDTree(len(p["v"])); [k.insert(x, i) for i, x in enumerate(p["v"])]; k.balance()
    ix = np.array([k.find(x)[1] for x in v]); return dict(v=v, t=t, n=p["n"][ix], c=p["c"][ix], s=p["s"][ix], uv=p["uv"][ix], w=None if p["w"] is None else p["w"][ix])
from clay import _dec
def armature():
    a = bpy.data.armatures.new("rig"); ob = bpy.data.objects.new("rig", a); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; bpy.ops.object.mode_set(mode="EDIT")
    for b in BONES:                                     # every bone points straight up: rest rotation = identity in glTF
        e = a.edit_bones.new(b); x, y, z = J[b]; e.head = (x, -z, y); e.tail = (x, -z, y + .05); e.roll = 0
        if b in PAR: e.parent = a.edit_bones[PAR[b]]
    bpy.ops.object.mode_set(mode="OBJECT"); return ob
CLIPS = {   # name: (seconds, loop, {bone: [(t, (rx, ry, rz)), ...]}, {root: [(t, (x, y, z))]})  in game axes
 "idle": (2.4, {"spine": [(0, (0, 0, .012)), (1.2, (.025, 0, -.012)), (2.4, (0, 0, .012))], "head": [(0, (0, .06, 0)), (1.2, (-.02, -.06, .02)), (2.4, (0, .06, 0))], "armL": [(0, (0, 0, -.20)), (1.2, (0, 0, -.16)), (2.4, (0, 0, -.20))], "armR": [(0, (0, 0, .20)), (1.2, (0, 0, .16)), (2.4, (0, 0, .20))], "foreL": [(0, (-.18, 0, -.05))], "foreR": [(0, (-.18, 0, .05))]}, []),
 "walk": (.72, {"thighL": [(0, (-.52, 0, 0)), (.36, (.42, 0, 0)), (.72, (-.52, 0, 0))], "thighR": [(0, (.42, 0, 0)), (.36, (-.52, 0, 0)), (.72, (.42, 0, 0))], "shinL": [(0, (.10, 0, 0)), (.18, (.18, 0, 0)), (.36, (.30, 0, 0)), (.54, (.95, 0, 0)), (.72, (.10, 0, 0))], "shinR": [(0, (.30, 0, 0)), (.18, (.95, 0, 0)), (.36, (.10, 0, 0)), (.54, (.18, 0, 0)), (.72, (.30, 0, 0))],
    "armL": [(0, (.55, 0, -.22)), (.36, (-.55, 0, -.22)), (.72, (.55, 0, -.22))], "armR": [(0, (-.55, 0, .22)), (.36, (.55, 0, .22)), (.72, (-.55, 0, .22))], "foreL": [(0, (-.45, 0, 0))], "foreR": [(0, (-.45, 0, 0))], "spine": [(0, (.06, .10, 0)), (.36, (.06, -.10, 0)), (.72, (.06, .10, 0))], "head": [(0, (-.04, -.08, 0)), (.36, (-.04, .08, 0)), (.72, (-.04, -.08, 0))]}, [(0, (0, 0, 0)), (.18, (0, .035, 0)), (.36, (0, 0, 0)), (.54, (0, .035, 0)), (.72, (0, 0, 0))]),
 "wave": (1.4, {"armL": [(0, (0, 0, -.20))], "foreL": [(0, (-.18, 0, -.05))], "armR": [(0, (0, 0, .20)), (.12, (0, 0, .34)), (.36, (0, .1, -2.05)), (1.15, (0, .1, -2.05)), (1.4, (0, 0, .20))], "foreR": [(0, (-.18, 0, .05)), (.36, (0, 0, -.55)), (.55, (0, 0, .10)), (.75, (0, 0, -.60)), (.95, (0, 0, .10)), (1.15, (0, 0, -.45)), (1.4, (-.18, 0, .05))], "head": [(0, (0, 0, 0)), (.4, (0, 0, -.09)), (1.1, (0, 0, -.06)), (1.4, (0, 0, 0))]}, []),
 "chair_push": (1.1, dict({k: [(0, v)] for k, v in SIT.items() if k[:5] in ("thigh", "shinL", "shinR")}, spine=[(0, (.02, 0, 0)), (.45, (.20, 0, 0)), (1.1, (.02, 0, 0))], head=[(0, (0, 0, 0)), (.45, (-.16, 0, 0)), (1.1, (0, 0, 0))],
    armL=[(0, (.75, 0, .06)), (.45, (-.10, 0, .02)), (.75, (.15, 0, -.18)), (1.1, (.75, 0, .06))], armR=[(0, (.75, 0, -.06)), (.45, (-.10, 0, -.02)), (.75, (.15, 0, .18)), (1.1, (.75, 0, -.06))], foreL=[(0, (-1.25, 0, -.30)), (.45, (-.45, 0, -.30)), (.75, (-.75, 0, -.2)), (1.1, (-1.25, 0, -.30))], foreR=[(0, (-1.25, 0, .30)), (.45, (-.45, 0, .30)), (.75, (-.75, 0, .2)), (1.1, (-1.25, 0, .30))]), [])}
def animate(ob):
    fps = 30; bpy.context.scene.render.fps = fps; ob.animation_data_create()
    for name, (dur, tr, root) in CLIPS.items():
        act = bpy.data.actions.new(name); ob.animation_data.action = act
        for b in ob.pose.bones: b.rotation_mode = "QUATERNION"; b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
        for b in BONES[1:]:                             # each clip keys every bone, so clips never leak into one another
            for t, e in tr.get(b, [(0, (0, 0, 0))]): pb = ob.pose.bones[b]; pb.rotation_quaternion = Euler(e, "XYZ").to_quaternion(); pb.keyframe_insert("rotation_quaternion", frame=t * fps)
        for t, l in root: pb = ob.pose.bones["root"]; pb.location = l; pb.keyframe_insert("location", frame=t * fps)
        tk = ob.animation_data.nla_tracks.new(); tk.name = name; tk.strips.new(name, 0, act); tk.mute = True
    ob.animation_data.action = None
def save(name, comp=True, anim=False):
    f = f"{OUT}/{name}.glb"; kw = dict(filepath=f, export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT", export_animations=anim, export_apply=False, export_extras=True, export_skins=True, export_def_bones=False, export_optimize_animation_size=False)
    if anim: kw["export_animation_mode"] = "NLA_TRACKS"
    if comp: kw.update(export_meshopt_compression_enable=True)
    bpy.ops.export_scene.gltf(**kw); b = open(f, "rb").read(); return len(b), len(gzip.compress(b, 9))
def kitfile(name, parts, rigged=False, anim=False, uv=(), lods=(1,)):
    def fill():
        m = reset(); arm = armature() if rigged else None
        for n, p in parts.items():
            for l in lods: to_obj(("m_" if rigged else "") + n + ("" if l == 1 else "@1"), p if l == 1 else lod(p, l), m, BONES, n in uv, arm)
        if rigged:
            for k, (b, pos) in SOCK.items():
                e = bpy.data.objects.new("sock_" + k, None); bpy.context.scene.collection.objects.link(e); e.parent = arm; e.parent_type = "BONE"; e.parent_bone = b; h = J[b]; e.matrix_parent_inverse = Matrix.Identity(4)
                q = A(*pos) - (A(*h) if b != "head" else 0); e.location = (q[0], q[1] - .05, q[2]); e.rotation_euler = (-math.pi / 2, 0, 0)
        if anim: animate(arm)
    fill(); raw = save(name, False, anim); os.makedirs(OUT + "/raw", exist_ok=True); os.replace(f"{OUT}/{name}.glb", f"{OUT}/raw/{name}.glb"); fill(); c = save(name, True, anim)
    REP[name] = dict(tris={n: len(p["t"]) for n, p in parts.items()}, verts=sum(len(p["v"]) for p in parts.values()), total_tris=sum(len(p["t"]) for p in parts.values()), raw_kb=round(raw[0] / 1024, 1), raw_gz_kb=round(raw[1] / 1024, 1), kb=round(c[0] / 1024, 1), gz_kb=round(c[1] / 1024, 1))
L = (1, .42)
kitfile("kid_base", {n: get(n) for n in ("head", "brows", "face", "jacket", "mitts", "pants", "boots")}, True, True, ("face",))
for s in STY: kitfile("hair_" + s, {v: get(f"hair_{s}.{v}") for v in ("open", "band", "cap")}, True)
kitfile("headwear", {**{f"earmuffs.{s}": get(f"earmuffs.{s}") for s in STY}, "beanie": get("beanie")}, True)
kitfile("devices", {f"{d}.{s}": get(f"{d}.{s}") for d in ("ci_L", "ci_R") for s in STY}, True)
b, w = get("chair"); kitfile("wheelchair", {"frame": b, "wheel": w}); kitfile("fox", {"fox": get("fox")})
kitfile("props", {n: get(n) for n in ("pine", "bench", "lamp")}); kitfile("cabin", {"cabin": get("cabin")})
kitfile("kid_base_lod1", {n: (get(n) if n in ("face", "brows") else lod(get(n), .42)) for n in ("head", "brows", "face", "jacket", "mitts", "pants", "boots")}, True, False, ("face",))
json.dump(REP, open(f"{OUT}/sizes.json", "w"), indent=1)
json.dump(dict(bones=BONES, parent=PAR, joints=J, sockets={k: [b, list(map(float, p))] for k, (b, p) in SOCK.items()}, slots=SL, grades=GRADE, const=dict(HIPY=HIPY, KNEE=KNEE, NECK=NECK, HEADY=HEADY), wheel=WHEEL), open(f"{OUT}/rig.json", "w"), indent=1)
fit = {}
for s in STY: D, r = band_arc(s); f = hair_field(s); fit[s] = dict(tilt=TILT[s], band=[round(float(x), 3) for x in r[::2]], top=round(float(outer(f, A(0, 1, 0))), 3))
json.dump(fit, open(f"{OUT}/fit.json", "w"), indent=1)
for k, v in REP.items(): print("SIZE", k, v["total_tris"], "tris", v["verts"], "verts raw", v["raw_kb"], "raw+gz", v["raw_gz_kb"], "meshopt", v["kb"], "meshopt+gz", v["gz_kb"])
