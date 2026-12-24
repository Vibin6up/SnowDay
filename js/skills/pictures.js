/* Snow Day: the picture questions, the question level "K" of js/core/questions.js (D85, D86, D97). For children who cannot
   read yet: every question is spoken, has three choices that are pictures, big letters or numbers, and a second try.
   Loaded, with picture_art.js, only for a child who gets them. The file names say nothing about a level on purpose (D73).

   A skill with sound:true is sound practice: Q.next asks one in every three cards (D106).

   To add more: words go in WORDS, a new kind of question is one skill({...}) with a make(); nothing else has to change.
   Fields these questions have on top of those in questions.js:
     pics:true    the card's big layout, always spoken, choices named one by one, second try, no refresher lesson, no board
     parts        what is said, one after another: L("howmany"), N(7), WORD("sun") ... = { id, say }, { pause: ms }, or
                  { clip: "A13" }, a letter sound
     ownPace      the choices are not read out by themselves: numbers said aloud would disturb a child who is counting
     needsEyes    cannot be answered by ear alone: never given to a child who plays by sound only
     key          the same key = the same question; the last few are not asked again
     spot         which letter or sound it practises (see SD.Practice), if any
   The title on the card must not give the answer away to a child who matches shapes, so it never holds the letter or number.

   Every spoken line, number and word has an id of its own (LINES and the functions under it). The computer's voice says
   them until a recording with that id is listed as approved below; then the recording is played and no question changes.
   One question never mixes the two: it takes recordings only when it has them all. content/items/k/spoken-lines.md is the
   list to record from; tools/spoken_lines.mjs writes it from here.

   Recorded letter sounds and lines (SD.Clips): assets/audio/phonemes/index.json lists the clips by their ids. The
   codes of RnD/23-phoneme-recording-plan.md are used as they are (A1 to A26 = the sounds of a to z, B1 to B26 their names):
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
#qCard .q-tap{ position:absolute; inset:0; z-index:5; margin:auto; width:min(300px,60%); height:min(210px,60%); display:grid; place-items:center; border:6px solid var(--ink,#1d2b4f); border-radius:40px; color:var(--ink,#1d2b4f); background:linear-gradient(180deg,#ffe588,var(--sun,#ffcf4a)); box-shadow:0 8px 0 var(--ink,#1d2b4f),0 0 0 14px rgba(255,255,255,.85); touch-action:manipulation; animation:picTap 1.3s ease-in-out infinite; }
#qCard .q-tap svg{ width:62%; height:auto; max-height:80%; }
#qCard.need-tap #qAnswers,#qCard.need-tap .q-body{ opacity:.25; }
@keyframes picTap{ 50%{ transform:scale(1.07); } }
@media (prefers-reduced-motion:reduce){ #qCard .q-tap{ animation:none; } }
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
  /* The right number stands first, in the middle or last equally often. The place is drawn before the question, because the
     choices stay in order: the makers below pick a number that has room for `place` smaller ones. */
  let place = 0;
  const around = (n) => range(n - place, n - place + 2).filter((v) => v !== n);
  /** Numbers as choices, smallest first: children find their way along a number line. */
  const numbers = (n, wrong) => [n, ...wrong].sort((x, y) => x - y).map((v) => ({ text: String(v), value: v, say: String(v), id: "num-" + v, html: Art.glyph(String(v)), correct: v === n }));

  /* ---------- everything the computer's voice says ---------- */
  const LINES = {
    howmany: "How many do you see? Count them.", findgroup: "Find the box with this many.", findnumber: "Find this number.", next: "What number comes next?",
    more: "Which box has more than the top?", fewer: "Which box has fewer than the top?", findshape: "Find this shape.",
    sides3: "Which shape has three sides?", sides4: "Which shape has four sides?", sides6: "Which shape has six sides?",
    and: "and", altogether: "How many altogether?", takeaway: "Take away", left: "How many are left?",
    findletter: "Find this letter.", little: "Find the little letter that goes with it.", startsame: "Which one starts with the same sound?",
    listen: "Listen.", whichletter: "Which letter makes this sound?", whichsound: "Which one starts with this sound?", tryagain: "Not quite. Try again!", notquite: "Not quite.", slow: "Take your time!"
  };
  const L = (k) => ({ id: "line-" + k, say: LINES[k] });
  const N = (n) => ({ id: "num-" + n, say: String(n) });
  const SHAPE = (s) => ({ id: "shape-" + s, say: s });
  const NAME = (l) => ({ id: "B" + (l.charCodeAt(0) - 96), say: l.toUpperCase() });
  const WORD = (w) => ({ id: "word-" + w, say: w });
  const gap = (ms) => ({ pause: ms || 250 });

  const recent = {}; let lastKey = "";
  /** Register a skill. spec.make() gives { key, title, speak, answers, body?, explain, ... }. */
  function skill(spec) {
    const make = spec.make, last = recent[spec.id] = [];
    Q.addSkill(Object.assign(spec, {
      grades: ["K"], inWorld: false, standard: "IN " + spec.code, standards: { K: spec.code }, standardsVersion: "IN-2023",
      /** random: a function like Math.random, for tests. */
      make(_, random, spot) {
        rnd = random || Math.random;
        let q = null, spare = null; place = int(0, 2);
        for (let i = 0; i < 30; i++) {
          q = make(spot); if (!q || !last.includes(q.key)) break;
          if (spec.id + q.key !== lastKey) spare = q;      // asked lately, but never twice in a row
          q = null;
        }
        q = q || spare; if (!q) return null;
        last.push(q.key); if (last.length > 6) last.shift();
        lastKey = spec.id + q.key;
        q = Object.assign({ pics: true, body: "", again: L("tryagain"), miss: L("notquite"), slow: L("slow") }, q);
        q.speak = q.parts.filter((x) => x.say).map((x) => x.say).join(" ");
        if (Clips.has("line-tryagain")) Clips.want(q.parts.concat(q.answers, q.again, q.miss, q.slow).map((x) => x.id));
        return q;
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
  /** One step that solves it (js/skills/model.js), said as the explanation says it. from: [value, "text" | "pic" | "fact" | "choice"] each. */
  const solved = (op, from, r, say) => { if (!SD.Model) return undefined; const m = SD.Model("pictures"); m.step(op, from.map(([v, k]) => m[k](v)), say, { r, ask: " " }); return m.end(); };

  skill({
    id: "m0_count", name: "Counting objects to 20", subject: "math", group: "Number Sense", code: "K.NS.3",
    make() {
      const t = pick(NAMES);
      if (rnd() < 0.3) {                        // the other way round: the number is said, the choices are groups
        const n = int(1, 10), list = shuffle([n, ...wrongNumbers(n, n > 5 ? [n - 2, n + 2, n - 1, n + 1] : [n - 1, n + 1], 1, 10)]), pic = groups(t, list);
        return { key: "find" + n, title: "Which one matches?", parts: [L("findgroup"), gap(), N(n)], speakChoices: false, needsEyes: true, explain: `This one has ${n}.`, model: solved("count", [[n, "text"]], n, "This one has @."),
          answers: list.map((v) => ({ text: String(v), value: v, say: many(t, v), html: pic(v), correct: v === n })) };
      }
      const n = rnd() < 0.55 ? int(Math.max(1, place), 10) : int(11, 18 + place);
      return { key: "count" + n, title: "How many?", parts: [L("howmany")], needsEyes: true, ownPace: true,
        body: Art.group(t, n), answers: numbers(n, around(n)), explain: `There ${n === 1 ? "is" : "are"} ${many(t, n)}.`, model: solved("count", [[n, "pic"]], n, `There ${n === 1 ? "is" : "are"} ${many(t, n)}.`) };
    }
  });
  skill({
    id: "m0_number", name: "Finding numbers to 20", subject: "math", group: "Number Sense", code: "K.NS.2",
    make() {
      const n = int(0, 20);
      return { key: "n" + n, title: "Find the number.", parts: [L("findnumber"), gap(), N(n)], speakChoices: false, needsEyes: true,
        answers: shuffle(numbers(n, wrongNumbers(n, LOOKS_LIKE[n] || [], 0, 20))), explain: `This is ${n}.`, model: solved("read", [[n, "text"]], n, "This is @.") };
    }
  });
  skill({
    id: "m0_next", name: "What number comes next", subject: "math", group: "Number Sense", code: "K.NS.1",
    make() {
      const n = int(4, 18 + place), before = [n - 3, n - 2, n - 1];
      return { key: "next" + n, title: "What comes next?", parts: before.flatMap((v) => [N(v), gap()]).concat(L("next")),
        body: row(before.map((v) => `<span class="pic-num">${v}</span>`).join("") + '<span class="pic-gap"></span>'),
        answers: numbers(n, around(n)), explain: `After ${n - 1} comes ${n}.`, model: solved("+", [[n - 1, "text"], [1, "fact"]], n, `After ${n - 1} comes @.`) };
    }
  });
  skill({
    id: "m0_compare", name: "More and fewer", subject: "math", group: "Number Sense", code: "K.NS.5",
    make() {
      const t = pick(NAMES), more = rnd() < 0.5, n = int(3, 7), word = more ? "more" : "fewer";
      const yes = more ? int(n + 1, Math.min(10, n + 3)) : int(Math.max(1, n - 3), n - 1);
      const no = shuffle(more ? range(1, n) : range(n, 10)).filter((v) => Math.abs(v - n) <= 3).slice(0, 2), pic = groups(t, [yes, ...no]);
      return { key: word + n + "." + yes, title: more ? "Which one has more?" : "Which one has fewer?", parts: [L(word)], speakChoices: false, needsEyes: true,
        body: Art.group(t, n), explain: `${yes} is ${word} than ${n}.`, model: solved(word, [[yes, "choice"], [n, "pic"]], yes, `@ is ${word} than ${n}.`), than: n, more,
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
      return { key: (bySides ? "sides" : "shape") + s, title: "Find the shape.", parts: bySides ? [L("sides" + n)] : [L("findshape"), gap(), SHAPE(s)], speakChoices: false, needsEyes: true,
        explain: bySides ? `The ${s} has ${n} sides.` : `This is a ${s}.`, model: solved("shape", [[n, bySides ? "text" : "pic"]], s, bySides ? `The @ has ${n} sides.` : "This is a @."),
        answers: shuffle([s, ...two]).map((x) => ({ text: x, html: Vis.shape(x, { color, rot: pick(SHAPES[x].turn || [0]), h: 150, label: x }), say: x, correct: x === s })) };
    }
  });
  skill({
    id: "m0_add", name: "Adding within 5", subject: "math", group: "Computation", code: "K.CA.1",
    make() {
      const t = pick(NAMES), a = int(1, 4), b = int(1, 5 - a), n = a + b;
      return { key: a + "+" + b, title: "How many altogether?", parts: [N(a), L("and"), N(b), gap(), L("altogether")], sum: [a, b],
        body: row(Art.group(t, a, { h: 84 }) + '<span class="pic-op">+</span>' + Art.group(t, b, { h: 84 })), answers: numbers(n, around(n)), explain: `${a} and ${b} make ${n}.`, model: solved("+", [[a, "pic"], [b, "pic"]], n, `${a} and ${b} make @.`) };
    }
  });
  const TAKE = range(1, 5).flatMap((a) => range(1, a).map((b) => [a, b]));
  skill({
    id: "m0_sub", name: "Taking away within 5", subject: "math", group: "Computation", code: "K.CA.1",
    make() {
      const t = pick(NAMES), [a, b] = pick(TAKE.filter(([x, y]) => x - y >= place)), n = a - b;
      return { key: a + "-" + b, title: "How many are left?", parts: [N(a), gap(), L("takeaway"), N(b), gap(), L("left")], sum: [a, -b],
        body: Art.group(t, a, { gone: b, h: 96 }), answers: numbers(n, around(n)), explain: `${a} take away ${b} is ${n}.`, model: solved("−", [[a, "pic"], [b, "pic"]], n, `${a} take away ${b} is @.`) };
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
    make(spot) {
      const l = spot == null ? pick(ABC) : ABC[spot - 26], kind = pick(["big", "small", "pair"]), show = kind === "big" ? big : (x) => x;
      const wrong = [];
      shuffle(ABC).forEach((x) => { if (wrong.length < 2 && ![l, ...wrong].some((y) => sameIn(NAME_ALIKE, x, y) || lookAlike(show(x), show(y)))) wrong.push(x); });
      return { key: kind + l, spot: 26 + ABC.indexOf(l), title: kind === "pair" ? "Find the little letter." : "Find the letter.", needsEyes: true, speakChoices: false,
        parts: kind === "pair" ? [NAME(l), gap(), L("little")] : [L("findletter"), gap(), NAME(l)],
        body: kind === "pair" ? Art.glyph(big(l), { h: 130 }) : "", explain: `This is the letter ${big(l)}.`,
        answers: shuffle([l, ...wrong]).map((x) => ({ text: show(x), say: big(x), html: Art.glyph(show(x), { say: big(x) }), correct: x === l })) };
    }
  });
  /* Words by their first SOUND. Each is the name a six-year-old gives the picture, none starts with a blend, sh, ch, th, x or
     q. Left out: "cup" (many children say "mug"), "egg" (many people here say "ayg", so there is no picture for short e). */
  const WORDS = { b: ["ball", "bed", "book", "bus"], k: ["cat", "key", "car"], d: ["dog", "duck", "door"], f: ["fish", "fan", "fork"], h: ["hat", "house", "hand", "heart"], l: ["leaf", "lion", "lemon"],
    m: ["moon", "mouse", "mushroom"], n: ["nest", "nose"], p: ["pig", "pizza"], r: ["ring", "robot"], s: ["sun", "sock"], t: ["tent", "turtle", "table"], w: ["window", "wagon"],
    a: ["apple"], i: ["igloo"], o: ["octopus"], u: ["umbrella"] };
  const VOWELS = "aeiou", SOUNDS_ALIKE = ["bp", "dt", "kg", "fv", "sz", "mn", "lr", "rw", VOWELS];      // too close for a beginner to tell apart
  const RHYMES = [["cat", "hat"], ["house", "mouse"], ["car", "wagon"]];      // kept apart (the last two look alike)
  const words = Object.keys(WORDS).flatMap((s) => WORDS[s].map((w) => ({ w, s })));
  const wordPic = (x, ok) => ({ text: x.w, say: x.w, id: "word-" + x.w, html: Art.draw(x.w, { h: 150, say: x.w }), correct: ok });
  /** Two pictures whose first sound is clearly another one than s, and different from each other. */
  function otherWords(s, not) {
    const out = [];
    shuffle(words).forEach((x) => { if (out.length < 2 && ![s, ...out.map((y) => y.s)].some((y) => sameIn(SOUNDS_ALIKE, x.s, y)) && !RHYMES.some((r) => r.includes(x.w) && not.some((n) => r.includes(n)))) out.push(x); });
    return out;
  }
  skill({
    id: "e0_first", name: "First sound in a word", subject: "ela", group: "Letters and sounds", code: "K.RF.6", sound: true,
    make(spot) {
      const s = spot != null ? ABC[spot] : pick(Object.keys(WORDS).filter((k) => WORDS[k].length > 1)), [a, b] = shuffle(WORDS[s]);
      return { key: s + a, spot: ABC.indexOf(s), title: "Which one starts with the same sound?", parts: [WORD(a), gap(), L("startsame")],
        body: Art.draw(a, { h: 130, say: a }), like: a, sound: s, explain: `${a} and ${b} start with the same sound.`,
        answers: shuffle([wordPic({ w: b, s }, true), ...otherWords(s, [a, b]).map((x) => wordPic(x, false))]) };
    }
  });

  /* ---------- recorded letter sounds ---------- */
  const DIR = "assets/audio/phonemes/", AHEAD = 12;
  const Clips = SD.Clips = (() => {
    const files = {}, bufs = {}, bad = new Set(), loading = new Set(), log = [];
    let src = null, watch = 0, decoder = null;
    const A = SD.A;
    const fail = (code, why) => { log.push({ code, why: String(why), t: Date.now() }); if (log.length > 20) log.shift(); console.warn(`letter sound ${code}: ${why}`); };
    const decode = (raw) => { decoder = decoder || new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100); return decoder.decodeAudioData(raw); };
    const isSound = (c) => c[0] === "A", sounds = () => Object.keys(bufs).filter(isSound);
    /** Keep a few letter sounds ready in memory, so that a question only ever uses one that is really there. */
    function fill() {
      const todo = shuffle(Object.keys(files).filter((c) => isSound(c) && !bufs[c] && !bad.has(c) && !loading.has(c)));
      while (loading.size < 3 && todo.length && sounds().length + loading.size < AHEAD) load(todo.pop());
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
      Object.entries((d && d.clips) || {}).forEach(([code, x]) => { if (/^([A-D]\d{1,2}|(line|num|shape|word)-[a-z0-9]+)$/.test(code) && x && x.status === "approved" && /^[\w-]+\.(mp3|webm|wav)$/.test(x.file)) files[code] = x.file; });
      fill();
    }).catch((e) => fail("index", e.message || e));
    function stop() { clearTimeout(watch); const s = src; src = null; if (s) { s.onended = null; try { s.stop(); } catch (e) {} s.disconnect(); } }
    return {
      start, log, stop,
      /** Is there an approved recording with this id? / Can it be played this moment? */
      has: (id) => !!files[id] && !bad.has(id),
      playable: (id) => !!(bufs[id] && A.ctx && A.ctx.state === "running"),
      /** Fetch the lines and words of a question. The oldest go when there are many. */
      want(ids) {
        ids.forEach((c) => { if (files[c] && !bufs[c] && !bad.has(c) && !loading.has(c)) load(c); });
        const lines = Object.keys(bufs).filter((c) => !isSound(c)); lines.slice(0, Math.max(0, lines.length - 120)).forEach((c) => { if (!ids.includes(c)) delete bufs[c]; });
      },
      /** Letter sounds that can be played this moment. None while the browser holds sound back. */
      ready: () => (A.ctx && A.ctx.state === "running" ? sounds() : []),
      /** One was used: make room for another, so that all of them get their turn. */
      used(code) { const have = sounds(); if (have.length >= AHEAD && Object.keys(files).filter(isSound).length > have.length) { const old = have.find((c) => c !== code); delete bufs[old]; } fill(); },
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
  /* Never together on a letter-sound card: letters that can spell the same sound (city, gem, gym) or are taken for each other. */
  const SAME_SOUND = ["ck", "cq", "kq", "cs", "cz", "cx", "xk", "xs", "xz", "gj", "dj", "yi", "ye", "yu", "yj", "wu", "wo", "wy", "qw", "qu", "hw", "fp"];
  skill({
    id: "e0_sounds", name: "Letter sounds", subject: "ela", group: "Letters and sounds", code: "K.RF.7",
    sound: true, ready: () => Clips.ready().some((c) => c[0] === "A"),
    make(spot) {
      const codes = Clips.ready().filter((c) => c[0] === "A" && (spot == null || c === "A" + (spot + 1))); if (!codes.length) return null;
      const code = pick(codes), l = ABC[+code.slice(1) - 1]; if (!l) return null;
      Clips.used(code);
      const s = l === "c" ? "k" : l, clip = { clip: code }, wait = { pause: 500 }, base = { sound: s, clip: code, spot: ABC.indexOf(l) };
      if (WORDS[s] && rnd() < 0.4) {
        const w = pick(WORDS[s]);
        return Object.assign(base, { key: "pic" + l, title: "Which one starts with this sound?", parts: [L("listen"), clip, wait, clip, wait, L("whichsound")],
          explain: `${w} starts with this sound.`, answers: shuffle([wordPic({ w, s }, true), ...otherWords(s, [w]).map((x) => wordPic(x, false))]) });
      }
      const wrong = [];
      shuffle(ABC).forEach((x) => { if (wrong.length < 2 && ![l, ...wrong].some((y) => sameIn(SOUNDS_ALIKE, x, y) || sameIn(SAME_SOUND, x, y) || lookAlike(x, y))) wrong.push(x); });
      return Object.assign(base, { key: "let" + l, title: "Which letter makes this sound?", parts: [L("listen"), clip, wait, clip, wait, L("whichletter")], speakChoices: false,
        explain: `The letter ${big(l)} makes this sound.`, answers: shuffle([l, ...wrong]).map((x) => ({ text: x, say: big(x), html: Art.glyph(x, { say: big(x) }), correct: x === l })) });
    }
  });

  /* ---------- practising what was missed (D106) ----------
     The save remembers per spot [right, wrong, need, due]: spots 0 to 25 are the sounds a to z (letter sounds and first
     sounds together), 26 to 51 the letter names. Numbers only, so it can be synced as it is.
     A miss: the spot needs three right answers and is due again after two other questions. Each right answer takes one off,
     and the next time is further away; at 0 it is an ordinary letter again. At least two ordinary questions stand
     between two such ones, so a break always holds mostly things the child can do.
     Math, and the kinds of question as a whole, are weighted by SD.Q.isTricky (twice as often under 75% right). */
  const NEED = 3, SOON = 2, LATER = [0, 9, 5];     // LATER[need left]: answers until it is due again
  let since = 9;
  SD.Practice = {
    /** Which question to ask next because of a miss: { id, spot }, or null. ids = the skills that may be asked. */
    due(ids, byEar) {
      if (since++ < 2) return null;
      const { n, at } = SD.save.practice(), list = Object.keys(at).map(Number).filter((k) => at[k][2] > 0 && at[k][3] <= n).sort((x, y) => at[x][3] - at[y][3]);
      for (const spot of list) {
        const code = "A" + (spot + 1), can = [];
        if (spot >= 26) { if (ids.includes("e0_letters") && !byEar) can.push("e0_letters"); }
        else {
          if (ids.includes("e0_sounds")) { if (Clips.ready().includes(code)) can.push("e0_sounds"); else Clips.want([code]); }
          if (ids.includes("e0_first") && (WORDS[ABC[spot]] || []).length > 1) can.push("e0_first");
        }
        if (can.length) { since = 0; return { id: can[Math.floor(Math.random() * can.length)], spot }; }
      }
      return null;
    },
    /** Remember an answer (first try). */
    note(q, right) {
      SD.save.practice((x) => {
        x.n++;
        if (q.spot == null || q.spot < 0) return;
        const a = x.at[q.spot] || (x.at[q.spot] = [0, 0, 0, 0]);
        a[right ? 0 : 1]++;
        if (!right) { a[2] = NEED; a[3] = x.n + SOON; } else if (a[2] > 0) { a[2]--; a[3] = x.n + LATER[a[2]]; }
      });
    }
  };

  /** Every line, number and word that is said, for the recording list: [{ part, id, say }]. */
  const spoken = () => [].concat(
    Object.keys(LINES).map((k) => Object.assign({ part: "Lines" }, L(k))), range(0, 20).map((n) => Object.assign({ part: "Numbers" }, N(n))),
    Object.keys(SHAPES).map((s) => Object.assign({ part: "Shapes" }, SHAPE(s))), words.map((x) => Object.assign({ part: "Picture words" }, WORD(x.w))),
    ABC.map((l) => Object.assign({ part: "Letter names" }, NAME(l))));

  SD.PicItems = { spoken, LINES, WORDS, THINGS, SHAPES, NAME_ALIKE, LOOK_ALIKE, SOUNDS_ALIKE, SAME_SOUND, RHYMES, sameIn, lookAlike };
})(window.SD);
