/* Tests for SD.WeatherDirector (Wave 5 #20): story-arc moods, smooth blends,
   teacher timeOfDay override lock, calm/reduceMotion clamping, deterministic
   multiplayer server-time parity, zero-DOM/Three.js, and zero-alloc identity. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "js/core/weather_director.js"), "utf8");
const SCRIPT = new vm.Script(SRC, { filename: "js/core/weather_director.js" });

const EXPECTED_KEYS = [
  "mood",
  "nextMood",
  "blend01",
  "skyPreset",
  "snowRate",
  "windX",
  "windZ",
  "fogDensity",
  "aurora01",
  "lampWarmth01",
  "hearthGlow01",
  "soundMood"
];

function loadDirector(extraSD) {
  const win = { SD: extraSD || {} };
  win.window = win;
  const ctx = vm.createContext(win);
  SCRIPT.runInContext(ctx);
  return { SD: win.SD, WD: win.SD.WeatherDirector };
}

test("loads cleanly with zero DOM and zero Three.js globals", () => {
  const { WD } = loadDirector();
  assert.ok(WD);
  assert.equal(typeof WD.update, "function");
  assert.equal(typeof WD.sampleAtServerMs, "function");
  assert.equal(typeof WD.setCalm, "function");
  assert.equal(typeof WD.setReduceMotion, "function");
  assert.equal(typeof WD.setTimeOfDay, "function");
  assert.deepEqual(Object.keys(WD.getState()).sort(), EXPECTED_KEYS.slice().sort());
});

test("cycles through all 5 winter story-arc moods and wraps cleanly", () => {
  const { WD } = loadDirector();
  const seen = [];
  const total = WD.getCycleDuration();
  assert.equal(total, 840);
  const expected = ["crisp_sunny", "golden_hour", "cozy_flurry", "aurora_twilight", "starlight_calm"];
  assert.deepEqual([...WD.getMoods()], expected);

  const step = 10;
  for (let t = 0; t < total; t += step) {
    const s = WD.update(t === 0 ? 0 : step);
    if (seen[seen.length - 1] !== s.mood) seen.push(s.mood);
    assert.ok(s.blend01 >= 0 && s.blend01 <= 1);
    assert.ok(s.snowRate >= 0 && s.snowRate <= 1);
    assert.ok(s.fogDensity >= 0 && s.fogDensity <= 1);
    assert.ok(s.aurora01 >= 0 && s.aurora01 <= 1);
    assert.ok(s.lampWarmth01 >= 0 && s.lampWarmth01 <= 1);
    assert.ok(s.hearthGlow01 >= 0 && s.hearthGlow01 <= 1);
    assert.ok(["morning", "midday", "afternoon", "twilight"].includes(s.skyPreset));
    assert.equal(typeof s.soundMood, "string");
  }
  assert.deepEqual(seen, expected);

  // Wrap around back to crisp_sunny
  const wrapped = WD.update(step);
  assert.equal(wrapped.mood, "crisp_sunny");
});

test("mood profiles match winter story-arc character", () => {
  const { WD } = loadDirector();
  const crisp = { ...WD.setMood("crisp_sunny", 0.2) };
  const golden = { ...WD.setMood("golden_hour", 0.2) };
  const flurry = { ...WD.setMood("cozy_flurry", 0.2) };
  const aurora = { ...WD.setMood("aurora_twilight", 0.2) };
  const starlight = { ...WD.setMood("starlight_calm", 0.2) };

  assert.equal(crisp.skyPreset, "midday");
  assert.equal(crisp.aurora01, 0);
  assert.equal(golden.skyPreset, "afternoon");
  assert.ok(golden.lampWarmth01 > crisp.lampWarmth01);
  assert.ok(flurry.snowRate > golden.snowRate && flurry.snowRate > starlight.snowRate);
  assert.ok(flurry.hearthGlow01 > crisp.hearthGlow01);
  assert.equal(aurora.skyPreset, "twilight");
  assert.ok(aurora.aurora01 > 0.8);
  assert.ok(aurora.lampWarmth01 > 0.9);
  assert.equal(starlight.skyPreset, "twilight");
  assert.ok(starlight.snowRate < flurry.snowRate);
  assert.equal(starlight.lampWarmth01, 1);
  assert.equal(starlight.hearthGlow01, 1);
});

test("smooth monotonic blend transition between consecutive moods", () => {
  const { WD } = loadDirector();
  WD.setMood("cozy_flurry", 0.5);
  // Advance to start of transition (duration 150, transition 36 => hold 114)
  let s = WD.update(39);
  assert.equal(s.mood, "cozy_flurry");
  assert.equal(s.nextMood, "aurora_twilight");
  assert.equal(s.blend01, 0);

  let prevBlend = 0;
  let prevAurora = s.aurora01;
  let maxAuroraStep = 0;
  for (let i = 0; i < 36; i++) {
    s = WD.update(1);
    if (s.mood === "cozy_flurry") {
      assert.ok(s.blend01 >= prevBlend, "blend01 must rise monotonically");
      assert.ok(s.aurora01 >= prevAurora, "aurora01 must fade in monotonically");
      maxAuroraStep = Math.max(maxAuroraStep, s.aurora01 - prevAurora);
      prevBlend = s.blend01;
      prevAurora = s.aurora01;
    }
  }
  assert.ok(maxAuroraStep < 0.06, `transition step too abrupt: ${maxAuroraStep}`);
  assert.equal(s.mood, "aurora_twilight");
  assert.equal(s.skyPreset, "twilight");
  assert.equal(s.blend01, 0);
});

test("respects teacher timeOfDay overrides via API and SD.save.settings", () => {
  const sd = { save: { settings: { timeOfDay: "cycle" } } };
  const { WD } = loadDirector(sd);

  for (const [tod, expectedMood] of [
    ["morning", "crisp_sunny"],
    ["midday", "crisp_sunny"],
    ["afternoon", "golden_hour"],
    ["twilight", "aurora_twilight"]
  ]) {
    WD.setTimeOfDay(tod);
    const s = WD.update(500);
    assert.equal(WD.getTimeOfDay(), tod);
    assert.equal(s.mood, expectedMood);
    assert.equal(s.nextMood, expectedMood);
    assert.equal(s.blend01, 0);
    assert.equal(s.skyPreset, tod);
  }

  // Teacher pinned setting in SD.save.settings always wins and is never fought
  sd.save.settings.timeOfDay = "twilight";
  WD.setTimeOfDay("cycle");
  const locked = WD.update(900);
  assert.equal(WD.getTimeOfDay(), "twilight");
  assert.equal(locked.skyPreset, "twilight");
  assert.equal(locked.mood, "aurora_twilight");
  assert.equal(locked.nextMood, "aurora_twilight");
  assert.equal(locked.blend01, 0);

  // Returning SD.save.settings.timeOfDay to "cycle" resumes story arc
  sd.save.settings.timeOfDay = "cycle";
  WD.setMood("golden_hour", 0.9);
  const resumed = WD.update(1);
  assert.equal(WD.getTimeOfDay(), "cycle");
  assert.equal(resumed.nextMood, "cozy_flurry");
});

test("setCalm and setReduceMotion clamp snow, slow wind & transitions, and suppress gusts", () => {
  const { WD } = loadDirector();
  const normal = WD.create({ seed: 17 });
  const calm = WD.create({ seed: 17 });
  const reduced = WD.create({ seed: 17 });

  calm.setCalm(true);
  reduced.setReduceMotion(true);

  assert.equal(calm.isCalm(), true);
  assert.equal(reduced.isReduceMotion(), true);

  // Check cozy_flurry peak clamping and gust suppression across full flurry span
  for (let i = 0; i < 60; i++) {
    const tMs = (330 + i * 2.5) * 1000;
    const sn = normal.sampleAtServerMs(tMs, 17);
    const sc = calm.sampleAtServerMs(tMs, 17);
    const sr = reduced.sampleAtServerMs(tMs, 17);

    const wn = Math.hypot(sn.windX, sn.windZ);
    const wc = Math.hypot(sc.windX, sc.windZ);
    const wr = Math.hypot(sr.windX, sr.windZ);

    assert.ok(sc.snowRate <= 0.28 && sc.snowRate >= 0.06);
    assert.ok(sr.snowRate <= 0.28 && sr.snowRate >= 0.06);
    assert.ok(sc.snowRate < sn.snowRate);
    assert.ok(wc <= 0.14 + 1e-9 && wc < wn);
    assert.ok(wr <= 0.14 + 1e-9 && wr < wn);
    assert.ok(sc.fogDensity <= 0.36);
    assert.ok(sr.fogDensity <= 0.36);
  }

  // Transition speed slows to 0.5x in calm / reduceMotion
  normal.setMood("crisp_sunny", 0);
  calm.setMood("crisp_sunny", 0);
  reduced.setMood("crisp_sunny", 0);
  assert.equal(normal.update(180).mood, "golden_hour");
  assert.equal(calm.update(180).mood, "crisp_sunny");
  assert.equal(reduced.update(180).mood, "crisp_sunny");
  assert.equal(calm.update(180).mood, "golden_hour");
  assert.equal(reduced.update(180).mood, "golden_hour");
});

test("sampleAtServerMs is deterministic and matches across multiplayer peers", () => {
  const { WD } = loadDirector();
  const peerA = WD.create({ seed: 101 });
  const peerB = WD.create({ seed: 999 });
  peerA.update(412.5);
  peerB.update(17.25);

  const timestamps = [0, 12345, 330000, 512789, 1766620322000, -45000];
  for (const ms of timestamps) {
    const a = { ...peerA.sampleAtServerMs(ms, 42) };
    const b = { ...peerB.sampleAtServerMs(ms, 42) };
    assert.deepEqual(a, b, `parity mismatch at serverMs=${ms}`);
  }

  // Different seeds produce different phase/wind offsets
  const sSeed1 = { ...peerA.sampleAtServerMs(1766620322000, 1) };
  const sSeed2 = { ...peerA.sampleAtServerMs(1766620322000, 2) };
  assert.notDeepEqual(sSeed1, sSeed2);

  // Seamless wrap at exact cycle duration boundary
  const c0 = { ...peerA.sampleAtServerMs(123456, 77) };
  const c1 = { ...peerA.sampleAtServerMs(123456 + WD.getCycleDuration() * 1000, 77) };
  for (const k of EXPECTED_KEYS) {
    if (typeof c0[k] === "number") {
      assert.ok(Math.abs(c0[k] - c1[k]) < 1e-12, `loop seam on ${k}: ${c0[k]} vs ${c1[k]}`);
    } else {
      assert.equal(c0[k], c1[k]);
    }
  }

  // Calling sampleAtServerMs must not mutate the live update() state clock
  const before = { ...peerA.getState() };
  peerA.sampleAtServerMs(123456, 5);
  assert.deepEqual({ ...peerA.getState() }, before);
});

test("zero per-frame allocation: update and sampleAtServerMs reuse descriptor identity", () => {
  const { WD } = loadDirector();
  const s0 = WD.getState();
  for (let i = 0; i < 600; i++) {
    const si = WD.update(1 / 60);
    assert.equal(si, s0);
  }
  assert.deepEqual(Object.keys(s0).sort(), EXPECTED_KEYS.slice().sort());

  const p0 = WD.sampleAtServerMs(1000, 9);
  for (let i = 1; i < 200; i++) {
    const pi = WD.sampleAtServerMs(1000 + i * 500, 9);
    assert.equal(pi, p0);
  }

  // Bad dt values are sanitized cleanly without NaN
  const safe = WD.update(NaN);
  assert.equal(safe, s0);
  assert.ok(Number.isFinite(safe.snowRate));
  assert.equal(WD.update(-5), s0);
});

test("M7: follows SD.Access sensoryCalm live and supports setCalm(null) to resume auto-follow", () => {
  let accessCalm = false;
  const sd = {
    save: { settings: { timeOfDay: "cycle", calmMode: false } },
    Access: { is: (flag) => flag === "sensoryCalm" && accessCalm }
  };
  const { WD } = loadDirector(sd);
  WD.setMood("cozy_flurry", 0.3);

  assert.equal(WD.isCalm(), false);
  const loud = { ...WD.update(0) };
  assert.ok(loud.snowRate > 0.5);

  accessCalm = true;
  assert.equal(WD.isCalm(), true);
  const calm = { ...WD.update(0) };
  assert.ok(calm.snowRate <= 0.28 && calm.snowRate >= 0.06);
  assert.ok(calm.fogDensity <= 0.36);

  // Explicit setCalm(false) overrides Access, setCalm(null) resumes following it
  WD.setCalm(false);
  assert.equal(WD.isCalm(), false);
  assert.ok(WD.update(0).snowRate > 0.5);
  WD.setCalm(null);
  assert.equal(WD.isCalm(), true);
  assert.ok(WD.update(0).snowRate <= 0.28);
});
