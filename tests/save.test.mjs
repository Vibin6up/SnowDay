/* Saved players and settings: old saves keep loading, damaged ones never stop the game. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadGame, SAVE_KEY } from "./lib/game.mjs";

const fixture = (name) => fs.readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));
/** Load a save, then save it and load it again, as two visits to the game would. */
function visits(saved) {
  const a = loadGame({ saved }); a.SD.save.load();
  const first = plain({ players: a.SD.save.players, settings: a.SD.save.settings });
  a.SD.save.persist(); a.SD.save.flush();   // persist() alone writes a moment later
  const b = loadGame({ saved: a.storage.getItem(SAVE_KEY) }); b.SD.save.load();
  return { SD: a.SD, first, second: plain({ players: b.SD.save.players, settings: b.SD.save.settings }) };
}

test("a first-version save keeps its player, coins and results", () => {
  const { first } = visits(fixture("save-v1.json"));
  const p = first.players[0];
  assert.equal(first.players.length, 2);
  assert.equal(p.id, "old1"); assert.equal(p.name, "Ada"); assert.equal(p.coins, 37); assert.equal(p.grade, 2);
  assert.equal(p.stats.plays.sled, 4); assert.equal(p.stats.best.sled, 12);
  assert.equal(p.look.hairStyle, "buns");
  assert.ok(Array.isArray(p.owned));
});

test("first-version speech rate was a multiplier: normal stays normal", () => {
  const { first } = visits(fixture("save-v1.json"));
  assert.equal(first.settings.speechRate, 0.93);
});

test("a version 2 save keeps bought items, ride, pet, porch and daily results", () => {
  const { SD, first } = visits(fixture("save-v2.json"));
  const p = first.players[0];
  assert.deepEqual([...p.owned].sort(), ["pet:fox", "ride:skates", "ride:skis"]);
  assert.equal(p.equip.ride, "skis"); assert.equal(p.equip.pet, "fox");
  assert.equal(p.porch.spots.lawnLeft, "snow_lantern");
  assert.deepEqual(p.stats.daily["2025-12-01"].skills.m3_mult.slice(0, 2), [3, 4]);
  assert.equal(first.settings.skills.m3_area, false);
  assert.ok(SD.save.ownsRide("skis", SD.save.players[0]));
});

test("the old 2-minute fight default becomes 1 minute, a teacher's own choice stays", () => {
  const at = (fightRound) => visits(JSON.stringify({ players: [], settings: { v: 2, fightRound } })).first.settings.fightRound;
  assert.equal(at(120), 60);
  assert.equal(at(90), 90);
});

test("loading, saving and loading again changes nothing", () => {
  for (const f of ["save-v1.json", "save-v2.json"]) { const v = visits(fixture(f)); assert.deepEqual(v.second, v.first, f); }
});

test("damaged saves do not throw and leave a usable game", () => {
  for (const saved of ["", "{", "null", "[]", "42", '{"players":7}', '{"players":[{"name":"Ada","coi']) {
    const { SD } = loadGame({ saved });
    assert.doesNotThrow(() => SD.save.load(), saved);
    assert.ok(Array.isArray(SD.save.players), saved);
    assert.equal(typeof SD.save.settings.qCount, "number", saved);
  }
});

test("nonsense inside a player is repaired", () => {
  const { SD } = loadGame();
  const p = SD.save.normPlayer({ name: "A name far too long for the badge", grade: 99, coins: -5, subject: "art", owned: "all", equip: [], stats: null, look: { hat: "no-such-hat" }, porch: 3, access: "yes" });
  assert.ok(p.name.length <= 14); assert.ok(p.grade >= 1 && p.grade <= 5); assert.equal(p.coins, 0);
  assert.ok(SD.save.SUBJECTS.includes(p.subject)); assert.equal(p.owned.length, 0); assert.ok(p.id);
  assert.notEqual(p.look.hat, "no-such-hat");
  assert.equal(SD.save.normPlayer({ coins: "NaN" }).coins, 0);
});

test("a full or blocked storage does not stop the game", () => {
  const full = () => { throw new Error("QuotaExceededError"); };
  const { SD } = loadGame({ storage: { getItem: () => null, setItem: full, removeItem() {} } });
  assert.doesNotThrow(() => { SD.save.load(); SD.save.persist(); });
  assert.equal(SD.save.canSave, false);
});

test("buying: pays once, never on credit", () => {
  const { SD } = loadGame(); const S = SD.save;
  S.player = S.normPlayer({ name: "Ada", coins: 50 }); S.players.push(S.player);
  assert.equal(S.buy("pet:fox", 75), false); assert.equal(S.player.coins, 50);
  assert.equal(S.buy("ride:skates", 30), true); assert.equal(S.player.coins, 20);
  assert.equal(S.buy("ride:skates", 10), false, "already owned"); assert.equal(S.player.coins, 20);
  assert.ok(S.ownsRide("skates"));
});
