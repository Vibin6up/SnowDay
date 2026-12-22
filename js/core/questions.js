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
   * The allowed skills come first: turned on, right subject, this grade (or the nearest grade that has one on).
   * Only then inWorld narrows them down, so a game never reaches past the teacher's switches for a short question.
   * Empty = nothing allowed fits. The fallback skills count only while no real skill is installed.
   */
  Q.pool = function (o) {
    o = o || {};
    const grade = o.grade || Q.grade(), subject = o.subject || Q.subject();
    const real = Q.realSkills();
    const on = (real.length ? real : skills).filter((s) => Q.isOn(s) && (subject === "both" || s.subject === subject));
    const dist = (s) => Math.min.apply(null, s.grades.map((g) => Math.abs(g - grade)));
    const best = Math.min.apply(null, on.map(dist));
    return on.filter((s) => dist(s) === best && (!o.inWorld || s.inWorld));
  };
  /** True when the player's recent first-try accuracy on this skill is under 75% (4+ tries): it gets 2x weight. */
  Q.isTricky = function (id) {
    if (!SD.save || !SD.save.skillAccuracy) return false;
    const a = SD.save.skillAccuracy(id);
    return a.total >= 4 && a.right / a.total < 0.75;
  };
  function bagKey(o, grade) {
    const p = player(), on = settings().skills || {};
    return [p ? p.id : "-", grade, o.subject || Q.subject(), o.inWorld ? 1 : 0, skills.length, Object.keys(on).filter((k) => on[k] === false).sort().join(",")].join("|");
  }
  function isAudioSafe(q) {
    if (!q || !Array.isArray(q.answers)) return false;
    const bodyOk = !q.body || !/<svg/i.test(q.body) || (typeof q.speak === "string" && q.speak.length > 22);
    const ansOk = !q.answers.some((a) => a.html && !a.say);
    return bodyOk && ansOk;
  }

  function makeQuestion(sk, grade) {
    if (!sk || typeof sk.make !== "function") return null;
    let q = null;
    try { q = sk.make(grade); } catch (e) { console.error("skill " + sk.id, e); return null; }
    if (!q || !Array.isArray(q.answers) || q.answers.filter((a) => a.correct).length !== 1) {
      if (q) console.warn("skill " + sk.id + " needs exactly one correct answer");
      return null;
    }
    q.skill = sk.id;
    q.subject = sk.subject;
    q.grade = grade;
    q.standard = SD.Standards.code(sk.id, grade);   // the code for the grade asked, "" if there is none
    return q;
  }

  /**
   * Build one normalized question for a specific skillId and optional grade.
   * Uses the same validation and tagging pipeline as Q.next().
   */
  Q.fromSkill = function (skillId, grade) {
    const s = byId[skillId];
    if (!s) return null;
    const gr = grade || Q.grade();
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
  Q.next = function (o) {
    const grade = (o && o.grade) || Q.grade();      // one grade for the pool, the bag and the question itself
    o = Object.assign({}, o, { grade });
    const pool = Q.pool(o); if (!pool.length) return null;
    const key = bagKey(o, grade);
    const needAudioSafe = !!(o && o.audioSafe) || !!(SD.Access && SD.Access.is && SD.Access.is("blind"));
    const maxTries = needAudioSafe ? 14 : 6;
    let audioSkips = 0, softFallback = null;
    for (let tries = 0; tries < maxTries; tries++) {
      let bag = bags[key];
      if (!bag || !bag.length) {
        bag = [];
        pool.forEach((s) => { bag.push(s.id); if (Q.isTricky(s.id)) bag.push(s.id); });
        U.shuffle(bag); bags[key] = bag;
      }
      // avoid the same skill twice in a row when there is a choice
      if (bag.length > 1 && bag[bag.length - 1] === lastSkill) { const j = U.randi(0, bag.length - 2); [bag[j], bag[bag.length - 1]] = [bag[bag.length - 1], bag[j]]; }
      const sk = byId[bag.pop()]; if (!sk) continue;
      const q = makeQuestion(sk, grade);
      if (!q) continue;
      if (needAudioSafe && !isAudioSafe(q) && audioSkips < 10) {
        audioSkips++;
        if (!softFallback) softFallback = q;
        continue;
      }
      lastSkill = sk.id;
      q.shownAt = performance.now();
      return q;
    }
    if (softFallback) { softFallback.shownAt = performance.now(); return softFallback; }
    // a skill's generator kept failing: any other allowed skill will do
    for (const s of pool) { const q = Q.fromSkill(s.id, grade); if (q) { lastSkill = s.id; return q; } }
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
    if (Q.session) { Q.session.total++; if (ok) Q.session.right++; }
    if (SD.save && SD.save.recordAnswer) SD.save.recordAnswer(skillId, ok, responseMs);
    if (SD.Remediation && SD.Remediation.recordAnswer) {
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
  /** Speech parts for a question: the stem, and (readChoices on, speakChoices not false) a pause and the choices. */
  Q.speechParts = function (q, withChoices) {
    const parts = [q.speak || q.title];
    parts.choiceAt = {};                       // part index -> answer index, when choices are read one by one
    const forceChoices = SD.Access && SD.Access.is && (SD.Access.is("blind") || SD.Access.is("dyslexia"));
    if (withChoices && q.speakChoices !== false && (settings().readChoices !== false || forceChoices)) {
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
  let activeCancel = null;
  const speakerSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>';
  $("qHear").onclick = () => { if (current) { A.unlock(); A.say(Q.speechParts(current, true), true); } };

  Q.cancel = function () {
    if (typeof activeCancel === "function") {
      const fn = activeCancel;
      activeCancel = null;
      fn();
    }
  };

  const CB_BADGES = ["A ●", "B ▲", "C ■", "D ★"];

  /**
   * Show a question break.
   * o = { count, retry:false, onAnswer(firstTry)? , inWorld?, audioSafe?, question? }
   *   question     ask this question object first (from ctx.nextQuestion) instead of drawing one
   *   retry:false  one try each; a wrong answer shows the right one and explains (best for time-bank games)
   *   retry:true   keep trying until right; only first tries count as correct
   * Resolves { correct, total, results:[{skill, correct, ms}] }.
   * With every skill off it asks nothing: the card says "Your teacher is picking questions" (once per game) and
   * resolves { correct:0, total:0, results:[], none:true }.
   */
  Q.round = function (o) {
    o = o || {};
    const total = o.count || (SD.save && SD.save.settings.qCount) || 5;
    Q.cancel();
    return new Promise((resolve) => {
      let i = 0, correct = 0, settled = false; const results = [];
      let stopVoice = null, advTimer = null, advKeyFn = null;

      const stopInputs = () => {
        if (stopVoice) { try { stopVoice(); } catch (e) {} stopVoice = null; }
        if (SD.Voice && SD.Voice.stop) SD.Voice.stop();
        if (SD.Access && SD.Access.stopScan) SD.Access.stopScan();
        clearTimeout(advTimer); advTimer = null;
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
        card.classList.remove("open"); current = null; A.hush();
        resolve({ correct, total, results });
      };

      /** Nothing may be asked: say so on the card, with one OK button. */
      const showNone = () => {
        const end = () => {
          if (settled) return;
          settled = true; activeCancel = null; stopInputs();
          card.classList.remove("open"); current = null; A.hush();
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
        card.classList.remove("has-rows");
        const nb = $("qNext"); nb.textContent = "OK"; nb.hidden = false;
        nb.onclick = () => { A.unlock(); A.sfx.tap(); end(); };
        card.scrollTop = 0; card.classList.add("open");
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
          card.classList.remove("open"); current = null; A.hush();
          setTimeout(() => resolve({ correct, total, results }), 350);
          return;
        }
        const q = (i === 0 && o.question) || Q.next({ inWorld: !!o.inWorld, audioSafe: !!o.audioSafe });
        if (!q) { showNone(); return; }
        current = q; let tries = 0, done = false, firstMs = null;
        const Acc = SD.Access;
        const blind = !!(Acc && Acc.is && Acc.is("blind"));
        const dyslexia = !!(Acc && Acc.is && Acc.is("dyslexia"));
        const voiceOn = !!(Acc && Acc.is && Acc.is("voice"));
        const scanRate = Acc && Acc.current ? Acc.current().switchScan : 0;

        card.classList.toggle("g-low", (q.grade || Q.grade()) <= 2);
        $("qCount").textContent = `${i + 1}/${total}`;
        const qt = $("qTitle");
        qt.textContent = q.title;
        qt.classList.toggle("read-ruler", dyslexia);
        const qb = $("qBody"); qb.innerHTML = q.body || "";
        qb.classList.toggle("dup", sameText(qb, q.title));     // a body that only repeats the title is dropped
        setFeed();
        const nb = $("qNext"); nb.hidden = true;
        const box = $("qAnswers"); box.innerHTML = "";
        const canHear = q.speakChoices !== false;
        box.classList.toggle("has-say", canHear);

        if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(q, "card");
        if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(q);
        const qBoardBtn = $("qBoardBtn");
        if (qBoardBtn) qBoardBtn.hidden = !(SD.Whiteboard && SD.Whiteboard.canShow && SD.Whiteboard.canShow(q));

        // the longest answer sets the size for every button in this question
        const longest = Math.max.apply(null, q.answers.map((a) => (a.html ? 0 : String(a.text).length)));
        const size = longest > 16 ? "long" : longest > 5 ? "mid" : "";
        // sentences (over 16 characters) stack as full-width rows: two per row, or one per row when they are long
        const rows = size === "long" ? (longest > 38 ? "rows1" : "rows2") : "";
        box.classList.toggle("rows1", rows === "rows1"); box.classList.toggle("rows2", rows === "rows2"); card.classList.toggle("has-rows", !!rows);

        const advanceNow = () => {
          stopInputs();
          i++;
          nextQ();
        };

        const bindChoiceInputs = () => {
          stopInputs();
          if (done) return;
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
          else { b.textContent = a.text; if (size) b.classList.add(size); }
          const cb = document.createElement("span");
          cb.className = "cb-badge";
          cb.setAttribute("aria-hidden", "true");
          cb.textContent = CB_BADGES[idx] || String.fromCharCode(65 + idx);
          b.prepend(cb);
          b.setAttribute("aria-label", `Choice ${idx + 1}: ${Q.choiceSay(a)}`);
          a.el = b; a.wrap = w; w.appendChild(b);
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
              done = true; stopInputs(); b.classList.add("right"); badge(a, true); lock(); A.sfx.right(); fill(q);
              const first = tries === 1; if (first) correct++;
              results.push({ skill: q.skill, correct: first, ms: firstMs }); Q.record(q, first, firstMs);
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
                advTimer = setTimeout(advanceNow, 1100);
              }
            } else {
              b.classList.add("wrong"); badge(a, false); b.disabled = true; A.sfx.wrong(); kidReact("oops");
              if (Acc && Acc.cue) Acc.cue("💡", "Not quite");
              if (o.retry) {
                setFeed("bad", "Not quite.", "Try again!");
                A.say("Not quite. Try again!", blind || dyslexia);
                if (Acc && Acc.announce) Acc.announce("Not quite. Try again!");
                bindChoiceInputs();
                return;
              }
              done = true; stopInputs(); lock(); fill(q); results.push({ skill: q.skill, correct: false, ms: firstMs }); Q.record(q, false, firstMs);
              q.answers.forEach((x) => { if (x.correct) { x.el.classList.add("reveal"); badge(x, true); } });
              const expSay = "Not quite. " + (q.explainSay || strip(q.explain || ""));
              setFeed("info", "Not quite.", q.explain);
              A.say(expSay, blind || dyslexia);
              if (Acc && Acc.announce) Acc.announce(expSay);
              if (o.onAnswer) o.onAnswer(false);
              nb.textContent = i + 1 >= total ? "Done" : "Next"; nb.hidden = false;
              nb.onclick = () => { A.sfx.tap(); advanceNow(); };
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
        card.scrollTop = 0; card.classList.add("open"); fitAnswers();
        const t0 = performance.now();
        const btns = q.answers.map((a) => a.el), parts = Q.speechParts(q, true);
        const glow = (n) => btns.forEach((b, j) => b.classList.toggle("reading", j === n && !done));
        if (Acc && Acc.announce) Acc.announce(q.speak || q.title);
        // long choices are read one by one: light up each one while it is read
        A.say(parts, blind || dyslexia, { onPart: (k) => glow(parts.choiceAt[k] != null ? parts.choiceAt[k] : -1), onDone: () => glow(-1) });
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
  /** Shrink answer text until it fits its button (one size for the whole row). Sentences (.long) wrap instead. */
  function fitAnswers() {
    const list = Array.from($("qAnswers").querySelectorAll(".ans:not(.pic):not(.long)"));
    if (!list.length) return;
    list.forEach((b) => (b.style.fontSize = ""));
    let min = Infinity;
    list.forEach((b) => {
      let px = parseFloat(getComputedStyle(b).fontSize) || 40, g = 0;
      while (b.scrollWidth > b.clientWidth + 1 && px > 16 && g++ < 20) { px *= 0.93; b.style.fontSize = px + "px"; }
      min = Math.min(min, px);
    });
    list.forEach((b) => (b.style.fontSize = min + "px"));
  }
  window.addEventListener("resize", () => { if (Q.isOpen()) fitAnswers(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (Q.isOpen()) fitAnswers(); });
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
