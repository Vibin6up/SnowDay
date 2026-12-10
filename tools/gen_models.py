#!/usr/bin/env python3
"""
Author sculpted low-poly glTF 2.0 (.glb) hero assets for Snow Day.
Generates 6 clean vertex-colored + baked-AO .glb files under d:/snow-day/snow-day/assets/models/:
  1. hero_snowmobile.glb
  2. hero_reindeer.glb
  3. hero_holiday_tree.glb
  4. hero_fireplace.glb
  5. hero_cottage.glb
  6. hero_kid_boots.glb

All POSITION / NORMAL / COLOR_0 / TEXCOORD_0 buffers are FLOAT32, COLOR_0 holds direct sRGB [0..1]
matching Three.js r128 E.merge vertex colors, and all triangles use verified outward CCW winding.
"""
import json
import math
import struct
from pathlib import Path
import numpy as np

OUT_DIR = Path(__file__).resolve().parent.parent / "assets" / "models"


def rgb(hx: int):
    return np.array([(hx >> 16) & 255, (hx >> 8) & 255, hx & 255], dtype=np.float32) / 255.0


def lerp_rgb(c0, c1, t):
    t = np.clip(t, 0.0, 1.0)
    return c0 * (1.0 - t) + c1 * t


def mul_hex(hx: int, k: float) -> int:
    c = np.clip(rgb(hx) * k, 0.0, 1.0)
    return (int(c[0] * 255) << 16) | (int(c[1] * 255) << 8) | int(c[2] * 255)


def rot_matrix(rx=0.0, ry=0.0, rz=0.0):
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=np.float32)
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=np.float32)
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=np.float32)
    return Rz @ Ry @ Rx


def align_up_matrix(vec):
    """Return 3x3 rotation mapping +Y onto normalized vec."""
    d = np.asarray(vec, dtype=np.float32)
    n = np.linalg.norm(d)
    if n < 1e-6:
        return np.eye(3, dtype=np.float32)
    d = d / n
    up = np.array([0.0, 1.0, 0.0], dtype=np.float32)
    dot = float(np.dot(up, d))
    if dot > 0.9999:
        return np.eye(3, dtype=np.float32)
    if dot < -0.9999:
        return rot_matrix(math.pi, 0.0, 0.0)
    axis = np.cross(up, d)
    axis /= np.linalg.norm(axis)
    ang = math.acos(max(-1.0, min(1.0, dot)))
    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]], dtype=np.float32)
    return np.eye(3, dtype=np.float32) + math.sin(ang) * K + (1.0 - math.cos(ang)) * (K @ K)


class MeshBuilder:
    """Accumulates triangle submeshes, computes smooth or flat normals + contact/vertical AO, exports clean arrays."""

    def __init__(self):
        self.pos = []
        self.nrm = []
        self.col = []
        self.uv = []
        self.idx = []
        self.vcount = 0

    def add_raw(self, verts, faces, colors, uvs=None, smooth=True, ao_ground=0.0):
        verts = np.asarray(verts, dtype=np.float32)
        faces = np.asarray(faces, dtype=np.uint32)
        colors = np.asarray(colors, dtype=np.float32)
        n = len(verts)
        if uvs is None:
            uvs = np.zeros((n, 2), dtype=np.float32)
        else:
            uvs = np.asarray(uvs, dtype=np.float32)

        if smooth:
            normals = np.zeros((n, 3), dtype=np.float32)
            v0 = verts[faces[:, 0]]
            v1 = verts[faces[:, 1]]
            v2 = verts[faces[:, 2]]
            fn = np.cross(v1 - v0, v2 - v0)
            for k in range(3):
                np.add.at(normals, faces[:, k], fn)
            lens = np.linalg.norm(normals, axis=1, keepdims=True)
            normals = np.divide(normals, np.maximum(lens, 1e-6))
        else:
            # Split per triangle for crisp faceted bevel shading
            out_v = verts[faces].reshape(-1, 3)
            out_c = colors[faces].reshape(-1, 3)
            out_uv = uvs[faces].reshape(-1, 2)
            v0 = out_v[0::3]
            v1 = out_v[1::3]
            v2 = out_v[2::3]
            fn = np.cross(v1 - v0, v2 - v0)
            lens = np.linalg.norm(fn, axis=1, keepdims=True)
            fn = np.divide(fn, np.maximum(lens, 1e-6))
            normals = np.repeat(fn, 3, axis=0)
            verts = out_v
            colors = out_c
            uvs = out_uv
            faces = np.arange(len(verts), dtype=np.uint32).reshape(-1, 3)
            n = len(verts)

        if ao_ground > 0.0:
            y_norm = np.clip(verts[:, 1] / 0.35, 0.0, 1.0)
            up_dot = np.clip(normals[:, 1] * 0.5 + 0.5, 0.0, 1.0)
            ao = 1.0 - ao_ground * (1.0 - y_norm) * (1.0 - 0.4 * up_dot)
            colors = np.clip(colors * ao[:, None], 0.0, 1.0)

        self.pos.append(verts)
        self.nrm.append(normals)
        self.col.append(colors)
        self.uv.append(uvs)
        self.idx.append(faces.reshape(-1) + self.vcount)
        self.vcount += n

    def add_bevel_box(self, size, center=(0, 0, 0), rot=(0, 0, 0), c_lo=0xffffff, c_hi=None, bevel=0.04, seg=0, ao=0.14):
        """Subdivided chamfered/rounded box with smooth organic edge normals and gradient vertex colors."""
        if c_hi is None:
            c_hi = c_lo
        cl = rgb(c_lo)
        ch = rgb(c_hi)
        hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        b = min(bevel, hx * 0.42, hy * 0.42, hz * 0.42)
        nu = max(2, seg + 2)
        # Build cube grid of 6 faces merged via rounded-box projection
        verts_l = []
        faces_l = []
        uv_l = []

        def push_face(origin, u_ax, v_ax):
            base = len(verts_l)
            for j in range(nu + 1):
                fv = j / nu
                tv = (fv - 0.5) * 2.0
                for i in range(nu + 1):
                    fu = i / nu
                    tu = (fu - 0.5) * 2.0
                    p = origin + u_ax * tu + v_ax * tv
                    # Inner core clamping for exact chamfered box
                    ix = np.clip(p[0] * hx, -(hx - b), hx - b)
                    iy = np.clip(p[1] * hy, -(hy - b), hy - b)
                    iz = np.clip(p[2] * hz, -(hz - b), hz - b)
                    delta = np.array([p[0] * hx - ix, p[1] * hy - iy, p[2] * hz - iz], dtype=np.float32)
                    dl = np.linalg.norm(delta)
                    if dl > 1e-6:
                        delta = delta / dl * b
                    else:
                        # Fallback push along face normal
                        delta = np.cross(u_ax, v_ax)
                        delta = delta / max(1e-6, np.linalg.norm(delta)) * b
                    verts_l.append(np.array([ix, iy, iz], dtype=np.float32) + delta)
                    uv_l.append([fu, fv])
            stride = nu + 1
            for j in range(nu):
                for i in range(nu):
                    a = base + j * stride + i
                    b0 = a + 1
                    c0 = a + stride
                    d0 = c0 + 1
                    faces_l.append([a, b0, d0])
                    faces_l.append([a, d0, c0])

        # Outward CCW orientations (u x v points outward)
        push_face(np.array([0, 0, 1], np.float32), np.array([1, 0, 0], np.float32), np.array([0, 1, 0], np.float32))
        push_face(np.array([0, 0, -1], np.float32), np.array([-1, 0, 0], np.float32), np.array([0, 1, 0], np.float32))
        push_face(np.array([1, 0, 0], np.float32), np.array([0, 0, -1], np.float32), np.array([0, 1, 0], np.float32))
        push_face(np.array([-1, 0, 0], np.float32), np.array([0, 0, 1], np.float32), np.array([0, 1, 0], np.float32))
        push_face(np.array([0, 1, 0], np.float32), np.array([1, 0, 0], np.float32), np.array([0, 0, -1], np.float32))
        push_face(np.array([0, -1, 0], np.float32), np.array([1, 0, 0], np.float32), np.array([0, 0, 1], np.float32))

        V = np.array(verts_l, dtype=np.float32)
        F = np.array(faces_l, dtype=np.uint32)
        UV = np.array(uv_l, dtype=np.float32)
        t_y = np.clip((V[:, 1] + hy) / max(1e-4, 2.0 * hy), 0.0, 1.0)
        C = lerp_rgb(cl[None, :], ch[None, :], t_y[:, None])
        if ao > 0.0:
            edge_ao = 1.0 - ao * (1.0 - t_y) * 0.65
            C = np.clip(C * edge_ao[:, None], 0.0, 1.0)
        R = rot_matrix(*rot)
        V = V @ R.T + np.asarray(center, dtype=np.float32)
        self.add_raw(V, F, C, UV, smooth=True)

    def add_sphere(self, r=1.0, scale=(1, 1, 1), center=(0, 0, 0), rot=(0, 0, 0),
                   c_lo=0xffffff, c_hi=None, nu=16, nv=10, color_fn=None, deform_fn=None):
        if c_hi is None:
            c_hi = c_lo
        cl = rgb(c_lo)
        ch = rgb(c_hi)
        sc = np.asarray(scale, dtype=np.float32) * r
        verts = []
        cols = []
        uvs = []
        for j in range(nv + 1):
            v = j / nv
            th = v * math.pi
            st = math.sin(th)
            ct = math.cos(th)
            for i in range(nu + 1):
                u = i / nu
                ph = u * math.pi * 2.0
                # Three.js SphereGeometry convention: (-cos*sin, cos, sin*sin)
                x = -math.cos(ph) * st * sc[0]
                y = ct * sc[1]
                z = math.sin(ph) * st * sc[2]
                p = np.array([x, y, z], dtype=np.float32)
                if deform_fn is not None:
                    p = deform_fn(p)
                verts.append(p)
                if color_fn is not None:
                    cols.append(color_fn(p))
                else:
                    t = 0.5 + 0.5 * ct
                    cols.append(lerp_rgb(cl, ch, t))
                uvs.append([u, 1.0 - v])
        V = np.array(verts, dtype=np.float32)
        C = np.array(cols, dtype=np.float32)
        UV = np.array(uvs, dtype=np.float32)
        faces = []
        stride = nu + 1
        for j in range(nv):
            for i in range(nu):
                a = j * stride + i
                b = a + 1
                c = a + stride
                d = c + 1
                if j != 0:
                    faces.append([a, d, b])
                if j != nv - 1:
                    faces.append([a, c, d])
        F = np.array(faces, dtype=np.uint32)
        ctr = V.mean(axis=0)
        if np.sum(np.einsum('ij,ij->i', V[F[:, 0]] - ctr, np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]))) < 0:
            F = F[:, [0, 2, 1]]
        R = rot_matrix(*rot)
        V = V @ R.T + np.asarray(center, dtype=np.float32)
        self.add_raw(V, F, C, UV, smooth=True)

    def add_box(self, size, center=(0, 0, 0), rot=(0, 0, 0), c_lo=0xffffff, c_hi=None):
        """Lightweight 12-tri crisp shaded box for small trim slats, spindles, muntins, and rafters."""
        if c_hi is None:
            c_hi = c_lo
        cl = rgb(c_lo)
        ch = rgb(c_hi)
        hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        raw_v = np.array([
            [-hx, -hy,  hz], [ hx, -hy,  hz], [ hx,  hy,  hz], [-hx,  hy,  hz],
            [ hx, -hy, -hz], [-hx, -hy, -hz], [-hx,  hy, -hz], [ hx,  hy, -hz],
            [-hx,  hy,  hz], [ hx,  hy,  hz], [ hx,  hy, -hz], [-hx,  hy, -hz],
            [-hx, -hy, -hz], [ hx, -hy, -hz], [ hx, -hy,  hz], [-hx, -hy,  hz],
            [ hx, -hy,  hz], [ hx, -hy, -hz], [ hx,  hy, -hz], [ hx,  hy,  hz],
            [-hx, -hy, -hz], [-hx, -hy,  hz], [-hx,  hy,  hz], [-hx,  hy, -hz],
        ], dtype=np.float32)
        raw_uv = np.tile(np.array([[0, 0], [1, 0], [1, 1], [0, 1]], dtype=np.float32), (6, 1))
        raw_f = []
        for fi in range(6):
            b = fi * 4
            raw_f.append([b, b + 1, b + 2])
            raw_f.append([b, b + 2, b + 3])
        t_y = np.clip((raw_v[:, 1] + hy) / max(1e-4, 2.0 * hy), 0.0, 1.0)
        C = lerp_rgb(cl[None, :], ch[None, :], t_y[:, None])
        R = rot_matrix(*rot)
        V = raw_v @ R.T + np.asarray(center, dtype=np.float32)
        self.add_raw(V, np.array(raw_f, dtype=np.uint32), C, raw_uv, smooth=False)
    def add_loft(self, rings, n_rad=16, cap_start=True, cap_end=True, deform_fn=None, color_fn=None, smooth=True):
        """Loft a closed multi-ring sculpted volume from (ring_pts, ring_cols) tuples."""
        n_rings = len(rings)
        verts = []
        cols = []
        uvs = []
        for ri, (pts, rcols) in enumerate(rings):
            v_coord = ri / max(1, n_rings - 1)
            for si in range(n_rad + 1):
                ii = si % n_rad
                verts.append(pts[ii])
                cols.append(rcols[ii])
                uvs.append([si / n_rad, v_coord])
        stride = n_rad + 1
        faces = []
        for ri in range(n_rings - 1):
            for si in range(n_rad):
                a = ri * stride + si
                b = a + 1
                c = a + stride
                d = c + 1
                faces.append([a, b, d])
                faces.append([a, d, c])
        # Check winding via centroid signed volume; flip if negative
        V = np.array(verts, dtype=np.float32)
        C = np.array(cols, dtype=np.float32)
        UV = np.array(uvs, dtype=np.float32)
        if cap_start:
            c_pt = V[0:n_rad].mean(axis=0)
            c_col = C[0:n_rad].mean(axis=0)
            ci = len(V)
            V = np.vstack([V, c_pt[None, :]])
            C = np.vstack([C, c_col[None, :]])
            UV = np.vstack([UV, np.array([[0.5, 0.0]], dtype=np.float32)])
            for si in range(n_rad):
                faces.append([ci, si + 1, si])
        if cap_end:
            base = (n_rings - 1) * stride
            c_pt = V[base:base + n_rad].mean(axis=0)
            c_col = C[base:base + n_rad].mean(axis=0)
            ci = len(V)
            V = np.vstack([V, c_pt[None, :]])
            C = np.vstack([C, c_col[None, :]])
            UV = np.vstack([UV, np.array([[0.5, 1.0]], dtype=np.float32)])
            for si in range(n_rad):
                faces.append([ci, base + si, base + si + 1])

        F = np.array(faces, dtype=np.uint32)
        # Ensure positive signed volume (outward normals) around mesh centroid
        ctr = V.mean(axis=0)
        v0 = V[F[:, 0]] - ctr
        v1 = V[F[:, 1]] - ctr
        v2 = V[F[:, 2]] - ctr
        vol = np.sum(np.einsum('ij,ij->i', v0, np.cross(v1, v2)))
        if vol < 0:
            F = F[:, [0, 2, 1]]
        self.add_raw(V, F, C, UV, smooth=smooth)

    def add_sweep(self, points, radii, c_lo, c_hi=None, n_rad=8, cap=True):
        """Sweep a circular cross-section cleanly along a 3D polyline using parallel-transport frames."""
        if c_hi is None:
            c_hi = c_lo
        cl = rgb(c_lo)
        ch = rgb(c_hi)
        pts = [np.asarray(p, dtype=np.float32) for p in points]
        if isinstance(radii, (int, float)):
            rads = [float(radii)] * len(pts)
        else:
            rads = [float(r) for r in radii]
        n_p = len(pts)
        tangents = []
        for i in range(n_p):
            if i == 0:
                t = pts[1] - pts[0]
            elif i == n_p - 1:
                t = pts[-1] - pts[-2]
            else:
                t = pts[i + 1] - pts[i - 1]
            ln = np.linalg.norm(t)
            tangents.append(t / ln if ln > 1e-6 else np.array([0, 1, 0], dtype=np.float32))

        t0 = tangents[0]
        ref = np.array([1, 0, 0], dtype=np.float32) if abs(t0[0]) < 0.8 else np.array([0, 0, 1], dtype=np.float32)
        nrm = np.cross(t0, ref)
        nrm /= np.linalg.norm(nrm)
        binrm = np.cross(t0, nrm)

        rings = []
        for i in range(n_p):
            ti = tangents[i]
            if i > 0:
                prev_t = tangents[i - 1]
                axis = np.cross(prev_t, ti)
                al = np.linalg.norm(axis)
                if al > 1e-5:
                    axis /= al
                    ang = math.acos(max(-1.0, min(1.0, float(np.dot(prev_t, ti)))))
                    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]], dtype=np.float32)
                    R = np.eye(3, dtype=np.float32) + math.sin(ang) * K + (1.0 - math.cos(ang)) * (K @ K)
                    nrm = R @ nrm
                    nrm -= ti * float(np.dot(nrm, ti))
                    nrm /= max(1e-6, np.linalg.norm(nrm))
                    binrm = np.cross(ti, nrm)
            r = rads[i]
            ring_pts = []
            ring_cols = []
            for s in range(n_rad):
                a = (s / n_rad) * 2.0 * math.pi
                off = nrm * math.cos(a) + binrm * math.sin(a)
                ring_pts.append(pts[i] + off * r)
                ring_cols.append(lerp_rgb(cl, ch, 0.5 + 0.5 * off[1]))
            rings.append((np.array(ring_pts, dtype=np.float32), np.array(ring_cols, dtype=np.float32)))
        self.add_loft(rings, n_rad=n_rad, cap_start=cap, cap_end=cap)

    def add_rod(self, a, b, r0, r1=None, c_lo=0xffffff, c_hi=None, n_rad=8, cap=True):
        if isinstance(r1, int) and r1 > 20:
            # Guard against (a, b, r, c_lo, c_hi) 5-arg calls where r1 was omitted
            c_hi = c_lo if c_lo != 0xffffff else None
            c_lo = r1
            r1 = r0
        if r1 is None:
            r1 = r0
        if c_hi is None:
            c_hi = c_lo
        p0 = np.asarray(a, dtype=np.float32)
        p1 = np.asarray(b, dtype=np.float32)
        pm = 0.5 * (p0 + p1)
        rm = 0.5 * (r0 + r1)
        self.add_sweep([p0, pm, p1], [r0, rm, r1], c_lo, c_hi, n_rad=n_rad, cap=cap)

    def add_torus(self, R_maj, r_min, center=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1),
                  c_lo=0xffffff, c_hi=None, nu=20, nv=8, arc=math.pi * 2.0):
        if c_hi is None:
            c_hi = c_lo
        cl = rgb(c_lo)
        ch = rgb(c_hi)
        verts, cols, uvs = [], [], []
        for j in range(nv + 1):
            v = (j / nv) * 2.0 * math.pi
            cv, sv = math.cos(v), math.sin(v)
            for i in range(nu + 1):
                u = (i / nu) * arc
                cu, su = math.cos(u), math.sin(u)
                x = (R_maj + r_min * cv) * cu * scale[0]
                y = (R_maj + r_min * cv) * su * scale[1]
                z = (r_min * sv) * scale[2]
                verts.append([x, y, z])
                cols.append(lerp_rgb(cl, ch, 0.5 + 0.5 * sv))
                uvs.append([i / nu, j / nv])
        V = np.array(verts, dtype=np.float32)
        C = np.array(cols, dtype=np.float32)
        UV = np.array(uvs, dtype=np.float32)
        faces = []
        stride = nu + 1
        for j in range(nv):
            for i in range(nu):
                a = j * stride + i
                b = a + 1
                c = a + stride
                d = c + 1
                faces.append([a, b, d])
                faces.append([a, d, c])
        R = rot_matrix(*rot)
        V = V @ R.T + np.asarray(center, dtype=np.float32)
        self.add_raw(V, np.array(faces, dtype=np.uint32), C, UV, smooth=True)

    def build(self):
        return {
            "pos": np.concatenate(self.pos, axis=0).astype(np.float32),
            "nrm": np.concatenate(self.nrm, axis=0).astype(np.float32),
            "col": np.concatenate(self.col, axis=0).astype(np.float32),
            "uv": np.concatenate(self.uv, axis=0).astype(np.float32),
            "idx": np.concatenate(self.idx, axis=0).astype(np.uint32),
        }


