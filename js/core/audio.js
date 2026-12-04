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
    buzzer() { tone("sawtooth", 180, 120, 0.6, 0.08); }
  };

  /* ---------- Read aloud ---------- */
  let voices = [];
  function score(v) {
    const n = v.name.toLowerCase(), lang = (v.lang || "").toLowerCase().replace("_", "-");
    if (!lang.startsWith("en")) return -1;
    let s = lang === "en-us" ? 20 : 10;
    if (/natural/.test(n)) s += 100; if (/premium|enhanced|neural/.test(n)) s += 70; if (/google/.test(n)) s += 60;
    if (/samantha|allison|ava|aria|jenny|zoe/.test(n)) s += 20; if (/chrome os/.test(n)) s += 15;
    return s;
  }
  function loadVoices() { try { voices = speechSynthesis.getVoices().filter((v) => score(v) >= 0).sort((a, b) => score(b) - score(a)); } catch (e) { voices = []; } }
  if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

  /** Read text aloud if the teacher has read-aloud on. force=true ignores the setting (the "read it to me" button). */
  A.say = function (text, force) {
    const S = settings();
    if (!("speechSynthesis" in window) || !text) return;
    if (!force && (!A.on || S.readAloud === false)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (voices[0]) { u.voice = voices[0]; u.lang = voices[0].lang; } else u.lang = "en-US";
      u.rate = (+S.speechRate || 1) * 0.93;
      speechSynthesis.speak(u);
    } catch (e) {}
  };
  A.hush = function () { try { speechSynthesis.cancel(); } catch (e) {} };

  SD.A = A;
})(window.SD);
