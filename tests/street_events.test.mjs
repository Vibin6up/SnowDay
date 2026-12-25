/* Unit tests for js/net/street_events.js (M-23, M-24, M-33, D70, D77, D78). */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const scriptUrl = new URL("../js/net/street_events.js", import.meta.url);
const scriptSource = fs.readFileSync(scriptUrl, "utf8");

function loadInVm() {
  const window = { SD: {} };
  const ctx = vm.createContext({ window, Math, Object, Array, Number, String, Boolean, DataView, ArrayBuffer, Uint8Array, Uint32Array, Float64Array, RangeError });
  vm.runInContext(scriptSource, ctx, { filename: "js/net/street_events.js" });
  return window.SD.StreetEvents;
}

const SE = require("../js/net/street_events.js");
const FAKE_KEY = "example-test-hmac-key-not-real";

const HOLIDAY_RE = /\b(santa|christmas|xmas|holiday|sleigh|reindeer|present|presents|gift|gifts|ornament|ornaments|elf|elves|noel|yuletide|rudolph|stocking|mistletoe|holly|festive|north\s*pole|st\.?\s*nick)\b|[\u{1F384}\u{1F381}\u{1F385}\u{1F98C}]/iu;

test("classic IIFE syntax loads cleanly in node:vm and matches CommonJS export", () => {
  const vmSE = loadInVm();
  assert.ok(vmSE);
  assert.equal(vmSE.EVENT_OP, 0x8B);
  assert.equal(vmSE.EVENT_PAYLOAD_BYTES, 32);
  assert.equal(vmSE.EVENT_FRAME_BYTES, 33);
  assert.deepEqual(Object.keys(vmSE).sort(), Object.keys(SE).sort());
});

test("pure-JS sha256 and hmacSha256 match node:crypto bit-for-bit", () => {
  const cases = [
    ["short", "hello world"],
    ["", "empty key test"],
    ["utf8-key-\u00e9", "payload-\u2603"],
    ["k".repeat(100), "long key > 64 bytes"]
  ];
  for (const [k, msg] of cases) {
    const gotSha = SE.bytesToHex(SE.sha256(msg));
    const expSha = crypto.createHash("sha256").update(msg, "utf8").digest("hex");
    assert.equal(gotSha, expSha);
    const gotHmac = SE.bytesToHex(SE.hmacSha256(k, msg));
    const expHmac = crypto.createHmac("sha256", k).update(msg, "utf8").digest("hex");
    assert.equal(gotHmac, expHmac);
  }
});

test("0x8B EVENT frame encodes/decodes cleanly with zero text fields and validates signature", () => {
  const ev = { k: "flyby", id: 42, nid: 7, seed: 1234567, t0: 10000, dur: 180, arg: 2 };
  const sig = SE.signEventSig(ev, FAKE_KEY);
  const frame = SE.encodeEventFrame({ ...ev, sig });
  assert.equal(frame.byteLength, 33);
  assert.equal(frame[0], 0x8B);
  const decoded = SE.decodeEventFrame(frame);
  assert.ok(decoded);
  assert.equal(decoded.k, "flyby");
  assert.equal(decoded.id, 42);
  assert.equal(decoded.seed, 1234567);
  assert.equal(decoded.t0, 10000);
  assert.equal(decoded.dur, 180);
  assert.equal(decoded.arg, 2);
  assert.equal(SE.constantTimeEqual(decoded.sig, sig), true);
  assert.equal(SE.verifyClaimToken(ev, decoded.sig, FAKE_KEY), true);
  assert.equal(SE.verifyClaimToken({ ...ev, nid: 8 }, decoded.sig, FAKE_KEY), false);
  assert.equal(SE.verifyClaimToken(ev, decoded.sig, "example-wrong-key"), false);

  // Reject malformed frames
  assert.equal(SE.decodeEventFrame(frame.slice(0, 32)), null);
  const badOp = frame.slice(); badOp[0] = 0x81;
  assert.equal(SE.decodeEventFrame(badOp), null);
  const badKind = frame.slice(); badKind[1] = 250;
  assert.equal(SE.decodeEventFrame(badKind), null);
});

