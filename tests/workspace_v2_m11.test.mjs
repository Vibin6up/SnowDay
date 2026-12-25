/* M11 Track: Interactive Math Manipulatives Set 2 (L-33: Geared Clock, Coins & Bills Tray,
   Array/Area Grid, Fraction Circles) + ELA Tap-to-Hear Sentences (L-34). */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { ROOT, loadGame } from "./lib/game.mjs";

const GRADE_LEAK = /\bgrade\b|\blevel\b|\b[1-5]\.(NS|CA|G|M|DA|RC|RF)/i;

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
      let stopped = false;
      const e = Object.assign({
        type, target: this, button: 0, pointerId: 1, pointerType: "mouse", clientX: 50, clientY: 50,
        preventDefault() {},
        stopPropagation() { stopped = true; }
      }, evt);
      const run = (node) => {
        if (!node) return;
        (node._listeners[type] || []).forEach((fn) => fn(e));
        if (type === "click" && typeof node.onclick === "function") node.onclick(e);
      };
      let cur = this;
      while (cur && !stopped) { run(cur); cur = cur.parentNode; }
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
      return {
        strokeStyle: "", fillStyle: "", lineWidth: 1, lineCap: "", lineJoin: "", font: "",
        setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
        quadraticCurveTo() {}, arc() {}, fill() {}, stroke() {},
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

  const ids = ["mathBoard", "mathToolsDock", "qCard", "qCount", "qAnswers", "qBody", "qFeed", "qNext", "qHear", "qTools", "banner", "bannerTools", "hud"];
  ids.forEach((id) => {
    const e = new Elem("div");
    e.id = id;
    e.hidden = id === "mathBoard" || id === "mathToolsDock" || id === "qNext";
    body.appendChild(e);
  });

  return { document, Elem };
}

function bootEnv() {
  const { document } = makeMiniDom();
  const spoken = [];
  const announcements = [];
  let pendingResolve = null;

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
      TTS: {
        speak(text) {
          spoken.push(text);
          return new Promise((resolve) => { pendingResolve = resolve; });
        }
      },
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
  return { SD: ctx.SD, document, spoken, announcements, resolveSpeech: () => { if (pendingResolve) { const r = pendingResolve; pendingResolve = null; r(); } } };
}

test("L-33 Geared Clock: exact geared hour-hand angle, stepping/wrapping, Show Time OFF by default & D60", () => {
  const { SD, document } = bootEnv();
  const MT = SD.MathTools;

  assert.equal(MT.open("clock"), true);
  assert.equal(MT.isOpen("clock"), true);
  assert.equal(MT.isOpen("gearedClock"), true);

  let st = MT.getClockState();
  assert.equal(st.hour, 12);
  assert.equal(st.minute, 0);
  assert.equal(st.showTime, false, "Show Time must be OFF by default");
  assert.equal(st.hourAngle, 0);
  assert.equal(st.minuteAngle, 0);

  // Move to 3:30 via setClock -> hour angle = (3 % 12) * 30 + 30 * 0.5 = 105 deg
  st = MT.setClock(3, 30);
  assert.equal(st.hour, 3);
  assert.equal(st.minute, 30);
  assert.equal(st.hourAngle, 105);
  assert.equal(st.minuteAngle, 180);
  assert.equal(st.timeText, "3:30");

  // While Show Time is OFF, DOM never leaks "3:30"
  const clkEl = document.getElementById("mtClock");
  assert.equal(clkEl.innerHTML.includes("3:30"), false, "digital time hidden when toggle is OFF");
  assert.equal(document.getElementById("mtChip").textContent.includes("3:30"), false, "chip does not leak digital time");

  // Steppable controls: -5m, -1m, +1m, +5m, +1h; single shared header Reset button (no duplicate inside body)
  assert.equal(clkEl.querySelector('[data-clk-step="-5"]') !== null, true);
  assert.equal(clkEl.querySelector('[data-clk-step="-1"]') !== null, true);
  assert.equal(clkEl.querySelector('[data-clk-step="1"]') !== null, true);
  assert.equal(clkEl.querySelector('[data-clk-step="5"]') !== null, true);
  assert.equal(clkEl.querySelector('[data-clk-step="60"]') !== null, true);
  assert.equal(clkEl.querySelector('[data-clk-act="reset"]'), null, "no duplicate Reset button inside Geared Clock body");
  const hdrReset = document.getElementById("mtClearMarksBtn");
  assert.equal(hdrReset.hidden, false);
  assert.equal(hdrReset.textContent, "Reset");
  const dockResetBtns = document.getElementById("mathToolsDock").querySelectorAll("button").filter((b) => !b.hidden && b.textContent.trim() === "Reset");
  assert.equal(dockResetBtns.length, 1, "exactly one Reset button visible on Geared Clock");

  clkEl.querySelector('[data-clk-step="5"]').click();
  clkEl.querySelector('[data-clk-step="1"]').click();
  clkEl.querySelector('[data-clk-step="60"]').click();
  st = MT.getClockState();
  assert.equal(st.hour, 4);
  assert.equal(st.minute, 36);
  assert.equal(st.hourAngle, (4 % 12) * 30 + 36 * 0.5); // 138 deg
  assert.equal(st.minuteAngle, 36 * 6); // 216 deg

  // Wrapping backwards across 12:00
  MT.setClock(12, 2);
  st = MT.stepClock(-5);
  assert.equal(st.hour, 11);
  assert.equal(st.minute, 57);
  assert.equal(st.hourAngle, 11 * 30 + 57 * 0.5);

  // Toggle Show Time ON reveals digital time
  clkEl.querySelector('[data-clk-act="toggle"]').click();
  assert.equal(MT.getClockState().showTime, true);
  assert.equal(clkEl.innerHTML.includes("11:57"), true);
  assert.equal(GRADE_LEAK.test(clkEl.textContent), false, "zero visible grade strings in Geared Clock");

  // Shared header Reset restores 12:00 and hides time again
  hdrReset.click();
  st = MT.getClockState();
  assert.equal(st.hour, 12);
  assert.equal(st.minute, 0);
  assert.equal(st.showTime, false);
});

