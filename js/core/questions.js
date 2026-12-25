/* Snow Day core: academic questions (DESIGN_v2 6.2).
   Skills are plug-ins in js/skills/*.js: SD.Q.addSkill({...}). Games never write questions themselves; they ask for them.
   Two ways for a game to use questions:
     1. SD.Q.round({count}) shows the question card for a "question break" and resolves with how many were right.
     2. SD.Q.next({inWorld:true}) returns one question object so the game can show the answers in its own world
        (sled gates, fish, cocoa cups). The game then calls SD.Q.record(q, firstTryCorrect, responseMs).
        It returns null when no allowed skill has short answers. Games use ctx.nextQuestion() (games.js), which
        then hands them a question for the card instead.
   A skill the teacher switched off is never asked, in either way. */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, $ = U.$;
  const skills = [], byId = {}, isPic = (s) => s.grades.includes("K");
  const Q = { skills, byId };
  let bags = {}, lastSkill = null;   // shuffled skill bags per filter set (see Q.next)

  /**
   * Register a skill.
   * spec = { id, name, subject:"math"|"ela", grades:[1..5], standard:"IN 3.CA", group, inWorld, make(grade) }
   * make(grade) returns a question object:
   *   { title, speak, speakChoices?, body?, answers:[{text, value?, correct?, html?, say?}], explain, explainSay? }
   *   - title: short question shown on the card ("What is 6 × 7?")
   *   - speak: what read-aloud says for the question
   *   - speakChoices: false for spelling/homophone items (choices are not read aloud and get no speaker buttons)
   *   - body: optional HTML (SD.Vis SVGs are fine) shown big in the middle of the card. Put
   *           <span class="qbox" data-fill>?</span> where the answer goes and it fills in when answered.
   *   - answers: 2 to 4 choices, exactly one correct. text is short (numbers, a word). Optional html replaces the
   *           text on the card button (a picture choice); optional say replaces the text when read aloud.
   *   - explain: one or two sentences shown after a wrong answer.
   *   - model: math only, how it is solved, step by step (js/skills/model.js). On a wrong answer: why = the tag of a known
   *           mistake, feedback = one sentence about it, said before the explanation.
   * files, ready(): a skill whose questions are in files of their own (the word problems). It is known from the start, for the
   * teacher's lists, and asked as soon as Q.loadWords() has fetched them.
   * Skills marked fallback:true are only used when no real skill fits (before js/skills/ exists).
   */
  Q.addSkill = function (spec) {
    if (!spec || !spec.id || typeof spec.make !== "function" || byId[spec.id]) return;
    if (!spec.subject) spec.subject = spec.id[0] === "e" ? "ela" : "math";
    if (!Array.isArray(spec.grades) || !spec.grades.length) spec.grades = [1, 2, 3, 4, 5];
    spec.inWorld = !!spec.inWorld;
    spec.name = spec.name || spec.id; spec.group = spec.group || "Other";
    skills.push(spec); byId[spec.id] = spec; bags = {};
  };
  /** Real (non-fallback) skills of grades 1 to 5. The picture questions (js/skills/pictures.js) are not among them. */
  Q.realSkills = () => skills.filter((s) => !s.fallback && !isPic(s));

  /* ---------- Helpers skills may use ---------- */
  function opts(ans, cands, n) {
    const out = [ans];
    U.shuffle(cands.slice()).forEach((v) => { if (v >= 0 && !out.includes(v) && out.length < (n || 3)) out.push(v); });
    let g = 0; while (out.length < (n || 3) && g++ < 30) { const v = ans + U.randi(-9, 9); if (v >= 0 && !out.includes(v)) out.push(v); }
    return U.shuffle(out.map((v) => ({ text: v.toLocaleString("en-US"), value: v, correct: v === ans })));
  }
  /** opts(answer, [likely mistakes], n) -> shuffled numeric answers with exactly one correct. */
  Q.opts = opts;

  /* ---------- Fallback skills (only until js/skills/math.js and ela.js exist) ---------- */
  Q.addSkill({
    id: "m_fallback_add", name: "Adding (practice)", subject: "math", grades: [1, 2, 3, 4, 5], standard: "", group: "Practice",
    inWorld: true, fallback: true,
    make(grade) {
      const top = [10, 20, 100, 1000, 1000][(grade || 3) - 1] || 100;
      const a = U.randi(1, Math.floor(top / 2)), b = U.randi(1, Math.floor(top / 2)), ans = a + b;
      return { title: `What is ${a} + ${b}?`, speak: `What is ${a} plus ${b}?`,
        body: `<div class="big">${a} + ${b} = <span class="qbox" data-fill>?</span></div>`,
        answers: opts(ans, [ans + 1, ans - 1, ans + 10, ans - 10]), explain: `${a} + ${b} = ${ans}.` };
    }
  });
  Q.addSkill({
    id: "e_fallback_rhyme", name: "Rhyming words (practice)", subject: "ela", grades: [1, 2, 3, 4, 5], standard: "", group: "Practice",
    inWorld: true, fallback: true,
    make() {
      const sets = [["snow", "glow", "sled"], ["hat", "cat", "hot"], ["cold", "gold", "cool"], ["ice", "nice", "ink"], ["coat", "boat", "cot"], ["sled", "red", "slid"]];
      const [w, r, x] = U.pick(sets), other = U.pick(sets.filter((s) => s[0] !== w))[2];
      return { title: `Which word rhymes with “${w}”?`, speak: `Which word rhymes with ${w}?`,
        body: `<div class="big">${w}</div>`,
        answers: U.shuffle([{ text: r, correct: true }, { text: x }, { text: other === r || other === x ? "tree" : other }]),
        explain: `“${w}” and “${r}” end with the same sound.` };
    }
  });

  /* ---------- Picking the next question ---------- */
  const player = () => (SD.save && SD.save.player) || null;
  const settings = () => (SD.save && SD.save.settings) || {};
  /** The active player's grade (1-5, default 3) and subject ("ela" | "math" | "both"). */
  Q.grade = () => { const p = player(); return p && p.grade >= 1 && p.grade <= 5 ? p.grade : 3; };
  Q.subject = () => { const p = player(); return (p && p.subject) || "both"; };
  Q.isOn = (s) => (settings().skills || {})[s.id] !== false && !(settings().off || []).includes(Q.code(s.id, "*"));   // off: what a class has switched off, as codes (sync.js)

  /* What a teacher asks for besides, as codes too (sync.js, C.TABLE): focus = asked most, review = now and then, extra = a skill
     of another grade, for one child. Guests have none of them. */
  const ruled = (name, s) => (settings()[name] || []).includes(Q.code(s.id, "*"));
  const added = (s) => { const l = settings().extra; return l && l.length && !isPic(s) ? s.grades.find((g) => l.includes(Q.code(s.id, g))) : undefined; };
  /** The grade to ask skill s at: an added one keeps its own; one that is there both ways gets either. */
  const levelFor = (s, ask) => { const l = Q.level(s.subject, ask), x = added(s); return x && (!s.grades.includes(l) || !Q.isOn(s) || Math.random() < 0.5) ? x : l; };
  /** Questions in a row in a break that normally has `most`. A signed-in child's teacher may want fewer. */
  Q.breakCount = (most) => Math.min(most, (SD.save.account && +settings().qCount) || most);

  /* ---------- Question levels ----------
     How hard the questions are, for math and ELA apart: 1 to 5 (normally the player's grade), or "K", below 1, for a
     child who cannot read yet: spoken questions with picture answers. It is private to the teacher (D60, D73), so the
     save keeps only a code per subject, player.qs = { math, ela }, made like the server's skill codes. "K" is a true
     value on purpose: `q.grade || other` must keep working. */
  const LEVELS = ["K", 1, 2, 3, 4, 5];
  /** The server's code for a pair of names (server/INTERFACE.md): "m0_count:K" -> 8 hex digits. */
  Q.code = function (id, level) {
    let h = 0x811c9dc5;
    for (const c of id + ":" + level) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, "0");
  };
  /* For testing, on this computer only: index.html?qs=math:K,ela:2 */
  const forced = {};
  if (window.location && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    (new URLSearchParams(location.search).get("qs") || "").split(",").forEach((x) => { const [s, l] = x.split(":"), v = LEVELS.find((y) => String(y) === l); if (v) forced[s] = v; });
  }
  /** The active player's question level in "math" or "ela". ask = the grade a game asks for: it counts only where the
      teacher has not set a level apart (a game knows just the looks-like grade). */
  Q.level = function (subject, ask) {
    const c = ((player() || {}).qs || {})[subject];
    return forced[subject] || (c && LEVELS.find((l) => Q.code(subject, l) === c)) || ask || Q.grade();
  };
  /** Set the active player's levels, { math: "K", ela: 2 }. A subject left out, or null, follows the grade. */
  Q.setLevels = function (o) {
    const p = player(); if (!p) return;
    const qs = {}; ["math", "ela"].forEach((s) => { if (LEVELS.includes(o && o[s])) qs[s] = Q.code(s, o[s]); });
    if (Object.keys(qs).length) p.qs = qs; else delete p.qs;
    SD.save.persist(); Q.prepare();
  };
  /** The skills of the "K" level, known before their file is loaded, so that the server's skill codes can be read. */
  Q.PIC_SKILLS = ["m0_count", "m0_number", "m0_next", "m0_compare", "m0_shapes", "m0_add", "m0_sub", "e0_letters", "e0_first", "e0_sounds"];
  const PIC_FILES = ["js/skills/picture_art.js", "js/skills/pictures.js"];
  /* js/ is cached for a year on the live site: these links need the build's ?v= too, like the ones make_web.py stamps. */
  const stamp = () => { const m = document.querySelector('meta[name="snowday-build"]'); return m && m.content ? "?v=" + encodeURIComponent(m.content) : ""; };
  /** Fetch scripts side by side; they run in the order given. */
  const fetchAll = (files) => Promise.all(files.map((f) => new Promise((ok, no) => {
    const s = document.createElement("script"); s.async = false; s.src = f + stamp(); s.onload = ok; s.onerror = () => { s.remove(); no(new Error("could not load " + f)); };
    document.head.appendChild(s);
  }))).catch((e) => { console.warn(e.message); throw e; });
  /** The word problems (js/skills/gen/): too much text for the first load. All grades come together, so that what a
      computer fetches says nothing about the child's level (D73). */
  Q.WORD_FILES = ["word_kit", "word_one", "word_two", "word_three", "word_four", "word_five"].map((f) => `js/skills/gen/${f}.js`);
  let words = null, wordsFailed = -1e9;
  const waits = (s) => !!s.files && !s.ready(), needsWords = () => Q.subject() !== "ela" && Q.level("math") !== "K" && skills.some((s) => waits(s) && (Q.isOn(s) || added(s)));
  /** Fetch them, once. A failed try can be repeated. */
  Q.loadWords = () => words || (words = fetchAll(Q.WORD_FILES).then(() => { bags = {}; }).catch((e) => { words = null; wordsFailed = performance.now(); throw e; }));
  /** The same, unasked: not again at every question while the network is down. */
  const wantWords = () => { if (needsWords() && performance.now() - wordsFailed > 20000) Q.loadWords().catch(() => {}); };
  let pics = null;
  const picsReady = () => !!(byId.m0_count && byId.e0_first);
  const wantsPics = (o) => ["math", "ela"].some((s) => ((o && o.subject) || Q.subject()) !== (s === "math" ? "ela" : "math") && Q.level(s, o && o.grade) === "K");
  /** Fetch the picture questions, once. A failed try can be repeated. */
  Q.loadPictures = function () {
    if (picsReady()) return Promise.resolve();
    return pics || (pics = fetchAll(PIC_FILES).catch((e) => { pics = null; throw e; }));
  };
  /** Have both ready before the first question, for a child who needs them. Nobody else ever downloads them. */
  Q.prepare = function () {
    if (!player()) return;
    if (wantsPics() && !picsReady()) Q.loadPictures().catch(() => {});
    wantWords();
  };

  /**
   * The skills Q.next() picks from for grade/subject/inWorld (defaults: the active player's).
   * The allowed skills come first: turned on, right subject, this grade (or the nearest grade that has one on).
   * Only then inWorld narrows them down, so a game never reaches past the teacher's switches for a short question.
   * A skill still being fetched is left out, but it does count for "nearest": nobody gets another grade's questions meanwhile.
   * Empty = nothing allowed fits. The fallback skills count only while no real skill is installed.
   */
  Q.pool = function (o) {
    o = o || {};
    const subject = o.subject || Q.subject(), level = { math: Q.level("math", o.grade), ela: Q.level("ela", o.grade) };
    const real = skills.filter((s) => !s.fallback);
    // a child at "K" in a subject gets only its picture questions there, and nobody else ever does
    const on = (real.length ? real : skills).filter((s) => Q.isOn(s) && (subject === "both" || s.subject === subject) && isPic(s) === (level[s.subject] === "K") && (s.files || !(s.ready && !s.ready())));
    const dist = (s) => (isPic(s) ? 0 : Math.min.apply(null, s.grades.map((g) => Math.abs(g - level[s.subject]))));
    // skills added for this child come on top, also when the class has them off: then nothing is borrowed from the nearest grade
    const plus = real.filter((s) => added(s) && (subject === "both" || s.subject === subject) && (s.files || !(s.ready && !s.ready())));
    const best = plus.length ? 0 : Math.min.apply(null, on.map(dist));
    return [...new Set(on.filter((s) => dist(s) === best).concat(plus))].filter((s) => (o.late || !waits(s)) && (!o.inWorld || s.inWorld || o.pics && isPic(s)));
  };
  /** True when the player's recent first-try accuracy on this skill is under 75% (4+ tries): it gets 2x weight. */
  Q.isTricky = function (id) {
    if (!SD.save || !SD.save.skillAccuracy) return false;
    const a = SD.save.skillAccuracy(id);
    return a.total >= 4 && a.right / a.total < 0.75;
  };
  function bagKey(o) {
    const p = player(), on = settings().skills || {};
    return [p ? p.id : "-", Q.level("math", o.grade) + "/" + Q.level("ela", o.grade), o.subject || Q.subject(), o.inWorld ? 1 : 0, skills.length, ["off", "focus", "review", "extra"].map((k) => (settings()[k] || []).join()).join("/"), Object.keys(on).filter((k) => on[k] === false).sort().join(",")].join("|");
  }
  function isAudioSafe(q) {
    if (!q || !Array.isArray(q.answers)) return false;
    const bodyOk = !q.body || !/<svg/i.test(q.body) || (typeof q.speak === "string" && q.speak.length > 22);
    const ansOk = !q.answers.some((a) => a.html && !a.say);
    return bodyOk && ansOk && !q.needsEyes;
  }

  function makeQuestion(sk, grade, spot) {      // spot: the letter or sound a picture question should practise
    if (!sk || typeof sk.make !== "function" || waits(sk)) return null;
    let q = null;
    try { q = spot == null ? sk.make(grade) : sk.make(grade, null, spot); } catch (e) { console.error("skill " + sk.id, e); return null; }
    if (!q || !Array.isArray(q.answers) || q.answers.filter((a) => a.correct).length !== 1) {
      if (q) console.warn("skill " + sk.id + " needs exactly one correct answer");
      return null;
    }
    q.skill = sk.id;
    q.subject = sk.subject;
    q.grade = grade;
    q.standard = isPic(sk) ? sk.standard : SD.Standards.code(sk.id, grade);   // the code for the grade asked, "" if there is none
    return q;
  }

  /**
   * Build one normalized question for a specific skillId and optional grade.
   * Uses the same validation and tagging pipeline as Q.next().
   */
  Q.fromSkill = function (skillId, grade) {
    const s = byId[skillId];
    if (!s) return null;
    const lv = levelFor(s), gr = isPic(s) ? "K" : grade || (lv === "K" ? Q.grade() : lv);
    for (let tries = 0; tries < 3; tries++) {
      const q = makeQuestion(s, gr);
      if (q) {
        q.shownAt = performance.now();
        return q;
      }
    }
    return null;
  };

  /**
   * One question for the active player. o = { inWorld, audioSafe, grade, subject } (inWorld:true = short answers for
   * gates/fish/mugs). Returns null when no allowed skill fits.
   * A shuffled bag per filter set lets skills take turns; tricky skills are in the bag twice.
   * The question gets q.skill (id), q.subject, q.grade, and q.standard.
   */
  /* A child with picture questions gets both subjects equally often, and a first-sound or letter-sound question at least in
     every third card (D106). Counted over cards, not per game: some games ask one question at a time. */
  let mix = { who: null, math: 0, ela: 0, quiet: 9 };       // quiet = cards since the last sound question
  function share(pool, who) {
    if (!pool.some(isPic)) return pool;
    if (mix.who !== who) mix = { who, math: 0, ela: 0, quiet: 9 };
    const sounds = pool.filter((s) => s.sound); if (sounds.length && mix.quiet >= 2) return sounds;
    const less = mix.math === mix.ela ? U.pick(["math", "ela"]) : mix.math < mix.ela ? "math" : "ela", part = pool.filter((s) => s.subject === less);
    return part.length ? part : pool;
  }
  function counted(q) {
    lastSkill = q.skill; q.shownAt = performance.now(); mix[q.subject]++; mix.quiet = byId[q.skill].sound ? 0 : mix.quiet + 1;
    const least = Math.min(mix.math, mix.ela); mix.math = Math.min(3, mix.math - least); mix.ela = Math.min(3, mix.ela - least);
    return q;
  }
  let owed = null;     // a picture question whose turn came while a game asked for a short one: { key, id }
  Q.next = function (o) {
    o = Object.assign({}, o);
    const levelOf = (sk) => levelFor(sk, o.grade);      // the same for the pool, the bag and the question itself
    /* The picture questions are still on their way: a question to be filled in. Q.round() waits for it. */
    if (wantsPics(o) && !picsReady()) { Q.loadPictures().catch(() => {}); return o.inWorld ? null : { pending: true, title: "", speak: "", answers: [] }; }
    /* They are only ever on the card. When one is drawn for a game that shows answers in its own world, that game gets
       null, asks again for the card (ctx.nextQuestion) and then gets this one. So both subjects keep their share. */
    o.pics = !!o.inWorld;
    wantWords();
    const all = Q.pool(o); if (!all.length && !o.inWorld && Q.pool(Object.assign({ late: true }, o)).length) return { pending: true, title: "", speak: "", answers: [] };
    if (!all.length || all.every(isPic) && o.inWorld) return null;
    const key0 = bagKey(o), who = key0.split("|").slice(0, 3).join("|");
    if (owed && !o.inWorld) {
      const sk = byId[owed.id], q = owed.who === who && all.includes(sk) ? makeQuestion(sk, "K", owed.spot) || makeQuestion(sk, "K") : null; owed = null;
      if (q) return counted(q);
    }
    const pool = share(all, who), key = pool === all ? key0 : key0 + "|" + pool.map((s) => s.id).join();
    const needAudioSafe = !!(o && o.audioSafe) || !!(SD.Access && SD.Access.is && SD.Access.is("blind"));
    const maxTries = needAudioSafe ? 14 : 6;
    let audioSkips = 0, softFallback = null;
    /* A letter or sound this child missed comes back first, when its turn has come (SD.Practice in pictures.js). */
    const again = SD.Practice && pool.some(isPic) ? SD.Practice.due(pool.filter(isPic).map((s) => s.id), needAudioSafe) : null;
    if (again) {
      if (o.inWorld) { owed = { who, id: again.id, spot: again.spot }; return null; }
      const q = makeQuestion(byId[again.id], "K", again.spot);
      if (q) return counted(q);
    }
    for (let tries = 0; tries < maxTries; tries++) {
      let bag = bags[key];
      if (!bag || !bag.length) {
        bag = [];
        pool.forEach((s) => {
          let n = ruled("focus", s) ? 4 : ruled("review", s) && Math.random() > 0.25 ? 0 : 1; if (n && Q.isTricky(s.id)) n++;
          while (n--) bag.push(s.id);
        });
        if (!bag.length) pool.forEach((s) => bag.push(s.id));
        U.shuffle(bag); bags[key] = bag;
      }
      // avoid the same skill twice in a row when there is a choice
      if (bag.length > 1 && bag[bag.length - 1] === lastSkill) { const j = U.randi(0, bag.length - 2); [bag[j], bag[bag.length - 1]] = [bag[bag.length - 1], bag[j]]; }
      const sk = byId[bag.pop()]; if (!sk) continue;
      if (o.inWorld && isPic(sk)) { owed = { who, id: sk.id }; return null; }
      const q = makeQuestion(sk, levelOf(sk));
      if (!q) continue;
      if (needAudioSafe && !isAudioSafe(q) && audioSkips < 10) {
        audioSkips++;
        if (!softFallback) softFallback = q;
        continue;
      }
      return counted(q);
    }
    if (softFallback) return counted(softFallback);
    // a skill's generator kept failing: any other allowed skill will do
    for (const s of new Set(pool.concat(all))) { const q = o.inWorld && isPic(s) ? null : Q.fromSkill(s.id, levelOf(s)); if (q) return counted(q); }
    return null;
  };
  /**
   * Save the result to the current player's stats. Count only the first try.
   * Accepts (q, firstTryCorrect, responseMs) or (skillId, firstTryCorrect, responseMs, q).
   */
  Q.record = function (qOrSkill, firstTryCorrect, responseMs, qExtra) {
    let q = null, skillId = null;
    if (qOrSkill && typeof qOrSkill === "object") {
      q = qOrSkill;
      skillId = q.skill;
    } else if (typeof qOrSkill === "string") {
      skillId = qOrSkill;
      q = (qExtra && typeof qExtra === "object") ? qExtra : { skill: skillId };
    }
    if (!skillId && (!q || !q.skill)) return;
    skillId = skillId || q.skill;
    if (responseMs == null && q && q.shownAt) responseMs = performance.now() - q.shownAt;
    const ok = !!firstTryCorrect;
    noteRush(ok, q && q.tapMs != null ? q.tapMs : responseMs);
    if (Q.session) { Q.session.total++; if (ok) Q.session.right++; }
    if (SD.save && SD.save.recordAnswer) SD.save.recordAnswer(skillId, ok, responseMs);
    if (q && q.pics && SD.Practice) SD.Practice.note(q, ok);
    if (SD.Remediation && SD.Remediation.recordAnswer && !(q && q.pics)) {     // the refresher lessons are for children who read
      try { SD.Remediation.recordAnswer(skillId, ok, q); } catch (e) {}
    }
    if (SD.MathTools && SD.MathTools.onAnswer) {
      try { SD.MathTools.onAnswer(q, ok); } catch (e) {}
    }
    if (SD.Ach && SD.Ach.track) {
      try { SD.Ach.track("answer", { correct: ok, skillId, subject: q && q.subject, grade: q && q.grade }); } catch (e) {}
    }
  };

  /* ---------- Read-aloud text ---------- */
  const strip = (h) => { const d = document.createElement("div"); d.innerHTML = String(h); return d.textContent.trim(); };
  /** What read-aloud says for one answer choice. */
  Q.choiceSay = function (a) {
    const t = a.say || (a.text != null && a.text !== "" ? String(a.text) : strip(a.html || ""));
    return t.replace(/×/g, " times ").replace(/÷/g, " divided by ").replace(/−/g, " minus ").replace(/(\d)\s*=\s*(\d)/g, "$1 equals $2")
      .replace(/^\s*<\s*$/, "less than").replace(/^\s*>\s*$/, "greater than").replace(/^\s*=\s*$/, "equal to").replace(/\s+/g, " ").trim();
  };
  /** How a picture question says its lines { id, say }: by recordings when every one of them is there, else by the
      computer's voice. Never half and half. */
  Q.spoken = function (q) {
    const C = SD.Clips, all = q.pics ? q.parts.concat(q.answers, q.again, q.miss, q.slow).filter((x) => x.id) : [];
    const rec = !!C && all.length > 0 && all.every((x) => C.playable(x.id));
    return (x) => (!x.id ? x : rec ? { clip: x.id, say: x.say } : x.say);
  };
  /** Speech parts for a question: the stem, and (readChoices on, speakChoices not false) a pause and the choices. */
  Q.speechParts = function (q, withChoices) {
    const line = Q.spoken(q), parts = q.parts ? q.parts.map(line) : [q.speak || q.title];
    parts.clipFail = q.clipFail;               // what to do when a recorded sound in it cannot be played
    parts.choiceAt = {};                       // part index -> answer index, when choices are read one by one
    const forceChoices = SD.Access && SD.Access.is && (SD.Access.is("blind") || SD.Access.is("dyslexia"));
    if (withChoices && q.speakChoices !== false && !q.ownPace && (settings().readChoices !== false || forceChoices || q.pics)) {
      const said = q.answers.map(Q.choiceSay);
      parts.push({ pause: 450 });
      const short = said.every((s) => s.split(" ").length <= 3 && !/[.?!]$/.test(s));
      if (short && said.length > 1 && !q.pics) parts.push("Is it " + said.slice(0, -1).join(", ") + (said.length > 2 ? "," : "") + " or " + said[said.length - 1] + "?");
      else said.forEach((s, i) => { if (i) parts.push({ pause: 250 }); parts.choiceAt[parts.length] = i; parts.push(q.pics ? line(q.answers[i]) : s); });
    }
    return parts;
  };

  /* ---------- The question card ---------- */
  const card = $("qCard");
  let current = null;
  let activeCancel = null;
  const speakerSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>';
  $("qHear").onclick = () => { if (current) { A.unlock(); A.say(Q.speechParts(current, true), true, { asked: true }); } };

  Q.cancel = function () {
    if (typeof activeCancel === "function") {
      const fn = activeCancel;
      activeCancel = null;
      fn();
    }
  };

  const LETTERS = "ABCD", SHAPES = "●▲■★";
  const LOCK_MS = 600;            // a tap this soon after the card appears was not meant for it
  const NEXT_LOCK_MS = 800;       // the second half of a double tap must not skip the explanation
  let keyFn = null;               // keys for the question on the card (null = none)
  /* Rushed wrong taps in a row, whose they are, and whether that child's next question opens with "Take your time!".
     On a shared computer none of it may pass to the next child. */
  let rushed = { id: null, n: 0, slow: false };
  const playerId = () => { const p = player(); return p ? p.id : null; };
  const myRush = () => (rushed.id === playerId() ? rushed : (rushed = { id: playerId(), n: 0, slow: false }));
  if (SD.Access && SD.Access.onChange) SD.Access.onChange(() => { myRush(); relayout(); Q.prepare(); });   // new player or new print size

  /** The least time a child needs to read this question. A faster first tap counts as rushed. */
  Q.minReadMs = function (q) {
    const d = document.createElement("div"); d.innerHTML = q.body || "";
    d.querySelectorAll("svg").forEach((x) => x.remove());
    const text = q.title + (sameText(d, q.title) ? "" : " " + d.textContent);
    return Math.max(800, 120 * text.split(/\s+/).filter(Boolean).length);
  };
  /* Time the page was really on screen, in ms. Waits count this one: a wait cannot run out in a hidden tab. */
  let hiddenAt = document.hidden ? performance.now() : null, hiddenFor = 0;
  window.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (hiddenAt == null) hiddenAt = performance.now(); }
    else if (hiddenAt != null) { hiddenFor += performance.now() - hiddenAt; hiddenAt = null; }
  });
  Q.shownMs = () => (hiddenAt == null ? performance.now() : hiddenAt) - hiddenFor;
  /** Run fn after ms on screen. Returns a function that calls it off. */
  function afterShown(ms, fn) {
    const end = Q.shownMs() + ms; let t = 0;
    const go = () => { const left = end - Q.shownMs(); if (left <= 5) fn(); else t = setTimeout(go, document.hidden ? Math.max(300, left) : left); };
    t = setTimeout(go, ms);
    return () => clearTimeout(t);
  }
  /**
   * Seconds the next question's answers must wait, because this child has just rushed several wrong answers. The numbers
   * are SD.Games.REWARDS.rush: "some" fast wrong answers among the last "of" = wait, "many" = longWait. The record is in
   * the player's save, so it holds from game to game, after a reload and in every tab. Slow answers and right ones push
   * the fast wrong ones out. A child who reads never meets it. A child who answers within 3 s meets it on about 1 in 300
   * questions when 95% are right, on 1 in 40 at 90%, on 1 in 7 at 80% (measured in tests/payouts.test.mjs).
   */
  Q.rushWait = function () {
    const R = SD.Games && SD.Games.REWARDS && SD.Games.REWARDS.rush; if (!R || !SD.save || !SD.save.hasteOf) return 0;
    const n = SD.save.hasteOf().slice(-R.of).filter(Boolean).length;
    return n >= R.many ? R.longWait : n >= R.some ? R.wait : 0;
  };
  /** Remember one answer. ms = time from when it could be given to the first tap. */
  function noteRush(ok, ms) {
    const R = SD.Games && SD.Games.REWARDS && SD.Games.REWARDS.rush;
    if (R && SD.save && SD.save.noteHaste) SD.save.noteHaste(!ok && ms < R.secs * 1000);
  }
  /** Count a wrong tap; true when it is the third rushed one in a row (the count then starts again). */
  function countRush(isRushed) {
    const r = myRush();
    r.n = isRushed ? r.n + 1 : 0;
    if (r.n < 3) return false;
    r.n = 0; return true;
  }
  /** A pale cover on a button that draws back over ms: the button "fills up" until it works. */
  function fillUp(btn, ms) {
    const x = document.createElement("span"); x.className = "q-fill"; x.setAttribute("aria-hidden", "true");
    x.style.cssText = "position:absolute;inset:0;border-radius:inherit;background:rgba(255,255,255,.5);transform-origin:100% 50%;pointer-events:none";
    btn.appendChild(x);
    if (!x.animate) return;
    const from = Q.shownMs(), run = x.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: ms, fill: "forwards" });
    const back = () => { if (!x.isConnected) document.removeEventListener("visibilitychange", back); else run.currentTime = Math.min(ms, Q.shownMs() - from); };   // it stood still while the page was hidden
    document.addEventListener("visibilitychange", back);
  }
  /** Run fn once the browser has really painted (a slow computer can take a second), or after 1.5 s at the latest. */
  function afterPaint(fn) {
    let ran = false; const go = () => { if (!ran) { ran = true; fn(); } };
    requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 1500);
  }
  function closeCard() {
    const had = card.contains(document.activeElement);
    card.classList.remove("open", "need-tap"); card.querySelectorAll(".q-tap").forEach((x) => x.remove()); current = null; keyFn = null; onRelayout = null; A.hush();
    if (had) {
      document.activeElement.blur();
      if (focusBack && focusBack.isConnected && !focusBack.disabled && focusBack.getClientRects().length) focusBack.focus({ preventScroll: true });
    }
    focusBack = null;
  }
  let focusBack = null;           // what had the focus before the card opened
  function openCard() {
    const f = document.activeElement;
    if (!Q.isOpen() && f && f !== document.body && !card.contains(f)) focusBack = f;
    if (!card.querySelector(".q-home")) addHome();
    card.classList.add("open");
  }
  /* The card can cover the Home button at the top of the screen, so it has its own. It asks before leaving, like that one. */
  function addHome() {
    const h = $("homeBtn"), b = document.createElement("button");
    b.className = "icon-btn q-home"; b.type = "button"; b.setAttribute("aria-label", "Go back");
    b.innerHTML = h ? h.innerHTML : "🏠";
    b.onclick = () => { if (h && Q.isOpen()) h.click(); };
    card.querySelector(".q-head").prepend(b);
  }
  /** Tab goes round the card (and a chart or whiteboard opened over it), never to the game behind. */
  function trapTab(e) {
    const list = [card, $("mathBoard"), $("mathToolsDock")].filter((x) => x && !x.hidden)
      .reduce((all, x) => all.concat(Array.from(x.querySelectorAll('button,input,select,[tabindex="0"]'))), [])
      .filter((x) => !x.disabled && x.getClientRects().length);
    if (!list.length) return;
    const at = list.indexOf(document.activeElement), n = list.length;
    e.preventDefault(); e.stopPropagation();
    list[at < 0 ? (e.shiftKey ? n - 1 : 0) : (at + (e.shiftKey ? n - 1 : 1)) % n].focus({ preventScroll: true });
  }

  /**
   * One extra question out in town (Santa's), on the normal card, one try. The caller pauses the game and pays.
   * o = { question, place: "santa", visit, onAnswer(right) }. It is recorded like any other, and once more in the queue
   * for the server with its place (skill and level only as the server's code, D73), so that reports can tell it from a game's questions. Resolves like Q.round.
   */
  Q.bonus = function (o) {
    const q = o.question, t0 = performance.now(); q.place = o.place;
    return Q.round({
      count: 1, question: q,
      onAnswer(right) {
        const p = player();
        if (p) {
          p.pendingSync.push({ type: "answer", place: o.place, visit: o.visit, code: Q.code(q.skill, q.grade), right, ms: Math.round(performance.now() - t0), day: SD.save.dayKey(), t: Date.now() });
          if (p.pendingSync.length > 200) p.pendingSync.splice(0, p.pendingSync.length - 200);
          SD.save.persist(true);
        }
        if (o.onAnswer) o.onAnswer(right);
      }
    });
  };

  /**
   * Show a question break.
   * o = { count, retry:false, onAnswer(firstTry)? , inWorld?, audioSafe?, question?, nextLockMs? }
   *   question     ask this question object first (from ctx.nextQuestion) instead of drawing one
   *   retry:false  one try each; a wrong answer shows the right one and explains (best for time-bank games)
   *   retry:true   keep trying until right; only first tries count as correct
   *   A signed-in child's teacher decides over both (settings.secondTry): one more try on every card, or none, also for pictures.
   *   nextLockMs   after a wrong answer, how long the explanation stays before Next works (Next fills up meanwhile).
   *                In audio (blind) rounds Next also waits until the explanation has been spoken.
   * Resolves { correct, total, results:[{skill, correct, ms}] }.
   * With every skill off it asks nothing: the card says "Your teacher is picking questions" (once per game) and
   * resolves { correct:0, total:0, results:[], none:true }.
   */
  Q.round = function (o) {
    o = o || {};
    if (SD.TTS && SD.TTS.loadQIndex && SD.TTS.status && !SD.TTS.status().qIndexLoaded) SD.TTS.loadQIndex();
    const total = o.count || (SD.save && SD.save.settings.qCount) || 5, retry = !!o.retry;
    Q.cancel();
    return new Promise((resolve) => {
      let i = 0, correct = 0, settled = false; const results = [];
      let stopVoice = null, advTimer = null, advOff = null, advKeyFn = null;

      const stopInputs = () => {
        if (stopVoice) { try { stopVoice(); } catch (e) {} stopVoice = null; }
        if (SD.Voice && SD.Voice.stop) SD.Voice.stop();
        if (SD.Access && SD.Access.stopScan) SD.Access.stopScan();
        clearTimeout(advTimer); advTimer = null; if (advOff) { advOff(); advOff = null; }
        if (advKeyFn) { window.removeEventListener("keydown", advKeyFn, true); advKeyFn = null; }
      };

      activeCancel = () => {
        if (settled) return;
        settled = true;
        stopInputs();
        if (SD.Whiteboard && SD.Whiteboard.close) SD.Whiteboard.close();
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null, null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
        const qbb = $("qBoardBtn"); if (qbb) qbb.hidden = true;
        closeCard();
        resolve({ correct, total, results });
      };

      /** Nothing may be asked: say so on the card, with one OK button. */
      const showNone = () => {
        const end = () => {
          if (settled) return;
          settled = true; activeCancel = null; stopInputs();
          closeCard();
          resolve({ correct, total: results.length, results, none: true });
        };
        if (Q.session && Q.session.noneShown) { end(); return; }
        if (Q.session) Q.session.noneShown = true;
        const q = current = { title: Q.NONE_TEXT, speak: Q.NONE_TEXT + ".", speakChoices: false, answers: [] };
        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null, null);
        if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
        const qbb = $("qBoardBtn"); if (qbb) qbb.hidden = true;
        $("qCount").textContent = "❄️"; $("qTitle").textContent = q.title;
        $("qBody").innerHTML = ""; $("qBody").classList.remove("dup"); $("qAnswers").innerHTML = ""; setFeed(); $("qFeed").textContent = "No questions right now.";
        const nb = $("qNext"); nb.textContent = "OK"; nb.hidden = false; nb.removeAttribute("aria-disabled"); keyFn = null; onRelayout = null;
        nb.onclick = () => { A.unlock(); A.sfx.tap(); end(); };
        openCard(); layoutCard("No questions right now.", "OK");
        const Acc = SD.Access, scan = Acc && Acc.current ? Acc.current().switchScan : 0;
        if (Acc && Acc.announce) Acc.announce(q.speak);
        A.say(Q.speechParts(q, false), !!(Acc && Acc.is && Acc.is("blind")));
        advKeyFn = (e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          const cf = $("confirm"), st = $("settings");
          if ((cf && !cf.hidden) || (st && !st.hidden)) return;
          e.preventDefault(); e.stopPropagation(); nb.click();
        };
        window.addEventListener("keydown", advKeyFn, true);
        if (scan > 0 && Acc.startScan) Acc.startScan([nb], () => nb.click());
      };

      /** Put a new question in the place of q (the same object: the caller may hold on to it) and show it; null = none. */
      const refill = (q, n) => {
        if (settled) return;
        if (!n || n.pending) { showNone(); return; }
        const place = q.place; Object.keys(q).forEach((k) => { delete q[k]; }); Object.assign(q, n); if (place) q.place = place;
        redo = q; nextQ();
      };
      const draw = (o2) => Q.next(Object.assign({ audioSafe: !!o.audioSafe }, o2));
      let redo = null;
      const nextQ = () => {
        if (settled) return;
        stopInputs();
        if (SD.Whiteboard && SD.Whiteboard.close) SD.Whiteboard.close();
        if (i >= total) {
          settled = true;
          activeCancel = null;
          if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null, null);
          if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
          const qbb = $("qBoardBtn"); if (qbb) qbb.hidden = true;
          closeCard();
          setTimeout(() => resolve({ correct, total, results }), 350);
          return;
        }
        const q = redo || (i === 0 && o.question) || (o.inWorld && draw({ inWorld: true })) || draw(); redo = null;
        if (!q) { showNone(); return; }
        if (q.pending) {      // at most 12 s, then the child may go on without it
          Promise.race([wantsPics() && !picsReady() ? Q.loadPictures() : Q.loadWords(), new Promise((ok) => setTimeout(ok, 12000))]).catch(() => {}).then(() => refill(q, draw()));
          return;
        }
        // tries after a wrong answer. A picture question has them unless the teacher says no
        const second = settings().secondTry; let more = second === false ? 0 : retry || q.pics ? Infinity : second ? 1 : 0; const endless = more > 1;
        o.retry = more > 0;              // games.js reads this for the coins
        current = q; let tries = 0, done = false, firstMs = null;
        const Acc = SD.Access;
        const blind = !!(Acc && Acc.is && Acc.is("blind"));
        const dyslexia = !!(Acc && Acc.is && Acc.is("dyslexia"));
        const mustHear = blind || dyslexia || !!q.pics;      // spoken even when read-aloud is off
        if (q.pics) q.clipFail = () => { mix.quiet = 9; if (current === q && !done && !tries) refill(q, draw({ subject: q.subject })); };   // never a silent card
        const voiceOn = !!(Acc && Acc.is && Acc.is("voice"));
        const scanRate = Acc && Acc.current ? Acc.current().switchScan : 0;
        const assisted = blind || voiceOn || scanRate > 0;      // these answer without tapping: no tap locks for them
        const guard = Q.rushWait() * 1000, minRead = Q.minReadMs(q);
        const slow = guard > 0 || (myRush().slow && !assisted); rushed.slow = false;

        card.classList.toggle("g-low", Q.grade() <= 2);     // the grade the child is shown as, never the question's: that is private (D60)
        card.classList.toggle("q-pics", !!q.pics);
        $("qCount").textContent = `${i + 1}/${total}`;
        const qt = $("qTitle");
        qt.textContent = q.title; qt.tabIndex = -1;
        qt.classList.toggle("read-ruler", dyslexia);
        const qb = $("qBody"); qb.innerHTML = q.body || "";
        qb.classList.toggle("dup", sameText(qb, q.title));     // a body that only repeats the title is dropped
        setFeed();
        const nb = $("qNext"); nb.hidden = true; nb.removeAttribute("aria-disabled");
        const box = $("qAnswers"); box.innerHTML = "";
        // Answers wait until the card has been on screen for a moment. A tap that began before that does nothing.
        let ready = assisted && !guard, callOff = null, openAt = null;     // openAt = when they could first be tapped (Q.shownMs)
        const unlockIn = (ms) => {
          if ((assisted && !guard) || done) return;
          ready = false; box.classList.add("wait"); if (callOff) callOff();
          callOff = afterShown(ms, () => {
            if (current !== q) return;
            ready = true; box.classList.remove("wait", "slow"); if (openAt == null) openAt = Q.shownMs();
            if (assisted) bindChoiceInputs();
            if ($("qFeed").classList.contains("slow")) setFeed();
          });
        };
        const takeYourTime = (ms) => {
          $("qFeed").className = "feedback slow"; $("qFeed").innerHTML = '<b class="fb-word">⏳ Take your time!</b>';
          box.classList.add("slow"); unlockIn(ms || 2000);
        };
        const SLOW_SAY = [q.pics ? Q.spoken(q)(q.slow) : "Take your time!", { pause: 350 }];
        box.classList.toggle("wait", !ready); box.classList.remove("slow");
        const canHear = q.speakChoices !== false;

        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(q, "card");
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(q);
        const qBoardBtn = $("qBoardBtn");
        if (qBoardBtn) qBoardBtn.hidden = !(SD.Whiteboard && SD.Whiteboard.canShow && SD.Whiteboard.canShow(q));

        // the longest answer sets the size for every button in this question
        const longest = Math.max.apply(null, q.answers.map((a) => (a.html ? 0 : String(a.text).length)));
        const size = longest > 16 ? "long" : longest > 5 ? "mid" : "";
        // sentences (over 16 characters) go two to a row, or one to a row when they are long (see layoutCard)
        box.dataset.size = size === "long" && longest > 38 ? "rows" : size;

        let gone = false;
        const advanceNow = () => {
          if (gone) return; gone = true;      // two quick taps on Next are one Next
          stopInputs();
          i++;
          nextQ();
        };

        const bindChoiceInputs = () => {
          stopInputs();
          if (done || !ready && assisted) return;      // they are bound when the answers open
          if (SD.Voice && (voiceOn || blind)) {
            stopVoice = SD.Voice.listenChoices({
              items: q.answers.map((ans) => ({
                label: ans.text != null ? String(ans.text) : Q.choiceSay(ans),
                aliases: [Q.choiceSay(ans), ans.say].filter(Boolean),
                onPick() {
                  if (done) return;
                  if (ans.el && !ans.el.disabled) ans.el.click();
                  else bindChoiceInputs();
                }
              })),
              allowWordMatch: q.speakChoices !== false,
              prompt: q.speak || q.title,
              onCommand(cmd) {
                if (cmd === "repeat") {
                  A.unlock();
                  A.say(Q.speechParts(q, true), true);
                } else if (cmd === "choices") {
                  A.unlock();
                  const msg = q.answers.map((ans, k) => `Choice ${k + 1}${q.speakChoices !== false ? ": " + Q.choiceSay(ans) : ""}`).join(". ");
                  A.say(msg, true);
                } else if (cmd === "slower" || cmd === "faster") {
                  if (SD.save && SD.save.settings) {
                    const rates = SD.save.RATES || [0.8, 0.93, 1.05];
                    const curR = SD.save.settings.speechRate || 0.93;
                    let idx = rates.reduce((b, r, j) => (Math.abs(r - curR) < Math.abs(rates[b] - curR) ? j : b), 1);
                    idx = cmd === "slower" ? Math.max(0, idx - 1) : Math.min(rates.length - 1, idx + 1);
                    SD.save.settings.speechRate = rates[idx];
                    SD.save.persist();
                    A.say(cmd === "slower" ? "Reading slower." : "Reading faster.", true);
                  }
                } else if (cmd === "exit") {
                  stopInputs();
                  const hb = $("homeBtn");
                  if (hb) hb.click();
                  else if (SD.Games && SD.Games.quit) SD.Games.quit();
                }
              }
            });
          }
          if (scanRate > 0 && Acc && Acc.startScan) {
            Acc.startScan(q.answers.map((ans) => ans.el), (el) => {
              if (!done && el && !el.disabled) el.click();
            });
          }
        };

        q.answers.forEach((a, idx) => {
          const w = document.createElement("div"); w.className = "ans-wrap";
          const b = document.createElement("button"); b.className = "ans";
          if (a.html) { b.innerHTML = a.html; b.classList.add("pic"); }
          else {
            const t = document.createElement("span"); t.className = "ans-t"; t.textContent = a.text;
            b.appendChild(t); if (size) b.classList.add(size);
          }
          const cb = document.createElement("span");
          cb.className = "cb-badge";
          cb.setAttribute("aria-hidden", "true");
          cb.innerHTML = `${LETTERS[idx] || idx + 1}<span class="cb-shape">${SHAPES[idx] || ""}</span>`;
          b.prepend(cb);
          b.setAttribute("aria-label", `Choice ${idx + 1}: ${Q.choiceSay(a)}`);
          a.el = b; a.wrap = w;
          if (canHear) {
            const s = document.createElement("button"); s.className = "ans-say"; s.innerHTML = speakerSvg;
            s.setAttribute("aria-label", "Hear this answer");
            s.onclick = (e) => { e.stopPropagation(); A.unlock(); A.say(q.pics ? [Q.spoken(q)(a)] : Q.choiceSay(a), true, { asked: true }); };
            w.appendChild(s);
          }
          w.appendChild(b);
          b.onclick = () => {
            if (done || !ready || b.disabled || card.classList.contains("need-tap")) return; tries++; A.unlock(); A.hush();
            const now = performance.now(); q.tries = tries; q.last = a; if (tries < 3) q[tries === 1 ? "picked" : "picked2"] = a;   // for the answer log
            if (firstMs == null) { firstMs = Math.round(now - t0); q.tapMs = Math.round(openAt == null ? now - t0 : Q.shownMs() - openAt); q.rushed = !assisted && firstMs < minRead; }
            const hasty = !assisted && (tries === 1 ? q.rushed : now - lastTap < 800);
            lastTap = now;
            const slowDown = countRush(hasty && !a.correct);
            if (a.correct) {
              done = true; stopInputs(); b.classList.add("right"); badge(a, true); lock(); A.sfx.right(); fill(q); refitBody();
              const first = tries === 1; if (first) correct++;
              results.push({ skill: q.skill, correct: first, ms: firstMs, rushed: !!q.rushed }); Q.record(q, first, firstMs);
              const winWord = first ? "Yes!" : "That’s it!";
              setFeed("good", winWord, ""); confetti(b); kidReact(first ? "cheer" : "hop");
              if (Acc && Acc.cue) Acc.cue("🎉", first ? "Correct!" : "Got it!");
              if (Acc && Acc.announce) Acc.announce(winWord);
              if (o.onAnswer) o.onAnswer(first);
              if (blind) {
                let moved = false;
                const goNext = () => { if (!moved) { moved = true; advanceNow(); } };
                advKeyFn = (e) => {
                  if (e.key === "Enter" || e.key === " " || e.code === "Space") { e.preventDefault(); e.stopPropagation(); goNext(); }
                };
                window.addEventListener("keydown", advKeyFn, true);
                const tok = A.say(winWord, true, { onDone: () => { clearTimeout(advTimer); advTimer = setTimeout(goNext, 450); } });
                advTimer = setTimeout(goNext, tok ? 3500 : 1200);
              } else {
                advOff = afterShown(1100, advanceNow);
              }
            } else {
              b.classList.add("wrong"); badge(a, false); b.disabled = true; A.sfx.wrong(); kidReact("oops");
              if (Acc && Acc.cue) Acc.cue("💡", "Not quite");
              if (more > 0) {
                more--; setFeed("bad", "Not quite.", "Try again!");
                if (slowDown) A.say([q.pics ? Q.spoken(q)(q.miss) : "Not quite."].concat(SLOW_SAY, dyslexia || q.pics ? Q.speechParts(q, true) : []), !!q.pics || dyslexia && A.on);
                else A.say(q.pics ? Object.assign([Q.spoken(q)(q.again), { pause: 350 }].concat(Q.speechParts(q, false)), { clipFail: q.clipFail }) : "Not quite. Try again!", mustHear);
                if (Acc && Acc.announce) Acc.announce("Not quite. Try again!");
                if (slowDown) takeYourTime();
                bindChoiceInputs();
                return;
              }
              done = true; rushed.slow = slowDown; stopInputs(); lock(); fill(q); results.push({ skill: q.skill, correct: false, ms: firstMs, rushed: !!q.rushed }); Q.record(q, false, firstMs);
              q.answers.forEach((x) => { if (x.correct) { x.el.classList.add("reveal"); badge(x, true); } });
              const expParts = ["Not quite.", a.feedback || "", q.explainSay || strip(q.explain || "")].filter(Boolean);
              const expSay = expParts.join(" ");
              setFeed("info", "Not quite.", reason(a.feedback));
              A.say(expParts, mustHear);
              if (Acc && Acc.announce) Acc.announce(expSay);
              if (o.onAnswer) o.onAnswer(false);
              nb.textContent = nextLabel; nb.hidden = false; refitBody();
              const nextAt = Q.shownMs(), hold = o.nextLockMs || 0, lockMs = hold || (assisted ? 0 : NEXT_LOCK_MS);
              let spoken = !(hold && blind), early = false;
              const mayGo = () => spoken && Q.shownMs() - nextAt >= lockMs - 20;
              nb.onclick = () => { if (!mayGo()) { early = true; return; } A.sfx.tap(); advanceNow(); };
              const opened = () => {
                if (current !== q || gone || !mayGo()) return;
                nb.classList.remove("wait"); nb.removeAttribute("aria-disabled"); nb.querySelectorAll(".q-fill").forEach((x) => x.remove());
                if (early && scanRate > 0) nb.click();       // a switch press is hard work: it counts even when early
              };
              if (hold) { nb.setAttribute("aria-disabled", "true"); fillUp(nb, hold); } else nb.classList.toggle("wait", lockMs > 0);
              afterShown(lockMs, opened);
              if (!spoken) {
                const said = () => { spoken = true; opened(); };
                if (A.onIdleSpeech) A.onIdleSpeech(said); else said();
                setTimeout(said, 25000);                     // speech that never reports its end must not lock the card
              }
              if (!blind && !(scanRate > 0)) nb.focus({ preventScroll: true });      // those two have their own Next keys below
              if (blind || scanRate > 0) {
                advKeyFn = (e) => {
                  if (e.key === "Enter" || e.key === " " || e.code === "Space") {
                    const cf = $("confirm"), st = $("settings");
                    if ((cf && !cf.hidden) || (st && !st.hidden)) return;
                    e.preventDefault(); e.stopPropagation(); nb.click();
                  }
                };
                window.addEventListener("keydown", advKeyFn, true);
                if (scanRate > 0 && Acc && Acc.startScan) Acc.startScan([nb], () => nb.click());
              }
            }
          };
          box.appendChild(w);
        });
        const nextLabel = i + 1 >= total ? "Done" : "Next";
        // one or two steps stand on a line each
        const plainly = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), lines = q.model && !q.pics && q.model.steps.length < 3 ? q.model.steps.map((s) => plainly(s.say)) : [];
        const how = lines.length && lines.join(" ") === q.explain ? lines.map((s) => `<span class="q-line">${s}</span>`).join(" ") : q.explain || "";
        const reason = (about) => `${about ? about + " " : ""}<span class="q-why">${how}</span>`;      // the mistake, if it is a known one, then how it is done
        const place = () => { if (!done) layoutCard(endless ? "Try again!" : reason(q.answers.map((a) => a.feedback || "").sort((x, y) => y.length - x.length)[0]), nextLabel); else refitBody(); };
        openCard(); place();
        onRelayout = () => { place(); if (!done && ready) unlockIn(LOCK_MS); };    // the answers may have moved
        qt.focus({ preventScroll: true });
        let t0 = performance.now(), lastTap = 0;
        if (!assisted) afterPaint(() => { if (current === q && !done) { t0 = performance.now(); if (!slow) unlockIn(LOCK_MS); } });
        keyFn = assisted ? null : (e) => {           // voice, switch and blind modes have their own keys
          const k = e.key.toLowerCase(), n = "1234".includes(k) ? +k - 1 : "abcd".indexOf(k);
          if (k === "enter" || k === " ") {
            if (e.repeat) e.preventDefault();        // a held key answers once
            else if (!nb.hidden && !(e.target && e.target.closest && e.target.closest("button"))) { e.preventDefault(); nb.click(); }
          } else if (k === "r") $("qHear").click();
          else if (n >= 0 && q.answers[n]) { if (!done) q.answers[n].el.focus({ preventScroll: true }); }
          else return;
          e.stopPropagation();                       // the game under the card steers with some of these keys
        };
        const btns = q.answers.map((a) => a.el), parts = Q.speechParts(q, true);
        const glow = (n) => btns.forEach((b, j) => b.classList.toggle("reading", j === n && !done));
        if (Acc && Acc.announce) Acc.announce(q.speak || q.title);
        // long choices are read one by one: light up each one while it is read
        /* A picture question must be heard. When nothing has started to speak after a while (the browser wants a tap first), or
           the class setting questionVoice is "tap", a big button covers the answers until it is tapped. If there is still no
           voice after two taps it stays away: the child is never locked out. */
        let heard = false, taps = 0, listen = null;
        const untap = () => { card.classList.remove("need-tap"); card.querySelectorAll(".q-tap").forEach((x) => x.remove()); };
        const hearing = (p, asked) => {
          if (listen) listen(); heard = false;
          const quiet = () => { if (current === q && !done && !heard) needTap(); };
          listen = afterShown(2500, quiet);
          A.say(p, true, { asked, onPart: (k) => { heard = true; untap(); glow(p.choiceAt && p.choiceAt[k] != null ? p.choiceAt[k] : -1); }, onDone: () => { glow(-1); quiet(); } });
        };
        const needTap = () => {
          if (assisted || taps >= 2 || card.querySelector(".q-tap")) return;
          const t = document.createElement("button"); t.type = "button"; t.className = "q-tap"; t.setAttribute("aria-label", "Tap to hear the question"); t.innerHTML = speakerSvg;
          t.onclick = () => { taps++; untap(); A.unlock(); if (ready) unlockIn(LOCK_MS); hearing(Q.speechParts(q, true), true); };
          card.classList.add("need-tap"); card.appendChild(t); t.focus({ preventScroll: true });
        };
        untap();
        if (q.pics) {
          if (slow) takeYourTime(guard);
          if ((settings().questionVoice === "tap" || A.quiet()) && !assisted) needTap();
          else hearing(slow ? Object.assign(SLOW_SAY.concat(parts), { clipFail: q.clipFail }) : parts);
        } else if (slow) { takeYourTime(guard); A.say(SLOW_SAY.concat(parts), blind || (dyslexia && A.on)); }
        else A.say(parts, mustHear, { onPart: (k) => glow(parts.choiceAt[k] != null ? parts.choiceAt[k] : -1), onDone: () => glow(-1) });
        bindChoiceInputs();
      };
      nextQ();
    });
  };
  function lock() { $("qAnswers").querySelectorAll(".ans,.ans-say").forEach((b) => (b.disabled = true)); }
  /** True when the body says the same as the title (ignoring the blank, spaces and punctuation). */
  function sameText(body, title) {
    if (!body.firstChild || body.querySelector("svg,img")) return false;
    const c = body.cloneNode(true); c.querySelectorAll("[data-fill]").forEach((f) => (f.textContent = ""));
    const n = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ""), b = n(c.textContent);
    return !!b && b === n(title);
  }
  function fill(q) {
    $("qBody").classList.remove("dup");     // a dropped fill-in sentence comes back, completed
    const f = $("qBody").querySelector("[data-fill]"), c = q.answers.find((a) => a.correct);
    if (f && c) { if (c.html) f.innerHTML = c.html; else f.textContent = c.text; f.classList.add("filled"); }
  }
  /* Shared right / wrong language: a tick or cross badge on the button's corner, then the feedback row:
     icon, a bold "Yes!" or "Not quite.", and the reason. Shape and words carry it; color only helps. */
  const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
  const CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" aria-hidden="true"><path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/></svg>';
  function badge(a, ok) {
    if (!a.wrap || a.wrap.querySelector(".ans-badge")) return;
    const s = document.createElement("span"); s.className = "ans-badge " + (ok ? "ok" : "no"); s.innerHTML = ok ? TICK : CROSS; a.wrap.appendChild(s);
  }
  /** kind "good" | "bad" | "info" (wrong, with the reason); word in the display font; html = the explanation. No args clears the row. */
  function setFeed(kind, word, html) {
    const f = $("qFeed"); f.className = "feedback " + (kind || "");
    f.innerHTML = kind ? `<span class="fb-icon">${kind === "good" ? TICK : CROSS}</span><span class="fb-text"><b class="fb-word">${U.esc(word)}</b>${html || ""}</span>` : "";
  }
  /* ---------- Fitting the card to the window ----------
     The answers and the Next button must always be on screen, whatever the question, window, zoom or print size.
     layoutCard() tries the full size first, then a smaller picture, then the picture beside the answers, then smaller
     text, and takes the first that fits. It runs before the card is painted and saves room for the explanation.
     Nothing to be read gets too small: passages stay at 18 px or more, and numbers and labels in pictures at LABEL_PX
     (about 16 real pixels at 150% zoom; the clock is then 110 px wide). If even that does not fit, the body scrolls. */
  const WORD_PX = 18, LABEL_PX = 11;
  let bodyLeast = 0.5;            // the smallest --bz the body on the card may have
  let onRelayout = null;          // re-places the open card (window resized, a font arrived, print size changed)
  const setVar = (k, v) => card.style.setProperty(k, v);
  const over = (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  const bodyShown = () => { const b = $("qBody"); return !!b.firstChild && !b.classList.contains("dup"); };

  /** Shrink answer text until every word fits its button (one size for the whole set). Returns the size it kept
      (1 = full size), or 0 when a word is too long even at 18 px. */
  function fitAnswers() {
    const list = Array.from($("qAnswers").querySelectorAll(".ans-t"));
    list.forEach((t) => (t.style.fontSize = ""));
    if (!list.length) return 1;
    const full = parseFloat(getComputedStyle(list[0]).fontSize) || 40; let px = full;
    const wide = () => list.some((t) => t.scrollWidth > t.clientWidth + 1);
    while (wide() && px > 18) { px = Math.max(18, px * 0.93); list.forEach((t) => (t.style.fontSize = px + "px")); }
    return wide() ? 0 : px / full;
  }
  function bodyFits() {
    const b = $("qBody"), kid = b.firstElementChild;      // measured by its box: tall glyphs hang over a tight line
    return !bodyShown() || ((!kid || kid.getBoundingClientRect().height <= b.clientHeight + 1) && b.scrollWidth <= b.clientWidth + 1);
  }
  function cardFits() {
    const head = card.querySelector(".q-head").getBoundingClientRect(), box = $("qAnswers");
    return !over(card) && bodyFits() && (!box.firstChild || box.getBoundingClientRect().top >= head.bottom - 1);
  }
  /** Largest body size between lo and hi that fits; false when even lo does not. */
  function fitBody(lo, hi) {
    const at = (z) => { setVar("--bz", z.toFixed(3)); return cardFits(); };
    if (at(hi)) return true;
    if (!bodyShown() || lo >= hi || !at(lo)) return false;
    for (let g = 0; g < 5; g++) { const m = (lo + hi) / 2; if (at(m)) lo = m; else hi = m; }
    return at(lo);
  }
  function layoutCard(explain, nextLabel) {
    const box = $("qAnswers"), foot = card.querySelector(".q-foot"), n = box.children.length, size = box.dataset.size;
    const H = window.innerHeight, low = H <= 520, tall = Math.min(H - 20, 900), normal = low ? tall : Math.min(Math.round(H * 0.86), 720);
    const cols = (side) => {
      if (size === "rows") return 1;
      const w = side ? Math.min(620, window.innerWidth / 2) : Math.min(1000, window.innerWidth);
      if (size === "long") return w >= 680 ? 2 : 1;
      return w >= 780 ? n : n === 4 ? (w >= 400 ? 2 : 1) : w >= 560 ? n : 1;
    };
    // a stand-in for the foot after a wrong answer, never painted: it shows how much room the explanation takes
    const ghost = document.createElement("div"); ghost.className = "q-foot"; ghost.setAttribute("aria-hidden", "true"); ghost.style.visibility = "hidden";
    ghost.innerHTML = `<div class="feedback"><span class="fb-icon"></span><span class="fb-text"><b class="fb-word">Not quite.</b>${explain || ""}</span></div><span class="btn green">${nextLabel}</span>`;
    foot.style.minHeight = ""; $("qBody").classList.remove("scroll"); $("qBody").removeAttribute("tabindex"); card.appendChild(ghost);
    const words = Array.from($("qBody").querySelectorAll(".ela-card,.ela-sent"));
    const lp = parseFloat(getComputedStyle(card).getPropertyValue("--lp")) || 1;
    setVar("--bz", 1);
    const labels = Array.from($("qBody").querySelectorAll("svg text")).filter((t) => /[\w?]/.test(t.textContent)).map((t) => {   // not the emoji in arrays
      const s = t.ownerSVGElement, r = s.getBoundingClientRect(), v = s.viewBox.baseVal;
      return parseFloat(t.getAttribute("font-size")) * Math.min(r.height / v.height, r.width / v.width);
    });
    const smallest = (list, px) => (list.length ? px / Math.min.apply(null, list) : 0);
    const least = bodyLeast = Math.max(Math.min(1, smallest(words.map((e) => parseFloat(getComputedStyle(e).fontSize)), WORD_PX)), smallest(labels, LABEL_PX), words.length ? 0 : 0.5);
    const attempt = (side, k, h, lo) => {
      card.classList.toggle("q-side", side); setVar("--k", k); setVar("--mh", h + "px");
      const c = cols(side) || 1; setVar("--cols", c);
      let kept = fitAnswers();
      if (kept < 0.8 && c > 2) { setVar("--cols", c === 4 ? 2 : 1); kept = fitAnswers(); }   // long words get wider buttons
      return kept > 0 && fitBody(Math.max(lo, least), Math.max(least, lp * (side && words.length ? 1.35 : 1)));   // short passages grow into the space beside the answers
    };
    const sideOk = bodyShown() && window.innerWidth >= 700;
    const plan = [];
    // smaller words come before a picture under 70% of its size
    [[normal, [1, 0.9, 0.8], 0.7], [tall, [0.9, 0.8, 0.7, 0.6], 0.7], [tall, [0.8, 0.7, 0.6, 0.5], 0.5]].forEach(([h, ks, lo]) => ks.forEach((k) => {
      plan.push([false, k, h, lo]); if (sideOk) plan.push([true, k, h, lo]);
    }));
    card.classList.remove("q-tight");
    if (!plan.some((p) => attempt.apply(null, p))) {      // the last (smallest) stays, packed closer, and the body scrolls
      card.classList.add("q-tight"); setVar("--bz", bodyLeast); fitAnswers(); scrollBody();
    }
    foot.style.minHeight = Math.ceil(ghost.getBoundingClientRect().height) + "px";
    ghost.remove(); card.scrollTop = 0; $("qBody").scrollTop = 0;
    placeDock();
  }
  function scrollBody() { const b = $("qBody"); b.classList.add("scroll"); b.tabIndex = 0; }
  /** The charts (math_tools.js) open at the top right, at least 150 px tall. If that would reach the answers, move them. */
  function placeDock() {
    const box = $("qAnswers"), root = document.documentElement.style, hud = $("hud"), head = card.querySelector(".q-head").getBoundingClientRect();
    card.classList.remove("dock-fix"); if (!box.firstChild) return;
    const a = box.getBoundingClientRect(), hb = hud && !hud.hidden ? hud.getBoundingClientRect().bottom : 0, side = card.classList.contains("q-side");
    if (a.top >= (hb > 12 ? hb + 8 : 8) + 160) return;
    const end = side ? card.querySelector(".q-foot").getBoundingClientRect().top - 8 : a.top - 16, top = end - head.bottom >= 150 ? head.bottom : 8;
    root.setProperty("--dock-top", Math.round(top) + "px"); root.setProperty("--dock-h", Math.round(end - top) + "px");
    root.setProperty("--dock-w", Math.round(a.left - 24) + "px");
    card.classList.add("dock-fix");
  }
  /** After an answer the filled-in body or a new tool button may need more room: only the body gives way. */
  function refitBody() {
    const b = $("qBody"), now = parseFloat(card.style.getPropertyValue("--bz")) || 1;
    if (b.classList.contains("scroll") || fitBody(Math.min(bodyLeast, now), now)) return;
    if (b.querySelector("[data-fill]") && sameText(b, $("qTitle").textContent)) b.classList.add("dup");
    else scrollBody();
  }
  const relayout = () => { if (Q.isOpen() && onRelayout) onRelayout(); };
  window.addEventListener("resize", relayout);
  if (document.fonts && document.fonts.load) {
    // the card's fonts are asked for now, so the first question does not change shape when one arrives late
    ["400 20px Andika", "700 20px Andika", "600 20px Fredoka", "700 20px SDDigits"].forEach((f) => { document.fonts.load(f, "Aa1").catch(() => {}); });
    if (document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", relayout);
  }
  window.addEventListener("keydown", (e) => {
    if (!Q.isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    const modal = ["confirm", "settings", "accessModal", "pinPad"].some((id) => $(id) && !$(id).hidden);
    if (e.key === "Tab" && !modal) { trapTab(e); return; }
    if (!keyFn || modal) return;
    if (e.target && e.target.closest && e.target.closest("input,textarea,select,[contenteditable]")) return;
    keyFn(e);
  }, true);
  /** A small burst of paper bits from the right answer. Skipped when the computer asks for less motion. */
  function confetti(el) {
    const fx = $("fx"); if (!fx || (SD.E && SD.E.reduceMotion)) return;
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const colors = ["#ffcf4a", "#d93a48", "#2f8a57", "#4aa3ff", "#ffffff", "#ff8fb0"], bits = [];
    for (let i = 0; i < 16; i++) {
      const b = document.createElement("i"), ang = -Math.PI / 2 + (i / 15 - 0.5) * 2.6 + U.rand(-0.12, 0.12), d = U.rand(90, 190);
      b.className = "confetti" + (i % 3 === 0 ? " round" : "");
      b.style.cssText = `left:${x + U.rand(-r.width * 0.3, r.width * 0.3)}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.round(Math.cos(ang) * d)}px;--dy:${Math.round(Math.sin(ang) * d)}px;--rot:${Math.round(U.rand(-320, 320))}deg;animation-delay:${Math.round(U.rand(0, 90))}ms`;
      fx.appendChild(b); bits.push(b);
    }
    setTimeout(() => bits.forEach((b) => b.remove()), 1300);
  }
  /** The player's kid joins in: "cheer" / "hop" when right, "oops" when wrong. */
  function kidReact(type) { const k = SD.App && SD.App.kid; if (k && k.react && !k.goal) k.react(type); }
  /** What a child sees when the teacher has every skill switched off. */
  Q.NONE_TEXT = "Your teacher is picking questions";
  Q.isOpen = () => card.classList.contains("open");

  SD.Q = Q;
})(window.SD);
