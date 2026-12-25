import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "js/core/soundscape.js"), "utf8");
const SCRIPT = new vm.Script(SRC, { filename: "js/core/soundscape.js" });

function createMockParam(initial = 0) {
  const events = [];
  let value = initial;
  return {
    events,
    get value() { return value; },
    set value(v) { value = v; events.push({ op: "set", v }); },
    setValueAtTime(v, t) { value = v; events.push({ op: "setValueAtTime", v, t }); },
    linearRampToValueAtTime(v, t) { value = v; events.push({ op: "linearRamp", v, t }); },
    exponentialRampToValueAtTime(v, t) {
      assert.ok(v > 0, `exponentialRampToValueAtTime requires > 0, got ${v}`);
      value = v;
      events.push({ op: "expRamp", v, t });
    },
    setTargetAtTime(v, t, tau) { value = v; events.push({ op: "setTarget", v, t, tau }); },
    cancelScheduledValues(t) { events.push({ op: "cancel", t }); }
  };
}

function createMockAudioContext(sampleRate = 44100) {
  const nodes = [];
  const buffers = [];
  const dest = { kind: "destination", connectedFrom: [] };

  function makeNode(kind, extra = {}) {
    const node = {
      kind,
      connectedTo: [],
      disconnected: false,
      started: false,
      stopped: false,
      stopTime: null,
      connect(target) {
        this.connectedTo.push(target);
        if (target && Array.isArray(target.connectedFrom)) target.connectedFrom.push(this);
        return target;
      },
      disconnect() {
        this.disconnected = true;
      },
      start(t, offset) {
        this.started = true;
        this.startTime = t;
        this.startOffset = offset;
      },
      stop(t) {
        this.stopped = true;
        this.stopTime = t;
      },
      ...extra
    };
    nodes.push(node);
    return node;
  }

  return {
    sampleRate,
    currentTime: 10,
    destination: dest,
    nodes,
    buffers,
    createBuffer(channels, length, sr) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      const buf = { numberOfChannels: channels, length, sampleRate: sr, getChannelData: (ch) => data[ch] };
      buffers.push(buf);
      return buf;
    },
    createGain() {
      return makeNode("gain", { gain: createMockParam(1) });
    },
    createBiquadFilter() {
      return makeNode("filter", {
        type: "lowpass",
        frequency: createMockParam(350),
        Q: createMockParam(1)
      });
    },
    createOscillator() {
      return makeNode("oscillator", {
        type: "sine",
        frequency: createMockParam(440)
      });
    },
    createBufferSource() {
      return makeNode("bufferSource", { buffer: null, loop: false });
    },
    createStereoPanner() {
      return makeNode("stereoPanner", { pan: createMockParam(0) });
    }
  };
}

function loadSoundscape(sdExtras = {}) {
  const SD = { ...sdExtras };
  const win = {
    SD,
    document: { hidden: false },
    setInterval,
    clearInterval,
    Math,
    Float32Array,
    Float64Array,
    Number,
    Object
  };
  win.window = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  SCRIPT.runInContext(ctx);
  return { SD, SS: SD.Soundscape, win };
}

test("uninitialized and unavailable AudioContext no-op safely without throwing", () => {
  const { SS } = loadSoundscape();
  assert.equal(SS.isInitialized(), false);
  assert.equal(SS.init(null), false);
  assert.equal(SS.init({}), false);
  assert.equal(SS.setMood("aurora"), "aurora");
  assert.equal(SS.setPaused(true), true);
  assert.equal(SS.setCalm(true), true);
  SS.update(0.016);
  assert.equal(SS.stepSurface("snow", 0.5), false);
  assert.equal(SS.snowPack(), false);
  assert.equal(SS.snowWhoosh(), false);
  assert.equal(SS.snowSplat(), false);
  assert.equal(SS.porchCreak(), false);
  assert.equal(SS.lodgeChime(), false);
  assert.equal(SS.streakChime(4), false);
  assert.equal(SS.uiTick("hover"), false);
  assert.equal(SS.uiTick("press"), false);
  assert.doesNotThrow(() => SS.dispose());
});

