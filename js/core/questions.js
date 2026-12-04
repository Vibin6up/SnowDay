/* Snow Day core: academic questions (DESIGN_v2 6.2).
   Skills are plug-ins in js/skills/*.js: SD.Q.addSkill({...}). Games never write questions themselves; they ask for them.
   Two ways for a game to use questions:
     1. SD.Q.round({count}) shows the question card for a "question break" and resolves with how many were right.
     2. SD.Q.next({inWorld:true}) returns one question object so the game can show the answers in its own world
        (sled gates, fish, cocoa cups). The game then calls SD.Q.record(q, firstTryCorrect, responseMs). */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, $ = U.$;
  const skills = [], byId = {};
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
  /** Real (non-fallback) skills. */
  Q.realSkills = () => skills.filter((s) => !s.fallback);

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
  Q.isOn = (s) => (settings().skills || {})[s.id] !== false;

  /**
   * The skills Q.next() picks from for grade/subject/inWorld (defaults: the active player's).
   * Order of preference: real skills turned on at this grade; turned-on skills at the nearest grade;
   * any real skill at this grade; the fallback skills.
   */
  Q.pool = function (o) {
    o = o || {};
    const grade = o.grade || Q.grade(), subject = o.subject || Q.subject();
    const fit = (s) => (subject === "both" || s.subject === subject) && (!o.inWorld || s.inWorld);
    const real = Q.realSkills().filter(fit);
    let list = real.filter((s) => Q.isOn(s) && s.grades.includes(grade));
    if (!list.length) {
      const on = real.filter(Q.isOn);
      const dist = (s) => Math.min.apply(null, s.grades.map((g) => Math.abs(g - grade)));
      const best = on.length ? Math.min.apply(null, on.map(dist)) : 0;
      list = on.filter((s) => dist(s) === best);
    }
    if (!list.length) list = real.filter((s) => s.grades.includes(grade));
    if (!list.length) list = real;
    if (!list.length) { list = skills.filter((s) => s.fallback && fit(s)); if (!list.length) list = skills.filter((s) => s.fallback); }
    return list;
  };
  /** True when the player's recent first-try accuracy on this skill is under 75% (4+ tries): it gets 2x weight. */
  Q.isTricky = function (id) {
    if (!SD.save || !SD.save.skillAccuracy) return false;
    const a = SD.save.skillAccuracy(id);
    return a.total >= 4 && a.right / a.total < 0.75;
  };
  function bagKey(o) {
    const p = player(), on = settings().skills || {};
    return [p ? p.id : "-", Q.grade(), Q.subject(), o.inWorld ? 1 : 0, skills.length, Object.keys(on).filter((k) => on[k] === false).sort().join(",")].join("|");
  }
  /**
   * One question for the active player. o = { inWorld } (inWorld:true = short answers for gates/fish/mugs).
   * A shuffled bag per filter set lets skills take turns; tricky skills are in the bag twice.
   * The question gets q.skill (id), q.subject and q.grade.
   */
  Q.next = function (o) {
    o = o || {};
    const key = bagKey(o), grade = Q.grade();
    for (let tries = 0; tries < 6; tries++) {
      let bag = bags[key];
      if (!bag || !bag.length) {
        bag = [];
        Q.pool(o).forEach((s) => { bag.push(s.id); if (Q.isTricky(s.id)) bag.push(s.id); });
        U.shuffle(bag); bags[key] = bag;
      }
      // avoid the same skill twice in a row when there is a choice
      if (bag.length > 1 && bag[bag.length - 1] === lastSkill) { const j = U.randi(0, bag.length - 2); [bag[j], bag[bag.length - 1]] = [bag[bag.length - 1], bag[j]]; }
      const sk = byId[bag.pop()]; if (!sk) continue;
      let q = null;
      try { q = sk.make(grade); } catch (e) { console.error("skill " + sk.id, e); }
      if (!q || !Array.isArray(q.answers) || q.answers.filter((a) => a.correct).length !== 1) { if (q) console.warn("skill " + sk.id + " needs exactly one correct answer"); continue; }
      q.skill = sk.id; q.subject = sk.subject; q.grade = grade; lastSkill = sk.id;
      q.shownAt = performance.now();
      return q;
    }
    return skills.find((s) => s.fallback).make(grade);
  };
  /**
   * Save the result to the current player's stats. Count only the first try.
   * responseMs: time from showing the question to the first tap (games measure this for in-world questions;
   * if left out, the time since Q.next() made the question is used).
   */
  Q.record = function (q, firstTryCorrect, responseMs) {
    if (!q) return;
    if (responseMs == null && q.shownAt) responseMs = performance.now() - q.shownAt;
    if (Q.session) { Q.session.total++; if (firstTryCorrect) Q.session.right++; }
    if (SD.save) SD.save.recordAnswer(q.skill, !!firstTryCorrect, responseMs);
  };

  /* ---------- Read-aloud text ---------- */
  const strip = (h) => { const d = document.createElement("div"); d.innerHTML = String(h); return d.textContent.trim(); };
  /** What read-aloud says for one answer choice. */
  Q.choiceSay = function (a) {
    const t = a.say || (a.text != null && a.text !== "" ? String(a.text) : strip(a.html || ""));
    return t.replace(/×/g, " times ").replace(/÷/g, " divided by ").replace(/−/g, " minus ").replace(/(\d)\s*=\s*(\d)/g, "$1 equals $2")
      .replace(/^\s*<\s*$/, "less than").replace(/^\s*>\s*$/, "greater than").replace(/^\s*=\s*$/, "equal to").replace(/\s+/g, " ").trim();
  };
  /** Speech parts for a question: the stem, and (readChoices on, speakChoices not false) a pause and the choices. */
  Q.speechParts = function (q, withChoices) {
    const parts = [q.speak || q.title];
    parts.choiceAt = {};                       // part index -> answer index, when choices are read one by one
    if (withChoices && q.speakChoices !== false && settings().readChoices !== false) {
      const said = q.answers.map(Q.choiceSay);
      parts.push({ pause: 450 });
      const short = said.every((s) => s.split(" ").length <= 3 && !/[.?!]$/.test(s));
      if (short && said.length > 1) parts.push("Is it " + said.slice(0, -1).join(", ") + (said.length > 2 ? "," : "") + " or " + said[said.length - 1] + "?");
      else said.forEach((s, i) => { if (i) parts.push({ pause: 250 }); parts.choiceAt[parts.length] = i; parts.push(s); });
    }
    return parts;
  };

  /* ---------- The question card ---------- */
  const card = $("qCard");
  let current = null;
  const speakerSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>';
  $("qHear").onclick = () => { if (current) { A.unlock(); A.say(Q.speechParts(current, true), true); } };

  /**
   * Show a question break.
   * o = { count, retry:false, onAnswer(firstTry)? , inWorld? }
   *   retry:false  one try each; a wrong answer shows the right one and explains (best for time-bank games)
   *   retry:true   keep trying until right; only first tries count as correct
   * Resolves { correct, total, results:[{skill, correct, ms}] }.
   */
  Q.round = function (o) {
    o = o || {};
    const total = o.count || (SD.save && SD.save.settings.qCount) || 5;
    return new Promise((resolve) => {
      let i = 0, correct = 0; const results = [];
      const nextQ = () => {
        if (i >= total) { card.classList.remove("open"); current = null; A.hush(); setTimeout(() => resolve({ correct, total, results }), 350); return; }
        const q = Q.next(o.inWorld ? { inWorld: true } : {}); current = q; let tries = 0, done = false, firstMs = null;
        card.classList.toggle("g-low", (q.grade || Q.grade()) <= 2);
        $("qCount").textContent = `${i + 1}/${total}`;
        $("qTitle").textContent = q.title;
        $("qBody").innerHTML = q.body || "";
        setFeed("", "");
        const nb = $("qNext"); nb.hidden = true;
        const box = $("qAnswers"); box.innerHTML = "";
        const canHear = q.speakChoices !== false;
        box.classList.toggle("has-say", canHear);
        q.answers.forEach((a) => {
          const w = document.createElement("div"); w.className = "ans-wrap";
          const b = document.createElement("button"); b.className = "ans";
          if (a.html) { b.innerHTML = a.html; b.classList.add("pic"); b.setAttribute("aria-label", Q.choiceSay(a)); }
          else { b.textContent = a.text; const n = String(a.text).length; if (n > 16) b.classList.add("long"); else if (n > 7) b.classList.add("mid"); }
          a.el = b; w.appendChild(b);
          if (canHear) {
            const s = document.createElement("button"); s.className = "ans-say"; s.innerHTML = speakerSvg;
            s.setAttribute("aria-label", "Hear this answer");
            s.onclick = (e) => { e.stopPropagation(); A.unlock(); A.say(Q.choiceSay(a), true); };
            w.appendChild(s);
          }
          b.onclick = () => {
            if (done) return; tries++; A.unlock(); A.hush();
            if (firstMs == null) firstMs = Math.round(performance.now() - t0);
            if (a.correct) {
              done = true; b.classList.add("right"); lock(); A.sfx.right(); fill(q);
              const first = tries === 1; if (first) correct++;
              results.push({ skill: q.skill, correct: first, ms: firstMs }); Q.record(q, first, firstMs);
              setFeed(first ? U.pick(["You got it!", "Yes!", "Nice work!", "Correct!"]) : "That’s it!", "good");
              if (o.onAnswer) o.onAnswer(first);
              setTimeout(() => { i++; nextQ(); }, 1100);
            } else {
              b.classList.add("wrong"); b.disabled = true; A.sfx.wrong();
              if (o.retry) { setFeed("Not quite. Try again!", "bad"); A.say("Not quite. Try again!"); return; }
              done = true; lock(); fill(q); results.push({ skill: q.skill, correct: false, ms: firstMs }); Q.record(q, false, firstMs);
              q.answers.forEach((x) => { if (x.correct) x.el.classList.add("reveal"); });
              setFeed(q.explain, "info"); A.say(q.explainSay || q.explain);
              if (o.onAnswer) o.onAnswer(false);
              nb.textContent = i + 1 >= total ? "Done" : "Next"; nb.hidden = false; nb.onclick = () => { A.sfx.tap(); i++; nextQ(); };
            }
          };
          box.appendChild(w);
        });
        card.scrollTop = 0; card.classList.add("open");
        const t0 = performance.now();
        const btns = q.answers.map((a) => a.el), parts = Q.speechParts(q, true);
        const glow = (n) => btns.forEach((b, j) => b.classList.toggle("reading", j === n && !done));
        // long choices are read one by one: light up each one while it is read
        A.say(parts, false, { onPart: (k) => glow(parts.choiceAt[k] != null ? parts.choiceAt[k] : -1), onDone: () => glow(-1) });
      };
      nextQ();
    });
  };
  function lock() { $("qAnswers").querySelectorAll(".ans,.ans-say").forEach((b) => (b.disabled = true)); }
  function fill(q) {
    const f = $("qBody").querySelector("[data-fill]"), c = q.answers.find((a) => a.correct);
    if (f && c) { if (c.html && !c.text) f.innerHTML = c.html; else f.textContent = c.text; f.classList.add("filled"); }
  }
  function setFeed(html, kind) { const f = $("qFeed"); f.innerHTML = html; f.className = "feedback " + (kind || ""); }
  Q.isOpen = () => card.classList.contains("open");

  SD.Q = Q;
})(window.SD);