test("L-33 Coins & Bills Tray: add/remove, integer cents math, Clear, Show Total OFF by default & D60", () => {
  const { SD, document } = bootEnv();
  const MT = SD.MathTools;

  assert.equal(MT.open("coins"), true);
  assert.equal(MT.isOpen("coinTray"), true);

  const cnEl = document.getElementById("mtCoins");
  assert.deepEqual(Array.from(MT.getCoinsState().denoms), [1, 5, 10, 25, 100, 500]);
  assert.equal(MT.getCoinsState().showTotal, false, "Show Total must be OFF by default");

  // Add 1¢, 5¢, 10¢, 25¢, $1, $5 -> 641¢ ($6.41)
  [1, 5, 10, 25, 100, 500].forEach((c) => {
    cnEl.querySelector(`[data-cn-add="${c}"]`).click();
  });
  let st = MT.getCoinsState();
  assert.equal(st.count, 6);
  assert.equal(st.totalCents, 641);
  assert.equal(st.totalFormatted, "$6.41");
  assert.equal(cnEl.innerHTML.includes("$6.41"), false, "total hidden by default");
  assert.equal(document.getElementById("mtChip").textContent.includes("$6.41"), false, "chip does not leak total");

  // Invalid denomination rejected
  assert.equal(MT.addCoin(7), false);

  // Tap mat item to remove (remove index 0 = 1¢ -> $6.40)
  cnEl.querySelector('[data-cn-idx="0"]').click();
  st = MT.getCoinsState();
  assert.equal(st.count, 5);
  assert.equal(st.totalCents, 640);
  assert.equal(st.totalFormatted, "$6.40");

  // Toggle Show Total ON reveals $6.40
  cnEl.querySelector('[data-cn-act="toggle"]').click();
  assert.equal(MT.getCoinsState().showTotal, true);
  assert.equal(cnEl.innerHTML.includes("$6.40"), true);
  assert.equal(GRADE_LEAK.test(cnEl.textContent), false, "zero visible grade strings in Coins & Bills");

  // Shared header Clear empties mat and hides total again (no duplicate Clear inside body)
  assert.equal(cnEl.querySelector('[data-cn-act="clear"]'), null, "no duplicate Clear button inside Coins & Bills body");
  const hdrClear = document.getElementById("mtClearMarksBtn");
  assert.equal(hdrClear.hidden, false);
  assert.equal(hdrClear.textContent, "Clear");
  const dockClearBtns = document.getElementById("mathToolsDock").querySelectorAll("button").filter((b) => !b.hidden && b.textContent.trim() === "Clear");
  assert.equal(dockClearBtns.length, 1, "exactly one Clear button visible on Coins & Bills");
  hdrClear.click();
  st = MT.getCoinsState();
  assert.equal(st.count, 0);
  assert.equal(st.totalCents, 0);
  assert.equal(st.showTotal, false);
});

