/* Snow Day core: sound effects (made with Web Audio, no files to download) and read-aloud. */
(function (SD) {
  "use strict";
  let ctx = null, noiseBuf = null;
  const A = { on: true };
  const settings = () => (SD.save && SD.save.settings) || {};

  A.unlock = function () {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; } }
    if (ctx && ctx.state === "suspended") ctx.resume();
  };
  function live() { return A.on && settings().sound !== false && ctx; }

  /** One tone with a pitch slide. */
  function tone(type, f0, f1, dur, vol, delay) {
    if (!live()) return;
    const t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  /** Filtered noise burst (snow crunches, splats, whooshes). */
  function noise(dur, vol, type, f0, f1, delay) {
    if (!live()) return;
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const t = ctx.currentTime + (delay || 0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = type || "lowpass"; f.frequency.setValueAtTime(f0 || 900, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(ctx.destination); s.start(t); s.stop(t + dur + 0.05);
  }
  A.tone = tone; A.noise = noise;
  /** The shared AudioContext (null until the first tap unlocks audio). Games may build their own synth on it;
      check SD.A.live() first so the mute button and the teacher's sound setting are respected. */
  Object.defineProperty(A, "ctx", { get: () => ctx });
  A.live = () => !!live();

  /** Shared sound effects. Games may add their own with SD.A.sfx.myName = () => {...}. */
  A.sfx = {
    tap() { tone("sine", 760, 0, 0.05, 0.05); },
    right() { [659, 784, 1047].forEach((f, i) => tone("triangle", f, 0, 0.2, 0.13, i * 0.09)); },
    wrong() { tone("sine", 320, 190, 0.28, 0.13); },
    coin() { tone("square", 988, 0, 0.06, 0.035); tone("square", 1319, 0, 0.14, 0.035, 0.06); },
    step(k) { noise(0.09, 0.05, "bandpass", k ? 900 : 700); },
    crunch() { for (let i = 0; i < 3; i++) noise(0.06, 0.08, "bandpass", 1400 + i * 300, 0, i * 0.05); },
    whoosh() { noise(0.35, 0.09, "bandpass", 300, 2400); },
    splat() { noise(0.22, 0.16, "lowpass", 1800, 300); tone("sine", 220, 90, 0.15, 0.08); },
    pop() { tone("sine", 300, 900, 0.12, 0.1); },
    cheer() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone("triangle", f, 0, i === 4 ? 0.5 : 0.15, 0.11, i * 0.09)); },
    jingle() { for (let i = 0; i < 6; i++) tone("triangle", 2200 + (i % 2) * 450, 0, 0.25, 0.05, i * 0.07); },
    tick() { tone("square", 1200, 0, 0.03, 0.03); },
    buzzer() { tone("sawtooth", 180, 120, 0.6, 0.08); },
    splash() { noise(0.5, 0.14, "lowpass", 2600, 250); noise(0.25, 0.06, "highpass", 3000, 0, 0.05); tone("sine", 520, 160, 0.18, 0.05); },
    sparkle() { [1568, 2093, 2637, 3136].forEach((f, i) => tone("sine", f, 0, 0.18, 0.04, i * 0.06)); },
    bump() { tone("sine", 140, 60, 0.16, 0.16); noise(0.08, 0.06, "lowpass", 500); },
    boost() { tone("sawtooth", 220, 880, 0.35, 0.05); noise(0.35, 0.07, "bandpass", 600, 3000); },
    ding() { tone("sine", 1320, 0, 0.35, 0.08); tone("sine", 1980, 0, 0.25, 0.03); }
  };

  /* ---------- Read aloud (DESIGN_v2 section 8) ---------- */
  const TOP = ["ava", "aria", "jenny", "ana"];       // Microsoft Edge Online (Natural) voices, best first
  const langOf = (v) => (v.lang || "").toLowerCase().replace("_", "-");
  function score(v) {
    const n = v.name.toLowerCase(), lang = langOf(v);
    if (!lang.startsWith("en")) return -1;
    let s = lang === "en-us" ? 0 : -500;              // other English voices only if there is no en-US voice
    if (/microsoft/.test(n) && /online/.test(n) && /natural/.test(n)) {
      const k = TOP.findIndex((t) => new RegExp("\b" + t + "\b").test(n));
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
   */
  A.say = function (parts, force, o) {
    o = o || {};
    if (!("speechSynthesis" in window) || !parts || (Array.isArray(parts) && !parts.length)) return 0;
    if (!force && (!A.on || settings().readAloud === false)) return 0;
    const my = ++token; parts = Array.isArray(parts) ? parts : [parts];
    try { speechSynthesis.cancel(); } catch (e) {}
    keep = [];
    let i = 0;
    const next = () => {
      if (my !== token) return;
      if (i >= parts.length) { if (o.onDone) o.onDone(); return; }
      const idx = i++, p = parts[idx];
      if (p && typeof p === "object") { setTimeout(next, +p.pause || 300); return; }
      if (!p) { next(); return; }
      try {
        const u = new SpeechSynthesisUtterance(String(p)), v = A.voice();
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
        u.rate = +settings().speechRate || 0.93;
        u.onstart = () => { if (my === token && o.onPart) o.onPart(idx); };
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
