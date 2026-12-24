"""Bring in a model made OUTSIDE the scripts (a hand sculpt, a paid tool's export) and write it in the contract's layout.

    tools/art.sh import FILE ID CLASS        FILE = .glb / .gltf / .blend

D22 allows hand-made or bought hero pieces; this is their door. The file is converted, then the same contract
checker that judges scripted assets judges it. If it fails, it is not added. Nothing here trusts the file.

What the file must already have:
  - metres = game units, Y up in glTF terms, the front toward +Z, standing on y = 0 (or in the frame its class uses);
  - vertex colours (a colour attribute) painted in the palette; a model with only textures is refused: bake it first;
  - meshes named `<anything>_lod0`, `_lod1`, `_lod2` for hand-made detail levels. If only one mesh exists it becomes
    lod0 and the two lower levels are made by decimation (good enough for props, NOT for heads: sculpt those levels);
  - optional empties named `sock_<name>` for sockets;
  - SHAPE KEYS named as the contract names them (`x_smile`, `x_blinkL`, `v_bandK1`, `h_gripL` ...; any other key is
    refused by name, so a typo is not silently dropped). They are read from the object's own mesh, so apply every
    modifier that changes the mesh first; a sculpted head needs its own `_lod1` / `_lod2` meshes WITH the same keys
    (decimation keeps a shape only roughly);
  - BONES as vertex groups named after the kid's bones (`head`, `eyeL`, `chest`, `armL` ...: kitspec.KID_BONES). An
    armature is not needed and is ignored: the game owns the skeleton, a model only says which bone each point
    follows. Up to four bones a point; the weights are normalised here. A rigged class with no groups: a head
    follows `head` whole (eyes then cannot turn: say so in your notes), anything else is refused.
  A hand sculpt of the head therefore replaces art/kid/kid_head.py like this: sculpt in head space (origin at the
  head pivot, see CONTRACT.md 3), keep the anchors, name the keys, paint the groups head / eyeL / eyeR, add the
  twelve `sock_` empties, then `tools/art.sh import my_head.blend kid_head head`.
Surface family and palette slots: by material name. A material called `wool`, `metal`, `skin` ... gives that family;
a material called `slot_hat`, `slot_main+wool` ... gives a recolourable slot (and a family). Anything else is `clay`.
"""
import os, sys, json
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import clay, glb
import kitspec as K
import palette as P


BONES = [b for b, _ in K.KID_BONES]
SHAPES = K.EXPRESSION_CHANNELS + K.VARIETY_SHAPES + K.HAND_SHAPES