test("two independent clients agree on sleigh position within 0.01 u and respect D70/D77", () => {
  const clientA = loadInVm();
  const clientB = loadInVm();
  const t0 = 5000;

  for (let layoutIdx = 0; layoutIdx < 3; layoutIdx++) {
    const clearings = clientA.getLayoutClearings(layoutIdx);
    assert.equal(clearings.length, 3);
    const seed = 9001 + layoutIdx * 313;
    const ev = { k: "flyby", id: 100 + layoutIdx, seed, t0, dur: 180, arg: layoutIdx };
    const plan = clientA.buildFlybyPlan(seed, layoutIdx);

    for (const dt of [0, 1.5, 4.2, plan.dur * 0.5, plan.dur - 0.1]) {
      const a = clientA.evaluateFlyby(ev, t0 + dt, { layoutIdx, santaOn: true });
      const b = clientB.evaluateFlyby(ev, t0 + dt, { layoutIdx, santaOn: true });
      assert.equal(a.phase, "flying");
      assert.equal(b.phase, "flying");
      const dist = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z);
      assert.ok(dist < 0.01, `layout ${layoutIdx} dt=${dt}: drift ${dist}`);
      assert.ok(Math.abs(a.yaw - b.yaw) < 1e-6);
      assert.equal(a.drops.length, 3);
      for (let i = 0; i < 3; i++) {
        assert.ok(Math.hypot(a.drops[i].x - b.drops[i].x, a.drops[i].z - b.drops[i].z) < 0.01);
        assert.ok(Math.abs((a.drops[i].expiresAt - a.drops[i].landedAt) - 120) < 1e-9);
      }
    }

    // D70: taking one hides all three for this child only
    const midDrops = t0 + plan.dur + 10;
    const mine = clientA.evaluateFlyby(ev, midDrops, { layoutIdx, takenByChild: true });
    const friend = clientB.evaluateFlyby(ev, midDrops, { layoutIdx, takenByChild: false });
    assert.equal(mine.drops.some((d) => d.visible), false);
    assert.equal(friend.drops.every((d) => d.visible && d.landed), true);
  }
});

test("Santa-off mode emits zero holiday words or emojis across themes, fly-by states, and claims", () => {
  const themeOff = SE.getFlybyTheme(false);
  assert.doesNotMatch(JSON.stringify(themeOff), HOLIDAY_RE);

  const ev = { k: "flyby", id: 77, nid: 1, seed: 4444, t0: 2000, dur: 180, arg: 0 };
  for (const dt of [-5, 3, 25, 179]) {
    const state = SE.evaluateFlyby(ev, 2000 + dt, { santaOn: false, layoutIdx: 0 });
    assert.equal(state.skin, "mail_plane");
    assert.equal(state.vehicle, "mail_plane");
    assert.doesNotMatch(JSON.stringify(state), HOLIDAY_RE, `holiday term leaked at dt=${dt}`);
  }

  const sched = SE.createStreetScheduler({ nid: 1, santaOn: false, hmacKey: FAKE_KEY });
  const trig = sched.triggerFlyby(1000, { seed: 555 });
  assert.equal(trig.ok, true);
  assert.doesNotMatch(JSON.stringify(sched.getActive(1005)), HOLIDAY_RE);

  const ledger = SE.createClaimLedger();
  const tok = SE.signClaimToken(ev, FAKE_KEY);
  const c1 = ledger.claimFlyby({ childId: "c1", event: ev, token: tok, hmacKey: FAKE_KEY, serverNowS: 2010, dayKey: "2026-12-24", santaOn: false });
  assert.equal(c1.ok, true);
  assert.equal(c1.paid, true);
  assert.doesNotMatch(JSON.stringify(c1), HOLIDAY_RE);

  // Exhaust to daily cap and confirm 5th non-paid reward also has zero holiday words
  for (let i = 1; i <= 4; i++) {
    const evN = { k: "flyby", id: 77 + i, nid: 1, seed: 4444 + i, t0: 2000 + i * 700, dur: 180, arg: 0 };
    const tokN = SE.signClaimToken(evN, FAKE_KEY);
    const r = ledger.claimFlyby({ childId: "c1", event: evN, token: tokN, hmacKey: FAKE_KEY, serverNowS: evN.t0 + 5, dayKey: "2026-12-24", santaOn: false });
    assert.equal(r.ok, true);
    assert.doesNotMatch(JSON.stringify(r), HOLIDAY_RE);
    if (i === 4) {
      assert.equal(r.paid, false);
      assert.equal(r.coins, 0);
      assert.equal(r.rewardKind, "letter");
    }
  }
});

