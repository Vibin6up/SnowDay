/* Tests for js/core/perf_governor.js (SD.PerfGov): Chromebook hysteresis perf governor. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const SRC = fs.readFileSync(path.join(ROOT, "js/core/perf_governor.js"), "utf8");

function loadPerfGov() {
  const win = { SD: {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(SRC, win);
  return win.SD.PerfGov;
}

function feed(gov, ms, durationMs, startNow = 0) {
  let t = startNow;
  const end = startNow + durationMs;
  let lastBudget = gov.getBudget();
  while (t < end) {
    lastBudget = gov.sample(ms, t);
    t += ms;
  }
  return { budget: lastBudget, now: t };
}

test("loads cleanly without DOM or Three.js and exposes expected API", () => {
  const PG = loadPerfGov();
  assert.deepEqual([...PG.TIERS], ["low", "mid", "high", "ultra"]);
  const b = PG.getBudget();
  assert.deepEqual(Object.keys(b).sort(), [
    "animEvery",
    "auroraEnabled",
    "crowdMaxLod",
    "particleScale",
    "pixelRatioCap",
    "shadows",
    "sparkleK",
    "tier"
  ]);
  assert.equal(b.tier, "mid");
  assert.equal(PG.getTier(), "mid");
  assert.equal(PG.isLocked(), false);
  assert.equal(PG.getLocked(), null);
});

test("filters GC and tab-hide spikes (>500ms) and non-positive or non-finite samples", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "high" });
  const r = feed(gov, 16, 1200, 0);
  let t = r.now;

  // Inject large GC/tab-hide spikes, zeros, negatives, NaN, Infinity
  for (const bad of [500.1, 750, 5000, 0, -10, NaN, Infinity, -Infinity, null, undefined]) {
    gov.sample(bad, t);
    t += 16;
  }

  const st = gov.getStats();
  assert.equal(st.filteredSpikes, 10);
  assert.equal(gov.getTier(), "high");
  assert.equal(st.median, 16);
  assert.equal(st.p90, 16);

  // Boundary value 500ms is accepted as valid
  gov.sample(500, t);
  assert.equal(gov.getStats().filteredSpikes, 10);
  assert.equal(gov.getStats().lastMs, 500);
});

test("computes accurate rolling median and p90 over a 90-frame ring buffer", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "mid" });
  gov.setLocked("mid");

  // Fill with 100 frames of 10ms (rolls over 90-frame buffer)
  let t = 0;
  for (let i = 0; i < 100; i++) { gov.sample(10, t); t += 10; }
  assert.equal(gov.getStats().count, 90);
  assert.equal(gov.getStats().median, 10);
  assert.equal(gov.getStats().p90, 10);

  // Push 90 values: 1..90 ms
  for (let i = 1; i <= 90; i++) { gov.sample(i, t); t += i; }
  const st = gov.getStats();
  assert.equal(st.count, 90);
  assert.equal(st.median, 45.5);
  assert.equal(st.p90, 81);
});

test("steps down fast on sustained struggle and smoothly respects per-step cooldown", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "ultra" });

  // First 1s of 40ms frames: still warming up / below hold duration -> stays ultra
  let r = feed(gov, 40, 1000, 0);
  assert.equal(gov.getTier(), "ultra");

  // Sustained struggle past ~2.7s (30 samples at 1.2s + 1.5s hold) -> drops to high, NOT straight to low
  r = feed(gov, 40, 2000, r.now);
  assert.equal(gov.getTier(), "high");

  // Continue struggle: steps smoothly through mid -> low (each measured on fresh frames at that tier)
  r = feed(gov, 40, 3000, r.now);
  assert.equal(gov.getTier(), "mid");

  r = feed(gov, 40, 3000, r.now);
  assert.equal(gov.getTier(), "low");
  assert.equal(gov.getBudget().shadows, false);
  assert.equal(gov.getBudget().auroraEnabled, false);
  assert.equal(gov.getBudget().animEvery, 2);

  // Additional struggle stays pinned at low
  r = feed(gov, 40, 3000, r.now);
  assert.equal(gov.getTier(), "low");
});

test("requires sustained 12s+ headroom to step up and caps upward recoveries at 2 per visit", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "mid" });

  // Warm up with smooth 16ms frames for 10s (< 12s): must not step up yet
  let r = feed(gov, 16, 10000, 0);
  assert.equal(gov.getTier(), "mid");

  // Continue to 13.5s total: first upward recovery (mid -> high)
  r = feed(gov, 16, 3500, r.now);
  assert.equal(gov.getTier(), "high");
  assert.equal(gov.getStats().upRecoveries, 1);

  // Struggle drops high -> mid
  r = feed(gov, 45, 2500, r.now);
  assert.equal(gov.getTier(), "mid");

  // Recover again after 12s+ headroom (second upward recovery: mid -> high)
  r = feed(gov, 16, 14000, r.now);
  assert.equal(gov.getTier(), "high");
  assert.equal(gov.getStats().upRecoveries, 2);

  // Drop again high -> mid
  r = feed(gov, 45, 2500, r.now);
  assert.equal(gov.getTier(), "mid");

  // Even 30s of perfect 10ms frames must NOT trigger a 3rd recovery
  r = feed(gov, 10, 30000, r.now);
  assert.equal(gov.getTier(), "mid");
  assert.equal(gov.getStats().upRecoveries, 2);
});

test("respects deadband hysteresis and p90 frame-pacing struggle detection", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "high" });

  // Steady 28ms (~35 fps) sits in the deadband: neither steps down nor up
  let r = feed(gov, 28, 16000, 0);
  assert.equal(gov.getTier(), "high");

  // Mostly 18ms frames with 15% frames at 60ms -> median stays low (~18ms) but p90 hits 60ms (>= 45ms)
  let t = r.now;
  for (let i = 0; i < 160; i++) {
    const ms = i % 7 === 0 ? 60 : 18;
    gov.sample(ms, t);
    t += ms;
  }
  assert.ok(gov.getStats().median < 34);
  assert.ok(gov.getStats().p90 >= 45);
  assert.equal(gov.getTier(), "mid");
});

test("setLocked overrides auto stepping and unlock resumes auto stepping", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "mid" });

  const locked = gov.setLocked("high");
  assert.equal(locked.tier, "high");
  assert.equal(gov.isLocked(), true);
  assert.equal(gov.getLocked(), "high");

  // Sustained terrible frames must not step down while locked
  let r = feed(gov, 100, 15000, 0);
  assert.equal(gov.getTier(), "high");
  assert.equal(gov.shouldWarnSlow(r.now), false);

  // Invalid lock name is ignored without breaking current lock
  gov.setLocked("nonexistent");
  assert.equal(gov.getLocked(), "high");
  assert.equal(gov.getTier(), "high");

  // Unlocking via null (or "auto") resumes automatic stepping (after collecting fresh frames)
  gov.setLocked(null);
  assert.equal(gov.isLocked(), false);
  assert.equal(gov.getLocked(), null);

  r = feed(gov, 100, 5000, r.now);
  assert.equal(gov.getTier(), "mid");
});

test("reuses a single budget and stats object identity across sample, setLocked, and reset", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "ultra" });
  const b0 = gov.getBudget();
  const s0 = gov.getStats();

  let t = 0;
  for (let i = 0; i < 500; i++) {
    const ms = i < 250 ? 45 : 12;
    const ret = gov.sample(ms, t);
    assert.equal(ret, b0);
    assert.equal(gov.getBudget(), b0);
    assert.equal(gov.getStats(), s0);
    t += ms;
  }

  assert.equal(gov.setLocked("low"), b0);
  assert.equal(gov.setLocked(null), b0);
  assert.equal(gov.reset({ initialTier: "high" }), b0);
  assert.equal(gov.getTier(), "high");
  assert.equal(gov.getStats(), s0);
  assert.equal(s0.count, 0);
});

test("shouldWarnSlow suppresses brief startup GC and tab switches, then warns once per cooldown", () => {
  const PG = loadPerfGov();
  const gov = PG.create({ initialTier: "mid" });

  // Brief startup GC spikes and 1s jank never warn
  let t = 0;
  for (let i = 0; i < 4; i++) {
    gov.sample(1500, t);
    assert.equal(gov.shouldWarnSlow(t), false);
    t += 1500;
  }
  let r = feed(gov, 100, 1500, t);
  assert.equal(gov.shouldWarnSlow(r.now), false);

  // Smooth recovery keeps warnings off
  r = feed(gov, 16, 4000, r.now);
  assert.equal(gov.shouldWarnSlow(r.now), false);

  // Sustained unplayable 100ms frames step down to low, but tab-hide spike resets warning timer
  r = feed(gov, 100, 6000, r.now);
  assert.equal(gov.getTier(), "low");
  assert.equal(gov.shouldWarnSlow(r.now), false);
  gov.sample(4000, r.now);
  assert.equal(gov.shouldWarnSlow(r.now), false);

  // Polling long after last frame (unreported tab-hide gap) stays suppressed
  r = feed(gov, 100, 9500, r.now + 100);
  assert.equal(gov.shouldWarnSlow(r.now + 2000), false);

  // Polling promptly after sustained 100ms struggle warns once, then obeys cooldown
  assert.equal(gov.shouldWarnSlow(r.now), true);
  assert.equal(gov.shouldWarnSlow(r.now + 100), false);

  // After 30s cooldown of continued slowness, warning may fire again
  r = feed(gov, 100, 30500, r.now);
  assert.equal(gov.shouldWarnSlow(r.now), true);
});
