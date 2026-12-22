/* Small plain-JS decoder for EXT_meshopt_compression v0, written from the Khronos extension text (prototype only: production
   should use the official meshopt_decoder.js, about 25 KB with WASM + SIMD). Supports what Blender 5.2 writes. */
window.MeshoptMini = (function () {
  function verts(dst, count, stride, src) {
    if (src[0] !== 0xa0) throw Error("meshopt: vertex header " + src[0]);
    const maxB = Math.min((8192 / stride) & ~15, 256), prev = src.slice(src.length - stride), del = new Uint8Array(256); let o = 1;
    for (let b0 = 0; b0 < count; b0 += maxB) {
      const n = Math.min(count - b0, maxB), groups = (n + 15) >> 4, hb = (groups + 3) >> 2;
      for (let k = 0; k < stride; k++) {
        const h = o; o += hb;
        for (let g = 0; g < groups; g++) {
          const mode = (src[h + (g >> 2)] >> ((g & 3) << 1)) & 3, d = g << 4;
          if (mode === 0) for (let m = 0; m < 16; m++) del[d + m] = 0;
          else if (mode === 3) { for (let m = 0; m < 16; m++) del[d + m] = src[o + m]; o += 16; }
          else { const s = o, bits = mode === 1 ? 2 : 4, mask = (1 << bits) - 1; o += bits * 2;
            for (let m = 0; m < 16; m++) { const per = 8 / bits, v = (src[s + ((m / per) | 0)] >> (8 - bits * (1 + m % per))) & mask; del[d + m] = v === mask ? src[o++] : v; } }
        }
        let p = prev[k]; for (let m = 0; m < n; m++) { const z = del[m]; p = (p + ((z >> 1) ^ -(z & 1))) & 255; dst[(b0 + m) * stride + k] = p; } prev[k] = p;
      }
    }
  }
  function tris(dst, count, stride, src) {
    const ver = src[0]; if (ver !== 0xe1 && ver !== 0xe0) throw Error("meshopt: index header " + ver);
    const out = stride === 2 ? new Uint16Array(dst.buffer, dst.byteOffset, count) : new Uint32Array(dst.buffer, dst.byteOffset, count), T = count / 3; let co = 1, o = 1 + T, next = 0, last = 0, w = 0; const aux = src.length - 16, E = [], V = [];
    for (let i = 0; i < 16; i++) { E.push([-1, -1]); V.push(-1); }
    const pv = (x) => { V.unshift(x); V.length = 16; }, pe = (a, b) => { E.unshift([a, b]); E.length = 16; };
    const leb = () => { let r = 0, s = 0, b; do { b = src[o++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r >>> 0; }, di = () => { const v = leb(); return (last += (v >>> 1) ^ -(v & 1)); };
    for (let i = 0; i < T; i++) {
      const c0 = src[co++], h = c0 >> 4, l = c0 & 15; let a, b, c;
      if (h < 15) { a = E[h][0]; b = E[h][1]; const lim = ver === 0xe1 ? 13 : 15;
        if (l === 0) { c = next++; pv(c); } else if (l < lim) c = V[l]; else if (l === 13) { c = --last; pv(c); } else if (l === 14) { c = ++last; pv(c); } else { c = di(); pv(c); }
        pe(c, b); pe(a, c); }
      else {
        let z, x, e; if (l < 14) { e = src[aux + l]; a = next++; } else { e = src[o++]; if (e === 0) next = 0; a = l === 14 ? next++ : null; if (a === null) a = di(); }
        z = e >> 4; x = e & 15; const f = l >= 14; b = z === 0 ? next++ : f && z === 15 ? di() : V[z - 1]; c = x === 0 ? next++ : f && x === 15 ? di() : V[x - 1];
        pv(a); if (z === 0 || (f && z === 15)) pv(b); if (x === 0 || (f && x === 15)) pv(c); pe(b, a); pe(c, b); pe(a, c); }
      out[w++] = a; out[w++] = b; out[w++] = c;
    }
  }
  function exp(dst) { const I = new Int32Array(dst.buffer, dst.byteOffset, dst.byteLength >> 2), F = new Float32Array(dst.buffer, dst.byteOffset, dst.byteLength >> 2); for (let i = 0; i < I.length; i++) { const v = I[i]; F[i] = ((v << 8) >> 8) * Math.pow(2, v >> 24); } }
  function quat(dst) { const Q = new Int16Array(dst.buffer, dst.byteOffset, dst.byteLength >> 1); for (let i = 0; i < Q.length; i += 4) { const iw = Q[i + 3], m = iw & 3, k = Math.SQRT1_2 / (iw | 3), x = Q[i] * k, y = Q[i + 1] * k, z = Q[i + 2] * k, w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
    Q[i + ((m + 1) & 3)] = Math.round(x * 32767); Q[i + ((m + 2) & 3)] = Math.round(y * 32767); Q[i + ((m + 3) & 3)] = Math.round(z * 32767); Q[i + m] = Math.round(w * 32767); } }
  return { supported: true, ready: Promise.resolve(), decodeGltfBuffer(dst, count, size, src, mode, filter) {
    if (mode === "ATTRIBUTES") verts(dst, count, size, src); else if (mode === "TRIANGLES") tris(dst, count, size, src); else throw Error("meshopt mode " + mode);
    if (filter === "EXPONENTIAL") exp(dst); else if (filter === "QUATERNION") quat(dst); else if (filter && filter !== "NONE") throw Error("meshopt filter " + filter); } };
})();
