/* Snow Day core: sound effects, generative music (all Web Audio synthesis, no files to download) and read-aloud.
 *
 * Graph:  sfx bus ─┐                 ┌─> reverb (generated-noise convolver) ─┐
 *         music ───┴─ vol ─ duck ────┴──────────────────────────────────────┴─> master ─ compressor ─ limiter ─> out
 *
 * API
 *   SD.A.unlock()            create/resume the AudioContext (call from a tap; main.js does on the first pointerdown)
 *   SD.A.wake()              start sound again after the browser stopped it (runs by itself: page shown again, next tap)
 *   SD.A.utter(u, still, lost)  hand one utterance to the browser's voice and notice when it is silently dropped
 *   SD.A.sfx.<name>()        shared effects; games may add their own (SD.A.sfx.myName = () => {...})
 *   SD.A.tone / SD.A.noise   low-level helpers (same signatures as before; now routed through the shared bus)
 *   SD.A.ctx / SD.A.out      the AudioContext / the sfx bus input node (null until unlocked). Check SD.A.live().
 *   SD.A.music(name|null)    crossfade to a mood: "cozy" (aliases title, yard, hub), "sled", "cocoa", "fishing",
 *                            "snowball", "snowman"; null fades music out. Holds until the next scene change.
 *   SD.A.autoMusic(on)       pick the mood from SD.App.mode + the running game (default on)
 *   SD.A.musicVolume(v?)     get/set the music level 0..1 (default settings.musicVolume or 0.28)
 *   SD.A.sfxVolume(v?)       get/set the SFX level 0..1 (default settings.sfxVolume or 0.90; scaled by 1.65x)
 *   SD.A.setMusicMuted(b)    mute/unmute music immediately via G.mVol.gain
 *   SD.A.setSfxMuted(b)      mute/unmute SFX immediately via G.sfx.gain
 *   SD.A.mixerState()        { musicOn, musicVolume, sfxOn, sfxVolume, allMuted }
 *   SD.A.musicStats()        {mood, notes, notesPerSec, peakVoices, persistentVoices} for CPU checks
 *   SD.A.rideHum(speed01)    upgraded warm snowmobile purr; call every frame while riding (0..1 = still..full speed).
 *                            0, or no call for 0.3 s, fades it out. Silent when sound is off; ducks under speech.
 *   SD.A.rideAudio(id, spd)  surface/ride motion audio ("skates", "skis", "snowboard", "snowmobile", "reindeer", or null/boots to stop).
 *   SD.A.ambient(kind, lvl)  persistent ambient bed ("wind", "fireplace"; level 0..1, 0/null stops). Ducks under speech.
 *   SD.A.inflatableHum(lvl)  proximity-controlled blower fan whirr (0..1) for lawn inflatables; auto-cleans on town exit.
 *   SD.A.porchJingle(pat, v) pentatonic step-loop player ({ bpm, steps, inst?, root? } or null to stop, attenuated by v).
 *   SD.A.renderMood(name, s) / SD.A.renderSfx(name)  offline renders -> Promise {peak, rms, ...} (tests)
 *   Settings read: sound (sfx), music (false = off), musicVolume (number), readAloud, voiceName, speechRate.
 *   Music ducks while read-aloud speaks and fades (context suspends) while the tab is hidden.
 */