test("lifecycle init creates persistent ambient graph and dispose stops/disconnects all nodes", () => {
  const { SS } = loadSoundscape({
    A: { musicVolume: () => 0.5, sfxVolume: () => 1.0, isSpeaking: () => false }
  });
  const ac = createMockAudioContext();

  assert.equal(SS.init(ac), true);
  assert.equal(SS.isInitialized(), true);
  assert.equal(ac.buffers.length, 1);

  const persistentNodes = ac.nodes.slice();
  const persistentSrcs = persistentNodes.filter((n) => n.kind === "bufferSource" || n.kind === "oscillator");
  assert.equal(persistentSrcs.length, 6, "wind noise + gust LFO + 3 shimmer oscillators + shimmer LFO");
  for (const s of persistentSrcs) assert.equal(s.started, true);
  assert.ok(persistentNodes.some((n) => n.connectedTo.includes(ac.destination)));

  // Re-init on same AudioContext is idempotent
  assert.equal(SS.init(ac), true);
  assert.equal(ac.nodes.length, persistentNodes.length);

  SS.dispose();
  assert.equal(SS.isInitialized(), false);
  assert.equal(SS.getState().activeNodes, 0);
  for (const s of persistentSrcs) assert.equal(s.stopped, true);
  for (const n of persistentNodes) assert.equal(n.disconnected, true);

  // Calling dispose twice is safe
  assert.doesNotThrow(() => SS.dispose());
});

test("time-of-day mood transitions smoothly ramp wind and shimmer across all 6 moods", () => {
  const { SS } = loadSoundscape({
    A: { musicVolume: () => 0.4, sfxVolume: () => 1.0, isSpeaking: () => false }
  });
  const ac = createMockAudioContext();
  SS.init(ac);

  const windBp = ac.nodes.find((n) => n.kind === "filter" && n.type === "bandpass");
  const windLp = ac.nodes.find((n) => n.kind === "filter" && n.type === "lowpass");
  const seenBp = new Set();
  const seenLp = new Set();

  for (const tod of ["morning", "midday", "afternoon", "twilight", "night", "aurora"]) {
    ac.currentTime += 1;
    assert.equal(SS.setMood(tod), tod);
    assert.equal(SS.getMood(), tod);
    const lastBp = windBp.frequency.events.at(-1);
    const lastLp = windLp.frequency.events.at(-1);
    assert.equal(lastBp.op, "setTarget");
    assert.ok(lastBp.tau >= 0.3, `expected smooth ramp tau for ${tod}`);
    seenBp.add(lastBp.v);
    seenLp.add(lastLp.v);
  }
  assert.equal(seenBp.size, 6, "each mood uses a distinct wind bandpass center");
  assert.equal(seenLp.size, 6, "each mood uses a distinct wind lowpass cutoff");

  // Alias normalization and fallback
  assert.equal(SS.setMood("DUSK"), "twilight");
  assert.equal(SS.setMood("unknown-tod"), "midday");

  SS.dispose();
});

test("instant polite ducking on speech, question card, sensoryCalm, quietStart, and mixer volumes", () => {
  let speaking = false;
  let cardOpen = false;
  let accessCalm = false;
  let quietApi = false;
  let musicVol = 0.6;
  let sfxVol = 1.65;

  const { SD, SS } = loadSoundscape({
    save: { settings: { quietStart: false, music: true, sound: true } },
    A: {
      isSpeaking: () => speaking,
      quiet: () => quietApi,
      musicVolume: () => musicVol,
      sfxVolume: () => sfxVol
    },
    Q: { isOpen: () => cardOpen },
    Access: { is: (flag) => flag === "sensoryCalm" && accessCalm }
  });
  const ac = createMockAudioContext();
  SS.init(ac);

  const base = SS.getState();
  assert.equal(base.ducked, false);
  assert.ok(Math.abs(base.ambTarget - 0.6) < 0.001);
  assert.ok(Math.abs(base.foleyTarget - 1.0) < 0.001);

  // Speech ducks ambience strongly & politely softens foley
  speaking = true;
  SS.syncDuck();
  const spState = SS.getState();
  assert.equal(spState.ducked, true);
  assert.equal(spState.isSpeaking, true);
  assert.ok(spState.ambTarget < base.ambTarget * 0.2);
  assert.ok(spState.foleyTarget < base.foleyTarget);
  speaking = false;

  // Question card open ducks ambience
  cardOpen = true;
  SS.syncDuck();
  const cardState = SS.getState();
  assert.equal(cardState.ducked, true);
  assert.equal(cardState.cardOpen, true);
  assert.ok(cardState.ambTarget < base.ambTarget * 0.3);
  cardOpen = false;

  // sensoryCalm via SD.Access softens both ambience and foley
  accessCalm = true;
  SS.syncDuck();
  const calmState = SS.getState();
  assert.equal(calmState.calm, true);
  assert.ok(calmState.ambTarget < base.ambTarget * 0.5);
  assert.ok(calmState.foleyTarget < base.foleyTarget * 0.7);
  accessCalm = false;

  // Manual setCalm override
  assert.equal(SS.setCalm(true), true);
  assert.ok(SS.getState().ambTarget < base.ambTarget * 0.5);
  assert.equal(SS.setCalm(null), false);

  // quietStart via settings completely silences ambience & suppresses foley
  SD.save.settings.quietStart = true;
  SS.syncDuck();
  assert.equal(SS.getState().ambTarget, 0);
  assert.equal(SS.getState().foleyTarget, 0);
  assert.equal(SS.snowPack(), false);
  SD.save.settings.quietStart = false;

  // quietStart via SD.A.quiet() also silences
  quietApi = true;
  SS.syncDuck();
  assert.equal(SS.getState().ambTarget, 0);
  assert.equal(SS.uiTick("press"), false);
  quietApi = false;

  // Respects SD.A.musicVolume() === 0 and SD.A.sfxVolume() === 0
  musicVol = 0;
  sfxVol = 0;
  SS.syncDuck();
  assert.equal(SS.getState().ambTarget, 0);
  assert.equal(SS.getState().foleyTarget, 0);
  assert.equal(SS.stepSurface("snow", 0.8), false);

  // Pause silences and gates foley
  musicVol = 0.6;
  sfxVol = 1.65;
  SS.setPaused(true);
  assert.equal(SS.getState().ambTarget, 0);
  assert.equal(SS.lodgeChime(), false);
  SS.setPaused(false);
  assert.ok(SS.getState().ambTarget > 0.5);

  SS.dispose();
});

