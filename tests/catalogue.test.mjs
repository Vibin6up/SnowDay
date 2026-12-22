/* Everything that can be bought or won, read from the live lists: ids are unique and prices make sense. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadGame, pageScripts, ROOT } from "./lib/game.mjs";

const { SD } = loadGame();
const lists = {
  rides: SD.Rides.LIST, trails: SD.Rides.TRAILS, paints: SD.Rides.PAINTS, pets: SD.Pets.LIST, suits: SD.Kid.SUITS, emotes: SD.Kid.EMOTE_LIST,
  ...Object.fromEntries(Object.entries(SD.Kid.GEAR_SHOP).map(([k, v]) => ["gear " + k, v])),
  ...Object.fromEntries(Object.entries(SD.PORCH_CATALOG).map(([k, v]) => ["porch " + k, v]))
};

for (const [name, list] of Object.entries(lists)) test(name, () => {
  assert.ok(list && list.length, "the list is empty");
  const ids = [...list].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, "an id is used twice: " + ids.filter((x, i) => ids.indexOf(x) !== i));
  for (const x of list) {
    assert.ok(typeof x.id === "string" && x.id && !/\s/.test(x.id), "bad id " + x.id);
    assert.ok(x.name || x.label, x.id + " has no name");
    const price = x.price || 0;
    assert.ok(Number.isInteger(price) && price >= 0, `${x.id} costs ${x.price}`);
    if (x.secretReward) assert.equal(price, 0, x.id + " is a secret reward and has a price");
  }
});

test("rides that need another ride need one that exists", () => {
  const ids = [...SD.Rides.LIST].map((r) => r.id);
  for (const r of SD.Rides.LIST) if (r.needs) assert.ok(ids.includes(r.needs), `${r.id} needs ${r.needs}`);
});

test("games: unique ids, and each has a name and a start", () => {
  const games = [...SD.Games.list()], ids = games.map((g) => g.id);
  assert.ok(games.length >= 9, "only " + games.length + " games");
  assert.equal(new Set(ids).size, ids.length);
  for (const g of games) { assert.ok(g.name, g.id); assert.equal(typeof g.enter, "function", g.id); }
});

test("achievements: unique ids", () => {
  const ids = [...SD.Ach.LIST].map((a) => a.id);
  assert.ok(ids.length); assert.equal(new Set(ids).size, ids.length);
});

test("every script index.html asks for exists", () => {
  for (const f of pageScripts()) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});