(function (SD) {
  "use strict";
  let ctx = null, G = null;
  const A = { on: true };
  const U = SD.U || { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) };
  const fallbackSettings = { sound: true, music: true, musicVolume: 0.28, sfxVolume: 0.90 };
  const settings = () => (SD.save && SD.save.settings) || fallbackSettings;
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
    g.voiceOut = gain(c, 1.85, g.master);
    g.ambIn = gain(c, 1, g.master);   // AAA ambience bed (soundscape.js): post-volume, still inside the compressor + limiter
    g.mVol = gain(c, 0); g.mDuck = gain(c, 1, g.master); g.mVol.connect(g.mDuck); g.mDuck.connect(gain(c, 0.4, g.verb));
    g.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = g.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    const h = [0, 1, 0.45, 0.25, 0.12, 0.07, 0.04, 0.025];          // soft, warm pad timbre
    g.wave = c.createPeriodicWave(new Float32Array(h.length), new Float32Array(h));
    const eh = [0, 1, 0.55, 0.28, 0.14, 0.06, 0.02];                 // warm multi-harmonic purr wave (Chromebook-friendly)
    g.engWave = c.createPeriodicWave(new Float32Array(eh.length), new Float32Array(eh));
    return g;
  }

  A.unlock = function () {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx && typeof ctx.addEventListener === "function") {
          ctx.addEventListener("statechange", () => { if (ctx && ctx.state === "running" && G) tick(); });
        }
      } catch (e) { ctx = null; }
    }
    if (ctx && !G) {
      try {
        G = graph(ctx);
        const sfxLvl = sfxLevel();
        G.sfx.gain.value = sfxLvl;
        lastSfxLvl = sfxLvl;
      } catch (e) { G = null; }
    }
    A.wake();
    if (ctx && G) tick();
  };
  /* A lock screen, a phone call or another tab stops all sound. iPads and iPhones then say "interrupted", a state of their
     own, and may refuse to start again before the next tap. So: ask in every state but running and closed, whenever the
     page comes back and at every tap. The music plan, running clips and paused voices then go on where they were. */
  A.wake = function () {
    if (document.hidden) return;
    if (ctx && ctx.state !== "running" && ctx.state !== "closed") {
      try {
        const p = ctx.resume();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (e) {}
    }
    try { if (window.speechSynthesis && speechSynthesis.paused) speechSynthesis.resume(); } catch (e) {}
    if (SD.TTS && SD.TTS.wake) SD.TTS.wake();
  };
  function live() {
    const s = settings();
    const sv = userSfxVol != null ? userSfxVol : (typeof s.sfxVolume === "number" ? s.sfxVolume : 0.90);
    return A.on && s.sound !== false && sv > 0 && ctx && G;
  }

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
    if (type === "pad") o.setPeriodicWave(G.wave);
    else if (type === "purr") o.setPeriodicWave(G.engWave);
    else o.type = type;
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
  /** Dry voice bus (compressed, zero reverb) for recorded voice clips. */
  Object.defineProperty(A, "voiceOut", { get: () => (G ? G.voiceOut : null) });
  /** Ambience bed input (dry, limited) for SD.Soundscape; null until unlocked. */
  Object.defineProperty(A, "ambIn", { get: () => (G ? G.ambIn : null) });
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
    step(surface, alt01, speed01) {             // speed01 (0..1, or A.stepSpeed from aaa_boot.js): tactile SD.Soundscape foley when it is ready
      const s = typeof surface === "string" ? surface.toLowerCase() : "snow", sp = speed01 != null ? speed01 : A.stepSpeed;
      if (sp != null && SD.Soundscape && SD.Soundscape.stepSurface(s === "road" ? "stone" : s, sp)) return;
      const alt = surface === 1 ? 1.07 : surface === 0 ? 0.94 : 1;
      const k = vary(0.08) * alt, t = at();
      if (s === "wood") {
        tn(t, "triangle", 165 * k, 76 * k, 0.075, 0.065, G.sfx, 0.003, 620);
        nz(t, 0.055, 0.06, "bandpass", 460 * k, 0, G.sfx, 3.2, 0.002);
        nz(t, 0.022, 0.024, "bandpass", 1650 * vary(0.09), 0, G.sfx, 2.4, 0.001);
      } else if (s === "ice") {
        tn(t, "sine", 2200 * k, 1420 * k, 0.045, 0.032, G.sfx, 0.001);
        nz(t, 0.024, 0.045, "bandpass", 4200 * vary(0.1), 0, G.sfx, 2.8, 0.001);
        nz(at(0.012), 0.038, 0.018, "highpass", 5200, 0, G.sfx);
      } else if (s === "road") {
        nz(t, 0.055, 0.06, "bandpass", 1020 * k, 0, G.sfx, 1.5, 0.003);
        nz(at(0.018), 0.038, 0.035, "bandpass", 1900 * vary(0.1), 0, G.sfx, 1.2);
        tn(t, "sine", 115 * k, 54 * k, 0.06, 0.045, G.sfx, 0.003, 450);
      } else {                                  // "snow": layered powder crunch + soft low thud
        nz(t, 0.055, 0.05, "bandpass", 1250 * k, 0, G.sfx, 1.2, 0.004);
        nz(at(0.024), 0.05, 0.042, "bandpass", 1750 * vary(0.12), 0, G.sfx, 1.4, 0.003);
        nz(at(0.01), 0.045, 0.018, "highpass", 3600, 0, G.sfx);
        nz(t, 0.08, 0.04, "lowpass", 320 * k, 0, G.sfx);
      }
    },
    clap() {
      const now = Date.now();
      if (now - (SFX._lastClapAt || 0) < 220) return;
      SFX._lastClapAt = now;
      [0, 0.14, 0.28, 0.41].forEach((d, i) => {
        const p = bus((i % 2 ? 0.18 : -0.18));
        nz(at(d), 0.055, 0.085, "bandpass", (1380 + (i % 2) * 180) * vary(0.1), 0, p, 1.3, 0.002);
        tn(at(d), "sine", 280 * vary(0.08), 130, 0.035, 0.05, p, 0.002);
      });
    },
    emote(name) {
      const e = String(name || "wave").toLowerCase(), t = at(), k = vary(0.03);
      if (e === "cheer") {
        [659, 784, 1047, 1319].forEach((f, i) => fm(t + i * 0.06, f * k, 0.42, 0.065, 2, 1.2, G.sfx));
        tn(t + 0.08, "sine", 1175 * k, 1568 * k, 0.16, 0.045, G.sfx, 0.015);
        for (let i = 0; i < 3; i++) nz(at(0.06 + i * 0.09), 0.045, 0.05, "bandpass", 1500 + R() * 500, 0, bus((i - 1) * 0.3), 1.2);
      } else if (e === "clap") {
        SFX.clap();
      } else if (e === "dance") {
        [523, 659, 784, 1047].forEach((f, i) => {
          const d = i * 0.14;
          pluck(at(d), f * k, 0.22, 0.06, 2200, bus((i % 2 ? 1 : -1) * 0.2));
          tn(at(d), "triangle", f * 0.25 * k, 0, 0.12, 0.055, G.sfx, 0.004, 650);
          nz(at(d + 0.07), 0.035, 0.025, "highpass", 5200, 0, G.sfx);
        });
      } else if (e === "thumbsup") {
        tn(t, "sine", 480 * k, 960 * k, 0.07, 0.08, G.sfx, 0.003);
        bell(880 * k, 0.35, 0.06, 0.05, 2, 1.1);
        bell(1319 * k, 0.45, 0.065, 0.12, 2, 1.2);
      } else if (e === "hop") {
        tn(t, "triangle", 240 * k, 620 * k, 0.14, 0.09, G.sfx, 0.005, 1800);
        nz(t, 0.06, 0.035, "bandpass", 900 * k, 0, G.sfx, 1.1);
        tn(at(0.22), "sine", 140 * k, 65 * k, 0.08, 0.05, G.sfx, 0.003);
        nz(at(0.22), 0.06, 0.032, "bandpass", 1200 * k, 0, G.sfx, 1.1);
      } else if (e === "snowangel") {
        [0, 0.28].forEach((d, i) => {
          const p = bus(i ? 0.25 : -0.25);
          nz(at(d), 0.42, 0.075, "bandpass", 460 * k, 1380 * k, p, 1.1, 0.08);
          nz(at(d + 0.12), 0.32, 0.04, "lowpass", 650, 260, p, 0.8, 0.06);
        });
        nz(t, 0.7, 0.035, "lowpass", 420, 0, G.sfx, 0.7, 0.1);
        [1568, 2093, 2349, 2637, 3136].forEach((f, i) => bell(f * k, 0.55, 0.028, 0.14 + i * 0.11, 3.5, 1.1, (i - 2) * 0.28));
      } else if (e === "shiver") {
        nz(t, 0.46, 0.055, "bandpass", 900 * k, 1550 * k, G.sfx, 1.4, 0.08);
        for (let i = 0; i < 6; i++) {
          const d = 0.04 + i * 0.062;
          tn(at(d), "triangle", (310 - i * 8) * vary(0.05), 240, 0.042, 0.045, G.sfx, 0.002, 1200);
          nz(at(d), 0.022, 0.025, "bandpass", 1850 * vary(0.08), 0, G.sfx, 2.6);
        }
      } else {                                  // "wave": friendly 2-note chime + gentle sleeve swish
        nz(t, 0.18, 0.035, "bandpass", 700 * k, 1500 * k, G.sfx, 1.1, 0.04);
        bell(784 * k, 0.35, 0.055, 0.02, 2, 1.0);
        bell(1047 * k, 0.45, 0.06, 0.1, 2, 1.1);
      }
    },
    pet(species) {
      const p = String(species || "penguin").toLowerCase(), t = at(), k = vary(0.04);
      if (p === "fox") {
        [0, 0.13].forEach((d, i) => {
          tn(at(d), "triangle", (620 + i * 60) * k, 1340 * k, 0.065, 0.07, G.sfx, 0.005, 2500);
          tn(at(d + 0.04), "sine", 1250 * k, 860 * k, 0.045, 0.04, G.sfx, 0.004);
        });
        nz(at(0.18), 0.08, 0.02, "bandpass", 1400, 0, G.sfx, 1.2);
      } else if (p === "owl") {
        tn(t, "sine", 520 * k, 490 * k, 0.14, 0.075, G.sfx, 0.025);
        nz(t, 0.13, 0.014, "bandpass", 650, 0, G.sfx, 3, 0.02);
        tn(at(0.22), "sine", 460 * k, 415 * k, 0.34, 0.08, G.sfx, 0.03);
        nz(at(0.22), 0.3, 0.015, "bandpass", 580, 0, G.sfx, 3, 0.03);
      } else if (p === "husky") {
        tn(t, "triangle", 380 * k, 660 * k, 0.07, 0.08, G.sfx, 0.006, 1600);
        tn(at(0.05), "triangle", 620 * k, 280 * k, 0.06, 0.06, G.sfx, 0.004, 1400);
        tn(at(0.15), "sine", 420 * k, 580 * k, 0.24, 0.07, G.sfx, 0.02);
        tn(at(0.27), "triangle", 570 * k, 500 * k, 0.14, 0.04, G.sfx, 0.01, 1300);
      } else if (p === "snowman") {
        nz(t, 0.08, 0.035, "bandpass", 950 * k, 0, G.sfx, 1.2);
        [659, 784, 988].forEach((f, i) => fm(at(0.02 + i * 0.075), f * k, 0.3, 0.05, 2, 1.1, G.sfx));
      } else if (p === "cardinal") {
        [0, 0.08].forEach((d, i) => tn(at(d), "sine", (1950 + i * 160) * k, (2850 + i * 200) * k, 0.052, 0.052, G.sfx, 0.004));
        tn(at(0.165), "sine", 2350 * k, 3280 * k, 0.075, 0.058, G.sfx, 0.005);
        tn(at(0.235), "sine", 3220 * k, 2580 * k, 0.095, 0.048, G.sfx, 0.004);
        tn(at(0.24), "triangle", 1610 * k, 1290 * k, 0.085, 0.018, G.sfx, 0.004, 3400);
      } else if (p === "yeti") {
        tn(t, "triangle", 190 * k, 265 * k, 0.2, 0.075, G.sfx, 0.025, 760);
        tn(at(0.16), "sine", 250 * k, 345 * k, 0.14, 0.06, G.sfx, 0.015);
        nz(at(0.04), 0.08, 0.025, "bandpass", 580, 0, G.sfx, 1.3);
      } else if (p === "cat") {
        // Unmistakable feline "Meee-ow!" with formant pitch glide 520->880->430 Hz over ~0.42s
        const dur = 0.42, tPeak = t + 0.15;
        const fmt = ctx.createBiquadFilter(), catG = ctx.createGain();
        fmt.type = "bandpass"; fmt.Q.value = 1.5;
        fmt.frequency.setValueAtTime(1150 * k, t);
        fmt.frequency.exponentialRampToValueAtTime(2150 * k, tPeak);
        fmt.frequency.exponentialRampToValueAtTime(920 * k, t + dur);
        catG.gain.setValueAtTime(0.0001, t);
        catG.gain.exponentialRampToValueAtTime(0.088, t + 0.032);
        catG.gain.setValueAtTime(0.082, tPeak + 0.02);
        catG.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        fmt.connect(catG); catG.connect(G.sfx);
        [
          ["triangle", 520, 880, 430, 0.72],
          ["sine", 1040, 1760, 860, 0.34],
          ["sine", 1560, 2640, 1290, 0.14]
        ].forEach(([type, f0, f1, f2, w]) => {
          const o = osc(type, f0 * k, t, t + dur), vg = gain(ctx, w, fmt);
          o.frequency.exponentialRampToValueAtTime(f1 * k, tPeak);
          o.frequency.setValueAtTime(f1 * k, tPeak + 0.03);
          o.frequency.exponentialRampToValueAtTime(f2 * k, t + dur);
          o.connect(vg);
        });
        nz(t, 0.045, 0.014, "bandpass", 1550 * k, 2250 * k, G.sfx, 1.5, 0.008);
      } else if (p === "dog") {
        [0, 0.16].forEach((d, i) => {
          const b = (i ? 1.08 : 1) * k;
          tn(at(d), "triangle", 360 * b, 580 * b, 0.045, 0.075, G.sfx, 0.004, 1800);
          tn(at(d + 0.032), "triangle", 560 * b, 240 * b, 0.075, 0.07, G.sfx, 0.004, 1500);
          nz(at(d), 0.038, 0.028, "bandpass", 1100 * b, 0, G.sfx, 1.4, 0.003);
        });
      } else if (p === "bunny") {
        [0, 0.105].forEach((d, i) => {
          const f = (i ? 1580 : 1420) * k;
          tn(at(d), "sine", f, f * 1.24, 0.045, 0.052, G.sfx, 0.005);
          tn(at(d + 0.022), "sine", f * 1.22, f * 0.94, 0.04, 0.035, G.sfx, 0.004);
        });
        nz(at(0.19), 0.03, 0.018, "bandpass", 2800 * k, 0, G.sfx, 1.8, 0.003);
        nz(at(0.24), 0.028, 0.016, "bandpass", 3100 * k, 0, G.sfx, 1.8, 0.003);
      } else if (p === "bear") {
        tn(t, "triangle", 145 * k, 195 * k, 0.18, 0.075, G.sfx, 0.028, 680);
        tn(at(0.14), "triangle", 190 * k, 155 * k, 0.22, 0.065, G.sfx, 0.025, 620);
        tn(at(0.02), "sine", 290 * k, 350 * k, 0.26, 0.035, G.sfx, 0.03);
        nz(at(0.03), 0.24, 0.018, "bandpass", 420 * k, 520 * k, G.sfx, 1.6, 0.04);
      } else if (p === "reindeer") {
        nz(t, 0.075, 0.048, "bandpass", 920 * k, 1480 * k, G.sfx, 1.6, 0.006);
        tn(t, "triangle", 340 * k, 490 * k, 0.09, 0.055, G.sfx, 0.008, 1600);
        [0, 0.065, 0.13].forEach((d, i) => {
          bell((2750 + i * 260) * k, 0.24, 0.036, 0.07 + d, 1.47, 2.4, (i - 1) * 0.25);
          nz(at(0.07 + d), 0.04, 0.016, "highpass", 6200, 0, G.sfx);
        });
      } else {                                  // "penguin": bubbly double peep-chirp
        [0, 0.11].forEach((d, i) => {
          const f = (i ? 840 : 760) * k;
          tn(at(d), "triangle", f, f * 1.42, 0.055, 0.065, G.sfx, 0.005, 2400);
          tn(at(d + 0.045), "sine", f * 1.38, f * 1.12, 0.045, 0.04, G.sfx, 0.004);
        });
      }
    },
    lodgeDoor() {
      const k = vary(0.015), t = at();
      tn(t, "triangle", 180 * k, 92 * k, 0.075, 0.06, G.sfx, 0.003, 680);
      nz(t, 0.05, 0.045, "bandpass", 480 * k, 0, G.sfx, 2.8);
      [1568, 2093, 2637, 3136].forEach((f, i) => bell(f * k, 0.55, 0.042, 0.04 + i * 0.05, 2, 1.1, (i - 1.5) * 0.25));
      for (let i = 0; i < 4; i++) bell((2750 + R() * 650) * k, 0.2, 0.024, 0.06 + i * 0.045, 1.47, 2.6, R() * 0.6 - 0.3);
    },
    squallStart() {
      const k = vary(0.04), t = at();
      nz(t, 1.2, 0.09, "bandpass", 280 * k, 1250 * k, G.sfx, 1.1, 0.35);
      nz(at(0.15), 0.9, 0.025, "highpass", 3200, 0, G.sfx, 0.7, 0.2);
      [1568, 1760, 2093, 2349, 2637, 3136].forEach((f, i) => bell(f * k, 0.65, 0.03, 0.12 + i * 0.11, 3.5, 1.2, (i - 2.5) * 0.24));
    },
    combo(streak) {
      const n = Math.max(1, Math.min(12, +streak || 1));
      const PENT = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
      const f = mtof(72 + PENT[n - 1]) * vary(0.008);
      bell(f, 0.55, 0.075, 0, 2, 1.1);
      bell(f * 1.5, 0.4, 0.035, 0.04, 3.5, 0.9, 0.2);
      if (n >= 3) bell(f * 2, 0.45, 0.03, 0.08, 3.5, 1.0, -0.2);
    },
    snowPack() {
      const k = vary(0.06);
      [0, 0.075].forEach((d, i) => {
        nz(at(d), 0.065, 0.085, "bandpass", (960 + i * 260) * k, 1450 * k, G.sfx, 1.3, 0.004);
        nz(at(d), 0.07, 0.048, "lowpass", 380 * k, 0, G.sfx);
      });
      nz(at(0.05), 0.04, 0.02, "highpass", 3200, 0, G.sfx);
    },
    reelTick() {
      const k = vary(0.06), t = at();
      tn(t, "triangle", 1950 * k, 900 * k, 0.022, 0.055, G.sfx, 0.001);
      nz(t, 0.018, 0.045, "bandpass", 3800 * vary(0.08), 0, G.sfx, 3.5, 0.001);
    },
    pour() {
      const k = vary(0.05), t = at();
      nz(t, 0.48, 0.08, "bandpass", 480 * k, 1120 * k, G.sfx, 2.0, 0.05);
      tn(t, "sine", 260 * k, 520 * k, 0.45, 0.022, G.sfx, 0.05);
      for (let i = 0; i < 4; i++) { const f = (440 + i * 75) * vary(0.08); tn(at(0.07 + i * 0.085), "sine", f, f * 1.45, 0.042, 0.026, G.sfx, 0.004); }
    },
    marshmallow() {
      const k = vary(0.06), t = at();
      tn(t, "sine", 290 * k, 560 * k, 0.085, 0.09, G.sfx, 0.004);
      nz(at(0.025), 0.06, 0.035, "bandpass", 1200 * k, 0, G.sfx, 1.4);
    },
    jump(isReindeer) {
      const k = vary(0.06), t = at();
      nz(t, 0.07, 0.045, "bandpass", 1150 * k, 1950 * k, G.sfx, 1.2, 0.004);
      nz(t, 0.18, 0.055, "bandpass", 420 * k, 1850 * k, G.sfx, 1.0, 0.02);
      tn(t, "triangle", (isReindeer ? 260 : 230) * k, (isReindeer ? 680 : 580) * k, 0.16, 0.085, G.sfx, 0.004, 1900);
      tn(t, "sine", (isReindeer ? 440 : 390) * k, (isReindeer ? 920 : 760) * k, 0.10, 0.04, G.sfx, 0.004);
      if (isReindeer) {
        [2637, 3136, 3951].forEach((f, i) => bell(f * k, 0.28, 0.028, 0.015 + i * 0.032, 1.47, 2.2, (i - 1) * 0.28));
        nz(at(0.02), 0.09, 0.02, "highpass", 6000, 0, G.sfx, 0.7, 0.01);
      }
    },
    land(surface) {
      const s = typeof surface === "string" ? surface.toLowerCase() : "snow";
      const k = vary(0.06), t = at();
      if (s === "wood") {
        tn(t, "triangle", 155 * k, 64 * k, 0.11, 0.11, G.sfx, 0.003, 520);
        nz(t, 0.075, 0.08, "bandpass", 390 * k, 220 * k, G.sfx, 2.8, 0.002);
        nz(at(0.015), 0.03, 0.03, "bandpass", 1550 * k, 0, G.sfx, 2.2);
      } else if (s === "ice") {
        tn(t, "sine", 190 * k, 72 * k, 0.09, 0.09, G.sfx, 0.002);
        tn(t, "sine", 1980 * k, 1320 * k, 0.06, 0.032, G.sfx, 0.001);
        nz(t, 0.055, 0.065, "bandpass", 3800 * k, 2200 * k, G.sfx, 2.2, 0.001);
        nz(at(0.02), 0.08, 0.028, "highpass", 4800, 0, G.sfx);
      } else {
        tn(t, "sine", 132 * k, 46 * k, 0.14, 0.12, G.sfx, 0.003);
        nz(t, 0.17, 0.10, "lowpass", 680 * k, 0, G.sfx);
        nz(at(0.018), 0.065, 0.06, "bandpass", 1380 * k, 0, G.sfx, 1.2);
        nz(at(0.05), 0.06, 0.042, "bandpass", 2050 * k, 0, G.sfx, 1.3);
      }
    },
    santaFlyover() {
      const k = vary(0.01), t = at();
      nz(t + 0.02, 0.65, 0.04, "bandpass", 480 * k, 1600 * k, G.sfx, 1.1, 0.15);
      [523, 659, 784, 1047].forEach((f, i) => fm(t + i * 0.09, f * k, 0.55, 0.065, 2, 1.25, bus((i - 1.5) * 0.25)));
      bell(1568 * k, 0.75, 0.045, 0.32, 2, 1.1, 0.25);
      [0, 0.11, 0.22, 0.30, 0.41, 0.52, 0.63].forEach((d, i) => {
        const pan = -0.55 + (i / 6) * 1.1;
        bell((2700 + (i % 3) * 290) * k, 0.22, 0.032, d, 1.47, 2.3, pan);
        nz(at(d), 0.04, 0.016, "highpass", 6200, 0, bus(pan));
      });
    },
    giftOpen() {
      const k = vary(0.015), t = at();
      nz(t, 0.09, 0.055, "bandpass", 1800 * k, 3600 * k, G.sfx, 1.6, 0.005);
      tn(at(0.04), "sine", 460 * k, 1180 * k, 0.085, 0.095, G.sfx, 0.003);
      nz(at(0.04), 0.02, 0.035, "highpass", 2800, 0, G.sfx);
      [698, 880, 1047, 1397].forEach((f, i) => bell(f * k, 0.62, 0.06, 0.07 + i * 0.055, 2, 1.15, (i - 1.5) * 0.22));
      [2093, 2637, 3136].forEach((f, i) => bell(f * k, 0.35, 0.022, 0.22 + i * 0.05, 3.5, 0.9, (i - 1) * 0.35));
    },
    goldenFlake() {
      const k = vary(0.01);
      bell(1047 * k, 1.1, 0.06, 0, 2, 1.2);
      [1047, 1319, 1568, 1976, 2093, 2637, 3136, 4186].forEach((f, i) => {
        bell(f * k, 0.65, 0.034, i * 0.055, i % 2 ? 4 : 3.5, 1.1, (i - 3.5) * 0.18);
      });
      nz(at(0.08), 0.35, 0.02, "highpass", 5000, 0, G.sfx, 0.7, 0.08);
    },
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
    },
    listenStart() {                              // gentle soft 2-note rising marimba cue (E5 -> A5) when mic opens
      const t = at();
      fm(t, 659, 0.24, 0.05, 1, 0.7, G.sfx);
      fm(t + 0.09, 880, 0.32, 0.055, 1, 0.7, G.sfx);
    },
    listenHeard() {                              // crisp soft confirm chime (C6) when speech answer matches
      bell(1047, 0.42, 0.055, 0, 2, 1.0);
    },
    scanTick() {                                 // soft muted woodblock click (480Hz) for 1-Switch Auto-Scan step
      tn(at(), "triangle", 480, 320, 0.032, 0.025, G.sfx, 0.002, 950);
    }
  };
  SFX.click = SFX.tap; SFX.swoosh = SFX.whoosh; SFX.thud = SFX.bump;
  const CUES = {
    squallStart: () => ["🌨️", "Snow squall starting!"],
    pet: (s) => ["🐾", (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : "Pet") + " sound!"],
    splash: () => ["💦", "Splash!"],
    ding: () => ["🔔", "Ding!"],
    lodgeDoor: () => ["🚪", "Lodge door chime"],
    buy: () => ["🪙", "Item purchased!"],
    cheer: () => ["🎉", "Cheering!"],
    goldenFlake: () => ["✨", "Golden snowflake!"],
    santaFlyover: () => ["🎅", "Santa flyover!"],
    giftOpen: () => ["🎁", "Gift opened!"]
  };
  A.sfx = {};
  Object.keys(SFX).forEach((n) => {
    const f = SFX[n], cue = CUES[n];
    A.sfx[n] = function () {
      if (cue && SD.Access && SD.Access.cue) {
        const c = cue.apply(null, arguments);
        if (c) SD.Access.cue(c[0], c[1]);
      }
      if (live()) f.apply(null, arguments);
    };
  });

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

  let cur = null, want = "cozy", userVol = null, userSfxVol = null, autoOn = true, lastLvl = -1, lastSfxLvl = -1, ducked = false, lastSpeak = 0;
  const LOOK = 0.35;
  function rawMusicVol() {
    const s = settings();
    return U.clamp(userVol != null ? userVol : (typeof s.musicVolume === "number" ? s.musicVolume : 0.28), 0, 1);
  }
  function rawSfxVol() {
    const s = settings();
    return U.clamp(userSfxVol != null ? userSfxVol : (typeof s.sfxVolume === "number" ? s.sfxVolume : 0.90), 0, 1);
  }
  function musicLevel() {
    const s = settings();
    if (!A.on || s.music === false || document.hidden) return 0;
    const v = userVol != null ? userVol : typeof s.musicVolume === "number" ? s.musicVolume : 0.28;
    const pjFade = pj && pjVol > 0.005 ? Math.max(0.06, 1 - pjVol * 0.94) : 1;
    return U.clamp(v * pjFade, 0, 1);
  }
  function sfxLevel() {
    const s = settings();
    if (!A.on || s.sound === false || document.hidden) return 0;
    const calmScale = (SD.Access && SD.Access.is && SD.Access.is("sensoryCalm")) ? 0.60 : 1.0;
    const v = userSfxVol != null ? userSfxVol : (typeof s.sfxVolume === "number" ? s.sfxVolume : 0.90);
    return U.clamp(v, 0, 1) * calmScale * 1.65;
  }
  function syncOnState() {
    const s = settings();
    const mOn = s.music !== false && rawMusicVol() > 0;
    const sOn = s.sound !== false && rawSfxVol() > 0;
    A.on = !quiet && (mOn || sOn);
  }
  /* "Start quiet", the teacher's setting (sync.js): no sound until the child turns it on in the sound menu, and no voice until
     the child taps a speaker. Not saved: the child's own volumes stay as they are. A child who cannot see the screen is always spoken to. */
  let quiet = false, still = false;
  A.quiet = function (v) {
    if (v != null) { quiet = still = !!v; syncOnState(); if (quiet) A.hush(); applyMixerGainsNow(); }
    return still && !(SD.Access && SD.Access.is && SD.Access.is("blind"));
  };
  function applyMixerGainsNow() {
    if (!ctx || !G) return;
    const now = ctx.currentTime;
    const sLvl = sfxLevel();
    const mLvl = musicLevel();
    G.sfx.gain.cancelScheduledValues(now);
    G.sfx.gain.setTargetAtTime(sLvl, now, 0.04);
    lastSfxLvl = sLvl;
    G.mVol.gain.cancelScheduledValues(now);
    G.mVol.gain.setTargetAtTime(mLvl, now, 0.04);
    lastLvl = mLvl;
    if (!live()) {
      humStop();
      glideStop();
      reinWant = 0; reinAvg = 0;
      infWant = 0; infStop();
      ambStop("wind"); ambStop("fireplace");
      pjTick();
    }
    if (mLvl > 0 && (cur ? cur.name : null) !== want) switchMusic();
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
    if (v != null) {
      const clamped = U.clamp(+v || 0, 0, 1);
      userVol = (SD.save && SD.save.settings) ? null : clamped;
      settings().musicVolume = clamped;
      syncOnState();
      if (!A.on) A.hush();
      applyMixerGainsNow();
    }
    return musicLevel();
  };
  A.sfxVolume = function (v) {
    if (v != null) {
      const clamped = U.clamp(+v || 0, 0, 1);
      userSfxVol = (SD.save && SD.save.settings) ? null : clamped;
      settings().sfxVolume = clamped;
      syncOnState();
      if (!A.on) A.hush();
      applyMixerGainsNow();
    }
    return sfxLevel();
  };
  A.setMusicMuted = function (muted) {
    if (!muted) quiet = still = false;
    settings().music = !muted;
    syncOnState();
    if (!A.on) A.hush();
    applyMixerGainsNow();
    return A.mixerState();
  };
  A.setSfxMuted = function (muted) {
    if (!muted) quiet = still = false;
    settings().sound = !muted;
    syncOnState();
    if (!A.on) A.hush();
    applyMixerGainsNow();
    return A.mixerState();
  };
  A.mixerState = function () {
    const s = settings();
    const mv = rawMusicVol();
    const sv = rawSfxVol();
    const musicOn = A.on && s.music !== false && mv > 0;
    const sfxOn = A.on && s.sound !== false && sv > 0;
    return {
      musicOn,
      musicVolume: mv,
      sfxOn,
      sfxVolume: sv,
      allMuted: !musicOn && !sfxOn
    };
  };
  A.musicStats = function () {
    const dt = ctx && stats.t0 ? Math.max(0.001, ctx.currentTime - stats.t0) : 0;
    return { mood: cur ? cur.name : null, notes: stats.notes, secs: +dt.toFixed(1), notesPerSec: dt ? +(stats.notes / dt).toFixed(1) : 0, newVoicesPerSec: dt ? +(stats.made / dt).toFixed(1) : 0,
      peakVoices: stats.peak, persistentVoices: cur ? 4 : 0, level: musicLevel(), jingleLevel: +(pj ? pjVol : 0).toFixed(3), ducked };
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
    if (mode !== "hub" && (infWant > 0 || inf)) { infWant = 0; infStop(); }
    const key = mode === "game" ? "game:" + (id || "") : String(mode || "");
    if (key === sceneKey) return;
    sceneKey = key; A.music(mode === "game" ? (MOODS[id] ? id : "cozy") : "cozy");
  }
  /* ---------- Ride audio: upgraded warm snowmobile purr + skates/skis/snowboard glide ---------- */
  let hum = null, humLast = 0, humWant = 0, humAvg = 0;
  function humBuild() {
    const t = ctx.currentTime, h = {
      o1: ctx.createOscillator(), o2: ctx.createOscillator(), lfo: ctx.createOscillator(),
      nz: ctx.createBufferSource(), nzf: ctx.createBiquadFilter(), nzg: gain(ctx, 0),
      lg: ctx.createGain(), am: ctx.createGain(), lp: ctx.createBiquadFilter(), g: ctx.createGain()
    };
    h.o1.setPeriodicWave(G.engWave); h.o2.type = "triangle"; h.lfo.type = "sine";
    h.o1.frequency.value = 68; h.o2.frequency.value = 136; h.lfo.frequency.value = 11;
    h.lp.type = "lowpass"; h.lp.Q.value = 1.1; h.lp.frequency.value = 260;
    h.am.gain.value = 0.86; h.lg.gain.value = 0.14; h.lfo.connect(h.lg); h.lg.connect(h.am.gain); // smooth warm purr
    const m2 = gain(ctx, 0.38); h.o1.connect(h.am); h.o2.connect(m2); m2.connect(h.am);
    h.am.connect(h.lp); h.lp.connect(h.g);
    h.nz.buffer = G.noise; h.nz.loop = true; h.nzf.type = "bandpass"; h.nzf.Q.value = 0.9; h.nzf.frequency.value = 380;
    h.nz.connect(h.nzf); h.nzf.connect(h.nzg); h.nzg.connect(h.g);
    h.g.gain.setValueAtTime(0, t); h.g.connect(G.sfx);
    [h.o1, h.o2, h.lfo].forEach((o) => o.start(t));
    h.nz.start(t, R());
    return h;
  }
  function humStop() {
    if (!hum) return;
    const h = hum; hum = null;
    try {
      h.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      [h.o1, h.o2, h.lfo, h.nz].forEach((o) => o.stop(ctx.currentTime + 0.4));
      setTimeout(() => { try { h.g.disconnect(); } catch (e) {} }, 550);
    } catch (e) {}
  }
  /** speed01: 0 = standing still (fades out), 1 = full snowmobile speed. Call each frame while riding. */
  A.rideHum = function (speed01) {
    humWant = Math.max(0, Math.min(1, +speed01 || 0)); humLast = performance.now();
    if (humWant > 0.02) glideWant = 0;
    if (!ctx || !G || ctx.state !== "running") return;
    if (!live()) { humStop(); return; }
    if (humWant > 0.02 && !hum) hum = humBuild();
    if (hum) humSet();
  };
  function humSet() {
    const now = ctx.currentTime, x = humWant; humAvg += (x - humAvg) * 0.15;
    const v = x > 0.02 ? (0.018 + 0.04 * humAvg) * (ducked ? 0.25 : 1) : 0;
    hum.g.gain.setTargetAtTime(v, now, x > 0.02 ? 0.08 : 0.18);
    hum.o1.frequency.setTargetAtTime(68 + 58 * humAvg, now, 0.12);
    hum.o2.frequency.setTargetAtTime(136 + 116 * humAvg, now, 0.12);
    hum.lp.frequency.setTargetAtTime(260 + 520 * humAvg, now, 0.12);
    hum.lfo.frequency.setTargetAtTime(11 + 13 * humAvg, now, 0.12);
    hum.nzf.frequency.setTargetAtTime(380 + 560 * humAvg, now, 0.12);
    hum.nzg.gain.setTargetAtTime(x > 0.02 ? 0.08 + 0.22 * humAvg : 0, now, 0.1);
    if (x <= 0.02) humAvg *= 0.8;
  }
  function humTick() {   // every 100 ms: fade when the town stopped calling, stop the voice after ~1 s of quiet
    if (!hum) return;
    const t = performance.now();
    if (!live() || document.hidden || t - humLast > 300) humWant = 0;
    humSet();
    if (humWant > 0.02) hum.idleT = 0;
    else if (!hum.idleT) hum.idleT = t;
    else if (t - hum.idleT > 1200) humStop();
  }

  let glide = null, glideLast = 0, glideWant = 0, glideAvg = 0, glideKind = "";
  const GLIDE_CFG = {
    skates:    { baseF: 2400, spanF: 1800, q: 2.8, lfo0: 1.5, lfoSpan: 2.4, modF: 520, hiF: 4800, hiG: 0.28, baseV: 0.008, spanV: 0.036 },
    skis:      { baseF: 900,  spanF: 1000, q: 1.2, lfo0: 1.3, lfoSpan: 2.0, modF: 340, hiF: 2900, hiG: 0.16, baseV: 0.008, spanV: 0.038 },
    snowboard: { baseF: 420,  spanF: 720,  q: 1.0, lfo0: 0.9, lfoSpan: 1.5, modF: 240, hiF: 1800, hiG: 0.10, baseV: 0.010, spanV: 0.044 }
  };
  function glideBuild(kind) {
    const cfg = GLIDE_CFG[kind], t = ctx.currentTime;
    const gl = {
      kind, s: ctx.createBufferSource(), lfo: ctx.createOscillator(),
      bp: ctx.createBiquadFilter(), hp: ctx.createBiquadFilter(), hpg: gain(ctx, cfg.hiG),
      lf: ctx.createGain(), la: ctx.createGain(), am: gain(ctx, 0.65), g: gain(ctx, 0)
    };
    gl.s.buffer = G.noise; gl.s.loop = true;
    gl.bp.type = "bandpass"; gl.bp.Q.value = cfg.q; gl.bp.frequency.value = cfg.baseF;
    gl.hp.type = "highpass"; gl.hp.Q.value = 0.7; gl.hp.frequency.value = cfg.hiF;
    gl.lfo.type = "sine"; gl.lfo.frequency.value = cfg.lfo0;
    gl.lf.gain.value = cfg.modF; gl.la.gain.value = 0.35;
    gl.lfo.connect(gl.lf); gl.lf.connect(gl.bp.frequency);
    gl.lfo.connect(gl.la); gl.la.connect(gl.am.gain);
    gl.s.connect(gl.bp); gl.bp.connect(gl.am); gl.am.connect(gl.g);
    gl.s.connect(gl.hp); gl.hp.connect(gl.hpg); gl.hpg.connect(gl.g);
    gl.g.connect(G.sfx);
    gl.s.start(t, R()); gl.lfo.start(t);
    return gl;
  }
  function glideStop() {
    if (!glide) return;
    const gl = glide; glide = null;
    try {
      gl.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      gl.s.stop(ctx.currentTime + 0.35); gl.lfo.stop(ctx.currentTime + 0.35);
      setTimeout(() => { try { gl.g.disconnect(); } catch (e) {} }, 500);
    } catch (e) {}
  }
  function glideSet() {
    const cfg = GLIDE_CFG[glide.kind], now = ctx.currentTime, x = glideWant;
    glideAvg += (x - glideAvg) * 0.16;
    const v = x > 0.02 ? (cfg.baseV + cfg.spanV * glideAvg) * (ducked ? 0.25 : 1) : 0;
    glide.g.gain.setTargetAtTime(v, now, x > 0.02 ? 0.07 : 0.16);
    glide.bp.frequency.setTargetAtTime(cfg.baseF + cfg.spanF * glideAvg, now, 0.1);
    glide.lfo.frequency.setTargetAtTime(cfg.lfo0 + cfg.lfoSpan * glideAvg, now, 0.1);
    if (x <= 0.02) glideAvg *= 0.8;
  }
  function glideTick() {
    if (!glide) return;
    const t = performance.now();
    if (!live() || document.hidden || t - glideLast > 300) glideWant = 0;
    glideSet();
    if (glideWant > 0.02) glide.idleT = 0;
    else if (!glide.idleT) glide.idleT = t;
    else if (t - glide.idleT > 1200) glideStop();
  }
  let reinWant = 0, reinLast = 0, reinAvg = 0, reinNextMs = 0, reinStep = 0;
  function reinPulse(nowMs) {
    reinAvg += (reinWant - reinAvg) * 0.18;
    if (reinWant <= 0.02 || nowMs < reinNextMs) return;
    const t = ctx.currentTime;
    if (busy(t) >= CAP + 2) { reinNextMs = nowMs + 80; return; }
    reinNextMs = nowMs + (260 - 125 * reinAvg);
    const duck = ducked ? 0.25 : 1, lvl = (0.28 + 0.72 * reinAvg) * duck;
    const k = vary(0.06) * ((reinStep & 1) ? 1.08 : 0.94);
    tn(t, "sine", 125 * k, 52 * k, 0.055, 0.042 * lvl, G.sfx, 0.002);
    nz(t, 0.045, 0.036 * lvl, "bandpass", 1280 * k, 0, G.sfx, 1.3, 0.003);
    count(t, 0.055);
    if ((reinStep & 1) === 0 || reinAvg > 0.45) {
      const bf = (2680 + (reinStep % 4) * 240) * vary(0.03);
      bell(bf, 0.18, (0.014 + 0.018 * reinAvg) * duck, 0.005, 1.47, 2.2, (reinStep & 1) ? 0.22 : -0.22);
      count(t, 0.18);
    }
    reinStep++;
  }
  function reinTick() {
    if (!reinWant && reinAvg < 0.01) return;
    const t = performance.now();
    if (!live() || document.hidden || t - reinLast > 300) { reinWant = 0; reinAvg *= 0.6; }
  }
  /** Ride motion audio for "skates", "skis", "snowboard", "snowmobile", "reindeer" (or null/"boots" to fade out). */
  A.rideAudio = function (rideId, speed01) {
    const id = typeof rideId === "string" ? rideId.toLowerCase() : "";
    const spd = Math.max(0, Math.min(1, +speed01 || 0));
    if (id === "reindeer") {
      if (humWant > 0) A.rideHum(0);
      glideWant = 0; if (glide) glideStop();
      reinWant = spd; reinLast = performance.now();
      if (!ctx || !G || ctx.state !== "running") return;
      if (!live()) { reinWant = 0; reinAvg = 0; return; }
      if (reinWant > 0.02) reinPulse(reinLast); else reinAvg *= 0.7;
      return;
    }
    reinWant = 0; reinAvg = 0;
    if (id === "snowmobile") { glideWant = 0; if (glide) glideStop(); A.rideHum(spd); return; }
    if (humWant > 0) A.rideHum(0);
    if (!GLIDE_CFG[id]) { glideWant = 0; if (glide) glideSet(); return; }
    glideKind = id; glideWant = spd; glideLast = performance.now();
    if (!ctx || !G || ctx.state !== "running") return;
    if (!live()) { glideStop(); return; }
    if (glide && glide.kind !== id) glideStop();
    if (glideWant > 0.02 && !glide) glide = glideBuild(id);
    if (glide) glideSet();
  };

  /* ---------- Persistent ambient soundscape ("wind", "fireplace") ---------- */
  const ambWant = { wind: 0, fireplace: 0 }, ambBeds = { wind: null, fireplace: null };
  function ambBuild(kind) {
    const t = ctx.currentTime;
    if (kind === "wind") {
      const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter();
      const lfo = ctx.createOscillator(), lgf = ctx.createGain(), lgg = ctx.createGain();
      const lpg = gain(ctx, 0.55), bpg = gain(ctx, 0.45), g = gain(ctx, 0, G.sfx);
      s.buffer = G.noise; s.loop = true;
      lp.type = "lowpass"; lp.Q.value = 0.8; lp.frequency.value = 320;
      bp.type = "bandpass"; bp.Q.value = 3.5; bp.frequency.value = 540;
      lfo.type = "sine"; lfo.frequency.value = 0.16; lgf.gain.value = 140; lgg.gain.value = 0.18;
      lfo.connect(lgf); lgf.connect(bp.frequency);
      lfo.connect(lgg); lgg.connect(bpg.gain);
      s.connect(lp); lp.connect(lpg); lpg.connect(g);
      s.connect(bp); bp.connect(bpg); bpg.connect(g);
      s.start(t, R()); lfo.start(t);
      return { kind, srcs: [s, lfo], lp, bp, g, idleT: 0 };
    }
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter();
    const lfo = ctx.createOscillator(), lgg = ctx.createGain(), flk = gain(ctx, 0.82), bpg = gain(ctx, 0.35), g = gain(ctx, 0, G.sfx);
    s.buffer = G.noise; s.loop = true;
    lp.type = "lowpass"; lp.Q.value = 0.9; lp.frequency.value = 165;
    bp.type = "bandpass"; bp.Q.value = 0.7; bp.frequency.value = 340;
    lfo.type = "sine"; lfo.frequency.value = 0.35; lgg.gain.value = 0.18;
    lfo.connect(lgg); lgg.connect(flk.gain);
    s.connect(lp); lp.connect(flk); flk.connect(g);
    s.connect(bp); bp.connect(bpg); bpg.connect(g);
    s.start(t, R()); lfo.start(t);
    return { kind, srcs: [s, lfo], lp, bp, g, idleT: 0 };
  }
  function ambStop(kind) {
    const b = ambBeds[kind]; if (!b) return;
    ambBeds[kind] = null;
    try {
      const now = ctx.currentTime;
      b.g.gain.setTargetAtTime(0, now, 0.08);
      b.srcs.forEach((s) => s.stop(now + 0.5));
      setTimeout(() => { try { b.g.disconnect(); } catch (e) {} }, 650);
    } catch (e) {}
  }
  function ambTick() {
    const active = live() && !document.hidden && ctx.state === "running";
    const now = ctx.currentTime, tMs = performance.now(), duck = ducked ? 0.25 : 1;
    ["wind", "fireplace"].forEach((k) => {
      const w = active ? ambWant[k] : 0;
      if (w > 0.005 && !ambBeds[k]) ambBeds[k] = ambBuild(k);
      const b = ambBeds[k]; if (!b) return;
      if (k === "wind") {
        b.g.gain.setTargetAtTime(w > 0.005 ? (0.012 + 0.068 * w) * duck : 0, now, 0.2);
        b.lp.frequency.setTargetAtTime(280 + 280 * w, now, 0.25);
        b.bp.frequency.setTargetAtTime(480 + 300 * w, now, 0.25);
        b.bp.Q.setTargetAtTime(3.0 + 3.0 * w, now, 0.25);
      } else {
        b.g.gain.setTargetAtTime(w > 0.005 ? 0.065 * w * duck : 0, now, 0.18);
        if (w > 0.02 && R() < 0.22 + 0.35 * w) {
          const n = R() < 0.35 ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const d = R() * 0.085, v = (0.016 + R() * 0.03) * w * duck;
            nz(at(d), 0.012 + R() * 0.018, v, "bandpass", 1800 + R() * 3400, 0, bus(R() * 0.8 - 0.4), 3.5);
            if (R() < 0.25) tn(at(d), "sine", 900 + R() * 800, 2200, 0.009, v * 0.45, G.sfx, 0.001);
          }
        }
      }
      if (w > 0.005) b.idleT = 0;
      else if (!b.idleT) b.idleT = tMs;
      else if (tMs - b.idleT > 1200) ambStop(k);
    });
  }
  /** Persistent ambient bed ("wind" | "fireplace" | null to stop all). level = 0..1 (default 0.45; 0 stops that bed). */
  A.ambient = function (kind, level) {
    if (kind == null || kind === false || kind === "none") {
      ambWant.wind = 0; ambWant.fireplace = 0;
      if (ctx && G) { ambStop("wind"); ambStop("fireplace"); }
      return 0;
    }
    const k = String(kind).toLowerCase();
    if (k !== "wind" && k !== "fireplace") return 0;
    const lvl = level === undefined ? 0.45 : Math.max(0, Math.min(1, +level || 0));
    ambWant[k] = lvl;
    if (ctx && G) ambTick();
    return lvl;
  };

  /* ---------- Inflatable lawn blower fan whirr (proximity-controlled in Town) ---------- */
  let inf = null, infLast = 0, infWant = 0, infAvg = 0;
  function infBuild() {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter();
    const o = ctx.createOscillator(), olp = ctx.createBiquadFilter();
    const nzg = gain(ctx, 0.72), og = gain(ctx, 0.28), g = gain(ctx, 0, G.sfx);
    s.buffer = G.noise; s.loop = true;
    lp.type = "lowpass"; lp.Q.value = 0.6; lp.frequency.value = 650;
    bp.type = "bandpass"; bp.Q.value = 1.3; bp.frequency.value = 380;
    s.connect(lp); lp.connect(bp); bp.connect(nzg); nzg.connect(g);
    o.type = "triangle"; o.frequency.value = 115;
    olp.type = "lowpass"; olp.Q.value = 0.7; olp.frequency.value = 240;
    o.connect(olp); olp.connect(og); og.connect(g);
    s.start(t, R()); o.start(t);
    return { s, o, bp, g, idleT: 0 };
  }
  function infStop() {
    if (!inf) return;
    const x = inf; inf = null; infAvg = 0;
    try {
      const now = ctx.currentTime;
      x.g.gain.setTargetAtTime(0, now, 0.06);
      x.s.stop(now + 0.45); x.o.stop(now + 0.45);
      setTimeout(() => { try { x.g.disconnect(); } catch (e) {} }, 600);
    } catch (e) {}
  }
  function infSet() {
    const now = ctx.currentTime, x = infWant;
    infAvg += (x - infAvg) * 0.18;
    const v = x > 0.01 ? (0.045 * infAvg) * (ducked ? 0.25 : 1) : 0;
    inf.g.gain.setTargetAtTime(v, now, x > 0.01 ? 0.1 : 0.16);
    inf.bp.frequency.setTargetAtTime(360 + 55 * infAvg, now, 0.15);
    inf.o.frequency.setTargetAtTime(113 + 5 * infAvg, now, 0.15);
    if (x <= 0.01) infAvg *= 0.8;
  }
  function infTick() {
    if (!inf) return;
    const t = performance.now();
    const inTown = !SD.App || SD.App.mode === "hub";
    if (!live() || document.hidden || !inTown || t - infLast > 450) infWant = 0;
    infSet();
    if (infWant > 0.01) inf.idleT = 0;
    else if (!inf.idleT) inf.idleT = t;
    else if (t - inf.idleT > 1000) infStop();
  }
  /** Proximity-controlled gentle blower fan whirr (level01 = 0..1) for lawn inflatables; auto-cleans when exiting Town. */
  A.inflatableHum = function (level01) {
    infWant = level01 == null || level01 === false ? 0 : Math.max(0, Math.min(1, +level01 || 0));
    infLast = performance.now();
    if (!ctx || !G || ctx.state !== "running") return;
    if (!live() || (SD.App && SD.App.mode && SD.App.mode !== "hub")) { infWant = 0; infStop(); return; }
    if (infWant > 0.01 && !inf) inf = infBuild();
    if (inf) infSet();
  };

  /* ---------- Porch Jingle Player (Wave 4 Porch Jingle Studio + neighborhood porch crossfade) ---------- */
  const PJ_PENT = [0, 2, 4, 7, 9];
  let pj = null, pjVol = 1, pjOut = null;
  function pjNoteFreq(deg, root) {
    const oct = Math.floor(deg / 5), idx = ((deg % 5) + 5) % 5;
    return mtof((root || 72) + oct * 12 + PJ_PENT[idx]);
  }
  function pjPlayStep(step, t, inst, root, out) {
    if (step == null || step === false || step === -1) return;
    if (Array.isArray(step)) { step.forEach((x) => pjPlayStep(x, t, inst, root, out)); return; }
    const obj = typeof step === "object" ? step : { d: step };
    const d = obj.d != null ? obj.d : obj.n != null ? obj.n : obj.note;
    if (d == null && obj.midi == null && obj.freq == null) return;
    const f = obj.freq || (obj.midi != null ? mtof(obj.midi) : pjNoteFreq(+d || 0, root));
    const v = Math.max(0.05, Math.min(1, obj.v != null ? +obj.v : 0.8)) * 0.22;
    const k = obj.inst || inst || "celesta";
    if (busy(t) >= CAP + 4) return;
    if (k === "marimba") { fm(t, f, 0.28, v, 1, 0.7, out); count(t, 0.28); }
    else if (k === "synth" || k === "snow") { pluck(t, f, 0.36, v * 0.9, 2000, out, "triangle"); count(t, 0.36); }
    else if (k === "bass") { tn(t, "triangle", f * 0.5, 0, 0.34, v * 1.15, out, 0.008, 700); count(t, 0.34); }
    else if (k === "sleigh" || k === "perc") { fm(t, 2600 + ((+(d || 0) % 5 + 5) % 5) * 220, 0.18, v * 0.78, 1.47, 2.5, out); count(t, 0.18); }
    else { fm(t, f, 0.45, v, 4, 1.0, out); count(t, 0.45); }
  }
  function pjStop() {
    pj = null;
    pjVol = 0;
    if (pjOut && ctx) {
      const g = pjOut; pjOut = null;
      try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.06); setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 450); } catch (e) {}
    }
  }
  function pjTick() {
    if (!pj) return;
    const active = live() && !document.hidden && ctx.state === "running" && pjVol > 0.005;
    const now = ctx.currentTime;
    if (!pjOut) pjOut = gain(ctx, 0, G.sfx);
    pjOut.gain.setTargetAtTime(active ? pjVol * (ducked ? 0.25 : 1) : 0, now, 0.08);
    if (!active || !pj.steps.length) { pj.next = Math.max(pj.next, now + 0.1); return; }
    if (pj.next < now) pj.next = now + 0.04;
    const sd = 60 / pj.bpm / 2;
    while (pj.next < now + LOOK) {
      pjPlayStep(pj.steps[pj.i % pj.steps.length], pj.next, pj.inst, pj.root, pjOut);
      pj.next += sd; pj.i++;
    }
  }
  /** Play a pentatonic looping Porch Jingle: pattern = { bpm, steps, inst?, root? } or null to stop; volume 0..1. */
  A.porchJingle = function (pattern, volume) {
    pjVol = volume === undefined ? 1 : Math.max(0, Math.min(1, +volume || 0));
    if (!pattern || !Array.isArray(pattern.steps) || !pattern.steps.length) { pjStop(); return; }
    const bpm = Math.max(50, Math.min(200, +pattern.bpm || 100));
    const inst = pattern.inst || pattern.pack || "celesta", root = +pattern.root || 72;
    let same = pj && pj.bpm === bpm && pj.inst === inst && pj.root === root && pj.steps.length === pattern.steps.length;
    if (same && pj.raw !== pattern) {
      const k = JSON.stringify(pattern.steps);
      if (pj.key == null) pj.key = JSON.stringify(pj.steps);
      same = pj.key === k;
    }
    if (!same) {
      pj = { raw: pattern, key: null, bpm, steps: pattern.steps, inst, root, i: 0, next: ctx ? ctx.currentTime + 0.05 : 0 };
    }
    if (ctx && G) pjTick();
  };

  function speaking() {
    let sp = false;
    try { sp = "speechSynthesis" in window && speechSynthesis.speaking && !speechSynthesis.paused; } catch (e) {}
    const ttsSp = !!(SD.TTS && SD.TTS.isSpeaking && SD.TTS.isSpeaking());
    const now = Date.now(); if (sp || ttsSp || ttsSpeaking) lastSpeak = now;
    return now - lastSpeak < 450;
  }
  let ticks = 0;
  function tick() {
    if (ticks++ % 5 === 0) sceneTick();
    if (idleFns.length && !A.isSpeaking() && !idleTimer) idleTimer = setTimeout(flushIdle, 180);
    if (!ctx || !G) return;
    const now = ctx.currentTime, d = speaking();
    if (d !== ducked) { ducked = d; G.mDuck.gain.setTargetAtTime(d ? 0.2 : 1, now, d ? 0.06 : 0.35); }
    const sfxLvl = sfxLevel();
    if (sfxLvl !== lastSfxLvl) { G.sfx.gain.setTargetAtTime(sfxLvl, now, 0.08); lastSfxLvl = sfxLvl; }
    humTick();
    glideTick();
    reinTick();
    ambTick();
    infTick();
    pjTick();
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
    A.wake();
    if (!ctx) return;
    tick();
    if (document.hidden) setTimeout(() => { if (document.hidden && ctx.state === "running") ctx.suspend(); }, 500);
  });
  window.addEventListener("pageshow", () => A.wake());
  window.addEventListener("focus", () => A.wake());
  // For a finger, touchend and click are the events every browser counts as a tap; pointerdown is not.
  ["touchend", "click", "keydown"].forEach((ev) => window.addEventListener(ev, (e) => { A.wake(); if (e.isTrusted !== false) openSpeech(); }, { capture: true, passive: true }));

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
    G.mVol.gain.value = userVol != null ? userVol : (typeof settings().musicVolume === "number" ? settings().musicVolume : 0.28);
    const p = new Player(moodName(name) || "cozy", 0); p.out.gain.value = 1; p.next = 0.5; p.schedule((secs || 5) + 0.5);
    return { mood: p.name, notes: stats.notes, made: stats.made, peakVoices: stats.peak + 4 };
  });
  /** Render one sound effect (2.5 s, optionally starting after delay s, plus optional sfx args). */
  A.renderSfx = (name, delay, ...args) => offline(2.5 + (delay || 0), () => { A.sfx[name].apply(null, args); return { sfx: name }; }, delay);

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
  /* Single narrator voice (Kokoro af_heart): ignore any legacy saved browser voiceName so prerecorded clips always play. */
  const voicePick = () => "";
  function splitSentences(str) {
    const raw = String(str || "").trim();
    if (!raw) return [];
    const out = [];
    let buf = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      buf += ch;
      if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= raw.length || /\s/.test(raw[i + 1]))) {
        const t = buf.trim();
        if (t) out.push(t);
        buf = "";
      }
    }
    const tail = buf.trim();
    if (tail) out.push(tail);
    return out;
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
  if (window.speechSynthesis) {
    loadVoices();
    if (speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", loadVoices); else speechSynthesis.onvoiceschanged = loadVoices;
  }
  /** Ranked browser voices offered in the teacher's dropdown (en-US, best first). */
  A.voices = () => voices.slice();
  /** Run fn whenever the browser's voice list changes (they load late in Chrome/Edge). */
  A.onVoices = (fn) => voiceFns.push(fn);
  /** The saved voice choice as the pickers should show it ("" = Auto, or a browser voice name). */
  A.voicePick = voicePick;
  /**
   * A short, kid-friendly name for a voice: "Microsoft Ava Online (Natural) - English (United States)" -> "Ava",
   * "Microsoft AndrewMultilingual Online ..." -> "Andrew Multilingual", "Google US English" -> "Google".
   */
  A.voiceLabel = function (v) {
    if (!v) return "Best voice";
    const full = String(v.name || "");
    let n = full.replace(/\s*-\s*English.*$/i, "").replace(/\s*\([^)]*\)/g, "")
      .replace(/^(Microsoft|Google|Apple)\s+/i, "").replace(/\b(Online|Desktop|US|UK|United States|English|en-US)\b/gi, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
    if (!n) n = (full.match(/^(Microsoft|Google|Apple)/i) || [full])[0];
    return n.slice(0, 22);
  };
  /** The native SpeechSynthesisVoice read-aloud will use. */
  A.voice = function () {
    if (!all.length) {                                // some browsers fill the list late and never say so: look again
      let now = []; try { now = speechSynthesis.getVoices() || []; } catch (e) {}
      if (now.length) loadVoices();
    }
    const name = voicePick();
    if (name) { const v = all.find((x) => x.name === name); if (v) return v; }
    return voices[0] || null;
  };

  /* iPads and iPhones drop every spoken line, without an error, until the page has spoken once inside a tap. So the first
     tap anywhere speaks an empty line. Nothing is assumed: until one has really been taken, the next taps try again
     (a few times only, for browsers without any voice). */
  let speechOpen = false, openTries = 0, openLine = null;
  const hasKokoro = () => !!(SD.TTS && SD.TTS.status && SD.TTS.status().manifestLoaded);
  function openSpeech() {
    if (hasKokoro()) return;
    const syn = window.speechSynthesis;
    if (speechOpen || openTries >= 6 || !syn || !window.SpeechSynthesisUtterance) return;
    try {
      if (syn.speaking || syn.pending) return;         // a real line is on its way
      const u = openLine = new SpeechSynthesisUtterance(" ");
      u.volume = 0; openTries++;
      u.onstart = u.onend = () => { speechOpen = true; openLine = null; };
      syn.speak(u);
    } catch (e) {}
  }
  const LOST_MS = 1500;
  /**
   * Speak u. When the browser neither starts it nor keeps it waiting, it was dropped: once speech has been opened by a tap
   * meanwhile it is spoken again, else lost() is called, so that no caller (and no turned-down music) waits for a line
   * that never comes. still() says whether the line is still wanted. Set u.onstart, onend and onerror before.
   */
  A.utter = function (u, still, lost) {
    let timer = 0;
    ["onstart", "onend", "onerror"].forEach((k) => { const fn = u[k]; u[k] = (e) => { clearTimeout(timer); if (k === "onstart") speechOpen = true; if (fn) fn(e); }; });
    const go = (wasOpen) => {
      timer = setTimeout(() => {
        if (!still() || speechSynthesis.speaking || speechSynthesis.pending) return;
        if (speechOpen && !wasOpen) go(true); else lost();
      }, LOST_MS);
      speechSynthesis.speak(u);
    };
    go(speechOpen);
  };

  let token = 0, keep = [], ttsSpeaking = false, idleFns = [], idleTimer = null, stuckTimer = null;
  function flushIdle() {
    clearTimeout(idleTimer); idleTimer = null;
    if (A.isSpeaking()) return;
    const fns = idleFns.splice(0, idleFns.length);
    fns.forEach((fn) => { try { fn(); } catch (e) {} });
  }
  function finishSpeech() {
    clearTimeout(stuckTimer); stuckTimer = null;
    ttsSpeaking = false;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(flushIdle, 180);
  }
  /** True while TTS (clip or browser speechSynthesis) is actively speaking. */
  A.isSpeaking = function () {
    let syn = false;
    try { syn = "speechSynthesis" in window && speechSynthesis.speaking && !speechSynthesis.paused; } catch (e) {}
    const ttsSp = !!(SD.TTS && SD.TTS.isSpeaking && SD.TTS.isSpeaking());
    return !!(ttsSpeaking || ttsSp || syn);
  };
  /** Run fn ~180ms after speech finishes (or immediately if not speaking). */
  A.onIdleSpeech = function (fn) {
    if (typeof fn !== "function") return;
    if (!A.isSpeaking() && !idleTimer) { fn(); return; }
    idleFns.push(fn);
  };
  /**
   * Play a pre-recorded neural voice clip (assets/audio/voices/...) honoring readAloud/sound & music ducking,
   * falling back to SD.TTS.speak(fallbackText) if the clip cannot be played.
   */
  A.playVoiceClip = function (clipKey, gender, fallbackText, opts) {
    opts = opts || {};
    const force = !!opts.force && !A.quiet();
    if (!force && (!A.on || (opts.sfxVoice && settings().sound === false) || (!opts.sfxVoice && settings().readAloud === false))) {
      if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
      if (opts.onEnd) { try { opts.onEnd(); } catch (e) {} }
      return Promise.resolve(false);
    }
    const my = opts._token || ++token;
    try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
    keep = [];
    clearTimeout(idleTimer); idleTimer = null;
    clearTimeout(stuckTimer); stuckTimer = null;
    ttsSpeaking = true;
    lastSpeak = Date.now() + 300; tick();
    let started = false;
    const finish = () => {
      if (!started) lastSpeak = 0;
      if (my === token) finishSpeech();
      if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
      if (opts.onEnd) { try { opts.onEnd(); } catch (e) {} }
    };
    if (SD.TTS && SD.TTS.playClip) {
      const noRob = !opts.allowSynth && (!!opts.noFallback || hasKokoro());
      return SD.TTS.playClip(clipKey, gender, fallbackText, {
        rate: opts.rate,
        volume: opts.volume,
        noFallback: noRob,
        onStart: () => { started = true; lastSpeak = Date.now(); if (opts.onStart) opts.onStart(); },
        onDone: finish
      });
    }
    if (fallbackText && !opts.noFallback) A.say(fallbackText, { force: true, gender, rate: opts.rate, onDone: opts.onDone, onEnd: opts.onEnd });
    else finish();
    return Promise.resolve(false);
  };
  /**
   * Play a chained sequence of pre-recorded Kokoro voice segments honoring readAloud/sound & music ducking.
   */
  A.playVoiceSequence = function (entries, gender, opts) {
    opts = opts || {};
    const force = !!opts.force && !A.quiet();
    if (!force && (!A.on || (opts.sfxVoice && settings().sound === false) || (!opts.sfxVoice && settings().readAloud === false))) {
      if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
      if (opts.onEnd) { try { opts.onEnd(); } catch (e) {} }
      return Promise.resolve(false);
    }
    const my = opts._token || ++token;
    try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
    keep = [];
    clearTimeout(idleTimer); idleTimer = null;
    clearTimeout(stuckTimer); stuckTimer = null;
    ttsSpeaking = true;
    lastSpeak = Date.now() + 300; tick();
    let started = false;
    const finish = () => {
      if (!started) lastSpeak = 0;
      if (my === token) finishSpeech();
      if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
      if (opts.onEnd) { try { opts.onEnd(); } catch (e) {} }
    };
    if (SD.TTS && SD.TTS.playSequence) {
      return SD.TTS.playSequence(entries, {
        rate: opts.rate,
        volume: opts.volume,
        onStart: () => { started = true; lastSpeak = Date.now(); if (opts.onStart) opts.onStart(); },
        onDone: finish
      }).then((ok) => {
        const noRob = !opts.allowSynth && (!!opts.noFallback || hasKokoro());
        if (!ok && opts.fallbackText && !noRob && my === token) {
          A.say(opts.fallbackText, { force: true, gender, rate: opts.rate, noClipMatch: true, allowSynth: !!opts.allowSynth, onDone: opts.onDone, onEnd: opts.onEnd });
        }
        return ok;
      });
    }
    finish();
    return Promise.resolve(false);
  };
  /**
   * Read aloud. parts = a string or a list of strings and {pause: ms} gaps, spoken one after another.
   * forceOrOpts = boolean force OR { force, gender, clip, rate, onEnd, onDone, onPart, asked }. asked: the child tapped a speaker.
   * Music ducks while speech plays. On Auto a line with a recorded clip plays the clip.
   */
  A.say = function (parts, forceOrOpts, o) {
    let force = false;
    if (forceOrOpts && typeof forceOrOpts === "object" && !Array.isArray(forceOrOpts)) {
      o = Object.assign({}, o || {}, forceOrOpts);
      force = !!forceOrOpts.force;
    } else {
      force = !!forceOrOpts;
      o = o || {};
    }
    if (!parts || (Array.isArray(parts) && !parts.length)) return 0;
    if (o.asked) still = false;
    if ((!force || A.quiet()) && (!A.on || settings().readAloud === false)) return 0;
    if (o.clip && SD.TTS && SD.TTS.playClip) {
      const fb = Array.isArray(parts) ? parts.filter((x) => typeof x === "string").join(" ") : String(parts);
      const my = ++token;
      A.playVoiceClip(o.clip, o.gender, fb, Object.assign({}, o, { force: true, _token: my }));
      return my;
    }
    if (!o.noClipMatch && SD.TTS && SD.TTS.findPhrase) {
      const st = SD.TTS.status ? SD.TTS.status() : null;
      if (st && (!st.manifestLoaded || !st.qIndexLoaded) && !o._waited && SD.TTS.waitReady && SD.TTS.speak) {
        const my = ++token;
        if (SD.TTS.stop) { try { SD.TTS.stop(); } catch (e) {} }
        if (SD.Clips) SD.Clips.stop();
        try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
        ttsSpeaking = true;
        lastSpeak = Date.now() + 300; tick();
        SD.TTS.waitReady(1500).then(() => {
          if (my !== token) return;
          A.say(parts, Object.assign({}, o, { force: force, _waited: true }));
        });
        return my;
      }
      const noRob = !o.allowSynth && (!!o.noFallback || hasKokoro());
      const rawArr = Array.isArray(parts) ? parts : [parts];
      if (rawArr.length === 1 && typeof rawArr[0] === "string") {
        const hit = SD.TTS.findPhrase(rawArr[0], o.gender);
        if (hit && hit.key) {
          const my = ++token;
          A.playVoiceClip(hit.key, o.gender || "narrator", rawArr[0], Object.assign({}, o, { force: true, _token: my, noFallback: noRob }));
          return my;
        }
        if (SD.TTS.resolveStitch && SD.TTS.playSequence) {
          const seq = SD.TTS.resolveStitch(rawArr[0], o.gender);
          if (seq && seq.length) {
            const my = ++token;
            A.playVoiceSequence(seq, o.gender || "narrator", Object.assign({}, o, { force: true, _token: my, fallbackText: noRob ? "" : rawArr[0], noFallback: noRob }));
            return my;
          }
        }
        if (noRob) {
          if (o.onDone || o.onEnd) setTimeout(() => { if (o.onDone) o.onDone(); if (o.onEnd) o.onEnd(); }, 0);
          return 0;
        }
      }
      const expanded = [];
      const oldChoiceAt = Array.isArray(parts) && parts.choiceAt ? parts.choiceAt : null;
      const newChoiceAt = oldChoiceAt ? {} : null;
      let changed = false;
      for (let k = 0; k < rawArr.length; k++) {
        const item = rawArr[k];
        const startIdx = expanded.length;
        if (typeof item === "string" && !SD.TTS.findPhrase(item, o.gender) && !(SD.TTS.resolveStitch && SD.TTS.resolveStitch(item, o.gender))) {
          const sents = splitSentences(item);
          if (sents.length > 1 && sents.some((st) => !!(SD.TTS.findPhrase(st, o.gender) || (SD.TTS.resolveStitch && SD.TTS.resolveStitch(st, o.gender))))) {
            for (let j = 0; j < sents.length; j++) {
              expanded.push(sents[j]);
              if (newChoiceAt && oldChoiceAt[k] != null) newChoiceAt[startIdx + j] = oldChoiceAt[k];
            }
            changed = true;
            continue;
          }
        }
        expanded.push(item);
        if (newChoiceAt && oldChoiceAt[k] != null) newChoiceAt[startIdx] = oldChoiceAt[k];
      }
      if (changed) {
        if (newChoiceAt) expanded.choiceAt = newChoiceAt;
        if (Array.isArray(parts) && parts.clipFail) expanded.clipFail = parts.clipFail;
        parts = expanded;
      }
    }
    const noRobotic = !o.allowSynth && (!!o.noFallback || hasKokoro());
    if (!window.speechSynthesis && !(SD.TTS && SD.TTS.playClip)) {  // nothing can read it: still report "done" so no caller waits for ever
      if (o.onDone || o.onEnd) setTimeout(() => { if (o.onDone) o.onDone(); if (o.onEnd) o.onEnd(); }, 0);
      return 0;
    }
    const my = ++token; parts = Array.isArray(parts) ? parts : [parts];
    try { if (SD.TTS && SD.TTS.stop) SD.TTS.stop(); } catch (e) {}
    if (SD.Clips) SD.Clips.stop();
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {}
    keep = [];
    clearTimeout(idleTimer); idleTimer = null;
    clearTimeout(stuckTimer); stuckTimer = null;
    ttsSpeaking = true;
    lastSpeak = Date.now() + 300; tick();              // duck before the first syllable
    let i = 0;
    const next = () => {
      if (my !== token) return;
      if (i >= parts.length) { finishSpeech(); if (o.onDone) o.onDone(); if (o.onEnd) o.onEnd(); return; }
      const idx = i++, p = parts[idx];
      if (p && p.clip) {                               // a recorded sound, by its item code (js/skills/pictures.js)
        lastSpeak = Date.now() + 1500; if (o.onPart) o.onPart(idx);
        if (SD.Clips) SD.Clips.play(p.clip, (ok) => { if (my !== token) return; if (!ok && p.say) { parts[idx] = p.say; i = idx; next(); } else if (ok || !parts.clipFail) next(); else { finishSpeech(); parts.clipFail(); } });
        else if (parts.clipFail) { finishSpeech(); parts.clipFail(); } else next();
        return;
      }
      if (p && typeof p === "object") { lastSpeak = Date.now() + (+p.pause || 300); setTimeout(next, +p.pause || 300); return; }
      if (!p) { next(); return; }
      const pText = String(p);
      if (!o.noClipMatch && SD.TTS && SD.TTS.findPhrase && SD.TTS.playClip) {
        const hit = SD.TTS.findPhrase(pText, o.gender);
        if (hit && hit.key) {
          let moved = false;
          const goNext = () => { if (moved || my !== token) return; moved = true; next(); };
          const clipPromise = SD.TTS.playClip(hit.key, o.gender || "narrator", pText, {
            noFallback: true,
            rate: +o.rate || +settings().speechRate || 1,
            onStart: () => { lastSpeak = Date.now(); if (my === token && o.onPart) o.onPart(idx); },
            onDone: () => {}
          });
          if (clipPromise && typeof clipPromise.then === "function") {
            clipPromise.then((ok) => {
              if (my !== token) return;
              if (ok || noRobotic) { goNext(); return; }
              speakPartSynth(pText, idx, my, next, o);
            });
            return;
          }
        } else if (SD.TTS.resolveStitch && SD.TTS.playSequence) {
          const seq = SD.TTS.resolveStitch(pText, o.gender);
          if (seq && seq.length) {
            let moved = false;
            const goNext = () => { if (moved || my !== token) return; moved = true; next(); };
            const seqPromise = SD.TTS.playSequence(seq, {
              rate: +o.rate || +settings().speechRate || 1,
              onStart: () => { lastSpeak = Date.now(); if (my === token && o.onPart) o.onPart(idx); },
              onDone: () => {}
            });
            if (seqPromise && typeof seqPromise.then === "function") {
              seqPromise.then((ok) => {
                if (my !== token) return;
                if (ok || noRobotic) { goNext(); return; }
                speakPartSynth(pText, idx, my, next, o);
              });
              return;
            }
          }
        }
      }
      if (noRobotic || !window.speechSynthesis) { next(); return; }
      speakPartSynth(pText, idx, my, next, o);
    };
    const speakPartSynth = (text, idx, tok, nextFn, opts) => {
      if (tok !== token) return;
      try {
        const u = new SpeechSynthesisUtterance(text), v = A.voice();
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
        u.rate = +opts.rate || +settings().speechRate || 0.93;
        const guardMs = Math.max(4500, Math.min(25000, Math.round((text.length * 95) / (u.rate || 0.93)) + 2500));
        clearTimeout(stuckTimer);
        stuckTimer = setTimeout(() => {
          if (tok !== token) return;
          try { speechSynthesis.cancel(); } catch (e) {}
          nextFn();
        }, guardMs);
        u.onstart = () => { lastSpeak = Date.now(); if (tok === token && opts.onPart) opts.onPart(idx); };
        u.onend = u.onerror = () => { clearTimeout(stuckTimer); stuckTimer = null; nextFn(); };
        keep.push(u);                                  // Chrome drops onend if the utterance is garbage-collected
        A.utter(u, () => tok === token, u.onend);
      } catch (e) { clearTimeout(stuckTimer); stuckTimer = null; nextFn(); }
    };
    setTimeout(next, 40);                              // ~40 ms after cancel() so the first syllable isn't clipped
    return my;
  };
  A.hush = function () {
    token++;
    keep = [];
    if (SD.Clips) SD.Clips.stop();
    try { if (SD.TTS && SD.TTS.stop) SD.TTS.stop(); } catch (e) {}
    try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
    finishSpeech();
  };
  /** True while say() token t is still the latest one. */
  A.saying = (t) => !!t && t === token;

  SD.A = A;
})(window.SD);