test("L-33 Array & Area Grid: 10x10 cells, -/+ Rows/Cols, bracket labels, Show Count OFF by default & D60", () => {
  const { SD, document } = bootEnv();
  const MT = SD.MathTools;

  assert.equal(MT.open("array"), true);
  assert.equal(MT.isOpen("areaGrid"), true);

  const arEl = document.getElementById("mtArray");
  assert.equal(arEl.querySelectorAll(".ar-cell").length, 100, "full 10x10 grid rendered");
  assert.equal(MT.getArrayGridState().showCount, false, "Show Count must be OFF by default");

  // Tap cell (4, 6) -> 4x6 array, 24 cells highlighted, count hidden
  arEl.querySelector('[data-ar-r="4"][data-ar-c="6"]').click();
  let st = MT.getArrayGridState();
  assert.equal(st.rows, 4);
  assert.equal(st.cols, 6);
  assert.equal(st.total, 24);
  assert.equal(st.displayText, "4 × 6");
  assert.equal(arEl.querySelectorAll(".ar-cell.is-on").length, 24);
  assert.equal(arEl.innerHTML.includes("= 24"), false, "product hidden when Show Count is OFF");
  assert.equal(arEl.querySelector(".ar-corner").textContent, "4 × 6", "bracket label shows rows × cols");
  assert.equal(arEl.querySelector(".ar-top-bar").textContent, "6", "top bracket shows cols");
  assert.equal(arEl.querySelector(".ar-side-bar").textContent, "4", "side bracket shows rows");

  // -/+ Rows/Cols buttons
  arEl.querySelector('[data-ar-act="r+"]').click();
  arEl.querySelector('[data-ar-act="c-"]').click();
  st = MT.getArrayGridState();
  assert.equal(st.rows, 5);
  assert.equal(st.cols, 5);
  assert.equal(st.total, 25);

  // Clamp bounds [1..10]
  MT.setArrayGrid(99, -3);
  st = MT.getArrayGridState();
  assert.equal(st.rows, 10);
  assert.equal(st.cols, 1);

  // Toggle Show Count ON
  MT.setArrayGrid(3, 7);
  arEl.querySelector('[data-ar-act="toggle"]').click();
  assert.equal(MT.getArrayGridState().displayText, "3 × 7 = 21");
  assert.equal(arEl.innerHTML.includes("3 × 7 = 21"), true);
  assert.equal(GRADE_LEAK.test(arEl.textContent), false, "zero visible grade strings in Array Grid");

  // Single shared header Reset button (no duplicate inside body)
  const arrResetBtns = document.getElementById("mathToolsDock").querySelectorAll("button").filter((b) => !b.hidden && b.textContent.trim() === "Reset");
  assert.equal(arrResetBtns.length, 1, "exactly one Reset button visible on Array Grid");

  // Reset
  MT.resetArrayGrid();
  assert.equal(MT.getArrayGridState().rows, 1);
  assert.equal(MT.getArrayGridState().cols, 1);
  assert.equal(MT.getArrayGridState().showCount, false);
});