test("cooldown (10 min across streets), teacher off-switch, repeat claim, and 4/day cap are enforced", () => {
  const sched = SE.createStreetScheduler({ nid: 1, hmacKey: FAKE_KEY });
  const first = sched.triggerFlyby(1000, { seed: 101 });
  assert.equal(first.ok, true);
  const gap = sched.getNextFlybyAt() - 1000;
  assert.ok(gap >= 600 && gap <= 840, `gap out of range: ${gap}`);

  // Street cooldown rejects early second fly-by
  const tooSoon = sched.triggerFlyby(1400, { seed: 102 });
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.reason, "cooldown");

  // Teacher off-switch blocks scheduling
  sched.setFlybyEnabled(false);
  assert.equal(sched.triggerFlyby(3000, { seed: 103 }).reason, "disabled");
  assert.equal(sched.tick(5000).filter((e) => e.k === "flyby").length, 0);

  // Per-child claim ledger: cross-street cooldown + replay + expiry + 4/day cap + day rollover
  const ledger = SE.createClaimLedger();
  const makeEv = (id, nid, t0) => {
    const ev = { k: "flyby", id, nid, seed: id * 17, t0, dur: 180, arg: 0 };
    return { ev, token: SE.signClaimToken(ev, FAKE_KEY) };
  };

  const f1 = makeEv(1, 1, 1000);
  const res1 = ledger.claimFlyby({ childId: "kidA", event: f1.ev, token: f1.token, hmacKey: FAKE_KEY, serverNowS: 1010, dayKey: "2026-12-24" });
  assert.equal(res1.ok, true);
  assert.equal(res1.paid, true);
  assert.equal(res1.coins, 5);
  assert.equal(res1.bonusCoinsEligible, 20);

  // Repeat claim refused
  assert.equal(ledger.claimFlyby({ childId: "kidA", event: f1.ev, token: f1.token, hmacKey: FAKE_KEY, serverNowS: 1015, dayKey: "2026-12-24" }).reason, "already_claimed");

  // Switching to another street (nid: 2) within 10 min refused
  const otherStreet = makeEv(2, 2, 1300);
  assert.equal(ledger.claimFlyby({ childId: "kidA", event: otherStreet.ev, token: otherStreet.token, hmacKey: FAKE_KEY, serverNowS: 1310, dayKey: "2026-12-24" }).reason, "cooldown");

  // Expired claim (> 180 s) refused
  const oldEv = makeEv(99, 1, 2000);
  assert.equal(ledger.claimFlyby({ childId: "kidB", event: oldEv.ev, token: oldEv.token, hmacKey: FAKE_KEY, serverNowS: 2181, dayKey: "2026-12-24" }).reason, "expired");

  // Complete 4 paid claims on day 1, 5th pays 0
  for (let i = 2; i <= 5; i++) {
    const t0 = 1000 + (i - 1) * 650;
    const fx = makeEv(10 + i, i % 3 + 1, t0);
    const r = ledger.claimFlyby({ childId: "kidA", event: fx.ev, token: fx.token, hmacKey: FAKE_KEY, serverNowS: t0 + 10, dayKey: "2026-12-24" });
    assert.equal(r.ok, true);
    if (i <= 4) {
      assert.equal(r.paid, true);
      assert.equal(r.coins, 5);
    } else {
      assert.equal(r.paid, false);
      assert.equal(r.reason, "daily_cap_reached");
      assert.equal(r.coins, 0);
    }
  }
  assert.equal(ledger.getPaidToday("kidA", "2026-12-24").flyby, 4);

  // Earlier day cannot reset count
  assert.equal(ledger.getPaidToday("kidA", "2026-12-23").flyby, 4);
  // Next day resets cleanly
  assert.equal(ledger.getPaidToday("kidA", "2026-12-25").flyby, 0);
});

