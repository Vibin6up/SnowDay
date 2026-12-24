/* Snow Day core: Web Speech API voice choice listener + simultaneous keyboard shortcuts (1-9, A-D, R). */
(function (SD) {
  "use strict";
  const U = SD.U || {};
  const $ = U.$ || ((id) => (typeof document !== "undefined" ? document.getElementById(id) : null));

  const ONES = {
    zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
  };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const ORDINALS = {
    first: 1, "1st": 1,
    second: 2, "2nd": 2,
    third: 3, "3rd": 3,
    fourth: 4, "4th": 4,
    fifth: 5, "5th": 5,
    sixth: 6, "6th": 6,
    seventh: 7, "7th": 7,
    eighth: 8, "8th": 8,
    ninth: 9, "9th": 9
  };
  const FRAC_DEN = {
    half: 2, halves: 2,
    third: 3, thirds: 3,
    fourth: 4, fourths: 4, quarter: 4, quarters: 4,
    fifth: 5, fifths: 5,
    sixth: 6, sixths: 6,
    seventh: 7, sevenths: 7,
    eighth: 8, eighths: 8,
    ninth: 9, ninths: 9,
    tenth: 10, tenths: 10,
    eleventh: 11, elevenths: 11,
    twelfth: 12, twelfths: 12
  };
  const LETTERS = { a: 0, b: 1, c: 2, d: 3 };
  const LANE_COLORS = { red: 0, blue: 1, orange: 2, purple: 3 };

  function cleanText(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/,/g, "")
      .replace(/[’']/g, "")
      .replace(/[^\w\s./+-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /** Parse a spoken English number phrase ("zero".."nine hundred ninety nine", plus "thousand") into a number or null. */
  function wordsToInt(phrase) {
    const tokens = cleanText(phrase).split(" ").filter((t) => t && t !== "and");
    if (!tokens.length) return null;
    if (tokens.length === 1 && /^\d+$/.test(tokens[0])) return +tokens[0];
    let total = 0;
    let cur = 0;
    let matched = false;
    for (let i = 0; i < tokens.length; i++) {
      const w = tokens[i];
      if (w in ONES) {
        cur += ONES[w];
        matched = true;
      } else if (w in TENS) {
        cur += TENS[w];
        matched = true;
      } else if (w === "hundred") {
        cur = (cur || 1) * 100;
        matched = true;
      } else if (w === "thousand") {
        total += (cur || 1) * 1000;
        cur = 0;
        matched = true;
      } else {
        return null;
      }
    }
    return matched ? total + cur : null;
  }

  /** Convert spoken numbers and common fractions ("twenty four", "half", "one third") inside text to digits. */
  function normalizeSpokenNumbers(text) {
    let s = cleanText(text);
    if (!s) return "";

    // Standalone "half" / "a half" / "<num> <denom>" fractions
    s = s.replace(/\b(?:a|one)\s+half\b/g, "1/2");
    s = s.replace(/\bhalf\b/g, "1/2");
    s = s.replace(/\ba\s+(third|fourth|quarter|fifth|sixth|eighth|tenth|twelfth)\b/g, (_, d) => "1/" + FRAC_DEN[d]);
    s = s.replace(/\b(\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(halves|half|thirds?|fourths?|quarters?|fifths?|sixths?|sevenths?|eighths?|ninths?|tenths?|elevenths?|twelfths?)\b/g, (_, n, d) => {
      const num = /^\d+$/.test(n) ? +n : ONES[n];
      const den = FRAC_DEN[d];
      return num != null && den ? `${num}/${den}` : _;
    });

    // Multi-word numbers (e.g. "nine hundred ninety nine", "twenty four", "ten")
    const numWord = "(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)";
    const re = new RegExp(`\\b${numWord}(?:(?:\\s+and)?\\s+${numWord})*\\b`, "g");
    s = s.replace(re, (m) => {
      const v = wordsToInt(m);
      return v != null ? String(v) : m;
    });
    return s;
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const al = a.length, bl = b.length;
    if (!al) return bl;
    if (!bl) return al;
    if (Math.abs(al - bl) > 2) return Math.abs(al - bl);
    const prev = new Array(bl + 1);
    const cur = new Array(bl + 1);
    for (let j = 0; j <= bl; j++) prev[j] = j;
    for (let i = 1; i <= al; i++) {
      cur[0] = i;
      for (let j = 1; j <= bl; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= bl; j++) prev[j] = cur[j];
    }
    return prev[bl];
  }

  function escapeReg(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function buildItemVariants(item) {
    const out = new Set();
    const rawList = [item && item.label].concat(Array.isArray(item && item.aliases) ? item.aliases : []);
    rawList.forEach((raw) => {
      if (raw == null || raw === "") return;
      const c = cleanText(raw);
      if (c) out.add(c);
      const n = normalizeSpokenNumbers(raw);
      if (n) out.add(n);
      // Strip leading "$" or trailing "¢" as extra numeric alias when applicable
      const noSym = c.replace(/^\$/, "").replace(/¢$/, "").trim();
      if (noSym && noSym !== c) out.add(noSym);
    });
    return Array.from(out);
  }

  function detectCommand(rawNorm) {
    if (!rawNorm) return null;
    if (/^(?:say again|repeat(?: that| question| it)?|again|pardon|what did you say)$/.test(rawNorm)) return "repeat";
    if (/^(?:choices|options|read choices|read options|what are the choices)$/.test(rawNorm)) return "choices";
    if (/^(?:slower|slow down|read slower)$/.test(rawNorm)) return "slower";
    if (/^(?:faster|speed up|read faster)$/.test(rawNorm)) return "faster";
    if (/^(?:menu|home|exit|quit|go back|leave)$/.test(rawNorm)) return "exit";
    return null;
  }

  /**
   * Parse a speech transcript against voice options & commands.
   * Returns { type:"command", command } | { type:"choice", index, item, via } | null.
   */
  function matchSpeech(transcript, opts) {
    opts = opts || {};
    const items = Array.isArray(opts.items) ? opts.items : [];
    const allowWord = opts.allowWordMatch !== false;
    const rawNorm = cleanText(transcript);
    if (!rawNorm) return null;
    const numNorm = normalizeSpokenNumbers(transcript);

    // Unambiguous multi-word or dedicated commands first (single words "again"/"home" yield to exact answer text if allowWord)
    const cmd = detectCommand(rawNorm);
    if (cmd && !(allowWord && (rawNorm === "again" || rawNorm === "home") && items.some((it) => buildItemVariants(it).includes(rawNorm)))) {
      return { type: "command", command: cmd };
    }

    // 1. Explicit choice prefix ("number 2", "choice 3", "option 4", "choice b", "pick second")
    const prefixNum = /(?:number|choice|option|pick|answer)\s+(\d+|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/.exec(numNorm);
    if (prefixNum) {
      const tok = prefixNum[1];
      const idx1 = /^\d+$/.test(tok) ? +tok : ORDINALS[tok];
      if (idx1 >= 1 && idx1 <= items.length) {
        return { type: "choice", index: idx1 - 1, item: items[idx1 - 1], via: "prefix" };
      }
    }
    const prefixLet = /(?:choice|option|letter|pick|answer)\s+([a-d])\b/.exec(rawNorm);
    if (prefixLet) {
      const idx = LETTERS[prefixLet[1]];
      if (idx != null && idx < items.length) {
        return { type: "choice", index: idx, item: items[idx], via: "letter" };
      }
    }

    // 2. Word / answer / alias match when enabled (so saying "two" picks answer "2", not choice #2)
    if (allowWord && items.length) {
      const candidates = items.map((item, index) => ({ item, index, vars: buildItemVariants(item) }));

      // Exact full match
      for (const c of candidates) {
        if (c.vars.includes(rawNorm) || c.vars.includes(numNorm)) {
          return { type: "choice", index: c.index, item: c.item, via: "word" };
        }
      }

      // Word-boundary containment (e.g. "i think it is 24" or "the answer is glow")
      const boundaryHits = [];
      for (const c of candidates) {
        for (const v of c.vars) {
          if (!v || v.length < 2) continue;
          const re = new RegExp(`(?:^|\\s)${escapeReg(v)}(?:\\s|$)`);
          if (re.test(numNorm) || re.test(rawNorm)) {
            boundaryHits.push({ index: c.index, item: c.item, len: v.length });
            break;
          }
        }
      }
      if (boundaryHits.length === 1) {
        return { type: "choice", index: boundaryHits[0].index, item: boundaryHits[0].item, via: "boundary" };
      }

      // Tiny Levenshtein distance <= 1 for alphabetic words >= 4 chars
      const spokenWords = rawNorm.split(" ").filter((w) => w.length >= 4 && /^[a-z]+$/.test(w));
      if (spokenWords.length) {
        let best = null;
        let tie = false;
        for (const c of candidates) {
          for (const v of c.vars) {
            if (!/^[a-z]{4,}$/.test(v)) continue;
            for (const sw of spokenWords) {
              const d = levenshtein(sw, v);
              if (d <= 1) {
                if (!best || d < best.d) { best = { index: c.index, item: c.item, d }; tie = false; }
                else if (d === best.d && best.index !== c.index) { tie = true; }
              }
            }
          }
        }
        if (best && !tie) return { type: "choice", index: best.index, item: best.item, via: "fuzzy" };
      }
    }

    // 3. Standalone ordinal ("first", "second", "third", "fourth")
    if (rawNorm in ORDINALS) {
      const idx1 = ORDINALS[rawNorm];
      if (idx1 >= 1 && idx1 <= items.length) {
        return { type: "choice", index: idx1 - 1, item: items[idx1 - 1], via: "ordinal" };
      }
    }

    // 4. Bare single digit 1..9 (spoken "1".."9" or "one".."nine")
    if (/^[1-9]$/.test(numNorm)) {
      const idx1 = +numNorm;
      if (idx1 >= 1 && idx1 <= items.length) {
        return { type: "choice", index: idx1 - 1, item: items[idx1 - 1], via: "number" };
      }
    }

    // 5. Standalone letter A..D (when <= 4 items)
    if (items.length <= 4 && rawNorm in LETTERS) {
      const idx = LETTERS[rawNorm];
      if (idx < items.length) {
        return { type: "choice", index: idx, item: items[idx], via: "letter" };
      }
    }

    // 6. Lane colors ("red", "blue", "orange", "purple")
    const words = rawNorm.split(" ");
    for (let i = 0; i < words.length; i++) {
      if (words[i] in LANE_COLORS) {
        const idx = LANE_COLORS[words[i]];
        if (idx < items.length) {
          return { type: "choice", index: idx, item: items[idx], via: "color" };
        }
      }
    }

    return null;
  }

  /* ---------- #voiceBar DOM helpers ---------- */
  function ensureVoiceBar() {
    const bar = $("voiceBar");
    if (!bar) return null;
    if (!bar.querySelector("[data-vb]")) {
      bar.innerHTML =
        '<span class="vb-title" data-vb="title">🎙️ Listening…</span>' +
        '<span class="vb-interim" data-vb="interim"></span>' +
        '<span class="vb-status" data-vb="status"></span>';
    }
    return {
      bar,
      title: bar.querySelector('[data-vb="title"]'),
      interim: bar.querySelector('[data-vb="interim"]'),
      status: bar.querySelector('[data-vb="status"]')
    };
  }

  function updateVoiceBar(titleText, interimText, statusText, show) {
    const ui = ensureVoiceBar();
    if (!ui) return;
    if (ui.title && titleText != null) ui.title.textContent = titleText;
    if (ui.interim && interimText != null) ui.interim.textContent = interimText;
    if (ui.status && statusText != null) ui.status.textContent = statusText;
    if (show === true) {
      ui.bar.hidden = false;
      ui.bar.classList.add("show", "open");
    } else if (show === false) {
      ui.bar.classList.remove("show", "open");
      ui.bar.hidden = true;
    }
  }

  /* ---------- Public API ---------- */
  const Voice = { matchSpeech };
  let active = null;

  Voice.supported = function () {
    return typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  };

  Voice.stop = function () {
    if (!active) {
      updateVoiceBar(null, "", "", false);
      return;
    }
    const s = active;
    active = null;
    s.stopped = true;
    clearTimeout(s.startTimer);
    clearTimeout(s.restartTimer);
    if (typeof s.cancelIdle === "function") try { s.cancelIdle(); } catch (e) {}
    if (typeof window !== "undefined" && s.onKey) window.removeEventListener("keydown", s.onKey, false);
    if (s.rec) {
      try { s.rec.onresult = s.rec.onerror = s.rec.onend = s.rec.onstart = null; s.rec.abort(); } catch (e) { SD.Diag.soft("voice stop", e); }
      s.rec = null;
    }
    updateVoiceBar(null, "", "", false);
  };

  /**
   * Listen for a voice choice, voice command, or keyboard fallback (1-9, A-D, R).
   * opts = { items: [{ label, aliases?, onPick }], allowWordMatch?, prompt?, onCommand?(cmd) }
   * Returns a stop() cleanup function.
   */
  Voice.listenChoices = function (opts) {
    Voice.stop();
    opts = opts || {};
    const items = Array.isArray(opts.items) ? opts.items : [];
    if (!items.length) return () => {};

    const kbHint = `Keyboard 1–${Math.min(9, items.length)} / R`;
    const hasMic = Voice.supported() && !(SD.save && SD.save.settings && SD.save.settings.mic === false);   // mic: the class's switch (D57)
    const s = {
      stopped: false,
      micDenied: false,
      pausedForSpeech: false,
      restarts: 0,
      rec: null,
      cancelIdle: null,
      startTimer: null,
      restartTimer: null,
      onKey: null
    };
    active = s;

    updateVoiceBar(hasMic ? "🎙️ Listening…" : "⌨️ Voice shortcuts", "", hasMic ? "Waiting for speech…" : kbHint, true);

    const triggerItem = (item) => {
      if (s.stopped || active !== s || !item) return;
      const A = SD.A;
      if (A && A.sfx && A.sfx.listenHeard) A.sfx.listenHeard();
      if (SD.Access && SD.Access.cue) SD.Access.cue("🎙️", item.label || "Heard");
      Voice.stop();
      if (typeof item.onPick === "function") item.onPick();
    };

    const runCommand = (cmd) => {
      if (s.stopped || active !== s) return;
      const A = SD.A;
      if (A && A.sfx && A.sfx.listenHeard) A.sfx.listenHeard();
      if (cmd === "exit") {
        Voice.stop();
        if (typeof opts.onCommand === "function") opts.onCommand(cmd);
        return;
      }
      // Pause recognition while TTS responds so mic doesn't hear speaker output
      s.pausedForSpeech = true;
      if (s.rec) {
        try { s.rec.abort(); } catch (e) { SD.Diag.soft("voice stop", e); }
        s.rec = null;
      }
      if (typeof opts.onCommand === "function") opts.onCommand(cmd);
      waitIdleAndStart(false);
    };

    const startMic = () => {
      if (s.stopped || active !== s || s.micDenied) return;
      const A = SD.A;
      if (A && A.sfx && A.sfx.listenStart) A.sfx.listenStart();
      if (!hasMic) {
        updateVoiceBar("⌨️ Voice shortcuts", "", kbHint, true);
        return;
      }
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      let rec;
      try {
        rec = new SR();
        rec.lang = "en-US";
        rec.interimResults = true;
        rec.continuous = true;
        rec.maxAlternatives = 3;
      } catch (e) {
        SD.Diag.soft("voice start", e);
        s.micDenied = true;
        updateVoiceBar("⌨️ Voice shortcuts", "", kbHint, true);
        return;
      }

      s.rec = rec;
      s.pausedForSpeech = false;

      rec.onstart = () => {
        if (s.stopped || active !== s) return;
        updateVoiceBar("🎙️ Listening…", "", "Mic ready", true);
      };

      rec.onresult = (ev) => {
        if (s.stopped || active !== s) return;
        let interim = "";
        for (let r = ev.resultIndex || 0; r < ev.results.length; r++) {
          const res = ev.results[r];
          if (!res || !res.length) continue;
          if (res.isFinal) {
            for (let a = 0; a < res.length; a++) {
              const txt = res[a] && res[a].transcript;
              if (!txt) continue;
              updateVoiceBar("🎙️ Listening…", `"${txt.trim()}"`, "Mic ready", true);
              const m = matchSpeech(txt, opts);
              if (m && m.type === "choice") { triggerItem(m.item); return; }
              if (m && m.type === "command") { runCommand(m.command); return; }
            }
          } else {
            interim += res[0].transcript + " ";
          }
        }
        if (interim.trim()) updateVoiceBar("🎙️ Listening…", `"${interim.trim()}"`, "Mic ready", true);
      };

      rec.onerror = (ev) => {
        if (s.stopped || active !== s) return;
        const err = ev && ev.error;
        if (err === "not-allowed" || err === "service-not-allowed" || err === "audio-capture") {
          s.micDenied = true;
          updateVoiceBar("⌨️ Mic off", "", kbHint, true);
        }
      };

      rec.onend = () => {
        if (s.stopped || active !== s) return;
        if (s.pausedForSpeech || s.micDenied) return;
        if (s.restarts < 3) {
          s.restarts++;
          s.restartTimer = setTimeout(() => startMic(), 250);
        } else {
          updateVoiceBar("⌨️ Voice shortcuts", "", kbHint, true);
        }
      };

      try {
        rec.start();
      } catch (e) {
        SD.Diag.soft("voice start", e);
        s.micDenied = true;
        updateVoiceBar("⌨️ Mic off", "", kbHint, true);
      }
    };

    function waitIdleAndStart(immediateFallback) {
      if (s.stopped || active !== s) return;
      if (typeof s.cancelIdle === "function") { try { s.cancelIdle(); } catch (e) {} s.cancelIdle = null; }
      clearTimeout(s.startTimer);
      const A = SD.A;
      if (A && typeof A.onIdleSpeech === "function") {
        let kicked = false;
        const go = () => {
          if (kicked || s.stopped || active !== s) return;
          kicked = true;
          startMic();
        };
        s.cancelIdle = A.onIdleSpeech(go);
        // If A.isSpeaking exists and returns false, still respect onIdleSpeech or kick shortly
        if (immediateFallback && A.isSpeaking && !A.isSpeaking()) {
          s.startTimer = setTimeout(go, 60);
        }
      } else {
        s.startTimer = setTimeout(startMic, immediateFallback ? 120 : 350);
      }
    }

    s.onKey = (e) => {
      if (s.stopped || active !== s) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tg = e.target;
      if (tg && ((tg.closest && tg.closest("input,textarea,select")) || tg.isContentEditable)) return;
      const cf = $("confirm"), st = $("settings");
      if ((cf && !cf.hidden) || (st && !st.hidden)) return;

      const k = String(e.key || "");
      if (/^[1-9]$/.test(k)) {
        const idx = +k - 1;
        if (idx < items.length) {
          e.preventDefault();
          triggerItem(items[idx]);
        }
        return;
      }
      const low = k.toLowerCase();
      if (items.length <= 4 && low in LETTERS) {
        const idx = LETTERS[low];
        if (idx < items.length) {
          e.preventDefault();
          triggerItem(items[idx]);
        }
        return;
      }
      if (low === "r") {
        e.preventDefault();
        runCommand("repeat");
      }
    };

    if (typeof window !== "undefined") window.addEventListener("keydown", s.onKey, false);
    waitIdleAndStart(true);

    return () => { if (active === s) Voice.stop(); };
  };

  SD.Voice = Voice;
})(window.SD = window.SD || {});