test("L-33 Fraction Circles: 2,3,4,6,8,10,12 wedges, keyboard/click toggle, 2-circle equivalence & D60", () => {
  const { SD, document } = bootEnv();
  const MT = SD.MathTools;

  assert.equal(MT.open("fraccircles"), true);
  assert.equal(MT.isOpen("fractionCircles"), true);

  let st = MT.getFractionCirclesState();
  assert.deepEqual(Array.from(st.denoms), [2, 3, 4, 6, 8, 10, 12]);
  assert.equal(st.compare, false);

  const fcEl = document.getElementById("mtFracCircles");
  // Enable 2-circle compare mode
  fcEl.querySelector('[data-fc-act="compare"]').click();
  assert.equal(fcEl.querySelectorAll(".fc-card").length, 2);

  // Circle 1: 2/4, Circle 2: 4/8 -> equivalent!
  MT.setFractionCircleDenom(0, 4);
  MT.setFractionCircleDenom(1, 8);
  fcEl.querySelector('[data-fc-c="0"][data-fc-w="0"]').click();
  fcEl.querySelector('[data-fc-c="0"][data-fc-w="1"]').dispatch("keydown", { key: "Enter" });
  [0, 1, 2, 3].forEach((w) => MT.toggleFractionCircleWedge(1, w));

  st = MT.getFractionCirclesState();
  assert.equal(st.circles[0].valueLabel, "2/4");
  assert.equal(st.circles[0].reducedLabel, "1/2");
  assert.equal(st.circles[1].valueLabel, "4/8");
  assert.equal(st.relation, "=");
  assert.equal(st.equivalent, true);

  // Circle 1: 3/10 vs Circle 2: 4/12 (1/3) -> 3/10 < 4/12
  MT.setFractionCircleDenom(0, 10);
  MT.setFractionCircleShadedCount(0, 3);
  MT.setFractionCircleDenom(1, 12);
  MT.setFractionCircleShadedCount(1, 4);
  st = MT.getFractionCirclesState();
  assert.equal(st.relation, "<");
  assert.equal(st.equivalent, false);

  assert.equal(GRADE_LEAK.test(fcEl.textContent), false, "zero visible grade strings in Fraction Circles");

  // Single shared header Clear button (no duplicate inside body)
  const fcClearBtns = document.getElementById("mathToolsDock").querySelectorAll("button").filter((b) => !b.hidden && b.textContent.trim() === "Clear");
  assert.equal(fcClearBtns.length, 1, "exactly one Clear button visible on Fraction Circles");

  // Clear
  MT.clearFractionCircles();
  st = MT.getFractionCirclesState();
  assert.equal(st.circles[0].num, 0);
  assert.equal(st.circles[1].num, 0);
});