test("synchronized squalls and all 6 teacher class events hydrate exact mid-event state for late joiners", () => {
  const clientA = loadInVm();
  const clientB = loadInVm();

  const squall = { k: "squall", id: 20, nid: 1, seed: 8080, t0: 100, dur: 50, arg: 0 };
  const sqA = clientA.evaluateSquall(squall, 120);
  const sqB = clientB.evaluateSquall(squall, 120);
  assert.equal(sqA.active, true);
  assert.equal(sqA.lateJoin, true);
  assert.deepEqual(JSON.parse(JSON.stringify(sqA.center)), JSON.parse(JSON.stringify(sqB.center)));
  assert.equal(sqA.intensity, sqB.intensity);
  assert.equal(sqA.goldenFlakesPersonal, true);

  const ledger = SE.createClaimLedger();
  const sqTok = SE.signClaimToken(squall, FAKE_KEY);
  assert.equal(ledger.claimSquall({ childId: "c1", event: squall, token: sqTok, hmacKey: FAKE_KEY, serverNowS: 125, dayKey: "2026-12-24" }).coins, 3);
  assert.equal(ledger.claimSquall({ childId: "c1", event: squall, token: sqTok, hmacKey: FAKE_KEY, serverNowS: 126, dayKey: "2026-12-24" }).reason, "already_claimed");

  const classEvents = [
    { k: "aurora", id: 1, seed: 11, t0: 100, dur: 180, arg: 0 },
    { k: "lantern_walk", id: 2, seed: 22, t0: 100, dur: 240, arg: 0 },
    { k: "group_snowman", id: 3, seed: 33, t0: 100, dur: 300, arg: 0 },
    { k: "game_arrow", id: 4, seed: 44, t0: 100, dur: 60, arg: 5 },
    { k: "goal_fireworks", id: 5, seed: 55, t0: 100, dur: 120, arg: 30 },
    { k: "tree_lighting", id: 6, seed: 66, t0: 100, dur: 90, arg: 1 },
    { k: "aurora", id: 7, seed: 77, t0: 0, dur: 50, arg: 0 } // already ended at t=140
  ];

  const live = clientA.hydrateLateJoin(classEvents, 140, { sharedTotal: 150, goalTarget: 300 });
  const late = clientB.hydrateLateJoin(classEvents, 140, { sharedTotal: 150, goalTarget: 300 });
  assert.equal(live.length, 6); // ended event pruned
  assert.deepEqual(JSON.parse(JSON.stringify(late)), JSON.parse(JSON.stringify(live)));

  const byKind = Object.fromEntries(late.map((e) => [e.kind, e]));
  assert.equal(byKind.aurora.lateJoin, true);
  assert.ok(byKind.aurora.intensity > 0);
  assert.ok(Math.abs(byKind.lantern_walk.walkProgress - 40 / 240) < 1e-9);
  assert.equal(byKind.group_snowman.stageIdx, 0);
  assert.equal(clientB.evaluateClassEvent(classEvents[2], 325).stage, "scarf_and_hat");
  assert.equal(byKind.game_arrow.gameId, "skating");
  assert.equal(byKind.game_arrow.forced, false);
  assert.equal(byKind.goal_fireworks.sharedOnly, true);
  assert.equal(byKind.goal_fireworks.goalRatio, 0.5);

  // Tree lighting phases: countdown -> lighting -> celebration
  assert.equal(clientB.evaluateClassEvent(classEvents[5], 103).subPhase, "countdown");
  assert.equal(clientB.evaluateClassEvent(classEvents[5], 103).countdownS, 7);
  const lighting = clientB.evaluateClassEvent(classEvents[5], 117.5);
  assert.equal(lighting.subPhase, "lighting");
  assert.ok(Math.abs(lighting.litRatio - 0.5) < 1e-6);
  const celeb = clientB.evaluateClassEvent(classEvents[5], 140);
  assert.equal(celeb.subPhase, "celebration");
  assert.equal(celeb.litRatio, 1);
  assert.ok(Array.isArray(celeb.bursts));
});