test("stepSurface modulates bandpass cutoff, attack, and gain monotonically across all 4 surfaces", () => {
  const { SS } = loadSoundscape({
    A: { musicVolume: () => 0.3, sfxVolume: () => 1.65, isSpeaking: () => false }
  });
  const ac = createMockAudioContext();
  SS.init(ac);

  const cutoffsBySurface = {};
  for (const surface of ["snow", "wood", "ice", "stone"]) {
    const beforeSlow = ac.nodes.length;
    assert.equal(SS.stepSurface(surface, 0.05), true);
    const slow = { ...SS.getState().lastStep };
    assert.ok(ac.nodes.length > beforeSlow);

    assert.equal(SS.stepSurface(surface, 0.95), true);
    const fast = { ...SS.getState().lastStep };

    assert.equal(slow.surface, surface);
    assert.equal(fast.surface, surface);
    assert.ok(fast.cutoff > slow.cutoff, `${surface}: fast cutoff ${fast.cutoff} > slow ${slow.cutoff}`);
    assert.ok(fast.attack < slow.attack, `${surface}: fast attack ${fast.attack} < slow ${slow.attack}`);
    assert.ok(fast.gain > slow.gain, `${surface}: fast gain ${fast.gain} > slow ${slow.gain}`);
    cutoffsBySurface[surface] = fast.cutoff;
  }

  // Distinct surface timbres: wood < snow < stone < ice
  assert.ok(cutoffsBySurface.wood < cutoffsBySurface.snow);
  assert.ok(cutoffsBySurface.snow < cutoffsBySurface.stone);
  assert.ok(cutoffsBySurface.stone < cutoffsBySurface.ice);

  // Out-of-range speed clamps cleanly to [0, 1]
  SS.stepSurface("snow", 5);
  assert.equal(SS.getState().lastStep.speed01, 1);
  SS.stepSurface("snow", -3);
  assert.equal(SS.getState().lastStep.speed01, 0);

  SS.dispose();
});

