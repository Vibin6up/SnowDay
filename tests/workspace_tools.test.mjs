/* M9 Track 4: Reading Highlighter Pen (L-34) & Workspace Kit Set 2 Manipulatives (L-15, L-33).
   Tests MathTools Set 2 APIs (Interactive Number Line, Fraction Bars, Ten-Frame Winter Counters),
   Workspace Reading Highlighter (canvas strokes, clue-word highlights, Undo/Redo/Clear/Eraser),
   D60 zero-grade-level compliance, reduceMotion CSS guards, and 100% backward compatibility. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { ROOT, loadGame } from "./lib/game.mjs";

const GRADE_LEAK = /\bgrade\b|\blevel\b|\b[1-5]\.(NS|CA|G|M|DA|RC|RF)/i;

/** Lightweight DOM element tree sufficient to mount workspace.js & math_tools.js in Node without a browser. */
function makeMiniDom() {
  const byId = new Map();
  let activeElement = null;

  class ClassList {
    constructor(el) { this._el = el; this._set = new Set(); }
    add(...cs) { cs.forEach((c) => c && this._set.add(c)); this._sync(); }
    remove(...cs) { cs.forEach((c) => this._set.delete(c)); this._sync(); }
    toggle(c, force) {
      const has = this._set.has(c);
      const next = force === undefined ? !has : !!force;
      if (next) this._set.add(c); else this._set.delete(c);
      this._sync();
      return next;
    }
    contains(c) { return this._set.has(c); }
    _load(str) { this._set = new Set(String(str || "").split(/\s+/).filter(Boolean)); }
    _sync() { this._el._className = [...this._set].join(" "); }
  }

  class TextNode {
    constructor(text) { this.nodeType = 3; this.nodeValue = String(text); this.parentNode = null; }
    get textContent() { return this.nodeValue; }
    set textContent(v) { this.nodeValue = String(v); }
  }

  class Fragment {
    constructor() { this.nodeType = 11; this.childNodes = []; }
    appendChild(n) { this.childNodes.push(n); return n; }
  }

  class Elem {
    constructor(tag) {
      this.nodeType = 1;
      this.tagName = String(tag || "div").toUpperCase();
      this.children = [];
      this.childNodes = [];
      this.parentNode = null;
      this.attributes = {};
      this.dataset = {};
      this.style = { cssText: "", setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k] || ""; } };
      this.hidden = false;
      this.disabled = false;
      this.tabIndex = -1;
      this._className = "";
      this.classList = new ClassList(this);
      this._listeners = {};
      this._id = "";
      this._rawHtml = "";
      this.value = "";
      this.selectionStart = 0;
      this.selectionEnd = 0;
      this.clientWidth = 800;
      this.clientHeight = 500;
      this.offsetWidth = 800;
      this.offsetHeight = 500;
      this.scrollWidth = 100;
      this.scrollHeight = 100;
      this.scrollTop = 0;
      this.width = 800;
      this.height = 500;
    }
    get id() { return this._id; }
    set id(v) {
      if (this._id && byId.get(this._id) === this) byId.delete(this._id);
      this._id = String(v || "");
      if (this._id) byId.set(this._id, this);
    }
    get className() { return this._className; }
    set className(v) { this._className = String(v || ""); this.classList._load(this._className); }
    get isConnected() { return true; }
    get childElementCount() { return this.children.length; }
    get firstChild() { return this.childNodes[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get textContent() {
      if (this.childNodes.length) return this.childNodes.map((n) => n.textContent).join("");
      return this._rawHtml.replace(/<[^>]*>/g, "");
    }
    set textContent(v) {
      this._clearChildren();
      this._rawHtml = "";
      const s = String(v == null ? "" : v);
      if (s) this.appendChild(new TextNode(s));
    }
    get innerHTML() {
      if (this._rawHtml && !this.childNodes.length) return this._rawHtml;
      return this.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : n.outerHTML)).join("");
    }
    set innerHTML(html) {
      this._clearChildren();
      this._rawHtml = String(html == null ? "" : html);
      parseHtmlInto(this, this._rawHtml);
    }
    get outerHTML() {
      const tag = this.tagName.toLowerCase();
      const attrs = [];
      if (this._id) attrs.push(`id="${this._id}"`);
      if (this._className) attrs.push(`class="${this._className}"`);
      for (const [k, v] of Object.entries(this.attributes)) attrs.push(`${k}="${v}"`);
      return `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>${this.innerHTML}</${tag}>`;
    }
    _clearChildren() {
      this.childNodes.forEach((c) => { c.parentNode = null; });
      this.childNodes = [];
      this.children = [];
    }
    appendChild(node) {
      if (node && node.nodeType === 11) {
        node.childNodes.slice().forEach((c) => this.appendChild(c));
        return node;
      }
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      this.childNodes.push(node);
      if (node.nodeType === 1) this.children.push(node);
      return node;
    }
    prepend(node) {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      this.childNodes.unshift(node);
      if (node.nodeType === 1) this.children.unshift(node);
      return node;
    }
    removeChild(node) {
      const i = this.childNodes.indexOf(node);
      if (i >= 0) this.childNodes.splice(i, 1);
      const j = this.children.indexOf(node);
      if (j >= 0) this.children.splice(j, 1);
      node.parentNode = null;
      return node;
    }
    replaceChild(newNode, oldNode) {
      const i = this.childNodes.indexOf(oldNode);
      if (i < 0) return oldNode;
      const list = newNode.nodeType === 11 ? newNode.childNodes.slice() : [newNode];
      list.forEach((n) => { n.parentNode = this; });
      oldNode.parentNode = null;
      this.childNodes.splice(i, 1, ...list);
      this.children = this.childNodes.filter((n) => n.nodeType === 1);
      return oldNode;
    }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    setAttribute(k, v) {
      const s = String(v);
      if (k === "id") { this.id = s; return; }
      if (k === "class") { this.className = s; return; }
      if (k === "hidden") { this.hidden = true; return; }
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = s;
      }
      this.attributes[k] = s;
    }
    getAttribute(k) {
      if (k === "id") return this._id || null;
      if (k === "class") return this._className || null;
      return k in this.attributes ? this.attributes[k] : null;
    }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    removeEventListener(type, fn) { if (this._listeners[type]) this._listeners[type] = this._listeners[type].filter((x) => x !== fn); }
    dispatch(type, evt = {}) {
      const e = Object.assign({ type, target: this, button: 0, pointerId: 1, pointerType: "mouse", clientX: 50, clientY: 50, preventDefault() {}, stopPropagation() {} }, evt);
      const run = (node) => {
        if (!node) return;
        (node._listeners[type] || []).forEach((fn) => fn(e));
        if (type === "click" && typeof node.onclick === "function") node.onclick(e);
      };
      let cur = this;
      while (cur) { run(cur); cur = cur.parentNode; }
    }
    click() { this.dispatch("click", { isTrusted: false }); }
    focus() { activeElement = this; }
    blur() { if (activeElement === this) activeElement = null; }
    scrollTo() {}
    scrollBy() {}
    setPointerCapture() {}
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
    getBoundingClientRect() { return { left: 0, top: 0, right: this.clientWidth, bottom: this.clientHeight, width: this.clientWidth, height: this.clientHeight }; }
    getClientRects() { return this.hidden ? [] : [this.getBoundingClientRect()]; }
    contains(node) {
      let cur = node;
      while (cur) { if (cur === this) return true; cur = cur.parentNode; }
      return false;
    }
    closest(sel) {
      let cur = this;
      while (cur && cur.nodeType === 1) { if (matches(cur, sel)) return cur; cur = cur.parentNode; }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (matches(c, sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    getContext() {
      const ops = [];
      this._ctxOps = ops;
      return {
        strokeStyle: "", fillStyle: "", lineWidth: 1, lineCap: "", lineJoin: "", font: "",
        setTransform() {}, clearRect() { ops.push({ op: "clear" }); },
        beginPath() { ops.push({ op: "begin" }); },
        moveTo(x, y) { ops.push({ op: "move", x, y }); },
        lineTo(x, y) { ops.push({ op: "line", x, y }); },
        quadraticCurveTo(cx, cy, x, y) { ops.push({ op: "quad", cx, cy, x, y }); },
        arc(x, y, r) { ops.push({ op: "arc", x, y, r }); },
        fill() { ops.push({ op: "fill", style: this.fillStyle, w: this.lineWidth }); },
        stroke() { ops.push({ op: "stroke", style: this.strokeStyle, w: this.lineWidth }); },
        measureText(s) { return { width: String(s || "").length * 14 }; }
      };
    }
  }

  function matchesOne(el, part) {
    part = part.trim();
    if (!part) return false;
    let rest = part;
    const tagM = /^[a-zA-Z0-9]+/.exec(rest);
    if (tagM) {
      if (el.tagName !== tagM[0].toUpperCase()) return false;
      rest = rest.slice(tagM[0].length);
    }
    const idM = /#([A-Za-z0-9_-]+)/.exec(rest);
    if (idM) {
      if (el.id !== idM[1]) return false;
      rest = rest.replace(idM[0], "");
    }
    for (const m of rest.matchAll(/\.([A-Za-z0-9_-]+)/g)) {
      if (!el.classList.contains(m[1])) return false;
    }
    for (const m of rest.matchAll(/\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)) {
      const attr = m[1], val = m[2] ?? m[3] ?? m[4];
      const has = attr === "hidden" ? el.hidden : (attr in el.attributes || (attr.startsWith("data-") && attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()) in el.dataset));
      if (!has) return false;
      if (val !== undefined) {
        const got = el.getAttribute(attr) ?? (attr.startsWith("data-") ? el.dataset[attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] : undefined);
        if (String(got) !== val) return false;
      }
    }
    return true;
  }
  const matches = (el, sel) => sel.split(",").some((s) => matchesOne(el, s));

  function parseHtmlInto(parent, html) {
    const stack = [parent];
    const rx = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)([^>]*?)(\/?)>|([^<]+)/g;
    const VOID = new Set(["input", "br", "hr", "img", "meta", "link"]);
    let m;
    while ((m = rx.exec(html))) {
      const top = stack[stack.length - 1];
      if (m[1]) {
        if (stack.length > 1) stack.pop();
      } else if (m[2]) {
        const el = new Elem(m[2]);
        const attrStr = m[3] || "";
        for (const a of attrStr.matchAll(/([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
          const k = a[1], v = a[2] ?? a[3] ?? a[4] ?? "";
          el.setAttribute(k, v);
        }
        top.appendChild(el);
        if (!m[4] && !VOID.has(m[2].toLowerCase())) stack.push(el);
      } else if (m[5]) {
        top.appendChild(new TextNode(m[5]));
      }
    }
  }

  const head = new Elem("head");
  const body = new Elem("body");
  const documentElement = new Elem("html");
  documentElement.appendChild(head);
  documentElement.appendChild(body);
  const document = {
    head, body, documentElement,
    get activeElement() { return activeElement; },
    createElement: (tag) => new Elem(tag),
    createTextNode: (t) => new TextNode(t),
    createDocumentFragment: () => new Fragment(),
    getElementById: (id) => byId.get(id) || null,
    querySelector: (sel) => documentElement.querySelector(sel),
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
    addEventListener() {}, removeEventListener() {},
    fonts: { load: () => Promise.resolve() }
  };

  // Mount the host elements expected by workspace.js & math_tools.js
  const ids = ["mathBoard", "mathToolsDock", "qCard", "qCount", "qAnswers", "qBody", "qFeed", "qNext", "qHear", "qTools", "banner", "bannerTools", "hud"];
  ids.forEach((id) => {
    const e = new Elem("div");
    e.id = id;
    e.hidden = id === "mathBoard" || id === "mathToolsDock" || id === "qNext";
    body.appendChild(e);
  });

  return { document, Elem };
}

/** Boot real js/core/math_tools.js and js/core/workspace/workspace.js against our mini DOM. */
function bootToolsEnv() {
  const { document } = makeMiniDom();
  const announcements = [];
  const win = {
    console, performance: { now: () => 1000 }, document,
    navigator: { userAgent: "Mozilla/5.0" },
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "1" }),
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setTimeout: () => 1, clearTimeout() {},
    addEventListener() {}, removeEventListener() {},
    MutationObserver: class { observe() {} disconnect() {} },
    SD: {
      save: { player: { grade: 3, mathScaffold: {} }, settings: {}, persist() {} },
      A: { on: true, unlock() {}, say() {}, sfx: { tap() {}, bump() {}, chime() {} } },
      Q: { shownMs: () => 1000, rushWait: () => 0, choiceSay: (a) => a.text || "", isOpen: () => true, realSkills: () => [] },
      Vis: { frac: (n, d) => `${n}/${d}` },
      Access: { current: () => ({ switchScan: 0 }), is: () => false, announce: (m) => announcements.push(m), onChange: () => () => {} },
      UI: { toast() {} },
      Whiteboard: {
        isOpen: () => true,
        mode: () => "card",
        positionBoard: () => {
          if (win.SD.Workspace && win.SD.MathTools) win.SD.Workspace.layout(win.SD.MathTools.dock());
          return true;
        }
      }
    }
  };
  win.window = win.self = win.globalThis = win;
  const ctx = vm.createContext(win);
  for (const f of ["js/core/math_tools.js", "js/core/workspace/workspace.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  }
  return { SD: ctx.SD, document, announcements };
}

test("Set 2 manipulatives: Interactive Number Line supports addition, subtraction, skip counting, undo & bounds", () => {
  const { SD, document, announcements } = bootToolsEnv();
  const MT = SD.MathTools;

  assert.equal(MT.open("numline"), true);
  assert.equal(MT.isOpen("numline"), true);
  assert.equal(MT.isOpen("numberLine"), true);

  // Set range 0..20, start at 4, hop +5 then +5 (skip counting / addition)
  MT.setNumberLine({ min: 0, max: 20, step: 5, start: 4, hops: [] });
  assert.equal(MT.hopNumberLine(5), true);
  assert.equal(MT.hopNumberLine(5), true);
  let st = MT.getNumberLineState();
  assert.equal(st.start, 4);
  assert.equal(st.current, 14);
  assert.equal(st.hops.length, 2);
  assert.equal(st.equation, "4 + 5 + 5 = 14");

  // Subtraction hop -3 -> 11
  assert.equal(MT.hopNumberLine(-3), true);
  st = MT.getNumberLineState();
  assert.equal(st.current, 11);
  assert.equal(st.equation, "4 + 5 + 5 − 3 = 11");

  // Out-of-bounds hop rejected gracefully
  assert.equal(MT.hopNumberLine(15), false);
  assert.equal(MT.getNumberLineState().current, 11);

  // Rendered SVG contains hop arcs and step labels (+5, −3)
  const nlEl = document.getElementById("mtNumLine");
  assert.ok(nlEl.innerHTML.includes("<path "), "renders hop arc paths");
  assert.ok(nlEl.innerHTML.includes("+5") && nlEl.innerHTML.includes("−3"), "renders step labels");
  assert.equal(GRADE_LEAK.test(nlEl.textContent), false, "zero visible grade strings in Number Line");

  // Undo & Reset
  MT.undoNumberLineHop();
  assert.equal(MT.getNumberLineState().current, 14);
  MT.resetNumberLine();
  assert.equal(MT.getNumberLineState().start, null);
  assert.equal(MT.getNumberLineState().hops.length, 0);
  assert.ok(announcements.length > 0, "announces polite ARIA updates");
});

test("Set 2 manipulatives: Fraction Bars support 1, 1/2, 1/3, 1/4, 1/6, 1/8 snapping, exact comparison & overflow guard", () => {
  const { SD, document } = bootToolsEnv();
  const MT = SD.MathTools;

  assert.equal(MT.open("fracbars"), true);
  assert.equal(MT.isOpen("fractionBars"), true);

  let st = MT.getFractionBarsState();
  assert.deepEqual(Array.from(st.denoms), [1, 2, 3, 4, 6, 8]);

  // Row 1: 1/4 + 1/4 (= 2/4 = 1/2), Row 2: 1/2
  assert.equal(MT.addFractionTile(4, 0), true);
  assert.equal(MT.addFractionTile(4, 0), true);
  assert.equal(MT.addFractionTile(2, 1), true);
  st = MT.getFractionBarsState();
  assert.equal(st.relation, "=");
  assert.equal(st.sums[0].num, 1);
  assert.equal(st.sums[0].den, 2);
  assert.ok(st.sums[0].label.includes("2/4 = 1/2"), `expected equivalence readout, got ${st.sums[0].label}`);

  // Add 1/6 + 1/8 to Row 2 -> 1/2 + 1/6 + 1/8 = 19/24 > 1/2
  assert.equal(MT.addFractionTile(6, 1), true);
  assert.equal(MT.addFractionTile(8, 1), true);
  st = MT.getFractionBarsState();
  assert.equal(st.relation, "<");
  assert.equal(st.sums[1].num, 19);
  assert.equal(st.sums[1].den, 24);

  // Overflow guard: 1/3 (8/24) won't fit on top of 19/24
  assert.equal(MT.addFractionTile(3, 1), false);

  // Remove tile & Clear
  assert.equal(MT.removeFractionTile(1, 2), true);
  assert.equal(MT.getFractionBarsState().sums[1].label, "2/3");
  const fbEl = document.getElementById("mtFracBars");
  assert.ok(fbEl.querySelectorAll(".fb-add").length === 6, "all 6 unit fraction buttons rendered");
  assert.equal(GRADE_LEAK.test(fbEl.textContent), false, "zero visible grade strings in Fraction Bars");

  MT.clearFractionBars();
  assert.equal(MT.getFractionBarsState().sums[0].num, 0);
  assert.equal(MT.getFractionBarsState().sums[1].num, 0);
});

test("Set 2 manipulatives: Ten-Frame Winter Counters support 2x5 clickable snowflake grid, two colors & 20-mode", () => {
  const { SD, document } = bootToolsEnv();
  const MT = SD.MathTools;

  assert.equal(MT.open("tenframe"), true);
  assert.equal(MT.isOpen("tenFrame"), true);

  const tfEl = document.getElementById("mtTenFrame");
  assert.equal(tfEl.querySelectorAll(".tf-cell").length, 10, "single ten-frame has 2x5 = 10 cells");

  assert.equal(MT.toggleTenFrameCell(0, "blue"), true);
  assert.equal(MT.toggleTenFrameCell(1, "blue"), true);
  assert.equal(MT.toggleTenFrameCell(5, "gold"), true);
  let st = MT.getTenFrameState();
  assert.equal(st.blue, 2);
  assert.equal(st.gold, 1);
  assert.equal(st.total, 3);
  assert.equal(st.toTen, 7);
  assert.ok(st.summary.includes("2 blue + 1 gold = 3"));

  // Toggle cell 0 off
  assert.equal(MT.toggleTenFrameCell(0), false);
  assert.equal(MT.getTenFrameState().total, 2);

  // Double ten-frame (20 slots)
  MT.setTenFrameMode(2);
  assert.equal(tfEl.querySelectorAll(".tf-cell").length, 20, "double ten-frame has 20 cells");
  MT.setTenFrameCount(10, 4);
  st = MT.getTenFrameState();
  assert.equal(st.total, 14);
  assert.equal(st.toTen, 6);
  assert.equal(GRADE_LEAK.test(tfEl.textContent), false, "zero visible grade strings in Ten-Frame");

  MT.clearTenFrame();
  assert.equal(MT.getTenFrameState().total, 0);
});

test("Reading Highlighter (L-34): warm-yellow/soft-mint/coral strokes, clue-word highlights, Undo/Redo/Clear/Eraser & D60", () => {
  const { SD, document } = bootToolsEnv();
  const board = document.getElementById("mathBoard");
  const q = {
    subject: "ela",
    title: "Which word is a clue in the story?",
    body: "<p>Maya packed three warm mittens before sledding down the snowy hill.</p>",
    answers: [{ text: "three", correct: true }, { text: "boat", correct: false }]
  };

  SD.Workspace.show(board, q, { mode: "card", list: q.answers, close() {} });

  // Before highlighter is activated, reading passage DOM is untouched (no .ws-hw spans)
  assert.equal(board.querySelectorAll(".ws-hw").length, 0);

  // Verify 3 translucent highlighter colors: Yellow, Mint, Coral
  const colors = Array.from(SD.Workspace.getHighlightColors());
  assert.deepEqual(colors.map((c) => c.name), ["Yellow", "Mint", "Coral"]);
  colors.forEach((c) => assert.ok(/^rgba\([^)]+,\s*0\.\d+\)$/.test(c.rgba), `translucent rgba: ${c.rgba}`));

  // Activate highlighter button
  const hiBtn = board.querySelector('.ws-tool[data-tool="highlight"]');
  assert.ok(hiBtn, "highlight rail button exists");
  assert.equal(hiBtn.getAttribute("aria-label"), "Reading highlighter");
  hiBtn.click();
  assert.equal(hiBtn.getAttribute("aria-pressed"), "true");
  assert.equal(board.classList.contains("hi-mode"), true);

  // Color swatch bar appears with 3 swatches
  const hiBar = board.querySelector(".ws-hi-bar");
  assert.equal(hiBar.hidden, false);
  const swatches = hiBar.querySelectorAll(".ws-hi-swatch");
  assert.equal(swatches.length, 3);
  assert.equal(swatches[0].getAttribute("aria-pressed"), "true");

  // Switch to Mint swatch
  swatches[1].click();
  assert.equal(swatches[1].getAttribute("aria-pressed"), "true");
  assert.equal(board.querySelector('.ws-tool[data-tool="ink"]').querySelector("span").textContent, "Mint");

  // Highlight a clue word in the reading passage
  const words = board.querySelector(".ws-picin").querySelectorAll(".ws-hw");
  assert.ok(words.length >= 6, "reading passage words tokenized lazily");
  const clueWord = words.find((w) => w.textContent === "three");
  assert.ok(clueWord, "found clue word 'three'");
  clueWord.dispatch("pointerdown", { button: 0 });
  board.dispatch("pointerup", { button: 0 });
  assert.equal(clueWord.classList.contains("is-hi"), true);
  assert.equal(SD.Workspace.getItems().filter((it) => it.t === "wordhi").length, 1);

  // Draw a translucent highlighter stroke on the canvas board
  const wsBoard = board.querySelector(".ws-board");
  wsBoard.dispatch("pointerdown", { clientX: 40, clientY: 60 });
  wsBoard.dispatch("pointermove", { clientX: 120, clientY: 60 });
  wsBoard.dispatch("pointerup", { clientX: 120, clientY: 60 });
  const hiStrokes = SD.Workspace.getItems().filter((it) => it.t === "hi");
  assert.equal(hiStrokes.length, 1);
  assert.equal(hiStrokes[0].name, "Mint");
  assert.equal(hiStrokes[0].w, 22);

  // Undo removes stroke, keeps word highlight; Undo again removes word highlight; Redo brings it back
  board.querySelector('.ws-tool[data-tool="undo"]').click();
  assert.equal(SD.Workspace.getItems().length, 1);
  assert.equal(clueWord.classList.contains("is-hi"), true);
  board.querySelector('.ws-tool[data-tool="undo"]').click();
  assert.equal(SD.Workspace.getItems().length, 0);
  assert.equal(clueWord.classList.contains("is-hi"), false);
  board.querySelector('.ws-tool[data-tool="redo"]').click();
  board.querySelector('.ws-tool[data-tool="redo"]').click();
  assert.equal(SD.Workspace.getItems().length, 2);

  // Eraser rubs out the highlighter stroke on the canvas
  board.querySelector('.ws-tool[data-tool="erase"]').click();
  wsBoard.dispatch("pointerdown", { clientX: 80, clientY: 60 });
  wsBoard.dispatch("pointerup", { clientX: 80, clientY: 60 });
  assert.equal(SD.Workspace.getItems().filter((it) => it.t === "hi").length, 0);
  assert.equal(SD.Workspace.getItems().filter((it) => it.t === "wordhi").length, 1);

  // Clear wipes all items and Undo restores them
  board.querySelector('.ws-tool[data-tool="clear"]').click();
  assert.equal(SD.Workspace.getItems().length, 0);
  board.querySelector('.ws-tool[data-tool="undo"]').click();
  assert.equal(SD.Workspace.getItems().length, 1);

  // Set 2 manipulatives are hidden on ELA questions, shown on Math questions
  assert.equal(board.querySelector('.ws-tool[data-tool="numline"]').hidden, true);
  assert.equal(board.querySelector('.ws-tool[data-tool="fracbars"]').hidden, true);
  assert.equal(board.querySelector('.ws-tool[data-tool="tenframe"]').hidden, true);

  const mathQ = {
    subject: "math",
    title: "What is 1/2 + 1/4?",
    answers: [{ text: "3/4", correct: true }, { text: "2/6", correct: false }]
  };
  SD.Workspace.show(board, mathQ, { mode: "card", list: mathQ.answers, close() {} });
  assert.equal(board.querySelector('.ws-tool[data-tool="numline"]').hidden, false);
  assert.equal(board.querySelector('.ws-tool[data-tool="fracbars"]').hidden, false);
  assert.equal(board.querySelector('.ws-tool[data-tool="tenframe"]').hidden, false);

  // Zero grade strings (D60) anywhere in workspace DOM
  assert.equal(GRADE_LEAK.test(board.textContent), false, "zero visible grade strings in Workspace");
});

test("Backward compatibility, reduceMotion guards, and loadGame smoke check", () => {
  const { SD } = loadGame();
  assert.equal(typeof SD.MathTools.open, "function");
  assert.equal(typeof SD.MathTools.close, "function");
  assert.equal(typeof SD.MathTools.toggle, "function");
  assert.equal(typeof SD.MathTools.toolsForQuestion, "function");
  assert.equal(typeof SD.MathTools.manipulativesForQuestion, "function");

  const mathQ = { subject: "math", skill: "m3_addsub", grade: 3, title: "12 + 9" };
  const elaQ = { subject: "ela", skill: "e3_main", grade: 3, title: "Main idea" };
  // toolsForQuestion remains strictly accommodation charts (hundreds/mult) so card/cocoa APIs never break
  assert.deepEqual(Array.from(SD.MathTools.toolsForQuestion(mathQ)), []);
  assert.deepEqual(Array.from(SD.MathTools.manipulativesForQuestion(mathQ)), ["numline", "fracbars", "tenframe"]);
  assert.deepEqual(Array.from(SD.MathTools.manipulativesForQuestion(elaQ)), []);

  // Verify reduceMotion & high-contrast CSS guards exist in both modules
  const mtSrc = fs.readFileSync(path.join(ROOT, "js/core/math_tools.js"), "utf8");
  const wsSrc = fs.readFileSync(path.join(ROOT, "js/core/workspace/workspace.js"), "utf8");
  assert.ok(mtSrc.includes("prefers-reduced-motion") && mtSrc.includes("a11y-calm") && mtSrc.includes("a11y-contrast"));
  assert.ok(wsSrc.includes("prefers-reduced-motion") && wsSrc.includes("a11y-calm") && wsSrc.includes("a11y-contrast"));
});
