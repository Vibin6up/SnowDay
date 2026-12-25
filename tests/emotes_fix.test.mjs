/* Regression tests for Emote Wheel click/selection, locked shop emotes, and Closet vs Lodge tab placement. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const wheelSrc = fs.readFileSync(new URL("../js/core/emote_wheel.js", import.meta.url), "utf8");
const mountSrc = fs.readFileSync(new URL("../js/core/aaa_ui_mount.js", import.meta.url), "utf8");
const uiSrc = fs.readFileSync(new URL("../js/core/ui.js", import.meta.url), "utf8");

function makeFakeDOM() {
  const byId = new Map();
  const makeEl = (tag) => {
    const attrs = new Map();
    const styles = new Map();
    const listeners = new Map();
    const classes = new Set();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      _className: "",
      _id: "",
      type: "",
      textContent: "",
      innerHTML: "",
      hidden: false,
      children,
      parentNode: null,
      ownerDocument: null,
      isConnected: true,
      onclick: null,
      get id() { return el._id; },
      set id(v) {
        if (el._id) byId.delete(el._id);
        el._id = String(v || "");
        if (el._id) byId.set(el._id, el);
      },
      get className() { return Array.from(classes).join(" "); },
      set className(v) {
        classes.clear();
        String(v || "").split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      },
      classList: {
        add(...cs) { cs.forEach((c) => classes.add(c)); },
        remove(...cs) { cs.forEach((c) => classes.delete(c)); },
        contains(c) { return classes.has(c); }
      },
      style: {
        setProperty(k, v) { styles.set(k, String(v)); },
        getPropertyValue(k) { return styles.get(k) || ""; }
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      appendChild(child) {
        child.parentNode = el;
        children.push(child);
        return child;
      },
      insertBefore(child, ref) {
        child.parentNode = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, child);
        else children.push(child);
        return child;
      },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
        child.parentNode = null;
      },
      remove() {
        if (el.parentNode) el.parentNode.removeChild(el);
        el.isConnected = false;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
      dispatch(type, ev) {
        const e = Object.assign({
          type,
          target: el,
          preventDefault() { this.defaultPrevented = true; },
          stopPropagation() { this.propagationStopped = true; },
          defaultPrevented: false,
          propagationStopped: false
        }, ev || {});
        if (type === "click" && typeof el.onclick === "function") el.onclick(e);
        const arr = listeners.get(type) || [];
        for (const fn of arr) fn(e);
        return e;
      },
      click() { return el.dispatch("click"); },
      focus() {
        doc.activeElement = el;
        el.dispatch("focus");
      },
      queryAll(pred, out = []) {
        if (pred(el)) out.push(el);
        for (const c of children) c.queryAll(pred, out);
        return out;
      },
      querySelector() { return null; },
      querySelectorAll() { return []; }
    };
    return el;
  };

  const head = makeEl("head");
  const body = makeEl("body");
  const doc = {
    head,
    body,
    readyState: "complete",
    activeElement: null,
    createElement(tag) {
      const el = makeEl(tag);
      el.ownerDocument = doc;
      return el;
    },
    getElementById(id) {
      return byId.get(id) || head.queryAll((x) => x.id === id)[0] || body.queryAll((x) => x.id === id)[0] || null;
    },
    addEventListener() {}
  };
  head.ownerDocument = doc;
  body.ownerDocument = doc;
  return { doc, head, body };
}

function setupRig(owned = []) {
  const { doc, head, body } = makeFakeDOM();
  const emoteBtn = doc.createElement("button"); emoteBtn.id = "emoteBtn"; body.appendChild(emoteBtn);
  const lodgeEmoteBtn = doc.createElement("button"); lodgeEmoteBtn.id = "lodgeEmoteBtn"; body.appendChild(lodgeEmoteBtn);

  const calls = { townEmote: [], kidEmote: [], voice: [], live: [], toasts: [], announced: [] };
  const player = { id: "p1", name: "Frost", grade: 3, coins: 0, owned: owned.slice() };
  const kid = {
    emote(id) { calls.kidEmote.push(id); return true; },
    react(id) { calls.kidEmote.push("react:" + id); }
  };

  const window = {
    document: doc,
    matchMedia: () => ({ matches: false }),
    SD: {
      App: { mode: "hub", kid },
      Kid: {
        EMOTE_LIST: [
          { id: "wave", name: "Wave", icon: "👋", price: 0, shop: false },
          { id: "cheer", name: "Cheer", icon: "🙌", price: 0, shop: false },
          { id: "clap", name: "Clap", icon: "👏", price: 0, shop: false },
          { id: "dance", name: "Dance", icon: "💃", price: 0, shop: false },
          { id: "thumbsup", name: "Thumbs up", icon: "👍", price: 0, shop: false },
          { id: "hop", name: "Hop", icon: "🐇", price: 0, shop: false },
          { id: "snowangel", name: "Snow angel", icon: "❄️", price: 0, shop: false },
          { id: "backflip", name: "Backflip", icon: "🤸", price: 30, shop: true },
          { id: "juggle", name: "Snowball juggle", icon: "🤹", price: 45, shop: true },
          { id: "waddle", name: "Penguin waddle", icon: "🐧", price: 35, shop: true },
          { id: "robot", name: "Robot", icon: "🤖", price: 50, shop: true },
          { id: "spin", name: "Sparkle spin", icon: "✨", price: 40, shop: true },
          { id: "frostcomet", name: "Frost Comet", icon: "☄️", price: 0, shop: false, secretReward: true, key: "emote:frostcomet" }
        ]
      },
      save: {
        player,
        owns(key, p) { return Array.isArray((p || player).owned) && (p || player).owned.includes(key); }
      },
      Town: {
        emote(id) { calls.townEmote.push(id); }
      },
      A: {
        sfx: {
          tap() {},
          emote() {},
          emoteVoice(id) { calls.voice.push(id); }
        }
      },
      Live: {
        sendEmote(idx) { calls.live.push(idx); }
      },
      UI: {
        toast(msg) { calls.toasts.push(msg); }
      },
      AAA: {
        announce(msg) { calls.announced.push(msg); },
        registerWheel() {}
      }
    }
  };

  let fakeNow = 10000;
  const FakeDate = class extends Date {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  };

  const ctx = vm.createContext({ window, document: doc, Date: FakeDate, setTimeout, clearTimeout });
  vm.runInContext(wheelSrc, ctx);
  vm.runInContext(mountSrc, ctx);

  return {
    window,
    doc,
    head,
    body,
    emoteBtn,
    lodgeEmoteBtn,
    player,
    calls,
    advance(ms) { fakeNow += ms; }
  };
}

test("TABS_CLOSET excludes emotes while TABS_LODGE keeps emotes", () => {
  const closetMatch = uiSrc.match(/const TABS_CLOSET = \[([^\]]+)\];/);
  const lodgeMatch = uiSrc.match(/const TABS_LODGE = \[([^\]]+)\];/);
  assert.ok(closetMatch, "TABS_CLOSET found in js/core/ui.js");
  assert.ok(lodgeMatch, "TABS_LODGE found in js/core/ui.js");
  assert.equal(/["']emotes["']/.test(closetMatch[1]), false, "TABS_CLOSET must NOT include emotes");
  assert.equal(/["']emotes["']/.test(lodgeMatch[1]), true, "TABS_LODGE must keep emotes");
  assert.match(uiSrc, /emotes:\s*\{\s*tabs:\s*\["emotes"\]/);
});

test("emote_wheel CSS stacks items cleanly above ring/center with locked badge", () => {
  assert.match(wheelSrc, /\.sd-ew-list\{position:absolute;inset:0;z-index:2;\}/);
  assert.match(wheelSrc, /\.sd-ew-item-icon,\.sd-ew-item-label\{pointer-events:none;\}/);
  assert.match(wheelSrc, /\.sd-ew-item\[data-locked="true"\]::before/);
});

test("clicking free starter emotes in AAAUI wheel fires Town.emote, voice, and Live.sendEmote", () => {
  const rig = setupRig([]);
  rig.emoteBtn.click();

  const wheel = rig.window.SD.AAAUI.getEmoteWheel();
  assert.ok(wheel, "wheel mounted on #emoteBtn click");
  assert.equal(wheel.el.hidden, false, "wheel opens");

  const items = wheel.el.queryAll((x) => x.className.includes("sd-ew-item") && x.getAttribute("data-emote-id"));
  assert.equal(items.length, 13);

  // Starter emote wave (index 0) is unlocked and fires immediately on single click
  assert.equal(items[0].getAttribute("data-locked"), "false");
  items[0].click();

  assert.deepEqual(rig.calls.townEmote, ["wave"]);
  assert.deepEqual(rig.calls.voice, ["wave"]);
  assert.deepEqual(rig.calls.live, [0]);
  assert.equal(wheel.el.hidden, true, "wheel closes after playing unlocked emote");

  // Rapid click on Cheer (index 1) within 1.5s still previews locally without spamming Live.sendEmote
  rig.advance(400);
  rig.emoteBtn.click();
  items[1].click();
  assert.deepEqual(rig.calls.townEmote, ["wave", "cheer"]);
  assert.deepEqual(rig.calls.voice, ["wave", "cheer"]);
  assert.deepEqual(rig.calls.live, [0], "rate limit still guards network sendEmote");

  // After 1.5s, Dance (index 3) broadcasts again
  rig.advance(1600);
  rig.emoteBtn.click();
  items[3].click();
  assert.deepEqual(rig.calls.townEmote, ["wave", "cheer", "dance"]);
  assert.deepEqual(rig.calls.live, [0, 3]);
});

test("locked shop and secret emotes show badges, friendly status/toast, and stay open without firing", () => {
  const rig = setupRig([]);
  rig.emoteBtn.click();
  const wheel = rig.window.SD.AAAUI.getEmoteWheel();
  const items = wheel.el.queryAll((x) => x.className.includes("sd-ew-item") && x.getAttribute("data-emote-id"));
  const statusEl = wheel.el.queryAll((x) => x.className.includes("sd-ew-status"))[0];
  const centerLabel = wheel.el.queryAll((x) => x.className.includes("sd-ew-center-label"))[0];

  const backflip = items[7];
  const frostcomet = items[12];
  assert.equal(backflip.getAttribute("data-emote-id"), "backflip");
  assert.equal(backflip.getAttribute("data-locked"), "true");
  assert.equal(frostcomet.getAttribute("data-locked"), "true");

  // Focusing Backflip shows helpful status instead of empty white bar + lock icon in center
  backflip.focus();
  assert.match(centerLabel.textContent, /Backflip.*🔒/);
  assert.equal(statusEl.textContent, "Unlock in Timber Lodge!");

  // Clicking locked Backflip keeps wheel open, announces, and does NOT fire emote or cooldown or cover the wheel title with a toast
  backflip.click();
  assert.equal(wheel.el.hidden, false, "wheel stays open on locked emote click");
  assert.equal(statusEl.textContent, "Unlock in Timber Lodge!");
  assert.equal(rig.calls.announced.at(-1), "Unlock in Timber Lodge!");
  assert.equal(rig.calls.toasts.length, 0, "status bar inside wheel displays message without overlapping toast");
  assert.equal(rig.calls.townEmote.length, 0);
  assert.equal(rig.calls.live.length, 0);

  // Clicking locked secret Frost Comet shows secret hint
  frostcomet.click();
  assert.equal(statusEl.textContent, "Earn this secret emote!");
  assert.equal(rig.calls.announced.at(-1), "Earn this secret emote!");
  assert.equal(rig.calls.townEmote.length, 0);

  // Once unlocked in Timber Lodge, Backflip loses lock badge and fires immediately!
  rig.player.owned.push("emote:backflip");
  wheel.refresh();
  assert.equal(backflip.getAttribute("data-locked"), "false");
  backflip.click();
  assert.deepEqual(rig.calls.townEmote, ["backflip"]);
  assert.deepEqual(rig.calls.live, [7]);
  assert.equal(wheel.el.hidden, true);
});

test("lodge emote button opens wheel and plays kid.emote directly", () => {
  const rig = setupRig([]);
  rig.window.SD.App.mode = "lodge";
  rig.lodgeEmoteBtn.click();
  const wheel = rig.window.SD.AAAUI.getEmoteWheel();
  assert.equal(wheel.el.hidden, false);

  const items = wheel.el.queryAll((x) => x.className.includes("sd-ew-item") && x.getAttribute("data-emote-id"));
  items[2].click(); // Clap
  assert.deepEqual(rig.calls.kidEmote, ["clap"]);
  assert.deepEqual(rig.calls.voice, ["clap"]);
  assert.equal(wheel.el.hidden, true);
});
