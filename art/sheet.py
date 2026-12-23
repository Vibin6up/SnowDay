"""sheet.py: review pictures of EXPORTED files, rendered by Blender (Cycles). Run through tools/art.sh sheet.

    blender -b --factory-startup --python art/sheet.py -- <kit dir> <out dir> <job.json>

job.json = {"tiles": [{"name": "lantern_day", "preset": "golden", "w": 640, "h": 640, "cam": [x, y, z], "look": [x, y, z], "fov": 28,
                       "ground": true, "items": [{"id": "prop_lantern", "lod": 0, "at": [0, 0, 0], "ry": 0.5, "scale": 1,
                                                  "palette": {"hat": "#C1443F"}, "shapes": {"x_smile": 1}}]}]}
It reads the GLB files with the checker's reader and paints palette slots, baked shade and surface families the
way the game's shared material does, so the picture shows what ships. This is the "ideal light" reference; the
three.js viewer (art/viewer) is what children see. Both go side by side on the review sheets.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "tools", "art_check"))
import palette as P
from glbfile import Glb

GPU_OFF = os.path.exists(os.path.expanduser("~/.cache/snowday-tools/gpu-off"))
B = lambda v: Vector((v[0], -v[2], v[1]))            # game axes -> Blender axes
lin = lambda c: np.where(np.asarray(c) <= 0.04045, np.asarray(c) / 12.92, ((np.asarray(c) + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(np.asarray(c) <= 0.0031308, np.asarray(c) * 12.92, 1.055 * np.maximum(np.asarray(c), 1e-9) ** (1 / 2.4) - 0.055)


def family_material(fid, preset, cache={}):
    key = (fid, preset["glow"])
    if key in cache:
        return cache[key]
    f = P.FAMILIES[fid]
    fam = dict(zip(P.FAMILY_KEYS, f[2:11]))
    m = bpy.data.materials.new("fam_" + f[1])
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    at = nt.nodes.new("ShaderNodeVertexColor")
    at.layer_name = "Col"
    nt.links.new(at.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = fam["rough"]
    b.inputs["Specular IOR Level"].default_value = 0.15 + 0.6 * fam["spec"]
    if f[1] == "metal":
        b.inputs["Metallic"].default_value = 0.55
    if f[1] in ("wool", "hair"):
        b.inputs["Sheen Weight"].default_value = 0.6
        b.inputs["Sheen Roughness"].default_value = 0.5
    if f[1] == "skin":
        b.inputs["Subsurface Weight"].default_value = 0.25
        b.inputs["Subsurface Radius"].default_value = (0.05, 0.02, 0.012)
        b.inputs["Subsurface Scale"].default_value = 0.25
    if f[1] == "snow":
        b.inputs["Subsurface Weight"].default_value = 0.35
        b.inputs["Subsurface Radius"].default_value = (0.04, 0.05, 0.07)
        b.inputs["Subsurface Scale"].default_value = 0.35
    if fam["glow"] > 0:
        nt.links.new(at.outputs[0], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = fam["glow"] * (2.0 if preset["glow"] < 1.3 else 6.0) if fam["glow"] >= 0.75 else fam["glow"] * 0.7
    cache[key] = m
    return m


def add_item(kit, it, preset, lamps):
    g = Glb(os.path.join(kit, it["id"] + ".glb"))
    root = g.root()
    kids = g.children(root)
    lod = [n for n in kids if "mesh" in n][it.get("lod", 0)]
    d = g.lod_mesh(lod)
    v = np.array(d["v"], float)
    for name, w in (it.get("shapes") or {}).items():
        if name in d["shapes"] and w:
            v = v + np.array(d["shapes"][name], float) * w
    n = np.array(d["n"], float)
    c = np.array(d["c"], float)
    sd = np.array(d["sd"], int)
    pal = np.array(P.default_palette(**(it.get("palette") or {})))
    col = srgb(c[:, :3])
    m = sd[:, 0] > 0
    k = (sd[m, 2] / 255.0)[:, None]
    col[m] = pal[sd[m, 0]] * (1 - k) + pal[sd[m, 1]] * k
    warm = np.array([P.FAMILIES[f][7] for f in sd[:, 3]])[:, None]
    tint = np.array(P.hx(P.AO_COOL)) * (1 - warm) + np.array(P.hx(P.AO_WARM)) * warm
    ao = c[:, 3:4]
    col = col * (tint + (1 - tint) * ao)
    s = it.get("scale", 1.0)
    s3 = np.array(s if hasattr(s, "__len__") else (s, s, s), float)
    ry = it.get("ry", 0.0)
    R = np.array([[math.cos(ry), 0, math.sin(ry)], [0, 1, 0], [-math.sin(ry), 0, math.cos(ry)]])
    off = np.array(it.get("at", (0, 0, 0)), float)
    v = (v * s3) @ R.T + off
    n = (n / s3) @ R.T
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    me = bpy.data.meshes.new(it["id"])
    me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], d["t"])
    me.validate(clean_customdata=False)
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1).tolist())
    at = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    at.data.foreach_set("color", np.column_stack([lin(np.clip(col, 0, 1)), np.ones(len(v))]).astype(np.float32).ravel())
    fams = sorted(set(sd[:, 3].tolist()))
    for f in fams:
        me.materials.append(family_material(f, preset))
    tf = sd[np.array(d["t"])[:, 0], 3]
    me.polygons.foreach_set("material_index", np.array([fams.index(x) for x in tf], dtype=np.int32))
    ob = bpy.data.objects.new(it["id"], me)
    bpy.context.scene.collection.objects.link(ob)
    for nd in kids:
        if nd.get("name", "").startswith("sock_light"):
            p = (np.array(nd["translation"]) * s3) @ R.T + off
            lamps.append(p)
    return ob


def render_tile(kit, out, tile):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    family_material.__defaults__[0].clear()
    sc = bpy.context.scene
    name = tile.get("preset", P.DAY_PRESET)
    pr = P.PRESETS[name]
    night = name in ("aurora", "twilight")
    lamps = []
    for it in tile["items"]:
        add_item(kit, it, pr, lamps)
    if tile.get("ground", True):
        bpy.ops.mesh.primitive_plane_add(size=200)
        o = bpy.context.object
        m = bpy.data.materials.new("ground")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*lin(P.hx(P.ROLE["snow_lit"])), 1)
        b.inputs["Roughness"].default_value = 0.95
        o.data.materials.append(m)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    sky = lin(P.hx(pr["sky"][1]))
    if tile.get("backdrop"):
        sky = lin(P.hx(tile["backdrop"]))
    bg.inputs[0].default_value = (*sky, 1)
    bg.inputs[1].default_value = 0.9 if not night else 0.55

    def sun(direction, energy, colour, angle=0.20):
        l = bpy.data.lights.new("s", "SUN")
        l.energy, l.color, l.angle = energy, tuple(colour), angle
        o = bpy.data.objects.new("s", l)
        o.rotation_euler = B(direction).to_track_quat("Z", "Y").to_euler()
        sc.collection.objects.link(o)
    sun(pr["sun"], 3.2 if not night else 1.3, lin(P.hx(pr["lit"])), 0.25)
    sun((-pr["sun"][0], 0.35, -abs(pr["sun"][2])), 0.9 if not night else 0.8, lin(P.hx(pr["rim"])), 0.5)      # rim from behind
    for p in lamps if pr["lamp_power"] > 0 else []:
        l = bpy.data.lights.new("lamp", "POINT")
        l.energy, l.color, l.shadow_soft_size = 6.0 * pr["lamp_power"], tuple(lin(P.hx(pr["lamp"]))), 0.12
        o = bpy.data.objects.new("lamp", l)
        o.location = B(p)
        sc.collection.objects.link(o)
    cam = bpy.data.cameras.new("c")
    cam.lens_unit = "FOV"
    cam.sensor_fit = "VERTICAL"                                  # fov is the vertical angle, as in three.js
    cam.angle = math.radians(tile.get("fov", 28))
    o = bpy.data.objects.new("c", cam)
    o.location = B(tile["cam"])
    o.rotation_euler = (B(tile["cam"]) - B(tile["look"])).to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(o)
    sc.camera = o
    sc.render.engine = "CYCLES"
    sc.cycles.samples = tile.get("samples", 24 if GPU_OFF else 64)
    sc.cycles.use_denoising = True
    sc.cycles.seed = 1
    if not GPU_OFF:
        try:
            pf = bpy.context.preferences.addons["cycles"].preferences
            pf.compute_device_type = "OPTIX"
            pf.get_devices()
            for dv in pf.devices:
                dv.use = dv.type == "OPTIX"
            sc.cycles.device = "GPU"
        except Exception as e:      # no card: carry on with the processor
            print("sheet: GPU not used:", e)
    sc.render.resolution_x, sc.render.resolution_y = tile.get("w", 640), tile.get("h", 640)
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.join(out, tile["name"] + ".png")
    bpy.ops.render.render(write_still=True)
    print("TILE", tile["name"], flush=True)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]
    kit, out, job = a[0], a[1], json.load(open(a[2]))
    os.makedirs(out, exist_ok=True)
    for t in job["tiles"]:
        render_tile(kit, out, t)
