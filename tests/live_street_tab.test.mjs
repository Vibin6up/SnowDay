/* Checks LiveStreet Teacher Dashboard wiring: strictly hidden when neighborhoods === "off",
 * lazy-loaded when "saved" or "live", zero PII/levels, and Ghost Mode / moderation payload safety. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Minimal browser stubs before importing teach/js/live_street.js (matches differentiation_ui.test.mjs).
globalThis.location ??= { search: "", hash: "", hostname: "snowday.example", pathname: "/teach/" };
globalThis.document ??= {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  getElementById() { return null; }
};
globalThis.window ??= globalThis;
globalThis.self ??= globalThis;
const realSetInterval = globalThis.setInterval;
globalThis.setInterval = () => 0;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.navigator ??= { onLine: true };

const savedBC = globalThis.BroadcastChannel;
delete globalThis.BroadcastChannel;
const {
  VIS_INVISIBLE,
  VIS_VISIBLE,
  TRANSPARENCY_NOTE,
  LAYOUT_OPTIONS,
  EVENT_ACTIONS,
  layoutLabel,
  resolveNeighborhoodsMode,
  isNeighborhoodsEnabled,
  createStreetPanelState,
  reduceStreetState,
  filterVisiblePresence,
  buildModPayload,
  buildMoveHousePayload
} = await import("../teach/js/live_street.js");
if (savedBC !== undefined) globalThis.BroadcastChannel = savedBC;
globalThis.setInterval = realSetInterval;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("LiveStreet stays strictly gated behind neighborhoods !== off in classpage.js and shell.js", () => {
  const classpage = readFileSync(path.join(ROOT, "teach/js/classpage.js"), "utf8");
  const shell = readFileSync(path.join(ROOT, "teach/js/shell.js"), "utf8");
  assert.match(shell, /settings\|setup\|reports\|street/);
  assert.match(classpage, /lazy\(\(\) => withLooks\(import\("\.\/live_street\.js"\)\)/);
  assert.match(classpage, /streetOn && link\("street", "home", "Live Street"\)/);
  assert.match(classpage, /tab === "street" && streetOn \? html`<\$\{LiveStreet\}/);

  assert.equal(resolveNeighborhoodsMode({}, {}), "off");
  assert.equal(isNeighborhoodsEnabled({}, {}), false);
  assert.equal(isNeighborhoodsEnabled({ info: { flags_json: '{"neighborhoods":"saved"}' } }, {}), true);
  assert.equal(isNeighborhoodsEnabled({ flags: { neighborhoods: "live" } }, {}), true);
  assert.equal(isNeighborhoodsEnabled({}, { flags: { neighborhoods: "live" } }), true);
  assert.equal(isNeighborhoodsEnabled({}, { flags: { neighborhoods: "off" } }), false);
});

test("LiveStreet state handles lot_count, occupied_lots, Ghost Mode, canonical layout names, and Send Home", () => {
  const st0 = createStreetPanelState({
    streets: [{ id: 12, seq: 1, layout_idx: 1, lot_count: 10, occupied_lots: 3, present_count: 4 }]
  });
  assert.equal(st0.streets[0].lots_count, 10);
  assert.equal(st0.streets[0].occupied_lots, 3);
  assert.equal(st0.transparencyNote, TRANSPARENCY_NOTE);
  assert.deepEqual(LAYOUT_OPTIONS, [
    [0, "Maple Crescent"],
    [1, "Pine Loop"],
    [2, "Aurora Lane"]
  ]);
  assert.equal(layoutLabel(0), "Maple Crescent");
  assert.equal(layoutLabel(1), "Pine Loop");
  assert.equal(layoutLabel(2), "Aurora Lane");

  const src = readFileSync(path.join(ROOT, "teach/js/live_street.js"), "utf8");
  assert.match(src, /sendMod\("send_home", quietTarget\)/);
  assert.match(src, />Send Home</);

  const st1 = reduceStreetState(st0, { type: "set_vis", vis: VIS_INVISIBLE });
  assert.equal(st1.vis, VIS_INVISIBLE);
  const st2 = reduceStreetState(st1, { type: "set_layout", nid: 12, layout_idx: 2 });
  assert.equal(st2.streets[0].layout_idx, 2);

  const visible = filterVisiblePresence([
    { id: "t1", role: "staff", vis: VIS_INVISIBLE, q_grade_math: 3 },
    { id: "t2", role: "staff", vis: VIS_VISIBLE, email: "a@b.example" },
    { id: "s1", role: "student", level: 4 }
  ]);
  assert.equal(visible.length, 2);
  assert.ok(visible.every((p) => !("level" in p) && !("email" in p) && !("q_grade_math" in p)));
});

test("LiveStreet moderation & move-house payloads validate cleanly", () => {
  assert.deepEqual(buildModPayload({ cid: "c123", act: "eyes_up" }), { cid: "c123", all: true, act: "eyes_up", ttl: 300 });
  assert.deepEqual(buildModPayload({ cid: "c123", act: "release" }), { cid: "c123", all: true, act: "release", ttl: 0 });
  assert.deepEqual(buildModPayload({ cid: "c123", act: "quiet", target: "s1" }), { cid: "c123", target: "s1", act: "quiet", ttl: 300 });
  assert.deepEqual(buildModPayload({ cid: "c123", act: "gather" }), { cid: "c123", all: true, act: "gather", ttl: 60 });
  assert.deepEqual(buildModPayload({ cid: "c123", act: "class_blizzard" }), { cid: "c123", all: true, act: "class_blizzard", ttl: 180 });
  assert.ok(EVENT_ACTIONS.some((e) => e.act === "class_blizzard" && e.label === "Class Blizzard"));
  assert.ok(EVENT_ACTIONS.some((e) => e.act === "aurora"));
  assert.ok(EVENT_ACTIONS.some((e) => e.act === "tree_lighting"));
  assert.ok(EVENT_ACTIONS.some((e) => e.act === "goal_fireworks"));
  assert.ok(EVENT_ACTIONS.some((e) => e.act === "lantern_walk"));
  const src = readFileSync(path.join(ROOT, "teach/js/live_street.js"), "utf8");
  assert.match(src, /Class Blizzard/);
  assert.throws(() => buildModPayload({ cid: "c123", act: "chat" }));
  assert.deepEqual(buildMoveHousePayload({ nid: 12, lotNo: 4, maxLots: 10 }), { neighborhood_id: 12, lot_no: 4 });
  assert.throws(() => buildMoveHousePayload({ nid: 12, lotNo: 11, maxLots: 10 }));
});
