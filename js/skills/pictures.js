/* Snow Day: the picture questions, the question level "K" of js/core/questions.js (D85, D86, D97). For children who cannot
   read yet: every question is spoken, has three choices that are pictures, big letters or numbers, and a second try.
   Loaded, with picture_art.js, only for a child who gets them. The file names say nothing about a level on purpose (D73).

   To add more: words go in WORDS, a new kind of question is one skill({...}) with a make(); nothing else has to change.
   Fields these questions have on top of those in questions.js:
     pics:true    the card's big layout, always spoken, choices named one by one, second try, no refresher lesson, no board
     parts        what is said, when it holds more than text: { pause: ms } or { clip: "A13" } (a recorded sound)
     needsEyes    cannot be answered by ear alone: never given to a child who plays by sound only
     key          the same key = the same question; the last few are not asked again
   The title on the card must not give the answer away to a child who matches shapes, so it never holds the letter or number.

   Recorded letter sounds (SD.Clips): assets/audio/phonemes/index.json lists the clips by the item codes of
   RnD/23-phoneme-recording-plan.md (A1 to A26 = the sounds of a to z):
     { "clips": { "A13": { "file": "A13.mp3", "status": "approved" } } }
   Anything not listed as approved is never fetched. Without clips no letter-sound question is asked. No computer voice ever
   says a bare letter sound. */
