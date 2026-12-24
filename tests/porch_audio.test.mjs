/* Unit tests for js/net/porch_audio.js (M-11, D52, D82). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const FILE = new URL("../js/net/porch_audio.js", import.meta.url);
const CODE = fs.readFileSync(FILE, "utf8");

function loadInVm(extraGlobals = {}) {
  const window = { SD: {} };
  const ctx = Object.assign({ window, console, Math, Object, Array, String, Number, Boolean, JSON, isFinite }, extraGlobals);
  vm.runInNewContext(CODE, ctx, { filename: "porch_audio.js" });
  return { window, PorchAudio: window.SD.PorchAudio };
}

function makeFakeAudio() {
  const calls = [];
  let active = null;
  let volume = 0;
  return {
    calls,
    porchJingle(pat, vol) {
      if (pat == null) {
        active = null;
        volume = 0;
        calls.push({ pat: null, vol: 0 });
      } else {
        active = pat;
        volume = vol;
        calls.push({ pat, vol });
      }
    },
    get active() { return active; },
    get volume() { return volume; }
  };
}

const JINGLE_A = { bpm: 120, inst: "celesta", root: 72, steps: [0, 2, 4, null, 5] };
const JINGLE_B = { bpm: 100, inst: "marimba", root: 67, steps: [4, 2, 0, 2] };

const LOTS = [
  { id: "lot-0", ownerName: "Ava", ownerId: "u_ava", isMine: true, x: 0, z: -51.5, ry: 0, jingle: JINGLE_A },
  { id: "lot-1", ownerName: "Leo", ownerId: "u_leo", isMine: false, x: -27, z: -56.2, ry: 0.16, jingle: JINGLE_B },
  { id: "lot-2", ownerName: "Maya", ownerId: "u_maya", isMine: false, x: 27.5, z: -47.2, ry: -0.18, jingle: null }
];

test("loads cleanly in node:vm as classic IIFE on window.SD.PorchAudio and supports module.exports", () => {
  const { PorchAudio } = loadInVm();
  assert.equal(typeof PorchAudio, "object");
  assert.equal(typeof PorchAudio.create, "function");
  assert.equal(PorchAudio.FADE_OUT_S, 0.35);

  const mod = { exports: {} };
  vm.runInNewContext(CODE, { module: mod, exports: mod.exports, Math, Object, Array, String, Number, Boolean, JSON, isFinite });
  assert.equal(typeof mod.exports.create, "function");
  assert.deepEqual(Array.from(mod.exports.MODES), ["everyone", "mine", "off"]);
});

test("walking the entire road plays no jingle (zero street-wide playback, zero panning)", () => {
  const { PorchAudio } = loadInVm();
  const audio = makeFakeAudio();
  const ctrl = PorchAudio.create({ lots: LOTS, audio });

  // Road passes in front of all lots along z = -34.5 (and even right past yard edge at z = -45).
  for (let x = -40; x <= 40; x += 2) {
    const st = ctrl.update(x, -34.5, 0.1);
    assert.equal(st.playingLotId, null);
    assert.equal(st.activeVoiceCount, 0);
    assert.equal(st.gain, 0);
    assert.equal(st.pan, 0);
  }
  for (let x = -40; x <= 40; x += 2) {
    const st = ctrl.update(x, -44.5, 0.1);
    assert.equal(st.playingLotId, null);
    assert.equal(st.gain, 0);
  }
  assert.equal(audio.active, null);
  assert.equal(audio.calls.length, 0);
});

test("stepping onto a porch plays that owner's jingle within 0.5 s and respects rotated lot geometry", () => {
  const { PorchAudio } = loadInVm();
  const audio = makeFakeAudio();
  const ctrl = PorchAudio.create({ lots: LOTS, audio });

  // Step onto lot-0 porch (x=0, z=-47.5 => local lz=4.0).
  const first = ctrl.update(0, -47.5, 0.05);
  assert.equal(first.playingLotId, "lot-0");
  assert.equal(first.activeVoiceCount, 1);
  assert.equal(first.pan, 0);
  assert.ok(first.gain > 0);
  assert.equal(audio.calls[0].pat.inst, "celesta");

  // Full volume reached well before 0.5 s.
  const full = ctrl.update(0, -47.5, 0.25);
  assert.equal(full.gain, 1);
  assert.equal(audio.volume, 1);

  // Move to rotated lot-1 porch using houseWorld inverse check.
  const [px, pz] = PorchAudio.houseWorld(-27, -56.2, 0.16, 1.5, 4.2);
  const stB = ctrl.update(px, pz, 0.05);
  assert.equal(stB.playingLotId, "lot-1");
  assert.equal(stB.activeVoiceCount, 1);
  assert.equal(audio.active.inst, "marimba");
  // Confirm old jingle was stopped before switching (strictly 1 jingle ever).
  assert.ok(audio.calls.some((c) => c.pat === null));

  // Behind the house (local lz = -3.0) is NOT on the porch.
  const behind = ctrl.update(0, -54.5, 0.4);
  assert.equal(behind.onPorchLotId, null);
  assert.equal(behind.playingLotId, null);
  assert.equal(behind.gain, 0);
});

test("leaving a porch smoothly fades out over 0.35 s and stops cleanly", () => {
  const { PorchAudio } = loadInVm();
  const audio = makeFakeAudio();
  const ctrl = PorchAudio.create({ lots: LOTS, audio });

  ctrl.update(0, -47.5, 0.2); // reach gain = 1
  assert.equal(ctrl.getState().gain, 1);

  // Step off porch onto yard (z = -44).
  const mid1 = ctrl.update(0, -44, 0.1);
  assert.equal(mid1.onPorchLotId, null);
  assert.equal(mid1.fading, true);
  assert.equal(mid1.fadingLotId, "lot-0");
  assert.ok(mid1.gain > 0.65 && mid1.gain < 0.78, `expected ~0.71, got ${mid1.gain}`);

  const mid2 = ctrl.update(0, -44, 0.15);
  assert.equal(mid2.fading, true);
  assert.ok(mid2.gain > 0.2 && mid2.gain < 0.35, `expected ~0.29, got ${mid2.gain}`);
  assert.ok(mid2.gain < mid1.gain);

  // Complete remaining 0.10 s => total 0.35 s => silence + stop.
  const done = ctrl.update(0, -44, 0.1);
  assert.equal(done.fading, false);
  assert.equal(done.gain, 0);
  assert.equal(done.activeLotId, null);
  assert.equal(done.activeVoiceCount, 0);
  assert.equal(audio.active, null);
  assert.equal(audio.calls[audio.calls.length - 1].pat, null);
});

test("strictly at most one jingle plays even when two porch rectangles overlap", () => {
  const { PorchAudio } = loadInVm();
  const audio = makeFakeAudio();
  const overlapping = [
    { id: "a", ownerName: "Ava", x: 0, z: 0, ry: 0, porchRect: { x0: -4, x1: 4, z0: 0, z1: 6 }, jingle: JINGLE_A },
    { id: "b", ownerName: "Leo", x: 2, z: 0, ry: 0, porchRect: { x0: -4, x1: 4, z0: 0, z1: 6 }, jingle: JINGLE_B }
  ];
  const ctrl = PorchAudio.create({ lots: overlapping, audio });

  const st = ctrl.update(2.2, 3, 0.1);
  assert.equal(st.playingLotId, "b");
  assert.equal(st.activeVoiceCount, 1);
  assert.equal(audio.active.inst, "marimba");
});

test("silences immediately under TTS read-aloud, question cards, modals, and teacher Eyes Up", () => {
  let tts = false;
  let modalOpen = false;
  const { window, PorchAudio } = loadInVm();
  window.SD.TTS = { isSpeaking: () => tts };
  window.SD.E = { paused: false };
  window.SD.Live = { eyesUp: false };

  const audio = makeFakeAudio();
  const ctrl = PorchAudio.create({
    lots: LOTS,
    audio,
    isModalOpen: () => modalOpen
  });

  // Active on porch.
  ctrl.update(0, -47.5, 0.2);
  assert.equal(ctrl.getState().gain, 1);

  // TTS speaking -> immediately silent.
  tts = true;
  let st = ctrl.update(0, -47.5, 0.016);
  assert.equal(st.gain, 0);
  assert.equal(st.silenced, true);
  assert.ok(st.silencedBy.includes("tts"));
  assert.equal(audio.active, null);

  // TTS ends -> resumes smoothly.
  tts = false;
  st = ctrl.update(0, -47.5, 0.05);
  assert.equal(st.silenced, false);
  assert.equal(st.playingLotId, "lot-0");
  assert.ok(st.gain > 0);

  // Question card (E.paused = true) -> immediately silent.
  window.SD.E.paused = true;
  st = ctrl.update(0, -47.5, 0.016);
  assert.equal(st.gain, 0);
  assert.ok(st.silencedBy.includes("question"));
  window.SD.E.paused = false;

  // Modal open -> immediately silent.
  modalOpen = true;
  st = ctrl.update(0, -47.5, 0.016);
  assert.equal(st.gain, 0);
  assert.ok(st.silencedBy.includes("modal"));
  modalOpen = false;

  // Teacher Eyes Up -> immediately silent.
  window.SD.Live.eyesUp = true;
  st = ctrl.update(0, -47.5, 0.016);
  assert.equal(st.gain, 0);
  assert.ok(st.silencedBy.includes("eyes_up"));
  assert.equal(audio.active, null);

  // Eyes Up released -> resumes cleanly.
  window.SD.Live.eyesUp = false;
  st = ctrl.update(0, -47.5, 0.2);
  assert.equal(st.gain, 1);
  assert.equal(st.playingLotId, "lot-0");
});

test("honors child choice (everyone | mine | off) and class switch", () => {
  const { window, PorchAudio } = loadInVm();
  window.SD.save = { settings: { sound: true, porchJingles: true } };
  const audio = makeFakeAudio();
  const ctrl = PorchAudio.create({ lots: LOTS, audio });
  const [leoX, leoZ] = PorchAudio.houseWorld(-27, -56.2, 0.16, 0, 4.0);

  // "everyone": neighbor plays.
  let st = ctrl.update(leoX, leoZ, 0.2);
  assert.equal(st.playingLotId, "lot-1");

  // "mine": neighbor silenced, own lot still plays.
  ctrl.setMode("mine");
  st = ctrl.update(leoX, leoZ, 0.05);
  assert.equal(st.gain, 0);
  assert.ok(st.silencedBy.includes("mode_mine"));

  st = ctrl.update(0, -47.5, 0.2);
  assert.equal(st.playingLotId, "lot-0");
  assert.equal(st.gain, 1);

  // "off": even own lot silenced.
  ctrl.setMode("off");
  st = ctrl.update(0, -47.5, 0.05);
  assert.equal(st.gain, 0);
  assert.ok(st.silencedBy.includes("mode_off"));

  // Back to "everyone", but class switch OFF via settings.porchJingles = false.
  ctrl.setMode("everyone");
  window.SD.save.settings.porchJingles = false;
  st = ctrl.update(0, -47.5, 0.05);
  assert.equal(st.gain, 0);
  assert.ok(st.silencedBy.includes("class_off"));

  // Explicit setClassEnabled(false) overrides even when settings.porchJingles = true.
  window.SD.save.settings.porchJingles = true;
  ctrl.setClassEnabled(false);
  st = ctrl.update(0, -47.5, 0.05);
  assert.equal(st.gain, 0);
  assert.ok(st.silencedBy.includes("class_off"));

  // Re-enabled -> plays again.
  ctrl.setClassEnabled(true);
  st = ctrl.update(0, -47.5, 0.2);
  assert.equal(st.playingLotId, "lot-0");
  assert.equal(st.gain, 1);
});

test("floating ♪ note markers and Name's jingle plates remain visible from the road even with sound off", () => {
  const { window, PorchAudio } = loadInVm();
  window.SD.save = { settings: { sound: false, porchJingles: false } };
  const ctrl = PorchAudio.create({ lots: LOTS, mode: "off", audio: makeFakeAudio() });

  const st = ctrl.update(0, -34.5, 0.1);
  assert.equal(st.gain, 0);
  assert.equal(st.silenced, true);

  // Only lots with valid jingles get markers (lot-2 has null jingle).
  assert.equal(st.markers.length, 2);
  const ava = ctrl.getMarker("lot-0");
  const leo = ctrl.getMarker("lot-1");
  assert.ok(ava && leo);
  assert.equal(ctrl.getMarker("lot-2"), null);

  assert.equal(ava.glyph, "♪");
  assert.equal(ava.plate, "♪ Ava's jingle");
  assert.equal(ava.visible, true);
  assert.equal(ava.playing, false);

  assert.equal(leo.glyph, "♪");
  assert.equal(leo.plate, "♪ Leo's jingle");
  assert.equal(leo.visible, true);
  assert.equal(leo.playing, false);

  // Reduce motion keeps markers still while visible.
  const stRm = ctrl.update(0, -34.5, 0.5, { reduceMotion: true });
  assert.equal(stRm.markers[0].visible, true);
  assert.equal(stRm.markers[0].bobOffset, 0);
});

test("rejects malformed/empty jingles and disposes cleanly", () => {
  const { PorchAudio } = loadInVm();
  assert.equal(PorchAudio.normalizeJingle(null), null);
  assert.equal(PorchAudio.normalizeJingle({ steps: [] }), null);
  assert.equal(PorchAudio.normalizeJingle({ steps: [null, -1, false] }), null);

  const clamped = PorchAudio.normalizeJingle({ bpm: 999, root: 12, steps: new Array(80).fill(2) });
  assert.equal(clamped.bpm, 200);
  assert.equal(clamped.root, 48);
  assert.equal(clamped.steps.length, 64);

  const audio = makeFakeAudio();
  const ctrl = PorchAudio.create({ lots: LOTS, audio });
  ctrl.update(0, -47.5, 0.2);
  assert.equal(ctrl.getState().gain, 1);

  ctrl.dispose();
  assert.equal(audio.active, null);
  assert.equal(ctrl.getMarkers().length, 0);
});
