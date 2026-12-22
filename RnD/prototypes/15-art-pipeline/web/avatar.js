/* avatar.js (prototype): GLB kit -> one skinned mesh per kid. Grade proportions are applied ONCE to the bind pose, so they cost nothing per frame. */
window.Avatar = (function () {
  const T = THREE, KIT = {}, CLIPS = {}; let RIG;
  const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
  async function load(base, files) {
    RIG = await (await fetch(base + "rig.json")).json(); const L = new T.GLTFLoader(); L.setMeshoptDecoder(MeshoptMini);
    await Promise.all(files.map((f) => new Promise((ok, no) => L.load(base + f + ".glb", (g) => {
      g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh) KIT[f + "/" + o.name.replace(/^m_/, "")] = part(o); }); (g.animations || []).forEach((a) => { CLIPS[a.name] = a; }); ok(); }, undefined, no))));
  }
  function part(o) {
    const g = o.geometry, c = g.attributes.color, n = c.count, k = c.normalized ? (c.array instanceof Uint8Array ? 255 : 65535) : 1, shade = new Float32Array(n * 3), slot = new Uint8Array(n);
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) shade[i * 3 + j] = c.array[i * 4 + j] / k; slot[i] = Math.round(c.array[i * 4 + 3] / k * 255); }
    let si = null; if (g.attributes.skinIndex) { const map = o.skeleton.bones.map((b) => RIG.bones.indexOf(b.name)), a = g.attributes.skinIndex.array; si = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) si[i] = Math.max(0, map[a[i]]); }
    return { pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv && g.attributes.uv.array, idx: g.index.array, shade, slot, si, sw: si && g.attributes.skinWeight.array, n };
  }
  function joints(gr) {
    const G = RIG.grades[gr], C = RIG.const, j = RIG.joints, o = { root: [0, 0, 0] }, S = {}, w = G.width, foot = 0.12, t = G.torso, a = G.arm;
    ["L", "R"].forEach((s) => { S["thigh" + s] = S["shin" + s] = [w, G.leg, w]; S["arm" + s] = S["fore" + s] = [a, a, a]; });
    S.root = [1, 1, 1]; S.hips = S.spine = [w, t, w]; S.head = [G.head, G.head, G.head];
    const add = (p, c, q, s) => p.map((v, i) => v + (c[i] - q[i]) * s[i]);
    o.hips = [0, (C.HIPY - foot) * G.leg + foot, 0]; o.spine = add(o.hips, j.spine, j.hips, S.hips); o.head = [0, o.spine[1] + (C.NECK - j.spine[1]) * t + (C.HEADY - C.NECK) * G.head, 0];
    ["L", "R"].forEach((s) => { o["arm" + s] = add(o.spine, j["arm" + s], j.spine, S.spine); o["fore" + s] = add(o["arm" + s], j["fore" + s], j["arm" + s], [a, a, a]); o["thigh" + s] = add(o.hips, j["thigh" + s], j.hips, [w, 1, w]); o["shin" + s] = [o["thigh" + s][0], (C.KNEE - foot) * G.leg + foot, 0.01]; });
    return { o, S };
  }
  /** merge parts -> { geometry (position, normal, col, skinIndex, skinWeight), joints } */
  function merge(names, pal, gr) {
    const ps = names.map((n) => { if (!KIT[n]) throw Error("no part " + n); return KIT[n]; }), N = ps.reduce((s, p) => s + p.n, 0), I = ps.reduce((s, p) => s + p.idx.length, 0), rig = ps[0].si && gr ? joints(gr) : null;
    const P = new Float32Array(N * 3), R = new Int8Array(N * 4), C = new Uint8Array(N * 4), X = new Uint8Array(N * 4), W = new Uint8Array(N * 4), D = new Uint16Array(I), UV = ps[0].uv ? new Float32Array(N * 2) : null; let v = 0, ii = 0;
    const B = rig && RIG.bones.map((b) => { const s = b.startsWith("shin"); return { j: RIG.joints[b], o: rig.o[b], S: rig.S[b], shin: s, k: s ? (rig.o[b][1] - 0.33) / (RIG.joints[b][1] - 0.33) : 0 }; });
    const nrm = [0, 0, 1], hy = rig ? rig.o.head[1] : 0;
    ps.forEach((p, pi) => { const head = /kid_base.(head|face)/.test(names[pi]);
      for (let i = 0; i < p.idx.length; i++) D[ii++] = p.idx[i] + v;
      for (let i = 0; i < p.n; i++, v++) {
        const a = i * 3, x = p.pos[a], y = p.pos[a + 1], z = p.pos[a + 2]; let nx = x, ny = y, nz = z;
        if (B) { nx = ny = nz = 0; let sum = 0; for (let q = 0; q < 4; q++) { const w = p.sw[i * 4 + q]; if (!w) continue; const b = B[p.si[i * 4 + q]]; nx += w * (b.o[0] + (x - b.j[0]) * b.S[0]);
            if (b.shin) { ny += w * (y < 0.33 ? y : 0.33 + (y - 0.33) * b.k); nz += w * z * b.S[0]; } else { ny += w * (b.o[1] + (y - b.j[1]) * b.S[1]); nz += w * (b.o[2] + (z - b.j[2]) * b.S[2]); }
            X[v * 4 + q] = p.si[i * 4 + q]; const wq = Math.round(w * 255); W[v * 4 + q] = wq; sum += wq; } W[v * 4] += 255 - sum; }
        if (head) { const cx = nx, cy = ny - hy, cz = nz, l = Math.hypot(cx, cy, cz) || 1, f = .72; nrm[0] = p.nor[a] * (1 - f) + cx / l * f; nrm[1] = p.nor[a + 1] * (1 - f) + cy / l * f; nrm[2] = p.nor[a + 2] * (1 - f) + cz / l * f; const m = Math.hypot(...nrm); nrm[0] /= m; nrm[1] /= m; nrm[2] /= m; } else { nrm[0] = p.nor[a]; nrm[1] = p.nor[a + 1]; nrm[2] = p.nor[a + 2]; }
        P[v * 3] = nx; P[v * 3 + 1] = ny; P[v * 3 + 2] = nz; const s = p.slot[i], c = pal[s] || WHITE;
        for (let q = 0; q < 3; q++) { R[v * 4 + q] = nrm[q] * 127; C[v * 4 + q] = Math.min(255, p.shade[a + q] * c[q] * 255); } C[v * 4 + 3] = s === 254 ? 255 : 0;
        if (UV) { UV[v * 2] = p.uv[i * 2]; UV[v * 2 + 1] = p.uv[i * 2 + 1]; }
      }
    });
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(P, 3)); g.setAttribute("normal", new T.BufferAttribute(R, 4, true)); g.setAttribute("col", new T.BufferAttribute(C, 4, true));
    if (UV) g.setAttribute("uv", new T.BufferAttribute(UV, 2)); if (B) { g.setAttribute("skinIndex", new T.BufferAttribute(X, 4)); g.setAttribute("skinWeight", new T.BufferAttribute(W, 4, true)); } g.setIndex(new T.BufferAttribute(D, 1)); return { g, rig };
  }
  const WHITE = [1, 1, 1];
  const palette = (look) => { const p = []; Object.keys(look).forEach((k) => { if (RIG.slots[k] != null) p[RIG.slots[k]] = hex(look[k]); }); return p; };
  function build(look, gr, names, mat, faceMat) {
    const { g, rig } = merge(names, palette(look), gr), fg = merge(["kid_base/face"], (() => { const p = []; p[RIG.slots.skin] = hex(look.skin); return p; })(), gr).g;
    const bones = RIG.bones.map((b) => { const o = new T.Bone(); o.name = b; return o; });
    RIG.bones.forEach((b, i) => { const pr = RIG.parent[b], q = rig.o[b], z = pr ? rig.o[pr] : [0, 0, 0]; bones[i].position.set(q[0] - z[0], q[1] - z[1], q[2] - z[2]); if (pr) bones[RIG.bones.indexOf(pr)].add(bones[i]); });
    const root = new T.Group(); root.add(bones[0]); root.updateMatrixWorld(true); const sk = new T.Skeleton(bones);
    const mk = (geo, m) => { const s = new T.SkinnedMesh(geo, m); s.frustumCulled = false; root.add(s); s.bind(sk, new T.Matrix4()); return s; };
    const body = mk(g, mat), face = mk(fg, faceMat); return { root, body, face, bones, sk, seatY: rig.o.hips[1], tris: g.index.count / 3 + fg.index.count / 3 };
  }
  /** rotation-only copy of a clip (root keeps its small bounce), so one clip fits every grade */
  function clip(n) { const a = CLIPS[n]; return new T.AnimationClip(n, a.duration, a.tracks.filter((t) => /quaternion$/.test(t.name) || /^root\.position/.test(t.name))); }
  function poseAt(av, n, t) { const m = new T.AnimationMixer(av.root); m.clipAction(clip(n)).play(); m.setTime(t); av.root.updateMatrixWorld(true); return m; }
  return { load, KIT, CLIPS, merge, palette, build, poseAt, clip, get RIG() { return RIG; } };
})();