def write_glb(path: Path, named_meshes: dict):
    """Export dict { node_name: MeshBuilder.build() } into a compact glTF 2.0 binary (.glb)."""
    bin_parts = []
    byte_offset = 0
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []

    def push_bytes(data_bytes: bytes, target: int):
        nonlocal byte_offset
        pad = (4 - (len(data_bytes) % 4)) % 4
        if pad:
            data_bytes += b"\x00" * pad
        bv_idx = len(buffer_views)
        buffer_views.append({
            "buffer": 0,
            "byteOffset": byte_offset,
            "byteLength": len(data_bytes) - pad,
            "target": target,
        })
        bin_parts.append(data_bytes)
        byte_offset += len(data_bytes)
        return bv_idx

    total_tris = 0
    total_verts = 0

    for name, data in named_meshes.items():
        pos = data["pos"]
        nrm = data["nrm"]
        col = data["col"]
        uv = data["uv"]
        idx = data["idx"]
        n_v = len(pos)
        n_i = len(idx)
        total_verts += n_v
        total_tris += n_i // 3

        bv_pos = push_bytes(pos.tobytes(), 34962)
        bv_nrm = push_bytes(nrm.tobytes(), 34962)
        bv_col = push_bytes(col.tobytes(), 34962)
        bv_uv = push_bytes(uv.tobytes(), 34962)
        bv_idx = push_bytes(idx.tobytes(), 34963)

        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos, "componentType": 5126, "count": n_v, "type": "VEC3",
            "min": [float(x) for x in pos.min(axis=0)],
            "max": [float(x) for x in pos.max(axis=0)],
        })
        acc_nrm = len(accessors)
        accessors.append({"bufferView": bv_nrm, "componentType": 5126, "count": n_v, "type": "VEC3"})
        acc_col = len(accessors)
        accessors.append({"bufferView": bv_col, "componentType": 5126, "count": n_v, "type": "VEC3"})
        acc_uv = len(accessors)
        accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": n_v, "type": "VEC2"})
        acc_idx = len(accessors)
        accessors.append({"bufferView": bv_idx, "componentType": 5125, "count": n_i, "type": "SCALAR"})

        m_idx = len(meshes)
        meshes.append({
            "name": name,
            "primitives": [{
                "attributes": {
                    "POSITION": acc_pos,
                    "NORMAL": acc_nrm,
                    "COLOR_0": acc_col,
                    "TEXCOORD_0": acc_uv,
                },
                "indices": acc_idx,
                "mode": 4,
            }],
        })
        nodes.append({"name": name, "mesh": m_idx})

    bin_blob = b"".join(bin_parts)
    gltf = {
        "asset": {"version": "2.0", "generator": "SnowDay GenModels"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "buffers": [{"byteLength": len(bin_blob)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    j_pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * j_pad

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    j_hdr = struct.pack("<II", len(json_bytes), 0x4E4F534A)
    b_hdr = struct.pack("<II", len(bin_blob), 0x004E4942)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(header + j_hdr + json_bytes + b_hdr + bin_blob)
    return total_tris, total_verts, path.stat().st_size


# ==============================================================================
# 1. HERO SNOWMOBILE (body_paint, trim_paint, chassis_dark, windscreen, lights_glow)
# ==============================================================================
def build_snowmobile():
    body = MeshBuilder()
    trim = MeshBuilder()
    dark = MeshBuilder()
    wind = MeshBuilder()
    glow = MeshBuilder()

    # Neutral baked-AO grayscale bases for body_paint & trim_paint so tintGeo() preserves sculpted creases!
    B_LO, B_HI = 0xb8b8b8, 0xffffff
    T_LO, T_HI = 0xd0d0d0, 0xffffff
    D_LO, D_HI = 0x222630, 0x485064
    D_BELT, D_LUG = 0x1a1e26, 0x5c6578
    GOLD, GOLD_HI = 0xf7be2a, 0xffe885
    CHROME, CHROME_HI = 0xb0bdd0, 0xf2f7ff

    # Sculpted lofted aerodynamic nose cowling (14 rings from dash z=0.20 out to nose z=1.56)
    nose_rings = []
    n_rad = 18
    for i in range(13):
        u = i / 12.0  # 0 at dash/tunnel junction, 1 at pointed snow-cross nose tip
        z = 0.22 + u * 1.32
        # Smooth sculpted cowl profile: widens around headlights/intake then tapers smoothly to nose prow
        w = 0.44 * math.sin(0.28 + (1.0 - u) * 1.38) * (1.0 - 0.55 * (u ** 2.6)) + 0.05
        h_top = 0.60 - 0.14 * (u ** 1.7) + 0.04 * math.sin(u * math.pi)
        h_bot = 0.24 + 0.16 * (u ** 2.1)
        cy = 0.5 * (h_top + h_bot)
        ry = max(0.035, 0.5 * (h_top - h_bot))
        pts, cols = [], []
        for s in range(n_rad):
            a = (s / n_rad) * 2.0 * math.pi
            ca, sa = math.cos(a), math.sin(a)
            # Squared-circle hull cross section with subtle hood crease peak on top
            px = math.copysign(abs(ca) ** 0.85, ca) * w
            py = cy + math.copysign(abs(sa) ** 0.85, sa) * ry
            if sa > 0.35:
                py += 0.025 * (sa ** 2) * (1.0 - u * 0.6)
            pts.append([px, py, z])
            ao = 0.72 + 0.28 * max(0.0, sa * 0.6 + 0.4) * (1.0 - 0.15 * u)
            cols.append([ao, ao, ao])
        nose_rings.append((np.array(pts, dtype=np.float32), np.array(cols, dtype=np.float32)))
    body.add_loft(nose_rings, n_rad=n_rad, cap_start=True, cap_end=True)

    # Side sculpted rear fenders + tapered cargo cowling (visible clearly from behind player!)
    body.add_bevel_box((0.66, 0.22, 1.48), center=(0, 0.37, -0.50), bevel=0.07, seg=2, c_lo=0xababab, c_hi=0xfafafa)
    for s in (-1, 1):
        body.add_sphere(1.0, scale=(0.16, 0.19, 0.52), center=(s * 0.41, 0.41, -0.78), c_lo=0xb0b0b0, c_hi=0xffffff, nu=14, nv=9)
        body.add_sphere(1.0, scale=(0.18, 0.13, 0.16), center=(s * 0.42, 0.33, 0.35), rot=(0.22, -s * 0.28, 0), c_lo=0xb4b4b4, c_hi=0xffffff, nu=10, nv=6)
        # Footwell cowling tubes
        body.add_sweep([[s * 0.59, 0.265, -0.68], [s * 0.59, 0.275, 0.22], [s * 0.51, 0.34, 0.38], [s * 0.31, 0.39, 0.45]],
                       0.036, 0xc2c2c2, 0xffffff, n_rad=8)
        # Sculpted front ski wing tops (trim_paint)
        trim.add_bevel_box((0.25, 0.055, 1.28), center=(s * 0.68, 0.04, 1.04), bevel=0.02, seg=2, c_lo=T_LO, c_hi=T_HI)
        # Tip curl on front skis
        trim.add_sweep([[s * 0.68, 0.04, 1.56], [s * 0.68, 0.09, 1.69], [s * 0.68, 0.19, 1.77]],
                       [0.095, 0.08, 0.06], T_LO, T_HI, n_rad=8)
        # Side fender racing accent strips
        trim.add_bevel_box((0.036, 0.075, 0.68), center=(s * 0.55, 0.43, -0.78), bevel=0.012, seg=1, c_lo=T_LO, c_hi=T_HI)

    # Hood racing stripe sweeping neatly over cowl crest + rear cargo trim & whip pennant
    trim.add_sweep([[0, 0.625, 0.28], [0, 0.605, 0.68], [0, 0.562, 1.05], [0, 0.495, 1.38]],
                   [0.085, 0.095, 0.082, 0.055], T_LO, T_HI, n_rad=10)
    trim.add_bevel_box((0.58, 0.21, 0.26), center=(0, 0.57, -1.18), bevel=0.04, seg=2, c_lo=T_LO, c_hi=T_HI)
    # Pennant flag
    trim.add_bevel_box((0.024, 0.26, 0.42), center=(0.34, 1.44, -1.96), bevel=0.008, seg=1, c_lo=T_LO, c_hi=T_HI)

    # Chassis, tread belt with lugs, bogie wheels, seat, handlebars, suspension
    dark.add_bevel_box((0.56, 0.34, 1.26), center=(0, 0.17, -0.56), bevel=0.14, seg=2, c_lo=D_BELT, c_hi=D_LO)
    for i in range(6):
        z_lug = -1.12 + i * 0.22
        dark.add_bevel_box((0.60, 0.036, 0.065), center=(0, 0.015, z_lug), bevel=0.008, seg=1, c_lo=D_LUG, c_hi=CHROME)
    for s in (-1, 1):
        for z_w, rad_w, col_w in [(-1.12, 0.125, GOLD), (-0.56, 0.088, CHROME), (0.0, 0.125, GOLD)]:
            dark.add_torus(rad_w * 0.72, rad_w * 0.28, center=(s * 0.295, 0.16, z_w), rot=(0, math.pi * 0.5, 0), c_lo=mul_hex(col_w, 0.78), c_hi=col_w, nu=12, nv=6)
        # Running boards + anti-slip tread pads
        dark.add_bevel_box((0.36, 0.055, 1.06), center=(s * 0.44, 0.222, -0.22), bevel=0.018, seg=2, c_lo=D_LO, c_hi=D_HI)
        dark.add_bevel_box((0.24, 0.032, 0.54), center=(s * 0.42, 0.256, -0.14), bevel=0.010, seg=1, c_lo=0x161922, c_hi=0x2a3040)
        # Underside steel ski keel & A-arm struts + coil shock
        dark.add_bevel_box((0.06, 0.04, 1.24), center=(s * 0.68, 0.012, 1.04), bevel=0.01, seg=1, c_lo=CHROME, c_hi=CHROME_HI)
        dark.add_rod([s * 0.68, 0.055, 0.98], [s * 0.34, 0.43, 0.86], 0.044, D_LO, D_HI, n_rad=8)
        dark.add_rod([s * 0.62, 0.075, 1.06], [s * 0.31, 0.28, 0.98], 0.025, CHROME, CHROME_HI, n_rad=6)
        dark.add_sphere(0.085, scale=(0.85, 0.65, 1.25), center=(s * 0.68, 0.075, 0.98), c_lo=GOLD, c_hi=GOLD_HI, nu=10, nv=6)
        # Grips + bar ends
        dark.add_rod([s * 0.18, 0.845, 0.06], [s * 0.36, 0.845, 0.06], 0.046, 0x161922, 0x323948, n_rad=8)
        dark.add_sphere(0.046, scale=(0.6, 1, 1), center=(s * 0.365, 0.845, 0.06), c_lo=GOLD, c_hi=GOLD_HI, nu=8, nv=5)

    # Ergonomic sculpted saddle & bolster + lumbar backrest
    dark.add_sphere(1.0, scale=(0.25, 0.105, 0.55), center=(0, 0.475, -0.50), c_lo=D_LO, c_hi=D_HI, nu=16, nv=10)
    dark.add_sphere(1.0, scale=(0.22, 0.105, 0.18), center=(0, 0.495, -0.06), rot=(0.22, 0, 0), c_lo=D_LO, c_hi=D_HI, nu=12, nv=7)
    dark.add_sphere(1.0, scale=(0.27, 0.17, 0.10), center=(0, 0.675, -0.99), rot=(-0.24, 0, 0), c_lo=D_LO, c_hi=D_HI, nu=12, nv=7)
    # Steering column + handlebar + gauge pod + brake lever
    dark.add_rod([0, 0.60, 0.36], [0, 0.84, 0.06], 0.042, D_LO, D_HI, n_rad=8)
    dark.add_rod([-0.34, 0.845, 0.06], [0.34, 0.845, 0.06], 0.028, CHROME, CHROME_HI, n_rad=8)
    dark.add_bevel_box((0.20, 0.064, 0.078), center=(0, 0.845, 0.06), bevel=0.018, seg=1, c_lo=D_LO, c_hi=D_HI)
    dark.add_rod([-0.22, 0.828, 0.105], [-0.32, 0.828, 0.118], 0.011, CHROME, CHROME_HI, n_rad=5)
    # Nose bumper & headlight bezel + mudflap + whip antenna
    dark.add_bevel_box((0.54, 0.14, 0.18), center=(0, 0.46, 1.48), bevel=0.05, seg=2, c_lo=D_LO, c_hi=D_HI)
    dark.add_bevel_box((0.54, 0.22, 0.03), center=(0, 0.25, -1.32), rot=(0.28, 0, 0), bevel=0.01, seg=1, c_lo=0x1b1e26, c_hi=0x2e3442)
    dark.add_rod([0.28, 0.56, -1.32], [0.34, 1.56, -1.78], 0.015, D_HI, CHROME, n_rad=6)

    # Sculpted curved windshield
    wind_rings = []
    for j in range(5):
        v = j / 4.0
        y = 0.58 + v * 0.24
        z_off = 0.42 - v * 0.18
        rx = 0.34 * (1.0 - 0.28 * v)
        pts, cols = [], []
        for i in range(11):
            ang = -1.1 + (i / 10.0) * 2.2
            pts.append([math.sin(ang) * rx, y, z_off + math.cos(ang) * 0.14])
            cols.append(lerp_rgb(rgb(0x46a2e6), rgb(0xdcf3ff), 0.35 + 0.65 * v))
        wind_rings.append((np.array(pts, dtype=np.float32), np.array(cols, dtype=np.float32)))
    # Curved windshield (material uses side: DoubleSide, so single winding keeps clean outward normals)
    wV, wC, wUV, wF = [], [], [], []
    for r_i, (pts, cols) in enumerate(wind_rings):
        for c_i in range(len(pts)):
            wV.append(pts[c_i]); wC.append(cols[c_i]); wUV.append([c_i / 10.0, r_i / 4.0])
    for r_i in range(4):
        for c_i in range(10):
            a = r_i * 11 + c_i; b = a + 1; c = a + 11; d = c + 1
            wF.append([a, b, d]); wF.append([a, d, c])
    wind.add_raw(np.array(wV, dtype=np.float32), np.array(wF, dtype=np.uint32), np.array(wC, dtype=np.float32), np.array(wUV, dtype=np.float32), smooth=True)

    # Headlight LED bar & rear tail light + side marker pips
    glow.add_sphere(1.0, scale=(0.24, 0.052, 0.075), center=(0, 0.475, 1.54), c_lo=0xffe9a0, c_hi=0xffffff, nu=12, nv=6)
    glow.add_bevel_box((0.44, 0.072, 0.04), center=(0, 0.57, -1.32), bevel=0.014, seg=1, c_lo=0xff3b30, c_hi=0xff887a)
    for s in (-1, 1):
        glow.add_sphere(0.055, scale=(1, 1, 0.6), center=(s * 0.40, 0.42, -1.27), c_lo=0xff3b30, c_hi=0xff9488, nu=8, nv=5)

    return {
        "body_paint": body.build(),
        "trim_paint": trim.build(),
        "chassis_dark": dark.build(),
        "windscreen": wind.build(),
        "lights_glow": glow.build(),
    }


# ==============================================================================
# 2. HERO REINDEER (body_coat, hardware_gold, nose_glow, leg_fl, leg_fr, leg_bl, leg_br)
# ==============================================================================
def build_reindeer_leg(is_front: bool):
    m = MeshBuilder()
    COAT, COAT_HI = 0x7c4322, 0xb56d3d
    CREAM = 0xf5e5cf
    HOOF, HOOF_HI = 0x2b1d17, 0x4b352c
    z_knee = 0.052 if is_front else -0.095
    z_fet = 0.022 if is_front else -0.015
    # Hip / shoulder muscular cuff
    m.add_sphere(1.0, scale=(0.125, 0.19, 0.145) if is_front else (0.15, 0.225, 0.19),
                 center=(0, -0.025, 0.005 if is_front else -0.01), c_lo=COAT, c_hi=COAT_HI, nu=12, nv=8)
    # Upper leg loft
    m.add_rod([0, -0.04, 0], [0, -0.38, z_knee], 0.092 if is_front else 0.115, 0.058, COAT, COAT_HI, n_rad=10)
    m.add_sphere(1.0, scale=(0.062, 0.058, 0.064), center=(0, -0.38, z_knee), c_lo=mul_hex(COAT, 0.9), c_hi=COAT_HI, nu=10, nv=6)
    # Cannon bone
    m.add_rod([0, -0.38, z_knee], [0, -0.64, z_fet], 0.053, 0.045, mul_hex(COAT, 0.92), COAT, n_rad=8)
    # Creamy fetlock tuft
    m.add_sphere(1.0, scale=(0.062, 0.048, 0.068), center=(0, -0.632, z_fet + 0.004), c_lo=0xe6d0b4, c_hi=CREAM, nu=10, nv=6)
    # Beveled cloven dark hoof ending at exact y = -0.72 (-REIN_HIP_Y)
    m.add_rod([0, -0.64, z_fet + 0.008], [0, -0.72, z_fet + 0.010], 0.052, 0.066, HOOF, HOOF_HI, n_rad=10)
    return m.build()


def build_reindeer():
    coat = MeshBuilder()
    hw = MeshBuilder()
    nose = MeshBuilder()

    COAT, COAT_HI = 0x7c4322, 0xb56d3d
    CREAM, CREAM_HI = 0xe8cfb1, 0xf8ebda
    CRIMSON, CRIMSON_HI = 0xb81828, 0xef3344
    GOLD, GOLD_HI = 0xf7be2a, 0xffe885
    BRASS, ANT_LO, ANT_HI = 0xe5aa24, 0x6b401e, 0xa36e3b
    c_lo = rgb(COAT); c_hi = rgb(COAT_HI); c_cr = rgb(CREAM_HI)

    # Organic lofted barrel torso with warm chestnut coat + creamy chest & belly gradient
    torso_rings = []
    specs = [
        (-0.68, 0.14, 0.13, 0.90), (-0.54, 0.25, 0.22, 0.91), (-0.34, 0.30, 0.26, 0.89),
        (-0.10, 0.31, 0.28, 0.88), (0.16, 0.29, 0.27, 0.89), (0.38, 0.27, 0.26, 0.90),
        (0.56, 0.21, 0.22, 0.92), (0.68, 0.12, 0.14, 0.96)
    ]
    n_rad = 18
    for z, rx, ry, cy in specs:
        pts, cols = [], []
        for s in range(n_rad):
            a = (s / n_rad) * 2.0 * math.pi
            ca, sa = math.cos(a), math.sin(a)
            pts.append([ca * rx, cy + sa * ry, z])
            belly = max(0.0, (-sa - 0.05) * 0.95 + max(0.0, z - 0.28) * 0.85)
            col = lerp_rgb(c_lo, c_hi, np.clip(sa * 0.55 + 0.5, 0.0, 1.0))
            col = lerp_rgb(col, c_cr, np.clip(belly * 0.78, 0.0, 0.85))
            cols.append(col)
        torso_rings.append((np.array(pts, dtype=np.float32), np.array(cols, dtype=np.float32)))
    coat.add_loft(torso_rings, n_rad=n_rad, cap_start=True, cap_end=True)

    # Haunch shoulder cuffs & upturned fluffy tail
    for s in (-1, 1):
        coat.add_sphere(1.0, scale=(0.17, 0.19, 0.25), center=(s * 0.165, 0.81, -0.45), c_lo=COAT, c_hi=COAT_HI, nu=12, nv=7)
    coat.add_sphere(1.0, scale=(0.07, 0.095, 0.07), center=(0, 1.03, -0.73), rot=(0.55, 0, 0), c_lo=COAT, c_hi=CREAM_HI, nu=10, nv=6)
    coat.add_rod([0, 1.05, -0.74], [0, 1.18, -0.82], 0.09, 0.02, 0xeddcc6, 0xffffff, n_rad=10)

    # Arched strong neck + creamy chest mane
    coat.add_sphere(1.0, scale=(0.19, 0.35, 0.22), center=(0, 1.24, 0.59), rot=(0.42, 0, 0),
                    color_fn=lambda p: lerp_rgb(lerp_rgb(c_lo, c_hi, np.clip(p[1] * 1.4 + 0.5, 0, 1)), c_cr, np.clip(p[2] * 3.5 + 0.1, 0, 0.75)), nu=16, nv=10)
    coat.add_sphere(1.0, scale=(0.20, 0.24, 0.16), center=(0, 0.90, 0.62), c_lo=CREAM, c_hi=CREAM_HI, nu=12, nv=8)

    # Expressive sculpted deer head, muzzle, rosy cheeks, glossy eyes with catchlights, cupped ears
    coat.add_sphere(1.0, scale=(0.215, 0.198, 0.235), center=(0, 1.54, 0.72), c_lo=COAT, c_hi=COAT_HI, nu=18, nv=12)
    coat.add_sphere(1.0, scale=(0.128, 0.10, 0.17), center=(0, 1.48, 0.93), rot=(0.14, 0, 0), c_lo=CREAM, c_hi=CREAM_HI, nu=14, nv=8)
    for s in (-1, 1):
        coat.add_sphere(1.0, scale=(0.045, 0.036, 0.045), center=(s * 0.142, 1.49, 0.84), c_lo=0xe87b8a, c_hi=0xffa6b2, nu=8, nv=5)
        coat.add_sphere(1.0, scale=(0.043, 0.049, 0.038), center=(s * 0.118, 1.585, 0.875), c_lo=0x161114, c_hi=0x2c2229, nu=10, nv=6)
        coat.add_sphere(0.015, center=(s * 0.128, 1.602, 0.903), c_lo=0xffffff, c_hi=0xffffff, nu=6, nv=4)
        coat.add_sphere(1.0, scale=(0.098, 0.052, 0.145), center=(s * 0.20, 1.64, 0.66), rot=(-0.15, 0, s * 0.65), c_lo=COAT, c_hi=COAT_HI, nu=10, nv=6)
        coat.add_sphere(1.0, scale=(0.068, 0.025, 0.10), center=(s * 0.205, 1.645, 0.68), rot=(-0.15, 0, s * 0.65), c_lo=CREAM, c_hi=CREAM_HI, nu=8, nv=5)

    # Collar + plush crimson & gold-trimmed velvet saddle + bridle + reins
    coat.add_torus(0.215, 0.046, center=(0, 1.18, 0.57), rot=(math.pi * 0.5 + 0.38, 0, 0), c_lo=CRIMSON, c_hi=CRIMSON_HI, nu=18, nv=8)
    coat.add_sphere(1.0, scale=(0.34, 0.042, 0.46), center=(0, 1.115, -0.14), c_lo=GOLD, c_hi=GOLD_HI, nu=16, nv=8)
    coat.add_sphere(1.0, scale=(0.325, 0.056, 0.44), center=(0, 1.135, -0.14), c_lo=CRIMSON, c_hi=CRIMSON_HI, nu=16, nv=8)
    coat.add_sphere(1.0, scale=(0.245, 0.056, 0.34), center=(0, 1.165, -0.15), c_lo=0x80101c, c_hi=0xc92232, nu=14, nv=7)
    coat.add_sphere(1.0, scale=(0.165, 0.065, 0.078), center=(0, 1.21, 0.02), c_lo=CRIMSON, c_hi=GOLD, nu=10, nv=6)
    coat.add_sphere(1.0, scale=(0.205, 0.075, 0.072), center=(0, 1.23, -0.32), c_lo=CRIMSON, c_hi=GOLD_HI, nu=10, nv=6)
    coat.add_torus(0.148, 0.022, center=(0, 1.485, 0.91), rot=(0.14, 0, 0), scale=(1, 0.85, 1), c_lo=0xd92234, c_hi=GOLD, nu=18, nv=6)
    for s in (-1, 1):
        coat.add_sphere(1.0, scale=(0.055, 0.14, 0.18), center=(s * 0.255, 1.07, -0.05), rot=(0, 0, s * 0.16), c_lo=CRIMSON, c_hi=CRIMSON_HI, nu=10, nv=6)
        coat.add_rod([s * 0.24, 1.12, -0.02], [s * 0.29, 0.96, 0.19], 0.026, 0x6b281c, 0xd92234, n_rad=8)
        coat.add_sweep([[s * 0.148, 1.48, 0.90], [s * 0.192, 1.545, 0.79], [s * 0.205, 1.605, 0.64]], 0.018, 0xd92234, 0xff4757, n_rad=6)
        coat.add_sweep([[s * 0.148, 1.475, 0.90], [s * 0.255, 1.44, 0.56], [s * 0.22, 1.44, 0.24]], 0.027, 0xd92234, 0xff4757, n_rad=7)

    # Hardware gold: sleigh bells, sweeping branching antlers with gold tips, stirrups
    hw.add_sphere(0.068, center=(0, 1.07, 0.78), c_lo=GOLD, c_hi=GOLD_HI, nu=12, nv=7)
    for s in (-1, 1):
        hw.add_sphere(0.048, center=(s * 0.11, 1.11, 0.74), c_lo=GOLD, c_hi=GOLD_HI, nu=10, nv=6)
        # Main sweeping curved antler beam
        hw.add_sweep([[s * 0.09, 1.69, 0.69], [s * 0.20, 1.92, 0.58], [s * 0.28, 2.16, 0.63], [s * 0.36, 2.34, 0.61]],
                     [0.028, 0.024, 0.018, 0.012], ANT_LO, ANT_HI, n_rad=8)
        # Brow tines & upper tines
        hw.add_sweep([[s * 0.13, 1.78, 0.65], [s * 0.15, 1.84, 0.76], [s * 0.16, 1.88, 0.86]], [0.016, 0.013, 0.010], ANT_LO, ANT_HI, n_rad=6)
        hw.add_sweep([[s * 0.22, 1.97, 0.59], [s * 0.29, 2.06, 0.68], [s * 0.34, 2.14, 0.75]], [0.016, 0.013, 0.010], ANT_LO, ANT_HI, n_rad=6)
        hw.add_sweep([[s * 0.28, 2.18, 0.64], [s * 0.27, 2.29, 0.70], [s * 0.26, 2.38, 0.75]], [0.014, 0.012, 0.009], ANT_LO, ANT_HI, n_rad=6)
        for pt in [[s * 0.16, 1.88, 0.86], [s * 0.34, 2.14, 0.75], [s * 0.36, 2.34, 0.61], [s * 0.26, 2.38, 0.75]]:
            hw.add_sphere(0.024, center=pt, c_lo=GOLD, c_hi=0xfff4ad, nu=8, nv=5)
        # Brass bit rings, rein trim & U-stirrups
        hw.add_torus(0.038, 0.013, center=(s * 0.148, 1.475, 0.90), rot=(0, math.pi * 0.5, 0), c_lo=BRASS, c_hi=GOLD_HI, nu=12, nv=6)
        hw.add_sweep([[s * 0.148, 1.498, 0.90], [s * 0.255, 1.463, 0.56], [s * 0.22, 1.463, 0.24]], 0.011, GOLD, GOLD_HI, n_rad=5)
        hw.add_torus(0.068, 0.018, center=(s * 0.29, 0.90, 0.19), rot=(0, math.pi * 0.5, math.pi * 0.8), c_lo=BRASS, c_hi=GOLD_HI, nu=14, nv=6, arc=math.pi * 1.45)
        hw.add_bevel_box((0.044, 0.024, 0.115), center=(s * 0.29, 0.842, 0.19), bevel=0.006, seg=1, c_lo=BRASS, c_hi=GOLD_HI)

    # Nose glow
    nose.add_sphere(0.062, center=(0, 1.505, 1.102), c_lo=0xffc8ce, c_hi=0xffffff, nu=12, nv=8)

    return {
        "body_coat": coat.build(),
        "hardware_gold": hw.build(),
        "nose_glow": nose.build(),
        "leg_fl": build_reindeer_leg(True),
        "leg_fr": build_reindeer_leg(True),
        "leg_bl": build_reindeer_leg(False),
        "leg_br": build_reindeer_leg(False),
    }


# ==============================================================================
# 3. HERO HOLIDAY TREE (foliage, snow_base, trim_gloss, star_gold)
# ==============================================================================
def add_sculpted_bough(builder: MeshBuilder, radius: float, height: float, y0: float, lobes: int, phase: float, is_snow: bool):
    """Add an organically sculpted multi-lobed spruce bough skirt (or snow cap on top)."""
    nu = max(16, lobes * 3)
    nv = 4
    verts, cols, uvs = [], [], []
    if is_snow:
        c_lo, c_hi = rgb(0xc4daf2), rgb(0xf8fbff)
    else:
        c_lo, c_hi = rgb(0x1a583f), rgb(0x3a946b)

    for j in range(nv + 1):
        v = j / nv  # 0 = top cone peak, 1 = ruffled scalloped bough rim
        for i in range(nu + 1):
            u = i / nu
            a = u * 2.0 * math.pi + phase
            scallop = 0.84 + 0.16 * math.cos(lobes * (a - phase)) + 0.05 * math.sin(lobes * 2 * (a - phase))
            droop = (v ** 1.45) * 0.22 * scallop
            rr = max(0.06, v * radius * scallop)
            yy = y0 + height * 0.5 - v * height - droop + (0.045 if is_snow else 0.0) * (1.0 - 0.35 * v)
            if is_snow and v < 0.08:
                rr *= 0.85
            pts_xyz = [math.cos(a) * rr, yy, math.sin(a) * rr]
            verts.append(pts_xyz)
            if is_snow:
                t = np.clip(1.0 - v * 0.42 + 0.1 * math.cos(lobes * (a - phase)), 0.0, 1.0)
                cols.append(lerp_rgb(c_lo, c_hi, t))
            else:
                inner_warm = max(0.0, 1.0 - v * 1.15) * 0.22
                t = np.clip(0.35 + 0.45 * (1.0 - v) + 0.22 * scallop, 0.0, 1.0)
                col = lerp_rgb(c_lo, c_hi, t)
                col[0] = min(1.0, col[0] + inner_warm * 0.55)
                col[1] = min(1.0, col[1] + inner_warm * 0.72)
                col[2] = min(1.0, col[2] + inner_warm * 0.22)
                cols.append(col)
            uvs.append([u, v])
    V = np.array(verts, dtype=np.float32)
    C = np.array(cols, dtype=np.float32)
    UV = np.array(uvs, dtype=np.float32)
    faces = []
    stride = nu + 1
    for j in range(nv):
        for i in range(nu):
            a = j * stride + i; b = a + 1; c = a + stride; d = c + 1
            faces.append([a, d, b]); faces.append([a, c, d])
    # Underside skirt cap for clean dark AO volume
    center_bot = np.array([0.0, y0 - height * 0.5, 0.0], dtype=np.float32)
    ci = len(V)
    V = np.vstack([V, center_bot[None, :]])
    C = np.vstack([C, (c_lo * 0.7)[None, :]])
    UV = np.vstack([UV, np.array([[0.5, 1.0]], dtype=np.float32)])
    base = nv * stride
    for i in range(nu):
        faces.append([ci, base + i, base + i + 1])
    F = np.array(faces, dtype=np.uint32)
    # Check signed volume -> outward CCW
    v0, v1, v2 = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    if np.sum(np.einsum('ij,ij->i', v0, np.cross(v1, v2))) < 0:
        F = F[:, [0, 2, 1]]
    builder.add_raw(V, F, C, UV, smooth=True)


def build_holiday_tree():
    fol = MeshBuilder()
    snow = MeshBuilder()
    trim = MeshBuilder()
    star = MeshBuilder()

    tiers = [
        (2.42, 2.02, 1.78, 8),
        (1.98, 1.76, 3.04, 7),
        (1.55, 1.54, 4.22, 7),
        (1.14, 1.32, 5.30, 6),
        (0.74, 1.15, 6.26, 5),
    ]

    # Bark trunk + gnarled roots
    fol.add_rod([0, 0.0, 0], [0, 1.95, 0], 0.45, 0.28, 0x3b2012, 0x7a4a2e, n_rad=10)
    for b in range(5):
        a = (b / 5.0) * 2.0 * math.pi + 0.3
        fol.add_rod([math.cos(a) * 0.25, 0.85, math.sin(a) * 0.25], [math.cos(a) * 0.72, 1.55, math.sin(a) * 0.72],
                    0.10, 0.055, 0x452616, 0x7a4a2e, n_rad=6)

    for i, (r, h, y, lobes) in enumerate(tiers):
        add_sculpted_bough(fol, r, h, y, lobes, i * 0.42, is_snow=False)
        add_sculpted_bough(snow, r * 0.96, h * 0.84, y + 0.07, lobes, i * 0.42, is_snow=True)
    add_sculpted_bough(fol, 0.45, 0.92, 7.05, 5, 2.1, is_snow=False)
    add_sculpted_bough(snow, 0.41, 0.72, 7.12, 5, 2.1, is_snow=True)

    # Stone curb blocks + crimson tree skirt + gift boxes
    snow.add_torus(2.62, 0.20, center=(0, 0.14, 0), rot=(math.pi * 0.5, 0, 0), c_lo=0x66758f, c_hi=0xa6b4cc, nu=22, nv=6)
    for i in range(16):
        a = (i / 16.0) * 2.0 * math.pi
        snow.add_bevel_box((0.48, 0.34, 0.92), center=(math.cos(a) * 2.56, 0.22, math.sin(a) * 2.56), rot=(0, -a, 0),
                           bevel=0.05, seg=0, c_lo=0x6f7e99 if i % 2 else 0x808fa9, c_hi=0xb0bdd4)
        if i % 2 == 0:
            snow.add_sphere(1.0, scale=(0.28, 0.13, 0.42), center=(math.cos(a) * 2.60, 0.40, math.sin(a) * 2.60),
                            rot=(0, -a, 0), c_lo=0xc8daf0, c_hi=0xf8fbff, nu=7, nv=4)
    # Pleated crimson skirt
    snow.add_rod([0, 0.08, 0], [0, 0.36, 0], 2.14, 0.45, 0x9c1828, 0xe03648, n_rad=24)

    # 8 Beveled Gift Boxes + Bows around base
    gift_pals = [
        (0xd92e3e, 0xffd23f), (0x1f7a4c, 0xff5a6e), (0x2968c8, 0xffffff), (0xe89b1e, 0x1a56b0),
    ]
    for i in range(8):
        a = (i / 8.0) * 2.0 * math.pi + 0.25
        rad = 1.48 + (i % 2) * 0.42
        sc = 0.56 + (i % 3) * 0.09
        gx, gz = math.cos(a) * rad, math.sin(a) * rad
        bc, rc = gift_pals[i % 4]
        snow.add_bevel_box((sc, sc * 0.84, sc), center=(gx, sc * 0.42 + 0.12, gz), rot=(0, a + 0.65, 0), bevel=0.04, seg=1, c_lo=mul_hex(bc, 0.8), c_hi=bc)
        trim.add_bevel_box((sc * 1.05, sc * 0.88, sc * 0.18), center=(gx, sc * 0.42 + 0.12, gz), rot=(0, a + 0.65, 0), bevel=0.02, seg=1, c_lo=mul_hex(rc, 0.85), c_hi=rc)
        trim.add_bevel_box((sc * 0.18, sc * 0.88, sc * 1.05), center=(gx, sc * 0.42 + 0.12, gz), rot=(0, a + 0.65, 0), bevel=0.02, seg=1, c_lo=mul_hex(rc, 0.85), c_hi=rc)

    # Sweeping golden garlands & 36 ornaments
    trim.add_torus(2.10, 0.055, center=(0, 0.11, 0), rot=(math.pi * 0.5, 0, 0), c_lo=0xc98b1e, c_hi=0xffe478, nu=20, nv=5)
    trim.add_rod([0, 7.28, 0], [0, 7.64, 0], 0.08, 0.05, 0xd99e26, 0xffdf6b, n_rad=6)
    for ti, (r, h, y, lobes) in enumerate(tiers):
        pts_garland = []
        steps_total = lobes * 4
        for k in range(steps_total + 1):
            u_loop = (k % 4) / 4.0
            a = (k / steps_total) * 2.0 * math.pi + ti * 0.42
            dip = math.sin(u_loop * math.pi) * (0.28 - ti * 0.03)
            rr = r * (0.93 + 0.05 * math.sin(u_loop * math.pi))
            pts_garland.append([math.cos(a) * rr, y - h * 0.34 - dip, math.sin(a) * rr])
        trim.add_sweep(pts_garland, 0.038 - ti * 0.003, 0xc98b1e, 0xffe67a, n_rad=5, cap=False)

    orn_counts = [11, 9, 7, 5, 4]
    orn_colors = [
        (0xa81628, 0xff5a6e), (0xc48618, 0xffe47a), (0x1a56b0, 0x68afff),
        (0x157d5a, 0x52e0a8), (0x962472, 0xf270c8), (0x9db4d4, 0xffffff),
    ]
    oi = 0
    for ti, (r, h, y, _lobes) in enumerate(tiers):
        cnt = orn_counts[ti]
        for j in range(cnt):
            u = (j + 0.5) / cnt
            a = u * 2.0 * math.pi + ti * 1.15
            row_t = 0.25 + (j % 3) * 0.22
            rr = r * (1.0 - row_t * 0.72) * 0.98
            ox, oz = math.cos(a) * rr, math.sin(a) * rr
            oy = y - h * 0.38 + row_t * h * 0.68
            oc, oc2 = orn_colors[oi % len(orn_colors)]
            rad = 0.14 - ti * 0.011
            trim.add_sphere(rad, center=(ox, oy, oz), c_lo=oc, c_hi=oc2, nu=7, nv=5)
            oi += 1

    # Faceted 5-point Star Topper at y = 7.82
    R, r_in, d = 0.50, 0.21, 0.17
    sV = [[0.0, 7.82, d], [0.0, 7.82, -d]]
    sC = [rgb(0xfff6c2), rgb(0xfff6c2)]
    for i in range(10):
        a = math.pi * 0.5 + (i / 10.0) * 2.0 * math.pi
        rad = R if i % 2 == 0 else r_in
        sV.append([math.cos(a) * rad, 7.82 + math.sin(a) * rad, 0.0])
        sC.append(rgb(0xffd24d if i % 2 == 0 else 0xf5a824))
    sF = []
    for i in range(10):
        i0 = 2 + i
        i1 = 2 + ((i + 1) % 10)
        sF.append([0, i0, i1])
        sF.append([1, i1, i0])
    star.add_raw(np.array(sV, dtype=np.float32), np.array(sF, dtype=np.uint32), np.array(sC, dtype=np.float32), smooth=False)

    return {
        "foliage": fol.build(),
        "snow_base": snow.build(),
        "trim_gloss": trim.build(),
        "star_gold": star.build(),
    }


# ==============================================================================
# 4. HERO FIREPLACE (stone_hearth, wood_mantel, wreath_foliage, iron_hardware, ember_glow)
#    Centered at local (0, 0, 0) -> placed at [fx=-5.2, 0, fz=-9.95] in lodge.js
# ==============================================================================
def build_fireplace():
    stone = MeshBuilder()
    wood = MeshBuilder()
    wreath = MeshBuilder()
    iron = MeshBuilder()
    ember = MeshBuilder()

    ST_TONES = [(0x3e495e, 0x67758e), (0x4c5870, 0x76859e), (0x5a6882, 0x8897b0), (0x364054, 0x5c6a82)]
    BRK_LO, BRK_HI = 0x2b201c, 0x46342c

    # Rounded stepped river-stone hearth apron & structural stone chimney breast
    stone.add_bevel_box((5.3, 0.28, 1.95), center=(0, 0.14, 0.48), bevel=0.07, seg=1, c_lo=0x3c475c, c_hi=0x6f7d96)
    stone.add_bevel_box((4.7, 2.86, 1.24), center=(0, 1.45, -0.36), bevel=0.08, seg=1, c_lo=0x364054, c_hi=0x5e6c84)
    stone.add_bevel_box((3.5, 3.45, 1.28), center=(0, 4.55, -0.34), bevel=0.08, seg=1, c_lo=0x3b465c, c_hi=0x63718a)
    stone.add_bevel_box((2.45, 4.8, 1.1), center=(0, 8.6, -0.42), bevel=0.08, seg=1, c_lo=0x404c63, c_hi=0x687690)

    # Soot-charred firebox interior
    stone.add_bevel_box((2.78, 1.96, 0.14), center=(0, 1.24, 0.33), bevel=0.02, seg=0, c_lo=BRK_LO, c_hi=BRK_HI)
    for sx in (-1.38, 1.38):
        stone.add_bevel_box((0.20, 1.96, 0.34), center=(sx, 1.24, 0.48), bevel=0.02, seg=0, c_lo=BRK_LO, c_hi=BRK_HI)
    stone.add_bevel_box((2.76, 0.05, 0.48), center=(0, 0.27, 0.48), bevel=0.01, seg=0, c_lo=0x221814, c_hi=0x352822)

    # Rounded sculpted river-stone arch ring around firebox opening
    n_arch = 11
    for i in range(n_arch):
        u = i / (n_arch - 1)
        a = u * math.pi
        ax = math.cos(a) * 1.62
        ay = 1.65 + math.sin(a) * 0.88
        sc_lo, sc_hi = ST_TONES[i % 4]
        stone.add_bevel_box((0.52, 0.42, 0.34), center=(ax, ay, 0.56), rot=(0, 0, a - math.pi * 0.5),
                            bevel=0.08, seg=1, c_lo=sc_lo, c_hi=sc_hi)

    # Lower cheek river stones & upper chimney breast staggered beveled boulders
    rng = np.random.default_rng(77)
    for row in range(4):
        y = 0.48 + row * 0.36
        for sx in (-1.88, 1.88):
            sc_lo, sc_hi = ST_TONES[(row + (1 if sx > 0 else 0)) % 4]
            stone.add_bevel_box((0.92, 0.34, 0.30), center=(sx + (0.06 if row % 2 else -0.06), y, 0.58),
                                bevel=0.07, seg=1, c_lo=sc_lo, c_hi=sc_hi)
    for row in range(7):
        y = 3.22 + row * 0.44
        for c0 in range(4):
            jx = (0.08 if row % 2 else -0.08) + (c0 - 1.5) * 0.78
            sc_lo, sc_hi = ST_TONES[(row * 3 + c0) % 4]
            stone.add_bevel_box((0.72, 0.37, 0.20), center=(jx, y, 0.34), rot=(0, 0, float(rng.uniform(-0.04, 0.04))),
                                bevel=0.07, seg=1, c_lo=sc_lo, c_hi=sc_hi)
    for row in range(7):
        y = 6.52 + row * 0.45
        for c0 in range(3):
            jx = (0.06 if row % 2 else -0.06) + (c0 - 1.0) * 0.68
            sc_lo, sc_hi = ST_TONES[(row * 2 + c0 + 1) % 4]
            stone.add_bevel_box((0.62, 0.38, 0.18), center=(jx, y, 0.17),
                                bevel=0.06, seg=1, c_lo=sc_lo, c_hi=sc_hi)

    # Heavy carved hand-hewn mantel beam + corbels + upper framing + stacked birch logs & charred firebox logs
    wood.add_bevel_box((5.1, 0.32, 0.92), center=(0, 2.92, 0.48), bevel=0.05, seg=2, c_lo=0x3c2010, c_hi=0x764726)
    for sx in (-1.85, 1.85):
        wood.add_bevel_box((0.28, 0.46, 0.62), center=(sx, 2.62, 0.56), bevel=0.05, seg=1, c_lo=0x3c2010, c_hi=0x6b3e1f)
    wood.add_bevel_box((3.75, 0.26, 0.48), center=(0, 6.24, 0.22), bevel=0.04, seg=1, c_lo=0x4b2a16, c_hi=0x7d4c2a)
    for dx in (-1.72, 1.72):
        wood.add_bevel_box((0.24, 3.3, 0.32), center=(dx, 4.62, 0.24), bevel=0.03, seg=1, c_lo=0x4b2a16, c_hi=0x764726)
    for dx in (-1.18, 1.18):
        wood.add_bevel_box((0.22, 3.6, 0.28), center=(dx, 8.0, 0.08), bevel=0.03, seg=1, c_lo=0x4b2a16, c_hi=0x764726)

    # Charred firebox logs
    for tilt, ry, off, idx_l in [(-0.35, 0.45, 0.0, 0), (0.35, -0.5, 0.12, 1), (0.0, 1.5, -0.1, 2)]:
        wood.add_rod([off - 0.55 * math.cos(ry), 0.38 + idx_l * 0.08, 0.50 - 0.55 * math.sin(ry)],
                     [off + 0.55 * math.cos(ry), 0.42 + idx_l * 0.08 + tilt * 0.15, 0.50 + 0.55 * math.sin(ry)],
                     0.115, 0.105, 0x24130c, 0x3b2216, n_rad=8)
    # Stacked split birch logs cleanly left of hearth apron (hearth spans x = -2.65..+2.65)
    log_spots = [
        (-3.32, 0.115), (-3.07, 0.115), (-2.82, 0.115),
        (-3.195, 0.315), (-2.945, 0.315),
    ]
    for bx, by in log_spots:
        wood.add_rod([bx, by, 0.06], [bx, by, 0.82], 0.115, 0.112, 0xd4cdc0, 0xf4efe6, n_rad=10)
        wood.add_rod([bx, by, 0.815], [bx, by, 0.855], 0.100, 0.098, 0xb88149, 0xe2b478, n_rad=10)

    # Lush sculpted evergreen holiday wreath over mantel (y = 4.35, z = 0.46)
    wy, wz = 4.35, 0.46
    wreath.add_torus(0.62, 0.18, center=(0, wy, wz), c_lo=0x174d36, c_hi=0x33865c, nu=24, nv=10)
    for k in range(12):
        ak = (k / 12.0) * 2.0 * math.pi
        wreath.add_sphere(0.16, scale=(1.1, 1.1, 0.8), center=(math.cos(ak) * 0.62, wy + math.sin(ak) * 0.62, wz + 0.06),
                          c_lo=0x1a563d, c_hi=0x3d996c, nu=7, nv=5)
    wreath.add_sphere(1.0, scale=(0.12, 0.10, 0.08), center=(0, wy - 0.56, wz + 0.14), c_lo=0xd92838, c_hi=0xff6270, nu=10, nv=6)
    for sx in (-1, 1):
        wreath.add_bevel_box((0.34, 0.18, 0.08), center=(sx * 0.22, wy - 0.52, wz + 0.12), rot=(0, 0, -sx * 0.35), bevel=0.025, seg=1, c_lo=0xc92030, c_hi=0xf75262)
        wreath.add_bevel_box((0.12, 0.38, 0.06), center=(sx * 0.13, wy - 0.78, wz + 0.11), rot=(0, 0, sx * 0.22), bevel=0.02, seg=1, c_lo=0xb81c2c, c_hi=0xe64555)
        wreath.add_sphere(0.088, center=(sx * 0.16, wy - 0.68, wz + 0.17), c_lo=0xd99e26, c_hi=0xffe47a, nu=10, nv=6)
    wreath.add_sphere(0.095, center=(0, wy + 0.52, wz + 0.14), c_lo=0xe8b428, c_hi=0xfff099, nu=10, nv=6)

    # Wrought iron grate + twin front andirons
    for bx in (-0.82, -0.41, 0.0, 0.41, 0.82):
        iron.add_rod([bx, 0.28, 0.64], [bx, 0.54, 0.72], 0.028, 0x1a1e26, 0x363e4f, n_rad=6)
    iron.add_rod([-0.92, 0.40, 0.68], [0.92, 0.40, 0.68], 0.026, 0x1a1e26, 0x363e4f, n_rad=6)
    for sx in (-0.98, 0.98):
        iron.add_rod([sx, 0.27, 0.74], [sx, 0.68, 0.74], 0.04, 0x1a1e26, 0x363e4f, n_rad=8)
        iron.add_sphere(0.072, center=(sx, 0.72, 0.74), c_lo=0x2a303d, c_hi=0x5e6a82, nu=10, nv=6)

    # Glowing ember bed + hot coal chunks inside grate
    ember.add_sphere(1.0, scale=(1.08, 0.14, 0.48), center=(0, 0.30, 0.50), c_lo=0xb82808, c_hi=0xff8c28, nu=10, nv=5)
    for cx, cz, sr in [(-0.42, 0.54, 0.09), (0.05, 0.52, 0.11), (0.38, 0.55, 0.09), (-0.18, 0.46, 0.08)]:
        ember.add_sphere(sr, scale=(1.2, 0.6, 1.0), center=(cx, 0.34, cz), c_lo=0xff4810, c_hi=0xffcc44, nu=7, nv=4)

    # Mantel decor: brass candlesticks, snow globe, cocoa mugs, draped evergreen garland & glowing fairy lights
    my, mz = 2.94, 0.66
    for ci0, dx in enumerate((-2.05, -1.72, 1.72, 2.05)):
        hc = 0.34 if ci0 % 2 == 0 else 0.24
        wood.add_rod([dx, my + 0.12, mz + 0.05], [dx, my + 0.22, mz + 0.05], 0.12, 0.06, 0xc9962c, 0xffe07d, n_rad=7)
        wood.add_rod([dx, my + 0.22, mz + 0.05], [dx, my + 0.28 + hc, mz + 0.05], 0.034, 0.032, 0xf7f1e3, 0xffffff, n_rad=6)
        ember.add_sphere(0.038, scale=(0.8, 1.6, 0.8), center=(dx, my + 0.33 + hc, mz + 0.05), c_lo=0xffa62e, c_hi=0xfff8c8, nu=6, nv=4)
    # Snow globe + festive cocoa mugs on mantel
    wood.add_rod([-0.72, my + 0.12, mz + 0.06], [-0.72, my + 0.26, mz + 0.06], 0.21, 0.17, 0x1f6258, 0x2f8a7b, n_rad=8)
    wood.add_sphere(0.22, center=(-0.72, my + 0.39, mz + 0.06), c_lo=0xcce6fa, c_hi=0xf4fbff, nu=10, nv=6)
    ember.add_sphere(0.075, center=(-0.72, my + 0.46, mz + 0.08), c_lo=0xffefad, c_hi=0xffffff, nu=6, nv=4)
    for mx, mc in ((0.65, 0xd93a48), (1.08, 0x2ea8b8)):
        wood.add_rod([mx, my + 0.12, mz + 0.06], [mx, my + 0.34, mz + 0.06], 0.095, 0.11, mul_hex(mc, 0.8), mc, n_rad=7)
        wood.add_sphere(0.058, scale=(1.2, 0.65, 1.2), center=(mx, my + 0.35, mz + 0.06), c_lo=0xeef4fc, c_hi=0xffffff, nu=6, nv=4)
    # Draped mantel evergreen garland + glowing fairy bulbs
    g_cols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff]
    for i in range(-5, 6):
        gx = i * 0.42
        sag = math.cos((i / 5.0) * math.pi * 0.5) * 0.12
        gy = my - 0.02 - (0.14 - sag)
        wreath.add_sphere(0.16, scale=(1.35, 0.72, 0.72), center=(gx, gy, mz + 0.34), c_lo=0x1d5b42, c_hi=0x358860, nu=7, nv=5)
        if i % 2 == 0:
            wreath.add_sphere(0.045, center=(gx + 0.08, gy - 0.04, mz + 0.44), c_lo=0xc82030, c_hi=0xff5a66, nu=6, nv=4)
        ember.add_sphere(0.048, center=(gx, gy - 0.08, mz + 0.44), c_lo=g_cols[(i + 5) % 4], c_hi=0xffffff, nu=6, nv=4)

    return {
        "stone_hearth": stone.build(),
        "wood_mantel": wood.build(),
        "wreath_foliage": wreath.build(),
        "iron_hardware": iron.build(),
        "ember_glow": ember.build(),
    }


# ==============================================================================
# 5. HERO COTTAGE (walls_body, roof_snow, stone_base, door_default, glow_panes)
#    CRITICAL: Exterior wall hue kept strictly in tintHouse band (h<0.024 or h>0.985, s>0.36, l in 0.3..0.62)
#    Footprint matches S.house exactly: W=10, Hh=4.6, D=5, F=2.5, RH=3.2, Porch=6.4x3.1
# ==============================================================================
def build_cottage():
    walls = MeshBuilder()
    roof = MeshBuilder()
    stone = MeshBuilder()
    door = MeshBuilder()
    glow = MeshBuilder()

    W, Hh, D, F, RH = 10.0, 4.6, 5.0, 2.5, 3.2
    WALL_LO, WALL_HI = 0x9b302a, 0xc84b42  # hue ~0.01, s~0.55, l~0.45 -> matches tintHouse() cleanly!
    TRIM, TRIM_LO = 0xf6f1e7, 0xd9d2c4
    WOOD, WOOD_HI = 0x5f3c22, 0x8d5c36
    SHUTTER_LO, SHUTTER_HI = 0x1a473b, 0x357d67
    STONE_LO, STONE_HI = 0x626e84, 0xa2aec4
    SNOW_LO, SNOW_HI = 0xc2d5ec, 0xffffff

    # Main cottage walls + beveled clapboard ridges + extruded gable
    walls.add_bevel_box((W, Hh, D), center=(0, Hh * 0.5, 0), bevel=0.06, seg=2, c_lo=WALL_LO, c_hi=WALL_HI, ao=0.14)
    # Gable triangular prism (front/back)
    gV = [
        [-W * 0.5, Hh, F], [W * 0.5, Hh, F], [0, Hh + RH, F],
        [-W * 0.5, Hh, -F], [W * 0.5, Hh, -F], [0, Hh + RH, -F],
    ]
    gF = [
        [0, 1, 2], [3, 5, 4],
        [0, 2, 5], [0, 5, 3],
        [1, 4, 5], [1, 5, 2],
    ]
    gC = [rgb(WALL_HI)] * 6
    walls.add_raw(np.array(gV, dtype=np.float32), np.array(gF, dtype=np.uint32), np.array(gC, dtype=np.float32), smooth=False)

    # Clapboard horizontal battens & corner trim boards (lightweight add_box keeps 12-house draw calls compact)
    for y in [1.0, 1.6, 2.2, 2.8, 3.4, 4.0]:
        walls.add_box((W - 0.12, 0.055, 0.06), center=(0, y, F + 0.01), c_lo=0x782520, c_hi=WALL_LO)
    for s in (-1, 1):
        walls.add_box((0.28, Hh, 0.28), center=(s * W * 0.5, Hh * 0.5, F), c_lo=TRIM_LO, c_hi=TRIM)
        walls.add_box((0.26, Hh, 0.26), center=(s * W * 0.5, Hh * 0.5, -F), c_lo=TRIM_LO, c_hi=TRIM)

    # Gable timber truss + horizontal tie beam
    walls.add_box((0.22, 1.5, 0.20), center=(0, Hh + RH - 0.8, F + 0.42), c_lo=WOOD, c_hi=WOOD_HI)
    walls.add_box((5.2, 0.18, 0.20), center=(0, Hh + 0.1, F + 0.18), c_lo=WOOD, c_hi=WOOD_HI)

    # Porch deck, front steps, columns & railings
    walls.add_bevel_box((6.4, 0.30, 3.1), center=(0, 0.15, F + 1.55), bevel=0.05, seg=0, c_lo=0x6e4627, c_hi=0x9a6a3e, ao=0.18)
    walls.add_box((2.6, 0.15, 0.62), center=(0, 0.075, F + 3.4), c_lo=0x784c29, c_hi=0x9a6a3e)
    for s in (-1, 1):
        walls.add_rod([s * 2.95, 0.34, F + 2.86], [s * 2.95, 3.60, F + 2.86], 0.135, 0.115, 0x6e4627, 0x9a6a3e, n_rad=8)
        walls.add_box((0.12, 0.12, 2.76), center=(s * 2.95, 1.05, F + 1.48), c_lo=TRIM_LO, c_hi=TRIM)
        walls.add_box((0.10, 0.10, 2.76), center=(s * 2.95, 0.45, F + 1.48), c_lo=TRIM_LO, c_hi=TRIM)
        for z_b in [0.36, 0.80, 1.24, 1.68, 2.12, 2.56]:
            walls.add_box((0.075, 0.62, 0.075), center=(s * 2.95, 0.75, F + z_b), c_lo=TRIM_LO, c_hi=TRIM)
        walls.add_box((1.5, 0.12, 0.12), center=(s * 2.2, 1.05, F + 2.86), c_lo=TRIM_LO, c_hi=TRIM)
        walls.add_box((1.5, 0.10, 0.10), center=(s * 2.2, 0.45, F + 2.86), c_lo=TRIM_LO, c_hi=TRIM)
        for bx in (1.54, 1.98, 2.42):
            walls.add_box((0.075, 0.64, 0.075), center=(s * bx, 0.72, F + 2.86), c_lo=TRIM_LO, c_hi=TRIM)

    # Door frame + recessed windows + shutters + attic window frame
    walls.add_box((1.92, 2.96, 0.14), center=(0, 1.77, F + 0.03), c_lo=TRIM_LO, c_hi=TRIM)
    for s in (-1, 1):
        wx, wy = s * 3.25, 2.75
        walls.add_box((2.14, 1.86, 0.12), center=(wx, wy, F + 0.05), c_lo=TRIM_LO, c_hi=TRIM)
        walls.add_box((1.86, 1.56, 0.06), center=(wx, wy, F + 0.095), c_lo=0x454d62, c_hi=0x454d62)
        walls.add_box((0.09, 1.48, 0.08), center=(wx, wy, F + 0.16), c_lo=TRIM, c_hi=TRIM)
        walls.add_box((1.76, 0.09, 0.08), center=(wx, wy + 0.1, F + 0.16), c_lo=TRIM, c_hi=TRIM)
        glow.add_box((1.72, 1.42, 0.06), center=(wx, wy, F + 0.125), c_lo=0xffaf54, c_hi=0xfff0b8)
        for k in (-1, 1):
            walls.add_box((0.46, 1.78, 0.13), center=(wx + k * 1.28, wy, F + 0.08), c_lo=SHUTTER_LO, c_hi=SHUTTER_HI)
        walls.add_box((2.38, 0.16, 0.44), center=(wx, wy - 0.95, F + 0.2), c_lo=TRIM_LO, c_hi=TRIM)

    # Hanging porch lantern bracket + glass
    walls.add_box((0.06, 0.06, 0.32), center=(1.3, 2.75, F + 0.16), c_lo=0x34405c, c_hi=0x4b5c82)
    walls.add_rod([1.3, 2.79, F + 0.32], [1.3, 2.65, F + 0.32], 0.04, 0.17, 0x34405c, 0x4b5c82, n_rad=6)
    glow.add_box((0.19, 0.28, 0.19), center=(1.3, 2.5, F + 0.32), c_lo=0xffc35e, c_hi=0xfff1c0)

    # Attic round window
    walls.add_torus(0.56, 0.11, center=(0, Hh + 1.2, F + 0.07), c_lo=TRIM_LO, c_hi=TRIM, nu=14, nv=5)
    walls.add_box((0.08, 0.98, 0.08), center=(0, Hh + 1.2, F + 0.16), c_lo=TRIM, c_hi=TRIM)
    walls.add_box((0.98, 0.08, 0.08), center=(0, Hh + 1.2, F + 0.16), c_lo=TRIM, c_hi=TRIM)
    glow.add_rod([0, Hh + 1.2, F + 0.07], [0, Hh + 1.2, F + 0.15], 0.47, 0.47, 0xffc878, 0xfff3c4, n_rad=12)

    # Roof slabs, overhanging rafters, snow blanket, icicles, porch awning & foundation drifts
    ang = math.atan2(RH, W * 0.5)
    ca, sa = math.cos(ang), math.sin(ang)
    roof_len = math.hypot(RH, W * 0.5) + 1.15
    light_cols = [0xff5a5a, 0xffd34d, 0x5fdc7a, 0x5ab8ff, 0xff9a3d]
    for s in (-1, 1):
        at = lambda d, n, z: (s * (d * ca + n * sa), Hh + RH - d * sa + n * ca, z)
        roof.add_box((roof_len, 0.22, D + 1.5), center=at(roof_len * 0.5 - 0.08, 0.12, 0), rot=(0, 0, -s * ang), c_lo=0x4a2c2c, c_hi=0x6a4038)
        roof.add_box((roof_len, 0.14, 0.18), center=at(roof_len * 0.5 - 0.08, -0.05, F + 0.65), rot=(0, 0, -s * ang), c_lo=WOOD, c_hi=WOOD_HI)
        for z_r in np.linspace(-F - 0.5, F + 0.5, 5):
            roof.add_box((0.65, 0.14, 0.14), center=at(roof_len - 0.18, -0.02, float(z_r)), rot=(0, 0, -s * ang), c_lo=WOOD, c_hi=WOOD_HI)
        roof.add_bevel_box((roof_len + 0.14, 0.36, D + 1.72), center=at(roof_len * 0.5 - 0.1, 0.40, 0), rot=(0, 0, -s * ang), bevel=0.14, seg=0, c_lo=SNOW_LO, c_hi=SNOW_HI)
        # Sculpted snow eaves overhang pillows & icicles
        for i in range(4):
            d_e = 0.75 + i * (roof_len - 1.1) / 3.0
            roof.add_sphere(0.48, scale=(1.15, 0.48, 0.46), center=at(d_e, 0.42, F + 0.80), rot=(0, 0, -s * ang), c_lo=SNOW_LO, c_hi=SNOW_HI, nu=8, nv=5)
        for i in range(5):
            d_e = 1.0 + i * (roof_len - 1.3) / 4.0
            ih = 0.30 + ((i * 7) % 5) * 0.09
            q = at(d_e, 0.0, F + 0.68)
            roof.add_rod([q[0], q[1], q[2]], [q[0], q[1] - ih, q[2]], 0.065, 0.008, 0xa9d6f5, 0xe9f6ff, n_rad=5)
        for i in range(7):
            q = at(0.75 + i * (roof_len - 1.5) / 6.0, -0.18, F + 0.45)
            lc = light_cols[(i + (2 if s > 0 else 0)) % 5]
            glow.add_sphere(0.11, center=(q[0], q[1] - 0.12 - (i % 2) * 0.04, q[2]), c_lo=lc, c_hi=0xffffff, nu=6, nv=4)

    # Ridge cap & porch awning roof + snow + ground drifts
    roof.add_rod([0, Hh + RH + 0.42, -(D + 1.7) * 0.5], [0, Hh + RH + 0.42, (D + 1.7) * 0.5], 0.34, 0.34, SNOW_LO, SNOW_HI, n_rad=10)
    roof.add_bevel_box((6.8, 0.18, 3.35), center=(0, 3.74, F + 1.62), rot=(0.14, 0, 0), bevel=0.04, seg=1, c_lo=0x4a2c2c, c_hi=0x6a4038)
    roof.add_bevel_box((6.98, 0.28, 3.50), center=(0, 3.96, F + 1.64), rot=(0.14, 0, 0), bevel=0.11, seg=2, c_lo=SNOW_LO, c_hi=SNOW_HI)
    for x_p in (-2.8, -1.7, -0.6, 0.6, 1.7, 2.8):
        roof.add_sphere(0.46, scale=(1.0, 0.50, 0.44), center=(x_p, 3.72, F + 3.28), c_lo=SNOW_LO, c_hi=SNOW_HI, nu=10, nv=6)
    for s in (-1, 1):
        roof.add_sphere(1.0, scale=(1.45, 0.46, 0.88), center=(s * 4.25, 0.02, F + 0.25), c_lo=SNOW_LO, c_hi=SNOW_HI, nu=10, nv=6)
        roof.add_sphere(1.0, scale=(1.25, 0.68, 1.55), center=(s * 5.25, 0.02, F - 0.40), c_lo=SNOW_LO, c_hi=SNOW_HI, nu=10, nv=6)
        roof.add_sphere(0.62, scale=(1.0, 0.44, 1.45), center=(s * 3.55, 0.02, F + 2.2), c_lo=SNOW_LO, c_hi=SNOW_HI, nu=10, nv=6)
    roof.add_bevel_box((2.4, 0.06, 0.44), center=(0, 0.17, F + 3.4), bevel=0.02, seg=1, c_lo=SNOW_LO, c_hi=SNOW_HI)

    # Stone foundation plinth + staggered river stones + brick/stone chimney (brick hue outside tintHouse!)
    stone.add_bevel_box((W + 0.32, 0.52, D + 0.32), center=(0, 0.26, 0), bevel=0.06, seg=2, c_lo=0x5c687e, c_hi=STONE_HI, ao=0.22)
    stone.add_bevel_box((W + 0.40, 0.11, D + 0.40), center=(0, 0.54, 0), bevel=0.03, seg=1, c_lo=0x8693a9, c_hi=0xb0bcd0)
    for i in range(-3, 4):
        bw = 1.24 + ((i * 3) % 3) * 0.08
        bh = 0.24 + (i % 2) * 0.05
        stone.add_bevel_box((bw, bh, 0.16), center=(i * 1.38, 0.18 + (i % 2) * 0.14, F + 0.16), bevel=0.04, seg=1, c_lo=STONE_LO, c_hi=STONE_HI)
    stone.add_bevel_box((0.98, 2.35, 0.98), center=(2.7, Hh + 2.5, -0.6), bevel=0.05, seg=2, c_lo=0x7d4c3e, c_hi=0x9c604e)
    stone.add_bevel_box((1.22, 0.24, 1.22), center=(2.7, Hh + 3.74, -0.6), bevel=0.05, seg=1, c_lo=0x738096, c_hi=STONE_HI)
    stone.add_rod([2.7, Hh + 3.83, -0.6], [2.7, Hh + 4.09, -0.6], 0.28, 0.24, 0x7a4a3c, 0x995e4c, n_rad=10)
    roof.add_sphere(0.56, scale=(1.0, 0.42, 1.0), center=(2.7, Hh + 3.82, -0.6), c_lo=SNOW_LO, c_hi=SNOW_HI, nu=10, nv=6)

    # Default Cottage Door + Transom + Wreath (skipped when noDoor=true)
    door.add_bevel_box((1.50, 2.65, 0.14), center=(0, 1.65, F + 0.06), bevel=0.03, seg=1, c_lo=0x1f5245, c_hi=0x37806a)
    door.add_bevel_box((1.10, 0.90, 0.17), center=(0, 0.95, F + 0.06), bevel=0.025, seg=1, c_lo=0x2a6b59, c_hi=0x3f8a74)
    door.add_sphere(0.09, center=(0.55, 1.50, F + 0.20), c_lo=0xd99e26, c_hi=0xffe47a, nu=8, nv=6)
    door.add_torus(0.36, 0.13, center=(0, 1.85, F + 0.20), c_lo=0x24644a, c_hi=0x3f9c70, nu=16, nv=7)
    door.add_sphere(0.10, scale=(1.3, 0.8, 0.7), center=(-0.09, 1.50, F + 0.30), c_lo=0xc92030, c_hi=0xe64555, nu=8, nv=5)
    door.add_sphere(0.10, scale=(1.3, 0.8, 0.7), center=(0.09, 1.50, F + 0.30), c_lo=0xc92030, c_hi=0xe64555, nu=8, nv=5)
    glow.add_bevel_box((0.95, 0.50, 0.16), center=(0, 2.55, F + 0.07), bevel=0.02, seg=1, c_lo=0xffd27a, c_hi=0xfff1c0)

    return {
        "walls_body": walls.build(),
        "roof_snow": roof.build(),
        "stone_base": stone.build(),
        "door_default": door.build(),
        "glow_panes": glow.build(),
    }


# ==============================================================================
# 6. HERO KID BOOTS (boot_shell, boot_sole, boot_cuff, boot_laces)
#    In knee-space (kid.js places at p: [0, -TH, 0]): sole bottom rests at exact y = -0.590!
# ==============================================================================
def build_kid_boots():
    shell = MeshBuilder()
    sole = MeshBuilder()
    cuff = MeshBuilder()
    laces = MeshBuilder()

    # Neutral baked-AO grayscale so kid.js can dynamically tint any boot/paw/sole/lace palette!
    # Boot shell: contoured rounded vamp + ankle collar (y in [-0.554, -0.422], z in [-0.095, +0.235])
    # Lofted boot foot (front-to-back? No, loft bottom-to-top from y=-0.556 up to y=-0.424!)
    foot_rings = []
    # Profile slices: (y, z_center, rx, rz, ao)
    slices = [
        (-0.554, 0.064, 0.094, 0.156, 0.76),
        (-0.530, 0.068, 0.106, 0.168, 0.88),
        (-0.495, 0.056, 0.104, 0.154, 0.96),
        (-0.455, 0.028, 0.098, 0.122, 1.00),
        (-0.424, 0.008, 0.094, 0.102, 0.94),
    ]
    n_rad = 18
    for y, cz, rx, rz, ao in slices:
        pts, cols = [], []
        for s in range(n_rad):
            a = (s / n_rad) * 2.0 * math.pi
            ca, sa = math.cos(a), math.sin(a)
            # Rounder toe bulb at +z (sa > 0), slightly trimmer heel at -z
            z_bulge = 1.06 if sa > 0 else 0.92
            px = ca * rx * (0.94 if y < -0.535 else 1.0)
            pz = cz + sa * rz * z_bulge
            pts.append([px, y, pz])
            cols.append([ao, ao, ao])
        foot_rings.append((np.array(pts, dtype=np.float32), np.array(cols, dtype=np.float32)))
    shell.add_loft(foot_rings, n_rad=n_rad, cap_start=True, cap_end=True)

    # Contoured rubber tread lug sole hugging boot footprint (y in [-0.590, -0.550])
    sole_rings = []
    sole_slices = [
        (-0.590, 0.064, 0.098, 0.162, 0.68),
        (-0.576, 0.066, 0.108, 0.172, 0.85),
        (-0.552, 0.066, 0.106, 0.168, 0.94),
    ]
    for y, cz, rx, rz, ao in sole_slices:
        pts, cols = [], []
        for s in range(n_rad):
            a = (s / n_rad) * 2.0 * math.pi
            ca, sa = math.cos(a), math.sin(a)
            z_bulge = 1.06 if sa > 0 else 0.92
            pts.append([ca * rx, y, cz + sa * rz * z_bulge])
            cols.append([ao, ao, ao])
        sole_rings.append((np.array(pts, dtype=np.float32), np.array(cols, dtype=np.float32)))
    sole.add_loft(sole_rings, n_rad=n_rad, cap_start=True, cap_end=True)

    # Plump ribbed winter fleece cuff collar wrapping y in [-0.432, -0.354]
    cuff.add_torus(0.092, 0.036, center=(0, -0.394, 0.004), rot=(math.pi * 0.5, 0, 0), c_lo=0xd8d8d8, c_hi=0xffffff, nu=18, nv=8)

    # Criss-cross sculpted boot laces & buckle over instep
    for i in range(3):
        yl = -0.495 + i * 0.028
        zl = 0.145 - i * 0.014
        laces.add_rod([-0.045, yl, zl], [0.045, yl + 0.018, zl - 0.010], 0.009, 0xd8d8d8, 0xffffff, n_rad=6)
        laces.add_rod([0.045, yl, zl], [-0.045, yl + 0.018, zl - 0.010], 0.009, 0xd8d8d8, 0xffffff, n_rad=6)

    return {
        "boot_shell": shell.build(),
        "boot_sole": sole.build(),
        "boot_cuff": cuff.build(),
        "boot_laces": laces.build(),
    }


def main():
    models = [
        ("hero_snowmobile.glb", build_snowmobile()),
        ("hero_reindeer.glb", build_reindeer()),
        ("hero_holiday_tree.glb", build_holiday_tree()),
        ("hero_fireplace.glb", build_fireplace()),
        ("hero_cottage.glb", build_cottage()),
        ("hero_kid_boots.glb", build_kid_boots()),
    ]
    for fname, meshes in models:
        tris, verts, sz = write_glb(OUT_DIR / fname, meshes)
        print(f"Wrote {fname:24s} {tris:5d} tris  {verts:5d} verts  {sz / 1024:6.1f} KB")


if __name__ == "__main__":
    main()
