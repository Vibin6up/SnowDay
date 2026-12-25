/* Snow Day core: SD.Vis, small inline-SVG pictures for questions (DESIGN_v2 6.2). Card C2.
   Every builder returns a string (SVG or HTML) that skills put in q.body or answers[i].html.
   No DOM and no SD.Q needed at load time, so the script order does not matter.
   Pictures are sized by viewBox: they scale cleanly in the card body and on answer buttons.
   Most builders take a last argument o = { h, vh } where h is the display height in px (the width follows the aspect);
   the height is also capped at vh % of the window height (default 23) so the card fits on 1366x768 without scrolling.

   SVG pictures
     clock(h, m, o)                analog clock; short red hour hand, long ink minute hand
     tenFrame(n, o)                one ten-frame with n counters; o.cross = how many of the last counters get an X
     tenFrames(a, b, o)            two stacked ten-frames: a red counters, then b blue ones (o.same: all red);
                                   o.cross crosses out the last counters across both frames (for subtraction)
     numberLine(min, max, step, mark|null, o)
                                   o.labelEvery (label every Nth tick), o.labels:[values], o.fmt(v)->string
                                   ("3/4" style strings draw as stacked fractions), o.markLabel (text over the mark),
                                   o.jumps:[[from,to,label?],...] hop arcs, o.ask (value whose label shows "?"), o.sub minor ticks per step
     fractionBar(n, d, o)          bar in d equal parts, n shaded; o.color, o.w
     fractionCircle(n, d, o)       circle in d equal slices, n shaded; o.color
     coins(list, o)                US coins drawn as sized discs with a big value label; list items:
                                   "p" 1¢, "n" 5¢, "d" 10¢, "q" 25¢, "h" 50¢, "$" a one-dollar bill. o.perRow (default 6)
     dollar(o)                     one-dollar bill (also used by coins for "$")
     base10(h, t, o, opts)         hundreds flats, tens rods and ones cubes
     array(rows, cols, o)          dots in rows; o.emoji draws an emoji per cell; o.groups circles each row
     shape(name, o)                2D shapes: circle, oval, triangle, square, rectangle, pentagon, hexagon, octagon,
                                   trapezoid, rhombus, parallelogram; o.color, o.rot (degrees)
     angle(deg, o)                 two rays with an arc (a square corner at 90); o.flip mirrors it
     prism(l, w, h, o)             isometric box of unit cubes; o.labels shows the edge lengths; o.cubes:false draws a solid box
     rectArea(w, h, o)             rectangle; o.grid (default true) unit squares; o.labels side lengths; o.unit ("cm")
     hundredGrid(n, o)             10 x 10 grid with n squares shaded (column by column), for decimals
     barGraph(items, o)            bar chart; items:[{label,value,color?}], o:{title,unit,step,max,showValues,label}
     pictureGraph(items, o)        winter pictograph; items:[{label,value,icon?,emoji?,color?}],
                                   o:{title,scale,unit,icon,keyLabel,label}; crisp vector icons + accessible aria-label
   HTML helpers (not SVG)
     frac(n, d, o)                 stacked fraction in the current font; o.whole for a mixed number
     column(a, b, op, o)           a vertical sum/difference/product, right aligned, with a ? box for the answer
     SD.Vis.names                  list of shape names shape() knows
*/
(function (SD) {
  "use strict";
  const INK = "#1d2b4f", SNOW = "#f7fbff", ICE = "#dff1ff", ICE2 = "#bfe0f7", SKY = "#8ecdf5",
    RED = "#d93a48", GREEN = "#2f8a57", SUN = "#ffcf4a", COCOA = "#7a4a2e";
  const FONT = "Andika, Century Gothic, Trebuchet MS, Verdana, sans-serif";
  const r2 = (n) => Math.round(n * 100) / 100;
  const pts = (list) => list.map((p) => r2(p[0]) + "," + r2(p[1])).join(" ");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /** Wrap shapes in an <svg> with a viewBox of w x h, shown h px tall by default (o.h overrides). */
  function svg(w, h, inner, o, defH) {
    o = o || {};
    const dh = o.h || defH || h, dw = Math.round((w * dh) / h);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r2(w)} ${r2(h)}" width="${dw}" height="${dh}" role="img"` +
      (o.label ? ` aria-label="${esc(o.label)}"` : ' aria-hidden="true"') +
      ` font-family="${FONT}" style="flex:none;width:auto;height:min(${o.vh || 23}vh,${dh}px)">${inner}</svg>`;
  }
  /** Centered text. */
  function txt(x, y, s, size, o) {
    o = o || {};
    return `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}" font-weight="${o.weight || 700}" fill="${o.fill || INK}" text-anchor="${o.anchor || "middle"}" dominant-baseline="central"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 4}" paint-order="stroke"` : ""}>${esc(s)}</text>`;
  }
  /** Text that may be a fraction "a/b" (drawn stacked) or plain. */
  function label(x, y, s, size) {
    const m = /^(\d+)\/(\d+)$/.exec(String(s));
    if (!m) return txt(x, y, s, size);
    const fs = size * 0.82, wd = Math.max(m[1].length, m[2].length) * fs * 0.62 + 6;
    return txt(x, y - fs * 0.6, m[1], fs) + `<line x1="${r2(x - wd / 2)}" y1="${r2(y)}" x2="${r2(x + wd / 2)}" y2="${r2(y)}" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>` + txt(x, y + fs * 0.62, m[2], fs);
  }
  const polar = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];

  const V = {};

  /* ---------- clock ---------- */
  V.clock = function (h, m, o) {
    m = Math.max(0, Math.min(59, Math.round(m || 0))); h = ((Math.round(h) % 12) + 12) % 12;
    const c = 110;
    let s = `<circle cx="${c}" cy="${c}" r="104" fill="${SKY}" stroke="${INK}" stroke-width="5"/>` +
      `<circle cx="${c}" cy="${c}" r="93" fill="#fff" stroke="${INK}" stroke-width="3"/>`;
    for (let i = 0; i < 60; i++) {
      const big = i % 5 === 0, a = polar(c, c, 91, i * 6), b = polar(c, c, big ? 81 : 86, i * 6);
      s += `<line x1="${r2(a[0])}" y1="${r2(a[1])}" x2="${r2(b[0])}" y2="${r2(b[1])}" stroke="${INK}" stroke-width="${big ? 3.5 : 1.6}" stroke-linecap="round"/>`;
    }
    for (let i = 1; i <= 12; i++) { const p = polar(c, c, 67, i * 30); s += txt(p[0], p[1] + 1, i, 22); }
    const ha = (h + m / 60) * 30, ma = m * 6, hp = polar(c, c, 46, ha), mp = polar(c, c, 76, ma);
    const ht = polar(c, c, -8, ha), mt = polar(c, c, -10, ma);
    s += `<line x1="${r2(ht[0])}" y1="${r2(ht[1])}" x2="${r2(hp[0])}" y2="${r2(hp[1])}" stroke="${RED}" stroke-width="10" stroke-linecap="round"/>` +
      `<line x1="${r2(mt[0])}" y1="${r2(mt[1])}" x2="${r2(mp[0])}" y2="${r2(mp[1])}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>` +
      `<circle cx="${c}" cy="${c}" r="7" fill="${SUN}" stroke="${INK}" stroke-width="3"/>`;
    return svg(220, 220, s, o, 230);
  };

  /* ---------- ten-frames ---------- */
  const CELL = 44;
  function frame(x0, y0, colors, crossed) {
    let s = `<rect x="${x0}" y="${y0}" width="${CELL * 5}" height="${CELL * 2}" rx="8" fill="#fff" stroke="${INK}" stroke-width="4"/>`;
    for (let i = 1; i < 5; i++) s += `<line x1="${x0 + i * CELL}" y1="${y0}" x2="${x0 + i * CELL}" y2="${y0 + CELL * 2}" stroke="${INK}" stroke-width="2.5"/>`;
    s += `<line x1="${x0}" y1="${y0 + CELL}" x2="${x0 + CELL * 5}" y2="${y0 + CELL}" stroke="${INK}" stroke-width="2.5"/>`;
    colors.forEach((col, i) => {
      const cx = x0 + (i % 5) * CELL + CELL / 2, cy = y0 + Math.floor(i / 5) * CELL + CELL / 2;
      s += `<circle cx="${cx}" cy="${cy}" r="15" fill="${col}" stroke="${INK}" stroke-width="3"/>`;
      if (crossed[i]) s += `<path d="M${cx - 13} ${cy - 13}L${cx + 13} ${cy + 13}M${cx + 13} ${cy - 13}L${cx - 13} ${cy + 13}" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`;
    });
    return s;
  }
  V.tenFrame = function (n, o) {
    o = o || {}; n = Math.max(0, Math.min(10, n | 0));
    const cross = Math.min(n, o.cross || 0), cols = [], xs = [];
    for (let i = 0; i < n; i++) { cols.push(o.color || RED); xs.push(i >= n - cross); }
    return svg(CELL * 5 + 8, CELL * 2 + 8, frame(4, 4, cols, xs), o, 100);
  };
  V.tenFrames = function (a, b, o) {
    o = o || {}; a = Math.max(0, Math.min(10, a | 0)); b = Math.max(0, Math.min(10, b | 0));
    const tot = a + b, cross = Math.min(tot, o.cross || 0), c2 = o.same ? RED : SKY;
    const ca = [], xa = [], cb = [], xb = [];
    for (let i = 0; i < a; i++) { ca.push(RED); xa.push(i >= tot - cross); }
    for (let i = 0; i < b; i++) { cb.push(c2); xb.push(a + i >= tot - cross); }
    return svg(CELL * 5 + 8, CELL * 4 + 26, frame(4, 4, ca, xa) + frame(4, CELL * 2 + 22, cb, xb), o, 190);
  };

  /* ---------- number line ---------- */
  V.numberLine = function (min, max, step, mark, o) {
    o = o || {}; step = step || 1;
    const count = Math.max(1, Math.round((max - min) / step)), W = o.w || 640, pad = 40, y = 92;
    const X = (v) => pad + ((v - min) / (max - min)) * (W - pad * 2);
    const every = o.labelEvery || Math.max(1, Math.ceil(count / 10));
    const fmt = o.fmt || ((v) => String(r2(v)));
    let s = `<line x1="14" y1="${y}" x2="${W - 14}" y2="${y}" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M8 ${y}l14 -10v20z M${W - 8} ${y}l-14 -10v20z" fill="${INK}"/>`;
    if (o.sub > 1) for (let i = 0; i < count * o.sub; i++) {
      if (i % o.sub === 0) continue; const x = X(min + (i * step) / o.sub);
      s += `<line x1="${r2(x)}" y1="${y - 8}" x2="${r2(x)}" y2="${y + 8}" stroke="${INK}" stroke-width="2"/>`;
    }
    for (let i = 0; i <= count; i++) {
      const v = min + i * step, x = X(v), lab = o.labels ? o.labels.some((l) => Math.abs(l - v) < 1e-9) : i % every === 0 || i === count;
      s += `<line x1="${r2(x)}" y1="${y - 14}" x2="${r2(x)}" y2="${y + 14}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;
      if (o.ask != null && Math.abs(o.ask - v) < 1e-9) s += txt(x, y + 40, "?", 30, { fill: RED });
      else if (lab) s += label(x, y + 42, fmt(v), 27);
    }
    (o.jumps || []).forEach((j) => {
      const x1 = X(j[0]), x2 = X(j[1]), mx = (x1 + x2) / 2, hgt = Math.min(48, Math.abs(x2 - x1) * 0.55 + 10);
      s += `<path d="M${r2(x1)} ${y - 8}Q${r2(mx)} ${r2(y - 8 - hgt * 2)} ${r2(x2)} ${y - 8}" fill="none" stroke="${GREEN}" stroke-width="3.5" stroke-linecap="round"/>` +
        `<path d="M${r2(x2)} ${y - 8}l-9 -8m9 8l-1 -12" stroke="${GREEN}" stroke-width="3.5" stroke-linecap="round" fill="none"/>`;
      if (j[2]) s += txt(mx, y - 18 - hgt, j[2], 20, { fill: GREEN, stroke: "#fff" });
    });
    if (mark != null) {
      const x = X(mark);
      s += `<circle cx="${r2(x)}" cy="${y}" r="10" fill="${RED}" stroke="${INK}" stroke-width="3"/>`;
      if (o.markLabel != null) s += txt(x, y - 34, o.markLabel, 28, { fill: RED, stroke: "#fff" });
    }
    return svg(W, 150, s, o, 160);
  };

  /* ---------- fractions ---------- */
  V.fractionBar = function (n, d, o) {
    o = o || {}; d = Math.max(1, d | 0); n = Math.max(0, Math.min(d, n | 0));
    const W = o.w || 400, H = 64, x0 = 4, y0 = 4, pw = (W - 8) / d;
    let s = "";
    for (let i = 0; i < d; i++) s += `<rect x="${r2(x0 + i * pw)}" y="${y0}" width="${r2(pw)}" height="${H}" fill="${i < n ? o.color || SKY : "#fff"}"/>`;
    for (let i = 1; i < d; i++) s += `<line x1="${r2(x0 + i * pw)}" y1="${y0}" x2="${r2(x0 + i * pw)}" y2="${y0 + H}" stroke="${INK}" stroke-width="3"/>`;
    s += `<rect x="${x0}" y="${y0}" width="${W - 8}" height="${H}" rx="6" fill="none" stroke="${INK}" stroke-width="4"/>`;
    return svg(W, H + 8, s, o, 56);
  };
  V.fractionCircle = function (n, d, o) {
    o = o || {}; d = Math.max(1, d | 0); n = Math.max(0, Math.min(d, n | 0));
    const c = 90, R = 82, col = o.color || SUN;
    let s = `<circle cx="${c}" cy="${c}" r="${R}" fill="#fff"/>`;
    if (d === 1 || n === d) s += n ? `<circle cx="${c}" cy="${c}" r="${R}" fill="${col}"/>` : "";
    else if (n > 0) {
      const a = polar(c, c, R, 0), b = polar(c, c, R, (360 * n) / d);
      s += `<path d="M${c} ${c}L${r2(a[0])} ${r2(a[1])}A${R} ${R} 0 ${n / d > 0.5 ? 1 : 0} 1 ${r2(b[0])} ${r2(b[1])}Z" fill="${col}"/>`;
    }
    if (d > 1) for (let i = 0; i < d; i++) { const p = polar(c, c, R, (360 * i) / d); s += `<line x1="${c}" y1="${c}" x2="${r2(p[0])}" y2="${r2(p[1])}" stroke="${INK}" stroke-width="3"/>`; }
    s += `<circle cx="${c}" cy="${c}" r="${R}" fill="none" stroke="${INK}" stroke-width="4.5"/>`;
    return svg(180, 180, s, o, 150);
  };
  /** Stacked fraction (HTML). o.whole: mixed number. o.size: font-size of the parts (default .78em). */
  V.frac = function (n, d, o) {
    o = o || {};
    const f = `<span style="display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;line-height:1;font-size:${o.size || ".78em"};margin:0 .08em">` +
      `<span style="padding:0 .12em">${n}</span><span style="align-self:stretch;border-top:.09em solid currentColor;margin:.06em 0"></span><span style="padding:0 .12em">${d}</span></span>`;
    return o.whole ? `<span style="white-space:nowrap">${o.whole}${f}</span>` : f;
  };

  /* ---------- money ---------- */
  const COIN = {
    p: { r: 27, face: "#d98b52", rim: "#a65f31", v: "1¢", reed: false },
    n: { r: 31, face: "#dfe5ec", rim: "#9aa6b5", v: "5¢", reed: false },
    d: { r: 25, face: "#dfe5ec", rim: "#9aa6b5", v: "10¢", reed: true },
    q: { r: 35, face: "#dfe5ec", rim: "#9aa6b5", v: "25¢", reed: true },
    h: { r: 42, face: "#dfe5ec", rim: "#9aa6b5", v: "50¢", reed: true }
  };
  function coin(cx, cy, k) {
    const c = COIN[k];
    let s = `<circle cx="${cx}" cy="${cy}" r="${c.r}" fill="${c.rim}" stroke="${INK}" stroke-width="3"/>` +
      `<circle cx="${cx}" cy="${cy}" r="${c.r - 6}" fill="${c.face}" stroke="${INK}" stroke-width="1.5" stroke-opacity=".45"/>`;
    if (c.reed) for (let i = 0; i < 36; i++) { const a = polar(cx, cy, c.r - 1.5, i * 10), b = polar(cx, cy, c.r - 5, i * 10); s += `<line x1="${r2(a[0])}" y1="${r2(a[1])}" x2="${r2(b[0])}" y2="${r2(b[1])}" stroke="${INK}" stroke-opacity=".35" stroke-width="1.4"/>`; }
    return s + txt(cx, cy + 1, c.v, Math.round(c.r * (c.v.length > 2 ? 0.66 : 0.78)));
  }
  function bill(x, y) {
    return `<rect x="${x}" y="${y}" width="150" height="70" rx="7" fill="#d9eedc" stroke="${INK}" stroke-width="3"/>` +
      `<rect x="${x + 7}" y="${y + 7}" width="136" height="56" rx="4" fill="none" stroke="${GREEN}" stroke-width="2.5"/>` +
      `<ellipse cx="${x + 75}" cy="${y + 35}" rx="24" ry="22" fill="#fff" stroke="${GREEN}" stroke-width="2.5"/>` +
      txt(x + 75, y + 36, "$1", 22, { fill: GREEN }) + txt(x + 22, y + 21, "1", 15, { fill: GREEN }) + txt(x + 128, y + 49, "1", 15, { fill: GREEN }) +
      txt(x + 128, y + 21, "1", 15, { fill: GREEN }) + txt(x + 22, y + 49, "1", 15, { fill: GREEN });
  }
  V.dollar = function (o) { return svg(156, 76, bill(3, 3), o, 76); };
  V.coins = function (list, o) {
    o = o || {}; list = (list || []).filter((k) => COIN[k] || k === "$");
    const per = o.perRow || 6, rows = [];
    for (let i = 0; i < list.length; i += per) rows.push(list.slice(i, i + per));
    let s = "", y = 4, W = 0;
    rows.forEach((row) => {
      const hgt = Math.max.apply(null, row.map((k) => (k === "$" ? 70 : COIN[k].r * 2)));
      let x = 4;
      row.forEach((k) => {
        if (k === "$") { s += bill(x, y + (hgt - 70) / 2); x += 150 + 10; }
        else { const r = COIN[k].r; s += coin(x + r, y + hgt / 2, k); x += r * 2 + 10; }
      });
      W = Math.max(W, x - 6); y += hgt + 10;
    });
    return svg(Math.max(W + 4, 20), Math.max(y - 6, 20), s, o, Math.min(210, Math.round((y - 6) * 1.9)));
  };

  /* ---------- base-10 blocks ---------- */
  V.base10 = function (h, t, o1, o) {
    o = o || {}; h = Math.max(0, h | 0); t = Math.max(0, t | 0); const on = Math.max(0, o1 | 0), u = 10;
    let s = "", x = 4;
    const perRow = 5, fr = Math.min(h, perRow), frRows = Math.ceil(h / perRow);
    for (let i = 0; i < h; i++) {
      const fx = x + (i % perRow) * (u * 10 + 8), fy = 4 + Math.floor(i / perRow) * (u * 10 + 8);
      s += `<rect x="${fx}" y="${fy}" width="${u * 10}" height="${u * 10}" fill="${SKY}"/>`;
      let g = "";
      for (let k = 1; k < 10; k++) g += `M${fx + k * u} ${fy}v${u * 10}M${fx} ${fy + k * u}h${u * 10}`;
      s += `<path d="${g}" stroke="${INK}" stroke-opacity=".5" stroke-width="1"/><rect x="${fx}" y="${fy}" width="${u * 10}" height="${u * 10}" fill="none" stroke="${INK}" stroke-width="2.5"/>`;
    }
    if (h) x += fr * (u * 10 + 8) + 8;
    for (let i = 0; i < t; i++) {
      const rx = x + i * (u + 6);
      let g = ""; for (let k = 1; k < 10; k++) g += `M${rx} ${4 + k * u}h${u}`;
      s += `<rect x="${rx}" y="4" width="${u}" height="${u * 10}" fill="${SUN}"/><path d="${g}" stroke="${INK}" stroke-opacity=".55" stroke-width="1"/>` +
        `<rect x="${rx}" y="4" width="${u}" height="${u * 10}" fill="none" stroke="${INK}" stroke-width="2.5"/>`;
    }
    if (t) x += t * (u + 6) + 10;
    for (let i = 0; i < on; i++) {
      const ox = x + Math.floor(i / 5) * (u + 6), oy = 4 + u * 10 - (i % 5 + 1) * (u + 5) + 5;
      s += `<rect x="${ox}" y="${oy}" width="${u}" height="${u}" fill="${RED}" stroke="${INK}" stroke-width="2.5"/>`;
    }
    if (on) x += Math.ceil(on / 5) * (u + 6);
    const H = Math.max(1, frRows) * (u * 10 + 8);
    return svg(Math.max(x, 20), H, s, o, Math.round(H * 1.5));
  };

  /* ---------- arrays ---------- */
  V.array = function (rows, cols, o) {
    o = o || {}; const c = o.emoji ? 46 : 40, gap = o.groups ? 14 : 0;
    let s = "";
    const W = cols * c + 12, H = rows * c + (rows - 1) * gap + 12;
    for (let r = 0; r < rows; r++) {
      const y0 = 6 + r * (c + gap);
      if (o.groups) s += `<rect x="3" y="${y0 - 2}" width="${W - 6}" height="${c + 4}" rx="${(c + 4) / 2}" fill="${ICE}" stroke="${INK}" stroke-width="2.5"/>`;
      for (let k = 0; k < cols; k++) {
        const cx = 6 + k * c + c / 2, cy = y0 + c / 2;
        s += o.emoji ? `<text x="${cx}" y="${cy + 2}" font-size="${c * 0.72}" text-anchor="middle" dominant-baseline="central">${esc(o.emoji)}</text>`
          : `<circle cx="${cx}" cy="${cy}" r="${c * 0.34}" fill="${o.color || RED}" stroke="${INK}" stroke-width="3"/>`;
      }
    }
    return svg(W, H, s, o, Math.min(190, H * 1.15));
  };

  /* ---------- 2D shapes ---------- */
  const SHAPES = {
    circle: { d: () => `<circle cx="100" cy="100" r="78"/>`, c: SUN },
    oval: { d: () => `<ellipse cx="100" cy="100" rx="88" ry="56"/>`, c: SKY },
    square: { d: () => `<rect x="28" y="28" width="144" height="144" rx="4"/>`, c: RED },
    rectangle: { d: () => `<rect x="10" y="48" width="180" height="104" rx="4"/>`, c: GREEN },
    triangle: { d: () => `<polygon points="100,18 186,170 14,170"/>`, c: SKY },
    trapezoid: { d: () => `<polygon points="58,48 142,48 190,158 10,158"/>`, c: SUN },
    rhombus: { d: () => `<polygon points="100,10 170,100 100,190 30,100"/>`, c: RED },
    parallelogram: { d: () => `<polygon points="56,52 192,52 144,152 8,152"/>`, c: SKY },
    pentagon: { d: () => `<polygon points="${pts(reg(5, 84, 0))}"/>`, c: GREEN },
    hexagon: { d: () => `<polygon points="${pts(reg(6, 86, 30))}"/>`, c: SUN },
    octagon: { d: () => `<polygon points="${pts(reg(8, 84, 22.5))}"/>`, c: RED }
  };
  function reg(n, r, rot) { const out = []; for (let i = 0; i < n; i++) out.push(polar(100, 104, r, rot + (360 * i) / n)); return out; }
  V.names = Object.keys(SHAPES);
  V.shape = function (name, o) {
    o = o || {}; const sh = SHAPES[name] || SHAPES.circle;
    const rot = o.rot ? ` transform="rotate(${o.rot} 100 100)"` : "";
    return svg(200, 200, `<g fill="${o.color || sh.c}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"${rot}>${sh.d()}</g>`, o, 150);
  };

  /* ---------- angles ---------- */
  V.angle = function (deg, o) {
    o = o || {}; deg = Math.max(5, Math.min(180, deg));
    const vx = 120, vy = 128, L = 100, R = deg === 90 ? 26 : 34;
    const end1 = [vx + L, vy], end2 = [vx + L * Math.cos((deg * Math.PI) / 180), vy - L * Math.sin((deg * Math.PI) / 180)];
    let s = "";
    if (deg === 90) s += `<path d="M${vx + R} ${vy}V${vy - R}H${vx}" fill="${SUN}" stroke="${INK}" stroke-width="3"/>`;
    else {
      const a2 = [vx + R * Math.cos((deg * Math.PI) / 180), vy - R * Math.sin((deg * Math.PI) / 180)];
      s += `<path d="M${vx} ${vy}L${vx + R} ${vy}A${R} ${R} 0 0 0 ${r2(a2[0])} ${r2(a2[1])}Z" fill="${SUN}" stroke="${INK}" stroke-width="3"/>`;
    }
    s += `<path d="M${r2(end2[0])} ${r2(end2[1])}L${vx} ${vy}L${end1[0]} ${end1[1]}" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<circle cx="${r2(end1[0])}" cy="${r2(end1[1])}" r="6" fill="${RED}" stroke="${INK}" stroke-width="2.5"/><circle cx="${r2(end2[0])}" cy="${r2(end2[1])}" r="6" fill="${RED}" stroke="${INK}" stroke-width="2.5"/>` +
      `<circle cx="${vx}" cy="${vy}" r="6" fill="${INK}"/>`;
    if (o.flip) s = `<g transform="translate(240 0) scale(-1 1)">${s}</g>`;
    return svg(240, 150, s, o, 140);
  };

  /* ---------- rectangular prisms (isometric unit cubes) ---------- */
  V.prism = function (l, w, h, o) {
    o = o || {}; const s = o.size || 26, cs = Math.cos(Math.PI / 6) * s, sn = 0.5 * s;
    const minX = -w * cs, maxX = l * cs, minY = -h * s, maxY = (l + w) * sn, pad = o.labels ? 34 : 6;
    const ox = pad - minX, oy = pad - minY;
    const P = (x, y, z) => [ox + (x - y) * cs, oy + (x + y) * sn - z * s];
    const poly = (list, fill, sw) => `<polygon points="${pts(list)}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    let g = "";
    if (o.cubes === false) {
      g += poly([P(0, 0, h), P(l, 0, h), P(l, w, h), P(0, w, h)], ICE, 3) + poly([P(l, 0, 0), P(l, w, 0), P(l, w, h), P(l, 0, h)], SKY, 3) +
        poly([P(0, w, 0), P(l, w, 0), P(l, w, h), P(0, w, h)], ICE2, 3);
    } else {
      const cubes = [];
      for (let x = 0; x < l; x++) for (let y = 0; y < w; y++) for (let z = 0; z < h; z++) if (x === l - 1 || y === w - 1 || z === h - 1) cubes.push([x, y, z]);
      cubes.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
      cubes.forEach(([x, y, z]) => {
        if (z === h - 1) g += poly([P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], ICE, 1.6);
        if (x === l - 1) g += poly([P(x + 1, y, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1)], SKY, 1.6);
        if (y === w - 1) g += poly([P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], ICE2, 1.6);
      });
      g += `<polygon points="${pts([P(0, 0, h), P(l, 0, h), P(l, 0, 0), P(l, w, 0), P(0, w, 0), P(0, w, h)])}" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>`;
    }
    if (o.labels) {
      const a = P(l / 2, w, 0), b = P(l, w / 2, 0), c = P(l, 0, h / 2), u = o.unit ? " " + o.unit : "";
      g += txt(a[0] - 12, a[1] + 20, l + u, 22) + txt(b[0] + 16, b[1] + 20, w + u, 22) + txt(c[0] + 20, c[1], h + u, 22, { anchor: "start" });
    }
    const W = maxX - minX + pad * 2 + (o.labels ? 30 : 0), H = maxY - minY + pad * 2;
    return svg(W, H, g, o, Math.min(240, Math.round(H * 1.5)));
  };

  /* ---------- area & perimeter ---------- */
  V.rectArea = function (w, h, o) {
    o = o || {}; const grid = o.grid !== false, lab = !!o.labels, u = Math.min(40, 440 / w, 240 / h), pad = lab ? 46 : 6;
    const x0 = pad, y0 = lab ? 40 : 6, W = w * u, H = h * u, unit = o.unit ? " " + o.unit : "";
    let s = `<rect x="${x0}" y="${y0}" width="${r2(W)}" height="${r2(H)}" fill="${o.color || ICE}"/>`;
    if (grid) { let g = ""; for (let i = 1; i < w; i++) g += `M${r2(x0 + i * u)} ${y0}v${r2(H)}`; for (let i = 1; i < h; i++) g += `M${x0} ${r2(y0 + i * u)}h${r2(W)}`; s += `<path d="${g}" stroke="${SKY}" stroke-width="2.5"/>`; }
    s += `<rect x="${x0}" y="${y0}" width="${r2(W)}" height="${r2(H)}" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`;
    if (lab) s += txt(x0 + W / 2, y0 - 20, w + unit, 24) + txt(x0 - 10, y0 + H / 2, h + unit, 24, { anchor: "end" });
    const VW = x0 + W + 6 + (lab ? 10 : 0), VH = y0 + H + 6 + (lab ? 4 : 0);
    return svg(VW, VH, s, o, Math.min(190, Math.round(VH * 1.1)));
  };

  /* ---------- hundred grid (decimals) ---------- */
  V.hundredGrid = function (n, o) {
    o = o || {}; n = Math.max(0, Math.min(100, n | 0)); const c = 18, x0 = 4, y0 = 4;
    let s = "";
    for (let i = 0; i < n; i++) s += `<rect x="${x0 + Math.floor(i / 10) * c}" y="${y0 + (i % 10) * c}" width="${c}" height="${c}" fill="${o.color || SKY}"/>`;
    let g = ""; for (let i = 1; i < 10; i++) g += `M${x0 + i * c} ${y0}v${c * 10}M${x0} ${y0 + i * c}h${c * 10}`;
    s += `<path d="${g}" stroke="${INK}" stroke-opacity=".6" stroke-width="1.2"/><rect x="${x0}" y="${y0}" width="${c * 10}" height="${c * 10}" fill="none" stroke="${INK}" stroke-width="4"/>`;
    return svg(c * 10 + 8, c * 10 + 8, s, o, 170);
  };

  /* ---------- bar graph & winter picture graph (L-20, Q-18) ---------- */
  const BAR_PALETTE = [RED, SKY, GREEN, SUN, "#6b5ca5", COCOA];
  let graphUid = 0;

  /** Crisp inline-SVG winter icons for picture graphs (identical across devices). */
  const GRAPH_ICONS = {
    cocoa: (cx, cy, s, c) => {
      const r = s * 0.44, col = c || COCOA;
      return `<rect x="${r2(cx - r * 0.72)}" y="${r2(cy - r * 0.35)}" width="${r2(r * 1.32)}" height="${r2(r * 1.2)}" rx="${r2(r * 0.25)}" fill="${col}" stroke="${INK}" stroke-width="2.2"/>` +
        `<path d="M${r2(cx + r * 0.58)} ${r2(cy - r * 0.05)}c${r2(r * 0.46)} 0 ${r2(r * 0.46)} ${r2(r * 0.65)} 0 ${r2(r * 0.65)}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>` +
        `<ellipse cx="${r2(cx - r * 0.06)}" cy="${r2(cy - r * 0.35)}" rx="${r2(r * 0.64)}" ry="${r2(r * 0.22)}" fill="#fff" stroke="${INK}" stroke-width="1.8"/>` +
        `<path d="M${r2(cx - r * 0.25)} ${r2(cy - r * 0.65)}q${r2(r * 0.14)} ${r2(-r * 0.25)} 0 ${r2(-r * 0.45)}M${r2(cx + r * 0.12)} ${r2(cy - r * 0.62)}q${r2(r * 0.14)} ${r2(-r * 0.22)} 0 ${r2(-r * 0.42)}" fill="none" stroke="${SKY}" stroke-width="1.8" stroke-linecap="round"/>`;
    },
    snowman: (cx, cy, s) => {
      const r = s * 0.46;
      return `<circle cx="${r2(cx)}" cy="${r2(cy + r * 0.36)}" r="${r2(r * 0.56)}" fill="#fff" stroke="${INK}" stroke-width="2.1"/>` +
        `<circle cx="${r2(cx)}" cy="${r2(cy - r * 0.3)}" r="${r2(r * 0.38)}" fill="#fff" stroke="${INK}" stroke-width="2.1"/>` +
        `<rect x="${r2(cx - r * 0.42)}" y="${r2(cy - r * 0.01)}" width="${r2(r * 0.84)}" height="${r2(r * 0.18)}" rx="${r2(r * 0.08)}" fill="${RED}" stroke="${INK}" stroke-width="1.3"/>` +
        `<rect x="${r2(cx - r * 0.36)}" y="${r2(cy - r * 0.72)}" width="${r2(r * 0.72)}" height="${r2(r * 0.14)}" rx="2" fill="${INK}"/>` +
        `<rect x="${r2(cx - r * 0.22)}" y="${r2(cy - r * 1.02)}" width="${r2(r * 0.44)}" height="${r2(r * 0.32)}" rx="2" fill="${INK}"/>` +
        `<circle cx="${r2(cx - r * 0.12)}" cy="${r2(cy - r * 0.36)}" r="${r2(r * 0.06)}" fill="${INK}"/>` +
        `<circle cx="${r2(cx + r * 0.12)}" cy="${r2(cy - r * 0.36)}" r="${r2(r * 0.06)}" fill="${INK}"/>` +
        `<polygon points="${r2(cx)},${r2(cy - r * 0.27)} ${r2(cx + r * 0.28)},${r2(cy - r * 0.22)} ${r2(cx)},${r2(cy - r * 0.16)}" fill="#ef8a2c"/>`;
    },
    mitten: (cx, cy, s, c) => {
      const r = s * 0.44, col = c || RED;
      return `<path d="M${r2(cx - r * 0.45)} ${r2(cy + r * 0.4)}V${r2(cy - r * 0.28)}a${r2(r * 0.48)} ${r2(r * 0.54)} 0 0 1 ${r2(r * 0.96)} 0v${r2(r * 0.2)}c${r2(r * 0.28)} -${r2(r * 0.16)} ${r2(r * 0.48)} ${r2(r * 0.14)} ${r2(r * 0.22)} ${r2(r * 0.38)}l-${r2(r * 0.24)} ${r2(r * 0.18)}z" fill="${col}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<rect x="${r2(cx - r * 0.52)}" y="${r2(cy + r * 0.36)}" width="${r2(r * 1.06)}" height="${r2(r * 0.32)}" rx="${r2(r * 0.12)}" fill="${SNOW}" stroke="${INK}" stroke-width="2"/>`;
    },
    flake: (cx, cy, s, c) => {
      const r = s * 0.44, col = c || SKY;
      let d = "";
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3, ex = cx + Math.cos(a) * r, ey = cy + Math.sin(a) * r;
        const bx = cx + Math.cos(a) * r * 0.58, by = cy + Math.sin(a) * r * 0.58;
        const a1 = a + 0.6, a2 = a - 0.6, bl = r * 0.32;
        d += `M${r2(cx)} ${r2(cy)}L${r2(ex)} ${r2(ey)}M${r2(bx)} ${r2(by)}L${r2(bx + Math.cos(a1) * bl)} ${r2(by + Math.sin(a1) * bl)}M${r2(bx)} ${r2(by)}L${r2(bx + Math.cos(a2) * bl)} ${r2(by + Math.sin(a2) * bl)}`;
      }
      return `<path d="${d}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round"/><circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(r * 0.18)}" fill="${INK}"/>`;
    },
    star: (cx, cy, s, c) => {
      const R = s * 0.46, r = R * 0.46, p = [];
      for (let i = 0; i < 10; i++) { const rad = i % 2 ? r : R; p.push(polar(cx, cy, rad, i * 36)); }
      return `<polygon points="${pts(p)}" fill="${c || SUN}" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>`;
    },
    sled: (cx, cy, s, c) => {
      const r = s * 0.46, col = c || GREEN;
      return `<path d="M${r2(cx - r * 0.85)} ${r2(cy + r * 0.38)}H${r2(cx + r * 0.6)}q${r2(r * 0.38)} 0 ${r2(r * 0.35)} -${r2(r * 0.36)}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>` +
        `<line x1="${r2(cx - r * 0.48)}" y1="${r2(cy + r * 0.08)}" x2="${r2(cx - r * 0.48)}" y2="${r2(cy + r * 0.38)}" stroke="${INK}" stroke-width="2.2"/>` +
        `<line x1="${r2(cx + r * 0.32)}" y1="${r2(cy + r * 0.08)}" x2="${r2(cx + r * 0.32)}" y2="${r2(cy + r * 0.38)}" stroke="${INK}" stroke-width="2.2"/>` +
        `<rect x="${r2(cx - r * 0.82)}" y="${r2(cy - r * 0.16)}" width="${r2(r * 1.48)}" height="${r2(r * 0.28)}" rx="${r2(r * 0.12)}" fill="${col}" stroke="${INK}" stroke-width="2.1"/>`;
    },
    tree: (cx, cy, s, c) => {
      const r = s * 0.46, col = c || GREEN;
      return `<rect x="${r2(cx - r * 0.16)}" y="${r2(cy + r * 0.35)}" width="${r2(r * 0.32)}" height="${r2(r * 0.45)}" fill="${COCOA}" stroke="${INK}" stroke-width="1.8"/>` +
        `<polygon points="${r2(cx)},${r2(cy - r * 0.82)} ${r2(cx - r * 0.72)},${r2(cy + r * 0.42)} ${r2(cx + r * 0.72)},${r2(cy + r * 0.42)}" fill="${col}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<polygon points="${r2(cx)},${r2(cy - r * 0.82)} ${r2(cx - r * 0.3)},${r2(cy - r * 0.32)} ${r2(cx + r * 0.3)},${r2(cy - r * 0.32)}" fill="#fff" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`;
    },
    cookie: (cx, cy, s, c) => {
      const r = s * 0.42, col = c || "#d99d66";
      return `<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(r)}" fill="${col}" stroke="${INK}" stroke-width="2.2"/>` +
        `<circle cx="${r2(cx - r * 0.34)}" cy="${r2(cy - r * 0.22)}" r="${r2(r * 0.13)}" fill="${COCOA}"/>` +
        `<circle cx="${r2(cx + r * 0.28)}" cy="${r2(cy - r * 0.3)}" r="${r2(r * 0.12)}" fill="${COCOA}"/>` +
        `<circle cx="${r2(cx + r * 0.24)}" cy="${r2(cy + r * 0.28)}" r="${r2(r * 0.13)}" fill="${COCOA}"/>` +
        `<circle cx="${r2(cx - r * 0.22)}" cy="${r2(cy + r * 0.34)}" r="${r2(r * 0.11)}" fill="${COCOA}"/>`;
    },
    hat: (cx, cy, s, c) => {
      const r = s * 0.44, col = c || RED;
      return `<circle cx="${r2(cx)}" cy="${r2(cy - r * 0.7)}" r="${r2(r * 0.22)}" fill="${SNOW}" stroke="${INK}" stroke-width="2"/>` +
        `<path d="M${r2(cx - r * 0.72)} ${r2(cy + r * 0.28)}a${r2(r * 0.72)} ${r2(r * 0.85)} 0 0 1 ${r2(r * 1.44)} 0z" fill="${col}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<rect x="${r2(cx - r * 0.82)}" y="${r2(cy + r * 0.22)}" width="${r2(r * 1.64)}" height="${r2(r * 0.34)}" rx="${r2(r * 0.14)}" fill="${SNOW}" stroke="${INK}" stroke-width="2"/>`;
    }
  };
  V.graphIcons = Object.keys(GRAPH_ICONS);

  /** Pick a clean tick step so a bar graph has roughly 4-6 labeled horizontal gridlines. */
  function niceStep(maxVal) {
    if (maxVal <= 6) return 1;
    if (maxVal <= 12) return 2;
    if (maxVal <= 25) return 5;
    if (maxVal <= 60) return 10;
    if (maxVal <= 120) return 20;
    if (maxVal <= 250) return 50;
    return 100;
  }

  /** Build a descriptive accessible label for a chart's data rows. */
  function chartSummary(kind, title, items, o) {
    const unit = o.unit ? " " + o.unit : "";
    const parts = items.map((it) => `${it.label}: ${it.value}${unit}`).join(", ");
    const key = kind === "picture" && o.scale && o.scale > 1 ? ` Key: each picture equals ${o.scale}${unit}.` : "";
    return `${kind === "picture" ? "Picture graph" : "Bar graph"}${title ? " titled " + title : ""}. ${parts}.${key}`;
  }

  V.barGraph = function (items, o) {
    o = o || {};
    const list = (items || []).filter((it) => it && it.label != null && Number.isFinite(+it.value)).map((it) => ({
      label: String(it.label), value: Math.max(0, +it.value), color: it.color
    }));
    if (!list.length) return svg(200, 100, "", o, 100);
    const dataMax = Math.max(1, Math.max.apply(null, list.map((it) => it.value)));
    const step = o.step && o.step > 0 ? +o.step : niceStep(o.max || dataMax);
    const top = Math.max(step, Math.ceil((o.max || dataMax) / step) * step);
    const n = list.length;
    const W = o.w || Math.max(420, 120 + n * 104), titleH = o.title ? 34 : 10, H = 260 + titleH;
    const left = o.yLabel ? 78 : 56, right = 24, bottom = 52, plotTop = titleH + 22;
    const plotW = W - left - right, plotH = H - plotTop - bottom;
    const Y = (v) => plotTop + plotH - (v / top) * plotH;
    const alt = o.label || chartSummary("bar", o.title, list, o);

    let s = `<title>${esc(alt)}</title>`;
    s += `<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="16" fill="#fffdf7" stroke="${INK}" stroke-width="3.5"/>`;
    if (o.title) s += txt(W / 2, 26, o.title, 22, { fill: INK });
    if (o.yLabel) s += `<text x="24" y="${r2(plotTop + plotH / 2)}" font-size="16" font-weight="700" fill="${INK}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 24 ${r2(plotTop + plotH / 2)})">${esc(o.yLabel)}</text>`;

    for (let v = 0; v <= top + 1e-9; v += step) {
      const y = Y(v);
      s += `<line x1="${left}" y1="${r2(y)}" x2="${W - right}" y2="${r2(y)}" stroke="${v === 0 ? INK : ICE2}" stroke-width="${v === 0 ? 3.5 : 2}"/>`;
      s += txt(left - 12, y, Math.round(v * 100) / 100, 17, { anchor: "end", fill: INK });
    }
    s += `<line x1="${left}" y1="${plotTop - 4}" x2="${left}" y2="${plotTop + plotH}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;

    const slot = plotW / n, bw = Math.min(72, slot * 0.62);
    list.forEach((it, i) => {
      const cx = left + slot * i + slot / 2, bx = cx - bw / 2, by = Y(it.value), bh = Math.max(0, plotTop + plotH - by);
      const fill = it.color || BAR_PALETTE[i % BAR_PALETTE.length];
      if (bh > 0) {
        s += `<rect x="${r2(bx)}" y="${r2(by)}" width="${r2(bw)}" height="${r2(bh)}" rx="6" fill="${fill}" stroke="${INK}" stroke-width="2.8"/>`;
      }
      if (o.showValues !== false) s += txt(cx, Math.max(plotTop - 8, by - 14), it.value, 18, { fill: INK });
      const lbl = it.label.length > 11 ? it.label.slice(0, 10) + "…" : it.label;
      s += txt(cx, plotTop + plotH + 24, lbl, 18, { fill: INK });
    });

    return svg(W, H, s, Object.assign({}, o, { label: alt }), o.h || 220);
  };

  V.pictureGraph = function (items, o) {
    o = o || {};
    const scale = Math.max(1, Number(o.scale) || 1);
    const list = (items || []).filter((it) => it && it.label != null && Number.isFinite(+it.value)).map((it) => ({
      label: String(it.label), value: Math.max(0, +it.value), icon: it.icon || o.icon || "flake",
      emoji: it.emoji || o.emoji || "", color: it.color
    }));
    if (!list.length) return svg(200, 100, "", o, 100);
    const maxPics = Math.max(1, Math.ceil(Math.max.apply(null, list.map((it) => it.value / scale))));
    const iconSz = maxPics > 8 ? 30 : 36, iconGap = maxPics > 8 ? 36 : 44;
    const labelW = Math.min(180, Math.max(120, Math.max.apply(null, list.map((it) => it.label.length)) * 12 + 28));
    const titleH = o.title ? 40 : 12, rowH = 52, keyH = 44;
    const W = o.w || Math.max(420, labelW + maxPics * iconGap + 38);
    const H = titleH + list.length * rowH + keyH + 14;
    const alt = o.label || chartSummary("picture", o.title, list, Object.assign({}, o, { scale }));
    const uid = "pgclip" + (++graphUid);

    let s = `<title>${esc(alt)}</title>`;
    s += `<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="16" fill="#fffdf7" stroke="${INK}" stroke-width="3.5"/>`;
    if (o.title) s += txt(W / 2, 26, o.title, 22, { fill: INK });

    let defs = "";
    list.forEach((it, r) => {
      const y0 = titleH + r * rowH, cy = y0 + rowH / 2;
      s += `<rect x="10" y="${y0 + 2}" width="${W - 20}" height="${rowH - 4}" rx="8" fill="${r % 2 === 0 ? SNOW : ICE}"/>`;
      const lbl = it.label.length > 13 ? it.label.slice(0, 12) + "…" : it.label;
      s += txt(24, cy, lbl, 19, { anchor: "start", fill: INK });
      s += `<line x1="${labelW}" y1="${y0 + 8}" x2="${labelW}" y2="${y0 + rowH - 8}" stroke="${ICE2}" stroke-width="2.5"/>`;

      const exactPics = it.value / scale;
      const whole = Math.floor(exactPics + 1e-9);
      const frac = exactPics - whole;
      const drawOne = (cx) => {
        if (it.emoji) return `<text x="${r2(cx)}" y="${r2(cy + 2)}" font-size="${Math.round(iconSz * 0.8)}" text-anchor="middle" dominant-baseline="central">${esc(it.emoji)}</text>`;
        const fn = GRAPH_ICONS[it.icon] || GRAPH_ICONS.flake;
        return fn(cx, cy, iconSz, it.color);
      };
      for (let i = 0; i < whole; i++) s += drawOne(labelW + 28 + i * iconGap);
      if (frac >= 0.25) {
        const cx = labelW + 28 + whole * iconGap, cid = `${uid}_${r}`;
        defs += `<clipPath id="${cid}"><rect x="${r2(cx - iconSz / 2 - 2)}" y="${r2(cy - iconSz / 2 - 4)}" width="${r2(iconSz * 0.52)}" height="${r2(iconSz + 8)}"/></clipPath>`;
        s += `<g clip-path="url(#${cid})">${drawOne(cx)}</g>`;
      }
    });
    if (defs) s = `<defs>${defs}</defs>` + s;

    const ky = titleH + list.length * rowH + 6;
    const keyUnit = o.unit ? " " + o.unit : "";
    const keyText = o.keyLabel || `= ${scale}${keyUnit}`;
    const keySymX = W / 2 - Math.min(72, keyText.length * 4.5 + 12);
    const keySym = list[0].emoji
      ? `<text x="${r2(keySymX)}" y="${r2(ky + keyH / 2)}" font-size="24" text-anchor="middle" dominant-baseline="central">${esc(list[0].emoji)}</text>`
      : (GRAPH_ICONS[o.icon || list[0].icon] || GRAPH_ICONS.flake)(keySymX, ky + keyH / 2 - 1, 26, list[0].color);
    s += `<rect x="10" y="${ky}" width="${W - 20}" height="${keyH - 4}" rx="10" fill="#fff4c9" stroke="${INK}" stroke-width="2.2"/>`;
    s += txt(keySymX - 24, ky + keyH / 2 - 1, "Key:", 18, { anchor: "end", fill: INK });
    s += keySym;
    s += txt(keySymX + 22, ky + keyH / 2 - 1, keyText, 18, { anchor: "start", fill: INK });

    return svg(W, H, s, Object.assign({}, o, { label: alt }), o.h || Math.min(240, H * 0.85));
  };

  /* ---------- column arithmetic (HTML) ---------- */
  /** a over b with the operator, a rule, and a "?" box below (answer fills there). Right aligned. */
  V.column = function (a, b, op, o) {
    o = o || {}; const f = (v) => (typeof v === "number" ? v.toLocaleString("en-US") : String(v));
    return `<div class="big" style="display:inline-grid;grid-template-columns:auto auto;column-gap:.3em;text-align:right;line-height:1.08;font-size:${o.size || "clamp(40px,6.4vh,76px)"}">` +
      `<span></span><span>${f(a)}</span><span>${esc(op)}</span><span>${f(b)}</span>` +
      `<span style="grid-column:1 / 3;border-top:.08em solid currentColor;margin-top:.05em;padding-top:.05em"><span class="qbox" data-fill>?</span></span></div>`;
  };

  V.colors = { INK, SNOW, ICE, ICE2, SKY, RED, GREEN, SUN, COCOA };
  SD.Vis = V;
})(window.SD = window.SD || {});
