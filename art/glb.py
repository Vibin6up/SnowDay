"""glb.py: writes the kit's model files. numpy only (no Blender), so the bytes depend on nothing but the input.

One GLB = one asset: a root node named after the asset id, one child node per detail level (`<id>_lod0..2`, each one
mesh, one primitive, one draw call) and one empty child per socket (`sock_<name>`).
Vertices are packed to 20 bytes (see art/kitspec.py VERTEX), one plain block per attribute, using KHR_mesh_quantization, which three.js r128 reads
with no decoder. Positions are 16-bit, so each detail-level node carries the scale and offset that turn them back
into game units: THAT NODE TRANSFORM IS PART OF THE MESH (art/CONTRACT.md, "Reading a file").
The same input always gives the same bytes: fixed key order, rounded floats, no dates.
"""
import json
import struct

import numpy as np

import kitspec as K
import palette as P


def _lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _r(x, nd=6):
    return [float(round(float(a), nd)) + 0.0 for a in x]


def resolve_colour(p):
    """sRGB colour per vertex as a plain viewer should show it: the fixed colour, or the mix of the two slots' defaults."""
    rgb = p["rgb"].copy()
    sd = p["sd"]
    dflt = np.array([P.SLOT_DEFAULT[i] or (1, 1, 1) for i in range(16)])
    m = sd[:, 0] > 0
    k = (sd[m, 2] / 255.0)[:, None]
    rgb[m] = dflt[sd[m, 0]] * (1 - k) + dflt[sd[m, 1]] * k
    return rgb


def one_family_per_triangle(p):
    """The shared material reads the surface family per triangle. Where a triangle's corners disagree, give it the
    family of its first corner by splitting the other corners into new vertices."""
    fam = p["sd"][:, 3]
    t = p["t"].copy()
    tf = fam[t]
    mixed = np.nonzero((tf[:, 1] != tf[:, 0]) | (tf[:, 2] != tf[:, 0]))[0]
    if not len(mixed):
        return p
    add = {k: [] for k in ("v", "n", "rgb", "ao", "sd") + (("w",) if "w" in p else ())}
    madd = {k: [] for k in p["morph"]}
    made = {}
    nxt = len(p["v"])
    for ti in mixed:
        f0 = fam[t[ti, 0]]
        for c in (1, 2):
            vi = t[ti, c]
            if fam[vi] == f0:
                continue
            key = (int(vi), int(f0))
            if key not in made:
                made[key] = nxt
                nxt += 1
                for k in add:
                    add[k].append(p[k][vi].copy())
                add["sd"][-1][3] = f0
                for k in madd:
                    madd[k].append(p["morph"][k][vi])
            t[ti, c] = made[key]
    q = {k: np.concatenate([p[k], np.array(add[k]).reshape((-1,) + p[k].shape[1:])]) for k in add}
    q["t"] = t
    q["morph"] = {k: np.concatenate([p["morph"][k], np.array(madd[k]).reshape(-1, 3)]) for k in madd}
    return q


def skin4(w):
    """Dense weights [N, bones] -> (joints uint8 [N,4], weights uint8 [N,4] that sum to exactly 255). The four largest."""
    order = np.argsort(-w, axis=1, kind="stable")[:, :4]
    ww = np.take_along_axis(w, order, 1)
    ww = np.where(ww < 0.02, 0.0, ww)                       # a trace of a bone is not worth a slot
    ww /= np.maximum(ww.sum(1, keepdims=True), 1e-12)
    q = np.floor(ww * 255.0 + 0.5).astype(np.int64)
    q[:, 0] += 255 - q.sum(1)                               # the largest takes the rounding
    j = np.where(q > 0, order, 0)
    return j, q