def to_part(ob, cls):
    """One Blender mesh object -> a toolkit part in game axes (Blender Z up, -Y front  ->  Y up, +Z front)."""
    keys = ob.data.shape_keys.key_blocks if ob.data.shape_keys else []
    groups = {g.index: g.name for g in ob.vertex_groups if g.name in BONES}
    if keys or groups:
        me = ob.data                                               # shapes and groups belong to the object's own points
        for kb in keys:
            kb.value = 0.0
    else:
        dg = bpy.context.evaluated_depsgraph_get()
        me = ob.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    names = [kb.name for kb in keys[1:]]
    for nm in names:
        if nm not in SHAPES:
            raise SystemExit(f"FAIL {ob.name}: shape key {nm!r} is not a contract name. Use: {', '.join(SHAPES)}. (Rename or delete it; nothing is dropped silently.)")
    basis = np.array([d.co[:] for d in keys[0].data]) if keys else None
    delta = {kb.name: np.array([d.co[:] for d in kb.data]) - basis for kb in keys[1:]}
    rig = K.CLASSES[cls].get("rigged")
    W0 = None
    if groups:
        W0 = np.zeros((len(me.vertices), len(BONES)))
        for v in me.vertices:
            for g in v.groups:
                if g.group in groups:
                    W0[v.index, BONES.index(groups[g.group])] = g.weight
        lost = int((W0.sum(1) < 1e-6).sum())
        if lost:
            raise SystemExit(f"FAIL {ob.name}: {lost} points follow no kid bone. Every point of a {cls} needs a weight in a vertex group named after a bone ({', '.join(BONES[1:])}).")
    elif rig and cls == "head":
        W0 = np.zeros((len(me.vertices), len(BONES)))
        W0[:, BONES.index("head")] = 1.0
        print(f"NOTE {ob.name}: no vertex groups; the whole head follows the head bone and its eyes cannot turn. Paint groups eyeL / eyeR on the irises for gaze.")
    elif rig:
        raise SystemExit(f"FAIL {ob.name}: a {cls} bends with the kid skeleton but the mesh has no vertex groups named after its bones ({', '.join(BONES[1:])}).")
    M = np.array(ob.matrix_world)
    co = np.array([v.co[:] for v in me.vertices])
    co = co @ M[:3, :3].T + M[:3, 3]
    col = me.color_attributes.active_color
    if col is None:
        raise SystemExit(f"FAIL {ob.name}: no vertex colours. Paint or bake colours into a colour attribute; the kit uses no textures.")
    V, N, C, S, T, seen, VI = [], [], [], [], [], {}, []
    R = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)                # Blender -> game axes
    for tri in me.loop_triangles:
        mat = me.materials[tri.material_index].name.lower() if me.materials else "clay"
        fam, slot = "clay", None
        for tok in mat.replace("slot_", "slot:").split("+"):
            if tok.startswith("slot:") and tok[5:] in P.SLOT_ID:
                slot = tok[5:]
            elif tok in P.FAMILY_ID:
                fam = tok
        ix = []
        for li in tri.loops:
            vi = me.loops[li].vertex_index
            c = col.data[li].color[:3] if col.domain == "CORNER" else col.data[vi].color[:3]
            n = me.loops[li].normal[:] if hasattr(me.loops[li], "normal") else me.vertices[vi].normal[:]
            key = (vi, tuple(round(x, 4) for x in c), tuple(round(x, 3) for x in n), fam, slot)
            if key not in seen:
                seen[key] = len(V)
                VI.append(vi)
                V.append(co[vi] @ R.T)
                N.append(np.array(n) @ M[:3, :3].T @ R.T)
                C.append(list(P.to_srgb(c)))                        # attribute colours are linear; parts hold display colours
                S.append([P.SLOT_ID[slot] if slot else 0, P.SLOT_ID[slot] if slot else 0, 0, P.FAMILY_ID[fam]])
            ix.append(seen[key])
        T.append(ix)
    n = np.array(N)
    p = clay.part(np.array(V), n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), T)
    p["rgb"], p["sd"] = np.array(C), np.array(S, dtype=np.int64)
    VI = np.array(VI)
    for nm, d in delta.items():                                    # a shape is a direction: it turns with the object, it does not move with it
        p["morph"][nm] = d[VI] @ M[:3, :3].T @ R.T
    if W0 is not None:
        w = W0[VI]
        small = np.argsort(-w, axis=1)[:, 4:]                      # at most four bones a point
        np.put_along_axis(w, small, 0.0, axis=1)
        p["w"] = w / w.sum(1, keepdims=True)
    return clay.fix_winding(p)


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    src, aid, cls, out = a[0], a[1], a[2], a[3]
    if cls not in K.CLASSES:
        raise SystemExit(f"FAIL {aid}: unknown class {cls!r} (one of {', '.join(K.CLASSES)})")
    if src.endswith(".blend"):
        bpy.ops.wm.open_mainfile(filepath=src)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise SystemExit(f"FAIL {aid}: no mesh in {src}")
    by = {l: [o for o in meshes if o.name.lower().endswith(f"_lod{l}")] for l in range(3)}
    lod0 = clay.join([to_part(o, cls) for o in (by[0] or meshes)])
    budget = K.CLASSES[cls]["tris"]
    if len(lod0["t"]) > budget[0]:
        raise SystemExit(f"FAIL {aid}: {len(lod0['t'])} triangles; a {cls} may have {budget[0]} at the near level. Retopologise or decimate it in your tool first.")
    lods = [lod0]
    for l in (1, 2):
        lods.append(clay.join([to_part(o, cls) for o in by[l]]) if by[l] else clay.reduce(lod0, int(min(budget[l], len(lod0["t"]) * K.LOD_RATIO_MAX[l]) * 0.97)))
    socks = {}
    for o in bpy.context.scene.objects:
        if o.type == "EMPTY" and o.name.startswith(K.SOCKET_PREFIX):
            x, y, z = o.matrix_world.translation
            socks[o.name[len(K.SOCKET_PREFIX):]] = (round(x, 4), round(z, 4), round(-y, 4))
    rep = glb.write(os.path.join(out, aid + ".glb"), aid, cls, lods, socks, {})
    rep.update(id=aid, cls=cls, version=1, title=aid, source="imported:" + os.path.basename(src), source_hash="imported", sockets=sorted(socks))
    json.dump(rep, open(os.path.join(HERE, ".build", aid + ".json"), "w"), indent=1)
    print(f"IMPORT {aid} from {os.path.basename(src)}: tris {rep['tris']}, {rep['bytes']} bytes. The contract check decides whether it stays.")


if __name__ == "__main__":
    main()
