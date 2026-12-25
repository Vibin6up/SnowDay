/* Tests for js/net/houses.js (SD.Houses) and js/net/stickers.js (SD.Stickers):
   street switcher state, claim handling (409/429), ghost-street fallback,
   closed 8-sticker picker, reduceMotion, >=44px targets, and zero free-text invariant. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const housesCode = fs.readFileSync("js/net/houses.js", "utf8");
const stickersCode = fs.readFileSync("js/net/stickers.js", "utf8");
const phpCode = fs.readFileSync("server/src/Rt/Neighborhoods.php", "utf8");

function makeElement(tag) {
  const listeners = {};
  const el = {
    tagName: tag.toUpperCase(),
    className: "",
    type: "",
    textContent: "",
    innerHTML: "",
    disabled: false,
    style: {},
    dataset: {},
    attributes: {},
    children: [],
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return this.attributes[k]; },
    appendChild(child) { this.children.push(child); return child; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    async click() {
      for (const fn of listeners.click || []) await fn({ target: this });
    },
  };
  return el;
}

function walk(node, out = []) {
  if (!node) return out;
  out.push(node);
  for (const c of node.children || []) walk(c, out);
  return out;
}

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

function makeSandbox({ reduceMotion = false } = {}) {
  const doc = {
    documentElement: { dataset: { reduceMotion: reduceMotion ? "1" : "0" } },
    createElement: makeElement,
  };
  const win = {
    SD: {},
    localStorage: makeStorage(),
    matchMedia: () => ({ matches: reduceMotion }),
  };
  const ctx = vm.createContext({
    window: win,
    document: doc,
    console,
    Date,
    JSON,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Promise,
    encodeURIComponent,
  });
  vm.runInContext(housesCode, ctx);
  vm.runInContext(stickersCode, ctx);
  return { SD: win.SD, storage: win.localStorage };
}

function sampleStreet(id, seq, layoutIdx, occupiedLots = []) {
  const lots = [];
  for (let lot = 0; lot < 10; lot++) {
    const occ = occupiedLots.find((x) => x.lot === lot);
    lots.push(occ ? { lot, occupied: true, house: occ } : { lot, occupied: false, house: null });
  }
  return {
    neighborhood_id: id,
    seq,
    layout_idx: layoutIdx,
    name_key: "street_" + seq,
    tree_lights: 0,
    tree_goal: 20,
    lot_count: 10,
    occupied_lots: occupiedLots.length,
    free_lots: 10 - occupiedLots.length,
    lots,
  };
}

test("street switcher state, exact teacher notice, and empty-lot free card", async () => {
  const { SD, storage } = makeSandbox();
  const s1 = sampleStreet(1, 1, 1, [{ house_id: 11, lot: 0, owner_id: "kid000000002", is_mine: false }]);
  const s2 = sampleStreet(2, 2, 2, []);
  const calls = [];
  SD.Houses.configure({
    storage,
    api: {
      async send(method, path) {
        calls.push({ method, path });
        return path.includes("/neighborhoods/2/") ? s2 : s1;
      },
    },
  });

  assert.equal(SD.Houses.TEACHER_NOTICE, "🍎 Your teacher can see who is playing and where");
  assert.equal(SD.Houses.FREE_LOT_LABEL, "This lot is free!");

  SD.Houses.setStreets([
    { id: 1, seq: 1, layout_idx: 1 },
    { id: 2, seq: 2, layout_idx: 2 },
  ]);
  const res1 = await SD.Houses.loadStreet(1);
  assert.equal(res1.ok, true);
  assert.equal(SD.Houses.state().activeId, 1);
  assert.equal(SD.Houses.state().street.lots.length, 10);

  const bar = SD.Houses.buildStreetBar(makeElement("div"));
  const nodes = walk(bar);
  assert.ok(nodes.some((n) => n.textContent === "🍎 Your teacher can see who is playing and where"));
  const tabBtns = nodes.filter((n) => n.tagName === "BUTTON");
  assert.equal(tabBtns.length, 2);
  for (const b of tabBtns) {
    assert.ok(parseInt(b.style.minHeight, 10) >= 44);
    assert.ok(parseInt(b.style.minWidth, 10) >= 44);
  }

  const freeCard = SD.Houses.buildLotCard(SD.Houses.state().street.lots[3]);
  const freeNodes = walk(freeCard);
  assert.ok(freeNodes.some((n) => n.textContent === "This lot is free!"));
  const claimBtn = freeNodes.find((n) => n.tagName === "BUTTON");
  assert.equal(claimBtn.disabled, false);
  assert.ok(parseInt(claimBtn.style.minHeight, 10) >= 44);

  const res2 = await SD.Houses.switchStreet(2);
  assert.equal(res2.ok, true);
  assert.equal(SD.Houses.state().activeId, 2);
  assert.equal(calls.at(-1).path, "/neighborhoods/2/houses");
});

test("claim handling: 201 auto-open street, 409 lot_taken, and 429 move_cooldown", async () => {
  const { SD, storage } = makeSandbox();
  let mode = "ok";
  let nowMs = 1_000_000;
  SD.Houses.configure({
    storage,
    now: () => nowMs,
    api: {
      async send() { return sampleStreet(1, 1, 1); },
      async post(path, raw) {
        assert.equal(path, "/neighborhoods/1/claim");
        const body = JSON.parse(raw);
        assert.deepEqual(Object.keys(body), ["lot"]);
        if (mode === "409") throw { status: 409, code: "lot_taken", retry: 0 };
        if (mode === "429") throw { status: 429, code: "move_cooldown", retry: 2400 };
        return {
          house: { house_id: 99, neighborhood_id: 1, lot: body.lot, owner_id: "kid000000001" },
          moved: false,
          opened_street: { id: 2, seq: 2, layout_idx: 2, name_key: "street_2" },
          free_lots: 0,
        };
      },
    },
  });

  await SD.Houses.loadStreet(1);
  const ok = await SD.Houses.claimLot(9, 1);
  assert.equal(ok.ok, true);
  assert.equal(ok.openedStreet.seq, 2);
  assert.equal(SD.Houses.state().streets.length, 2);
  assert.equal(SD.Houses.state().myHouse.lot, 9);

  mode = "409";
  const taken = await SD.Houses.claimLot(4, 1);
  assert.equal(taken.ok, false);
  assert.equal(taken.status, 409);
  assert.equal(taken.code, "lot_taken");
  assert.match(taken.message, /taken/i);

  mode = "429";
  const cool = await SD.Houses.claimLot(5, 1);
  assert.equal(cool.ok, false);
  assert.equal(cool.status, 429);
  assert.equal(cool.code, "move_cooldown");
  assert.equal(cool.retryAfter, 2400);
  assert.equal(SD.Houses.state().cooldownUntil, nowMs + 2_400_000);
  assert.match(cool.message, /40 min/);
});

test("ghost-street read-only fallback when offline or saved mode 503", async () => {
  const { SD, storage } = makeSandbox();
  let online = true;
  let postCalls = 0;
  const liveStreet = sampleStreet(7, 1, 1, [{ house_id: 50, lot: 2, owner_id: "kid000000005", is_mine: false }]);
  SD.Houses.configure({
    storage,
    api: {
      async send() {
        if (!online) throw { status: 0, code: "offline", retry: 0 };
        return liveStreet;
      },
      async post() {
        postCalls++;
        throw { status: 0, code: "offline", retry: 0 };
      },
    },
  });

  await SD.Houses.loadStreet(7);
  online = false;
  const ghost = await SD.Houses.loadStreet(7);
  assert.equal(ghost.ghost, true);
  assert.equal(ghost.readOnly, true);
  assert.equal(SD.Houses.state().mode, "ghost");
  assert.equal(SD.Houses.state().street.lots[2].house.owner_id, "kid000000005");

  const denied = await SD.Houses.claimLot(3, 7);
  assert.equal(denied.ok, false);
  assert.equal(denied.code, "read_only");
  assert.equal(postCalls, 0);

  const freeCard = SD.Houses.buildLotCard(SD.Houses.state().street.lots[3]);
  const btn = walk(freeCard).find((n) => n.tagName === "BUTTON");
  assert.equal(btn.disabled, true);

  // Offline with empty cache still produces safe read-only fallback
  const fresh = makeSandbox();
  fresh.SD.Houses.configure({
    storage: fresh.storage,
    api: { async send() { throw { status: 503, code: "neighborhoods_saved" }; } },
  });
  const emptyGhost = await fresh.SD.Houses.loadStreet(99);
  assert.equal(emptyGhost.ghost, true);
  assert.equal(emptyGhost.readOnly, true);
  assert.equal(emptyGhost.street.lots.length, 10);
});

test("closed 8-sticker picker matches PHP whitelist, enforces 1/day, reduceMotion, and >=44px targets", async () => {
  const m = phpCode.match(/public const STICKERS = \[(.*?)\];/s);
  assert.ok(m, "HouseCalls::STICKERS found");
  const serverIcons = [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);

  const { SD } = makeSandbox({ reduceMotion: true });
  assert.deepEqual([...SD.Stickers.IDS], serverIcons);

  let sentBodies = [];
  let nowMs = Date.UTC(2027, 0, 15, 18, 0, 0);
  SD.Stickers.configure({
    now: () => nowMs,
    api: {
      async post(path, raw) {
        sentBodies.push({ path, body: JSON.parse(raw) });
        return { ok: true, sticker: JSON.parse(raw).sticker, utc_day: "2027-01-15" };
      },
    },
  });

  // Rejects non-whitelisted icons locally without hitting API
  const bad = await SD.Stickers.send(42, "poop");
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "invalid_sticker");
  assert.equal(sentBodies.length, 0);
  assert.equal(SD.Stickers.isAllowed("tree"), false);

  // Render neighbor porch visit
  const neighborHouse = { house_id: 42, lot: 2, owner_id: "kid000000009", is_mine: false };
  const panel = SD.Stickers.renderPorchVisit(makeElement("div"), neighborHouse, {});
  assert.equal(panel.dataset.reduceMotion, "1");
  assert.ok(!panel.className.includes("has-motion"));

  const nodes = walk(panel);
  const stickerBtns = nodes.filter((n) => n.tagName === "BUTTON" && n.dataset.sticker);
  assert.equal(stickerBtns.length, 8);
  assert.deepEqual(stickerBtns.map((b) => b.dataset.sticker), serverIcons);
  for (const b of stickerBtns) {
    assert.equal(b.type, "button");
    assert.ok(parseInt(b.style.minWidth, 10) >= 44);
    assert.ok(parseInt(b.style.minHeight, 10) >= 44);
  }
  // No private sticker counts rendered on neighbor porch
  assert.ok(!nodes.some((n) => n.className.includes("sd-sticker-private")));

  // 1-tap send locks all buttons for today
  await stickerBtns[0].click();
  assert.equal(sentBodies.length, 1);
  assert.equal(sentBodies[0].path, "/houses/42/sticker");
  assert.deepEqual(sentBodies[0].body, { sticker: "snowflake" });
  for (const b of stickerBtns) assert.equal(b.disabled, true);

  // Second send on same UTC day blocked
  const dup = await SD.Stickers.send(42, "star");
  assert.equal(dup.ok, false);
  assert.equal(dup.code, "sticker_limit");

  // Next UTC day allows another sticker
  nowMs = Date.UTC(2027, 0, 16, 0, 0, 1);
  const next = await SD.Stickers.send(42, "cocoa");
  assert.equal(next.ok, true);
  assert.equal(sentBodies.length, 2);

  // Own house shows private sticker summary instead of picker
  const ownPanel = SD.Stickers.renderPorchVisit(makeElement("div"), {
    house_id: 43,
    lot: 0,
    owner_id: "kid000000001",
    is_mine: true,
    stickers: { total: 3, counts: { snowflake: 2, star: 1 } },
  });
  const ownNodes = walk(ownPanel);
  assert.ok(ownNodes.some((n) => n.textContent.includes("Your private porch stickers: 3")));
  assert.equal(ownNodes.filter((n) => n.dataset && n.dataset.sticker && n.tagName === "BUTTON").length, 0);

  // Read-only ghost visit disables all sticker buttons
  const roPanel = SD.Stickers.renderPorchVisit(makeElement("div"), { house_id: 55, lot: 1, owner_id: "kid000000010", is_mine: false }, { readOnly: true });
  const roBtns = walk(roPanel).filter((n) => n.tagName === "BUTTON" && n.dataset.sticker);
  assert.equal(roBtns.length, 8);
  assert.ok(roBtns.every((b) => b.disabled === true));
});

test("zero free-text / chat invariant across DOM and source", () => {
  const { SD } = makeSandbox();
  SD.Houses.setStreets([{ id: 1, seq: 1, layout_idx: 1 }]);
  const bar = SD.Houses.buildStreetBar(makeElement("div"));
  const freeCard = SD.Houses.buildLotCard({ lot: 0, occupied: false, house: null });
  const occCard = SD.Houses.buildLotCard({ lot: 1, occupied: true, house: { house_id: 2, lot: 1, owner_id: "kid000000002", is_mine: false } });
  const porch = SD.Stickers.renderPorchVisit(makeElement("div"), { house_id: 2, lot: 1, owner_id: "kid000000002", is_mine: false });

  for (const root of [bar, freeCard, occCard, porch]) {
    for (const node of walk(root)) {
      assert.ok(!["INPUT", "TEXTAREA", "FORM"].includes(node.tagName), `disallowed element ${node.tagName}`);
      assert.ok(!node.attributes.contenteditable, "disallowed contenteditable");
    }
  }
  for (const src of [housesCode, stickersCode]) {
    assert.ok(!/createElement\(["'](input|textarea|form)["']\)/i.test(src));
    assert.ok(!/contenteditable/i.test(src));
    assert.ok(!/\beval\s*\(/.test(src));
    assert.ok(!/new\s+Function\b/.test(src));
  }
});