def pack(p, centre, scale):
    """Part -> (vertex bytes, index bytes, counts, quantised morphs). Identical vertices are merged."""
    p = one_family_per_triangle(p)
    n = len(p["v"])
    q = np.round((p["v"] - centre) / scale * 32767.0).astype(np.int64)
    nn = p["n"] / np.maximum(np.linalg.norm(p["n"], axis=1, keepdims=True), 1e-12)
    qn = np.round(nn * 127.0).astype(np.int64)
    col = np.round(np.clip(_lin(resolve_colour(p)), 0, 1) * 255.0).astype(np.int64)
    ao = np.round(np.clip(p["ao"], 0, 1) * 255.0).astype(np.int64)
    names = sorted(p["morph"])
    qm = [np.round(p["morph"][k] / scale * 32767.0).astype(np.int64) for k in names]
    skin = list(skin4(p["w"])) if "w" in p else []
    row = np.concatenate([q, qn, col, ao[:, None], p["sd"]] + qm + skin, axis=1)
    uniq, first, inv = np.unique(row, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first, kind="stable")              # keep the build's vertex order (stable across runs)
    rank = np.empty(len(order), np.int64)
    rank[order] = np.arange(len(order))
    row = uniq[order]
    t = rank[inv.reshape(-1)][p["t"]]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    if len(row) > K.MAX_VERTS:
        raise ValueError(f"{len(row)} vertices: more than {K.MAX_VERTS} (16-bit indices)")
    N = len(row)
    pb = np.zeros((N, 4), "<i2")
    pb[:, :3] = row[:, 0:3]
    nb = np.zeros((N, 4), "i1")
    nb[:, :3] = row[:, 3:6]
    cb = row[:, 6:10].astype("u1")
    sb = row[:, 10:14].astype("u1")
    morphs = []
    for i, k in enumerate(names):
        mb = np.zeros((N, 4), "<i2")
        mb[:, :3] = row[:, 14 + 3 * i: 17 + 3 * i]
        morphs.append((k, mb))
    ib = t.astype("<u2")
    extra = {}
    if skin:
        k0 = 14 + 3 * len(names)
        extra = dict(jb=row[:, k0:k0 + 4].astype("u1").tobytes(), wb=row[:, k0 + 4:k0 + 8].astype("u1").tobytes())
    return dict(extra, pb=pb.tobytes(), nb=nb.tobytes(), cb=cb.tobytes(), sb=sb.tobytes(), ib=ib.tobytes(), verts=N, tris=int(len(t)), pmin=row[:, 0:3].min(0).tolist(), pmax=row[:, 0:3].max(0).tolist(),
                morphs=[(k, mb, mb[:, :3].min(0).tolist(), mb[:, :3].max(0).tolist()) for k, mb in morphs])


