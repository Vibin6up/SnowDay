import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("engine.js adds E.onLiveUpdate / E.offLiveUpdate pause split", () => {
  const src = read("js/core/engine.js");
  assert.match(src, /E\.onLiveUpdate\s*=\s*\(fn\)/);
  assert.match(src, /E\.offLiveUpdate\s*=\s*\(fn\)/);
  assert.match(src, /const liveDt = \(E\.lost \|\| E\.held\) \? 0 : dt;/);
  assert.match(src, /if \(fn\(liveDt, E\.time\) === "done"\) E\.offLiveUpdate\(fn\);/);
  // Live updaters must NOT be gated by E.paused so remotes keep moving during question cards.
  assert.doesNotMatch(src, /liveDt = .*E\.paused/);
});

test("town.js wires capsules, 1-draw atlas, 10 Hz separation, tag dispose, and net hooks without blocking remotes", () => {
  const src = read("js/core/town.js");
  for (const sym of [
    "Town.setPorchLots",
    "Town.setTeacherMod",
    "Town.applyLiveEvent",
    "Town.setStreetLayout",
    "Town.addRemote",
    "Town.updateRemote",
    "Town.removeRemote",
    "Town.remoteIds"
  ]) {
    assert.ok(src.includes(sym), `missing ${sym}`);
  }
  assert.match(src, /const SEP_RADIUS = 0\.9, SEP_HZ = 0\.1;/);
  assert.match(src, /E\.onLiveUpdate\(\(dt, t\) => updateRemotes\(s, dt, t\)\)/);
  assert.match(src, /E\.offLiveUpdate\(s\.liveUpd\)/);
  assert.match(src, /dropCapKit\(s\)/);
  assert.match(src, /if \(map\) \{ map\.dispose\(\);/);
  assert.match(src, /C\.createCapsulePool\(T3\)/);
  assert.match(src, /C\.createNameTagAtlas\(T3,/);
  assert.match(src, /C\.solveSeparation\(sepList, remoteDoors,/);
  assert.match(src, /if \(o\.vis === 1\) \{ if \(remotes\.has\(id\)\) Town\.removeRemote\(id\); return null; \}/);

  // Extract updateRemotes body and ensure it never calls blocked() or nearestFree().
  const start = src.indexOf("function updateRemotes(s, dt, t) {");
  const end = src.indexOf("Town.stats = function () {", start);
  assert.ok(start > 0 && end > start, "updateRemotes bounds not found");
  const body = src.slice(start, end);
  assert.doesNotMatch(body, /\bblocked\s*\(/, "updateRemotes must skip blocked()");
  assert.doesNotMatch(body, /\bnearestFree\s*\(/, "updateRemotes must skip nearestFree()");
  // Must not call updateRemotes from paused main Town update().
  const mainUpdCall = src.match(/\n\s+updateRemotes\(s, dt, t\);/);
  assert.equal(mainUpdCall, null, "updateRemotes must run only via E.onLiveUpdate");
});

test("main.js lazy-loads js/net/*.js behind flag/loopback; index.html stays clean", () => {
  const html = read("index.html");
  const main = read("js/main.js");
  assert.doesNotMatch(html, /src="js\/net\//, "index.html must not eagerly load js/net/*.js");
  assert.match(main, /if \(!loop && \(flag === "off" \|\| !\(SD\.Account && SD\.Account\.user\)\)\) return;/);
  assert.match(main, /const NET_SCRIPTS = \[/);
  assert.match(main, /js\/net\/proto\.js/);
  assert.match(main, /js\/net\/capsules\.js/);
  assert.match(main, /js\/net\/live\.js/);
  assert.match(main, /js\/net\/teacher_mod\.js/);
  assert.match(main, /js\/net\/porch_audio\.js/);
  assert.match(main, /js\/net\/street_events\.js/);
  assert.match(main, /if \(mode !== "hub" \|\| !SD\.Town \|\| !r \|\| r\.invisible \|\| r\.vis === 1\) return;/);
  assert.match(main, /startLiveTownIfEnabled\(\);/);
  const stops = main.match(/stopLiveTown\(\);/g) || [];
  assert.ok(stops.length >= 4, `expected >=4 stopLiveTown() calls, got ${stops.length}`);
});

test("make_web.py keeps default pilot CSP unchanged and appends relay host when --relay is set", () => {
  const out = execFileSync("python3", [
    "-c",
    [
      "import importlib.util",
      "spec = importlib.util.spec_from_file_location('make_web', 'tools/make_web.py')",
      "mw = importlib.util.module_from_spec(spec)",
      "spec.loader.exec_module(mw)",
      "assert mw.csp_for('') == mw.CSP",
      "assert 'wss://' not in mw.csp_for('')",
      "r = mw.csp_for('rt.school.example')",
      "assert \"connect-src 'self' https://accounts.google.com/gsi/ wss://rt.school.example https://rt.school.example;\" in r",
      "print('ok')"
    ].join(";")
  ], { cwd: ROOT, encoding: "utf8" });
  assert.equal(out.trim(), "ok");
});

test("Flags.php defaults remain OFF", () => {
  const flags = read("server/src/Core/Flags.php");
  for (const [k, v] of [
    ["ledger_enforce", "'off'"],
    ["parent_approval", "'off'"],
    ["student_signup", "'pilot'"],
    ["accounts_mode", "'off'"],
    ["neighborhoods", "'off'"],
    ["mp_snowball", "'off'"]
  ]) {
    const re = new RegExp(`'${k}'\\s*=>\\s*\\[.*?,\\s*${v}\\]`);
    assert.match(flags, re, `Flags.php default for ${k} changed`);
  }
});
