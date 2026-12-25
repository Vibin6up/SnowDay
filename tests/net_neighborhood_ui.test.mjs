import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function loadClassic(files) {
  const ctx = {
    window: { SD: {} },
    console,
    Date,
    Math,
    JSON,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    Promise
  };
  ctx.globalThis = ctx;
  ctx.SD = ctx.window.SD;
  vm.createContext(ctx);
  for (const f of files) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  return ctx.window.SD;
}

test("neighborhood_ui createLoopMock serves 3 streets x 10 lots, claim, and sticker", async () => {
  const SD = loadClassic([
    "js/net/layouts.js",
    "js/net/houses.js",
    "js/net/stickers.js",
    "js/net/arena_doors.js",
    "js/net/neighborhood_ui.js"
  ]);
  const mock = SD.NeighborhoodUI.createLoopMock();
  const list = await mock.send("GET", "/neighborhoods");
  assert.equal(list.streets.length, 3);
  assert.deepEqual(Array.from(list.streets.map((s) => s.layout_idx)), [0, 1, 2]);

  const s1 = await mock.send("GET", "/neighborhoods/101/houses");
  assert.equal(s1.lots.length, 10);
  assert.equal(s1.occupied_lots, 5);
  assert.equal(s1.free_lots, 5);
  assert.equal(s1.lots[0].house.is_mine, true);
  assert.equal(s1.lots[0].house.stickers.total, 5);
  assert.equal(s1.lots[1].house.stickers, undefined, "neighbors must never expose private sticker counts");

  // Claiming a neighbor's occupied lot returns 409
  await assert.rejects(() => mock.send("POST", "/neighborhoods/101/claim", JSON.stringify({ lot: 1 })), (e) => e.status === 409);

  // Claiming a free lot moves my house cleanly
  const claimed = await mock.send("POST", "/neighborhoods/101/claim", JSON.stringify({ lot: 3 }));
  assert.equal(claimed.moved, true);
  assert.equal(claimed.house.lot, 3);
  const after = await mock.send("GET", "/neighborhoods/101/houses");
  assert.equal(after.lots[0].occupied, false);
  assert.equal(after.lots[3].occupied, true);
  assert.equal(after.lots[3].house.is_mine, true);

  // Leaving a closed-set sticker works
  const st = await mock.send("POST", "/houses/501/sticker", JSON.stringify({ sticker: "star" }));
  assert.equal(st.ok, true);
  assert.equal(st.sticker, "star");
});

test("neighborhood_ui mounts headless, syncs layouts/porch audio/tree, and has zero grade/level leaks", async () => {
  const SD = loadClassic([
    "js/net/layouts.js",
    "js/net/houses.js",
    "js/net/stickers.js",
    "js/net/arena_doors.js",
    "js/net/neighborhood_ui.js"
  ]);
  const calls = { layout: null, mount: 0, tree: null, porchLots: 0 };
  const fakeTown = {
    setStreetLayout: (li) => { calls.layout = li; },
    mountNeighborhood: (lots, houses, opts) => { calls.mount++; calls.lotsLen = lots.length; calls.opts = opts; },
    setNeighborhoodTree: (l, g) => { calls.tree = [l, g]; },
    setPorchLots: (pl) => { calls.porchLots = pl.length; },
    unmountNeighborhood: () => { calls.unmounted = true; }
  };
  const ctrl = SD.NeighborhoodUI.mount({ loop: true, flag: "live", town: fakeTown, mpSnowball: "on" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls.layout, 0);
  assert.equal(calls.lotsLen, 10);
  assert.deepEqual(Array.from(calls.tree), [12, 20]);
  assert.ok(calls.porchLots >= 2);
  assert.equal(ctrl.shouldShowSnowballDoors(), true);

  // Switching to street 102 updates layout_idx to 1 (Pine Loop)
  await ctrl.switchStreet(102);
  assert.equal(calls.layout, 1);
  assert.equal(SD.NeighborhoodUI.layoutLabel(1), "Pine Loop");

  SD.NeighborhoodUI.unmount();
  assert.equal(calls.unmounted, true);
});

test("main.js keeps neighborhood_ui.js lazy behind flag/loopback and town.js stays conflict-clean", () => {
  const main = read("js/main.js");
  const html = read("index.html");
  const town = read("js/core/town.js");
  assert.doesNotMatch(html, /src="js\/net\//, "index.html must not eagerly load js/net/*.js");
  assert.ok(main.includes('"js/net/neighborhood_ui.js"'), "main.js NET_SCRIPTS must include neighborhood_ui.js");
  assert.ok(main.includes("SD.NeighborhoodUI.mount("), "main.js must mount SD.NeighborhoodUI");
  assert.ok(main.includes("SD.NeighborhoodUI.shouldShowSnowballDoors"), "main.js must gate Snowball Arena doors");
  assert.ok(main.includes("SD.TeacherMod.createController("), "main.js must wire SD.TeacherMod");
  assert.ok(town.includes("Town.mountNeighborhood = function"));
  assert.ok(town.includes("Town.unmountNeighborhood = function"));
  assert.ok(town.includes("Town.setNeighborhoodTree = function"));
  assert.ok(town.includes("Town.neighborhoodState = function"));
  assert.ok(town.includes("unmountNeighborhood(s);"));
  // Zero chat/free-text inputs or visible grade labels in neighborhood_ui.js
  const ui = read("js/net/neighborhood_ui.js");
  assert.doesNotMatch(ui, /<input|<textarea|grade\s*[1-5]|reading level|math level/i);
  // Real API forwards X-SD-CSRF header on mutations, main.js matches Caller.php staff check, town.js uses SD.Kit.instance safely
  assert.ok(ui.includes('opts.headers["X-SD-CSRF"] = SD.Net.csrf'), "realApi must forward X-SD-CSRF");
  assert.ok(main.includes('u.role === "owner" || (u.role === "teacher" && u.approval === "approved")'), "main.js userRole must match Caller.php");
  assert.ok(town.includes("SD.Kit.instance(a)"), "buildOccupiedCabin must use SD.Kit.instance");
  assert.ok(!town.includes("a.scene.clone"), "buildOccupiedCabin must not assume a.scene");
  assert.ok(town.includes("if (kg && kg.parent) kg.parent.remove(kg);"), "unmountNeighborhood must detach shared Kit instances before dispose");
  assert.ok(town.includes("STATIC.pilotNeighbors.visible = false"), "mountNeighborhood must hide static pilot neighbor cottages");
  assert.ok(town.includes("STATIC.pilotNeighbors.visible = true"), "unmountNeighborhood must restore static pilot neighbor cottages");
  assert.ok(town.includes("Town.walkToPoint = function"), "town.js must expose walkToPoint for Map/Street Switcher");
  assert.ok(ui.includes("/me/class/people"), "neighborhood_ui.js must hydrate neighbor display names");
});
