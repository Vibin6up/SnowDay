/* The speed numbers and the speed lap (js/core/perf.js): never loaded by accident, and never near a saved player.
   The lap itself runs in tools/perf_lap.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const budgets = JSON.parse(read("tests/perf/budgets.json"));

/** A page as far as util.js and perf.js need one before the game starts. */
function page(search) {
  class Storage {
    constructor(o) { Object.defineProperty(this, "real", { value: new Map(Object.entries(o)) }); }
    getItem(k) { return this.real.get(k) ?? null; } setItem(k, v) { this.real.set(k, String(v)); } removeItem(k) { this.real.delete(k); }
    clear() { this.real.clear(); } key(i) { return [...this.real.keys()][i] ?? null; } get length() { return this.real.size; }
  }
  const written = [], asked = [], win = {
    Storage, localStorage: new Storage({ "snowDay.v1": "real players" }), sessionStorage: new Storage({}), performance, setTimeout: () => 0, addEventListener() {}, requestAnimationFrame: () => 0,
    location: { search }, document: { querySelector: () => null, getElementById: () => null, write: (t) => written.push(t), readyState: "loading" }, fetch: (u) => { asked.push(u); return Promise.resolve("ok"); }
  };
  win.window = win; vm.createContext(win);
  vm.runInContext(read("js/core/util.js"), win);
  return { win, written, asked, perf: () => vm.runInContext(read("js/core/perf.js"), win) };
}

test("a normal visit never asks for perf.js", () => {
  assert.ok(!read("index.html").includes("perf.js"));
  for (const s of ["", "?join=ABC", "?perf", "?perf=0", "?myperf=1", "?perf=100"]) assert.deepEqual(page(s).written, [], s);
  for (const s of ["?perf=1", "?perf=lap", "?a=b&perf=lap&hold=1"]) assert.equal(page(s).written.length, 1, s);
});

test("the lap keeps everything in memory and does not call the server", async () => {
  const p = page("?perf=lap"), L = p.win.localStorage; p.perf();
  assert.equal(JSON.parse(L.getItem("snowDay.v1")).players[0].id, "speed-lap");   // the made-up player, not the real one
  L.setItem("snowDay.v1", "changed"); L.setItem("new", 1); assert.equal(L.getItem("new"), "1"); L.removeItem("snowDay.v1"); L.clear(); assert.equal(L.length, 0);
  assert.deepEqual([...L.real], [["snowDay.v1", "real players"]]); assert.equal(p.win.sessionStorage.real.size, 0);
  await assert.rejects(p.win.fetch("/api/v1/bootstrap")); assert.equal(await p.win.fetch("assets/x.json"), "ok"); assert.deepEqual(p.asked, ["assets/x.json"]);
});

test("the panel alone leaves the storage and the network as they are", () => {
  const p = page("?perf=1"), f = p.win.fetch; p.perf();
  assert.equal(p.win.localStorage.getItem("snowDay.v1"), "real players"); assert.equal(p.win.fetch, f);
});

const registeredGames = () => fs.readdirSync(path.join(ROOT, "js/games"))
  .filter((f) => f.endsWith(".js") && read(`js/games/${f}`).includes("SD.Games.register("))
  .map((f) => f.replace(".js", ""));

test("the lap knows how to play every game", () => {
  const src = read("js/core/perf.js"), games = registeredGames();
  for (const g of games) { const m = new RegExp(`\\b${g}: "(SD_\\w+_TEST)"`).exec(src); assert.ok(m, `${g} is missing in HOOKS`); assert.ok(read(`js/games/${g}.js`).includes("window." + m[1]), `${g} has no ${m[1]}`); }
});

test("the budget file is complete, and its marks are the ones on the last screen", () => {
  const p = page("?perf=1"); p.perf();
  assert.equal(JSON.stringify(p.win.SD.Perf.MARKS), JSON.stringify(budgets.marks));
  const games = registeredGames();
  for (const [name, m] of Object.entries(budgets.machines)) {
    assert.ok(m.what, name); const places = Object.keys(m.places);
    if (!places.length) { assert.equal(m.chip, "", `${name} has no numbers yet, so it names no chip`); continue; }
    assert.ok(m.chip && m.drawing && m.taken && m.screen, `${name} must say where its numbers come from`);
    for (const id of ["title", "town", "walk", ...games, "lodge", "closet", "again", "still"]) assert.ok(m.places[id] && m.places[id].calls > 0, `${name}: ${id}`);
  }
});