test("Neighborhood Tree scales for 3-10 residents, has zero per-child ranking, and triggers celebration once", () => {
  const targets = [];
  for (let n = 3; n <= 10; n++) {
    const t = SE.treeTargetForResidents(n);
    assert.equal(t, n * SE.TREE_LIGHTS_PER_RESIDENT);
    targets.push(t);
  }
  for (let i = 1; i < targets.length; i++) assert.ok(targets[i] > targets[i - 1]);

  const tree = SE.createNeighborhoodTree({ neighborhoodId: 9, residentCount: 3, giftCoins: 5 });
  assert.equal(tree.target, 60);

  // Visitor and wrong answer do not grow the tree
  assert.equal(SE.recordTreeAnswer(tree, { isResident: false, isCorrect: true, studentId: "visitor-1" }).added, 0);
  assert.equal(SE.recordTreeAnswer(tree, { isResident: true, isCorrect: false, studentId: "res-1" }).added, 0);
  assert.equal(SE.getTreePublicState(tree).lights, 0);

  // Grow tree while passing identity fields; verify ZERO attribution stored or returned
  const r1 = SE.recordTreeAnswer(tree, { isResident: true, isCorrect: true, count: 30, studentId: "stu-a", uid: "abc123", name: "ExampleKid", serverNowS: 500 });
  assert.equal(r1.added, 30);
  assert.equal(r1.celebrated, false);
  assert.equal(r1.tree.tier, 2);

  const r2 = SE.recordTreeAnswer(tree, { isResident: true, isCorrect: true, count: 35, studentId: "stu-b", serverNowS: 520 });
  assert.equal(r2.celebrated, true);
  assert.equal(r2.event.k, "tree_lighting");
  assert.deepEqual(r2.residentGift, { cycle: 1, coins: 5, scope: "all_residents" });
  assert.equal(r2.tree.full, true);
  assert.equal(r2.tree.tier, 4);

  // Duplicate celebration suppressed within same cycle
  const r3 = SE.recordTreeAnswer(tree, { isResident: true, isCorrect: true, count: 1, serverNowS: 525 });
  assert.equal(r3.celebrated, false);
  assert.equal(r3.event, null);

  // Verify zero per-student keys/values in both internal and public objects
  const dump = JSON.stringify({ tree, pub: SE.getTreePublicState(tree) });
  assert.doesNotMatch(dump, /stu-a|stu-b|abc123|ExampleKid|visitor-1|res-1|leaderboard|rank|contributors/i);

  // Fresh cycle preserves overflow (66 - 60 = 6)
  const next = SE.rollTreeCycle(tree);
  assert.equal(next.cycle, 2);
  assert.equal(next.lights, 6);
  assert.equal(next.full, false);
  assert.equal(next.celebrationPending, false);
});

test("browser/client runtime ignores hmacKey and keeps flyby/squall claim payouts inert", () => {
  const vmSE = loadInVm();
  const sched = vmSE.createStreetScheduler({ nid: 1, hmacKey: FAKE_KEY });
  const flyby = sched.triggerFlyby(1000, { seed: 42 });
  assert.equal(flyby.ok, true);
  assert.equal(flyby.event.sig, undefined, "client scheduler must never sign events with an hmacKey");

  const ledger = vmSE.createClaimLedger();
  const tok = SE.signClaimToken(flyby.event, FAKE_KEY);
  const fRes = ledger.claimFlyby({
    childId: "kid1",
    event: flyby.event,
    token: tok,
    hmacKey: FAKE_KEY,
    serverNowS: 1005,
    dayKey: "2026-12-24",
  });
  assert.deepEqual({ ...fRes }, { ok: false, paid: false, reason: "server_only", coins: 0, bonusCoinsEligible: 0 });

  const squall = { k: "squall", id: 99, nid: 1, seed: 7, t0: 1000, dur: 50, arg: 0 };
  const sRes = ledger.claimSquall({
    childId: "kid1",
    event: squall,
    token: SE.signClaimToken(squall, FAKE_KEY),
    hmacKey: FAKE_KEY,
    serverNowS: 1005,
    dayKey: "2026-12-24",
  });
  assert.deepEqual({ ...sRes }, { ok: false, paid: false, reason: "server_only", coins: 0 });
  assert.deepEqual({ ...ledger.getPaidToday("kid1", "2026-12-24") }, { flyby: 0, squall: 0 });
});
