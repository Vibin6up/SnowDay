/* Tests for M9 Track 6: PWA Web App Manifest (F-16), Child Comfort Panel (Q-27),
 * Live Sound Captions (Q-28), and Public Accessibility Statement (Q-37).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "js/core/comfort_captions.js"), "utf8");

function makeClassList() {
  const set = new Set();
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    toggle: (c, force) => {
      const on = force === undefined ? !set.has(c) : !!force;
      if (on) set.add(c); else set.delete(c);
      return on;
    },
    contains: (c) => set.has(c)
  };
}

function makeFakeElement(tag, doc) {
  const attrs = new Map();
  const listeners = new Map();
  const children = [];
  let inner = "";
  let text = "";
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    id: "",
    className: "",
    type: "",
    hidden: false,
    disabled: false,
    isConnected: true,
    classList: makeClassList(),
    parentNode: null,
    children,
    focused: false,
    onclick: null,
    setAttribute(k, v) {
      const val = String(v);
      attrs.set(k, val);
      if (k === "id") {
        el.id = val;
        doc._byId.set(val, el);
      }
      if (k === "class") el.className = val;
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    removeAttribute(k) {
      attrs.delete(k);
    },
    appendChild(child) {
      if (!child) return child;
      child.parentNode = el;
      children.push(child);
      if (child.id) doc._byId.set(child.id, child);
      return child;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const list = listeners.get(evt.type) || [];
      list.forEach((fn) => fn(evt));
    },
    focus() {
      doc.activeElement = el;
      el.focused = true;
    },
    click() {
      if (typeof el.onclick === "function") el.onclick({ target: el });
    },
    get textContent() { return text; },
    set textContent(v) { text = String(v == null ? "" : v); },
    get innerHTML() { return inner; },
    set innerHTML(v) {
      inner = String(v == null ? "" : v);
      children.length = 0;
      const re = /\bid="([^"]+)"/g;
      let m;
      while ((m = re.exec(inner)) !== null) {
        const sub = makeFakeElement("div", doc);
        sub.id = m[1];
        sub.parentNode = el;
        doc._byId.set(m[1], sub);
        children.push(sub);
      }
    },
    querySelectorAll(sel) {
      if (sel === "button") {
        const out = [];
        const walk = (node) => {
          for (const ch of node.children || []) {
            if (ch.tagName === "BUTTON") out.push(ch);
            walk(ch);
          }
        };
        walk(el);
        return out;
      }
      return [];
    }
  };
  return el;
}

function createHarness({ withPlayer = true, initialAccess = {}, initialSettings = {}, withDirector = true } = {}) {
  const byId = new Map();
  const doc = {
    _byId: byId,
    activeElement: null,
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => makeFakeElement(tag, doc),
    head: null,
    body: null,
    documentElement: null
  };
  doc.documentElement = makeFakeElement("html", doc);
  doc.head = makeFakeElement("head", doc);
  doc.body = makeFakeElement("body", doc);
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);

  let persists = 0;
  let accessUpdates = [];
  let syncCalls = 0;
  const announcements = [];
  const accessListeners = new Set();
  const timers = [];
  let nextTimerId = 1;
  const keyListeners = [];
  const layerEvents = [];

  const accessState = Object.assign({
    blind: false,
    voice: false,
    dyslexia: false,
    largePrint: "normal",
    highContrast: false,
    colorblind: false,
    switchScan: 0,
    untimed: false,
    sensoryCalm: false,
    captions: false
  }, initialAccess);

  const player = withPlayer ? { id: "p1", name: "TestKid", access: Object.assign({}, accessState) } : null;
  const settings = Object.assign({
    calmMode: false,
    reduceMotion: false,
    speechRate: 0.93
  }, initialSettings);

  const SD = {
    E: { reduceMotion: false },
    A: { sfx: { tap() {} } },
    AAA: { syncFlags() { syncCalls += 1; } },
    save: {
      player,
      settings,
      persist() { persists += 1; },
      updateAccess(p, patch) {
        const target = p || player;
        if (!target) return null;
        target.access = Object.assign({}, target.access, patch);
        accessUpdates.push(Object.assign({}, patch));
        persists += 1;
        SD.Access.apply(target);
        return target.access;
      }
    },
    Access: {
      current() { return player ? Object.assign({}, player.access) : Object.assign({}, accessState); },
      is(flag) {
        const cur = SD.Access.current();
        if (flag === "switchScan") return Number(cur.switchScan) > 0;
        if (flag === "largePrint") return cur.largePrint !== "normal";
        return !!cur[flag];
      },
      apply(p) {
        const cur = p ? p.access : accessState;
        doc.body.classList.toggle("a11y-calm", !!cur.sensoryCalm);
        doc.body.classList.toggle("a11y-contrast", !!cur.highContrast);
        doc.body.classList.toggle("a11y-dyslexia", !!cur.dyslexia);
        doc.body.classList.toggle("a11y-captions", !!cur.captions);
        accessListeners.forEach((fn) => fn(Object.assign({}, cur), p || null));
      },
      onChange(fn) {
        accessListeners.add(fn);
        return () => accessListeners.delete(fn);
      },
      announce(msg) { announcements.push(msg); },
      stopScan() {}
    }
  };

  if (withDirector) {
    SD.A11yDirector = {
      registerLayer(id, prio) { layerEvents.push(["register", id, prio]); },
      setLayerOpen(id, open) { layerEvents.push(["open", id, open]); },
      announce(msg, prio) { announcements.push(msg); return { sent: true, text: msg, priority: prio }; }
    };
  }

  const window = {
    SD,
    document: doc,
    addEventListener(type, fn) {
      if (type === "keydown") keyListeners.push(fn);
    },
    removeEventListener(type, fn) {
      if (type === "keydown") {
        const i = keyListeners.indexOf(fn);
        if (i >= 0) keyListeners.splice(i, 1);
      }
    }
  };
  window.window = window;

  const ctx = {
    window,
    globalThis: window,
    document: doc,
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      timers.push({ id, fn, ms, cleared: false, ran: false });
      return id;
    },
    clearTimeout(id) {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    }
  };

  vm.runInNewContext(SRC, ctx, { filename: "js/core/comfort_captions.js" });

  return {
    SD,
    doc,
    player,
    settings,
    timers,
    announcements,
    accessUpdates,
    layerEvents,
    getPersists: () => persists,
    getSyncCalls: () => syncCalls,
    pressKey(key, shiftKey = false) {
      let prevented = false;
      let stopped = false;
      const evt = {
        key,
        shiftKey,
        preventDefault() { prevented = true; },
        stopPropagation() { stopped = true; }
      };
      keyListeners.forEach((fn) => fn(evt));
      return { prevented, stopped };
    },
    runTimers() {
      timers.forEach((t) => {
        if (!t.cleared && !t.ran) {
          t.ran = true;
          t.fn();
        }
      });
    }
  };
}

test("manifest.webmanifest is valid, standalone, winter-themed, and references only existing icons", () => {
  const manifestPath = path.join(ROOT, "manifest.webmanifest");
  assert.ok(fs.existsSync(manifestPath), "manifest.webmanifest missing");
  const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(m.name, "Snow Day");
  assert.equal(m.short_name, "Snow Day");
  assert.equal(m.display, "standalone");
  assert.ok(m.start_url && m.scope);
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
  assert.ok(Array.isArray(m.icons) && m.icons.length > 0, "manifest must list icons");
  for (const icon of m.icons) {
    assert.ok(icon.src && !/^https?:/.test(icon.src), "icon src should be local");
    const iconFile = path.join(ROOT, icon.src.split("?")[0]);
    assert.ok(fs.existsSync(iconFile), `icon missing: ${icon.src}`);
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.ok(indexHtml.includes('<link rel="manifest" href="manifest.webmanifest">'));
  assert.ok(indexHtml.includes('<script src="js/core/comfort_captions.js"></script>'));
});

test("legal/accessibility.html covers all required accessibility topics and matches legal.css", () => {
  const html = fs.readFileSync(path.join(ROOT, "legal/accessibility.html"), "utf8");
  assert.ok(html.includes('href="legal.css"'));
  assert.ok(html.includes('aria-current="page">Accessibility</a>'));
  for (const term of [
    "Always-free inclusive gear",
    "Wheelchairs and hearing aids",
    "Keyboard navigation",
    "1-Switch Auto-Scan",
    "Calm Mode",
    "Reduce Motion",
    "Dyslexia",
    "High Contrast",
    "Colorblind",
    "Sound Captions",
    "aria-live=\"polite\"",
    "Screen-reader",
    "Audio Village"
  ]) {
    assert.ok(html.toLowerCase().includes(term.toLowerCase()), `missing topic: ${term}`);
  }
  assert.ok(!html.includes("DRAFT. Not legal advice."));
  assert.ok(!html.includes("<mark>"));
  assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(html), "no email addresses in public accessibility statement");
});

test("SD.Captions renders pill ONLY when Sound Captions are enabled and auto-clears", () => {
  const hOff = createHarness({ initialAccess: { captions: false } });
  assert.equal(hOff.SD.Captions.isEnabled(), false);
  assert.equal(hOff.SD.Captions.show("fireplace", "♪ Fireplace crackling"), false);
  assert.equal(hOff.SD.Captions.isVisible(), false);
  assert.equal(hOff.doc.getElementById("sdCaptionPill"), null, "must not create/show pill when disabled");

  const hOn = createHarness({ initialAccess: { captions: true } });
  assert.equal(hOn.SD.Captions.isEnabled(), true);
  const res = hOn.SD.Captions.show("doorbell");
  assert.equal(res.shown, true);
  assert.equal(res.text, "🔔 Neighbor rang your doorbell!");
  const pill = hOn.doc.getElementById("sdCaptionPill");
  assert.ok(pill);
  assert.equal(pill.hidden, false);
  assert.equal(pill.getAttribute("aria-live"), "polite");
  assert.equal(pill.getAttribute("role"), "status");
  assert.equal(pill.textContent, "🔔 Neighbor rang your doorbell!");

  // Second cue clears previous timer and updates text
  const res2 = hOn.SD.Captions.show("sleigh", "🎅 Santa's sleigh bells!");
  assert.equal(res2.shown, true);
  assert.equal(hOn.timers[0].cleared, true);
  assert.equal(pill.textContent, "🎅 Santa's sleigh bells!");

  // Auto-clear timer hides pill
  hOn.runTimers();
  assert.equal(hOn.SD.Captions.isVisible(), false);
  assert.equal(pill.hidden, true);
  assert.equal(pill.textContent, "");

  // Built-in cue catalog includes all expected winter cues
  assert.equal(hOn.SD.Captions.show("fireplace").text, "♪ Fireplace crackling");
  assert.equal(hOn.SD.Captions.show("star").text, "✨ Star earned!");
  assert.equal(hOn.SD.Captions.show("flurry").text, "❄️ Snow flurry starting!");
  hOn.SD.Captions.clear();
  assert.equal(hOn.SD.Captions.isVisible(), false);
});

test("SD.ComfortPanel opens as dialog, toggles & persists all 6 settings, Escape restores focus", () => {
  const h = createHarness({ withPlayer: true, initialAccess: { captions: false } });
  const trigger = makeFakeElement("button", h.doc);
  trigger.id = "myTrigger";
  h.doc.body.appendChild(trigger);
  trigger.focus();

  assert.equal(h.SD.ComfortPanel.isOpen(), false);
  assert.equal(h.SD.ComfortPanel.open(trigger), true);
  assert.equal(h.SD.ComfortPanel.isOpen(), true);
  assert.equal(h.doc.body.classList.contains("sd-comfort-open"), true);

  const styleEl = h.doc.getElementById("sdComfortStyle");
  assert.ok(styleEl);
  assert.ok(styleEl.textContent.includes("bottom:calc(env(safe-area-inset-bottom,0px) + 84px)"));
  assert.ok(styleEl.textContent.includes("body.sd-comfort-open .sd-caption-pill{bottom:auto;top:calc(env(safe-area-inset-top,0px) + 16px);}"));
  assert.ok(styleEl.textContent.includes(".screen.dim.sd-comfort-modal{z-index:86;padding-top:calc(env(safe-area-inset-top,0px) + 72px);padding-bottom:calc(env(safe-area-inset-bottom,0px) + 72px);}"));
  assert.ok(styleEl.textContent.includes(".sd-comfort-row[aria-pressed='true'] .sd-comfort-pill{background:#1f7a47;color:#ffffff;}"));

  const modal = h.doc.getElementById("comfortModal");
  assert.ok(modal);
  assert.equal(modal.hidden, false);
  assert.equal(modal.getAttribute("role"), "dialog");
  assert.equal(modal.getAttribute("aria-modal"), "true");
  assert.equal(modal.getAttribute("aria-labelledby"), "cpTitle");
  assert.equal(h.doc.activeElement.id, "cpClose");
  assert.ok(h.layerEvents.some((e) => e[0] === "register" && e[1] === "comfortModal"));
  assert.ok(h.layerEvents.some((e) => e[0] === "open" && e[1] === "comfortModal" && e[2] === true));

  // Toggle all 5 booleans + read speed
  h.SD.ComfortPanel.set("calmMode", true);
  assert.equal(h.settings.calmMode, true);
  assert.equal(h.player.access.sensoryCalm, true);
  assert.equal(h.doc.body.classList.contains("a11y-calm"), true);

  h.SD.ComfortPanel.set("reduceMotion", true);
  assert.equal(h.settings.reduceMotion, true);
  assert.equal(h.SD.E.reduceMotion, true);
  assert.equal(h.doc.body.classList.contains("sd-reduce-motion"), true);

  h.SD.ComfortPanel.set("highContrast", true);
  assert.equal(h.player.access.highContrast, true);
  assert.equal(h.doc.body.classList.contains("a11y-contrast"), true);

  h.SD.ComfortPanel.set("dyslexia", true);
  assert.equal(h.player.access.dyslexia, true);
  assert.equal(h.doc.body.classList.contains("a11y-dyslexia"), true);

  h.SD.ComfortPanel.set("captions", true);
  assert.equal(h.player.access.captions, true);
  assert.equal(h.SD.Captions.isEnabled(), true);
  assert.equal(h.SD.Captions.isVisible(), true, "turning captions on shows a confirmation pill");

  h.SD.ComfortPanel.set("speechRate", 0.8);
  assert.equal(h.settings.speechRate, 0.8);
  h.SD.ComfortPanel.set("speechRate", 1.05);
  assert.equal(h.settings.speechRate, 1.05);

  // Turning captions off clears the live pill immediately
  h.SD.ComfortPanel.set("captions", false);
  assert.equal(h.SD.Captions.isEnabled(), false);
  assert.equal(h.SD.Captions.isVisible(), false);
  assert.ok(h.getPersists() >= 7);
  assert.ok(h.getSyncCalls() >= 2);

  // Escape closes and restores focus to trigger
  const esc = h.pressKey("Escape");
  assert.equal(esc.prevented, true);
  assert.equal(h.SD.ComfortPanel.isOpen(), false);
  assert.equal(h.doc.body.classList.contains("sd-comfort-open"), false);
  assert.equal(modal.hidden, true);
  assert.equal(h.doc.activeElement, trigger);
  assert.ok(h.layerEvents.some((e) => e[0] === "open" && e[1] === "comfortModal" && e[2] === false));
});

test("SD.ComfortPanel works gracefully when no player is signed in yet", () => {
  const h = createHarness({ withPlayer: false });
  h.SD.ComfortPanel.open();
  h.SD.ComfortPanel.set("highContrast", true);
  h.SD.ComfortPanel.set("dyslexia", true);
  h.SD.ComfortPanel.set("captions", true);
  assert.equal(h.doc.body.classList.contains("a11y-contrast"), true);
  assert.equal(h.doc.body.classList.contains("a11y-dyslexia"), true);
  assert.equal(h.SD.Captions.isEnabled(), true);
  assert.equal(h.SD.Captions.show("star").text, "✨ Star earned!");
  assert.equal(h.SD.Captions.isVisible(), true);
  h.SD.ComfortPanel.set("captions", false);
  assert.equal(h.SD.Captions.isVisible(), false);
  assert.equal(h.SD.Captions.show("star"), false);
  h.SD.ComfortPanel.close();
  assert.equal(h.SD.ComfortPanel.isOpen(), false);
});