test("streakChime pentatonic ladder ascends cleanly and bounds low/high/NaN inputs", () => {
  const { SS } = loadSoundscape({
    A: { musicVolume: () => 0.3, sfxVolume: () => 1.65, isSpeaking: () => false }
  });

  // Verify exact C5 major pentatonic ladder bounds
  assert.equal(SS.STREAK_MAX, 12);
  assert.equal(SS.streakFreq(0), SS.streakFreq(1));
  assert.equal(SS.streakFreq(-99), SS.streakFreq(1));
  assert.equal(SS.streakFreq(NaN), SS.streakFreq(1));
  assert.equal(SS.streakFreq(12), SS.streakFreq(13));
  assert.equal(SS.streakFreq(999), SS.streakFreq(12));
  assert.equal(SS.streakFreq(Infinity), SS.streakFreq(12));

  for (let i = 1; i < SS.STREAK_MAX; i++) {
    assert.ok(SS.streakFreq(i + 1) > SS.streakFreq(i), `step ${i + 1} > step ${i}`);
  }
  // Major pentatonic octave check: step 1 -> step 6 is exactly 1 octave (2x frequency)
  assert.ok(Math.abs(SS.streakFreq(6) / SS.streakFreq(1) - 2.0) < 1e-6);

  const ac = createMockAudioContext();
  SS.init(ac);
  assert.equal(SS.streakChime(1), true);
  assert.equal(SS.streakChime(6), true);
  assert.equal(SS.streakChime(99), true);
  assert.equal(SS.snowPack(), true);
  assert.equal(SS.snowWhoosh(), true);
  assert.equal(SS.snowSplat(), true);
  assert.equal(SS.porchCreak(), true);
  assert.equal(SS.lodgeChime(), true);
  assert.equal(SS.uiTick("hover"), true);
  assert.equal(SS.uiTick("press"), true);
  assert.equal(SS.uiTick("confirm"), true);
  assert.equal(SS.uiTick("back"), true);

  SS.dispose();
});

test("zero throw when muted via SD.save.settings or SD.A.on === false", () => {
  const { SD, SS } = loadSoundscape({
    save: { settings: { sound: false, music: false } },
    A: { on: false, musicVolume: () => 0.4, sfxVolume: () => 0.9, isSpeaking: () => false }
  });
  const ac = createMockAudioContext();
  assert.equal(SS.init(ac), true);
  assert.equal(SS.getState().ambTarget, 0);
  assert.equal(SS.getState().foleyTarget, 0);
  assert.equal(SS.stepSurface("ice", 0.7), false);
  assert.equal(SS.snowWhoosh(), false);
  assert.equal(SS.porchCreak(), false);
  assert.equal(SS.streakChime(5), false);
  assert.equal(SS.uiTick("press"), false);

  SD.A.on = true;
  SD.save.settings.sound = true;
  SD.save.settings.music = true;
  SS.syncDuck();
  assert.ok(SS.getState().ambTarget > 0);
  assert.equal(SS.uiTick("press"), true);

  SS.dispose();
});

test("P1-1: ambBus routes into SD.A.ambIn when sharing AudioContext and falls back to ctx.destination", () => {
  const ac = createMockAudioContext();
  const sharedAmbIn = { kind: "ambIn", connectedFrom: [] };
  const sharedOut = { kind: "out", connectedFrom: [] };
  const { SS } = loadSoundscape({
    A: {
      ctx: ac,
      ambIn: sharedAmbIn,
      out: sharedOut,
      musicVolume: () => 0.5,
      sfxVolume: () => 1.65,
      isSpeaking: () => false
    }
  });

  assert.equal(SS.init(ac), true);
  assert.equal(SS.getState().ambUsesSharedIn, true);
  assert.equal(SS.getState().foleyUsesSharedOut, true);
  assert.equal(sharedAmbIn.connectedFrom.length, 1, "ambBus must connect to SD.A.ambIn");
  assert.equal(sharedOut.connectedFrom.length, 1, "foleyBus must connect to SD.A.out");
  assert.equal(ac.destination.connectedFrom.length, 0, "neither bus should bypass master to ctx.destination");
  SS.dispose();
  assert.equal(SS.getState().ambUsesSharedIn, false);

  // When SD.A.ambIn is null (not unlocked) or ctx differs, falls back to ctx.destination
  const ac2 = createMockAudioContext();
  const { SS: SS2 } = loadSoundscape({
    A: {
      ctx: ac2,
      ambIn: null,
      out: null,
      musicVolume: () => 0.5,
      sfxVolume: () => 1.65,
      isSpeaking: () => false
    }
  });
  assert.equal(SS2.init(ac2), true);
  assert.equal(SS2.getState().ambUsesSharedIn, false);
  assert.equal(ac2.destination.connectedFrom.length, 2);
  SS2.dispose();

  const ac3 = createMockAudioContext();
  const otherAmbIn = { kind: "ambIn", connectedFrom: [] };
  const { SS: SS3 } = loadSoundscape({
    A: {
      ctx: ac,
      ambIn: otherAmbIn,
      musicVolume: () => 0.5,
      sfxVolume: () => 1.65,
      isSpeaking: () => false
    }
  });
  assert.equal(SS3.init(ac3), true);
  assert.equal(SS3.getState().ambUsesSharedIn, false);
  assert.equal(otherAmbIn.connectedFrom.length, 0);
  assert.equal(ac3.destination.connectedFrom.length, 2);
  SS3.dispose();
});