def write(path, asset_id, cls, lods, sockets=None, extras=None):
    """lods: list of parts (lod0 first). sockets: {name: (x, y, z)} or {name: ((x, y, z), (qx, qy, qz, qw))}.
    Returns a report dict (triangles, vertices, bytes, bounds)."""
    allv = np.concatenate([p["v"] for p in lods])
    for p in lods:                                           # shapes may move points outside the rest box
        for d in p["morph"].values():
            allv = np.concatenate([allv, p["v"] + d])
    lo, hi = allv.min(0), allv.max(0)
    centre = (lo + hi) / 2
    scale = float(max((hi - lo).max() / 2, 1e-6))
    centre = np.round(centre, 6)
    scale = round(scale * 1.0001, 6)                         # a hair of room so rounding never clips
    buf = bytearray()
    views, accessors, meshes, nodes = [], [], [], []

    def view(data, stride=None, target=None):
        while len(buf) % 4:
            buf.append(0)
        v = {"buffer": 0, "byteOffset": len(buf), "byteLength": len(data)}
        if stride:
            v["byteStride"] = stride
        if target:
            v["target"] = target
        buf.extend(data)
        views.append(v)
        return len(views) - 1

    def acc(bv, off, ctype, count, typ, norm=False, mn=None, mx=None):
        a = {"bufferView": bv, "byteOffset": off, "componentType": ctype, "count": count, "type": typ}
        if norm:
            a["normalized"] = True
        if mn is not None:
            a["min"], a["max"] = [int(x) for x in mn], [int(x) for x in mx]
        accessors.append(a)
        return len(accessors) - 1

    root = {"name": asset_id, "children": []}
    nodes.append(root)
    report = dict(tris=[], verts=[], shapes=[])
    for li, p in enumerate(lods):
        d = pack(p, centre, scale)
        # one plain block per attribute: r128's loader copies a mixed-type interleaved block once per type (3x the memory)
        attrs = {"POSITION": acc(view(d["pb"], 8, 34962), 0, 5122, d["verts"], "VEC3", True, d["pmin"], d["pmax"]),
                 "NORMAL": acc(view(d["nb"], 4, 34962), 0, 5120, d["verts"], "VEC3", True),
                 "COLOR_0": acc(view(d["cb"], None, 34962), 0, 5121, d["verts"], "VEC4", True),
                 "_SD": acc(view(d["sb"], None, 34962), 0, 5121, d["verts"], "VEC4")}
        if "jb" in d:
            attrs["JOINTS_0"] = acc(view(d["jb"], None, 34962), 0, 5121, d["verts"], "VEC4")
            attrs["WEIGHTS_0"] = acc(view(d["wb"], None, 34962), 0, 5121, d["verts"], "VEC4", True)
        prim = {"attributes": attrs, "indices": acc(view(d["ib"], None, 34963), 0, 5123, d["tris"] * 3, "SCALAR"), "material": 0, "mode": 4}
        mesh = {"name": f"{asset_id}_lod{li}", "primitives": [prim]}
        if d["morphs"]:
            prim["targets"] = []
            for _, mb, mn, mx in d["morphs"]:
                moved = np.nonzero(np.any(mb[:, :3] != 0, axis=1))[0]
                if 0 < len(moved) <= 0.55 * d["verts"]:      # a shape that moves part of the mesh stores only those points
                    iv = view(moved.astype("<u2").tobytes())
                    vv = view(np.ascontiguousarray(mb[moved, :3]).tobytes())
                    a = {"componentType": 5122, "count": d["verts"], "type": "VEC3", "normalized": True, "min": [int(x) for x in mn], "max": [int(x) for x in mx],
                         "sparse": {"count": int(len(moved)), "indices": {"bufferView": iv, "componentType": 5123}, "values": {"bufferView": vv}}}
                    accessors.append(a)
                    prim["targets"].append({"POSITION": len(accessors) - 1})
                else:
                    prim["targets"].append({"POSITION": acc(view(mb.tobytes(), 8, 34962), 0, 5122, d["verts"], "VEC3", True, mn, mx)})
            mesh["extras"] = {"targetNames": [k for k, _, _, _ in d["morphs"]]}
            mesh["weights"] = [0.0] * len(d["morphs"])
        meshes.append(mesh)
        nodes.append({"name": f"{asset_id}_lod{li}", "mesh": len(meshes) - 1, "translation": _r(centre), "scale": [scale, scale, scale]})
        root["children"].append(len(nodes) - 1)
        report["tris"].append(d["tris"])
        report["verts"].append(d["verts"])
        report["shapes"].append([k for k, _, _, _ in d["morphs"]])
    for name in sorted(sockets or {}):
        s = sockets[name]
        pos, rot = (s, None) if not hasattr(s[0], "__len__") else s
        nd = {"name": K.SOCKET_PREFIX + name, "translation": _r(pos)}
        if rot is not None:
            nd["rotation"] = _r(rot)
        nodes.append(nd)
        root["children"].append(len(nodes) - 1)
    ex = {"contract": K.CONTRACT_VERSION, "id": asset_id, "class": cls}
    ex.update(extras or {})
    root["extras"] = {"sd": ex}
    while len(buf) % 4:
        buf.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": f"{K.GENERATOR} {K.CONTRACT_VERSION}"},
        "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "meshes": meshes,
        "materials": [{"name": K.MATERIAL_NAME, "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 0.8}}],
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buf)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(buf)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(buf), b"BIN\0") + bytes(buf)
    with open(path, "wb") as fh:
        fh.write(out)
    report.update(bytes=len(out), lo=_r(lo, 4), hi=_r(hi, 4))
    return report
