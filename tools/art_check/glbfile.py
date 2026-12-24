"""glbfile.py: a small GLB reader in plain Python (no numpy, no Blender). The contract checker and the review
renderer read model files through this, NOT through the writer's code, so a writer mistake cannot hide itself."""
import json
import struct

CTYPE = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
NORM = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}


class GlbError(Exception):
    pass


class Glb:
    def __init__(self, path):
        self.path = path
        raw = open(path, "rb").read()
        self.size = len(raw)
        if len(raw) < 20 or raw[:4] != b"glTF":
            raise GlbError("not a GLB file (it must start with the letters glTF)")
        ver, total = struct.unpack_from("<II", raw, 4)
        if ver != 2:
            raise GlbError(f"GLB version {ver}; the kit uses version 2")
        if total != len(raw):
            raise GlbError(f"header says {total} bytes but the file has {len(raw)}")
        n, kind = struct.unpack_from("<I4s", raw, 12)
        if kind != b"JSON":
            raise GlbError("first chunk is not JSON")
        self.json = json.loads(raw[20:20 + n])
        off = 20 + n
        self.bin = b""
        if off < len(raw):
            m, kind = struct.unpack_from("<I4s", raw, off)
            if kind != b"BIN\0":
                raise GlbError("second chunk is not BIN")
            self.bin = raw[off + 8: off + 8 + m]

    def accessor(self, i, raw=False):
        """Rows of an accessor as tuples. Normalised integers come back as floats unless raw=True."""
        a = self.json["accessors"][i]
        fmt, size = CTYPE[a["componentType"]]
        nc = NCOMP[a["type"]]
        st = struct.Struct("<" + fmt * nc)
        if "bufferView" in a:
            v = self.json["bufferViews"][a["bufferView"]]
            stride = v.get("byteStride") or size * nc
            base = v.get("byteOffset", 0) + a.get("byteOffset", 0)
            if base + stride * (a["count"] - 1) + size * nc > len(self.bin):
                raise GlbError(f"accessor {i} reads past the end of the data")
            rows = [st.unpack_from(self.bin, base + k * stride) for k in range(a["count"])]
        else:
            rows = [(0,) * nc] * a["count"]
        sp = a.get("sparse")
        if sp:                                              # a shape that stores only the points it moves
            rows = list(rows)
            iv, vv = self.json["bufferViews"][sp["indices"]["bufferView"]], self.json["bufferViews"][sp["values"]["bufferView"]]
            ifmt, isize = CTYPE[sp["indices"]["componentType"]]
            ib, vb = iv.get("byteOffset", 0) + sp["indices"].get("byteOffset", 0), vv.get("byteOffset", 0) + sp["values"].get("byteOffset", 0)
            if ib + isize * sp["count"] > len(self.bin) or vb + size * nc * sp["count"] > len(self.bin):
                raise GlbError(f"accessor {i}: sparse data reads past the end")
            for k in range(sp["count"]):
                ix = struct.unpack_from("<" + ifmt, self.bin, ib + k * isize)[0]
                if ix >= a["count"]:
                    raise GlbError(f"accessor {i}: sparse index {ix} is past the end")
                rows[ix] = st.unpack_from(self.bin, vb + k * size * nc)
        if a.get("normalized") and not raw:
            s = NORM[a["componentType"]]
            rows = [tuple(max(x / s, -1.0) for x in r) for r in rows]
        return rows

    def info(self, i):
        return self.json["accessors"][i]

    # ---- kit helpers -------------------------------------------------------------------------------------------
    def root(self):
        sc = self.json.get("scenes", [{}])[self.json.get("scene", 0)].get("nodes", [])
        if len(sc) != 1:
            raise GlbError(f"the scene must have exactly one root node, found {len(sc)}")
        return self.json["nodes"][sc[0]]

    def children(self, node):
        return [self.json["nodes"][i] for i in node.get("children", [])]

    def lod_mesh(self, node):
        """Decode one detail-level node: positions in game units, normals, colours (linear 0-1 rgba), sd ints, triangles, shapes."""
        mesh = self.json["meshes"][node["mesh"]]
        prim = mesh["primitives"][0]
        at = prim["attributes"]
        s = node.get("scale", [1, 1, 1])
        t = node.get("translation", [0, 0, 0])
        pos = [(p[0] * s[0] + t[0], p[1] * s[1] + t[1], p[2] * s[2] + t[2]) for p in self.accessor(at["POSITION"])]
        idx = [r[0] for r in self.accessor(prim["indices"])]
        out = dict(v=pos, n=self.accessor(at["NORMAL"]) if "NORMAL" in at else None, c=self.accessor(at["COLOR_0"]) if "COLOR_0" in at else None,
                   sd=self.accessor(at["_SD"]) if "_SD" in at else None, t=[tuple(idx[k:k + 3]) for k in range(0, len(idx), 3)], shapes={},
                   joints=self.accessor(at["JOINTS_0"]) if "JOINTS_0" in at else None, weights=self.accessor(at["WEIGHTS_0"], raw=True) if "WEIGHTS_0" in at else None)
        names = (mesh.get("extras") or {}).get("targetNames", [])
        for k, tg in enumerate(prim.get("targets", [])):
            d = self.accessor(tg["POSITION"])
            out["shapes"][names[k] if k < len(names) else f"target{k}"] = [(x[0] * s[0], x[1] * s[1], x[2] * s[2]) for x in d]
        return out
