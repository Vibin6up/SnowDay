/* Unit tests for js/core/home_decorate.js (W-18 live house-on-screen decorating). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "js/core/home_decorate.js"), "utf8");

function makeFakeDom() {
  const byId = new Map();
  class El {
    constructor(tag, id = "") {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.className = "";
      this.hidden = false;
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.parentNode = null;
      this._text = "";
      this._html = "";
      this.classList = {
        set: new Set(),
        add: (c) => this.classList.set.add(c),
        remove: (c) => this.classList.set.delete(c),
        contains: (c) => this.classList.set.has(c)
      };
      if (id) byId.set(id, this);
    }
    set innerHTML(v) {
      this._html = String(v);
      this.children = [];
      // Register nested elements with known ids in home_decorate.js template
      const re = /id=['"]([^'"]+)['"]/g;
      let m;
      while ((m = re.exec(this._html))) {
        if (!byId.has(m[1])) {
          const child = new El("div", m[1]);
          child.parentNode = this;
          this.children.push(child);
        }
      }
    }
    get innerHTML() { return this._html; }
    set textContent(v) { this._text = String(v); }
    get textContent() { return this._text; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k]; }
    appendChild(el) {
      el.parentNode = this;
      this.children.push(el);
      if (el.id) byId.set(el.id, el);
      return el;
    }
    insertBefore(el, ref) {
      el.parentNode = this;
      const idx = ref ? this.children.indexOf(ref) : -1;
      if (idx >= 0) this.children.splice(idx, 0, el);
      else this.children.push(el);
      if (el.id) byId.set(el.id, el);
      return el;
    }
    querySelector(sel) {
      const cls = sel.startsWith(".") ? sel.slice(1) : null;
      for (const c of this.children) {
        if (cls && (c.className.split(/\s+/).includes(cls) || c.classList.contains(cls))) return c;
        const sub = c.querySelector(sel);
        if (sub) return sub;
      }
      return null;
    }
  }
  const head = new El("head");
  const body = new El("body");
  const dock = new El("nav", "dock");
  const hud = new El("header", "hud");
  const soundBtn = new El("button", "soundBtn");
  const townPins = new El("div");
  townPins.className = "town-pins";
  townPins.hidden = false;
  const yardSpotModal = new El("section", "yardSpotModal");
  yardSpotModal.hidden = true;
  const ysHead = new El("div"); ysHead.className = "ys-head";
  const ysClose = new El("button", "ysClose");
  ysHead.appendChild(ysClose);
  yardSpotModal.appendChild(ysHead);
  body.appendChild(dock);
  body.appendChild(hud);
  body.appendChild(soundBtn);
  body.appendChild(townPins);
  body.appendChild(yardSpotModal);
  body.querySelectorAll = (sel) => {
    const cls = sel.startsWith(".") ? sel.slice(1) : null;
    const out = [];
    for (const c of body.children) {
      if (cls && (c.className.split(/\s+/).includes(cls) || c.classList.contains(cls))) out.push(c);
    }
    return out;
  };

  const listeners = {};
  const doc = {
    readyState: "complete",
    head,
    body,
    documentElement: body,
    getElementById: (id) => byId.get(id) || null,
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    createElement: (tag) => new El(tag),
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); }
  };
  return { doc, byId, El };
}

function loadHomeDecorate({ kitEnabled = false, reduceMotion = false } = {}) {
  const { doc, byId } = makeFakeDom();
  const camCalls = [];
  const updaters = [];
  const keyListeners = [];
  const porchWrites = [];
  const yardWrites = [];
  const toasts = [];
  const kitBuilds = [];
  let refreshCalls = 0;

  const origPtr = () => {};
  const player = {
    name: "Milo",
    coins: 120,
    owned: [],
    equip: {},
    porch: {
      door: "classic", wreath: "classic", lights: "classic", icicles: "none",
      lantern: "classic", mat: "classic", mailbox: "classic",
      spots: { porchLeft: "mini_pine", porchRight: "none", lawnLeft: "none", lawnCenter: "none", lawnRight: "none" }
    }
  };
  const fakeKitHouse = { name: "sd_kit_house_0", visible: true, parent: null };
  const fakeScene = {
    children: [fakeKitHouse],
    add(o) { this.children.push(o); o.parent = this; },
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); },
    getObjectByName(nm) { return nm === "sd_kit_house_0" ? fakeKitHouse : null; }
  };
  fakeKitHouse.parent = fakeScene;

  const win = {
    document: doc,
    addEventListener: (ev, fn) => { if (ev === "keydown") keyListeners.push(fn); },
    removeEventListener: (ev, fn) => {
      if (ev === "keydown") {
        const i = keyListeners.indexOf(fn);
        if (i >= 0) keyListeners.splice(i, 1);
      }
    },
    SD: {
      App: { mode: "hub" },
      Kit: { enabled: kitEnabled },
      KitWorld: {
        buildThemedHome(themeId, opts) {
          kitBuilds.push({ themeId, opts });
          const grp = {
            name: themeId ? ("sd_kit_theme_" + themeId) : "sd_kit_home",
            position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
            rotation: { y: 0 },
            parent: null,
            userData: { movers: [] }
          };
          return Promise.resolve(grp);
        },
        tickHome() {},
        releaseHome(g) { if (g && g.parent && g.parent.remove) g.parent.remove(g); }
      },
      E: {
        scene: fakeScene,
        reduceMotion,
        camera: { position: { x: 0, y: 6, z: -30 } },
        pointerHandler: origPtr,
        setCamera(pos, look, snap) { camCalls.push({ pos: pos.slice(), look: look.slice(), snap: !!snap }); },
        onUpdate(fn) { updaters.push(fn); return fn; },
        offUpdate(fn) { const i = updaters.indexOf(fn); if (i >= 0) updaters.splice(i, 1); }
      },
      A: { sfx: { tap() {}, pop() {}, sparkle() {} } },
      UI: {
        toast(msg) { toasts.push(msg); },
        openYardSpot(slotId, slotLabel) {
          const m = doc.getElementById("yardSpotModal");
          m.hidden = false;
          return { slotId, slotLabel };
        }
      },
      Town: {
        porchAnchor: { position: { x: 0, y: 0, z: -51.5 } },
        HOME_SPOTS: [
          { id: "porchLeft", label: "Left Porch Wing" },
          { id: "lawnLeft", label: "Left Front Lawn" },
          { id: "lawnRight", label: "Right Front Lawn" }
        ],
        refreshPorch() { refreshCalls++; }
      },
      save: {
        player,
        normPorch: (pr) => pr || player.porch,
        owns: () => true,
        persist() {},
        setPorch(patch) {
          porchWrites.push(patch);
          Object.assign(player.porch, patch);
        },
        setYardSpot(slotId, decoId) {
          yardWrites.push({ slotId, decoId });
          player.porch.spots[slotId] = decoId;
          return true;
        }
      }
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(SRC, { filename: "js/core/home_decorate.js" }).runInContext(ctx);
  return {
    win, HD: win.SD.HomeDecorate, doc, byId, player, origPtr,
    camCalls, updaters, keyListeners, porchWrites, yardWrites, toasts, kitBuilds,
    fakeKitHouse, getRefreshCalls: () => refreshCalls
  };
}

test("home_decorate.js is a classic script, inert on load, and meets >= 44px touch targets", () => {
  assert.doesNotMatch(SRC, /^\s*(import|export)\s/m);
  assert.match(SRC, /\.hd-tab\{[^}]*min-height:44px/);
  assert.match(SRC, /\.hd-orb\{[^}]*min-width:44px;min-height:44px/);
  assert.match(SRC, /\.hd-done\{[^}]*min-height:44px/);
  assert.match(SRC, /\.hd-card\{[^}]*min-height:92px/);
  assert.match(SRC, /\.hd-card-nm\{[^}]*white-space:normal/);
  assert.doesNotMatch(SRC, /text-overflow:ellipsis/);
  assert.match(SRC, /\.hd-spot-btn\{[^}]*min-height:44px/);
  assert.match(SRC, /body\.sd-hd-open \.town-pins/);

  const { HD, doc } = loadHomeDecorate({ kitEnabled: false });
  assert.equal(HD.isOpen(), false);
  assert.equal(doc.getElementById("homeDecorateTray"), null, "zero tray DOM injected on idle load");
});

test("open/orbit/Escape/Done cleanly frames cabin, swaps controls, and restores state", () => {
  const ctx = loadHomeDecorate({ kitEnabled: false, reduceMotion: true });
  const { HD, doc, win, origPtr, camCalls, updaters, keyListeners } = ctx;

  let closedCb = 0;
  assert.equal(HD.open({ category: "roof", onClose: () => { closedCb++; } }), true);
  assert.equal(HD.isOpen(), true);
  assert.equal(doc.getElementById("homeDecorateTray").hidden, false);
  assert.equal(doc.getElementById("dock").hidden, true);
  assert.equal(doc.getElementById("hud").hidden, true);
  assert.equal(doc.body.classList.contains("sd-hd-open"), true, "body class hides stray left-edge pins during decorate");
  assert.equal(doc.body.querySelectorAll(".town-pins")[0].hidden, true, ".town-pins hidden during decorate");
  assert.notEqual(win.SD.E.pointerHandler, origPtr, "pointerHandler swapped to orbit drag");
  assert.equal(updaters.length, 1);
  assert.ok(camCalls.length >= 1, "camera framed on open");

  // Orbit clamps safely within [-0.85, +0.85]
  HD.orbit(2.5);
  assert.equal(HD.getState().targetYaw, 0.85);
  HD.orbit(-5.0);
  assert.equal(HD.getState().targetYaw, -0.85);

  // Escape closes cleanly and restores camera, pointerHandler, dock, and hud
  assert.equal(keyListeners.length, 1);
  let prevented = false;
  keyListeners[0]({ key: "Escape", preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(HD.isOpen(), false);
  assert.equal(closedCb, 1);
  assert.equal(doc.getElementById("homeDecorateTray").hidden, true);
  assert.equal(doc.getElementById("dock").hidden, false);
  assert.equal(doc.getElementById("hud").hidden, false);
  assert.equal(doc.body.classList.contains("sd-hd-open"), false, "body class removed cleanly on close");
  assert.equal(doc.body.querySelectorAll(".town-pins")[0].hidden, false, ".town-pins restored cleanly on close");
  assert.equal(win.SD.E.pointerHandler, origPtr);
  assert.equal(updaters.length, 0);
  assert.equal(keyListeners.length, 0);
});

test("live swaps work for roofs, lights, wreaths, fences, yard, and themes under ?kit=1 and standard fallback", async () => {
  // 1) ?kit=1 mode invokes live KitWorld.buildThemedHome swaps
  const kit = loadHomeDecorate({ kitEnabled: true });
  kit.HD.open({ category: "roof" });
  assert.equal(kit.HD.applyOption("roof", "candy"), true);
  assert.equal(kit.HD.applyOption("fence", "fort"), true);
  assert.equal(kit.HD.applyOption("theme", "cat"), true);
  assert.equal(kit.HD.applyOption("lights", "rainbow"), true);
  assert.equal(kit.HD.applyOption("wreath", "wreath:snowflake"), true);
  assert.equal(kit.HD.applyOption("wreath", "door:holly"), true);
  kit.HD.selectSpot("lawnLeft");
  assert.equal(kit.HD.applyOption("yard", "mini_pine"), true);
  await Promise.resolve();

  assert.equal(kit.kitBuilds.length, 3, "roof + fence + theme trigger live 3D KitWorld swaps");
  assert.equal(kit.kitBuilds[2].themeId, "cat");
  assert.equal(kit.fakeKitHouse.visible, false, "original static house hidden during live theme swap");
  assert.equal(kit.player.porch.lights, "rainbow");
  assert.equal(kit.player.porch.wreath, "snowflake");
  assert.equal(kit.player.porch.door, "holly");
  assert.equal(kit.player.porch.spots.lawnLeft, "mini_pine");
  kit.HD.close();

  // 2) Standard fallback (non-?kit=1): zero KitWorld calls, safe Town.refreshPorch updates
  const std = loadHomeDecorate({ kitEnabled: false });
  std.HD.open({ category: "lights" });
  assert.equal(std.HD.applyOption("lights", "warm"), true);
  assert.equal(std.HD.applyOption("roof", "star"), true);
  assert.equal(std.HD.applyOption("theme", "snowfort"), true);
  assert.equal(std.kitBuilds.length, 0, "standard mode never fetches or builds kit GLBs");
  assert.ok(std.getRefreshCalls() >= 3);
  assert.equal(std.HD.getState().picks.theme, "snowfort");
  std.HD.close();
});

test("attach preserves #yardSpotModal contract while framing cabin and adding Full House launch button", () => {
  const { win, doc, updaters } = loadHomeDecorate({ kitEnabled: true });
  win.SD.UI.openYardSpot("lawnLeft", "Left Front Lawn");
  const modal = doc.getElementById("yardSpotModal");
  assert.equal(modal.hidden, false, "yardSpotModal remains open for test_yard.py compatibility");
  assert.equal(modal.classList.contains("sd-hd-live"), true);
  const launch = modal.querySelector(".hd-launch-btn");
  assert.ok(launch, "Full House launch button added");
  assert.equal(updaters.length, 1);

  // Closing yardSpotModal cleans up live framing automatically
  modal.hidden = true;
  assert.equal(updaters[0](0.016), "done");
  assert.equal(modal.classList.contains("sd-hd-live"), false);
});

test("kit_bridge.js renders explicit active checkmark badges on Wheelchair and Hearing Aids buttons", () => {
  const kbSrc = fs.readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8");
  assert.match(kbSrc, /kit-incl-check/);
  assert.match(kbSrc, /data-incl='wheelchair' aria-pressed=.*>✓<\/span>/);
  assert.match(kbSrc, /data-incl='hearingAid' aria-pressed=.*>✓<\/span>/);
  assert.match(kbSrc, /a11y-contrast/);
  assert.match(kbSrc, /a11y-colorblind/);
  assert.match(kbSrc, /forced-colors:active/);
  assert.match(kbSrc, /ck\.hidden = !cur\[key\]/);
});
