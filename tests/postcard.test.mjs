/* Tests for js/core/postcard.js (AAA Winter Postcard Photo Mode — Wave 4 #14).
   Covers closed whitelists, bounds clamping, mock Canvas2D composition order,
   zero network calls invariant, export hygiene, and accessible UI state logic. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const file = new URL("../js/core/postcard.js", import.meta.url);
const source = fs.readFileSync(file, "utf8");

function loadPostcard(extraGlobals = {}) {
  const networkCalls = [];
  const trap = (name) => function () {
    networkCalls.push(name);
    throw new Error(`Network API forbidden in postcard.js: ${name}`);
  };
  const windowObj = Object.assign({ SD: {} }, extraGlobals.window || {});
  const context = {
    window: windowObj,
    fetch: trap("fetch"),
    XMLHttpRequest: trap("XMLHttpRequest"),
    WebSocket: trap("WebSocket"),
    EventSource: trap("EventSource"),
    navigator: { sendBeacon: trap("navigator.sendBeacon") },
    document: extraGlobals.document,
    console
  };
  vm.runInNewContext(source, context, { filename: "js/core/postcard.js" });
  return { PC: windowObj.SD.Postcard, SD: windowObj.SD, networkCalls };
}

function makeMockCanvas(width = 800, height = 600, opts = {}) {
  const ops = [];
  const texts = [];
  let depth = 0;
  let maxDepth = 0;

  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "",
    textBaseline: "",
    save() { depth += 1; if (depth > maxDepth) maxDepth = depth; ops.push(["save"]); },
    restore() { depth -= 1; ops.push(["restore"]); },
    clearRect(x, y, w, h) { ops.push(["clearRect", x, y, w, h]); },
    drawImage(src, x, y, w, h) { ops.push(["drawImage", src && src.id, x, y, w, h]); },
    fillRect(x, y, w, h) { ops.push(["fillRect", x, y, w, h]); },
    beginPath() { ops.push(["beginPath"]); },
    closePath() { ops.push(["closePath"]); },
    moveTo(x, y) { ops.push(["moveTo", x, y]); },
    lineTo(x, y) { ops.push(["lineTo", x, y]); },
    quadraticCurveTo() { ops.push(["quadraticCurveTo"]); },
    bezierCurveTo() { ops.push(["bezierCurveTo"]); },
    arc(x, y, r) { ops.push(["arc", x, y, r]); },
    stroke() { ops.push(["stroke"]); },
    fill() { ops.push(["fill"]); },
    translate(x, y) { ops.push(["translate", x, y]); },
    rotate(a) { ops.push(["rotate", a]); },
    scale(sx, sy) { ops.push(["scale", sx, sy]); },
    fillText(text, x, y) { texts.push(text); ops.push(["fillText", text, x, y]); }
  };

  if (opts.fullApi !== false) {
    ctx.roundRect = function (x, y, w, h, r) { ops.push(["roundRect", x, y, w, h, r]); };
    ctx.setLineDash = function (d) { ops.push(["setLineDash", d]); };
    ctx.measureText = function (t) { return { width: String(t).length * 11 }; };
    ctx.createLinearGradient = function () {
      return { addColorStop() {} };
    };
  }

  const canvas = {
    id: opts.id || "target",
    width,
    height,
    getContext(kind) { return kind === "2d" ? ctx : null; },
    toDataURL(mime, quality) {
      ops.push(["toDataURL", mime, quality]);
      return `data:${mime};base64,AAAA`;
    }
  };

  return { canvas, ctx, ops, texts, getDepth: () => depth, getMaxDepth: () => maxDepth };
}

test("exports frozen closed whitelists on window.SD.Postcard", () => {
  const { PC, networkCalls } = loadPostcard();
  assert.ok(PC && Object.isFrozen(PC));
  assert.deepEqual([...PC.FRAMES], [
    "snow_border", "cocoa_cozy", "aurora_glow", "holiday_pine", "clean_card"
  ]);
  assert.deepEqual([...PC.STAMPS], [
    "snowflake", "star", "mitten", "snowman", "cocoa", "heart", "sparkle", "bell"
  ]);
  assert.deepEqual([...PC.GREETINGS], [
    "Happy Snow Day!", "Stay Cozy!", "Winter Pals!", "Best Fort Ever!"
  ]);
  assert.deepEqual([...PC.POSES], [
    "wave", "jump", "cheer", "cozy", "peace"
  ]);
  assert.ok(Object.isFrozen(PC.FRAMES));
  assert.ok(Object.isFrozen(PC.STAMPS));
  assert.ok(Object.isFrozen(PC.GREETINGS));
  assert.ok(Object.isFrozen(PC.POSES));
  assert.equal(networkCalls.length, 0);
});

test("whitelist validators reject arbitrary text, unknown ids, and prototype keys", () => {
  const { PC } = loadPostcard();

  for (const id of PC.FRAMES) assert.equal(PC.isAllowedFrame(id), true);
  for (const id of PC.STAMPS) assert.equal(PC.isAllowedStamp(id), true);
  for (const g of PC.GREETINGS) assert.equal(PC.isAllowedGreeting(g), true);
  for (const p of PC.POSES) assert.equal(PC.isAllowedPose(p), true);

  const badValues = [
    "", " ", "unknown", "custom_frame", "laser", "dab",
    "Hello World", "Happy Snow Day! ", "happy snow day!",
    "user@example.com", "555-0100", "<script>alert(1)</script>",
    "__proto__", "constructor", "toString", "valueOf",
    null, undefined, 123, {}, [], true
  ];
  for (const bad of badValues) {
    assert.equal(PC.isAllowedFrame(bad), false, `frame should reject ${String(bad)}`);
    assert.equal(PC.isAllowedStamp(bad), false, `stamp should reject ${String(bad)}`);
    assert.equal(PC.isAllowedGreeting(bad), false, `greeting should reject ${String(bad)}`);
    assert.equal(PC.isAllowedPose(bad), false, `pose should reject ${String(bad)}`);
  }
});

test("stampTransform clamps coordinates, scale, and rotation inside card bounds", () => {
  const { PC } = loadPostcard();

  assert.equal(PC.stampTransform({ id: "bogus", x: 100, y: 100 }, 800, 600), null);
  assert.equal(PC.stampTransform({ id: "__proto__", x: 100, y: 100 }, 800, 600), null);
  assert.equal(PC.stampTransform(null, 800, 600), null);

  const topLeft = PC.stampTransform({ id: "snowflake", x: -500, y: -300, scale: 0.1, rotation: 99 }, 800, 600, 24);
  assert.equal(topLeft.scale, 0.5);
  assert.ok(topLeft.x - topLeft.radius >= 24 && topLeft.x >= 0);
  assert.ok(topLeft.y - topLeft.radius >= 24 && topLeft.y >= 0);
  assert.ok(topLeft.rotation >= -Math.PI && topLeft.rotation <= Math.PI);

  const bottomRight = PC.stampTransform({ id: "star", x: 9999, y: 9999, scale: 10, rotation: -Math.PI * 3 }, 800, 600, 30);
  assert.equal(bottomRight.scale, 2.0);
  assert.ok(bottomRight.x + bottomRight.radius <= 800 - 30);
  assert.ok(bottomRight.y + bottomRight.radius <= 600 - 30);
  assert.ok(bottomRight.rotation >= -Math.PI && bottomRight.rotation <= Math.PI);

  const nonFinite = PC.stampTransform({ id: "heart", x: NaN, y: Infinity, scale: NaN, rotation: Infinity }, 800, 600, 20);
  assert.equal(nonFinite.x, 400);
  assert.equal(nonFinite.y, 300);
  assert.equal(nonFinite.scale, 1);
  assert.equal(nonFinite.rotation, 0);

  const tiny = PC.stampTransform({ id: "bell", x: 10, y: 10, scale: 2 }, 40, 30, 12);
  assert.equal(tiny.x, 20);
  assert.equal(tiny.y, 15);
});

test("compose draws layers in exact order, rejects untrusted values, and keeps input immutable", () => {
  const { PC, networkCalls } = loadPostcard();
  const target = makeMockCanvas(800, 600);
  const src = { id: "webgl-frame" };
  const opts = {
    sourceCanvas: src,
    frame: "aurora_glow",
    pose: "cheer",
    greeting: "Winter Pals!",
    stamps: [
      { id: "snowflake", x: -100, y: 50, scale: 1.2, rotation: 0.25 },
      { id: "arbitrary_evil_stamp", x: 200, y: 200 },
      { id: "cocoa", x: 900, y: 700, scale: 0.8, rotation: -0.2 }
    ]
  };
  const snapshot = JSON.stringify({ frame: opts.frame, pose: opts.pose, greeting: opts.greeting, stamps: opts.stamps });

  const result = PC.compose(target.canvas, opts);

  assert.equal(result.ok, true);
  assert.deepEqual([...result.layers], ["source", "frame", "stamps", "greeting"]);
  assert.equal(result.frame, "aurora_glow");
  assert.equal(result.pose, "cheer");
  assert.equal(result.greeting, "Winter Pals!");
  assert.equal(result.stamps.length, 2);
  assert.equal(result.rejected.stamps, 1);
  assert.equal(result.rejected.greeting, false);
  assert.equal(target.getDepth(), 0, "save/restore must stay balanced");
  assert.equal(JSON.stringify({ frame: opts.frame, pose: opts.pose, greeting: opts.greeting, stamps: opts.stamps }), snapshot);

  const drawIdx = target.ops.findIndex((o) => o[0] === "drawImage");
  const frameIdx = target.ops.findIndex((o) => o[0] === "fillRect");
  const stampIdx = target.ops.findIndex((o) => o[0] === "translate");
  const textIdx = target.ops.findIndex((o) => o[0] === "fillText");
  assert.ok(drawIdx >= 0 && frameIdx > drawIdx && stampIdx > frameIdx && textIdx > stampIdx, "layer order: source -> frame -> stamps -> greeting");
  assert.deepEqual(target.texts, ["Winter Pals!"]);
  assert.equal(networkCalls.length, 0);
});

test("compose never renders arbitrary greeting text and caps stamps at MAX_STAMPS", () => {
  const { PC } = loadPostcard();
  const target = makeMockCanvas(640, 480);
  const tooMany = Array.from({ length: PC.MAX_STAMPS + 5 }, (_, i) => ({
    id: PC.STAMPS[i % PC.STAMPS.length],
    x: 100 + i * 10,
    y: 120
  }));

  const res = PC.compose(target.canvas, {
    frame: "nonexistent_frame",
    pose: "secret_pose",
    greeting: "My real name is free text",
    stamps: tooMany
  });

  assert.equal(res.ok, true);
  assert.equal(res.frame, "snow_border");
  assert.equal(res.pose, null);
  assert.equal(res.greeting, null);
  assert.equal(res.rejected.frame, true);
  assert.equal(res.rejected.pose, true);
  assert.equal(res.rejected.greeting, true);
  assert.equal(res.stamps.length, PC.MAX_STAMPS);
  assert.equal(res.rejected.stamps, 5);
  assert.equal(target.texts.length, 0, "no free text may ever hit fillText");
  assert.ok(!res.layers.includes("greeting"));
  assert.ok(!JSON.stringify(res).includes("My real name"));
});

test("all frames and stamps render safely on minimal Canvas2D without optional APIs", () => {
  const { PC } = loadPostcard();
  for (const frame of PC.FRAMES) {
    const mock = makeMockCanvas(500, 400, { fullApi: false });
    const res = PC.compose(mock.canvas, {
      frame,
      greeting: PC.GREETINGS[0],
      stamps: PC.STAMPS.map((id, i) => ({ id, x: 80 + i * 45, y: 200 }))
    });
    assert.equal(res.ok, true, frame);
    assert.equal(res.stamps.length, PC.STAMPS.length);
    assert.equal(mock.getDepth(), 0, `balanced save/restore for ${frame}`);
    assert.deepEqual(mock.texts, [PC.GREETINGS[0]]);
  }
  assert.equal(PC.compose(null, {}).ok, false);
  assert.equal(PC.compose({ getContext: () => null }, {}).ok, false);
});

test("exportDataUrl and downloadLocal stay strictly local with zero network calls", () => {
  const clicks = [];
  const fakeDoc = {
    createElement(tag) {
      assert.equal(tag, "a");
      const el = { download: "", href: "", click() { clicks.push({ download: el.download, href: el.href }); } };
      return el;
    }
  };
  const { PC, networkCalls } = loadPostcard({ document: fakeDoc });
  const mock = makeMockCanvas(320, 240);

  assert.equal(PC.exportDataUrl(mock.canvas), "data:image/png;base64,AAAA");
  assert.equal(PC.exportDataUrl(mock.canvas, { type: "image/svg+xml" }), "data:image/png;base64,AAAA");
  assert.equal(PC.exportDataUrl(mock.canvas, { type: "image/jpeg", quality: 2 }), "data:image/jpeg;base64,AAAA");
  const jpegCall = mock.ops.filter((o) => o[0] === "toDataURL").at(-1);
  assert.equal(jpegCall[2], 1.0);

  assert.equal(PC.downloadLocal(mock.canvas, { type: "image/webp", filename: "../../evil.exe" }), true);
  assert.equal(clicks.length, 1);
  assert.equal(clicks[0].download, "snow-day-postcard.webp");
  assert.equal(clicks[0].href, "data:image/webp;base64,AAAA");
  assert.equal(PC.exportDataUrl(null), "");
  assert.equal(networkCalls.length, 0);

  // Static source invariant: zero network API tokens or free-text input elements
  assert.doesNotMatch(source, /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/);
  assert.doesNotMatch(source, /<(input|textarea)\b|contenteditable/i);
});

test("createUIState handles keyboard, switch scan, touch target floor, Escape, and reduceMotion", () => {
  const { PC } = loadPostcard({
    window: {
      SD: {
        E: { reduceMotion: true },
        Access: { is: (f) => f === "sensoryCalm" }
      }
    }
  });
  const ui = PC.createUIState({ minTargetPx: 20, cardWidth: 800, cardHeight: 600 });

  assert.equal(ui.getState().minTargetPx, 44, "enforces >=44px target minimum");
  assert.equal(ui.getState().reduceMotion, true);
  assert.equal(ui.motionDurationMs(300), 0);
  ui.setReduceMotion(false);
  assert.equal(ui.motionDurationMs(300), 300);

  // Closed state ignores keys
  assert.equal(ui.handleKey({ key: "ArrowRight" }).handled, false);

  ui.open();
  assert.equal(ui.getState().open, true);
  assert.equal(ui.setFrame("bad_frame"), false);
  assert.equal(ui.setGreeting("custom text"), false);
  assert.equal(ui.setPose("backflip"), false);
  assert.equal(ui.setTab("freeform"), false);

  // Wrap-around keyboard focus + Enter select
  assert.equal(ui.handleKey({ key: "ArrowRight" }).focusIndex, 1);
  assert.equal(ui.handleKey({ key: "ArrowLeft" }).focusIndex, 0);
  assert.equal(ui.handleKey({ key: "Tab", shiftKey: true }).focusIndex, PC.FRAMES.length - 1);
  const sel = ui.handleKey({ key: "Enter" });
  assert.equal(sel.kind, "frame");
  assert.equal(sel.id, "clean_card");

  // Modifier keys are ignored
  assert.equal(ui.handleKey({ key: "Escape", ctrlKey: true }).handled, false);
  assert.equal(ui.getState().open, true);

  // Stamps tab + switch scan items + bounds re-clamp
  assert.equal(ui.setTab("stamps"), true);
  assert.equal(ui.scanItems().length, PC.STAMPS.length);
  assert.ok(ui.scanItems().every((item) => item.minTargetPx >= 44));
  const added = ui.addStamp({ id: "snowman", x: 10, y: 10 });
  assert.ok(added.x > 10 && added.y > 10);
  assert.equal(ui.addStamp({ id: "unknown" }), null);
  const moved = ui.moveStamp(0, -1000, 9999);
  assert.ok(moved.x >= 0 && moved.y <= 600);
  assert.equal(ui.setFrame("cocoa_cozy"), true);
  assert.equal(ui.getState().stamps.length, 1);
  assert.equal(ui.setGreeting(null), true);
  assert.equal(ui.getState().greeting, null);
  assert.equal(ui.removeStamp(0), true);
  assert.equal(ui.getState().stamps.length, 0);

  // Escape closes
  const esc = ui.handleKey({ key: "Escape" });
  assert.deepEqual({ ...esc }, { handled: true, action: "close" });
  assert.equal(ui.getState().open, false);
});

test("createUI builds accessible >=44px dialog with zero free-text inputs and restores focus on Escape", () => {
  const listeners = new Map();
  let focused = null;
  const created = [];
  const opener = { isConnected: true, focus() { focused = opener; } };

  function makeEl(tag) {
    const attrs = new Map();
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      id: "",
      type: "",
      hidden: false,
      textContent: "",
      style: {},
      children: [],
      parentNode: null,
      isConnected: true,
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, on) { if (on) classes.add(c); else classes.delete(c); },
        contains(c) { return classes.has(c); }
      },
      set innerHTML(v) { if (v === "") this.children = []; },
      get innerHTML() { return ""; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k); },
      appendChild(child) { child.parentNode = el; el.children.push(child); return child; },
      removeChild(child) { el.children = el.children.filter((c) => c !== child); child.parentNode = null; },
      focus() { focused = el; },
      click() { if (el.onclick) el.onclick(); },
      querySelector(sel) {
        if (sel.startsWith(".")) {
          const cls = sel.slice(1);
          const find = (node) => {
            if (node.className && String(node.className).split(/\s+/).includes(cls)) return node;
            for (const c of node.children) { const r = find(c); if (r) return r; }
            return null;
          };
          return find(el);
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          if (node.tagName === sel.toUpperCase()) out.push(node);
          for (const c of node.children) walk(c);
        };
        walk(el);
        return out;
      }
    };
    created.push(el);
    return el;
  }

  const head = makeEl("head");
  const body = makeEl("body");
  const fakeDoc = {
    head,
    body,
    activeElement: opener,
    getElementById(id) { return created.find((e) => e.id === id) || null; },
    createElement: makeEl
  };
  const fakeWin = {
    SD: {},
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); }
  };

  const { PC, networkCalls } = loadPostcard({ document: fakeDoc, window: fakeWin });
  let closedCount = 0;
  const ui = PC.createUI({ reduceMotion: true, onClose: () => { closedCount += 1; } });
  ui.open();

  const dialog = body.children[0];
  assert.equal(dialog.getAttribute("role"), "dialog");
  assert.equal(dialog.getAttribute("aria-modal"), "true");
  assert.equal(dialog.classList.contains("pc-reduce-motion"), true);
  assert.equal(dialog.querySelectorAll("input").length, 0);
  assert.equal(dialog.querySelectorAll("textarea").length, 0);

  const buttons = dialog.querySelectorAll("button");
  assert.ok(buttons.length > 0);
  for (const b of buttons) {
    assert.ok(parseInt(b.style.minWidth, 10) >= 44, "button minWidth >= 44px");
    assert.ok(parseInt(b.style.minHeight, 10) >= 44, "button minHeight >= 44px");
  }

  listeners.get("keydown")({ key: "Escape", preventDefault() {}, stopPropagation() {} });
  assert.equal(ui.isOpen(), false);
  assert.equal(closedCount, 1);
  assert.equal(focused, opener, "restores focus on Escape close");

  ui.destroy();
  assert.equal(listeners.has("keydown"), false);
  assert.equal(networkCalls.length, 0);
});
