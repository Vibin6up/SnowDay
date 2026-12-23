"""Bring in a model made OUTSIDE the scripts (a hand sculpt, a paid tool's export) and write it in the contract's layout.

    tools/art.sh import FILE ID CLASS        FILE = .glb / .gltf / .blend

D22 allows hand-made or bought hero pieces; this is their door. The file is converted, then the same contract
checker that judges scripted assets judges it. If it fails, it is not added. Nothing here trusts the file.

What the file must already have:
  - metres = game units, Y up in glTF terms, the front toward +Z, standing on y = 0 (or in the frame its class uses);
  - vertex colours (a colour attribute) painted in the palette; a model with only textures is refused: bake it first;
  - meshes named `<anything>_lod0`, `_lod1`, `_lod2` for hand-made detail levels. If only one mesh exists it becomes
    lod0 and the two lower levels are made by decimation (good enough for props, NOT for heads: sculpt those levels);
  - optional empties named `sock_<name>` for sockets. (Shape keys are NOT read yet: a head needs that added, see DIRECTION.md 13.)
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


def to_part(ob):
    """One Blender mesh object -> a toolkit part in game axes (Blender Z up, -Y front  ->  Y up, +Z front)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    M = np.array(ob.matrix_world)
    co = np.array([v.co[:] for v in me.vertices])
    co = co @ M[:3, :3].T + M[:3, 3]
    col = me.color_attributes.active_color
    if col is None:
        raise SystemExit(f"FAIL {ob.name}: no vertex colours. Paint or bake colours into a colour attribute; the kit uses no textures.")
    V, N, C, S, T, seen = [], [], [], [], [], {}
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
                V.append(co[vi] @ R.T)
                N.append(np.array(n) @ M[:3, :3].T @ R.T)
                C.append(list(P.to_srgb(c)))                        # attribute colours are linear; parts hold display colours
                S.append([P.SLOT_ID[slot] if slot else 0, P.SLOT_ID[slot] if slot else 0, 0, P.FAMILY_ID[fam]])
            ix.append(seen[key])
        T.append(ix)
    n = np.array(N)
    p = clay.part(np.array(V), n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), T)
    p["rgb"], p["sd"] = np.array(C), np.array(S, dtype=np.int64)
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
    lod0 = clay.join([to_part(o) for o in (by[0] or meshes)])
    budget = K.CLASSES[cls]["tris"]
    if len(lod0["t"]) > budget[0]:
        raise SystemExit(f"FAIL {aid}: {len(lod0['t'])} triangles; a {cls} may have {budget[0]} at the near level. Retopologise or decimate it in your tool first.")
    lods = [lod0]
    for l in (1, 2):
        lods.append(clay.join([to_part(o) for o in by[l]]) if by[l] else clay.reduce(lod0, int(min(budget[l], len(lod0["t"]) * K.LOD_RATIO_MAX[l]) * 0.97)))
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