test("P1-2: sensoryCalm smoothly ramps shimmer gain to 0 and caps wind lowpass <= 250 Hz, restoring when calm ends", () => {
  let accessCalm = false;
  const { SS } = loadSoundscape({
    A: { musicVolume: () => 0.5, sfxVolume: () => 1.0, isSpeaking: () => false },
    Access: { is: (flag) => flag === "sensoryCalm" && accessCalm }
  });
  const ac = createMockAudioContext();
  SS.init(ac);
  SS.setMood("midday"); // windLp = 360 Hz, shimmerGain > 0

  const findShimmerGain = (ctx) => {
    const oscGains = new Set(
      ctx.nodes
        .filter((n) => n.kind === "oscillator")
        .flatMap((osc) => osc.connectedTo)
        .filter((n) => n.kind === "gain")
    );
    const gains = ctx.nodes.filter((n) => n.kind === "gain");
    return gains.find((g) => [...oscGains].filter((og) => og.connectedTo.includes(g)).length === 3);
  };

  const windLp = ac.nodes.find((n) => n.kind === "filter" && n.type === "lowpass");
  const shimmerGain = findShimmerGain(ac);
  assert.ok(windLp && shimmerGain, "expected wind lowpass filter and shimmer gain node");
  const normalLp = windLp.frequency.value;
  const normalShimmer = shimmerGain.gain.value;
  assert.ok(normalLp > 250, `midday lowpass should start above 250 Hz, got ${normalLp}`);
  assert.ok(normalShimmer > 0, "midday shimmer should start above 0");

  // Enter calm via SD.Access (simulates polled/update() transition)
  ac.currentTime += 1;
  accessCalm = true;
  SS.update(0.016);
  const enterLp = windLp.frequency.events.at(-1);
  const enterSh = shimmerGain.gain.events.at(-1);
  assert.equal(enterLp.op, "setTarget");
  assert.equal(enterSh.op, "setTarget");
  assert.ok(enterLp.v <= 250, `calm wind lowpass must be <= 250 Hz, got ${enterLp.v}`);
  assert.equal(enterSh.v, 0, "calm shimmer gain must ramp to 0");

  // Changing mood while calm keeps windLp <= 250 Hz and shimmer at 0
  ac.currentTime += 1;
  SS.setMood("afternoon"); // normally 340 Hz
  assert.ok(windLp.frequency.events.at(-1).v <= 250);
  assert.equal(shimmerGain.gain.events.at(-1).v, 0);

  // Night mood (already 225 Hz <= 250 Hz) stays 225 Hz in calm
  ac.currentTime += 1;
  SS.setMood("night");
  assert.equal(windLp.frequency.events.at(-1).v, 225);
  assert.equal(shimmerGain.gain.events.at(-1).v, 0);

  // Leaving calm restores normal mood cutoff and shimmer gain smoothly
  ac.currentTime += 1;
  accessCalm = false;
  SS.setMood("midday");
  SS.update(0.016);
  const exitLp = windLp.frequency.events.at(-1);
  const exitSh = shimmerGain.gain.events.at(-1);
  assert.equal(exitLp.op, "setTarget");
  assert.equal(exitSh.op, "setTarget");
  assert.equal(exitLp.v, normalLp);
  assert.ok(Math.abs(exitSh.v - normalShimmer) < 1e-9);

  // Manual setCalm(true) while starting initialized also ramps down and respects init-while-calm
  SS.dispose();
  accessCalm = true;
  const acCalm = createMockAudioContext();
  SS.init(acCalm);
  const calmLp = acCalm.nodes.find((n) => n.kind === "filter" && n.type === "lowpass");
  const calmSh = findShimmerGain(acCalm);
  assert.ok(calmLp.frequency.value <= 250, "init under calm starts windLp <= 250 Hz");
  assert.equal(calmSh.gain.value, 0, "init under calm starts shimmer at 0");
  SS.setCalm(false);
  assert.ok(calmLp.frequency.events.at(-1).v > 250, "setCalm(false) overrides SD.Access and restores windLp");
  assert.ok(calmSh.gain.events.at(-1).v > 0, "setCalm(false) overrides SD.Access and restores shimmer");
  SS.dispose();
});