test("L-34 ELA Tap-to-Hear Sentences: splitting, keyboard/tap TTS, spelling guard & highlighter compatibility", async () => {
  const { SD, document, spoken, resolveSpeech } = bootEnv();
  const board = document.getElementById("mathBoard");

  // 1. Sentence splitter (iOS 15.4: no lookbehind in source)
  const wsSrc = fs.readFileSync(path.join(ROOT, "js/core/workspace/workspace.js"), "utf8");
  assert.equal(/\(\?<[=!]/.test(wsSrc), false, "no regex lookbehinds (iOS 15.4 compatibility)");
  assert.deepEqual(
    Array.from(SD.Workspace.splitSentences("Mr. Fox walked outside. It began to snow! Did he smile?")),
    ["Mr. Fox walked outside.", "It began to snow!", "Did he smile?"]
  );

  // 2. Reading passage question wraps sentences as keyboard/touch-focusable button spans
  const readingQ = {
    subject: "ela",
    skill: "e3_mainidea",
    title: "What happened first in the story?",
    body: '<div class="ela-card">Maya packed three warm mittens. She ran outside to sled! Was the snow deep?</div>',
    answers: [{ text: "She packed mittens", correct: true }, { text: "She went swimming", correct: false }]
  };
  SD.Workspace.show(board, readingQ, { mode: "card", list: readingQ.answers, close() {} });

  const sents = board.querySelector(".ws-picin").querySelectorAll(".ws-sent");
  assert.equal(sents.length, 3, "three sentences wrapped");
  sents.forEach((s) => {
    assert.equal(s.getAttribute("role"), "button");
    assert.equal(s.getAttribute("tabindex"), "0");
  });

  // Tap first sentence -> calls SD.TTS.speak and highlights .is-speaking
  sents[0].click();
  assert.deepEqual(spoken, ["Maya packed three warm mittens."]);
  assert.equal(sents[0].classList.contains("is-speaking"), true);
  resolveSpeech();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(sents[0].classList.contains("is-speaking"), false);

  // Keyboard Enter / Space on second sentence
  sents[1].dispatch("keydown", { key: "Enter" });
  assert.equal(spoken[1], "She ran outside to sled!");
  assert.equal(sents[1].classList.contains("is-speaking"), true);
  sents[2].dispatch("keydown", { key: " " });
  assert.equal(spoken[2], "Was the snow deep?");
  assert.equal(sents[1].classList.contains("is-speaking"), false);
  assert.equal(sents[2].classList.contains("is-speaking"), true);

  // 3. M9 Reading Highlighter compatibility: activating highlighter tokenizes .ws-hw INSIDE .ws-sent
  const countBeforeHi = spoken.length;
  board.querySelector('.ws-tool[data-tool="highlight"]').click();
  const hws = board.querySelector(".ws-picin").querySelectorAll(".ws-hw");
  assert.ok(hws.length >= 10, "clue words tokenized inside sentence spans");
  const targetWord = hws.find((w) => w.textContent === "three");
  assert.ok(targetWord);
  targetWord.dispatch("pointerdown", { button: 0 });
  board.dispatch("pointerup", { button: 0 });
  assert.equal(targetWord.classList.contains("is-hi"), true);
  // Click while in highlight mode must NOT call TTS.speak
  sents[0].click();
  assert.equal(spoken.length, countBeforeHi, "highlight mode does not trigger tap-to-hear");

  // Switching back to Pen restores tap-to-hear
  board.querySelector('.ws-tool[data-tool="pen"]').click();
  sents[0].click();
  assert.equal(spoken.length, countBeforeHi + 1);

  // 4. Strict spelling question guard (must NEVER wrap or speak target words)
  const spellingCases = [
    { subject: "ela", skill: "e3_homophones", speakChoices: false, title: "Which word fits?", body: '<div class="ela-card">I can see the sea from the ship today.</div>', answers: [{ text: "sea", correct: true }] },
    { subject: "ela", skill: "e2_vowelteams", speakChoices: false, title: "Pick the letters", body: '<div class="ela-card">Listen closely and pick the missing letters for the boat.</div>', answers: [{ text: "oa", correct: true }] },
    { subject: "ela", skill: "e1_sight", title: "Find the word", body: '<div class="ela-card">Find the matching sight word in this box right here.</div>', answers: [{ text: "the", correct: true }] },
    { subject: "ela", skill: "custom_spell", title: "Spell this word", body: '<div class="ela-card">Listen to the spelling prompt and pick the right choice.</div>', answers: [{ text: "snow", correct: true }] },
    { subject: "ela", skill: "e3_mainidea", isSpelling: true, title: "Read the clue", body: '<div class="ela-card">This item is explicitly marked as a spelling question.</div>', answers: [{ text: "snow", correct: true }] }
  ];
  for (const sq of spellingCases) {
    assert.equal(SD.Workspace.isSpellingQuestion(sq), true, `spelling guard catches ${sq.skill}`);
    SD.Workspace.show(board, sq, { mode: "card", list: sq.answers, close() {} });
    assert.equal(board.querySelectorAll(".ws-sent").length, 0, `no tap-to-hear spans for ${sq.skill}`);
  }

  // Rail buttons: L-33 tools hidden on ELA, shown on Math
  ["clock", "coins", "array", "fraccircles"].forEach((id) => {
    assert.equal(board.querySelector(`.ws-tool[data-tool="${id}"]`).hidden, true);
  });
  const mathQ = { subject: "math", title: "What is 3 × 4?", answers: [{ text: "12", correct: true }, { text: "7", correct: false }] };
  SD.Workspace.show(board, mathQ, { mode: "card", list: mathQ.answers, close() {} });
  ["clock", "coins", "array", "fraccircles"].forEach((id) => {
    assert.equal(board.querySelector(`.ws-tool[data-tool="${id}"]`).hidden, false);
  });
});

test("Backward compatibility & loadGame() smoke check", () => {
  const { SD } = loadGame();
  const mathQ = { subject: "math", skill: "m3_area", grade: 3, title: "3 × 4" };
  const elaQ = { subject: "ela", skill: "e3_mainidea", grade: 3, title: "Main idea" };

  assert.deepEqual(Array.from(SD.MathTools.toolsForQuestion(mathQ)), []);
  assert.deepEqual(Array.from(SD.MathTools.manipulativesForQuestion(mathQ)), ["numline", "fracbars", "tenframe"]);
  assert.deepEqual(Array.from(SD.MathTools.manipulativesV2ForQuestion(mathQ)), ["clock", "coins", "array", "fraccircles"]);
  assert.deepEqual(Array.from(SD.MathTools.allManipulativesForQuestion(mathQ)), ["numline", "fracbars", "tenframe", "clock", "coins", "array", "fraccircles"]);
  assert.deepEqual(Array.from(SD.MathTools.manipulativesV2ForQuestion(elaQ)), []);
});
