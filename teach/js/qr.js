/* A small QR code maker (ISO 18004): text as bytes, error correction M, sizes 1 to 6, which is up to 106 letters. Our own code,
   so that no outside service ever sees a class code. qr(text) gives rows of true (dark) and false. */
const SIZES = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]];      // data bytes, check bytes per block, blocks

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x << 1 ^ (x > 127 ? 0x11d : 0); }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function check(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((v, k) => v ^ (k ? mul(gen[k - 1], EXP[i]) : 0));
  const rest = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]; if (f) for (let k = 0; k <= n; k++) rest[i + k] ^= mul(gen[k], f); }
  return rest.slice(data.length);
}
const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
  (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];

export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)], v = SIZES.findIndex(([d]) => bytes.length <= d - 2) + 1;
  if (!v) throw new Error("Too long for a QR code");
  const [size, ec, blocks] = SIZES[v - 1], n = 17 + 4 * v;
  // 4 bits "bytes", 8 bits length, the text, 4 bits end; then the filling bytes.
  const half = [4, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((b) => [b >> 4, b & 15]), 0], data = [];
  for (let i = 0; i < half.length; i += 2) data.push(half[i] << 4 | half[i + 1]);
  for (let i = 0; data.length < size; i++) data.push(i % 2 ? 0x11 : 0xec);
  const each = size / blocks, parts = Array.from({ length: blocks }, (_, b) => data.slice(b * each, (b + 1) * each)), checks = parts.map((p) => check(p, ec)), all = [];
  for (let i = 0; i < each; i++) for (const p of parts) all.push(p[i]);
  for (let i = 0; i < ec; i++) for (const p of checks) all.push(p[i]);

  const grid = Array.from({ length: n }, () => Array(n).fill(null)), put = (r, c, on) => { if (r >= 0 && c >= 0 && r < n && c < n) grid[r][c] = on; };
  for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]])
    for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) { const d = Math.max(Math.abs(x - 3), Math.abs(y - 3)); put(r + y, c + x, d < 2 || d === 3); }
  for (let i = 8; i < n - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;
  if (v > 1) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) put(n - 7 + y, n - 7 + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  const format = (g, mask) => {
    let e = mask << 10;                                             // level M is 00
    for (let i = 14; i > 9; i--) if (e >> i & 1) e ^= 0x537 << (i - 10);
    const f = (mask << 10 | e) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = (f >> i & 1) === 1;
      if (i < 6) g[i][8] = on; else if (i < 8) g[i + 1][8] = on; else if (i === 8) g[8][7] = on; else g[8][14 - i] = on;
      if (i < 8) g[8][n - 1 - i] = on; else g[n - 15 + i][8] = on;
    }
    g[n - 8][8] = true;
  };
  format(grid, 0);                                                  // keeps these places free for now
  const free = grid.map((r) => r.map((x) => x === null));
  let k = 0;
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let i = 0; i < n; i++) for (const x of [c, c - 1]) {
      const y = up ? n - 1 - i : i;
      if (free[y][x]) { grid[y][x] = (all[k >> 3] >> (7 - (k & 7)) & 1) === 1; k++; }
    }
  }
  let best = null, least = Infinity;
  MASKS.forEach((m, i) => {
    const g = grid.map((r, y) => r.map((on, x) => (free[y][x] ? on !== (m(y, x) === 0) : on)));
    format(g, i);
    const p = cost(g);
    if (p < least) { least = p; best = g; }
  });
  return best;
}
/** How hard a pattern is to read, by the four rules of the standard. */
function cost(g) {
  const n = g.length, lines = [...g, ...g.map((_, i) => g.map((r) => r[i]))];
  let sum = 0, dark = 0;
  for (const l of lines) {
    const s = l.map((x) => +x).join("");
    for (const m of s.match(/0{5,}|1{5,}/g) || []) sum += m.length - 2;
    for (const p of ["10111010000", "00001011101"]) for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) sum += 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    dark += +g[y][x];
    if (y && x && g[y][x] === g[y - 1][x] && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x - 1]) sum += 3;
  }
  return sum + 10 * Math.floor(Math.abs(dark * 20 / (n * n) - 10));
}
