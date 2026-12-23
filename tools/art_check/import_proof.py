#!/usr/bin/env python3
"""import_proof.py: proves that a head made by HAND could replace the scripted one through `tools/art.sh import`.

    python3 tools/art_check/import_proof.py [WORKDIR]

It stands in for the sculptor: it turns the built head (assets/kit/kid_head.glb) into an ordinary .blend the way a
person would hand one over (three mesh objects `head_lod0..2`, painted vertex colours, materials named for palette
slots, SHAPE KEYS named by the contract, VERTEX GROUPS named after the bones, `sock_` empties), then sends that
.blend through the importer and the contract checker, into a scratch kit. Exit 0 when the imported file passes the
contract and still has every shape, every socket and the three bones; 1 otherwise. Nothing in assets/kit changes.
What is NOT carried by a .blend made this way: the two-slot blends of the scripted paint (blush is a mix of `skin`
and `skin_warm`); a sculptor paints such things as colour or as a second material.
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "art"))


def make_blend(src, dst):
    import bpy
    import kitspec as K
    import palette as P
    from glbfile import Glb
    bones = [b for b, _ in K.KID_BONES]
    slot_name = {v: k for k, v in P.SLOT_ID.items()}
    fam_name = {v: k for k, v in P.FAMILY_ID.items()}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    g = Glb(src)
    root = g.root()
    for node in g.children(root):
        name = node.get("name", "")
        if name.startswith(K.SOCKET_PREFIX):
            x, y, z = node.get("translation", [0, 0, 0])
            e = bpy.data.objects.new(name, None)
            e.location = (x, -z, y)                                # game axes -> Blender axes
            bpy.context.scene.collection.objects.link(e)
            continue
        if "mesh" not in node:
            continue
        m = g.lod_mesh(node)
        me = bpy.data.meshes.new(name)
        me.from_pydata([(x, -z, y) for x, y, z in m["v"]], [], [tuple(t) for t in m["t"]])
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(m["c"]):
            col.data[i].color = (c[0], c[1], c[2], 1.0)
        me.color_attributes.active_color = col
        mats = {}
        for pi, t in enumerate(m["t"]):
            sd = m["sd"][t[0]]
            slot, fam = int(sd[0]), fam_name.get(int(sd[3]), "clay")
            mn = (f"slot_{slot_name[slot]}+{fam}" if slot else fam)
            if mn not in mats:
                mats[mn] = len(me.materials)
                me.materials.append(bpy.data.materials.new(mn))
            me.polygons[pi].material_index = mats[mn]
        me.normals_split_custom_set_from_vertices([(n[0], -n[2], n[1]) for n in m["n"]])
        ob = bpy.data.objects.new("head" + name[name.rindex("_lod"):], me)
        bpy.context.scene.collection.objects.link(ob)
        for b in sorted({j for jn, wt in zip(m["joints"], m["weights"]) for j, w in zip(jn, wt) if w}):
            ob.vertex_groups.new(name=bones[int(b)])
        for vi, (jn, wt) in enumerate(zip(m["joints"], m["weights"])):
            for j, w in zip(jn, wt):
                if w:
                    ob.vertex_groups[bones[int(j)]].add([vi], w / 255.0, "REPLACE")
        if m["shapes"]:
            ob.shape_key_add(name="Basis", from_mix=False)
            for nm, d in m["shapes"].items():
                kb = ob.shape_key_add(name=nm, from_mix=False)
                for vi, (dx, dy, dz) in enumerate(d):
                    if dx or dy or dz:
                        x, y, z = m["v"][vi]
                        kb.data[vi].co = (x + dx, -(z + dz), y + dy)
    bpy.ops.wm.save_as_mainfile(filepath=dst)
    print("BLEND", dst)


def main(work):
    from glbfile import Glb
    os.makedirs(os.path.join(work, "kit"), exist_ok=True)
    blender = os.environ.get("BLENDER", os.path.expanduser("~/.cache/snowday-tools/blender-5.2.6/blender"))
    src = os.path.join(ROOT, "assets", "kit", "kid_head.glb")
    blend = os.path.join(work, "head_by_hand.blend")
    r = subprocess.run([blender, "-b", "--factory-startup", "--python-exit-code", "3", "--python", os.path.abspath(__file__), "--", "make", src, blend], capture_output=True, text=True)
    if r.returncode or not os.path.exists(blend):
        print(r.stdout[-1500:], r.stderr[-1500:])
        print("import proof: could not write the stand-in .blend")
        return 1
    env = dict(os.environ, KIT=os.path.join(work, "kit"))
    r = subprocess.run([os.path.join(ROOT, "tools", "art.sh"), "import", blend, "kid_sculpt", "head"], capture_output=True, text=True, env=env)
    print(r.stdout.strip())
    rep = os.path.join(ROOT, "art", ".build", "kid_sculpt.json")
    if os.path.exists(rep):
        os.remove(rep)                                              # the scratch import leaves no build report behind
    out = os.path.join(work, "kit", "kid_sculpt.glb")
    if r.returncode or not os.path.exists(out):
        print("import proof: FAILED: the importer or the contract refused the stand-in head")
        return 1
    a, b = Glb(src), Glb(out)
    bad = []
    la = [n for n in a.children(a.root()) if "mesh" in n]
    lb = [n for n in b.children(b.root()) if "mesh" in n]
    for l, (na, nb) in enumerate(zip(la, lb)):
        ma, mb = a.lod_mesh(na), b.lod_mesh(nb)
        if len(ma["t"]) != len(mb["t"]):
            bad.append(f"lod{l}: {len(mb['t'])} triangles after import, {len(ma['t'])} before")
        if sorted(ma["shapes"]) != sorted(mb["shapes"]):
            bad.append(f"lod{l}: shapes after import {sorted(mb['shapes'])}, before {sorted(ma['shapes'])}")
        ja = sorted({j for jn, wt in zip(ma["joints"], ma["weights"]) for j, w in zip(jn, wt) if w})
        jb = sorted({j for jn, wt in zip(mb["joints"] or [], mb["weights"] or []) for j, w in zip(jn, wt) if w})
        if ja != jb:
            bad.append(f"lod{l}: bones after import {jb}, before {ja}")
        for nm in ma["shapes"]:
            big = lambda m: max(max(abs(c) for c in d) for d in m["shapes"][nm])
            if nm in mb["shapes"] and abs(big(ma) - big(mb)) > 0.0008:
                bad.append(f"lod{l}: shape {nm} moves {big(mb):.4f} after import, {big(ma):.4f} before")
    sa = sorted(n["name"] for n in a.children(a.root()) if n.get("name", "").startswith("sock_"))
    sb = sorted(n["name"] for n in b.children(b.root()) if n.get("name", "").startswith("sock_"))
    if sa != sb:
        bad.append(f"sockets after import {sb}, before {sa}")
    for x in bad:
        print("import proof: " + x)
    print(f"import proof: a .blend with shape keys and bone groups went through tools/art.sh import; {len(bad)} differences")
    return 1 if bad else 0


if __name__ == "__main__":
    if "--" in sys.argv and sys.argv[sys.argv.index("--") + 1] == "make":
        k = sys.argv.index("--")
        make_blend(sys.argv[k + 2], sys.argv[k + 3])
    else:
        sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("TMPDIR", "/var/tmp"), "sd-import-proof")))
