/* Snow Day core: the workspace. A full-screen page to work a question out: the question on top, room to type and draw in the
   middle, the answer choices below, so an answer can be picked while the work is still in sight.
   Fetched by js/core/whiteboard.js the first time it is wanted; that file opens and closes it and pauses the game.

   The board opens empty. A math question brings its own steps (q.model, js/skills/model.js), and only those are ever shown:
   "Steps" lists them with a blank for everything still to be found, and with the results once the question is answered (after a
   miss they come by themselves); the grid menu can put the question's own numbers into a grid. No model = neither. Nothing here
   reads the question's text to guess at the math.

   Answers: on the card a pick presses the card's own button; in a game's scene it calls the game's pick(i) (see setPick).
   What a child made is a list of items that are never changed in place, so undo is a list of older lists:
     { t:"ink", col, pts:[[x,y]] }   { t:"text", x, y, text, col }   { t:"grid", x, y, op, w, cells:{ "r,c": char }, out:{ "r,c": 1 } } */
(function (SD) {
  "use strict";
  if (SD.Workspace) return;                       // fetched twice after a slow start
  const $ = (id) => document.getElementById(id), A = SD.A, Q = SD.Q;
  const INKS = [["Blue", "#1d2b4f"], ["Red", "#c22a3a"], ["Green", "#1f7a48"]];
  const HILITES = [
    ["Yellow", "rgba(255, 224, 71, 0.48)", "#f5c800"],
    ["Mint", "rgba(116, 232, 178, 0.46)", "#38c682"],
    ["Coral", "rgba(255, 138, 128, 0.45)", "#f06a5e"]
  ];
  const LINE = 44, UNDOS = 200;
  const LETTERS = "ABCD";
  const el = (tag, cls, html) => { const x = document.createElement(tag); if (cls) x.className = cls; if (html != null) x.innerHTML = html; return x; };
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    type: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>', pen: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
    highlight: '<path d="M9 11l6-6 4 4-6 6H9v-4zM5 19l4-4M4 20h16"/>',
    erase: '<path d="M8 20l-5-5L14 4l7 7-9 9zM8 20h12M9 9l7 7"/>',
    click: '<path d="M6 3l12 9-6 1-3 6z"/>', undo: '<path d="M9 6L4 11l5 5M4 11h10a6 6 0 0 1 0 9h-2"/>', redo: '<path d="M15 6l5 5-5 5M20 11H10a6 6 0 0 0 0 9h2"/>',
    clear: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', grid: '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>', pad: '<path d="M6 6h.1M12 6h.1M18 6h.1M6 12h.1M12 12h.1M18 12h.1M6 18h.1M12 18h.1M18 18h.1" stroke-width="4"/>',
    steps: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 6h.1M4 12h.1M4 18h.1" stroke-width="4"/>',
    cross: '<path d="M4 12h16M7 6h10M7 18h10"/>', hear: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>', back: '<path d="M6 6l12 12M18 6L6 18"/>',
    numline: '<path d="M3 16h18M5 13v6M12 13v6M19 13v6M5 13c2-6 5-6 7 0M12 13c2-6 5-6 7 0"/>',
    fracbars: '<path d="M4 5h16v4H4zM4 11h16v4H4zM12 11v4M4 17h16v3H4zM9 17v3M15 17v3"/>',
    tenframe: '<path d="M3 6h18v12H3zM3 12h18M6.6 6v12M10.2 6v12M13.8 6v12M17.4 6v12"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    coins: '<circle cx="9.5" cy="12.5" r="5.5"/><path d="M14 7.5a5.5 5.5 0 0 1 0 9.5M9.5 10v5"/>',
    array: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>',
    fraccircles: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l7.8 4.5M12 12L4.2 16.5"/>'
  };

  /* ---------- State ---------- */
  const kept = new WeakMap();                     // question -> its work, for as long as the question is up
  let root = null, ui = null;                     // the page, and its parts by name
  let q = null, o = null, W = null;               // the question, what whiteboard.js passed, its work { items, old, undone, sel, crossed, tool }
  let ink = 0, hiInk = 0, clickDraw = /CrOS/.test(navigator.userAgent), mouseSeen = false, penSeen = false, touching = matchMedia("(pointer:coarse)").matches;
  let typer = null;                               // { box, x, y, was } the text box being typed in; was = the item it came from
  let at = null;                                  // { g, r, c, back } the grid cell being typed in; g = index of the grid in W.items
  let padOn = false, crossing = false, view = { w: 0, h: 0 };
  let wordSwipe = null, wordCursor = -1;          // active clue-word highlighter drag & keyboard reading cursor
  let sentToken = 0;                              // active ELA tap-to-hear sentence token
  /** A switch user picks from what lights up, so nothing here may wait for typing or drawing by hand. */
  const scanning = () => { const C = SD.Access && SD.Access.current && SD.Access.current(); return !!(C && C.switchScan > 0); };
  const math = () => q.subject === "math" && !q.pics, words = () => !q.pics;

  /* ---------- Items and undo ---------- */
  function set(items) {
    W.old.push(W.items); if (W.old.length > UNDOS) W.old.shift();
    W.undone = []; W.items = items; draw();
  }
  const add = (it) => set(W.items.concat([it]));
  const swap = (i, it) => set(it ? W.items.map((x, k) => (k === i ? it : x)) : W.items.filter((x, k) => k !== i));
  function step(from, to) {
    if (from === W.old && typer && typer.box.value) { typer.box.value = ""; sizeTyper(); return; }     // what is being typed goes first
    if (!from.length) return;
    endTyping(true); to.push(W.items); W.items = from.pop();
    if (at && !(W.items[at.g] && W.items[at.g].t === "grid")) at = null;
    draw();
  }

  /* ---------- The typed grid ----------
     An empty frame for a sum in columns or a long division. The child types every digit; nothing is checked or put right.
     Row kinds: "carry" small numbers on top, "num" the numbers of the problem, "ans" answer and part answers (written from
     the right), "quo" and "work" of a division (written from the left). */
  const SHAPES = {
    "+": { cols: 7, rows: ["carry", "num", "num", "ans"], rules: [2] },
    "×": { cols: 7, rows: ["carry", "num", "num", "ans", "ans", "ans"], rules: [2, 4] },
    "÷": { cols: 7, rows: ["quo", "num", "work", "work", "work", "work", "work", "work", "work", "work"], rules: [2, 4, 6, 8] }
  };
  SHAPES["−"] = SHAPES["+"];
  const shape = (g) => SHAPES[g.op];
  const rowH = (g, kind) => (g.op === "÷" ? Math.min(40, g.w) : kind === "carry" ? 32 : g.w + 4);
  const HEAD = 18;                                // px for the names of the columns
  const NAMES = [["O", "ones"], ["T", "tens"], ["H", "hundreds"], ["Th", "thousands"], ["TTh", "ten thousands"], ["HTh", "hundred thousands"]];
  const gridSize = (g) => ({ w: shape(g).cols * g.w + 12, h: (g.op === "÷" ? 0 : HEAD) + shape(g).rows.reduce((n, k) => n + rowH(g, k), 0) + 12 });
  const ROWNAME = { carry: "small numbers on top", num: "number", ans: "answer", quo: "answer on top", work: "work" };

  /** rows: the question's own two numbers, to start with. */
  function newGrid(op, rows) {
    endTyping();
    const w = view.w < 420 || view.h < 340 ? 40 : 48, g = { t: "grid", x: 0, y: 0, op, w, cells: {}, out: {} }, s = gridSize(g);
    if (rows) {
      const put = (t, r, end) => [...t].forEach((ch, i) => { g.cells[r + "," + (end - t.length + 1 + i)] = ch; }), after = (t) => (t.split(".")[1] || "").length, most = Math.max(...rows.map(after));
      if (op === "÷") { put(rows[1], 1, 1); put(rows[0], 1, 1 + rows[0].length); }
      else rows.forEach((t, i) => put(t, i + 1, 6 - (after(t) ? most - after(t) : most && most + 1)));        // the points stand in one column
    }
    const spot = freeSpot(s.w, s.h); g.x = spot[0]; g.y = spot[1];
    W.tool = "type"; add(g);
    if (rows) goCell(W.items.length - 1, op === "÷" ? 0 : 3, op === "÷" ? 2 : 6); else goCell(W.items.length - 1, 1, op === "÷" ? 1 : 6);
    if (touching || scanning()) pad(true);
  }
  function goCell(g, r, c) {
    endTyping();
    at = { g, r, c, back: null }; draw(); ui.grid && ui.grid.focus({ preventScroll: true }); reveal();
  }
  /** Where typing goes on in the next row. */
  function nextRow(g, a) {
    const n = shape(g).rows.length;
    if (g.op === "÷") return a.r === 1 && a.c < 2 ? [1, 2] : a.r === 1 ? [0, 2] : a.r === 0 ? [2, 2] : [Math.min(n - 1, a.r + 1), 2];
    return [Math.min(n - 1, a.r + 1), 6];
  }
  function gridKey(k) {
    const g = W.items[at.g], S = shape(g), kind = S.rows[at.r], last = g.op === "÷" && at.r === 1 && at.c < 2 ? 1 : S.cols - 1, first = g.op === "÷" ? (kind === "num" && at.c < 2 ? 0 : 2) : 1;
    const key = (c, r) => (r == null ? at.r : r) + "," + c, has = (c) => g.cells[key(c)] || "";
    const put = (cells, out) => swap(at.g, Object.assign({}, g, { cells, out: out || g.out }));
    const move = (r, c) => { at.r = Math.max(0, Math.min(S.rows.length - 1, r)); at.c = Math.max(g.op === "÷" && at.r === 1 ? 0 : g.op === "÷" ? 2 : 1, Math.min(S.cols - 1, c)); };
    const right = kind === "num" && at.c === last;            // the right end of a number: digits push the ones before them left
    if (/^[0-9.]$/.test(k) || (k === "−" && kind === "work")) {
      const cells = Object.assign({}, g.cells);
      if (right && has(last)) {
        if (has(first)) return A.sfx.bump && A.sfx.bump();     // full
        for (let c = first; c < last; c++) { const v = has(c + 1); if (v) cells[key(c)] = v; else delete cells[key(c)]; }
      }
      cells[key(at.c)] = k; const back = at.back;
      put(cells);
      if (kind === "carry") { if (back) { at.r = back[0]; at.c = back[1]; at.back = null; } }
      else if (kind === "ans") move(at.r, at.c - 1);
      else if (!right) at.c = Math.min(last, at.c + 1);
    } else if (k === "Backspace") {
      const cells = Object.assign({}, g.cells);
      if (right && has(last)) { for (let c = last; c >= first; c--) { const v = c > first ? has(c - 1) : ""; if (v) cells[key(c)] = v; else delete cells[key(c)]; } }
      else {
        if (!has(at.c)) at.c = kind === "ans" ? Math.min(last, at.c + 1) : kind === "carry" ? at.c : Math.max(first, at.c - 1);
        if (!cells[key(at.c)]) { draw(); return; }
        delete cells[key(at.c)];
      }
      put(cells);
    } else if (k === "ArrowLeft") move(at.r, at.c - 1);
    else if (k === "ArrowRight" || k === " ") move(at.r, at.c + 1);
    else if (k === "ArrowUp") move(at.r - 1, at.c);
    else if (k === "ArrowDown") move(at.r + 1, at.c);
    else if (k === "Enter") { const n = nextRow(g, at); at.r = n[0]; at.c = n[1]; }
    else if (k === "carry" && S.rows[0] === "carry" && at.r) { at.back = [at.r, at.c]; at.r = 0; }
    else if (k === "/" && g.op !== "÷" && kind === "num" && has(at.c)) {        // cross a digit out and write the new one above it
      const out = Object.assign({}, g.out), id = key(at.c); if (out[id]) delete out[id]; else out[id] = 1;
      put(g.cells, out); if (out[id] && at.r === 1) { at.back = [1, at.c]; at.r = 0; }
    } else return;
    draw(); reveal();
  }
  /** What a screen reader says about the cell being typed in. */
  function sayCell(g) {
    const S = shape(g), kind = S.rows[at.r], v = g.cells[at.r + "," + at.c], col = S.cols - 1 - at.c;
    const where = g.op === "÷" ? (at.r === 1 && at.c < 2 ? "number to divide by" : `${ROWNAME[kind]}, place ${at.c - 1}`) : `${ROWNAME[kind]}${kind === "num" ? " " + at.r : ""}, ${NAMES[col] ? NAMES[col][1] : ""}`;
    return `${where}: ${v || "empty"}`;
  }
  function gridDom(g, i) {
    const S = shape(g), box = el("div", "ws-grid" + (g.op === "÷" ? " div" : "")), here = at && at.g === i, dot = Object.values(g.cells).includes(".");
    box.style.cssText = `left:${g.x}px;top:${g.y}px;width:${S.cols * g.w}px;--c:${g.w}px`;
    box.tabIndex = 0; box.dataset.i = i; box.setAttribute("role", "group");
    box.setAttribute("aria-label", here ? sayCell(g) : `Grid for ${{ "+": "adding", "−": "taking away", "×": "multiplying", "÷": "dividing" }[g.op]}. Press Enter to type in it.`);
    let y = 0;
    if (g.op !== "÷") {
      y = HEAD;      // with a decimal point in it these names would be wrong
      if (!dot) for (let c = 1; c < S.cols; c++) { const h = el("i", "ws-colname", NAMES[S.cols - 1 - c][0]); h.style.left = c * g.w + "px"; box.appendChild(h); }
    }
    S.rows.forEach((kind, r) => {
      const h = rowH(g, kind);
      for (let c = 0; c < S.cols; c++) {
        if (g.op === "÷" ? c < 2 && r !== 1 : c === 0) continue;
        const id = r + "," + c, x = el("b", `ws-cell k-${kind}`); x.textContent = g.cells[id] || "";
        if (g.out[id]) x.classList.add("out");
        if (here && at.r === r && at.c === c) { x.classList.add("on"); }
        x.dataset.r = r; x.dataset.c = c; x.style.cssText = `left:${c * g.w}px;top:${y}px;height:${h}px`;
        box.appendChild(x);
      }
      if (g.op !== "÷" && r === 2) { const s = el("b", "ws-sign", g.op); s.style.cssText = `top:${y}px;height:${h}px`; box.appendChild(s); }
      y += h;
      if (S.rules.includes(r)) { const l = el("i", "ws-rule"); l.style.top = y - 1 + "px"; box.appendChild(l); }
      if (g.op === "÷" && r === 0) { const l = el("i", "ws-bar"); l.style.cssText = `top:${y - 2}px;left:${2 * g.w - 2}px;height:${h}px`; box.appendChild(l); }
    });
    box.style.height = y + "px";
    return box;
  }

  /* ---------- Typing anywhere ---------- */
  const slash = () => /\d\s*\/\s*\d|border-top/.test((q.title || "") + (q.body || "") + q.answers.map((a) => (a.text || "") + (a.html || "")).join(" "));     // with fractions about, / stays a fraction bar
  const nice = (s) => (!math() ? s : (slash() ? s : s.replace(/\//g, "÷")).replace(/\*/g, "×").replace(/-/g, "−"));
  /** Board px an item takes up: [left, top, right, bottom]. */
  function bounds(it) {
    if (it.t === "wordhi") return [0, 0, 0, 0];
    if (it.t === "grid") { const s = gridSize(it); return [it.x, it.y, it.x + s.w, it.y + s.h]; }
    if (it.t === "text") { const c = ui.ctx; c.font = FONT(); return [it.x, it.y, it.x + c.measureText(it.text).width + 12, it.y + LINE]; }
    if (!it.b) {
      const pad = it.t === "hi" ? Math.ceil((it.w || 22) / 2) : 0;
      const b = it.pts.reduce((acc, p) => [Math.min(acc[0], p[0]), Math.min(acc[1], p[1]), Math.max(acc[2], p[0]), Math.max(acc[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
      it.b = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
    }
    return it.b;
  }
  const FONT = () => `700 28px Andika, "Trebuchet MS", sans-serif`;
  /** The first place with nothing on it: down the left side, then beside what is there. */
  function freeSpot(w, h) {
    const all = W.items.map(bounds), top = 8, right = Math.max(16, view.w - w - 8);
    const clear = (x, y) => all.every((b) => x > b[2] + 8 || x + w < b[0] - 8 || y >= b[3] || y + h <= b[1]);
    for (let x = 16; x <= right; x += 40) for (let y = top; y + h <= Math.max(view.h, h + top); y += LINE) if (clear(x, y)) return [x, y];
    return [16, all.reduce((m, b) => Math.max(m, b[3]), 0) + 8];
  }
  function startTyping(x, y, i) {
    endTyping(); at = null; W.tool = "type";
    const it = i == null ? null : W.items[i];
    if (it) { x = it.x; y = it.y; }
    else { const near = W.items.find((t) => t.t === "text" && Math.abs(t.y - y) < 16); y = near ? near.y : Math.round(y / 8) * 8; x = Math.round(x / 8) * 8; }
    const b = el("input", "ws-typer");
    b.type = "text"; b.maxLength = 80; b.autocomplete = "off"; b.spellcheck = false; b.setAttribute("autocapitalize", "off"); b.setAttribute("autocorrect", "off");
    b.setAttribute("aria-label", "Type on the board. Enter starts a new line.");
    b.value = it ? it.text : ""; b.style.color = it ? it.col : INKS[ink][1];
    typer = { box: b, x: Math.max(0, x), y: Math.max(0, y), was: it, i };
    b.inputMode = touching && math() ? "none" : "text";       // on a touch screen numbers come from the page's own pad
    b.oninput = () => { const p = b.selectionStart, v = nice(b.value); if (v !== b.value) { b.value = v; b.setSelectionRange(p, p); } sizeTyper(); };
    ui.sheet.appendChild(b); draw(); sizeTyper(); if (!scanning()) b.focus({ preventScroll: true });
    if ((touching || scanning()) && math()) pad(true);
    reveal();
  }
  function sizeTyper() {
    if (!typer) return; const c = ui.ctx; c.font = FONT();
    typer.box.style.cssText = `left:${typer.x}px;top:${typer.y}px;color:${typer.box.style.color};width:${Math.max(64, c.measureText(typer.box.value).width + 34)}px`;
  }
  function endTyping(drop) {
    if (!typer) return;
    const t = typer, v = drop ? (t.was ? t.was.text : "") : t.box.value.trimEnd(); typer = null; t.box.remove();
    if (t.was ? v === t.was.text : !v.trim()) { draw(); return; }
    const it = v.trim() ? { t: "text", x: t.x, y: t.y, text: v, col: t.box.style.color } : null;
    if (t.was) swap(t.i, it); else add(it);
  }
  const typeFree = () => { const s = freeSpot(160, LINE); startTyping(s[0], s[1]); };
  function typerKey(k) {
    const b = typer.box;
    if (k === "Enter") { if (!b.value.trim()) return; const x = typer.x, y = typer.y + LINE; endTyping(); startTyping(x, y); }
    else if (k === "ArrowUp" || k === "ArrowDown") { typer.y = Math.max(0, typer.y + (k === "ArrowUp" ? -LINE : LINE)); layout(); sizeTyper(); reveal(); }
    else if ((k === "ArrowLeft" || k === "ArrowRight") && !b.value) { typer.x = Math.max(0, Math.min(view.w - 64, typer.x + (k === "ArrowLeft" ? -24 : 24))); sizeTyper(); }
    else return false;
    return true;
  }

  /* ---------- Drawing & Reading Highlighter ---------- */
  function ensureHighlightStyles() {
    if (typeof document === "undefined" || !document.head || document.getElementById("wsHighlightStyles")) return;
    const s = document.createElement("style");
    s.id = "wsHighlightStyles";
    s.textContent = [
      ".ws-board[data-tool='highlight']{cursor:crosshair;}",
      ".ws-tool[data-tool='highlight'] span,.ws-tool[data-tool='fracbars'] span,.ws-tool[data-tool='fraccircles'] span,.ws-tool[data-tool='tenframe'] span{font-size:10.5px;letter-spacing:-0.025em;}",
      ".ws:not(.tall) .ws-rail{position:relative;width:124px;grid-auto-rows:48px;gap:4px;padding:0 4px 4px 0;scrollbar-width:thin;scrollbar-color:rgba(29,43,79,.48) rgba(29,43,79,.08);scroll-padding-bottom:26px;}",
      ".ws:not(.tall) .ws-rail::-webkit-scrollbar,.ws.tall .ws-rail::-webkit-scrollbar{width:6px;height:6px;}",
      ".ws:not(.tall) .ws-rail::-webkit-scrollbar-track,.ws.tall .ws-rail::-webkit-scrollbar-track{background:rgba(29,43,79,.08);border-radius:999px;}",
      ".ws:not(.tall) .ws-rail::-webkit-scrollbar-thumb,.ws.tall .ws-rail::-webkit-scrollbar-thumb{background:rgba(29,43,79,.45);border-radius:999px;}",
      ".ws:not(.tall) .ws-rail::-webkit-scrollbar-thumb:hover,.ws.tall .ws-rail::-webkit-scrollbar-thumb:hover{background:rgba(29,43,79,.72);}",
      ".ws:not(.tall) .ws-tool{min-width:54px;padding:2px 1px;border-radius:12px;font-size:11.5px;line-height:1.05;gap:0;}",
      ".ws:not(.tall) .ws-tool svg{width:21px;height:21px;}",
      ".ws:not(.tall) .ws-dot{width:20px;height:20px;}",
      ".ws.low .ws-rail{grid-auto-rows:44px;gap:3px;}",
      ".ws.low .ws-tool svg{width:18px;height:18px;}",
      "@media (max-height:640px){.ws:not(.tall) .ws-rail{grid-auto-rows:45px;gap:3px;}}",
      "body.a11y-large .ws:not(.tall) .ws-tool,body.a11y-xlarge .ws:not(.tall) .ws-tool{font-size:14px;}",
      ".ws.tall .ws-rail{scrollbar-width:thin;scrollbar-color:rgba(29,43,79,.48) rgba(29,43,79,.08);}",
      ".ws-rail-more{display:none;grid-column:1 / -1;position:sticky;bottom:-4px;height:0;margin-top:-4px;overflow:visible;pointer-events:none;z-index:2;}",
      ".ws:not(.tall) .ws-rail.has-more .ws-rail-more{display:flex;align-items:flex-end;justify-content:center;}",
      ".ws-rail-more::before{content:'';position:absolute;left:0;right:0;bottom:0;height:26px;background:linear-gradient(180deg,rgba(220,236,251,0) 0%,rgba(220,236,251,.94) 72%);pointer-events:none;z-index:-1;}",
      ".ws-rail-more span{display:inline-block;margin-bottom:1px;padding:1px 8px;border:1.5px solid var(--ink,#1d2b4f);border-radius:999px;background:rgba(255,255,255,.97);color:#1c5faf;font:700 10px/12px var(--display,Fredoka,sans-serif);letter-spacing:.01em;box-shadow:0 2px 5px rgba(22,40,92,.22);}",
      ".ws.ws-docked:not(.tall) .ws-pic.read{width:26vw;min-width:250px;}",
      ".ws-hi-bar{position:absolute;z-index:2;left:8px;top:calc(var(--st,0px) + 8px);display:flex;align-items:center;gap:6px;padding:4px 8px;border:2.5px solid var(--ink,#1d2b4f);border-radius:999px;background:rgba(255,255,255,.95);box-shadow:0 4px 14px rgba(22,40,92,.18);}",
      ".ws-hi-bar[hidden]{display:none !important;}",
      ".ws-hi-swatch{min-width:44px;min-height:44px;padding:0 11px;border:2.5px solid var(--ink,#1d2b4f);border-radius:999px;background:#fff;color:var(--ink,#1d2b4f);font-family:var(--display,Fredoka,sans-serif);font-weight:700;font-size:13px;display:inline-flex;align-items:center;justify-content:center;gap:5px;cursor:pointer;}",
      ".ws-hi-swatch[aria-pressed='true']{background:#eef6ff;box-shadow:inset 0 0 0 2px #fff,0 0 0 2.5px #1c5faf;}",
      ".ws-hi-dot{width:18px;height:18px;border-radius:50%;border:2px solid var(--ink,#1d2b4f);display:inline-block;flex:none;}",
      ".ws-sent{border-radius:8px;padding:5px 4px;line-height:1.8;-webkit-box-decoration-break:clone;box-decoration-break:clone;cursor:pointer;}",
      ".ws-sent:hover{background:rgba(125,196,255,.22);}",
      ".ws-sent:focus-visible{outline:2.5px solid #1c5faf;outline-offset:2px;background:rgba(125,196,255,.26);}",
      ".ws-sent.is-speaking{background:rgba(255,212,82,.42);box-shadow:inset 0 -3px 0 #d97706;}",
      ".ws.hi-mode .ws-sent{cursor:text;}",
      ".ws-hw{border-radius:5px;padding:0 2px;}",
      ".ws.hi-mode .ws-hw{cursor:pointer;}",
      ".ws.hi-mode .ws-hw.is-cur{outline:2.5px solid #1c5faf;outline-offset:1px;}",
      ".ws.hi-mode .ws-pic.read,.ws.hi-mode .ws-q h2{touch-action:none;}",
      "body.a11y-contrast .ws-hw.is-hi{box-shadow:inset 0 -3px 0 #0b1224;}",
      "body.a11y-contrast .ws-sent.is-speaking{background:#ffe599;box-shadow:inset 0 -3px 0 #0b1224;}",
      "@media (prefers-reduced-motion:no-preference){body:not(.a11y-calm) .ws-hw,body:not(.a11y-calm) .ws-sent{transition:background-color .1s;}}"
    ].join("\n");
    document.head.appendChild(s);
  }
  /* ---------- ELA Tap-to-Hear Sentences (L-34) ---------- */
  const SPELL_SKILL_RX = /(spell|homo|sight|vowel|blend|rcontrol|phon|digraph|cvc|contraction|plural)/i;
  const ABBREV_RX = /(Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof)\.$/;

  /** Strict guard: never expose tap-to-hear individual target words on spelling/homophone/phonics items. */
  function isSpellingQuestion(ques) {
    if (!ques) return false;
    if (ques.subject === "spelling" || ques.isSpelling === true || ques.spelling === true) return true;
    if (ques.speakChoices === false) return true;
    if (ques.skill && SPELL_SKILL_RX.test(String(ques.skill))) return true;
    if (ques.title && /\bspell(ed|ing)?\b/i.test(String(ques.title))) return true;
    return false;
  }

  /** iOS 15.4-compatible sentence splitter (no regex lookbehinds). Preserves trailing whitespace positions via exact slices. */
  function splitPassageSentences(text) {
    const src = String(text || "");
    if (!src.trim()) return [];
    const out = [];
    const rx = /[.!?]+["'”’\)]*(?:\s+|$)/g;
    let start = 0, m;
    while ((m = rx.exec(src))) {
      const end = m.index + m[0].length;
      const chunk = src.slice(start, end);
      const trimmed = chunk.trim();
      if (trimmed && ABBREV_RX.test(trimmed) && rx.lastIndex < src.length) continue;
      if (trimmed) out.push(trimmed);
      start = end;
    }
    const tail = src.slice(start).trim();
    if (tail) out.push(tail);
    return out;
  }

  function clearSpeakingSent() {
    sentToken++;
    if (!root) return;
    const prev = root.querySelectorAll(".ws-sent.is-speaking");
    for (let i = 0; i < prev.length; i++) prev[i].classList.remove("is-speaking");
  }

  function speakSentenceEl(sentEl) {
    if (!sentEl || !q || isSpellingQuestion(q)) return false;
    if (W && (W.tool === "highlight" || W.tool === "erase")) return false;
    const text = String(sentEl.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) return false;
    clearSpeakingSent();
    const myTok = sentToken;
    sentEl.classList.add("is-speaking");
    if (A && A.unlock) A.unlock();
    if (SD.TTS && typeof SD.TTS.speak === "function") {
      try {
        const res = SD.TTS.speak(text);
        if (res && typeof res.then === "function") {
          const done = () => { if (myTok === sentToken) sentEl.classList.remove("is-speaking"); };
          res.then(done, done);
        }
        return true;
      } catch (_) {
        sentEl.classList.remove("is-speaking");
        return false;
      }
    }
    return false;
  }

  function wrapSentencesIn(container) {
    if (!container || container.dataset.sentReady === "1") return;
    let idx = 0;
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const raw = node.nodeValue;
        if (!raw || !raw.trim()) return;
        const sents = splitPassageSentences(raw);
        if (!sents.length) return;
        const frag = document.createDocumentFragment();
        let cursor = 0;
        for (let i = 0; i < sents.length; i++) {
          const s = sents[i];
          const pos = raw.indexOf(s, cursor);
          if (pos > cursor) frag.appendChild(document.createTextNode(raw.slice(cursor, pos)));
          const sp = document.createElement("span");
          sp.className = "ws-sent";
          sp.tabIndex = 0;
          sp.setAttribute("role", "button");
          sp.setAttribute("tabindex", "0");
          sp.dataset.sent = String(idx++);
          sp.textContent = s;
          frag.appendChild(sp);
          cursor = (pos >= 0 ? pos : cursor) + s.length;
        }
        if (cursor < raw.length) frag.appendChild(document.createTextNode(raw.slice(cursor)));
        if (node.parentNode) node.parentNode.replaceChild(frag, node);
      } else if (node.nodeType === 1) {
        const tag = node.tagName;
        if (tag === "SVG" || tag === "IMG" || tag === "TABLE" || tag === "BUTTON" || (node.classList && (node.classList.contains("ws-sent") || node.classList.contains("ws-hw")))) return;
        Array.from(node.childNodes).forEach(walk);
      }
    };
    walk(container);
    container.dataset.sentReady = "1";
  }

  function onSentClick(e) {
    if (W && (W.tool === "highlight" || W.tool === "erase")) return;
    const sp = e.target && e.target.closest && e.target.closest(".ws-sent");
    if (!sp) return;
    e.stopPropagation();
    speakSentenceEl(sp);
  }

  /** Lazily wrap words in #wsTitle and text-only .ws-picin so students can highlight clue words without mutating DOM until needed. */
  function wrapWordsIn(container, prefix) {
    if (!container || container.dataset.hwReady === "1") return;
    let idx = 0;
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const text = node.nodeValue;
        if (!text || !text.trim()) return;
        const frag = document.createDocumentFragment();
        const parts = text.split(/(\s+)/);
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          if (!part) continue;
          if (/^\s+$/.test(part)) frag.appendChild(document.createTextNode(part));
          else {
            const sp = document.createElement("span");
            sp.className = "ws-hw";
            sp.dataset.hw = prefix + ":" + (idx++);
            sp.textContent = part;
            frag.appendChild(sp);
          }
        }
        if (node.parentNode) node.parentNode.replaceChild(frag, node);
      } else if (node.nodeType === 1) {
        const tag = node.tagName;
        if (tag === "SVG" || tag === "IMG" || tag === "TABLE" || tag === "BUTTON" || (node.classList && node.classList.contains("ws-hw"))) return;
        Array.from(node.childNodes).forEach(walk);
      }
    };
    walk(container);
    container.dataset.hwReady = "1";
  }
  function ensureWordTokens() {
    if (!ui) return;
    wrapWordsIn(ui.title, "t");
    if (ui.pic && !ui.pic.hidden && ui.pic.classList.contains("read")) wrapWordsIn(ui.picin, "p");
  }
  function syncWordHighlights(itemsList) {
    const list = itemsList || (W ? W.items : []);
    const map = {};
    let hasWordHi = false;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it && it.t === "wordhi") { map[it.id] = it.col; hasWordHi = true; }
    }
    if (hasWordHi || (W && W.tool === "highlight")) ensureWordTokens();
    const tokens = root ? root.querySelectorAll(".ws-hw") : [];
    for (let i = 0; i < tokens.length; i++) {
      const sp = tokens[i], col = map[sp.dataset.hw] || "";
      sp.classList.toggle("is-hi", !!col);
      sp.style.backgroundColor = col;
      sp.classList.toggle("is-cur", W && W.tool === "highlight" && i === wordCursor);
    }
  }
  function applyWordSwipe(hwEl) {
    if (!wordSwipe || !hwEl || !hwEl.dataset || !hwEl.dataset.hw) return;
    const id = hwEl.dataset.hw;
    if (wordSwipe.touched.has(id)) return;
    wordSwipe.touched.add(id);
    const filtered = wordSwipe.nextItems.filter((it) => !(it.t === "wordhi" && it.id === id));
    if (wordSwipe.add) filtered.push({ t: "wordhi", id, col: wordSwipe.col, name: wordSwipe.name });
    wordSwipe.nextItems = filtered;
    wordSwipe.changed = true;
    syncWordHighlights(wordSwipe.nextItems);
  }
  function onWordDown(e) {
    if (!W || (W.tool !== "highlight" && W.tool !== "erase") || e.button > 0) return;
    if (W.tool === "highlight") ensureWordTokens();
    const hw = e.target && e.target.closest && e.target.closest(".ws-hw");
    if (!hw) return;
    e.preventDefault();
    e.stopPropagation();
    endTyping();
    const id = hw.dataset.hw;
    const cur = W.items.find((it) => it.t === "wordhi" && it.id === id);
    const hi = HILITES[hiInk];
    const shouldAdd = W.tool === "highlight" && !(cur && cur.col === hi[1]);
    wordSwipe = { add: shouldAdd, col: hi[1], name: hi[0], touched: new Set(), nextItems: W.items.slice(), changed: false };
    applyWordSwipe(hw);
  }
  function onWordMove(e) {
    if (!wordSwipe) return;
    const elAt = document.elementFromPoint ? document.elementFromPoint(e.clientX, e.clientY) : e.target;
    const hw = elAt && elAt.closest && elAt.closest(".ws-hw");
    if (hw) applyWordSwipe(hw);
  }
  function onWordUp() {
    if (!wordSwipe) return;
    const sw = wordSwipe;
    wordSwipe = null;
    if (sw.changed) set(sw.nextItems);
  }
  function line(g, it) {
    const p = it.pts, isHi = it.t === "hi", lw = isHi ? (it.w || 22) : 4;
    g.strokeStyle = g.fillStyle = it.col; g.lineWidth = lw; g.lineCap = g.lineJoin = "round"; g.beginPath();
    if (p.length < 2) { g.arc(p[0][0], p[0][1], isHi ? lw / 2 : 3, 0, 7); g.fill(); return; }
    g.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    g.lineTo(p[p.length - 1][0], p[p.length - 1][1]); g.stroke();
  }
  function paint() {
    const g = ui.ctx; g.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0); g.clearRect(0, 0, ui.cw, ui.ch);
    W.items.forEach((it) => { if (it.t === "hi") line(g, it); });
    if (stroke && stroke.t === "hi") line(g, stroke);
    W.items.forEach((it) => { if (it.t === "ink") line(g, it); });
    if (stroke && stroke.t === "ink") line(g, stroke);
  }
  /** Show W.items: ink and highlights on the canvas, word highlights on text, text and grids as page elements (sharp, and readable by a screen reader). */
  function draw() {
    const hadGrid = ui.grid && document.activeElement === ui.grid;
    ui.sheet.querySelectorAll(".ws-text,.ws-grid").forEach((x) => x.remove()); ui.grid = null;
    W.items.forEach((it, i) => {
      if (it.t === "ink" || it.t === "hi" || it.t === "wordhi" || (typer && typer.was === it)) return;
      let x;
      if (it.t === "grid") { x = gridDom(it, i); if (at && at.g === i) ui.grid = x; }
      else { x = el("div", "ws-text"); x.textContent = it.text; x.style.cssText = `left:${it.x}px;top:${it.y}px;color:${it.col}`; }
      ui.sheet.appendChild(x);
    });
    if (hadGrid && ui.grid) ui.grid.focus({ preventScroll: true });
    syncWordHighlights();
    layout(); sync();
  }
  let stroke = null, latched = false, downAt = null;      // latched: "click to draw", the pen is down without a button held
  const fingers = new Map();
  const spot = (e) => { const r = ui.sheet.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function endStroke(drop) {
    const s = stroke; stroke = null; latched = false; ui.board.classList.remove("latched");
    if (s && !drop) add(s); else if (s) paint();
  }
  function rub(p, tap) {
    const baseR = touching ? 22 : 14, near = (it) => {
      if (it.t === "wordhi") return false;
      const r = it.t === "hi" ? baseR + 10 : baseR;
      const b = bounds(it); if (p[0] < b[0] - r || p[0] > b[2] + r || p[1] < b[1] - r || p[1] > b[3] + r) return false;
      if (it.t !== "ink" && it.t !== "hi") return tap && p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3];
      return it.pts.some((a, i) => { const c = it.pts[i + 1] || a, dx = c[0] - a[0], dy = c[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + k * dx - p[0], a[1] + k * dy - p[1]) < r; });
    };
    for (let i = W.items.length - 1; i >= 0; i--) if (near(W.items[i])) { at = null; swap(i, null); return; }
  }
  function onDown(e) {
    if (e.button > 0) return;
    e.stopPropagation(); if (!touching && !mouseSeen) { mouseSeen = true; sync(); }
    if (e.pointerType === "pen") penSeen = true;
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size > 1) { if (stroke) endStroke(true); return; }          // two fingers move the board
      if (penSeen && (W.tool === "pen" || W.tool === "highlight")) return;    // a hand resting beside the pen
    }
    const p = spot(e), cell = e.target.closest && e.target.closest(".ws-cell"), grid = e.target.closest && e.target.closest(".ws-grid");
    if (e.target === (typer && typer.box)) return;
    e.preventDefault();
    if (W.tool === "erase") { endTyping(); rub(p, true); downAt = { rub: true }; }
    else if (W.tool === "type") {
      if (cell) { goCell(+grid.dataset.i, +cell.dataset.r, +cell.dataset.c); if (touching) pad(true); return; }
      const i = W.items.findIndex((it) => { const b = bounds(it); return it.t === "text" && p[0] > b[0] - 6 && p[0] < b[2] + 10 && p[1] > b[1] && p[1] < b[3]; });
      startTyping(p[0] - 6, p[1] - LINE / 2, i < 0 ? null : i); return;
    } else if (W.tool === "highlight") {
      if (latched) { endStroke(); return; }
      endTyping(); at = null;
      stroke = { t: "hi", col: HILITES[hiInk][1], name: HILITES[hiInk][0], w: 22, pts: [p] };
      downAt = { t: performance.now(), x: e.clientX, y: e.clientY, far: 0 }; paint();
    } else {
      if (latched) { endStroke(); return; }
      endTyping(); at = null; stroke = { t: "ink", col: INKS[ink][1], pts: [p] }; downAt = { t: performance.now(), x: e.clientX, y: e.clientY, far: 0 }; paint();
    }
    try { ui.board.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onMove(e) {
    if (e.pointerType === "touch" && fingers.has(e.pointerId)) {
      const f = fingers.get(e.pointerId);
      if (fingers.size > 1) { ui.board.scrollBy((f[0] - e.clientX) / fingers.size, (f[1] - e.clientY) / fingers.size); fingers.set(e.pointerId, [e.clientX, e.clientY]); return; }
    }
    if (downAt && downAt.rub) { rub(spot(e)); return; }
    if (!stroke) return;
    if (downAt) downAt.far = Math.max(downAt.far, Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y));
    const many = e.getCoalescedEvents ? e.getCoalescedEvents() : [], g = ui.ctx;
    let moved = false;
    (many.length ? many : [e]).forEach((m) => {
      let p = spot(m); const last = stroke.pts[stroke.pts.length - 1];
      if (e.pointerType === "mouse") p = [last[0] + (p[0] - last[0]) * 0.6, last[1] + (p[1] - last[1]) * 0.6];      // steadies a trackpad
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5) return;
      stroke.pts.push(p); moved = true;
      if (stroke.t === "ink") {
        g.strokeStyle = stroke.col; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke();
      }
    });
    if (moved && stroke.t === "hi") paint();
  }
  function onUp(e) {
    fingers.delete(e.pointerId);
    const d = downAt; downAt = null;
    if (!stroke || !d) return;
    if (clickDraw && e.type === "pointerup" && e.pointerType === "mouse" && d.far < 6 && performance.now() - d.t < 400) { latched = true; ui.board.classList.add("latched"); return; }
    endStroke();
  }

  /* ---------- The number pad ---------- */
  const PAD = [["7"], ["8"], ["9"], ["+"], ["ArrowLeft", "←", "Left"], ["ArrowRight", "→", "Right"], ["4"], ["5"], ["6"], ["−"], ["ArrowUp", "↑", "Up"], ["ArrowDown", "↓", "Down"],
    ["1"], ["2"], ["3"], ["×"], ["÷"], ["Backspace", "⌫", "Delete"], ["0"], [".", ".", "Point"], ["="], ["carry", "ab", "More keys"], ["Enter", "↵", "Next row"], ["done", "OK", "Close the number keys"]];
  function pad(on) {
    if (on === padOn) { sync(); return; }
    padOn = on; if (typer) typer.box.inputMode = on || (touching && math()) ? "none" : "text";
    layout(); sync(); reveal();
  }
  function padKey(k) {
    A.sfx.tap();
    if (k === "done") { endTyping(); at = null; pad(false); draw(); return; }
    if (k === "carry" && !at) {         // letters: the device's own keyboard takes over
      if (!typer) typeFree();
      const b = typer.box; padOn = false; b.blur(); b.inputMode = "text"; b.focus({ preventScroll: true }); layout(); sync(); return;
    }
    if (at) { gridKey(k); return; }
    if (!typer) typeFree();
    if (typerKey(k)) return;
    const b = typer.box, s = b.selectionStart, z = b.selectionEnd;
    if (k === "Backspace") b.setRangeText("", s === z ? Math.max(0, s - 1) : s, z, "end");
    else if (k === "ArrowLeft" || k === "ArrowRight") { const n = Math.max(0, s + (k === "ArrowLeft" ? -1 : 1)); b.setSelectionRange(n, n); }
    else if (k.length === 1) b.setRangeText(k, s, z, "end");
    sizeTyper(); reveal();
  }

  /* ---------- The page ---------- */
  function tool(id, label, icon, run) {
    const b = el("button", "ws-tool", (ICON[icon || id] ? svg(ICON[icon || id]) : icon) + `<span>${label}</span>`);
    b.type = "button"; b.dataset.tool = id; b.onclick = (e) => { A.unlock(); A.sfx.tap(); ui.menu.hidden = true; run(e); };
    ui.rail.appendChild(b); ui.tools[id] = b; return b;
  }
  const choose = (t) => () => { endTyping(); if (stroke) endStroke(); W.tool = t; at = null; if (padOn) pad(false); if (t === "highlight") ensureWordTokens(); draw(); };
  function build() {
    ensureHighlightStyles();
    root.innerHTML = `<header class="ws-head"><button type="button" class="ws-back">${svg(ICON.back)}<span>Back</span></button><b class="ws-count"></b>
      <div class="ws-q"><h2 id="wsTitle"></h2><div class="ws-eq"><div class="ws-eqin"></div></div></div><button type="button" class="ws-hear" aria-label="Read it to me">${svg(ICON.hear)}</button></header>
      <div class="ws-main"><div class="ws-rail" role="toolbar" aria-label="Tools"></div><div class="ws-area"><ol class="ws-steps" tabindex="0" aria-label="Steps" aria-live="polite" hidden></ol><div class="ws-hi-bar" role="group" aria-label="Highlighter colors" hidden></div><div class="ws-board"><div class="ws-sheet"><canvas aria-hidden="true"></canvas></div></div>
      <p class="ws-hint" aria-hidden="true"></p><div class="ws-scroll" hidden></div><div class="ws-menu" hidden><b>Pick a grid. Then type your numbers.</b></div></div>
      <div class="ws-side"><div class="ws-pic" tabindex="0"><div class="ws-picin"></div><div class="ws-more" aria-hidden="true">▼ more</div></div><div class="ws-pad" role="group" aria-label="Number keys" hidden></div></div></div>
      <footer class="ws-foot"><div class="ws-say"><div class="ws-feed"></div><button type="button" class="btn green ws-next" hidden></button></div><div class="ws-answers" role="group" aria-label="Your answer"></div><button type="button" class="ws-tap" aria-label="Tap to hear the question" hidden>${svg(ICON.hear)}</button><p class="ws-note" hidden></p><button type="button" class="btn green ws-done" hidden></button><button type="button" class="btn green ws-check">Check ✓</button></footer>`;
    ui = { tools: {}, grid: null, cw: 0, ch: 0, dpr: 1 };
    ["head", "back", "count", "q", "eq", "hear", "main", "rail", "area", "steps", "hi-bar", "board", "sheet", "hint", "scroll", "menu", "pic", "picin", "more", "eqin", "tap", "pad", "foot", "say", "feed", "next", "answers", "check", "note", "done"].forEach((n) => { ui[n === "hi-bar" ? "hiBar" : n] = root.querySelector(".ws-" + n); });
    ui.title = $("wsTitle"); ui.canvas = root.querySelector("canvas"); ui.ctx = ui.canvas.getContext("2d");
    tool("type", "Type", 0, () => { endTyping(); W.tool = "type"; typeFree(); });
    tool("pen", "Pen", 0, choose("pen"));
    const hiBtn = tool("highlight", "Highlight", "highlight", choose("highlight"));
    hiBtn.setAttribute("aria-label", "Reading highlighter");
    tool("ink", "", '<i class="ws-dot"></i>', () => {
      if (W.tool === "highlight") { hiInk = (hiInk + 1) % HILITES.length; }
      else { ink = (ink + 1) % INKS.length; if (typer) typer.box.style.color = INKS[ink][1]; }
      sync();
    });
    tool("click", "Click pen", 0, () => { clickDraw = !clickDraw; if (stroke) endStroke(); if (W.tool !== "highlight") W.tool = "pen"; endTyping(); sync(); });
    tool("erase", "Eraser", 0, choose("erase"));
    tool("grid", "Grid", 0, () => { ui.menu.hidden = false; ui.menu.querySelector("button").focus({ preventScroll: true }); });
    tool("steps", "Steps", 0, () => { W.steps = !W.steps; sync(); });
    tool("cross", "Cross out", 0, () => { crossing = !crossing; sync(); });
    tool("undo", "Undo", 0, () => step(W.old, W.undone));
    tool("redo", "Redo", 0, () => step(W.undone, W.old));
    tool("clear", "Clear", 0, () => { endTyping(true); at = null; if (W.items.length) set([]); });
    tool("pad", "Keys", 0, () => { if (padOn) pad(false); else { pad(true); if (!typer && !at) typeFree(); } });
    [["hundreds", "100s", "💯"], ["mult", "× table", "✖️"]].forEach(([id, label, icon]) => tool(id, label, icon, () => { SD.MathTools.toggle(id); sync(); }));
    [["numline", "Line", "numline", "Interactive number line"], ["fracbars", "Fractions", "fracbars", "Fraction bars"], ["tenframe", "10-Frame", "tenframe", "Ten-frame winter counters"],
      ["clock", "Clock", "clock", "Geared analog clock"], ["coins", "Coins", "coins", "Coins and bills tray"], ["array", "Array", "array", "Array and area grid"], ["fraccircles", "Circles", "fraccircles", "Fraction circles"]].forEach(([id, label, icon, aria]) => {
      const b = tool(id, label, icon, () => { if (SD.MathTools) SD.MathTools.toggle(id); sync(); });
      b.setAttribute("aria-label", aria);
    });
    ui.railMore = el("div", "ws-rail-more", "<span>▼ more</span>");
    ui.railMore.setAttribute("aria-hidden", "true");
    ui.rail.appendChild(ui.railMore);
    ui.syncRailMore = () => {
      if (!ui || !ui.rail) return;
      const more = ui.rail.scrollHeight - ui.rail.scrollTop - ui.rail.clientHeight > 6;
      ui.rail.classList.toggle("has-more", more);
    };
    ui.rail.addEventListener("scroll", ui.syncRailMore);
    ui.hiSwatches = HILITES.map(([name, rgba, dot], idx) => {
      const b = el("button", "ws-hi-swatch", `<i class="ws-hi-dot" style="background:${dot}" aria-hidden="true"></i><span>${name}</span>`);
      b.type = "button";
      b.dataset.hi = String(idx);
      b.setAttribute("aria-label", `${name} highlighter`);
      b.onclick = () => { A.unlock(); A.sfx.tap(); hiInk = idx; W.tool = "highlight"; sync(); };
      ui.hiBar.appendChild(b);
      return b;
    });
    ["+", "−", "×", "÷"].forEach((op) => { const b = el("button", "ws-op", op); b.type = "button"; b.setAttribute("aria-label", { "+": "Add", "−": "Take away", "×": "Multiply", "÷": "Divide" }[op]); b.onclick = () => { A.sfx.tap(); ui.menu.hidden = true; newGrid(op); }; ui.menu.appendChild(b); });
    ui.own = el("button", "ws-own"); ui.own.type = "button"; ui.own.onclick = () => { A.sfx.tap(); ui.menu.hidden = true; newGrid(q.model.setup.op, q.model.setup.rows); }; ui.menu.appendChild(ui.own);
    [["▲", 0, -1, "up"], ["▼", 0, 1, "down"], ["◀", -1, 0, "left"], ["▶", 1, 0, "right"]].forEach(([t, x, y, n]) => { const b = el("button", x ? "x" : "y", t); b.type = "button"; b.setAttribute("aria-label", "Move the board " + n); b.onclick = () => ui.board.scrollBy(x * 160, y * 160); ui.scroll.appendChild(b); });
    PAD.forEach(([k, t, n]) => { const b = el("button", k === "done" ? "go" : /^\d$/.test(k) ? "n" : ""); b.type = "button"; b.textContent = t || k; b.dataset.k = k; if (n) b.setAttribute("aria-label", n); b.onpointerdown = (e) => e.preventDefault(); b.onclick = () => padKey(k); ui.pad.appendChild(b); });
    const back = el("button", "ws-toans", "▲ Answers"); back.type = "button"; back.onpointerdown = (e) => e.preventDefault(); back.onclick = () => padKey("done"); ui.pad.prepend(back);
    // the last thing used decides whether the page's own number keys come up (a touch Chromebook has both)
    root.addEventListener("pointerdown", (e) => { touching = e.pointerType !== "mouse"; }, true);
    // browsers send no click after a long touch, but small children press long: the button is pressed then as well, once
    let held = null, made = null, madeAt = 0, late = 0;
    root.addEventListener("pointerdown", (e) => { const b = e.pointerType !== "mouse" && e.target.closest && e.target.closest("button"); held = b ? { b, x: e.clientX, y: e.clientY } : null; }, true);
    root.addEventListener("pointercancel", () => { held = null; }, true);
    root.addEventListener("pointerup", (e) => {
      const h = held; held = null; if (!h || Math.hypot(e.clientX - h.x, e.clientY - h.y) > 24) return;
      clearTimeout(late); late = setTimeout(() => { late = 0; if (o && h.b.isConnected && !h.b.disabled && h.b.getClientRects().length) { made = h.b; madeAt = performance.now(); h.b.click(); } }, 90);
    }, true);
    root.addEventListener("click", (e) => {
      if (!e.isTrusted) return;
      if (late) { clearTimeout(late); late = 0; } else if (made && made.contains(e.target) && performance.now() - madeAt < 700) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    root.addEventListener("contextmenu", (e) => { if (touching) e.preventDefault(); });
    ui.back.onclick = () => { A.sfx.tap(); o.close(); };
    ui.hear.onclick = () => {
      A.unlock();
      if (o.mode === "card") ($("qCard").querySelector(".q-tap") || $("qHear")).click(); else A.say(Q.speechParts(q, !o.task), true, { asked: true });
    };
    ui.tap.onclick = () => ui.hear.click();
    ui.done.onclick = () => ui.back.click();
    ui.check.onclick = check; ui.next.onclick = () => $("qNext").click();
    const more = () => { ui.more.hidden = ui.pic.scrollHeight - ui.pic.scrollTop - ui.pic.clientHeight < 14; };
    ui.moreNow = more; ui.pic.addEventListener("scroll", more); ui.more.onclick = () => ui.pic.scrollBy(0, ui.pic.clientHeight * 0.7);
    ui.board.addEventListener("pointerdown", onDown); ui.board.addEventListener("pointermove", onMove);
    ["pointerup", "pointercancel"].forEach((t) => ui.board.addEventListener(t, onUp));
    [ui.title, ui.pic].forEach((node) => { node.addEventListener("pointerdown", onWordDown); node.addEventListener("pointermove", onWordMove); });
    ui.pic.addEventListener("click", onSentClick);
    ui.pic.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (W && (W.tool === "highlight" || W.tool === "erase")) return;
      const sp = e.target && e.target.closest && e.target.closest(".ws-sent");
      if (!sp) return;
      e.preventDefault();
      e.stopPropagation();
      speakSentenceEl(sp);
    });
    ["pointerup", "pointercancel"].forEach((t) => root.addEventListener(t, onWordUp));
    ui.board.addEventListener("focusin", (e) => { if (e.target.classList.contains("ws-grid") && !(at && at.g === +e.target.dataset.i)) { ui.grid = null; } });
    ["pointerdown", "pointerup", "click"].forEach((t) => root.addEventListener(t, (e) => e.stopPropagation()));      // the game listens on the window
    // the card under this page changes when an answer is given, opens or is read aloud: show the same here
    new MutationObserver(() => { if (o && o.mode === "card") sync(); }).observe($("qCard"), { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "disabled", "hidden", "aria-disabled"] });
    if (window.visualViewport) visualViewport.addEventListener("resize", () => { if (o) { layout(); reveal(); } });
    if (document.fonts) document.fonts.load("700 28px Andika").then(() => { if (o) draw(); }).catch(() => {});
  }

  /* ---------- The question and its answers ---------- */
  const plain = (h) => { const d = el("div", "", h); d.querySelectorAll("svg").forEach((x) => x.remove()); return d.textContent.replace(/\s+/g, " ").trim(); };
  const bare = (s) => String(s).toLowerCase().replace(/[\s?=_.,:]+/g, "");
  function fillQuestion() {
    const body = q.body || "", text = plain(body), pic = /<(svg|img|table)/i.test(body), same = !pic && (!text || bare(q.title).includes(bare(text)));
    delete ui.title.dataset.hwReady; delete ui.picin.dataset.hwReady; delete ui.picin.dataset.sentReady;
    clearSpeakingSent();
    ui.title.textContent = q.title; ui.count.textContent = o.mode === "card" ? $("qCount").textContent : ""; ui.count.hidden = !ui.count.textContent;
    const inHead = !same && !pic && text.length <= 40;
    ui.eqin.innerHTML = inHead ? body : ""; ui.eq.hidden = !inHead;
    ui.picin.innerHTML = !same && !inHead ? body : ""; ui.pic.hidden = same || inHead;
    ui.pic.className = "ws-pic " + (pic && text.length < 80 ? "small" : "read");
    ui.pic.setAttribute("aria-label", pic ? "Picture for the question" : "Text for the question");
    if (!ui.pic.hidden && ui.pic.classList.contains("read") && q.subject === "ela" && !isSpellingQuestion(q)) {
      wrapSentencesIn(ui.picin);
    }
    ui.answers.innerHTML = ""; ui.answers.hidden = !!o.task; ui.note.hidden = ui.done.hidden = !o.task;
    if (o.task) { ui.note.textContent = o.task.note; ui.done.textContent = o.task.back; }
    const set = q.model && q.model.setup; ui.own.hidden = !set; if (set) ui.own.textContent = `My numbers: ${set.rows.join(` ${set.op} `)}`;
    const longest = Math.max.apply(null, o.list.map((a) => (a.html ? 0 : String(a.text).length)));
    ui.answers.className = "ws-answers" + (longest > 16 ? " long" : "") + (o.list.some((a) => a.html) ? " pics" : ""); ui.answers.style.setProperty("--n", o.list.length);
    ui.buttons = o.list.map((a, i) => {
      const b = el("button", "ws-ans", `<i aria-hidden="true">${LETTERS[i] || i + 1}</i>`), t = el("span"); b.type = "button";
      if (a.html) t.innerHTML = a.html; else t.textContent = a.text;
      b.appendChild(t); b.setAttribute("aria-label", `Choice ${i + 1}: ${Q.choiceSay(a)}`);
      // crossing out is its own tool (or a right click, or Delete): a slow press by a small child still chooses
      const cross = () => {
        const yes = !W.crossed.includes(i); crossing = false;
        W.crossed = yes ? W.crossed.concat(i) : W.crossed.filter((x) => x !== i); if (W.sel === i) W.sel = -1; sync();
        if (SD.Access && SD.Access.announce) SD.Access.announce(`Choice ${i + 1} ${yes ? "crossed out" : "not crossed out any more"}.`);
      };
      b.oncontextmenu = (e) => { e.preventDefault(); if (!touching) cross(); };
      b.onclick = () => {
        if (crossing) { A.sfx.tap(); cross(); return; }
        W.sel = W.sel === i ? -1 : i; W.crossed = W.crossed.filter((x) => x !== i); A.unlock(); A.sfx.tap(); sync();
        if (q.pics && W.sel === i && o.mode === "card" && a.wrap) { const s = a.wrap.querySelector(".ans-say"); if (s) s.click(); }      // a child who cannot read yet hears the pick
      };
      b._cross = cross; b._say = b.getAttribute("aria-label"); ui.answers.appendChild(b); return b;
    });
  }
  /** Can an answer be given now? The card has its own waits (just opened, hurried, must be heard first): they hold here too. */
  const open = () => (o.mode === "card" ? !$("qAnswers").classList.contains("wait") && !$("qCard").classList.contains("need-tap") && !o.list.some((a) => a.el && a.el.classList.contains("right")) && $("qNext").hidden
    : !!o.pick && Q.shownMs() >= W.from);
  function check() {
    const i = W.sel, a = o.list[i];
    if (!a || !open()) return;
    endTyping(); at = null;
    if (o.mode === "card") { W.sel = -1; a.el.click(); sync(); return; }
    const pick = o.pick; o.close(); pick(i);
  }
  let syncing = 0;
  function sync() {
    if (!o) return;
    const T = ui.tools, on = (id, yes) => T[id].setAttribute("aria-pressed", String(!!yes));
    const isHi = W.tool === "highlight";
    on("type", W.tool === "type"); on("pen", W.tool === "pen"); on("highlight", isHi); on("erase", W.tool === "erase"); on("click", clickDraw); on("pad", padOn); on("cross", crossing);
    T.cross.hidden = !!o.task; T.type.hidden = !words(); T.grid.hidden = T.pad.hidden = !math(); T.click.hidden = !mouseSeen && matchMedia("(pointer:coarse)").matches;
    T.undo.disabled = !W.old.length && !(typer && typer.box.value); T.redo.disabled = !W.undone.length; T.clear.disabled = !W.items.length && !typer;
    if (isHi) {
      T.ink.querySelector("i").style.background = HILITES[hiInk][2];
      T.ink.querySelector("span").textContent = HILITES[hiInk][0];
      T.ink.setAttribute("aria-label", `Highlighter color: ${HILITES[hiInk][0]}. Press for the next color.`);
    } else {
      T.ink.querySelector("i").style.background = INKS[ink][1];
      T.ink.querySelector("span").textContent = INKS[ink][0];
      T.ink.setAttribute("aria-label", `Color: ${INKS[ink][0]}. Press for the next color.`);
    }
    root.classList.toggle("hi-mode", isHi);
    if (ui.hiBar) {
      ui.hiBar.hidden = !isHi;
      if (ui.hiSwatches) ui.hiSwatches.forEach((b, idx) => b.setAttribute("aria-pressed", String(idx === hiInk)));
    }
    const charts = o.mode !== "lesson" && SD.MathTools && SD.MathTools.toolsForQuestion ? SD.MathTools.toolsForQuestion(q) : [];
    const set2 = o.mode !== "lesson" && SD.MathTools && SD.MathTools.manipulativesForQuestion ? SD.MathTools.manipulativesForQuestion(q) : [];
    const set2v2 = o.mode !== "lesson" && SD.MathTools && SD.MathTools.manipulativesV2ForQuestion ? SD.MathTools.manipulativesV2ForQuestion(q) : [];
    ["hundreds", "mult"].forEach((id) => { T[id].hidden = !charts.includes(id); on(id, SD.MathTools && SD.MathTools.isOpen(id)); });
    ["numline", "fracbars", "tenframe"].forEach((id) => { T[id].hidden = !set2.includes(id); on(id, SD.MathTools && SD.MathTools.isOpen(id)); });
    ["clock", "coins", "array", "fraccircles"].forEach((id) => { if (T[id]) { T[id].hidden = !set2v2.includes(id); on(id, SD.MathTools && SD.MathTools.isOpen(id)); } });
    ui.board.dataset.tool = W.tool;
    ui.hint.textContent = W.items.length || typer || stroke ? "" : W.tool === "type" ? (touching ? "Tap here, then type." : "Click anywhere and type.") : W.tool === "pen" ? "Draw here." : isHi ? "Highlight clue words or draw here." : "";
    const k = ui.pad.querySelector('[data-k="carry"]'); k.textContent = at ? "¹▢" : "abc"; k.setAttribute("aria-label", at ? "Small number on top" : "Letters");

    const card = o.mode === "card", go = open(), over = card && (!$("qNext").hidden || o.list.some((a) => a.el && a.el.classList.contains("right")));
    ui.buttons.forEach((b, i) => {
      const a = o.list[i], c = card && a.el ? a.el.classList : null;
      ["right", "wrong", "reveal", "reading"].forEach((n) => b.classList.toggle(n, !!c && c.contains(n)));
      b.disabled = over || !!c && c.contains("wrong");
      if (b.disabled && W.sel === i) W.sel = -1;
      b.setAttribute("aria-pressed", String(W.sel === i)); b.classList.toggle("no", W.crossed.includes(i)); b.setAttribute("aria-label", b._say + (W.crossed.includes(i) ? ", crossed out" : ""));
    });
    if (over && W.steps == null && q.model && !q.pics && o.list.some((a) => a.el && a.el.classList.contains("wrong"))) W.steps = true;      // after a miss: how it is done
    T.steps.hidden = !q.model || q.pics; on("steps", W.steps); showSteps(over);
    ui.check.hidden = over || !card && !o.pick; ui.check.disabled = W.sel < 0 || !go;
    const feed = card ? $("qFeed") : null, said = feed && feed.textContent.trim() ? feed.innerHTML : "", nx = $("qNext"), more = card && !nx.hidden;
    if (ui.feed._h !== said) { ui.feed._h = said; ui.feed.innerHTML = said; }
    ui.feed.className = "ws-feed " + (feed ? feed.className : "");
    ui.tap.hidden = !(card && $("qCard").classList.contains("need-tap"));
    if (more) { ui.next.textContent = nx.firstChild ? nx.firstChild.textContent : "Next"; ui.next.classList.toggle("wait", nx.classList.contains("wait") || nx.getAttribute("aria-disabled") === "true"); }
    const first = more && ui.next.hidden; ui.next.hidden = !more; ui.say.hidden = !said && !more;
    if (more && !(document.activeElement && root.contains(document.activeElement) && document.activeElement !== root) || first) ui.next.focus({ preventScroll: true });
    if (over && padOn) padOn = false;
    rescan();
    const sig = [ui.say.hidden, said.length, padOn, ui.steps.hidden, ui.steps._h].join();
    if (sig !== ui.sig) { ui.sig = sig; cancelAnimationFrame(syncing); syncing = requestAnimationFrame(() => { if (o) layout(); }); }
    if (ui.syncRailMore) ui.syncRailMore();
  }

  /** The question's steps over the work. solved: with their results; before that every number still to be found is a blank. */
  function showSteps(solved) {
    const s = ui.steps, yes = !!(W.steps && q.model && !q.pics); s.hidden = !yes; root.classList.toggle("stepped", yes && !!solved);
    const html = yes ? q.model.steps.map((x) => `<li>${(solved ? x.say : x.ask).replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/(\d+)\/(\d+)/g, (m, n, d) => SD.Vis.frac(n, d))}</li>`).join("") : "";
    if (s._h !== html) { s._h = html; s.innerHTML = html; s.scrollTop = 0; }
    // a word problem's numbers are marked with the step that uses them, while the steps are open (js/skills/gen/word_kit.js)
    ui.picin.querySelectorAll("[data-q]").forEach((n) => { const i = yes ? q.model.steps.findIndex((x) => x.args.includes(n.dataset.q)) : -1; n.className = "wp-n" + (i < 0 ? "" : " s" + (i + 1)); });
  }

  /* ---------- One switch ----------
     The scanner of access.js lights up one thing after another. Here it goes: the answers, Check, hear it, Back, then "Tools"
     and "Number keys" as one stop each; a press on those goes through what is in them, and the answers are the way out. After
     a pick it starts at Check. Drawing needs a hand and is left out. The card under this page starts its own scan now and then
     (the answers open, a second try): that one is taken over at once. */
  let part = "", scanOn = "", mine = false, count = 0;
  function stops() {
    const live = (l) => l.filter((x) => x && !x.disabled && !x.hidden && x.getClientRects().length);
    if (!ui.next.hidden) return [ui.next];
    if (!ui.menu.hidden) return live(Array.from(ui.menu.querySelectorAll("button")));
    if (part === "pad" && padOn) return live(Array.from(ui.pad.querySelectorAll("button")));
    if (part === "tools") return live(["steps", "grid", "type", "pad", "undo", "redo", "clear", "hundreds", "mult", "cross", "numline", "fracbars", "tenframe", "clock", "coins", "array", "fraccircles"].filter((id) => id !== "type" || math()).map((id) => ui.tools[id])).concat(live([o.task ? ui.done : ui.answers]));
    const list = live(crossing ? ui.buttons : ui.buttons.concat(ui.tap, ui.done, ui.check, ui.hear, ui.back, ui.rail, ui.pad));
    if (W.sel >= 0 && !ui.check.disabled) { const i = list.indexOf(ui.check); return list.slice(i).concat(list.slice(0, i)); }
    return list;
  }
  function press(x) {
    mine = false; scanOn = "";
    if (x === ui.rail) part = "tools"; else if (x === ui.pad) part = "pad"; else if (x === ui.answers) part = "";
    else {
      const menu = !ui.menu.hidden; x.click();
      if (!o) return;
      part = (menu || part === "tools") && padOn ? "pad" : part === "pad" && !padOn || part === "tools" && crossing ? "" : part;
    }
    rescan();
  }
  function rescan() {
    if (!o || !scanning()) return;
    const list = stops(), sig = part + list.map((x) => x._n || (x._n = ++count)).join(), lost = !root.querySelector(".scan-focus");
    if (sig === scanOn && mine && SD.Access.isScanning() && !lost) return;
    scanOn = sig; mine = true; SD.Access.startScan(list, press);
  }
  function endScan() {
    part = ""; scanOn = ""; if (!scanning()) return;
    if (mine) SD.Access.stopScan(); mine = false;
    if (!o || o.mode !== "card" || !SD.Q.isOpen()) return;
    // back on the card: go on there, as the card itself does it
    const nx = $("qNext"), list = nx.hidden ? o.list.map((a) => a.el) : [nx];
    if (o.list.some((a) => a.el && a.el.classList.contains("right"))) return;
    setTimeout(() => { if (!o && SD.Q.isOpen() && !SD.Access.isScanning() && list.some((x) => x.getClientRects().length && !x.disabled)) SD.Access.startScan(list, (x) => { if (x && !x.disabled) x.click(); }); });
  }

  /* ---------- Sizes ---------- */
  let dockNow = null;
  const print = () => parseFloat(getComputedStyle(root).getPropertyValue("--lp")) || 1;      // the child's print size
  function fitTitle() {
    const low = root.classList.contains("low"), tall = root.classList.contains("tall"), w = window.innerWidth;
    let px = Math.round((low || w < 480 ? 22 : Math.max(26, Math.min(36, w * 0.022))) * print());
    const most = low ? 1.35 : tall ? 3.9 : 2.7, room = low ? 60 : 1e9;
    const over = () => ui.title.scrollHeight > Math.min(px * 1.25 * most, room) || ui.title.scrollWidth > ui.title.clientWidth + 1;
    do { ui.title.style.fontSize = px + "px"; } while (over() && --px > 16);
    // an equation stays on one line and in one piece; it only breaks when it would get too small to read
    if (ui.eq.hidden) return;
    ui.eqin.classList.remove("wrap"); let z = low ? 1 : print();
    do { ui.eqin.style.zoom = z; } while (ui.eqin.scrollWidth * (ui.eqin.offsetWidth ? ui.eqin.getBoundingClientRect().width / ui.eqin.offsetWidth : 1) > ui.eq.clientWidth + 1 && (z -= 0.05) > 0.55);
    if (z <= 0.55) { ui.eqin.classList.add("wrap"); ui.eqin.style.zoom = 0.7; }
  }
  /** Short answers as big as their buttons allow, one size for all. */
  function fitChoices() {
    if (!ui.buttons.length) return;
    const spans = ui.buttons.map((b) => b.lastElementChild); if (ui.answers.classList.contains("long") || ui.answers.classList.contains("pics")) return;
    const low = root.classList.contains("low"); let px = Math.round((low ? 22 : Math.max(24, Math.min(40, window.innerWidth * 0.028))) * (low ? 1 : print()));
    const wide = () => spans.some((x) => x.scrollWidth > x.clientWidth + 1);
    ui.answers.classList.remove("wrap"); do { ui.answers.style.fontSize = px + "px"; } while (wide() && --px > 17);
    ui.answers.classList.toggle("wrap", wide());
  }
  /* The picture is as big as on the question card, where the window allows it: a long number line lies above the work, anything
     else stands beside it, whichever keeps it bigger. */
  let zoomFor = "", want = 1;
  function fitPic(low, tall) {
    root.classList.remove("pictop", "picwide"); ui.pic.style.cssText = ""; ui.picin.style.zoom = "";
    if (ui.pic.hidden) return;
    if (ui.pic.classList.contains("read")) {
      for (let z = 1.15; z >= (tall && q.story ? 0.7 : 0.9); z -= 0.05) { ui.picin.style.zoom = z; if (ui.pic.scrollHeight <= ui.pic.clientHeight + 1) break; }
      ui.moreNow(); return;
    }
    ui.more.hidden = true;
    const own = ui.picin.querySelector("svg,img,table"), key = window.innerWidth + "x" + window.innerHeight;
    if (own && zoomFor !== key) {
      zoomFor = key; const twin = o.mode === "card" && $("qBody").querySelector("svg,img,table"), r = twin && twin.getBoundingClientRect(), m = own.getBoundingClientRect();
      want = (r && r.width && m.width ? r.width / m.width : 1) * (q.pics ? 1.5 : 1);       // things to count may be bigger still
    }
    let extra = 14;                                                   // names beside a drawing reach past its frame
    if (own) { const m = own.getBoundingClientRect(); own.querySelectorAll("text").forEach((t) => { const b = t.getBoundingClientRect(); extra = Math.max(extra, m.left - b.left + 8, b.right - m.right + 8); }); }
    const n = ui.picin.getBoundingClientRect(), M = ui.main.getBoundingClientRect(), padW = padOn && !tall ? ui.pad.offsetWidth + 8 : 0, padH = padOn && !tall ? ui.pad.offsetHeight + 8 : 0;
    const rail = tall ? 0 : ui.rail.offsetWidth + 8, frame = 22, across = M.width - rail, chart = dockNow ? 0.4 : 0.5;
    const z = (w, h) => Math.max(0.1, Math.min(want, (w - frame) / (n.width + 2 * extra), (h - frame) / n.height));
    const topH = tall ? Math.max(M.height * 0.3, Math.min(M.height * 0.45, M.height - 240)) : Math.max(M.height * 0.42, Math.min(M.height * 0.58, M.height - (low ? 122 : 178)));
    const full = z(M.width, topH), wide = !tall && !padW && full > z(across, topH) * 1.04;       // a very long row goes over the tools as well
    const top = wide ? full : z(across - padW, topH), side = tall ? 0 : z(Math.max(padW - 8, across * chart), M.height - padH);
    const topRoom = (across - padW) * (M.height - n.height * top - frame), sideRoom = (across - Math.max(padW, n.width * side + 2 * extra * side + frame + 8)) * M.height;
    const up = tall || top > side * 1.04 || top >= side * 0.96 && topRoom > sideRoom, Z = up ? top : side;
    root.classList.toggle("pictop", up && !tall); root.classList.toggle("picwide", up && wide); ui.picin.style.zoom = Z;
    ui.pic.style.cssText = up ? `height:${Math.ceil(n.height * Z + frame)}px` : `width:${Math.ceil(Math.max(padW - 8, (n.width + 2 * extra) * Z + frame))}px`;
  }
  /** Everything that depends on the size of the window. dock = the open helper chart (math_tools.js), null = none. */
  function layout(dock) {
    if (!o) return;
    if (dock !== undefined) dockNow = dock;
    const vv = window.visualViewport, keys = !!vv && vv.height < window.innerHeight - 140, w = window.innerWidth, h = keys ? vv.height : window.innerHeight;
    root.style.height = h + "px"; root.style.top = keys ? vv.offsetTop + "px" : "";
    const tall = w < 700 || h > w * 1.05;
    root.classList.toggle("tall", tall && !(w > h)); root.classList.toggle("low", h < 480 && w > h); root.classList.toggle("keys", keys);
    root.classList.toggle("over", !!($("remediationModal") && !$("remediationModal").hidden));
    const low = root.classList.contains("low"), up = root.classList.contains("tall");
    document.body.classList.toggle("ws-low", low);
    ui.pad.hidden = !padOn; root.classList.toggle("padding-on", padOn); root.classList.toggle("ws-docked", !!dockNow); root.classList.remove("nofoot");
    fitTitle(); fitChoices();
    // upright, the steps take the room they need, up to half the window, and a word problem above gets smaller instead
    ui.area.style.setProperty("--need", up && !ui.steps.hidden ? Math.min(ui.steps.scrollHeight + 6, h * 0.45) + 90 + "px" : "0px");
    ui.area.style.marginRight = "";
    fitPic(low, up);
    // upright, the answers stay up beside the number keys as long as there is room to work; else a button leads back to them
    if (padOn && up && (ui.area.clientHeight < 200 || ui.main.scrollHeight > ui.main.clientHeight + 1)) { root.classList.add("nofoot"); fitPic(low, up); }
    if (dockNow) {
      const m = ui.area.getBoundingClientRect(), beside = m.width >= 640;
      const wideDock = dockNow.kind === "mult" || dockNow.kind === "numline" || dockNow.kind === "fracbars" || dockNow.kind === "clock" || dockNow.kind === "coins" || dockNow.kind === "array" || dockNow.kind === "fraccircles";
      const dw = beside ? Math.min(wideDock ? 470 : 400, m.width * (low ? 0.55 : 0.46)) : m.width;
      if (beside) ui.area.style.marginRight = dw + 8 + "px";
      dockNow.place({ x: m.right - dw, y: m.top, w: dw, h: m.height });
    }
    if (ui.tools) ["hundreds", "mult", "numline", "fracbars", "tenframe", "clock", "coins", "array", "fraccircles"].forEach((id) => {
      if (ui.tools[id]) ui.tools[id].setAttribute("aria-pressed", String(!!(dockNow && dockNow.kind === id)));
    });
    ui.area.style.setProperty("--st", ui.steps.hidden ? "0px" : ui.steps.offsetHeight + 6 + "px");
    view = { w: ui.board.clientWidth, h: ui.board.clientHeight };
    // the sheet is as big as the window on it, or as the work when that reaches further (a turned tablet, a long division)
    let sw = view.w, sh = view.h;
    W.items.forEach((it) => { const b = bounds(it); if (b[2] + 8 > sw) sw = b[2] + 24; if (b[3] + 4 > sh) sh = b[3] + 24; });
    if (typer) sh = Math.max(sh, typer.y + LINE + 4);
    sw = Math.ceil(sw); sh = Math.ceil(sh);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (ui.cw !== sw || ui.ch !== sh || ui.dpr !== dpr) {
      ui.cw = sw; ui.ch = sh; ui.dpr = dpr; ui.canvas.width = sw * dpr; ui.canvas.height = sh * dpr;
      ui.canvas.style.cssText = ui.sheet.style.cssText = `width:${sw}px;height:${sh}px`;
    }
    ui.scroll.hidden = sw <= view.w && sh <= view.h; ui.scroll.classList.toggle("sx", sw > view.w); ui.scroll.classList.toggle("sy", sh > view.h);
    // the speed numbers (?perf=1) lie at the foot of the work, away from every button
    const p = document.documentElement.style, a = ui.area.getBoundingClientRect(); p.setProperty("--ws-px", a.left + 8 + "px"); p.setProperty("--ws-pb", window.innerHeight - a.bottom + 8 + "px");
    if (ui.syncRailMore) ui.syncRailMore();
    paint();
  }
  /** Bring the place being typed in into sight. */
  function reveal() {
    const x = typer ? typer.box : ui.grid && ui.grid.querySelector(".on"); if (!x) return;
    const r = x.getBoundingClientRect(), b = ui.board.getBoundingClientRect(), dx = r.right > b.right ? r.right - b.right + 12 : r.left < b.left ? r.left - b.left - 12 : 0, dy = r.bottom > b.bottom ? r.bottom - b.bottom + 12 : r.top < b.top ? r.top - b.top - 12 : 0;
    if (dx || dy) ui.board.scrollBy(dx, dy);
  }

  /* ---------- Called by whiteboard.js ---------- */
  const Workspace = {};
  Workspace.show = function (board, question, opts) {
    const fresh = !kept.has(question);
    q = question; o = opts; root = board;
    if (!ui) build();
    if (fresh) kept.set(q, { items: [], old: [], undone: [], sel: -1, crossed: [], tool: q.pics || touching ? "pen" : "type", from: Q.shownMs() + (o.mode === "world" ? Q.rushWait() * 1000 : 0) });
    W = kept.get(q); at = null; typer = null; stroke = null; wordSwipe = null; wordCursor = -1; padOn = false; crossing = false; latched = false; part = scanOn = ""; mine = false; ui.sig = ""; zoomFor = ""; ui.menu.hidden = true; ui.next.hidden = true; fingers.clear(); dockNow = null;
    fillQuestion(); draw(); ui.board.scrollTo(0, 0);
    const wait = W.from - Q.shownMs(); if (wait > 0) setTimeout(sync, wait + 20);
    root.focus({ preventScroll: true });
  };
  Workspace.hide = function () { if (stroke) endStroke(); clearSpeakingSent(); wordSwipe = null; wordCursor = -1; endTyping(); endScan(); o = null; document.body.classList.remove("ws-low"); ui.picin.innerHTML = ui.eqin.innerHTML = ui.answers.innerHTML = ""; };
  Workspace.layout = (dock) => layout(dock || null);
  Workspace.getHighlightColors = () => HILITES.map(([name, rgba, dot]) => ({ name, rgba, dot }));
  Workspace.getItems = () => (W ? W.items.slice() : []);
  Workspace.splitSentences = splitPassageSentences;
  Workspace.isSpellingQuestion = isSpellingQuestion;
  /** Every key while the page is open. What is not used here keeps its normal meaning (Enter on a button, typing in the box). */
  Workspace.key = function (e) {
    if (e.isComposing) return;
    const k0 = e.key;
    if (scanning() && (k0 === " " || k0 === "Enter")) { e.preventDefault(); const x = root.querySelector(".scan-focus"); if (x && !e.repeat) { SD.Access.stopScan(); press(x); } else rescan(); return; }
    const k = e.key, f = document.activeElement, btn = f && f.closest && f.closest("button"), used = () => e.preventDefault();
    if (e.ctrlKey || e.metaKey) { if (/z/i.test(k) && !e.shiftKey) { used(); step(W.old, W.undone); } else if (/[zy]/i.test(k)) { used(); step(W.undone, W.old); } return; }
    if (k === "Escape") {
      used();
      if (!ui.menu.hidden) { ui.menu.hidden = true; ui.tools.grid.focus({ preventScroll: true }); } else if (latched) endStroke(); else if (typer || at) { endTyping(); at = null; draw(); root.focus({ preventScroll: true }); } else o.close();
      return;
    }
    if (k === "Tab") {
      const list = Array.from(root.querySelectorAll("button,input,[tabindex='0']")).concat(dockNow ? Array.from($("mathToolsDock").querySelectorAll("button")) : []).filter((x) => !x.disabled && x.getClientRects().length), i = list.indexOf(f), n = list.length;
      used(); if (typer) endTyping(); if (at) { at = null; const g = f; draw(); if (g && !g.isConnected) { const y = root.querySelectorAll("button:not(:disabled)"); (e.shiftKey ? ui.tools.grid : ui.answers.querySelector("button:not(:disabled)") || y[0]).focus({ preventScroll: true }); return; } }
      const to = list[(i + (e.shiftKey ? (i < 0 ? n : n - 1) : 1)) % n]; if (to) (to.isConnected ? to : ui.back).focus({ preventScroll: true }); return;
    }
    if (typer && f === typer.box) { if (typerKey(k)) used(); return; }
    if (at && (!btn || /^[0-9.]$/.test(k))) { const m = { c: "carry", C: "carry", "-": "−" }[k] || k; if (k.length === 1 || /^(Arrow|Enter|Backspace)/.test(k)) { used(); gridKey(m); } return; }
    if (f && f.classList.contains("ws-grid") && k === "Enter") { used(); const g = W.items[+f.dataset.i]; goCell(+f.dataset.i, 1, g.op === "÷" ? 1 : 6); return; }
    if (f && f.classList.contains("ws-sent") && (k === "Enter" || k === " ") && !(W && (W.tool === "highlight" || W.tool === "erase"))) {
      used(); speakSentenceEl(f); return;
    }
    if (W && W.tool === "highlight" && f === ui.pic && (k === "ArrowRight" || k === "ArrowLeft" || k === "Enter" || k === " ")) {
      ensureWordTokens();
      const tokens = Array.from(root.querySelectorAll(".ws-hw"));
      if (tokens.length) {
        used();
        if (k === "ArrowRight") { wordCursor = (wordCursor + 1) % tokens.length; syncWordHighlights(); }
        else if (k === "ArrowLeft") { wordCursor = (wordCursor <= 0 ? tokens.length : wordCursor) - 1; syncWordHighlights(); }
        else {
          if (wordCursor < 0) wordCursor = 0;
          const sp = tokens[wordCursor], id = sp && sp.dataset.hw;
          if (id) {
            const hi = HILITES[hiInk], cur = W.items.find((it) => it.t === "wordhi" && it.id === id);
            const next = W.items.filter((it) => !(it.t === "wordhi" && it.id === id));
            if (!(cur && cur.col === hi[1])) next.push({ t: "wordhi", id, col: hi[1], name: hi[0] });
            set(next);
          }
        }
        return;
      }
    }
    if (btn && btn.classList.contains("ws-ans") && (k === "Delete" || k === "Backspace")) { used(); btn._cross(); return; }
    if (btn && (k === "Enter" || k === " ")) { if (e.repeat) used(); return; }
    // just start typing: a box opens by itself
    if (words() && k.length === 1 && k !== " " && !(f && f.tagName === "INPUT")) { typeFree(); }
  };
  SD.Workspace = Workspace;
})(window.SD = window.SD || {});