(function (SD) {
  "use strict";
  if (!SD || !SD.Q || !SD.PicArt || SD.Q.byId.m0_count) return;
  const Q = SD.Q, Art = SD.PicArt, Vis = SD.Vis;

  if (document.head && !document.getElementById("picCss")) {
    const st = document.createElement("style"); st.id = "picCss";
    st.textContent = `
#qCard.q-pics .q-title{ text-align:center; }
#qCard.q-pics #qHear{ flex:none; width:calc(104px * var(--k,1)); height:calc(84px * var(--k,1)); min-width:72px; min-height:64px; border-radius:26px; background:linear-gradient(180deg,#ffe588,var(--sun)); }
#qCard.q-pics #qHear svg{ width:62%; height:auto; }
#qCard.q-pics .q-body svg{ max-height:none; }
#qCard.q-pics .ans-say svg{ width:34px; height:34px; flex:none; }
#qCard.q-pics #qAnswers .ans.pic{ padding:8px; min-height:calc(150px * var(--k,1)); display:grid; place-items:center; }
#qCard.q-pics #qAnswers .ans.pic svg{ max-height:calc(clamp(104px,22vh,190px) * var(--k,1)); height:calc(clamp(104px,22vh,190px) * var(--k,1)); width:auto; max-width:100%; }
#qCard.q-pics #qAnswers .cb-badge{ display:none; }
body.a11y-colorblind #qCard.q-pics #qAnswers .cb-badge,body.a11y-blind #qCard.q-pics #qAnswers .cb-badge{ display:inline-flex; }
.pic-row{ display:flex; align-items:center; justify-content:center; gap:26px; flex-wrap:nowrap; }
.pic-row .pic-op{ font:700 72px/1 var(--read,sans-serif); color:var(--ink,#1d2b4f); }
.pic-row .pic-num{ font:700 84px/1 var(--read,sans-serif); color:var(--ink,#1d2b4f); }
.pic-row .pic-gap{ width:84px; height:96px; border:5px dashed var(--ink,#1d2b4f); border-radius:18px; background:#fff; }`;
    document.head.appendChild(st);
  }

  /* ---------- helpers ---------- */
  let rnd = Math.random;
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (l) => l[int(0, l.length - 1)];
  const shuffle = (l) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = int(0, i); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  /** Two wrong numbers from a to b: the likely mistakes first, then the nearest ones. */
  const wrongNumbers = (n, likely, a, b) => [...new Set(shuffle(likely).concat(range(a, b).sort((x, y) => Math.abs(x - n) - Math.abs(y - n))))].filter((x) => x !== n && x >= a && x <= b).slice(0, 2);
  /** Numbers as choices, smallest first: children find their way along a number line. */
  const numbers = (n, wrong) => [n, ...wrong].sort((x, y) => x - y).map((v) => ({ text: String(v), value: v, say: String(v), html: Art.glyph(String(v)), correct: v === n }));

  const recent = {};
  /** Register a skill. spec.make() gives { key, title, speak, answers, body?, explain, ... }. */
  function skill(spec) {
    const make = spec.make, last = recent[spec.id] = [];
    Q.addSkill(Object.assign(spec, {
      grades: ["K"], inWorld: false, standard: "IN " + spec.code, standards: { K: spec.code }, standardsVersion: "IN-2023",
      /** random: a function like Math.random, for tests. */
      make(_, random) {
        rnd = random || Math.random;
        let q = null;
        for (let i = 0; i < 12; i++) { q = make(); if (!q || !last.includes(q.key)) break; }
        if (!q) return null;
        last.push(q.key); if (last.length > 6) last.shift();
        return Object.assign({ pics: true, body: "" }, q);
      }
    }));
  }

  /* ---------- math ---------- */
  // name -> [one, many]. Every one of them is a picture in picture_art.js.
  const THINGS = { apple: ["apple", "apples"], star: ["star", "stars"], duck: ["duck", "ducks"], fish: ["fish", "fish"], mitten: ["mitten", "mittens"], snowball: ["snowball", "snowballs"], ball: ["ball", "balls"], leaf: ["leaf", "leaves"], cup: ["cup", "cups"], mushroom: ["mushroom", "mushrooms"] };
  const NAMES = Object.keys(THINGS), many = (t, n) => n + " " + THINGS[t][n === 1 ? 0 : 1];
  const LOOKS_LIKE = { 6: [9], 9: [6], 12: [20], 20: [12], 13: [3], 14: [4], 15: [5], 16: [6, 19], 17: [7], 18: [8], 19: [9, 16], 2: [5], 5: [2] };
  /** Groups as choices or beside them: things of one size, as big as the largest group allows. */
  const groups = (t, list) => { const o = { wide: Math.min(5, Math.max(...list)), rows: Math.max(...list) > 5 ? 2 : 1 }; return (v) => Art.group(t, v, o); };
  const row = (inner) => `<div class="pic-row">${inner}</div>`;

  skill({
    id: "m0_count", name: "Counting objects to 20", subject: "math", group: "Number Sense", code: "K.NS.3",
    make() {
      const t = pick(NAMES);
      if (rnd() < 0.3) {                        // the other way round: the number is said, the choices are groups
        const n = int(1, 10), list = shuffle([n, ...wrongNumbers(n, n > 5 ? [n - 2, n + 2, n - 1, n + 1] : [n - 1, n + 1], 1, 10)]), pic = groups(t, list);
        return { key: "find" + n, title: "Which one matches?", speak: `Find ${many(t, n)}.`, speakChoices: false, needsEyes: true, explain: `This one has ${n}.`,
          answers: list.map((v) => ({ text: String(v), value: v, say: many(t, v), html: pic(v), correct: v === n })) };
      }
      const n = rnd() < 0.55 ? int(1, 10) : int(11, 20);
      return { key: "count" + n, title: "How many?", speak: `How many ${THINGS[t][1]} do you see? Count them.`, needsEyes: true,
        body: Art.group(t, n), answers: numbers(n, wrongNumbers(n, [n - 1, n + 1], 0, 20)), explain: `There ${n === 1 ? "is" : "are"} ${many(t, n)}.` };
    }
  });
  skill({
    id: "m0_number", name: "Finding numbers to 20", subject: "math", group: "Number Sense", code: "K.NS.2",
    make() {
      const n = int(0, 20);
      return { key: "n" + n, title: "Find the number.", speak: `Find the number ${n}.`, speakChoices: false, needsEyes: true,
        answers: shuffle(numbers(n, wrongNumbers(n, LOOKS_LIKE[n] || [], 0, 20))), explain: `This is ${n}.` };
    }
  });
  skill({
    id: "m0_next", name: "What number comes next", subject: "math", group: "Number Sense", code: "K.NS.1",
    make() {
      const n = int(4, 20), before = [n - 3, n - 2, n - 1];
      return { key: "next" + n, title: "What comes next?", speak: `${before.join(", ")}. What number comes next?`,
        body: row(before.map((v) => `<span class="pic-num">${v}</span>`).join("") + '<span class="pic-gap"></span>'),
        answers: numbers(n, wrongNumbers(n, [n + 1, n - 1, n - 2], 1, 20)), explain: `After ${n - 1} comes ${n}.` };
    }
  });
  skill({
    id: "m0_compare", name: "More and fewer", subject: "math", group: "Number Sense", code: "K.NS.5",
    make() {
      const t = pick(NAMES), more = rnd() < 0.5, n = int(3, 7), word = more ? "more" : "fewer";
      const yes = more ? int(n + 1, Math.min(10, n + 3)) : int(Math.max(1, n - 3), n - 1);
      const no = shuffle(more ? range(1, n) : range(n, 10)).filter((v) => Math.abs(v - n) <= 3).slice(0, 2), pic = groups(t, [yes, ...no]);
      return { key: word + n + "." + yes, title: more ? "Which one has more?" : "Which one has fewer?", speak: `Look at these ${THINGS[t][1]}. Which box has ${word} than this?`, speakChoices: false, needsEyes: true,
        body: Art.group(t, n), explain: `${yes} is ${word} than ${n}.`, than: n, more,
        answers: shuffle([yes, ...no]).map((v) => ({ text: String(v), value: v, say: many(t, v), html: pic(v), correct: v === yes })) };
    }
  });
  // sides: for "Which shape has 3 sides?". A square is a rectangle too, so the two are never choices together.
  const SHAPES = { circle: { corners: 0 }, triangle: { corners: 3, turn: [0, 20, 180, -25] }, square: { corners: 4, turn: [0, 10, -10] }, rectangle: { corners: 4, turn: [0, 90, 15] }, hexagon: { corners: 6, turn: [0, 30] }, oval: { corners: 0, turn: [0, 90] } };
  const COLORS = ["#ffcf4a", "#8ecdf5", "#d93a48", "#5bb974", "#8f6fd1"];
  skill({
    id: "m0_shapes", name: "Shapes", subject: "math", group: "Geometry", code: "K.G.1",
    make() {
      const color = pick(COLORS), bySides = rnd() < 0.35, all = Object.keys(SHAPES);
      const s = pick(bySides ? ["triangle", "square", "rectangle", "hexagon"] : ["circle", "triangle", "square", "rectangle", "hexagon"]), n = SHAPES[s].corners;
      const other = shuffle(all.filter((x) => x !== s && !(s === "square" && x === "rectangle") && !(s === "rectangle" && x === "square") && !(bySides && SHAPES[x].corners === n)));
      const two = other.filter((x, i) => !(x === "rectangle" && other.indexOf("square") < i) && !(x === "square" && other.indexOf("rectangle") < i)).slice(0, 2);
      return { key: (bySides ? "sides" : "shape") + s, title: "Find the shape.", speak: bySides ? `Which shape has ${n} sides?` : `Find the ${s}.`, speakChoices: false, needsEyes: true,
        explain: bySides ? `The ${s} has ${n} sides.` : `This is a ${s}.`,
        answers: shuffle([s, ...two]).map((x) => ({ text: x, html: Vis.shape(x, { color, rot: pick(SHAPES[x].turn || [0]), h: 150, label: x }), say: x, correct: x === s })) };
    }
  });
  skill({
    id: "m0_add", name: "Adding within 5", subject: "math", group: "Computation", code: "K.CA.1",
    make() {
      const t = pick(NAMES), a = int(1, 4), b = int(1, 5 - a), n = a + b;
      return { key: a + "+" + b, title: "How many altogether?", speak: `Here ${a === 1 ? "is" : "are"} ${many(t, a)}. Here ${b === 1 ? "is" : "are"} ${b} more. How many altogether?`, sum: [a, b],
        body: row(Art.group(t, a, { h: 84 }) + '<span class="pic-op">+</span>' + Art.group(t, b, { h: 84 })), answers: numbers(n, wrongNumbers(n, [n - 1, n + 1, a, b], 0, 5)), explain: `${a} and ${b} make ${n}.` };
    }
  });
  skill({
    id: "m0_sub", name: "Taking away within 5", subject: "math", group: "Computation", code: "K.CA.1",
    make() {
      const t = pick(NAMES), a = int(1, 5), b = int(1, a), n = a - b;
      return { key: a + "-" + b, title: "How many are left?", speak: `Here ${a === 1 ? "is" : "are"} ${many(t, a)}. Take away ${b}. How many are left?`, sum: [a, -b],
        body: Art.group(t, a, { gone: b, h: 96 }), answers: numbers(n, wrongNumbers(n, [n - 1, n + 1, a, b], 0, 5)), explain: `${a} take away ${b} is ${n}.` };
    }
  });

  /* ---------- letters and sounds ---------- */
  const ABC = "abcdefghijklmnopqrstuvwxyz".split(""), big = (l) => l.toUpperCase();
  const sameIn = (groups, a, b) => a === b || groups.some((g) => g.includes(a) && g.includes(b));
  const NAME_ALIKE = ["bcdegptvz", "ajkh", "fsxlmn", "quw", "iy"];          // letter names that rhyme or are easily misheard
  const LOOK_ALIKE = ["bdpqg", "nuhmr", "iljt", "ceoa", "vwyx", "uv", "kx", "sz", "fEFt", "MWNH", "OQCGD", "IlLJT", "VWYXK", "PRB", "UV"];
  const lookAlike = (a, b) => sameIn(LOOK_ALIKE, a, b);
  skill({
    id: "e0_letters", name: "Letter names", subject: "ela", group: "Letters and sounds", code: "K.RF.3",
    make() {
      const l = pick(ABC), kind = pick(["big", "small", "pair"]), show = kind === "big" ? big : (x) => x;
      const wrong = [];
      shuffle(ABC).forEach((x) => { if (wrong.length < 2 && ![l, ...wrong].some((y) => sameIn(NAME_ALIKE, x, y) || lookAlike(show(x), show(y)))) wrong.push(x); });
      return { key: kind + l, title: kind === "pair" ? "Find the same letter." : "Find the letter.", needsEyes: true, speakChoices: false,
        speak: kind === "pair" ? `This is big ${big(l)}. Find little ${big(l)}.` : `Find the letter ${big(l)}.`,
        body: kind === "pair" ? Art.glyph(big(l), { h: 130 }) : "", explain: `This is the letter ${big(l)}.`,
        answers: shuffle([l, ...wrong]).map((x) => ({ text: show(x), say: big(x), html: Art.glyph(show(x), { say: big(x) }), correct: x === l })) };
    }
  });
  /* Words by their first SOUND. Each is the name a six-year-old gives the picture, none starts with a blend, sh, ch, th, x or
     q. "cup" is left out here because many children say "mug". */
  const WORDS = { b: ["ball", "bed", "book", "bus"], k: ["cat", "key", "car"], d: ["dog", "duck", "door"], f: ["fish", "fan", "fork"], h: ["hat", "house", "hand", "heart"], l: ["leaf", "lion", "lemon"],
    m: ["moon", "mouse", "mushroom"], n: ["nest", "nose"], p: ["pig", "pizza"], r: ["ring", "robot"], s: ["sun", "sock"], t: ["tent", "turtle", "table"], w: ["window", "worm"],
    a: ["apple"], e: ["egg"], i: ["igloo"], o: ["octopus"], u: ["umbrella"] };
  const VOWELS = "aeiou", SOUNDS_ALIKE = ["bp", "dt", "kg", "fv", "sz", "mn", "lr", "rw", VOWELS];      // too close for a beginner to tell apart
  const RHYMES = [["cat", "hat"], ["house", "mouse"]];
  const words = Object.keys(WORDS).flatMap((s) => WORDS[s].map((w) => ({ w, s })));
  const wordPic = (x, ok) => ({ text: x.w, say: x.w, html: Art.draw(x.w, { h: 150, say: x.w }), correct: ok });
  /** Two pictures whose first sound is clearly another one than s, and different from each other. */
  function otherWords(s, not) {
    const out = [];
    shuffle(words).forEach((x) => { if (out.length < 2 && ![s, ...out.map((y) => y.s)].some((y) => sameIn(SOUNDS_ALIKE, x.s, y)) && !RHYMES.some((r) => r.includes(x.w) && not.some((n) => r.includes(n)))) out.push(x); });
    return out;
  }
  skill({
    id: "e0_first", name: "First sound in a word", subject: "ela", group: "Letters and sounds", code: "K.RF.6",
    make() {
      const s = pick(Object.keys(WORDS).filter((k) => WORDS[k].length > 1)), [a, b] = shuffle(WORDS[s]);
      return { key: s + a, title: "Which one starts the same?", speak: `This is ${a}. Which one starts like ${a}?`, parts: [`This is ${a}.`, { pause: 250 }, `Which one starts like ${a}?`],
        body: Art.draw(a, { h: 130, say: a }), like: a, sound: s, explain: `${a} and ${b} start with the same sound.`,
        answers: shuffle([wordPic({ w: b, s }, true), ...otherWords(s, [a, b]).map((x) => wordPic(x, false))]) };
    }
  });

  /* ---------- recorded letter sounds ---------- */
  const DIR = "assets/audio/phonemes/", AHEAD = 8;
  const Clips = SD.Clips = (() => {
    const files = {}, bufs = {}, bad = new Set(), loading = new Set(), log = [];
    let src = null, watch = 0, decoder = null;
    const A = SD.A;
    const fail = (code, why) => { log.push({ code, why: String(why), t: Date.now() }); if (log.length > 20) log.shift(); console.warn(`letter sound ${code}: ${why}`); };
    const decode = (raw) => { decoder = decoder || new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100); return decoder.decodeAudioData(raw); };
    /** Keep a few sounds ready in memory, so that a question only ever uses one that is really there. */
    function fill() {
      const todo = shuffle(Object.keys(files).filter((c) => !bufs[c] && !bad.has(c) && !loading.has(c)));
      while (loading.size < 3 && todo.length && Object.keys(bufs).length + loading.size < AHEAD) load(todo.pop());
    }
    async function load(code) {
      loading.add(code);
      try {
        const res = await fetch(DIR + files[code]); if (!res.ok) throw new Error("HTTP " + res.status);
        const b = await decode(await res.arrayBuffer()); if (!(b.duration > 0.02)) throw new Error("empty");
        bufs[code] = b;
      } catch (e) { bad.add(code); fail(code, e.message || e); }
      loading.delete(code); fill();
    }
    const start = typeof fetch !== "function" ? Promise.resolve() : fetch(DIR + "index.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
      Object.entries((d && d.clips) || {}).forEach(([code, x]) => { if (/^[A-D]\d{1,2}$/.test(code) && x && x.status === "approved" && /^[\w-]+\.(mp3|webm|wav)$/.test(x.file)) files[code] = x.file; });
      fill();
    }).catch((e) => fail("index", e.message || e));
    function stop() { clearTimeout(watch); const s = src; src = null; if (s) { s.onended = null; try { s.stop(); } catch (e) {} s.disconnect(); } }
    return {
      start, log, stop,
      /** Codes that can be played this moment. None while the browser holds sound back. */
      ready: () => (A.ctx && A.ctx.state === "running" ? Object.keys(bufs) : []),
      /** One was used: make room for another, so that all of them get their turn. */
      used(code) { const have = Object.keys(bufs); if (have.length >= AHEAD && Object.keys(files).length > have.length) { const old = have.find((c) => c !== code); delete bufs[old]; } fill(); },
      /** Play a clip; done(true) at its end, done(false) when it cannot be heard. */
      play(code, done) {
        stop();
        const ctx = A.ctx, b = bufs[code], end = (ok, why) => { if (src !== s) return; stop(); if (!ok) { fail(code, why); bad.add(code); delete bufs[code]; } done(ok); };
        if (!ctx || !b || ctx.state !== "running") { fail(code, !b ? "not loaded" : "sound is off"); setTimeout(() => done(false), 0); return; }
        const s = src = ctx.createBufferSource(); s.buffer = b; s.connect(A.voiceOut || ctx.destination);
        s.onended = () => end(true);
        watch = setTimeout(() => end(false, "did not play"), b.duration * 1000 + 1500);
        try { s.start(); } catch (e) { end(false, e.message); }
      }
    };
  })();
  const SAME_SOUND = ["ckq", "xksz", "wuy"];
  skill({
    id: "e0_sounds", name: "Letter sounds", subject: "ela", group: "Letters and sounds", code: "K.RF.7",
    ready: () => Clips.ready().some((c) => c[0] === "A"),
    make() {
      const codes = Clips.ready().filter((c) => c[0] === "A"); if (!codes.length) return null;
      const code = pick(codes), l = ABC[+code.slice(1) - 1]; if (!l) return null;
      Clips.used(code);
      const s = l === "c" ? "k" : l, clip = { clip: code }, wait = { pause: 500 }, base = { sound: s, clip: code };
      if (WORDS[s] && rnd() < 0.4) {
        const w = pick(WORDS[s]);
        return Object.assign(base, { key: "pic" + l, title: "Which one starts with this sound?", speak: "Listen. Which one starts with this sound?", parts: ["Listen.", clip, wait, clip, wait, "Which one starts with this sound?"],
          explain: `${w} starts with this sound.`, answers: shuffle([wordPic({ w, s }, true), ...otherWords(s, [w]).map((x) => wordPic(x, false))]) });
      }
      const wrong = [];
      shuffle(ABC).forEach((x) => { if (wrong.length < 2 && ![l, ...wrong].some((y) => sameIn(SOUNDS_ALIKE, x, y) || sameIn(SAME_SOUND, x, y) || lookAlike(x, y))) wrong.push(x); });
      return Object.assign(base, { key: "let" + l, title: "Which letter makes this sound?", speak: "Listen. Which letter makes this sound?", parts: ["Listen.", clip, wait, clip, wait, "Which letter makes this sound?"], speakChoices: false,
        explain: `The letter ${big(l)} makes this sound.`, answers: shuffle([l, ...wrong]).map((x) => ({ text: x, say: big(x), html: Art.glyph(x, { say: big(x) }), correct: x === l })) });
    }
  });

  SD.PicItems = { WORDS, THINGS, SHAPES, NAME_ALIKE, LOOK_ALIKE, SOUNDS_ALIKE, SAME_SOUND, RHYMES, sameIn, lookAlike };
})(window.SD);
