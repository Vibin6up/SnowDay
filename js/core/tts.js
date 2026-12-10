/* Snow Day: Hybrid Neural Voice Clips + Local Offline Piper ONNX WASM TTS.
 * Uses pre-recorded Edge Neural MP3 clips (assets/audio/voices/) for common lines/emotes/reactions
 * and local Piper VITS ONNX WASM (assets/voices/en_US-kristin-medium.onnx via lib/ort.min.js) for dynamic speech,
 * with automatic instant browser speechSynthesis fallback while WASM loads or if unavailable.
 *
 * Exports SD.TTS:
 *   playClip(clipKey, gender?, fallbackText?, opts?) -> Promise<boolean>
 *   findPhrase(text, gender?)                         -> {key,path,text}|null
 *   speak(textOrParts, opts?)                         -> token (number)
 *   synthesize(text, opts?)                           -> Promise<AudioBuffer|null>
 *   stop()                                            -> void
 *   isSpeaking()                                      -> boolean
 *   ready()                                           -> Promise<boolean>
 *   warmup()                                          -> Promise<boolean>
 *   status()                                          -> object
 */
(function (SD) {
  "use strict";

  const MODEL_URL = "assets/voices/en_US-kristin-medium.onnx";
  const CONFIG_URL = "assets/voices/en_US-kristin-medium.onnx.json";
  const MANIFEST_URL = "assets/audio/voices/manifest.json";
  const WASM_PATH = "lib/";

  let manifest = null;
  let manifestPromise = null;
  let phraseIndex = new Map(); // normPhrase -> clipKey

  let piperState = "idle"; // "idle" | "loading" | "ready" | "error"
  let piperSession = null;
  let piperConfig = null;
  let piperPromise = null;
  let espeakPromise = null;
  let espeakError = null;
  let lastError = null;

  const clipCache = new Map(); // path -> AudioBuffer
  const uttCache = new Map();  // cacheKey -> Float32Array PCM
  const MAX_CLIP_CACHE = 160;
  const MAX_UTT_CACHE = 48;

  let activeToken = 0;
  let activeSource = null;
  let activeAudioEl = null;
  let activeSpeaking = false;
  let voiceGain = null;
  let voiceGainCtx = null;
  let fallbackUtters = [];
  let stuckTimer = null;

  function settings() {
    return (SD.save && SD.save.settings) || {};
  }

  function normGender(g) {
    const s = String(g || "").toLowerCase().trim();
    if (s === "boy" || s === "m" || s === "male") return "boy";
    if (s === "narrator" || s === "n" || s === "teacher") return "narrator";
    return "girl";
  }

  function getAudioCtx() {
    const A = SD.A;
    if (A && A.ctx) {
      if (A.ctx.state === "suspended" && typeof document !== "undefined" && !document.hidden) {
        try { A.ctx.resume().catch(() => {}); } catch (e) {}
      }
      return A.ctx;
    }
    return null;
  }

  function getVoiceOut(ctx) {
    const A = SD.A;
    if (A && A.voiceOut) return A.voiceOut;
    if (!ctx) return null;
    if (!voiceGain || voiceGainCtx !== ctx) {
      voiceGainCtx = ctx;
      voiceGain = ctx.createGain();
      voiceGain.gain.value = 0.92;
      voiceGain.connect(ctx.destination);
    }
    return voiceGain;
  }

  function setCacheLru(map, key, val, max) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    if (map.size > max) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
  }

  function configureOrt() {
    if (typeof window === "undefined" || !window.ort) return false;
    try {
      const wasm = window.ort.env && window.ort.env.wasm;
      if (wasm) {
        wasm.numThreads = 1;
        wasm.wasmPaths = WASM_PATH;
        if (typeof wasm.proxy === "boolean") wasm.proxy = false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function normPhrase(text) {
    return String(text || "")
      .replace(/[\u2019\u2018]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/\u2026/g, "...")
      .replace(/[\u2014\u2013]/g, " ")
      .replace(/[^\x20-\x7e]/g, " ")
      .replace(/\s+/g, " ")
      .toLowerCase()
      .trim()
      .replace(/[.!?,:;"']+$/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function buildPhraseIndex(data) {
    phraseIndex = new Map();
    if (!data) return;
    if (data.phrases && typeof data.phrases === "object") {
      Object.keys(data.phrases).forEach((k) => {
        if (k && data.phrases[k]) phraseIndex.set(k, data.phrases[k]);
      });
    }
    if (data.clips && typeof data.clips === "object") {
      Object.keys(data.clips).forEach((ck) => {
        const entry = data.clips[ck];
        if (!entry) return;
        const sample = entry.narrator || entry.girl || entry.boy;
        if (sample && sample.text) {
          const np = normPhrase(sample.text);
          if (np && !phraseIndex.has(np)) phraseIndex.set(np, ck);
        }
      });
    }
  }

  function loadManifest() {
    if (manifest) return Promise.resolve(manifest);
    if (manifestPromise) return manifestPromise;
    if (typeof fetch !== "function") return Promise.resolve(null);
    manifestPromise = fetch(MANIFEST_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.clips) {
          manifest = data;
          buildPhraseIndex(data);
        }
        return manifest;
      })
      .catch(() => null);
    return manifestPromise;
  }

  function findPhrase(text, gender) {
    if (!manifest || !phraseIndex.size) return null;
    const np = normPhrase(text);
    if (!np) return null;
    const key = phraseIndex.get(np);
    if (!key) return null;
    const entry = resolveClipEntry(key, gender);
    if (!entry || !entry.path) return null;
    return { key, path: entry.path, text: entry.text || String(text || "") };
  }

  function resolveClipEntry(clipKey, gender) {
    const raw = String(clipKey || "").trim();
    if (!raw) return null;
    const g = normGender(gender);

    // Check loaded manifest first (exact key or normalized key)
    const clean = raw.replace(/^assets\/audio\/voices\//, "");
    const candidates = [raw];
    const colonPref = clean.match(/^(emotes?|cocoa|snowball|narrator|ui|town|games)_(.+)$/i);
    if (colonPref) {
      const catNorm = colonPref[1].toLowerCase().replace(/s$/, "");
      candidates.push(catNorm + ":" + colonPref[2]);
    }
    if (!raw.includes(":")) {
      if (raw.includes("/")) candidates.push(raw.replace("/", ":"));
      else {
        candidates.push("emote:" + raw, "narrator:" + raw, "ui:" + raw, "town:" + raw, "games:" + raw, "cocoa:" + raw, "snowball:" + raw);
      }
    }
    if (manifest && manifest.clips) {
      for (let i = 0; i < candidates.length; i++) {
        const entry = manifest.clips[candidates[i]];
        if (entry) {
          const picked = entry[g] || entry.narrator || entry.girl || entry.boy;
          if (picked && picked.path) return picked;
        }
      }
    }

    // Deterministic path resolution before manifest completes
    if (/\.mp3$/i.test(clean)) return { path: "assets/audio/voices/" + clean, text: "" };

    let cat = "", name = clean;
    if (clean.includes(":")) {
      const parts = clean.split(":");
      cat = parts[0];
      name = parts.slice(1).join(":");
    } else if (clean.includes("/")) {
      const parts = clean.split("/");
      cat = parts[0];
      name = parts.slice(1).join("/");
    } else if (colonPref) {
      cat = colonPref[1];
      name = colonPref[2];
    } else if (/^thanks_\d+$/i.test(clean)) {
      cat = "cocoa";
    } else if (/^(hit|dodge|throw|win)_\d+$/i.test(clean)) {
      cat = "snowball";
    } else if (/^(remed_intro|remed_praise|remed_retry|boost_lock|ach_unlock)$/i.test(clean)) {
      cat = "narrator";
    } else {
      cat = "emote";
    }

    cat = cat.toLowerCase();
    if (cat === "emote" || cat === "emotes") {
      return { path: `assets/audio/voices/emotes/${g === "boy" ? "boy" : "girl"}_${name}.mp3`, text: "" };
    }
    if (cat === "cocoa") {
      return { path: `assets/audio/voices/cocoa/${g === "boy" ? "boy" : "girl"}_${name}.mp3`, text: "" };
    }
    if (cat === "snowball") {
      return { path: `assets/audio/voices/snowball/${g === "boy" ? "boy" : "girl"}_${name}.mp3`, text: "" };
    }
    if (cat === "narrator" || cat === "ui" || cat === "town" || cat === "games") {
      return { path: `assets/audio/voices/${cat}/${name}.mp3`, text: "" };
    }
    return null;
  }

  function stopCurrentPlayback() {
    clearTimeout(stuckTimer);
    stuckTimer = null;
    if (activeSource) {
      try { activeSource.onended = null; activeSource.stop(0); } catch (e) {}
      try { activeSource.disconnect(); } catch (e) {}
      activeSource = null;
    }
    if (activeAudioEl) {
      try { activeAudioEl.onended = null; activeAudioEl.onerror = null; activeAudioEl.pause(); activeAudioEl.src = ""; } catch (e) {}
      activeAudioEl = null;
    }
    fallbackUtters = [];
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch (e) {}
    activeSpeaking = false;
  }

  function stop() {
    activeToken++;
    stopCurrentPlayback();
  }

  function playAudioBuffer(ctx, buf, opts, token) {
    return new Promise((resolve) => {
      if (token !== activeToken || !ctx || !buf) { resolve(false); return; }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const rate = Math.max(0.65, Math.min(1.5, +opts.playbackRate || 1));
      src.playbackRate.value = rate;
      if (opts.detune && src.detune) src.detune.value = +opts.detune || 0;

      const out = getVoiceOut(ctx);
      let dest = out;
      if (opts.volume != null && opts.volume !== 1) {
        const g = ctx.createGain();
        g.gain.value = Math.max(0, Math.min(2, +opts.volume));
        g.connect(out);
        dest = g;
      }
      src.connect(dest);
      activeSource = src;
      activeSpeaking = true;

      if (opts.onStart) { try { opts.onStart(); } catch (e) {} }
      src.onended = () => {
        if (activeSource === src) activeSource = null;
        try { src.disconnect(); } catch (e) {}
        if (dest !== out) { try { dest.disconnect(); } catch (e) {} }
        if (token === activeToken) activeSpeaking = false;
        resolve(true);
      };
      try {
        src.start(0);
      } catch (e) {
        if (activeSource === src) activeSource = null;
        if (token === activeToken) activeSpeaking = false;
        resolve(false);
      }
    });
  }

  function playHtmlAudio(path, opts, token) {
    return new Promise((resolve) => {
      if (token !== activeToken || typeof Audio === "undefined") { resolve(false); return; }
      const el = new Audio(path);
      el.preload = "auto";
      if (opts.volume != null) el.volume = Math.max(0, Math.min(1, +opts.volume));
      if (opts.playbackRate) el.playbackRate = Math.max(0.65, Math.min(1.5, +opts.playbackRate));
      activeAudioEl = el;
      activeSpeaking = true;

      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        if (activeAudioEl === el) activeAudioEl = null;
        if (token === activeToken) activeSpeaking = false;
        resolve(ok);
      };
      el.onplay = () => { if (opts.onStart) { try { opts.onStart(); } catch (e) {} } };
      el.onended = () => done(true);
      el.onerror = () => done(false);
      try {
        const p = el.play();
        if (p && typeof p.catch === "function") p.catch((err) => {
          if (opts._state && err && err.name === "NotAllowedError") opts._state.blocked = true;
          done(false);
        });
      } catch (e) {
        if (opts._state && e && e.name === "NotAllowedError") opts._state.blocked = true;
        done(false);
      }
    });
  }

  async function loadClipBuffer(path, ctx) {
    if (clipCache.has(path)) return clipCache.get(path);
    const res = await fetch(path);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const arr = await res.arrayBuffer();
    const buf = await ctx.decodeAudioData(arr);
    setCacheLru(clipCache, path, buf, MAX_CLIP_CACHE);
    return buf;
  }

  /**
   * Play a pre-recorded neural MP3 clip, falling back to SD.TTS.speak(fallbackText) if unavailable.
   */
  async function playClip(clipKey, gender, fallbackText, opts) {
    opts = opts || {};
    const myToken = ++activeToken;
    stopCurrentPlayback();
    activeToken = myToken;

    loadManifest();
    const entry = resolveClipEntry(clipKey, gender);
    const textForFallback = fallbackText || (entry && entry.text) || "";
    const ctx = getAudioCtx();

    const htmlState = { blocked: false };
    if (entry && entry.path) {
      let played = false;
      if (ctx && ctx.state === "running" && typeof fetch === "function") {
        try {
          const buf = await loadClipBuffer(entry.path, ctx);
          if (myToken !== activeToken) return false;
          played = await playAudioBuffer(ctx, buf, {
            playbackRate: opts.rate ? Math.max(0.85, Math.min(1.2, +opts.rate)) : 1,
            volume: opts.volume,
            onStart: opts.onStart
          }, myToken);
        } catch (e) {
          played = false;
        }
      }
      if (!played && myToken === activeToken) {
        played = await playHtmlAudio(entry.path, {
          playbackRate: opts.rate ? Math.max(0.85, Math.min(1.2, +opts.rate)) : 1,
          volume: opts.volume,
          onStart: opts.onStart,
          _state: htmlState
        }, myToken);
      }
      if (played) {
        if (myToken === activeToken) {
          if (opts.onDone) opts.onDone();
          if (opts.onEnd) opts.onEnd();
        }
        return true;
      }
    }

    if (myToken === activeToken && textForFallback && !opts.noFallback && !htmlState.blocked) {
      speak(textForFallback, Object.assign({}, opts, { gender: gender || opts.gender, _keepToken: myToken }));
      return false;
    }
    if (myToken === activeToken) {
      if (opts.onDone) opts.onDone();
      if (opts.onEnd) opts.onEnd();
    }
    return false;
  }

  function ensureEspeak() {
    if (SD.G2P && SD.G2P.hasEspeak && SD.G2P.hasEspeak()) return Promise.resolve(true);
    if (espeakPromise) return espeakPromise;
    if (typeof window === "undefined") return Promise.resolve(false);
    espeakPromise = (async () => {
      try {
        const modUrl = new URL("lib/espeak/espeak.mjs", window.location.href).href;
        const baseDir = new URL("lib/espeak", window.location.href).href.replace(/\/+$/, "");
        const mod = await import(modUrl);
        await mod.initialize(baseDir);
        await mod.setVoice("en-us");
        if (SD.G2P && SD.G2P.setPhonemizer) SD.G2P.setPhonemizer(mod.getPhonemes);
        espeakError = null;
        return true;
      } catch (err) {
        espeakError = err && err.message ? err.message : String(err);
        return false;
      }
    })();
    return espeakPromise;
  }

  /* ---------- Piper ONNX WASM Neural Synthesis ---------- */
  function ensurePiper() {
    if (piperState === "ready" && piperSession) {
      if (SD.G2P && SD.G2P.hasEspeak && !SD.G2P.hasEspeak()) ensureEspeak();
      return Promise.resolve(true);
    }
    if (piperPromise) return piperPromise;
    if (typeof window === "undefined" || typeof fetch !== "function" || !configureOrt()) {
      piperState = "error";
      lastError = "onnxruntime-web unavailable";
      return Promise.resolve(false);
    }

    piperState = "loading";
    piperPromise = Promise.all([
      fetch(CONFIG_URL).then((r) => {
        if (!r.ok) throw new Error("Config HTTP " + r.status);
        return r.json();
      }),
      window.ort.InferenceSession.create(MODEL_URL, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all"
      }),
      ensureEspeak()
    ])
      .then(([cfg, sess]) => {
        piperConfig = cfg;
        piperSession = sess;
        piperState = "ready";
        lastError = null;
        return true;
      })
      .catch((err) => {
        piperState = "error";
        lastError = err && err.message ? err.message : String(err);
        piperSession = null;
        return false;
      });

    return piperPromise;
  }

  function trimSilence(pcm, sampleRate) {
    const len = pcm.length;
    if (!len) return pcm;
    const thresh = 0.0035;
    let start = 0;
    while (start < len && Math.abs(pcm[start]) < thresh) start++;
    let end = len - 1;
    while (end > start && Math.abs(pcm[end]) < thresh) end--;
    const pad = Math.min(Math.round(sampleRate * 0.02), start);
    const tail = Math.min(Math.round(sampleRate * 0.03), len - 1 - end);
    const s0 = Math.max(0, start - pad);
    const s1 = Math.min(len, end + 1 + tail);
    const out = pcm.slice(s0, s1);
    let peak = 0;
    for (let i = 0; i < out.length; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.01) {
      const gain = Math.max(0.65, Math.min(1.85, 0.86 / peak));
      if (Math.abs(gain - 1) > 0.03) {
        for (let i = 0; i < out.length; i++) out[i] = Math.max(-0.98, Math.min(0.98, out[i] * gain));
      }
    }
    const fade = Math.min(Math.round(sampleRate * 0.006), Math.floor(out.length / 4));
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      out[i] *= k;
      out[out.length - 1 - i] *= k;
    }
    return out;
  }

  async function synthesizeChunkPcm(text, lengthScale) {
    const ok = await ensurePiper();
    if (!ok || !piperSession || !SD.G2P) return null;
    const norm = SD.G2P.normalize(text);
    if (!norm) return null;

    const ls = +lengthScale.toFixed(2);
    const phonTag = (SD.G2P.hasEspeak && SD.G2P.hasEspeak()) ? "e|" : "r|";
    const key = phonTag + norm + "|" + ls;
    if (uttCache.has(key)) return uttCache.get(key);

    const idMap = (piperConfig && piperConfig.phoneme_id_map) || SD.G2P.DEFAULT_ID_MAP;
    const ids = SD.G2P.toIds(norm, idMap);
    if (ids.length < 3) return null;

    const ort = window.ort;
    const bigIds = new BigInt64Array(ids.length);
    for (let i = 0; i < ids.length; i++) bigIds[i] = BigInt(ids[i]);

    const inf = (piperConfig && piperConfig.inference) || {};
    const noiseScale = inf.noise_scale != null ? inf.noise_scale : 0.667;
    const noiseW = inf.noise_w != null ? inf.noise_w : 0.8;

    const feeds = {
      input: new ort.Tensor("int64", bigIds, [1, ids.length]),
      input_lengths: new ort.Tensor("int64", new BigInt64Array([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor("float32", new Float32Array([noiseScale, ls, noiseW]), [3])
    };
    if (piperSession.inputNames && piperSession.inputNames.indexOf("sid") >= 0) {
      feeds.sid = new ort.Tensor("int64", new BigInt64Array([0n]), [1]);
    }

    const res = await piperSession.run(feeds);
    const outName = (piperSession.outputNames && piperSession.outputNames[0]) || "output";
    const outTensor = res[outName];
    if (!outTensor || !outTensor.data) return null;

    const sr = (piperConfig && piperConfig.audio && piperConfig.audio.sample_rate) || 22050;
    const pcm = trimSilence(new Float32Array(outTensor.data), sr);
    setCacheLru(uttCache, key, pcm, MAX_UTT_CACHE);
    return pcm;
  }

  function pcmToBuffer(ctx, pcm) {
    const sr = (piperConfig && piperConfig.audio && piperConfig.audio.sample_rate) || 22050;
    const buf = ctx.createBuffer(1, pcm.length, sr);
    buf.getChannelData(0).set(pcm);
    return buf;
  }

  async function synthesize(text, opts) {
    opts = opts || {};
    const ctx = getAudioCtx();
    if (!ctx) return null;
    const rate = +opts.rate || +settings().speechRate || 0.93;
    const lengthScale = Math.max(0.72, Math.min(1.38, 1.0 / Math.max(0.65, rate)));
    const pcm = await synthesizeChunkPcm(text, lengthScale);
    if (!pcm || !pcm.length) return null;
    return pcmToBuffer(ctx, pcm);
  }

  function splitClauses(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const parts = clean.match(/[^.!?;]+[.!?;]*\s*/g) || [clean];
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i].trim();
      if (p) out.push(p);
    }
    return out;
  }

  function browserSpeakSingle(text, opts, token) {
    return new Promise((resolve) => {
      if (token !== activeToken || typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve(false);
        return;
      }
      try {
        const u = new SpeechSynthesisUtterance(String(text));
        const v = SD.A && SD.A.voice ? SD.A.voice() : null;
        if (v) { u.voice = v; u.lang = v.lang || "en-US"; } else u.lang = "en-US";
        const baseRate = +opts.rate || +settings().speechRate || 0.93;
        const g = normGender(opts.gender || "narrator");
        u.rate = Math.max(0.65, Math.min(1.5, baseRate));
        u.pitch = g === "boy" ? 0.92 : g === "girl" ? 1.08 : 1.0;

        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(stuckTimer);
          stuckTimer = null;
          if (token === activeToken) activeSpeaking = false;
          resolve(true);
        };
        const guardMs = Math.max(4500, Math.min(25000, Math.round((String(text).length * 95) / (u.rate || 0.93)) + 2500));
        clearTimeout(stuckTimer);
        stuckTimer = setTimeout(() => {
          try { window.speechSynthesis.cancel(); } catch (e) {}
          finish();
        }, guardMs);

        u.onstart = () => { if (token === activeToken && opts.onStart) opts.onStart(); };
        u.onend = u.onerror = finish;
        activeSpeaking = true;
        fallbackUtters.push(u);
        window.speechSynthesis.speak(u);
      } catch (e) {
        if (token === activeToken) activeSpeaking = false;
        resolve(false);
      }
    });
  }

  function genderPlaybackNuance(gender) {
    if (!gender) return 1.0;
    const g = normGender(gender);
    if (g === "boy") return 0.92;
    if (g === "girl") return 1.06;
    return 1.0;
  }

  /**
   * Speak text or array of parts ({pause: ms} | string) using local Piper ONNX WASM when ready,
   * automatically falling back to browser speechSynthesis during first-time load or if unavailable.
   */
  function speak(textOrParts, opts) {
    opts = opts || {};
    const parts = Array.isArray(textOrParts) ? textOrParts : [textOrParts];
    if (!parts.length) return 0;

    let myToken;
    if (opts._keepToken) {
      myToken = opts._keepToken;
    } else {
      myToken = ++activeToken;
      stopCurrentPlayback();
      activeToken = myToken;
    }

    const baseRate = +opts.rate || +settings().speechRate || 0.93;
    const lengthScale = Math.max(0.72, Math.min(1.38, 1.0 / Math.max(0.65, baseRate)));
    const pitchRate = genderPlaybackNuance(opts.gender);
    const ctx = getAudioCtx();
    const canPiper = !!(ctx && window.ort && SD.G2P && piperState !== "error");

    // Kick off background Piper load on first call; use instant speechSynthesis if not ready yet
    if (canPiper && piperState !== "ready" && !opts.waitForPiper) {
      ensurePiper();
    }

    activeSpeaking = true;

    (async () => {
      try {
        if (!manifest) {
          await Promise.race([loadManifest(), new Promise((r) => setTimeout(r, 120))]);
        }
        if (canPiper && opts.waitForPiper && piperState !== "ready") {
          await ensurePiper();
        }
        const usePiper = canPiper && piperState === "ready" && piperSession;
        const clipRate = opts.rate ? Math.max(0.85, Math.min(1.2, +opts.rate)) : 1;

        for (let i = 0; i < parts.length; i++) {
          if (myToken !== activeToken) return;
          const p = parts[i];
          if (p && typeof p === "object") {
            const ms = +p.pause || 300;
            await new Promise((r) => setTimeout(r, ms));
            continue;
          }
          if (!p) continue;
          if (opts.onPart) { try { opts.onPart(i); } catch (e) {} }

          const str = String(p);
          const match = !opts.noClipMatch ? findPhrase(str, opts.gender) : null;
          if (match && match.path) {
            let clipPlayed = false;
            if (ctx && ctx.state === "running" && typeof fetch === "function") {
              try {
                const buf = await loadClipBuffer(match.path, ctx);
                if (myToken !== activeToken) return;
                clipPlayed = await playAudioBuffer(ctx, buf, {
                  playbackRate: clipRate,
                  volume: opts.volume,
                  onStart: i === 0 ? opts.onStart : null
                }, myToken);
              } catch (e) {
                clipPlayed = false;
              }
            }
            if (!clipPlayed && myToken === activeToken) {
              clipPlayed = await playHtmlAudio(match.path, {
                playbackRate: clipRate,
                volume: opts.volume,
                onStart: i === 0 ? opts.onStart : null
              }, myToken);
            }
            if (clipPlayed) continue;
          }

          if (usePiper) {
            const clauses = splitClauses(str);
            for (let c = 0; c < clauses.length; c++) {
              if (myToken !== activeToken) return;
              const pcm = await synthesizeChunkPcm(clauses[c], lengthScale);
              if (myToken !== activeToken) return;
              if (pcm && pcm.length) {
                const buf = pcmToBuffer(ctx, pcm);
                await playAudioBuffer(ctx, buf, {
                  playbackRate: pitchRate,
                  volume: opts.volume,
                  onStart: c === 0 ? opts.onStart : null
                }, myToken);
              } else {
                await browserSpeakSingle(clauses[c], opts, myToken);
              }
            }
          } else {
            await browserSpeakSingle(str, opts, myToken);
          }
        }
      } finally {
        if (myToken === activeToken) {
          activeSpeaking = false;
          if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
          if (opts.onEnd) { try { opts.onEnd(); } catch (e) {} }
        }
      }
    })();

    return myToken;
  }

  function isSpeaking() {
    let syn = false;
    try {
      syn = typeof window !== "undefined" && "speechSynthesis" in window &&
        window.speechSynthesis.speaking && !window.speechSynthesis.paused;
    } catch (e) {}
    return !!(activeSpeaking || activeSource || activeAudioEl || syn);
  }

  function warmup() {
    loadManifest();
    return ensurePiper();
  }

  function ready() {
    return ensurePiper();
  }

  function status() {
    return {
      piperState,
      modelUrl: MODEL_URL,
      sampleRate: (piperConfig && piperConfig.audio && piperConfig.audio.sample_rate) || null,
      espeakReady: !!(SD.G2P && SD.G2P.hasEspeak && SD.G2P.hasEspeak()),
      ortLoaded: !!(typeof window !== "undefined" && window.ort),
      g2pLoaded: !!SD.G2P,
      manifestLoaded: !!manifest,
      phraseCount: phraseIndex.size,
      cachedClips: clipCache.size,
      cachedUtterances: uttCache.size,
      espeakError,
      lastError
    };
  }

  loadManifest();

  SD.TTS = {
    playClip,
    findPhrase,
    speak,
    synthesize,
    stop,
    isSpeaking,
    ready,
    warmup,
    status
  };
})(window.SD = window.SD || {});
