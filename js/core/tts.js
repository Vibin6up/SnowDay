/* Snow Day: recorded voice clips, with the browser's own voice as the fallback.
 * Pre-recorded MP3 clips (assets/audio/voices/) cover common lines, emotes and reactions; anything without a clip
 * is read by speechSynthesis. No voice model runs on the device: it froze the game on Chromebooks.
 *
 * Exports SD.TTS:
 *   playClip(clipKey, gender?, fallbackText?, opts?) -> Promise<boolean>
 *   playSequence(entries, opts?)                      -> Promise<boolean>
 *   findPhrase(text, gender?)                         -> {key,path,text}|null
 *   resolveStitch(text, gender?)                      -> Array<{key,path,text,pauseAfter}>|null
 *   normPhrase(text)                                  -> string
 *   splitSentences(text)                              -> string[]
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

  function clipUrl(p) {
    if (!p) return p;
    const sp = String(p);
    if (sp.indexOf("?") >= 0) return sp;
    if (sp.indexOf("assets/audio/voices/") === 0 && manifest && manifest.version != null) {
      return sp + "?v=" + encodeURIComponent(String(manifest.version));
    }
    if (sp.indexOf("assets/audio/q/") === 0) {
      const qv = (qIndex && qIndex.version != null) ? qIndex.version : (manifest && manifest.version != null ? manifest.version : null);
      if (qv != null) return sp + "?v=" + encodeURIComponent(String(qv));
    }
    return sp;
  }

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
      .replace(/\u2190\s*\u2192/g, " left and right ")
      .replace(/\u2190/g, " left ")
      .replace(/\u2192/g, " right ")
      .replace(/\s*&\s*/g, " and ")
      .replace(/\s*\+\s*/g, " plus ")
      .replace(/\s*=\s*/g, " equals ")
      .replace(/[^\x20-\x7e]/g, " ")
      .replace(/\s+/g, " ")
      .toLowerCase()
      .trim()
      .replace(/^[.!?,:;"']+/, "")
      .replace(/[.!?,:;"']+$/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function splitSentences(text) {
    const raw = String(text || "")
      .replace(/[\u2019\u2018]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/\u2026/g, "...")
      .replace(/[\u2014\u2013]/g, " ")
      .replace(/[^\x20-\x7e]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!raw) return [];
    const out = [];
    let buf = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      buf += ch;
      if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= raw.length || /\s/.test(raw[i + 1]))) {
        // Avoid splitting decimal numbers like "2.5"
        const prev = i > 0 ? raw[i - 1] : "";
        const next = i + 1 < raw.length ? raw[i + 1] : "";
        if (ch === "." && /\d/.test(prev) && /\d/.test(next)) continue;
        const t = buf.trim();
        if (t) out.push(t);
        buf = "";
      }
    }
    const tail = buf.trim();
    if (tail) out.push(tail);
    return out;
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
    manifestPromise = fetch(MANIFEST_URL, { cache: "no-cache" })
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
    qIndexPromise = fetch(Q_INDEX_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.phrases && typeof data.phrases === "object") {
          qIndex = data;
          const next = new Map();
          Object.keys(data.phrases).forEach((k) => {
            const fn = data.phrases[k];
            if (k && typeof fn === "string" && /^[a-z0-9_-]+\.mp3$/i.test(fn)) {
              const nk = normPhrase(k);
              if (nk) next.set(nk, "assets/audio/q/" + fn);
            }
          });
          qPhraseIndex = next;
        }
        return qIndex;
      })
      .catch(() => null);
    return qIndexPromise;
  }

  function waitReady(timeoutMs) {
    const ms = timeoutMs != null ? +timeoutMs : 1500;
    const tasks = [];
    if (!manifest) tasks.push(loadManifest());
    if (!qIndex) tasks.push(loadQIndex());
    if (!tasks.length) return Promise.resolve(true);
    return Promise.race([
      Promise.all(tasks).then(() => true),
      new Promise((r) => setTimeout(() => r(false), ms))
    ]);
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
    // Single letter/digit fallback works even before manifest.json finishes loading
    if (/^[a-z0-9]$/.test(np)) {
      const codeKey = "ui:code_" + np.toUpperCase();
      return { key: codeKey, path: "assets/audio/voices/ui/code_" + np.toUpperCase() + ".mp3", text: np.toUpperCase() };
    }
    return null;
  }

  /* ---------- Compositional Kokoro Phrase Stitcher ---------- */
  const WORD_GAP_MS = 32;
  const CLAUSE_GAP_MS = 85;
  const ORD_MAP = {
    "1": "first", "1st": "first", "first": "first",
    "2": "second", "2nd": "second", "second": "second",
    "3": "third", "3rd": "third", "third": "third",
    "4": "fourth", "4th": "fourth", "fourth": "fourth",
    "5": "fifth", "5th": "fifth", "fifth": "fifth"
  };
  const DENOM_KEYS = {
    half: "word:half", halves: "word:halves",
    third: "word:third", thirds: "word:thirds",
    fourth: "word:fourth", fourths: "word:fourths",
    fifth: "word:fifth", fifths: "word:fifths",
    sixth: "word:sixth", sixths: "word:sixths",
    eighth: "word:eighth", eighths: "word:eighths",
    ninth: "word:ninth", ninths: "word:ninths",
    tenth: "word:tenth", tenths: "word:tenths",
    twelfth: "word:twelfth", twelfths: "word:twelfths",
    hundredth: "word:hundredth", hundredths: "word:hundredths",
    thousandth: "word:thousandth", thousandths: "word:thousandths"
  };
  const FRAC_BY_NUM = {
    2: ["half", "halves"],
    3: ["third", "thirds"],
    4: ["fourth", "fourths"],
    5: ["fifth", "fifths"],
    6: ["sixth", "sixths"],
    8: ["eighth", "eighths"],
    9: ["ninth", "ninths"],
    10: ["tenth", "tenths"],
    12: ["twelfth", "twelfths"],
    100: ["hundredth", "hundredths"],
    1000: ["thousandth", "thousandths"]
  };
  const SKIP_WORDS_MAP = { "2s": "word:twos", "5s": "word:fives", "10s": "word:tens_pl", "100s": "word:hundreds_pl" };
  const UNIT_WORDS = {
    one: "word:one", ones: "word:ones", ten: "word:ten", tens: "word:tens",
    hundred: "word:hundred", hundreds: "word:hundreds",
    tenth: "word:tenth", tenths: "word:tenths",
    hundredth: "word:hundredth", hundredths: "word:hundredths",
    thousandth: "word:thousandth", thousandths: "word:thousandths",
    inch: "word:inch", inches: "word:inches",
    foot: "word:foot", feet: "word:feet",
    yard: "word:yard", yards: "word:yards",
    mile: "word:mile", miles: "word:miles",
    centimeter: "word:centimeter", centimeters: "word:centimeters",
    meter: "word:meter", meters: "word:meters",
    millimeter: "word:millimeter", millimeters: "word:millimeters",
    kilometer: "word:kilometer", kilometers: "word:kilometers",
    gram: "word:gram", grams: "word:grams",
    kilogram: "word:kilogram", kilograms: "word:kilograms",
    liter: "word:liter", liters: "word:liters",
    milliliter: "word:milliliter", milliliters: "word:milliliters",
    pound: "word:pound", pounds: "word:pounds",
    ounce: "word:ounce", ounces: "word:ounces",
    cup: "word:cup", cups: "word:cups",
    pint: "word:pint", pints: "word:pints",
    quart: "word:quart", quarts: "word:quarts",
    gallon: "word:gallon", gallons: "word:gallons",
    hour: "word:hour", hours: "word:hours",
    minute: "word:minute", minutes: "word:minutes",
    second: "word:second", seconds: "word:seconds",
    day: "word:day", days: "word:days",
    week: "word:week", weeks: "word:weeks",
    month: "word:month", months: "word:months",
    year: "word:year", years: "word:years",
    unit: "word:unit", units: "word:units",
    coin: "word:coin", coins: "word:coins",
    star: "word:star", stars: "word:stars",
    dollar: "word:dollar", dollars: "word:dollars",
    cent: "word:cent", cents: "word:cents",
    group: "word:group", groups: "word:groups",
    kid: "word:kid", kids: "word:kids",
    cookie: "word:cookie", cookies: "word:cookies",
    mitten: "word:mitten", mittens: "word:mittens",
    snowball: "word:snowball", snowballs: "word:snowballs",
    snowflake: "word:snowflake", snowflakes: "word:snowflakes",
    sticker: "word:sticker", stickers: "word:stickers",
    marble: "word:marble", marbles: "word:marbles",
    book: "word:book", books: "word:books",
    pencil: "word:pencil", pencils: "word:pencils",
    apple: "word:apple", apples: "word:apples",
    flower: "word:flower", flowers: "word:flowers",
    button: "word:button", buttons: "word:buttons",
    card: "word:card", cards: "word:cards",
    octagon: "word:octagon", heptagon: "word:heptagon", decagon: "word:decagon",
    parallelogram: "word:parallelogram", cylinder: "word:cylinder",
    cone: "word:cone", sphere: "word:sphere", cube: "word:cube",
    pyramid: "word:pyramid", prism: "word:prism"
  };

  function getClipRef(key, gender, fallbackText, pauseAfter) {
    if (!manifest || !manifest.clips || !manifest.clips[key]) return null;
    const entry = resolveClipEntry(key, gender);
    if (!entry || !entry.path) return null;
    return {
      key,
      path: entry.path,
      text: entry.text || fallbackText || "",
      pauseAfter: pauseAfter != null ? pauseAfter : WORD_GAP_MS
    };
  }

  function withPause(segs, pauseAfter) {
    if (!segs || !segs.length) return segs;
    const copy = segs.slice();
    copy[copy.length - 1] = Object.assign({}, copy[copy.length - 1], { pauseAfter });
    return copy;
  }

  function resolveNumberClips(n, gender) {
    const val = Math.round(Number(n));
    if (!Number.isFinite(val) || Math.abs(val) > 999999) return null;
    if (val < 0) {
      const m = getClipRef("word:minus", gender, "minus", WORD_GAP_MS);
      const rest = resolveNumberClips(-val, gender);
      return m && rest ? [m].concat(rest) : null;
    }
    if (val <= 100) {
      const c = getClipRef("num:" + val, gender, String(val), WORD_GAP_MS);
      return c ? [c] : null;
    }
    if (val < 1000) {
      const h = Math.floor(val / 100);
      const r = val % 100;
      const hs = resolveNumberClips(h, gender);
      const hw = getClipRef("word:hundred", gender, "hundred", WORD_GAP_MS);
      if (!hs || !hw) return null;
      if (r === 0) return hs.concat([hw]);
      const rs = resolveNumberClips(r, gender);
      return rs ? hs.concat([hw], rs) : null;
    }
    const th = Math.floor(val / 1000);
    const rem = val % 1000;
    const ts = resolveNumberClips(th, gender);
    const tw = getClipRef("word:thousand", gender, "thousand", WORD_GAP_MS);
    if (!ts || !tw) return null;
    if (rem === 0) return ts.concat([tw]);
    const rs = resolveNumberClips(rem, gender);
    return rs ? ts.concat([tw], rs) : null;
  }

  function resolveMoneyOrCount(raw, gender) {
    const s = normPhrase(raw).replace(/(\d),(\d)/g, "$1$2");
    if (!s) return null;
    const exact = findPhrase(s, gender);
    if (exact) return [Object.assign({}, exact, { pauseAfter: WORD_GAP_MS })];

    let m = s.match(/^minus\s+(.+)$/);
    if (m) {
      const mw = getClipRef("word:minus", gender, "minus", WORD_GAP_MS);
      const rest = resolveMoneyOrCount(m[1], gender);
      return mw && rest ? [mw].concat(rest) : null;
    }
    m = s.match(/^plus\s+(.+)$/);
    if (m) {
      const pw = getClipRef("glue:plus", gender, "plus", WORD_GAP_MS);
      const rest = resolveMoneyOrCount(m[1], gender);
      return pw && rest ? [pw].concat(rest) : null;
    }
    // "$7.50" or "7.50"
    m = s.match(/^\$?(\d+)\.(\d{2})$/);
    if (m) {
      const d = parseInt(m[1], 10);
      const c = parseInt(m[2], 10);
      const ds = resolveNumberClips(d, gender);
      const dw = getClipRef(d === 1 ? "word:dollar" : "word:dollars", gender, d === 1 ? "dollar" : "dollars", WORD_GAP_MS);
      if (!ds || !dw) return null;
      if (c === 0) return ds.concat([dw]);
      const aw = getClipRef("word:and", gender, "and", WORD_GAP_MS);
      const cs = resolveNumberClips(c, gender);
      const cw = getClipRef(c === 1 ? "word:cent" : "word:cents", gender, c === 1 ? "cent" : "cents", WORD_GAP_MS);
      return aw && cs && cw ? ds.concat([dw, aw], cs, [cw]) : null;
    }
    // "7 dollars and 50 cents"
    m = s.match(/^(\d+)\s+dollars?\s+and\s+(\d+)\s+cents?$/);
    if (m) {
      const d = parseInt(m[1], 10);
      const c = parseInt(m[2], 10);
      const ds = resolveNumberClips(d, gender);
      const dw = getClipRef(d === 1 ? "word:dollar" : "word:dollars", gender, d === 1 ? "dollar" : "dollars", WORD_GAP_MS);
      const aw = getClipRef("word:and", gender, "and", WORD_GAP_MS);
      const cs = resolveNumberClips(c, gender);
      const cw = getClipRef(c === 1 ? "word:cent" : "word:cents", gender, c === 1 ? "cent" : "cents", WORD_GAP_MS);
      return ds && dw && aw && cs && cw ? ds.concat([dw, aw], cs, [cw]) : null;
    }
    // "30 coins", "1 coin", "3 stars", "15 dollars", "50 cents"
    m = s.match(/^(\d+)\s+(coin|coins|star|stars|dollar|dollars|cent|cents)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      const unit = m[2];
      const ns = resolveNumberClips(n, gender);
      const uw = getClipRef("word:" + unit, gender, unit, WORD_GAP_MS);
      return ns && uw ? ns.concat([uw]) : null;
    }
    // Bare "$20"
    m = s.match(/^\$(\d+)$/);
    if (m) {
      const d = parseInt(m[1], 10);
      const ds = resolveNumberClips(d, gender);
      const dw = getClipRef(d === 1 ? "word:dollar" : "word:dollars", gender, d === 1 ? "dollar" : "dollars", WORD_GAP_MS);
      return ds && dw ? ds.concat([dw]) : null;
    }
    // Bare integer "42"
    if (/^\d+$/.test(s)) {
      return resolveNumberClips(parseInt(s, 10), gender);
    }
    // Decimal number "4.217" or "0.5"
    m = s.match(/^(\d+)\.(\d+)$/);
    if (m) {
      const whole = resolveNumberClips(parseInt(m[1], 10), gender);
      const pt = getClipRef("word:point", gender, "point", WORD_GAP_MS);
      const digits = [];
      for (let i = 0; i < m[2].length; i++) {
        const dc = getClipRef("num:" + m[2][i], gender, m[2][i], WORD_GAP_MS);
        if (!dc) return null;
        digits.push(dc);
      }
      return whole && pt && digits.length ? whole.concat([pt], digits) : null;
    }
    // Clock time "7:00" or "7:05" or "12:30"
    m = s.match(/^(\d{1,2}):(\d{2})$/);
    if (m) {
      const hh = parseInt(m[1], 10);
      const mm = parseInt(m[2], 10);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        const hs = resolveNumberClips(hh, gender);
        if (!hs) return null;
        if (mm === 0) {
          const oc = getClipRef("word:oclock", gender, "o'clock", WORD_GAP_MS);
          return oc ? hs.concat([oc]) : null;
        }
        if (mm < 10) {
          const oh = getClipRef("word:oh", gender, "oh", WORD_GAP_MS);
          const ms = resolveNumberClips(mm, gender);
          return oh && ms ? hs.concat([oh], ms) : null;
        }
        const ms = resolveNumberClips(mm, gender);
        return ms ? hs.concat(ms) : null;
      }
    }
    // Word fraction "3 fourths", "1 half", "2 thirds"
    m = s.match(/^(\d+)\s+(half|halves|third|thirds|fourth|fourths|fifth|fifths|sixth|sixths|eighth|eighths|tenth|tenths|twelfth|twelfths|hundredth|hundredths|thousandth|thousandths)$/);
    if (m) {
      const ns = resolveNumberClips(parseInt(m[1], 10), gender);
      const dw = getClipRef(DENOM_KEYS[m[2]], gender, m[2], WORD_GAP_MS);
      return ns && dw ? ns.concat([dw]) : null;
    }
    // Slash fraction "3/4"
    m = s.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (m) {
      const num = parseInt(m[1], 10);
      const den = parseInt(m[2], 10);
      const pair = FRAC_BY_NUM[den];
      if (pair) {
        const ns = resolveNumberClips(num, gender);
        const dw = getClipRef(DENOM_KEYS[num === 1 ? pair[0] : pair[1]], gender, num === 1 ? pair[0] : pair[1], WORD_GAP_MS);
        return ns && dw ? ns.concat([dw]) : null;
      }
    }
    // Quantity with unit "3 centimeters", "4 tens", "2 hours"
    m = s.match(/^(\d+(?:\.\d+)?)\s+([a-z]+)$/);
    if (m && UNIT_WORDS[m[2]]) {
      const ns = resolveMoneyOrCount(m[1], gender);
      const uw = getClipRef(UNIT_WORDS[m[2]], gender, m[2], WORD_GAP_MS);
      return ns && uw ? ns.concat([uw]) : null;
    }
    return null;
  }

  function resolveMathExpr(raw, gender) {
    let s = normPhrase(raw).replace(/(\d),(\d)/g, "$1$2");
    if (!s) return null;
    // Strip trailing ", in simplest form" or "as a decimal"
    let tail = null;
    let tm = s.match(/^(.+?),?\s+in simplest form$/);
    if (tm) { s = tm[1].trim(); tail = [getClipRef("glue:in_simplest_form", gender, "in simplest form", CLAUSE_GAP_MS)]; if (!tail[0]) return null; }
    else {
      tm = s.match(/^(.+?)\s+as a decimal$/);
      if (tm) { s = tm[1].trim(); tail = [getClipRef("glue:as_a_decimal", gender, "as a decimal", CLAUSE_GAP_MS)]; if (!tail[0]) return null; }
    }
    const direct = resolveMoneyOrCount(s, gender);
    if (direct) return tail ? direct.concat(tail) : direct;

    // Normalize symbols & split around operators/parentheses
    const spaced = s
      .replace(/\s*×\s*/g, " times ")
      .replace(/\s*÷\s*/g, " divided by ")
      .replace(/\s*−\s*/g, " minus ")
      .replace(/\(/g, " open parenthesis ")
      .replace(/\)/g, " close parenthesis ")
      .replace(/,/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const OP_PAT = /(open parenthesis|close parenthesis|divided by|plus|minus|times|of)/;
    const toks = spaced.split(OP_PAT).map((x) => x.trim()).filter(Boolean);
    if (toks.length < 2) return null;
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i];
      if (tk === "open parenthesis") { const c = getClipRef("glue:open_paren", gender, "open parenthesis", WORD_GAP_MS); if (!c) return null; out.push(c); }
      else if (tk === "close parenthesis") { const c = getClipRef("glue:close_paren", gender, "close parenthesis", WORD_GAP_MS); if (!c) return null; out.push(c); }
      else if (tk === "plus") { const c = getClipRef("glue:plus", gender, "plus", WORD_GAP_MS); if (!c) return null; out.push(c); }
      else if (tk === "minus") { const c = getClipRef("glue:minus", gender, "minus", WORD_GAP_MS); if (!c) return null; out.push(c); }
      else if (tk === "times") { const c = getClipRef("glue:times", gender, "times", WORD_GAP_MS); if (!c) return null; out.push(c); }
      else if (tk === "divided by") { const c = getClipRef("glue:divided_by", gender, "divided by", WORD_GAP_MS); if (!c) return null; out.push(c); }
      else if (tk === "of") { const c = getClipRef("word:of", gender, "of", WORD_GAP_MS); if (!c) return null; out.push(c); }
      else {
        const piece = resolveMoneyOrCount(tk, gender) || resolveAtom(tk, gender);
        if (!piece) return null;
        for (let j = 0; j < piece.length; j++) out.push(piece[j]);
      }
    }
    if (tail) for (let j = 0; j < tail.length; j++) out.push(tail[j]);
    return out.length ? out : null;
  }

  function resolveChoiceList(raw, gender) {
    // "Is it A, B, or C?" / "Is it A or B?" / "Is it A, B, C, or D?"
    const m = raw.match(/^is it\s+(.+?)\s+or\s+([^,]+)$/i);
    if (!m) return null;
    const headParts = m[1].split(",").map((x) => x.trim()).filter(Boolean);
    const items = headParts.concat([m[2].trim()]);
    if (items.length < 2 || items.length > 5) return null;
    const isIt = getClipRef("glue:is_it", gender, "Is it", WORD_GAP_MS);
    const orW = getClipRef("word:or", gender, "or", WORD_GAP_MS);
    if (!isIt || !orW) return null;
    const out = [isIt];
    for (let i = 0; i < items.length; i++) {
      if (i === items.length - 1) out.push(orW);
      const a = resolveAtom(items[i], gender) || resolveMathExpr(items[i], gender);
      if (!a) return null;
      const seg = withPause(a, i < items.length - 2 ? 75 : WORD_GAP_MS);
      for (let j = 0; j < seg.length; j++) out.push(seg[j]);
    }
    return withPause(out, CLAUSE_GAP_MS);
  }

  function resolveAtom(raw, gender) {
    const s = normPhrase(raw).replace(/(\d),(\d)/g, "$1$2");
    if (!s) return null;
    const hit = findPhrase(s, gender) || (s.indexOf(" plus ") > 0 ? findPhrase(s.replace(/\s+plus\s+/g, " and "), gender) : null);
    if (hit) return [Object.assign({}, hit, { pauseAfter: WORD_GAP_MS })];
    const mc = resolveMoneyOrCount(s, gender);
    if (mc) return mc;
    if (/^[a-z0-9]$/.test(s)) {
      const cc = getClipRef("ui:code_" + s.toUpperCase(), gender, s.toUpperCase(), WORD_GAP_MS);
      if (cc) return [cc];
    }
    if (UNIT_WORDS[s]) {
      const uw = getClipRef(UNIT_WORDS[s], gender, s, WORD_GAP_MS);
      if (uw) return [uw];
    }
    if (DENOM_KEYS[s]) {
      const dw = getClipRef(DENOM_KEYS[s], gender, s, WORD_GAP_MS);
      if (dw) return [dw];
    }
    return null;
  }

  function joinClips(parts) {
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p) return null;
      if (Array.isArray(p)) {
        for (let j = 0; j < p.length; j++) out.push(p[j]);
      } else {
        out.push(p);
      }
    }
    return out.length ? out : null;
  }

  function resolveClause(raw, gender, depth) {
    if ((depth || 0) > 3) return null;
    const s = normPhrase(raw).replace(/(\d),(\d)/g, "$1$2");
    if (!s) return null;

    // 1. Exact single-clip match
    const exact = findPhrase(s, gender);
    if (exact) return [Object.assign({}, exact, { pauseAfter: CLAUSE_GAP_MS })];
    // Handle "Item A + Item B" labels (normPhrase turns '+' into 'plus', manifest stores 'and')
    if (s.indexOf(" plus ") > 0) {
      const andHit = findPhrase(s.replace(/\s+plus\s+/g, " and "), gender);
      if (andHit) return [Object.assign({}, andHit, { pauseAfter: CLAUSE_GAP_MS })];
    }

    // 2. Money / counts / numbers
    const mc = resolveMoneyOrCount(s, gender);
    if (mc) return withPause(mc, CLAUSE_GAP_MS);

    let m;
    // 3. "<ord> grade"
    m = s.match(/^(\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth)\s+grade$/);
    if (m) {
      const ord = ORD_MAP[m[1]];
      if (ord) {
        const gHit = findPhrase(ord + " grade", gender);
        if (gHit) return [Object.assign({}, gHit, { pauseAfter: CLAUSE_GAP_MS })];
      }
      const num = m[1].replace(/(?:st|nd|rd|th)$/, "");
      const ns = resolveNumberClips(num, gender);
      const gw = getClipRef("word:grade", gender, "grade", CLAUSE_GAP_MS);
      if (ns && gw) return ns.concat([gw]);
    }

    // 4. "You have unlocked <N> of <M> goals, and <K> secret rewards."
    m = s.match(/^you have unlocked\s+(\d+)\s+of\s+(\d+)\s+goals,?\s+and\s+(\d+)\s+secret rewards?$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:you_unlocked", gender, "You unlocked"),
        resolveNumberClips(m[1], gender),
        getClipRef("word:of", gender, "of"),
        resolveNumberClips(m[2], gender),
        getClipRef("word:goals", gender, "goals"),
        getClipRef("word:and", gender, "and"),
        resolveNumberClips(m[3], gender),
        getClipRef("word:secret_rewards", gender, "secret rewards", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }

    // 5. "You need <N> more coins." / "You need <money> more."
    m = s.match(/^you need\s+(.+?)\s+more(?:\s+coins)?$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:you_need", gender, "You need"),
        resolveMoneyOrCount(m[1], gender) || resolveAtom(m[1], gender),
        getClipRef("word:more", gender, "more", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }

    // 6. "You will have <money> left."
    m = s.match(/^you will have\s+(.+?)\s+left$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:you_will_have", gender, "You will have"),
        resolveMoneyOrCount(m[1], gender),
        getClipRef("word:left", gender, "left", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }

    // 7. "Buy <X> for <money>" / "Adopt <X> for <money>"
    m = s.match(/^(buy|adopt)\s+(.+?)\s+for\s+(.+)$/);
    if (m) {
      const verbClip = getClipRef(m[1] === "adopt" ? "glue:adopt" : "glue:buy", gender, m[1]);
      const seq = joinClips([
        verbClip,
        resolveAtom(m[2], gender),
        getClipRef("word:for", gender, "for"),
        resolveMoneyOrCount(m[3], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }

    // 8. "Plus <money>" / "Warm-up bonus, plus <money>"
    m = s.match(/^warm[- ]up bonus,?\s+plus\s+(.+)$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:warmup_bonus_plus", gender, "Warm-up bonus, plus"),
        resolveMoneyOrCount(m[1], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^plus\s+(.+)$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:plus", gender, "Plus"),
        resolveMoneyOrCount(m[1], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }

    // 9. "It costs <money>" / "You keep your <money>" / "Get it right for <money> more" / "Unlock it for <money>"
    m = s.match(/^it costs\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:it_costs", gender, "It costs"), resolveMoneyOrCount(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^you keep your\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:you_keep_your", gender, "You keep your"), resolveMoneyOrCount(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^get it right for\s+(.+?)\s+more$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:get_it_right_for", gender, "Get it right for"),
        resolveMoneyOrCount(m[1], gender),
        getClipRef("word:more", gender, "more", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^unlock it for\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:unlock_it_for", gender, "Unlock it for"), resolveMoneyOrCount(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }

    // 10. Core prefix templates
    const PREFIX_RULES = [
      [/^you got\s+(.+)$/, "glue:you_got", "You got"],
      [/^got\s+(.+)$/, "glue:got", "Got"],
      [/^you adopted\s+(.+)$/, "glue:you_adopted", "You adopted"],
      [/^you unlocked\s+(.+)$/, "glue:you_unlocked", "You unlocked"],
      [/^your name is\s+(.+)$/, "glue:your_name_is", "Your name is"],
      [/^you joined\s+(.+)$/, "glue:you_joined", "You joined"],
      [/^pick a name for your\s+(.+)$/, "glue:pick_name_for_your", "Pick a name for your"],
      [/^pick a spot to swap for\s+(.+)$/, "glue:pick_spot_swap_for", "Pick a spot to swap for"],
      [/^the answer is\s+(.+)$/, "glue:the_answer_is", "The answer is"],
      [/^welcome,?\s+(.+)$/, "glue:welcome", "Welcome"],
      [/^meet\s+(.+)$/, "glue:meet", "Meet"],
      [/^nice\s+(.+)$/, "glue:nice", "Nice"]
    ];
    for (let i = 0; i < PREFIX_RULES.length; i++) {
      const rule = PREFIX_RULES[i];
      m = s.match(rule[0]);
      if (m) {
        const pre = getClipRef(rule[1], gender, rule[2]);
        const body = resolveAtom(m[1], gender);
        if (pre && body) return withPause([pre].concat(body), CLAUSE_GAP_MS);
      }
    }

    // 11. "Get <X> first"
    m = s.match(/^get\s+(.+?)\s+first$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:get", gender, "Get"),
        resolveAtom(m[1], gender),
        getClipRef("glue:first", gender, "first", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }

    // 12. Suffix templates
    const SUFFIX_RULES = [
      [/^(.+)\s+equipped$/, "glue:equipped", "equipped"],
      [/^(.+)\s+placed in your yard$/, "glue:placed_in_yard", "placed in your yard"],
      [/^(.+)\s+placed on your porch$/, "glue:placed_on_porch", "placed on your porch"],
      [/^(.+)\s+placed$/, "glue:placed", "placed"],
      [/^(.+)\s+put away$/, "glue:put_away", "put away"],
      [/^(.+)\s+is following you$/, "glue:is_following_you", "is following you"],
      [/^(.+)\s+snowmobile color$/, "glue:snowmobile_color", "snowmobile color"],
      [/^(.+)\s+is locked$/, "glue:is_locked", "is locked"],
      [/^(.+)\s+is ready for your yard$/, "glue:ready_for_yard", "is ready for your yard"]
    ];
    for (let i = 0; i < SUFFIX_RULES.length; i++) {
      const rule = SUFFIX_RULES[i];
      m = s.match(rule[0]);
      if (m) {
        const body = resolveAtom(m[1], gender);
        const suf = getClipRef(rule[1], gender, rule[2], CLAUSE_GAP_MS);
        if (body && suf) return body.concat([suf]);
      }
    }

    // 13. "<X> needs <Y>" (sled slopes)
    m = s.match(/^(.+?)\s+needs\s+(.+)$/);
    if (m) {
      const left = resolveAtom(m[1], gender);
      const mid = getClipRef("glue:needs", gender, "needs");
      const rightRaw = m[2].replace(/^a\s+/, "");
      const right = resolveAtom(m[2], gender) || resolveAtom(rightRaw, gender);
      if (left && mid && right) return withPause(left.concat([mid], right), CLAUSE_GAP_MS);
    }

    // 14. "<N> cocoa parcels", "Order <N> of <M>", "<N> of <M> right", "Look at your <N> cookies"
    m = s.match(/^(\d+)\s+cocoa parcels?$/);
    if (m) {
      const seq = joinClips([resolveNumberClips(m[1], gender), getClipRef("glue:cocoa_parcels", gender, "cocoa parcels", CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }
    m = s.match(/^order\s+(\d+)\s+of\s+(\d+)$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:order", gender, "Order"),
        resolveNumberClips(m[1], gender),
        getClipRef("word:of", gender, "of"),
        resolveNumberClips(m[2], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^(\d+)\s*(?:\/|(?:out\s+)?of)\s*(\d+)\s+right$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef("word:of", gender, "of"),
        resolveNumberClips(m[2], gender),
        getClipRef("glue:right", gender, "right", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^look at your\s+(\d+)\s+cookies?$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:look_at_your", gender, "Look at your"),
        resolveNumberClips(m[1], gender),
        getClipRef("glue:cookies", gender, "cookies", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }

    // 14b. Greetings & class code rules
    m = s.match(/^hi,?\s+i'm\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:hi_im", gender, "Hi, I'm"), resolveAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^hi,?\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:hi", gender, "Hi"), resolveAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^are you\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:are_you", gender, "Are you"), resolveAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^yes,?\s+i'm\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:yes_im", gender, "Yes, I'm"), resolveAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^class codes never have (a|an)\s+([a-z0-9])$/);
    if (m) {
      const seq = joinClips([
        getClipRef(m[1] === "an" ? "ui:acct_class_never_an" : "ui:acct_class_never_a", gender, "Class codes never have " + m[1]),
        getClipRef("ui:code_" + m[2].toUpperCase(), gender, m[2].toUpperCase(), CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^your code:?\s+([a-z0-9.\s]+)$/);
    if (m) {
      const chars = m[1].toUpperCase().replace(/[^A-Z0-9]/g, "").split("");
      if (chars.length) {
        const prefix = getClipRef("glue:your_code", gender, "Your code:", WORD_GAP_MS);
        const list = chars.map((ch) => getClipRef("ui:code_" + ch, gender, ch, 65));
        const seq = joinClips([prefix].concat(list));
        if (seq) return withPause(seq, CLAUSE_GAP_MS);
      }
    }

    // 14c. Choices prompt: "Is it A, B, or C?"
    const ch = resolveChoiceList(s, gender);
    if (ch) return ch;

    // 14d. K-5 Math dynamic question templates
    m = s.match(/^what is\s+(.+)$/);
    if (m) {
      const expr = resolveMathExpr(m[1], gender);
      if (expr) {
        const seq = joinClips([getClipRef("glue:what_is", gender, "What is"), expr]);
        if (seq) return withPause(seq, CLAUSE_GAP_MS);
      }
    }
    m = s.match(/^is\s+(.+?)\s+less than,?\s+equal to,?\s+or greater than\s+(.+)$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:is", gender, "Is"),
        resolveMoneyOrCount(m[1], gender) || resolveAtom(m[1], gender),
        getClipRef("glue:less_than_eq_greater", gender, "less than, equal to, or greater than"),
        resolveMoneyOrCount(m[2], gender) || resolveAtom(m[2], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^round\s+(.+?)\s+to the nearest\s+(.+)$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:round", gender, "Round"),
        resolveMoneyOrCount(m[1], gender),
        getClipRef("glue:to_the_nearest", gender, "to the nearest"),
        resolveMoneyOrCount(m[2], gender) || resolveAtom(m[2], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^how many\s+(tens|ones|hundreds)\s+are in\s+(\d+)$/);
    if (m) {
      const gKey = m[1] === "tens" ? "glue:how_many_tens_in" : m[1] === "ones" ? "glue:how_many_ones_in" : "glue:how_many_hundreds_in";
      const seq = joinClips([getClipRef(gKey, gender, "How many " + m[1] + " are in"), resolveNumberClips(m[2], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^how many\s+([a-z]+)\s+are in\s+(.+)$/);
    if (m && UNIT_WORDS[m[1]]) {
      const seq = joinClips([
        getClipRef("glue:how_many", gender, "How many"),
        getClipRef(UNIT_WORDS[m[1]], gender, m[1]),
        getClipRef("glue:are_in", gender, "are in"),
        resolveMoneyOrCount(m[2], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^count by\s+(2s|5s|10s|100s)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:count_by", gender, "Count by"), getClipRef(SKIP_WORDS_MAP[m[1]], gender, m[1], CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+)\s+groups?\s+of\s+(\d+)$/);
    if (m) {
      const seq = joinClips([resolveNumberClips(m[1], gender), getClipRef("glue:groups_of", gender, "groups of"), resolveNumberClips(m[2], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^(\d+)\s+([a-z]+)\s+are shared equally by\s+(\d+)\s+kids?\.?\s*how many does each kid get$/);
    if (m) {
      const itemClip = resolveAtom(m[2], gender);
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        itemClip,
        getClipRef("glue:are_shared_equally_by", gender, "are shared equally by"),
        resolveNumberClips(m[3], gender),
        getClipRef("glue:kids_each_get", gender, "kids. How many does each kid get?", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }

    // 14e. Snowman Workshop & mini-game dynamic templates
    m = s.match(/^(\d+)\s+snowballs!?\s+keep going,?\s+or decorate$/);
    if (m) {
      const seq = joinClips([resolveNumberClips(m[1], gender), getClipRef("glue:snowballs_keep_going", gender, "snowballs! Keep going, or decorate.", CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }
    m = s.match(/^you got\s+(\d+)\s+right,?\s+so you get\s+(\d+)\s+decoration picks?$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:you_got", gender, "You got"),
        resolveNumberClips(m[1], gender),
        getClipRef("glue:right_so_you_get", gender, "right, so you get"),
        resolveNumberClips(m[2], gender),
        getClipRef("glue:decoration_picks", gender, "decoration picks", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^you get\s+(\d+)\s+decoration picks?$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:you_get", gender, "You get"),
        resolveNumberClips(m[1], gender),
        getClipRef("glue:decoration_picks", gender, "decoration picks", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^optional goal:?\s+(.+)$/);
    if (m) {
      const body = resolveClause(m[1], gender, (depth || 0) + 1);
      const pre = getClipRef("glue:optional_goal", gender, "Optional goal:");
      if (pre && body) return withPause([pre].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^(\d+)\s+right!?\s+(\d+)\s+picks?$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef("glue:right", gender, "right"),
        resolveNumberClips(m[2], gender),
        getClipRef("glue:picks", gender, "picks", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+)\s+picks\.?\s+let's decorate$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef("glue:picks_lets_decorate", gender, "picks. Let's decorate!", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^meet\s+(.+?)\s*[!.]+\s+you matched the workshop request$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:meet", gender, "Meet"),
        resolveAtom(m[1], gender),
        getClipRef("ui:games_snowman_matched_ws", gender, "You matched the workshop request!", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(.+?)\s*[:!.]+\s+you matched the request$/);
    if (m) {
      const seq = joinClips([
        resolveAtom(m[1], gender),
        getClipRef("ui:games_snowman_matched", gender, "You matched the request!", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^hmm,?\s+i ordered\s+(.+)$/);
    if (m) {
      const body = resolveAtom(m[1], gender) || resolveMoneyOrCount(m[1], gender) || resolveWordFallback(m[1], gender);
      const seq = joinClips([getClipRef("glue:hmm_i_ordered", gender, "Hmm, I ordered"), body]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^order\s+(\d+)\s+of\s+(\d+):?\s+(.+?)\s*[!.]?\s*solve to bake$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:order", gender, "Order"),
        resolveNumberClips(m[1], gender),
        getClipRef("word:of", gender, "of"),
        resolveNumberClips(m[2], gender),
        resolveAtom(m[3], gender),
        getClipRef("ui:games_bakery_solve", gender, "Solve to bake!", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+)x\s+streak!?\s+boxed$/);
    if (m) {
      const seq = joinClips([resolveNumberClips(m[1], gender), getClipRef("glue:streak_boxed", gender, "streak! Boxed!", CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }
    m = s.match(/^the tray is full!?\s+(\d+)\s+is the most$/);
    if (m) {
      const seq = joinClips([
        getClipRef("ui:games_cocoa_tray_full", gender, "The tray is full!"),
        resolveNumberClips(m[1], gender),
        getClipRef("ui:games_cocoa_is_most", gender, "is the most.", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+)\s+right!?\s+bonus round:?\s+(\d+)\s+seconds?$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef("glue:right", gender, "right"),
        getClipRef("glue:bonus_round", gender, "Bonus round:"),
        resolveNumberClips(m[2], gender),
        getClipRef("word:seconds", gender, "seconds", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+)\s+right!?\s+(\d+)\s+bonus seconds?$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef("glue:right", gender, "right"),
        resolveNumberClips(m[2], gender),
        getClipRef("glue:bonus_seconds", gender, "bonus seconds!", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+)\s*\/\s*3\s+right!?\s+new voices unlocked$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef("glue:of_3_right_voices", gender, "of 3 right! New voices unlocked!", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    if (s === "3/3! all 5 voices" || s === "3/3 all 5 voices") {
      const c = getClipRef("ui:games_studio_3_of_3", gender, "3 of 3! All 5 voices!", CLAUSE_GAP_MS);
      if (c) return [c];
    }
    m = s.match(/^not quite[.! ]+\s*the answer is\s+(.+)$/);
    if (m) {
      const ans = resolveAtom(m[1], gender) || resolveMathExpr(m[1], gender) || resolveWordFallback(m[1], gender);
      const seq = joinClips([
        getClipRef("games:fb_not_quite", gender, "Not quite."),
        getClipRef("glue:the_answer_is", gender, "The answer is"),
        ans
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }

    // 14f. ELA structured stem templates
    m = s.match(/^which word starts with the same sound as\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_word_starts_with", gender, "Which word starts with the same sound as"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which word ends with the same sound as\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_word_ends_with", gender, "Which word ends with the same sound as"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which word rhymes with\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_word_rhymes_with", gender, "Which word rhymes with"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^listen:\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:listen", gender, "Listen:"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which two letters make the sound at the start of\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_two_letters_start", gender, "Which two letters make the sound at the start of"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which vowel team finishes the word\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_vowel_team_finishes", gender, "Which vowel team finishes the word"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which letters finish the word\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_letters_finish", gender, "Which letters finish the word"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^what does the word\s+(.+?)\s+mean$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:what_does_word", gender, "What does the word"), resolveWordOrAtom(m[1], gender), getClipRef("glue:mean", gender, "mean?", CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }
    m = s.match(/^what does\s+(.+?)\s+mean$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:what_does", gender, "What does"), resolveWordOrAtom(m[1], gender), getClipRef("glue:mean", gender, "mean?", CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }
    m = s.match(/^what part of speech is the word\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:what_part_of_speech", gender, "What part of speech is the word"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which word means the opposite of\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_word_opposite", gender, "Which word means the opposite of"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which word means almost the same as\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_word_almost_same", gender, "Which word means almost the same as"), resolveWordOrAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which word means\s+(.+)$/);
    if (m) {
      const body = resolveWordFallback(m[1], gender);
      if (body) return withPause([getClipRef("glue:which_word_means", gender, "Which word means")].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^which is the short way to write\s+(.+)$/);
    if (m) {
      const body = resolveWordOrAtom(m[1], gender);
      if (body) return withPause([getClipRef("glue:which_short_way_write", gender, "Which is the short way to write")].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^which prefix means\s+(.+)$/);
    if (m) {
      const body = resolveWordFallback(m[1], gender);
      if (body) return withPause([getClipRef("glue:which_prefix_means", gender, "Which prefix means")].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^which suffix means\s+(.+)$/);
    if (m) {
      const body = resolveWordFallback(m[1], gender);
      if (body) return withPause([getClipRef("glue:which_suffix_means", gender, "Which suffix means")].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^use the word\s+(.+)$/);
    if (m) {
      const body = resolveWordOrAtom(m[1], gender);
      if (body) return withPause([getClipRef("glue:use_the_word", gender, "Use the word")].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^think about its parts:?\s+(.+)$/);
    if (m) {
      const body = resolveWordFallback(m[1], gender);
      if (body) return withPause([getClipRef("glue:think_about_parts", gender, "Think about its parts:")].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^([a-z'-]+)\s+plus what word makes\s+([a-z'-]+)$/);
    if (m) {
      const seq = joinClips([
        resolveWordOrAtom(m[1], gender),
        getClipRef("glue:plus_what_word_makes", gender, "plus what word makes"),
        resolveWordOrAtom(m[2], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which root means\s+(.+)$/);
    if (m) {
      const body = resolveWordFallback(m[1], gender);
      if (body) return withPause([getClipRef("glue:which_root_means", gender, "Which root means")].concat(body), CLAUSE_GAP_MS);
    }
    m = s.match(/^in the word\s+([a-z'-]+),?\s+what does the root\s+([a-z'-]+)\s+mean$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:in_the_word", gender, "In the word"),
        resolveWordOrAtom(m[1], gender),
        getClipRef("glue:what_does_the_root", gender, "what does the root"),
        resolveWordOrAtom(m[2], gender),
        getClipRef("glue:mean", gender, "mean?", CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+(?:,\s*\d+)+)$/);
    if (m) {
      const nums = m[1].split(",").map((x) => x.trim()).filter(Boolean);
      const out = [];
      let ok = nums.length >= 2;
      for (let i = 0; i < nums.length && ok; i++) {
        const ns = resolveMoneyOrCount(nums[i], gender);
        if (!ns) { ok = false; break; }
        const seg = withPause(ns, i < nums.length - 1 ? 80 : CLAUSE_GAP_MS);
        for (let j = 0; j < seg.length; j++) out.push(seg[j]);
      }
      if (ok && out.length) return out;
    }
    m = s.match(/^in the number\s+([0-9.]+),?\s+what is the value of the digit\s+(\d)$/);
    if (m) {
      const seq = joinClips([
        getClipRef("glue:in_the_number", gender, "In the number"),
        resolveMoneyOrCount(m[1], gender),
        getClipRef("glue:what_value_of_digit", gender, "what is the value of the digit"),
        resolveNumberClips(m[2], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^(\d+)\s+(rows|columns)\s+of\s+(\d+)$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef(m[2] === "rows" ? "glue:rows_of" : "glue:columns_of", gender, m[2] + " of"),
        resolveNumberClips(m[3], gender)
      ]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^(\d+)\s+(tens?|ones?)\s+and\s+(\d+)\s+(ones?)$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef(UNIT_WORDS[m[2]], gender, m[2]),
        getClipRef("word:and", gender, "and"),
        resolveNumberClips(m[3], gender),
        getClipRef(UNIT_WORDS[m[4]], gender, m[4], CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^(\d+)\s+(hundreds?),?\s+(\d+)\s+(tens?),?\s+and\s+(\d+)\s+(ones?)$/);
    if (m) {
      const seq = joinClips([
        resolveNumberClips(m[1], gender),
        getClipRef(UNIT_WORDS[m[2]], gender, m[2]),
        resolveNumberClips(m[3], gender),
        getClipRef(UNIT_WORDS[m[4]], gender, m[4]),
        getClipRef("word:and", gender, "and"),
        resolveNumberClips(m[5], gender),
        getClipRef(UNIT_WORDS[m[6]], gender, m[6], CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^which one is\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_one_is", gender, "Which one is"), resolveAtom(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which picture shows\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_picture_shows", gender, "Which picture shows"), resolveMoneyOrCount(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which fraction is equal to\s+(.+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_fraction_equal_to", gender, "Which fraction is equal to"), resolveMoneyOrCount(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^(.+?)\s+is equal to how many\s+([a-z]+)$/);
    if (m && DENOM_KEYS[m[2]]) {
      const seq = joinClips([
        resolveMoneyOrCount(m[1], gender),
        getClipRef("glue:is_equal_to_how_many", gender, "is equal to how many"),
        getClipRef(DENOM_KEYS[m[2]], gender, m[2], CLAUSE_GAP_MS)
      ]);
      if (seq) return seq;
    }
    m = s.match(/^which number is a factor of\s+(\d+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_num_factor_of", gender, "Which number is a factor of"), resolveNumberClips(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^which number is a multiple of\s+(\d+)$/);
    if (m) {
      const seq = joinClips([getClipRef("glue:which_num_multiple_of", gender, "Which number is a multiple of"), resolveNumberClips(m[1], gender)]);
      if (seq) return withPause(seq, CLAUSE_GAP_MS);
    }
    m = s.match(/^what is the area of the rectangle in square\s+([a-z]+)$/);
    if (m && UNIT_WORDS[m[1]]) {
      const seq = joinClips([getClipRef("glue:area_rect_sq", gender, "What is the area of the rectangle in square"), getClipRef(UNIT_WORDS[m[1]], gender, m[1], CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }
    m = s.match(/^what is the volume of the box in cubic\s+([a-z]+)$/);
    if (m && UNIT_WORDS[m[1]]) {
      const seq = joinClips([getClipRef("glue:vol_box_cu", gender, "What is the volume of the box in cubic"), getClipRef(UNIT_WORDS[m[1]], gender, m[1], CLAUSE_GAP_MS)]);
      if (seq) return seq;
    }

    // 15. Comma-separated sub-clauses like "You got X, Y" or "Red Cardinal. ..."
    const commaIdx = raw.indexOf(", ");
    if (commaIdx > 0 && commaIdx < raw.length - 2) {
      const left = raw.slice(0, commaIdx);
      const right = raw.slice(commaIdx + 2);
      const lp = resolveClause(left, gender, (depth || 0) + 1);
      const rp = resolveClause(right, gender, (depth || 0) + 1);
      if (lp && rp) return withPause(lp, WORD_GAP_MS).concat(rp);
    }

    // 16. Universal word-level Kokoro fallback (ONLY succeeds when 100% of tokens have a pre-recorded Kokoro clip)
    if ((depth || 0) === 0) {
      const wf = resolveWordFallback(raw, gender);
      if (wf && wf.length) return withPause(wf, CLAUSE_GAP_MS);
    }

    return null;
  }

  function resolveWordOrAtom(raw, gender) {
    const a = resolveAtom(raw, gender);
    if (a) return a;
    const s = normPhrase(raw);
    if (!s) return null;
    const vk = "vocab:" + s.replace(/[^a-z0-9_'-]/g, "_");
    const vc = getClipRef(vk, gender, s, WORD_GAP_MS);
    if (vc) return [vc];
    return resolveWordFallback(raw, gender);
  }

  function resolveWordFallback(raw, gender) {
    const cleaned = String(raw || "")
      .replace(/[\u2019\u2018]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/\u2026/g, "...")
      .replace(/[\u2014\u2013]/g, " ")
      .replace(/(\d),(\d)/g, "$1$2")
      .replace(/\s*\+\s*/g, " plus ")
      .replace(/\s*&\s*/g, " and ")
      .replace(/\s*=\s*/g, " equals ")
      .replace(/[^\x20-\x7e]/g, " ")
      .trim();
    if (!cleaned) return null;
    const tokens = cleaned.match(/\$?\d+(?:\.\d+)?|[A-Za-z]+(?:'[A-Za-z]+)?(?:-[A-Za-z]+)?|[,.;:!?]/g);
    if (!tokens || !tokens.length) return null;
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (/^[,.;:!?]$/.test(tok)) {
        if (out.length) out[out.length - 1] = Object.assign({}, out[out.length - 1], { pauseAfter: tok === "," || tok === ";" || tok === ":" ? 75 : 130 });
        continue;
      }
      const low = tok.toLowerCase().replace(/^'+|'+$/g, "");
      if (!low) continue;
      let piece = null;
      if (/^\$?\d/.test(low)) piece = resolveMoneyOrCount(low, gender);
      if (!piece) {
        const hit = findPhrase(low, gender);
        if (hit) piece = [Object.assign({}, hit, { pauseAfter: 18 })];
      }
      if (!piece && UNIT_WORDS[low]) {
        const uw = getClipRef(UNIT_WORDS[low], gender, low, 18);
        if (uw) piece = [uw];
      }
      if (!piece && DENOM_KEYS[low]) {
        const dw = getClipRef(DENOM_KEYS[low], gender, low, 18);
        if (dw) piece = [dw];
      }
      if (!piece) {
        const vk = "vocab:" + low.replace(/[^a-z0-9_'-]/g, "_");
        const vc = getClipRef(vk, gender, low, 18);
        if (vc) piece = [vc];
      }
      if (!piece && /^[a-z]$/.test(low)) {
        const cc = getClipRef("ui:code_" + low.toUpperCase(), gender, low.toUpperCase(), 18);
        if (cc) piece = [cc];
      }
      // Handle possessive "'s" / hyphenated words gracefully
      if (!piece && low.endsWith("'s") && low.length > 2) {
        const base = low.slice(0, -2);
        const bp = resolveWordFallback(base, gender);
        if (bp) piece = bp;
      }
      if (!piece && low.indexOf("-") > 0) {
        const parts = low.split("-").filter(Boolean);
        const sub = [];
        let ok = parts.length > 1;
        for (let j = 0; j < parts.length && ok; j++) {
          const sp = resolveWordFallback(parts[j], gender);
          if (!sp) ok = false;
          else for (let k = 0; k < sp.length; k++) sub.push(sp[k]);
        }
        if (ok && sub.length) piece = sub;
      }
      if (!piece) return null;
      for (let j = 0; j < piece.length; j++) out.push(piece[j]);
    }
    return out.length ? out : null;
  }

  /**
   * Decompose a static or dynamic UI phrase into chained pre-recorded Kokoro MP3 segments.
   * Returns null unless EVERY piece resolves to a valid pre-recorded MP3 clip.
   */
  function resolveStitch(text, gender) {
    if (!manifest || !manifest.clips) return null;
    const raw = String(text || "").trim();
    if (!raw) return null;

    // Fast path: whole phrase exact match
    const whole = findPhrase(raw, gender);
    if (whole) return [Object.assign({}, whole, { pauseAfter: 0 })];

    // Single-clause stitch
    const single = resolveClause(raw, gender, 0);
    if (single) return single;

    // Multi-sentence split & stitch (e.g. "<item>. <blurb>", "You got <X>! <speed>", "<X> put away. You still have it!")
    const sents = splitSentences(raw);
    if (sents.length > 1) {
      const combined = [];
      for (let i = 0; i < sents.length; i++) {
        const seg = resolveClause(sents[i], gender, 0);
        if (!seg || !seg.length) return null;
        for (let j = 0; j < seg.length; j++) combined.push(seg[j]);
      }
      return combined.length ? combined : null;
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
    if (cat === "narrator" || cat === "ui" || cat === "town" || cat === "games" || cat === "npc" || cat === "num" || cat === "word" || cat === "glue" || cat === "item" || cat === "vocab") {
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
      const el = new Audio(clipUrl(path));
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
    const res = await fetch(clipUrl(path));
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
  loadQIndex();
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

    if (myToken === activeToken && textForFallback && !opts.noFallback && (opts.allowSynth || !manifest) && !htmlState.blocked) {
      speak(textForFallback, Object.assign({}, opts, { gender: gender || opts.gender, _keepToken: myToken }));
      return false;
    }
    if (myToken === activeToken) {
      if (opts.onDone) opts.onDone();
      if (opts.onEnd) opts.onEnd();
    }
    return false;
  }

  /**
   * Play a chained sequence of pre-recorded Kokoro MP3 segments back-to-back with natural ~45-95ms gaps.
   * Honors activeToken cancellation, AudioBuffer decoding with HTMLAudio fallback, and never hits speechSynthesis.
   */
  async function playSequence(entries, opts) {
    opts = opts || {};
    const list = Array.isArray(entries) ? entries.filter((e) => e && e.path) : [];
    if (!list.length) {
      if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
      if (opts.onEnd) { try { opts.onEnd(); } catch (e) {} }
      return false;
    }

    const keepTok = !!opts._keepToken && opts._token != null;
    const myToken = keepTok ? opts._token : ++activeToken;
    if (!keepTok) {
      stopCurrentPlayback();
      activeToken = myToken;
    }

    const ctx = getAudioCtx();
    const rate = opts.rate ? Math.max(0.85, Math.min(1.2, +opts.rate)) : 1;
    let playedAny = false;
    let started = false;
    activeSpeaking = true;

    try {
      for (let i = 0; i < list.length; i++) {
        if (myToken !== activeToken) return false;
        const item = list[i];
        let ok = false;
        const onSegStart = !started ? () => { started = true; if (opts.onStart) { try { opts.onStart(); } catch (e) {} } } : null;
        if (ctx && ctx.state === "running" && typeof fetch === "function") {
          try {
            const buf = await loadClipBuffer(item.path, ctx);
            if (myToken !== activeToken) return false;
            ok = await playAudioBuffer(ctx, buf, {
              playbackRate: rate,
              volume: opts.volume,
              onStart: onSegStart
            }, myToken);
          } catch (e) {
            ok = false;
          }
        }
        if (!ok && myToken === activeToken) {
          ok = await playHtmlAudio(item.path, {
            playbackRate: rate,
            volume: opts.volume,
            onStart: onSegStart
          }, myToken);
        }
        if (!ok) {
          // If an early clip fails to decode/play, abort sequence so caller can handle cleanly
          if (myToken === activeToken) activeSpeaking = false;
          return false;
        }
        playedAny = true;
        if (i < list.length - 1 && myToken === activeToken) {
          const gap = item.pauseAfter != null ? +item.pauseAfter : WORD_GAP_MS;
          if (gap > 0) {
            activeSpeaking = true;
            await new Promise((r) => setTimeout(r, gap));
          }
        }
      }
    } finally {
      if (myToken === activeToken) {
        activeSpeaking = false;
        if (opts.onDone && !opts._suppressDone) { try { opts.onDone(); } catch (e) {} }
        if (opts.onEnd && !opts._suppressDone) { try { opts.onEnd(); } catch (e) {} }
      }
    }
    return playedAny;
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
          await waitReady(1500);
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
          let seq = !opts.noClipMatch ? resolveStitch(str, opts.gender) : null;
          if (!seq && !opts.noClipMatch && !qIndex) {
            await Promise.race([loadQIndex(), new Promise((r) => setTimeout(r, 150))]);
            if (myToken !== activeToken) return;
            seq = resolveStitch(str, opts.gender);
          }
          if (seq && seq.length) {
            const seqOk = await playSequence(seq, {
              rate: clipRate,
              volume: opts.volume,
              onStart: i === 0 ? opts.onStart : null,
              _keepToken: true,
              _token: myToken,
              _suppressDone: true
            });
            if (myToken !== activeToken) return;
            if (seqOk) continue;
          }

          if (opts.noFallback || (!opts.allowSynth && manifest)) continue;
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
  loadQIndex();

  SD.TTS = {
    playClip,
    playSequence,
    findPhrase,
    resolveStitch,
    normPhrase,
    splitSentences,
    loadManifest,
    loadQIndex,
    waitReady,
    speak,
    stop,
    isSpeaking,
    status,
    wake
  };
})(window.SD = window.SD || {});
