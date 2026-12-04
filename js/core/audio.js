/* Snow Day core: sound effects, generative music (all Web Audio synthesis, no files to download) and read-aloud.
 *
 * Graph:  sfx bus ─┐                 ┌─> reverb (generated-noise convolver) ─┐
 *         music ───┴─ vol ─ duck ────┴──────────────────────────────────────┴─> master ─ compressor ─ limiter ─> out
 *
 * API
 *   SD.A.unlock()            create/resume the AudioContext (call from a tap; main.js does on the first pointerdown)
 *   SD.A.sfx.<name>()        shared effects; games may add their own (SD.A.sfx.myName = () => {...})
 *   SD.A.tone / SD.A.noise   low-level helpers (same signatures as before; now routed through the shared bus)
 *   SD.A.ctx / SD.A.out      the AudioContext / the sfx bus input node (null until unlocked). Check SD.A.live().
 *   SD.A.music(name|null)    crossfade to a mood: "cozy" (aliases title, yard, hub), "sled", "cocoa", "fishing",
 *                            "snowball", "snowman"; null fades music out. Holds until the next scene change.
 *   SD.A.autoMusic(on)       pick the mood from SD.App.mode + the running game (default on)
 *   SD.A.musicVolume(v?)     get/set the music level 0..1 (default settings.musicVolume or 0.35; sfx are 1)
 *   SD.A.musicStats()        {mood, notes, notesPerSec, peakVoices, persistentVoices} for CPU checks
 *   SD.A.rideHum(speed01)    soft snowmobile engine hum; call every frame while riding (0..1 = still..full speed).
 *                            0, or no call for 0.3 s, fades it out. Silent when sound is off; ducks under speech.
 *   SD.A.renderMood(name, s) / SD.A.renderSfx(name)  offline renders -> Promise {peak, rms, ...} (tests)
 *   Settings read: sound (sfx), music (false = off), musicVolume (number), readAloud, voiceName, speechRate.
 *   Music ducks while read-aloud speaks and fades (context suspends) while the tab is hidden.
 */
