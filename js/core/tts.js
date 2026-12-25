/* Snow Day: recorded voice clips, with the browser's own voice as the fallback.
 * Pre-recorded MP3 clips (assets/audio/voices/) cover common lines, emotes and reactions; anything without a clip
 * is read by speechSynthesis. No voice model runs on the device: it froze the game on Chromebooks.
 *
 * Exports SD.TTS:
 *   playClip(clipKey, gender?, fallbackText?, opts?) -> Promise<boolean>
 *   findPhrase(text, gender?)                         -> {key,path,text}|null
 *   speak(textOrParts, opts?)                         -> token (number)
 *   stop()                                            -> void
 *   isSpeaking()                                      -> boolean
 *   status()                                          -> object
 *   wake()                                            -> void (SD.A.wake calls it: a clip the system paused goes on)
 */
(function (SD) {
  "use strict";

  const MANIFEST_URL = "assets/audio/voices/manifest.json";
  const Q_INDEX_URL = "assets/audio/q/index.json";

  let manifest = null;
  let manifestPromise = null;
  let phraseIndex = new Map(); // normPhrase -> clipKey
  let qIndex = null;
  let qIndexPromise = null;
  let qPhraseIndex = new Map(); // normPhrase -> assets/audio/q/<file>

  const clipCache = new Map(); // path -> AudioBuffer
  const MAX_CLIP_CACHE = 160;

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
    if (s === "grownup" || s === "adult" || s === "npc_grownup") return "npc_grownup";
    if (s === "santa" || s === "npc_santa") return "npc_santa";
    if (s.indexOf("npc_") === 0) return s;
    return "girl";
  }

  function getAudioCtx() {
    const A = SD.A;
    if (!A || !A.ctx) return null;
    if (A.ctx.state !== "running") A.wake();
    return A.ctx;
  }

  /** A phone call or lock screen pauses an <audio> clip and it never ends by itself: play on. */
  function wake() {
    const el = activeAudioEl;
    if (!el || !el.paused || el.ended || !el.currentTime) return;     // not started yet: its own play() is still under way
    try { const p = el.play(); if (p && typeof p.catch === "function") p.catch(() => {}); } catch (e) {}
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

  function loadQIndex() {
    if (qIndex) return Promise.resolve(qIndex);
    if (qIndexPromise) return qIndexPromise;
    if (typeof fetch !== "function") return Promise.resolve(null);
    qIndexPromise = fetch(Q_INDEX_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.phrases && typeof data.phrases === "object") {
          qIndex = data;
          const next = new Map();
          Object.keys(data.phrases).forEach((k) => {
            const fn = data.phrases[k];
            if (k && typeof fn === "string" && /^[a-z0-9_-]+\.mp3$/i.test(fn)) {
              next.set(k, "assets/audio/q/" + fn);
            }
          });
          qPhraseIndex = next;
        }
        return qIndex;
      })
      .catch(() => null);
    return qIndexPromise;
  }

  function findPhrase(text, gender) {
    const np = normPhrase(text);
    if (!np) return null;
    if (manifest && phraseIndex.size) {
      const key = phraseIndex.get(np);
      if (key) {
        const entry = resolveClipEntry(key, gender);
        if (entry && entry.path) return { key, path: entry.path, text: entry.text || String(text || "") };
      }
    }
    if (qPhraseIndex.size) {
      const qPath = qPhraseIndex.get(np);
      if (qPath) return { key: "q:" + qPath.slice("assets/audio/q/".length), path: qPath, text: String(text || "") };
    }
    return null;
  }

  function resolveClipEntry(clipKey, gender) {
    const raw = String(clipKey || "").trim();
    if (!raw) return null;
    const g = normGender(gender);

    // Check loaded manifest first (exact key or normalized key)
    const clean = raw.replace(/^assets\/audio\/voices\//, "");
    const candidates = [raw];
    const colonPref = clean.match(/^(emotes?|cocoa|snowball|narrator|ui|town|games|npc)_(.+)$/i);
    if (colonPref) {
      const catNorm = colonPref[1].toLowerCase().replace(/s$/, "");
      candidates.push(catNorm + ":" + colonPref[2]);
    }
    if (!raw.includes(":")) {
      if (raw.includes("/")) candidates.push(raw.replace("/", ":"));
      else {
        candidates.push("emote:" + raw, "narrator:" + raw, "ui:" + raw, "town:" + raw, "games:" + raw, "npc:" + raw, "cocoa:" + raw, "snowball:" + raw);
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
    if (cat === "q" && /^[a-z0-9_-]+\.mp3$/i.test(name)) {
      return { path: "assets/audio/q/" + name, text: "" };
    }
    if (cat === "narrator" || cat === "ui" || cat === "town" || cat === "games" || cat === "npc") {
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
        SD.A.utter(u, () => token === activeToken && !done, finish);
      } catch (e) {
        if (token === activeToken) activeSpeaking = false;
        resolve(false);
      }
    });
  }

  /**
   * Speak text or array of parts ({pause: ms} | string): a recorded clip where one matches, else speechSynthesis.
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

    const ctx = getAudioCtx();
    activeSpeaking = true;

    (async () => {
      try {
        if (!manifest) {
          await Promise.race([loadManifest(), new Promise((r) => setTimeout(r, 120))]);
        }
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
          let match = !opts.noClipMatch ? findPhrase(str, opts.gender) : null;
          if (!match && !opts.noClipMatch && !qIndex) {
            await Promise.race([loadQIndex(), new Promise((r) => setTimeout(r, 150))]);
            if (myToken !== activeToken) return;
            match = findPhrase(str, opts.gender);
          }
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

          await browserSpeakSingle(str, opts, myToken);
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

  function status() {
    return {
      manifestLoaded: !!manifest,
      phraseCount: phraseIndex.size,
      qIndexLoaded: !!qIndex,
      qPhraseCount: qPhraseIndex.size,
      cachedClips: clipCache.size
    };
  }

  loadManifest();

  SD.TTS = {
    playClip,
    findPhrase,
    loadQIndex,
    speak,
    stop,
    isSpeaking,
    status,
    wake
  };
})(window.SD = window.SD || {});