(function (SD) {
  "use strict";
  let ctx = null, G = null;
  const A = { on: true };
  const settings = () => (SD.save && SD.save.settings) || {};
  const R = Math.random, pick = (a) => a[(R() * a.length) | 0];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const vary = (a) => 1 + (R() * 2 - 1) * (a || 0.03);

  /* ---------- Shared graph ---------- */
  function impulse(c, secs) {
    const n = Math.round(c.sampleRate * secs), pre = Math.round(c.sampleRate * 0.012), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let y = 0;
      for (let i = pre; i < n; i++) {
        const k = (i - pre) / (n - pre), a = 0.55 - 0.42 * k;      // one-pole lowpass that darkens the tail
        y += a * ((R() * 2 - 1) - y); d[i] = y * Math.pow(1 - k, 2.6);
      }
    }
    return b;
  }
  function gain(c, v, to) { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  function graph(c) {
    const g = {};
    const comp = c.createDynamicsCompressor(), lim = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.25;
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    g.master = gain(c, 0.45); g.master.connect(comp); comp.connect(lim); lim.connect(c.destination);   // 0.45: the compressor adds ~+6 dB make-up gain
    g.verb = c.createConvolver(); g.verb.buffer = impulse(c, 1.8); g.verb.connect(gain(c, 0.55, g.master));
    g.sfx = gain(c, 1, g.master); g.sfx.connect(gain(c, 0.16, g.verb));
    g.mVol = gain(c, 0); g.mDuck = gain(c, 1, g.master); g.mVol.connect(g.mDuck); g.mDuck.connect(gain(c, 0.4, g.verb));
    g.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = g.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    const h = [0, 1, 0.45, 0.25, 0.12, 0.07, 0.04, 0.025];          // soft, warm pad timbre
    g.wave = c.createPeriodicWave(new Float32Array(h.length), new Float32Array(h));
    return g;
  }

  A.unlock = function () {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; } }
    if (ctx && !G) { try { G = graph(ctx); } catch (e) { G = null; } }
    if (ctx && ctx.state === "suspended" && !document.hidden) ctx.resume();
  };
  function live() { return A.on && settings().sound !== false && ctx && G; }

  /* ---------- Synth voices (absolute time t, destination out) ---------- */
  let stats = newStats();
  function newStats() { return { notes: 0, made: 0, t0: 0, ends: [], peak: 0 }; }   // notes = all events, made = new (transient) voices
  function busy(t) { stats.ends = stats.ends.filter((e) => e > t); return stats.ends.length; }
  function count(t, dur) { const n = busy(t) + 1; stats.ends.push(t + dur); stats.notes++; stats.made++; if (n > stats.peak) stats.peak = n; }
  function env(g, t, att, v, dur) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function osc(type, f, t, end) {
    const o = ctx.createOscillator();
    if (type === "pad") o.setPeriodicWave(G.wave); else o.type = type;
    o.frequency.setValueAtTime(f, t); o.start(t); o.stop(end + 0.05); return o;
  }
  /** FM bell / celesta / glockenspiel: bright attack, pure tail. ratio = modulator/carrier, idx = brightness. */
  function fm(t, f, dur, v, ratio, idx, out) {
    const o = osc("sine", f, t, t + dur), m = osc("sine", f * ratio, t, t + dur), mg = ctx.createGain(), g = ctx.createGain();
    mg.gain.setValueAtTime(f * idx, t); mg.gain.exponentialRampToValueAtTime(f * idx * 0.03 + 0.01, t + Math.min(dur, 0.6));
    m.connect(mg); mg.connect(o.frequency); env(g, t, 0.004, v, dur); o.connect(g); g.connect(out);
  }
  /** Plucked string: osc through a lowpass that closes quickly. */
  function pluck(t, f, dur, v, bright, out, type) {
    const o = osc(type || "triangle", f, t, t + dur), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = "lowpass"; lp.Q.value = 1.2; lp.frequency.setValueAtTime(bright, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.2, 120), t + dur * 0.5);
    env(g, t, 0.005, v, dur); o.connect(lp); lp.connect(g); g.connect(out);
  }
  /** One tone with a pitch slide (att = attack seconds, cut = lowpass Hz). */
  function tn(t, type, f0, f1, dur, v, out, att, cut) {
    const o = osc(type, f0, t, t + dur), g = ctx.createGain();
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, att || 0.01, v, dur);
    if (cut) { const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = cut; o.connect(lp); lp.connect(g); } else o.connect(g);
    g.connect(out);
  }
  /** Filtered noise burst (snow crunches, splats, whooshes, brushes). */
  function nz(t, dur, v, type, f0, f1, out, q, att) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = G.noise; s.loop = true; f.type = type || "lowpass"; f.Q.value = q || 0.8; f.frequency.setValueAtTime(f0 || 900, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (att) env(g, t, att, v, dur); else { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
    s.connect(f); f.connect(g); g.connect(out); s.start(t, R() * 1.5); s.stop(t + dur + 0.05);
  }

  /* ---------- Sound-effect helpers (relative delay, shared bus) ---------- */
  const at = (d) => ctx.currentTime + (d || 0);
  function bus(pan) {
    if (!pan || !ctx.createStereoPanner) return G.sfx;
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(G.sfx); return p;
  }
  /** Legacy helpers (unchanged signatures). */
  function tone(type, f0, f1, dur, vol, delay) { if (live()) tn(at(delay), type, f0, f1, dur, vol, G.sfx); }
  function noise(dur, vol, type, f0, f1, delay) { if (live()) nz(at(delay), dur, vol, type, f0, f1, G.sfx); }
  const bell = (f, dur, v, d, ratio, idx, pan) => fm(at(d), f, dur, v, ratio || 3.5, idx || 1.5, bus(pan));
  A.tone = tone; A.noise = noise;
  /** The shared AudioContext (null until the first tap unlocks audio). Games may build their own synth on it;
      check SD.A.live() first so the mute button and the teacher's sound setting are respected. */
  Object.defineProperty(A, "ctx", { get: () => ctx });
  /** Input node of the shared sfx bus (compressed + reverb send). Connect custom synths here instead of ctx.destination. */
  Object.defineProperty(A, "out", { get: () => (G ? G.sfx : null) });
  A.live = () => !!live();

  function cheer(crowd) {
    const t = at(0);
    if (crowd) {
      [720, 980, 1180, 1550, 2500].forEach((f, i) => {   // "yaaay" formants with a wobbly crowd envelope
        const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), p = bus((i - 2) * 0.25);
        s.buffer = G.noise; s.loop = true; bp.type = "bandpass"; bp.Q.value = 5; bp.frequency.setValueAtTime(f * vary(0.06), t);
        bp.frequency.linearRampToValueAtTime(f * 1.12, t + 0.35); bp.frequency.linearRampToValueAtTime(f * 0.95, t + 1.4);
        const v = i === 4 ? 0.05 : 0.11, t1 = t + R() * 0.08;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t1 + 0.18);
        for (let k = 1; k < 6; k++) g.gain.linearRampToValueAtTime(v * (0.55 + R() * 0.5) * (1 - k / 7), t1 + 0.18 + k * 0.2);
        g.gain.exponentialRampToValueAtTime(0.0001, t1 + 1.6);
        s.connect(bp); bp.connect(g); g.connect(p); s.start(t, R()); s.stop(t + 1.7);
      });
      for (let i = 0; i < 14; i++) nz(t + 0.1 + R() * 1.1, 0.035, 0.05 + R() * 0.05, "bandpass", 1500 + R() * 900, 0, bus(R() * 1.2 - 0.6), 0.9);
    }
    [523, 659, 784, 1047].forEach((f, i) => fm(t + i * 0.085, f, 0.5, 0.075, 2, 1.2, G.sfx));
    fm(t + 0.36, 1319, 1.1, 0.085, 2, 1.4, G.sfx); fm(t + 0.36, 1568, 0.9, 0.04, 3.5, 1, G.sfx);
  }

  /** Shared sound effects. Every one is quiet-safe (no-op until unlocked or when sound is off). */
  const SFX = {
    tap() { const k = vary(0.05); tn(at(), "sine", 950 * k, 620 * k, 0.05, 0.06, G.sfx, 0.003); nz(at(), 0.018, 0.02, "highpass", 4500, 0, G.sfx); },
    right() {
      const k = vary(0.012);
      [659, 784, 1047].forEach((f, i) => bell(f * k, 0.9, 0.085, i * 0.075, 2, 1.1));
      [2093, 2637, 3136].forEach((f, i) => bell(f * k, 0.35, 0.022, 0.24 + i * 0.05, 3.5, 0.8, (i - 1) * 0.4));
    },
    wrong() {                                   // a soft "hmm-mm", never harsh
      const k = vary(0.02);
      tn(at(), "triangle", 392 * k, 370 * k, 0.2, 0.07, G.sfx, 0.025, 1100);
      tn(at(0.17), "triangle", 330 * k, 300 * k, 0.32, 0.07, G.sfx, 0.025, 900);
    },
    coin() {
      const k = vary(0.015);
      tn(at(), "square", 988 * k, 0, 0.07, 0.035, G.sfx, 0.003, 3200);
      tn(at(0.065), "square", 1319 * k, 0, 0.26, 0.035, G.sfx, 0.003, 3200);
      for (let i = 0; i < 4; i++) bell(pick([2637, 3136, 3520, 4186]) * k, 0.3, 0.016, 0.12 + i * 0.045, 3.5, 0.7, R() - 0.5);
    },
    step(kk) { nz(at(), 0.09, 0.05, "bandpass", (kk ? 900 : 700) * vary(0.1), 0, G.sfx); },
    crunch() {
      const n = 3 + (R() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) nz(at(i * 0.045 + R() * 0.015), 0.05 + R() * 0.03, 0.1, "bandpass", 1100 + R() * 1100, 0, G.sfx, 1.1);
      nz(at(), 0.1, 0.05, "lowpass", 420, 0, G.sfx);
    },
    whoosh() {
      const k = vary(0.08), t = at(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null, o = p || G.sfx;
      if (p) { const s = R() < 0.5 ? -1 : 1; p.pan.setValueAtTime(-0.6 * s, t); p.pan.linearRampToValueAtTime(0.6 * s, t + 0.4); p.connect(G.sfx); }
      nz(t, 0.42, 0.17, "bandpass", 350 * k, 2200 * k, o, 1.2, 0.1);
      nz(t, 0.3, 0.045, "highpass", 3500, 0, o, 0.7, 0.08);
    },
    splat() {
      const k = vary(0.05);
      nz(at(), 0.25, 0.17, "lowpass", 2000 * k, 260, G.sfx);
      tn(at(), "sine", 200 * k, 70, 0.16, 0.1, G.sfx, 0.004);
      for (let i = 0; i < 3; i++) nz(at(0.03 + i * 0.04 + R() * 0.02), 0.05, 0.05, "bandpass", 600 + R() * 700, 0, G.sfx, 2);
    },
    pop() { const k = vary(0.06); tn(at(), "sine", 420 * k, 1100 * k, 0.09, 0.11, G.sfx, 0.003); nz(at(), 0.015, 0.04, "highpass", 2500, 0, G.sfx); },
    cheer() { cheer(true); },
    win() { cheer(false); },
    jingle() {                                   // sleigh bells
      for (let i = 0; i < 7; i++) {
        const d = i * 0.065 + R() * 0.02;
        bell(2600 + R() * 800, 0.22, 0.04, d, 1.47, 3, R() * 0.8 - 0.4);
        nz(at(d), 0.06, 0.025, "highpass", 6500, 0, G.sfx);
      }
    },
    tick() { const k = vary(0.03); tn(at(), "triangle", 1500 * k, 1250 * k, 0.045, 0.05, G.sfx, 0.002); nz(at(), 0.02, 0.02, "bandpass", 3000, 0, G.sfx, 2); },
    buzzer() {                                   // friendly "time's up" horn
      [[294, 0], [233, 0.26]].forEach(([f, d]) => [0.995, 1.005].forEach((x) => tn(at(d), "sawtooth", f * x, 0, d ? 0.55 : 0.24, 0.045, G.sfx, 0.03, 1000)));
    },
    splash() {
      const k = vary(0.05);
      nz(at(), 0.5, 0.14, "lowpass", 2600 * k, 250, G.sfx, 0.8, 0.012);
      nz(at(0.04), 0.25, 0.05, "highpass", 3000, 0, G.sfx);
      tn(at(), "sine", 300 * k, 120, 0.15, 0.06, G.sfx, 0.004);
      for (let i = 0; i < 4; i++) { const f = 500 + R() * 400; tn(at(0.08 + i * 0.06 + R() * 0.02), "sine", f, f * 1.8, 0.06, 0.03, G.sfx, 0.004); }
    },
    sparkle() {
      const s = [1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637]; let j = (R() * 3) | 0;
      for (let i = 0; i < 5; i++) { bell(s[j] * 2, 0.5, 0.034, i * 0.055, 4, 1.2, (i - 2) * 0.25); j = Math.min(s.length - 1, j + 1 + (R() < 0.3 ? 1 : 0)); }
    },
    bump() { const k = vary(0.06); tn(at(), "sine", 150 * k, 55, 0.18, 0.18, G.sfx, 0.004); nz(at(), 0.09, 0.07, "lowpass", 500, 0, G.sfx); },
    boost() {
      tn(at(), "sawtooth", 220, 880, 0.35, 0.045, G.sfx, 0.02, 2600);
      nz(at(), 0.35, 0.06, "bandpass", 600, 3000, G.sfx, 1.2, 0.05);
      bell(1760, 0.45, 0.04, 0.3, 2, 1);
    },
    ding() { const k = vary(0.012); bell(1320 * k, 1.0, 0.08, 0, 3.5, 1.3); tn(at(), "sine", 2640 * k, 0, 0.4, 0.02, G.sfx); },
    chime() { const k = vary(0.012); bell(1047 * k, 0.8, 0.06, 0, 2, 1); bell(1568 * k, 0.9, 0.05, 0.09, 2, 1); },
    buy() {                                      // shop "cha-ching": two drawer clicks, the register bell, a sparkle
      const k = vary(0.01);
      [0, 0.09].forEach((d, i) => { nz(at(d), 0.05, 0.09, "bandpass", (i ? 3400 : 2600) * k, 0, G.sfx, 3); tn(at(d), "square", (i ? 1568 : 1175) * k, 0, 0.06, 0.03, G.sfx, 0.002, 3000); });
      [2093, 2637, 3136].forEach((f) => bell(f * k, 1.1, 0.05, 0.2, 3.5, 1.6));
      tn(at(0.2), "triangle", 1047 * k, 0, 0.5, 0.05, G.sfx, 0.004);
      [1568, 2093, 2637, 3136, 4186].forEach((f, i) => bell(f * k, 0.45, 0.026, 0.42 + i * 0.06, 4, 1.1, (i - 2) * 0.3));
    }
  };
  SFX.click = SFX.tap; SFX.swoosh = SFX.whoosh; SFX.thud = SFX.bump;
  A.sfx = {};
  Object.keys(SFX).forEach((n) => { const f = SFX[n]; A.sfx[n] = function () { if (live()) f.apply(null, arguments); }; });

  /* ---------- Generative music ---------- */
  const MAJ = [0, 2, 4, 5, 7, 9, 11];
  const sn = (d) => 12 * Math.floor(d / 7) + MAJ[((d % 7) + 7) % 7];
  const isCT = (d) => { const m = ((d % 7) + 7) % 7; return m === 0 || m === 2 || m === 4; };
  const snapCT = (d) => { const m = ((d % 7) + 7) % 7; return m === 1 || m === 3 ? d - 1 : m === 5 ? d - 1 : m === 6 ? d + 1 : d; };
  const CAP = 7;                                  // transient voices; plus 4 persistent (3 pad + bass)

  /** A one-bar motif: 16 steps of null or {d (degree from chord root), v}. */
  function motif(density, w16) {
    const m = new Array(16).fill(null); let d = pick([0, 2, 4, 4, 7]), n = 0;
    for (let s = 0; s < 16; s++) {
      const w = s % 4 === 0 ? 1.35 : s % 2 === 0 ? 0.85 : w16;
      if (R() < density * w) {
        d += pick([-2, -1, -1, 0, 1, 1, 2, 3, -3]); d = Math.max(-2, Math.min(7, d));
        if (s % 8 === 0) d = snapCT(d);
        m[s] = { d, v: s % 4 === 0 ? 1 : 0.75 }; n++;
      }
    }
    if (!n) m[0] = { d: 4, v: 1 };
    return m;
  }

  /* Each mood: key root (MIDI), bpm, swing (0..0.33), chord progression (scale degrees), bars per chord (cb),
     seventh chords (j7), pad level/cutoff, bass wave, melody {density, w16, play}, beat(p, s, t, sd, bar). */
  const MOODS = {
    cozy: {
      root: 65, bpm: 80, swing: 0.15, prog: [0, 5, 3, 4, 0, 2, 3, 4], cb: 1, pad: 0.07, cut: 1100, bassType: "triangle",
      mel: { density: 0.3, w16: 0.1, play: (p, t, f, v) => fm(t, f * 2, 1.4, 0.11 * v, 4, 1.1, p.out) },
      beat(p, s, t, sd, bar) {
        if (s === 0) p.bass(t, p.f(p.ch, -2), 1.6, 0.17);
        if (s === 8) p.bass(t, p.f(p.ch + (bar % 2 ? 2 : 4), -2), 1.2, 0.13);
        if (s === 4 || s === 6 || s === 12 || s === 14) p.orn(t, () => pluck(t, p.f(p.ch + [0, 2, 4, 7][(s / 2) % 4 | 0], 0), 0.5, 0.045 * p.hv(), 1800, p.out));
        if (s % 4 === 2) p.shake(t, 0.016 * p.hv(), 0.05);
        if (s === 4 || s === 12) p.brush(t, 0.03 * p.hv(), 0.12);
      }
    },
    sled: {
      root: 62, bpm: 138, swing: 0, prog: [0, 4, 5, 3], cb: 1, pad: 0.05, cut: 1600, bassType: "triangle",
      mel: { density: 0.36, w16: 0.15, play: (p, t, f, v) => fm(t, f * 2, 0.7, 0.09 * v, 4, 2, p.out) },
      beat(p, s, t, sd, bar) {
        if (s === 0 || s === 8 || (s === 10 && bar % 2)) p.kick(t, 0.17);
        if (s === 4 || s === 12) p.brush(t, 0.06 * p.hv(), 0.1);
        p.shake(t, (s % 4 === 2 ? 0.032 : s % 2 ? 0.014 : 0.022) * p.hv(), 0.045);
        if (s % 2 === 0) p.bass(t, p.f(p.ch, s % 4 === 2 ? -1 : -2), sd * 1.7, 0.15);
        if (s % 2 === 0) p.orn(t, () => pluck(t, p.f(p.ch + [0, 2, 4, 7, 9, 7, 4, 2][(s / 2) | 0], 0), 0.25, 0.04 * p.hv(), 2600, p.out));
        if (s === 0 && bar % 4 === 0) p.orn(t, () => fm(t, 2600 + R() * 600, 0.4, 0.02, 1.47, 3, p.out));
      }
    },
    cocoa: {
      root: 58, bpm: 96, swing: 0.33, prog: [1, 4, 0, 5], cb: 1, j7: true, pad: 0.05, cut: 1200, bassType: "sine",
      mel: { density: 0.26, w16: 0, play: (p, t, f, v) => fm(t, f * 2, 1.2, 0.09 * v, 1, 1.2, p.out) },
      beat(p, s, t, sd, bar) {
        if (s % 4 === 0) {                        // walking bass: root, chord tone, fifth, approach to the next root
          const b = s / 4, nx = p.nextCh(), d = [p.ch, p.ch + pick([2, 4]), p.ch + 4, nx + (R() < 0.5 ? 1 : -1)][b];
          p.bass(t, p.f(d, -1), sd * 3.4, b === 0 ? 0.19 : 0.15);
        }
        if (s === 0 || s === 4 || s === 6 || s === 8 || s === 12 || s === 14) p.orn(t, () => fm(t, 3800, 0.28, (s % 4 ? 0.008 : 0.012) * p.hv(), 1.41, 3, p.out));
        if (s === 4 || s === 12) p.brush(t, 0.045 * p.hv(), 0.09);
        if (s === 0 || s === 8) p.brush(t, 0.016, 0.3);
      }
    },
    fishing: {
      root: 60, bpm: 64, swing: 0.1, prog: [0, 3, 5, 4], cb: 2, j7: true, pad: 0.075, cut: 900, lfo: 0.07, bassType: "sine",
      mel: { density: 0.17, w16: 0, play: (p, t, f, v) => fm(t, f * 2, 2.6, 0.08 * v, 3, 0.9, p.out) },
      beat(p, s, t, sd, bar) {
        if (s === 0) p.bass(t, p.f(bar % 2 ? p.ch + 4 : p.ch, -2), 3.2, bar % 2 ? 0.1 : 0.14);
        if (s % 2 === 0 && R() < 0.035) p.orn(t, () => { const f = 900 + R() * 500; tn(t, "sine", f, f * 1.6, 0.08, 0.02, p.out, 0.004); });
        if (s === 8 && R() < 0.3) p.shake(t, 0.012, 0.18);
      }
    },
    snowball: {
      root: 67, bpm: 120, swing: 0.22, prog: [0, 3, 0, 4], cb: 1, pad: 0.035, cut: 1400, bassType: "triangle",
      mel: { density: 0.38, w16: 0.35, play: (p, t, f, v) => fm(t, f * 2, 0.35, 0.1 * v, 3.9, 1.5, p.out) },
      beat(p, s, t, sd, bar) {
        if (s === 0) p.bass(t, p.f(p.ch, -2), sd * 1.6, 0.18);
        if (s === 8) p.bass(t, p.f(p.ch + 4, -2), sd * 1.6, 0.15);
        if (s === 14 && bar % 2) p.bass(t, p.f(p.ch + 5, -2), sd * 1.2, 0.11);
        if (s === 0 || s === 8) p.kick(t, 0.11);
        if (s === 4 || s === 12) p.orn(t, () => { [2, 4].forEach((k) => pluck(t, p.f(p.ch + k, 0), 0.14, 0.035 * p.hv(), 2200, p.out)); });
        if (s === 2 || s === 6 || s === 14) p.orn(t, () => tn(t, "sine", s === 2 ? 820 : 1180, 0, 0.05, 0.045 * p.hv(), p.out, 0.002));
        if (s % 4 === 2) p.shake(t, 0.02 * p.hv(), 0.05);
      }
    },
    snowman: {
      root: 63, bpm: 104, swing: 0.25, prog: [0, 5, 1, 4], cb: 1, pad: 0.04, cut: 1100, bassType: "triangle",
      mel: { density: 0.34, w16: 0.2, play: (p, t, f, v) => pluck(t, f, 0.22, 0.06 * v, 1500, p.out, "sawtooth") },
      beat(p, s, t, sd, bar) {
        const bs = { 0: [0, 0.17], 6: [4, 0.12], 8: [0, 0.14], 12: [2, 0.12] }[s];
        if (bs) p.bass(t, p.f(p.ch + bs[0], -2), sd * 1.4, bs[1]);
        if (s % 2 === 0) p.orn(t, () => fm(t, p.f(p.ch + [0, 2, 4, 7, 9, 7, 4, 2][(s / 2) | 0], 1), 0.9, 0.035 * p.hv(), 3.5, 1, p.out));
        if (s === 0 && bar % 2 === 0) p.orn(t, () => fm(t, 3520, 1.2, 0.014, 3.73, 2, p.out));
        if (s === 4 || s === 12) p.brush(t, 0.028 * p.hv(), 0.1);
      }
    }
  };
  const ALIAS = { title: "cozy", yard: "cozy", hub: "cozy", create: "cozy", closet: "cozy" };
  const moodName = (n) => (n == null || n === false ? null : MOODS[n] ? n : ALIAS[n] || null);

  /** One running mood. Pad (3 voices), bass (1) and the two noise "kits" are persistent nodes reused for every note. */
  function Player(name, now) {
    const M = MOODS[name], c = ctx; this.M = M; this.name = name;
    this.out = gain(c, 0.0001, G.mVol);
    const pf = c.createBiquadFilter(), pg = gain(c, 0, this.out), lfo = c.createOscillator(), lg = gain(c, M.cut * 0.25);
    pf.type = "lowpass"; pf.frequency.value = M.cut; pf.Q.value = 0.5; pf.connect(pg);
    lfo.frequency.value = M.lfo || 0.13; lfo.connect(lg); lg.connect(pf.frequency);
    this.pads = [0, 1, 2].map((i) => { const o = c.createOscillator(); o.setPeriodicWave(G.wave); o.detune.value = (i - 1) * 6; o.frequency.value = 220; o.connect(gain(c, 0.33, pf)); return o; });
    this.pg = pg;
    const bo = c.createOscillator(), bf = c.createBiquadFilter(); bo.type = M.bassType; bf.type = "lowpass"; bf.frequency.value = 700;
    this.bg = gain(c, 0, this.out); bo.connect(bf); bf.connect(this.bg); this.bo = bo;
    const kit = (type, f, q) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = gain(c, 0, this.out); s.buffer = G.noise; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(g); this.srcs.push(s); return g; };
    this.srcs = [lfo, bo].concat(this.pads);
    this.sh = kit("highpass", 7000, 0.7); this.br = kit("bandpass", 3000, 0.6);
    this.srcs.forEach((s) => s.start(now));
    this.next = now + 0.3; this.i = 0; this.ch = M.prog[0]; this.mA = this.mB = null;
  }
  Player.prototype = {
    f(d, oct) { return mtof(this.M.root + 12 * (oct || 0) + sn(d)); },
    hv() { return 0.85 + R() * 0.3; },
    nextCh() { const M = this.M, bar = (this.i / 16) | 0, k = ((bar / M.cb) | 0) + 1; return M.prog[k % M.prog.length]; },
    orn(t, fn) { if (busy(t) < CAP) { fn(); count(t, 0.4); } },
    bass(t, f, dur, v) {
      const g = this.bg.gain; this.bo.frequency.setTargetAtTime(f, t, 0.004);
      g.cancelScheduledValues(t); g.setTargetAtTime(v, t, 0.006); g.setTargetAtTime(0.0001, t + 0.03, dur / 3);
      stats.notes++;
    },
    hit(g, t, v, len) { g.gain.setTargetAtTime(v, t, 0.002); g.gain.setTargetAtTime(0.0001, t + 0.008, len / 4); stats.notes++; },
    shake(t, v, len) { this.hit(this.sh, t, v, len); },
    brush(t, v, len) { this.hit(this.br, t, v, len); },
    kick(t, v) { if (busy(t) < CAP + 1) { tn(t, "sine", 110, 42, 0.22, v, this.out, 0.003); count(t, 0.22); } },
    padTo(t) {
      const M = this.M, tones = M.j7 ? [2, 4, 6] : [0, 2, 4], lo = M.root - 10;
      const ps = tones.map((k) => { let m = M.root + sn(this.ch + k); while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m; }).sort((a, b) => a - b);
      this.pads.forEach((o, i) => o.frequency.setTargetAtTime(mtof(ps[i]), t, 0.05));
      const g = this.pg.gain; g.setTargetAtTime(M.pad * 0.7, t, 0.04); g.setTargetAtTime(M.pad, t + 0.12, 0.5);
      stats.notes += 3;
    },
    play(i, t0, sd) {
      const M = this.M, s = i % 16, bar = (i / 16) | 0, t = t0 + [0, 0.5, 1, 0.5][s % 4] * 2 * M.swing * sd + (R() - 0.5) * 0.012;
      if (s === 0 && bar % M.cb === 0) { this.ch = M.prog[((bar / M.cb) | 0) % M.prog.length]; this.padTo(t0); }
      if (s === 0 && (bar % 8 === 0 || !this.mA)) {
        if (!this.mA || R() < 0.6) this.mA = motif(M.mel.density, M.mel.w16);
        if (!this.mB || R() < 0.6) this.mB = motif(M.mel.density * 1.1, M.mel.w16);
      }
      const ph = bar % 4, mm = ph === 2 ? this.mB : this.mA, n = mm[s];
      if (n) {
        let d = n.d;
        if (ph === 3 && s >= 12) d = isCT(d) ? d : snapCT(d);     // phrase ends settle on a chord tone
        if (busy(t) < CAP + 1) { M.mel.play(this, t, this.f(this.ch + d, 0), n.v * this.hv()); count(t, 0.8); }
      }
      M.beat(this, s, t, sd, bar);
    },
    schedule(until) {
      const sd = 60 / this.M.bpm / 4;
      while (this.next < until) { this.play(this.i, this.next, sd); this.next += sd; this.i++; }
    },
    stop(now, secs) {
      this.out.gain.cancelScheduledValues(now); this.out.gain.setTargetAtTime(0.0001, now, secs / 4);
      const end = now + secs + 0.3; this.srcs.forEach((s) => { try { s.stop(end); } catch (e) {} });
      setTimeout(() => { try { this.out.disconnect(); } catch (e) {} }, (secs + 1) * 1000);
    }
  };

  let cur = null, want = "cozy", userVol = null, autoOn = true, lastLvl = -1, ducked = false, lastSpeak = 0;
  const LOOK = 0.35;
  function musicLevel() {
    const s = settings();
    if (!A.on || s.music === false || document.hidden) return 0;
    const v = userVol != null ? userVol : typeof s.musicVolume === "number" ? s.musicVolume : 0.35;
    return Math.max(0, Math.min(1, v));
  }
  function switchMusic() {
    const now = ctx.currentTime;
    if (cur) cur.stop(now, 1.6);
    cur = want ? new Player(want, now) : null;
    if (cur) { cur.out.gain.setTargetAtTime(1, now + 0.2, 0.45); stats = newStats(); stats.t0 = now || 0.001; }
  }
  /** Crossfade to a mood (see header); null fades out. */
  A.music = function (name) {
    want = moodName(name);
    if (ctx && G && (cur ? cur.name : null) !== want) switchMusic();
    return want;
  };
  A.autoMusic = (on) => { autoOn = on !== false; if (autoOn) sceneKey = ""; };
  A.musicVolume = function (v) {
    if (v != null) { userVol = Math.max(0, Math.min(1, +v || 0)); lastLvl = -1; }
    return musicLevel();
  };
  A.musicStats = function () {
    const dt = ctx && stats.t0 ? Math.max(0.001, ctx.currentTime - stats.t0) : 0;
    return { mood: cur ? cur.name : null, notes: stats.notes, secs: +dt.toFixed(1), notesPerSec: dt ? +(stats.notes / dt).toFixed(1) : 0, newVoicesPerSec: dt ? +(stats.made / dt).toFixed(1) : 0,
      peakVoices: stats.peak, persistentVoices: cur ? 4 : 0, level: musicLevel(), ducked };
  };

  /* Scene tracking: pick the mood from SD.App.mode and the running game (no edits needed in main.js/games.js). */
  let sceneKey = "", gameId = null, wrapped = false;
  function sceneTick() {
    const Gm = SD.Games;
    if (Gm && !wrapped && typeof Gm.start === "function") {
      const s = Gm.start; Gm.start = function (id) { gameId = id; return s.apply(this, arguments); }; wrapped = true;
    }
    const App = SD.App; if (!App || !autoOn) return;
    const mode = App.mode, id = Gm && typeof Gm.current === "function" ? Gm.current() : gameId;
    const key = mode === "game" ? "game:" + (id || "") : String(mode || "");
    if (key === sceneKey) return;
    sceneKey = key; A.music(mode === "game" ? (MOODS[id] ? id : "cozy") : "cozy");
  }
  /* ---------- Snowmobile hum (persistent voice while riding; built on first use, torn down after idling) ---------- */
  let hum = null, humLast = 0, humWant = 0, humAvg = 0;
  function humBuild() {
    const t = ctx.currentTime, h = { o1: ctx.createOscillator(), o2: ctx.createOscillator(), lfo: ctx.createOscillator(), lg: ctx.createGain(), am: ctx.createGain(), lp: ctx.createBiquadFilter(), g: ctx.createGain() };
    h.o1.type = "sawtooth"; h.o2.type = "square"; h.lfo.type = "sine";
    h.o1.frequency.value = 52; h.o2.frequency.value = 26.3; h.lfo.frequency.value = 16;
    h.lp.type = "lowpass"; h.lp.Q.value = 2.2; h.lp.frequency.value = 320;
    h.am.gain.value = 0.75; h.lg.gain.value = 0.25; h.lfo.connect(h.lg); h.lg.connect(h.am.gain);   // two-stroke putter
    const m2 = gain(ctx, 0.5); h.o1.connect(h.am); h.o2.connect(m2); m2.connect(h.am);
    h.am.connect(h.lp); h.lp.connect(h.g); h.g.gain.setValueAtTime(0, t); h.g.connect(G.sfx);
    [h.o1, h.o2, h.lfo].forEach((o) => o.start(t));
    return h;
  }
  function humStop() { if (!hum) return; const h = hum; hum = null; try { h.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); [h.o1, h.o2, h.lfo].forEach((o) => o.stop(ctx.currentTime + 0.4)); } catch (e) {} }
  /** speed01: 0 = standing still (fades out), 1 = full snowmobile speed. Call each frame while riding. */
  A.rideHum = function (speed01) {
    humWant = Math.max(0, Math.min(1, +speed01 || 0)); humLast = performance.now();
    if (!ctx || !G || ctx.state !== "running") return;
    if (!live()) { humStop(); return; }
    if (humWant > 0.02 && !hum) hum = humBuild();
    if (hum) humSet();
  };
  function humSet() {
    const now = ctx.currentTime, x = humWant; humAvg += (x - humAvg) * 0.15;
    const v = x > 0.02 ? (0.02 + 0.045 * humAvg) * (ducked ? 0.3 : 1) : 0;
    hum.g.gain.setTargetAtTime(v, now, x > 0.02 ? 0.08 : 0.18);
    hum.o1.frequency.setTargetAtTime(52 + 46 * humAvg, now, 0.12); hum.o2.frequency.setTargetAtTime(26.3 + 23 * humAvg, now, 0.12);
    hum.lp.frequency.setTargetAtTime(300 + 520 * humAvg, now, 0.12); hum.lfo.frequency.setTargetAtTime(14 + 16 * humAvg, now, 0.12);
    if (x <= 0.02) humAvg *= 0.8;
  }
  function humTick() {   // every 100 ms: fade when the town stopped calling, stop the voice after ~1 s of quiet
    if (!hum) return;
    const t = performance.now();
    if (!live() || t - humLast > 300) humWant = 0;
    humSet();
    if (humWant > 0.02) hum.idleT = 0;
    else if (!hum.idleT) hum.idleT = t;
    else if (t - hum.idleT > 1200) humStop();
  }

  function speaking() {
    let sp = false; try { sp = "speechSynthesis" in window && speechSynthesis.speaking && !speechSynthesis.paused; } catch (e) {}
    const now = Date.now(); if (sp) lastSpeak = now;
    return now - lastSpeak < 450;
  }
  let ticks = 0;
  function tick() {
    if (ticks++ % 5 === 0) sceneTick();
    if (!ctx || !G) return;
    const now = ctx.currentTime, d = speaking();
    if (d !== ducked) { ducked = d; G.mDuck.gain.setTargetAtTime(d ? 0.2 : 1, now, d ? 0.06 : 0.35); }
    humTick();
    const lvl = musicLevel();
    if (lvl !== lastLvl) { G.mVol.gain.setTargetAtTime(lvl, now, lastLvl < 0 ? 0.3 : 0.12); lastLvl = lvl; }
    if ((cur ? cur.name : null) !== want) switchMusic();
    if (!cur || ctx.state !== "running") return;
    if (lvl <= 0) { cur.next = Math.max(cur.next, now + 0.1); return; }   // muted: don't schedule, save CPU
    if (cur.next < now) cur.next = now + 0.05;                            // resumed after a stall: no burst
    cur.schedule(now + LOOK);
  }
  setInterval(tick, 100);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    tick();
    if (document.hidden) setTimeout(() => { if (document.hidden && ctx.state === "running") ctx.suspend(); }, 500);
    else if (ctx.state === "suspended") ctx.resume();
  });

  /* ---------- Offline renders (tests): swap in an OfflineAudioContext, schedule, render, measure. ---------- */
  function measure(buf) {
    let peak = 0, sum = 0, n = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) { const x = Math.abs(d[i]); if (x > peak) peak = x; sum += x * x; n++; } }
    const rms = Math.sqrt(sum / n), db = (x) => +(20 * Math.log10(Math.max(x, 1e-9))).toFixed(1);
    return { peak: +peak.toFixed(4), rms: +rms.toFixed(4), peakDb: db(peak), rmsDb: db(rms) };
  }
  function offline(secs, fn, delay) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, oc = new OC(2, Math.round(44100 * secs), 44100);
    const og = graph(oc); let extra = {};
    const run = () => {
      const save = [ctx, G, stats]; ctx = oc; G = og; stats = newStats();
      try { extra = fn() || {}; } finally { ctx = save[0]; G = save[1]; stats = save[2]; }
    };
    if (delay) oc.suspend(delay).then(() => { run(); oc.resume(); }); else run();
    return oc.startRendering().then((b) => Object.assign(extra, measure(b)));
  }
  /** Render secs (default 5) of a mood at the current music level; resolves {peak, rms, peakDb, rmsDb, notes, peakVoices}. */
  A.renderMood = (name, secs) => offline((secs || 5) + 0.5, () => {   // 0.5 s lead-in lets the compressor settle
    G.mVol.gain.value = userVol != null ? userVol : 0.35;
    const p = new Player(moodName(name) || "cozy", 0); p.out.gain.value = 1; p.next = 0.5; p.schedule((secs || 5) + 0.5);
    return { mood: p.name, notes: stats.notes, made: stats.made, peakVoices: stats.peak + 4 };
  });
  /** Render one sound effect (2.5 s, optionally starting after delay s). */
  A.renderSfx = (name, delay) => offline(2.5 + (delay || 0), () => { A.sfx[name](); return { sfx: name }; }, delay);

  /* ---------- Read aloud (DESIGN_v2 section 8) ---------- */
  const TOP = ["ava", "aria", "jenny", "ana"];       // Microsoft Edge Online (Natural) voices, best first
  const langOf = (v) => (v.lang || "").toLowerCase().replace("_", "-");
  function score(v) {
    const n = v.name.toLowerCase(), lang = langOf(v);
    if (!lang.startsWith("en")) return -1;
    let s = lang === "en-us" ? 0 : -500;              // other English voices only if there is no en-US voice
    if (/microsoft/.test(n) && /online/.test(n) && /natural/.test(n)) {
      const k = TOP.findIndex((t) => new RegExp("\\b" + t + "\\b").test(n));
      s += k >= 0 ? 1000 - k * 10 : 900;
    } else if (/natural|neural|premium|enhanced/.test(n)) s += 700;
    else if (/google us english/.test(n)) s += 600;
    else if (/google/.test(n)) s += 400;
    else s += 100 + (/samantha|allison|zira|chrome os/.test(n) ? 20 : 0);
    return s;
  }
  let all = [], voices = [];
  const voiceFns = [];
  function loadVoices() {
    try { all = speechSynthesis.getVoices() || []; } catch (e) { all = []; }
    voices = all.filter((v) => score(v) >= 0).sort((a, b) => score(b) - score(a));
    const us = voices.filter((v) => langOf(v) === "en-us");
    if (us.length) voices = us;
    voiceFns.forEach((f) => { try { f(); } catch (e) {} });
  }
  if ("speechSynthesis" in window) {
    loadVoices();
    if (speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", loadVoices); else speechSynthesis.onvoiceschanged = loadVoices;
  }
  /** Ranked voices offered in the teacher's dropdown (en-US, best first). */
  A.voices = () => voices.slice();
  /** Run fn whenever the browser's voice list changes (they load late in Chrome/Edge). */
  A.onVoices = (fn) => voiceFns.push(fn);
  /** The voice read-aloud will use: the teacher's pick (settings.voiceName) or the best ranked one. */
  A.voice = function () {
    const name = settings().voiceName;
    if (name) { const v = all.find((x) => x.name === name); if (v) return v; }
    return voices[0] || null;
  };

  let token = 0, keep = [];
  /**
   * Read aloud. parts = a string or a list of strings and {pause: ms} gaps, spoken one after another.
   * force=true ignores the teacher's read-aloud setting (the "read it to me" buttons).
   * o.onPart(i) runs as part i (index in parts) starts; o.onDone() after the last part. Returns a token; a newer say() or hush() stops this one.
   * Music ducks while speech plays.
   */
  A.say = function (parts, force, o) {
    o = o || {};
    if (!("speechSynthesis" in window) || !parts || (Array.isArray(parts) && !parts.length)) return 0;
    if (!force && (!A.on || settings().readAloud === false)) return 0;
    const my = ++token; parts = Array.isArray(parts) ? parts : [parts];
    try { speechSynthesis.cancel(); } catch (e) {}
    keep = [];
    lastSpeak = Date.now() + 300; tick();              // duck before the first syllable
    let i = 0;
    const next = () => {
      if (my !== token) return;
      if (i >= parts.length) { if (o.onDone) o.onDone(); return; }
      const idx = i++, p = parts[idx];
      if (p && typeof p === "object") { lastSpeak = Date.now() + (+p.pause || 300); setTimeout(next, +p.pause || 300); return; }
      if (!p) { next(); return; }
      try {
        const u = new SpeechSynthesisUtterance(String(p)), v = A.voice();
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
        u.rate = +settings().speechRate || 0.93;
        u.onstart = () => { lastSpeak = Date.now(); if (my === token && o.onPart) o.onPart(idx); };
        u.onend = u.onerror = () => next();
        keep.push(u);                                  // Chrome drops onend if the utterance is garbage-collected
        speechSynthesis.speak(u);
      } catch (e) {}
    };
    setTimeout(next, 40);                              // ~40 ms after cancel() so the first syllable isn't clipped
    return my;
  };
  A.hush = function () { token++; keep = []; try { speechSynthesis.cancel(); } catch (e) {} };
  /** True while say() token t is still the latest one. */
  A.saying = (t) => !!t && t === token;

  SD.A = A;
})(window.SD);
