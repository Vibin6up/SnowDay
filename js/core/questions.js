/* Snow Day core: academic questions.
   Skills are plug-ins: SD.Q.addSkill({...}). Games never write questions themselves; they ask for them.
   Two ways for a game to use questions:
     1. SD.Q.round({count}) shows the question card for a "question break" and resolves with how many were right.
     2. SD.Q.next() returns one question object so the game can show the answers in its own world
        (sled gates, fish, cocoa cups). The game then calls SD.Q.record(q, firstTryCorrect). */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, $ = U.$;
  const skills = [], byId = {};
  const Q = { skills, byId };

  /**
   * Register a skill.
   * spec = { id, name, group, make() }
   * make() returns a question object:
   *   { title, speak, body, answers:[{text, correct}], explain, explainSay?, fill? }
   *   - title: short question shown on the card ("What is 6 × 7?")
   *   - speak: what read-aloud says
   *   - body: optional HTML shown big in the middle of the card. Put <span class="qbox" data-fill>?</span>
   *           where the answer goes and it fills in when answered.
   *   - answers: 2 to 4 choices, exactly one correct. text should be short (numbers, a word).
   *   - explain: one or two sentences shown after a wrong answer.
   */
  Q.addSkill = function (spec) { if (byId[spec.id]) return; skills.push(spec); byId[spec.id] = spec; };

  /* ---------- Sample skills (placeholders until the real skill list is added) ---------- */
  function opts(ans, cands, n) {
    const out = [ans];
    U.shuffle(cands.slice()).forEach((v) => { if (v >= 0 && !out.includes(v) && out.length < (n || 3)) out.push(v); });
    let g = 0; while (out.length < (n || 3) && g++ < 30) { const v = ans + U.randi(-9, 9); if (v >= 0 && !out.includes(v)) out.push(v); }
    return U.shuffle(out.map((v) => ({ text: v.toLocaleString("en-US"), value: v, correct: v === ans })));
  }
  Q.opts = opts;
  const fmt = (n) => n.toLocaleString("en-US");

  Q.addSkill({
    id: "add1000", name: "Add within 1,000", group: "Adding and subtracting",
    make() {
      const a = U.randi(120, 780), b = U.randi(45, 999 - a), ans = a + b;
      const noCarry = Math.floor(a / 100) * 100 + Math.floor(b / 100) * 100 + ((a % 100) + (b % 100)) % 100;
      return { title: `What is ${fmt(a)} + ${fmt(b)}?`, speak: `What is ${a} plus ${b}?`,
        body: `<div class="big">${fmt(a)} + ${fmt(b)} = <span class="qbox" data-fill>?</span></div>`,
        answers: opts(ans, [ans + 10, ans - 10, ans + 100, ans - 100, noCarry]),
        explain: `Add the ones, then the tens, then the hundreds. Regroup when a place gets to 10 or more. ${fmt(a)} + ${fmt(b)} = ${fmt(ans)}.` };
    }
  });
  Q.addSkill({
    id: "sub1000", name: "Subtract within 1,000", group: "Adding and subtracting",
    make() {
      const a = U.randi(300, 999), b = U.randi(40, a - 50), ans = a - b;
      return { title: `What is ${fmt(a)} − ${fmt(b)}?`, speak: `What is ${a} minus ${b}?`,
        body: `<div class="big">${fmt(a)} − ${fmt(b)} = <span class="qbox" data-fill>?</span></div>`,
        answers: opts(ans, [ans + 10, ans - 10, ans + 100, ans - 100]),
        explain: `Subtract the ones, then the tens, then the hundreds. Trade a ten or a hundred when you need more. ${fmt(a)} − ${fmt(b)} = ${fmt(ans)}.` };
    }
  });
  Q.addSkill({
    id: "mult", name: "Multiplication facts", group: "Multiplying and dividing",
    make() {
      const a = U.randi(2, 10), b = U.randi(2, 10), ans = a * b;
      return { title: `What is ${a} × ${b}?`, speak: `What is ${a} times ${b}?`,
        body: `<div class="big">${a} × ${b} = <span class="qbox" data-fill>?</span></div>`,
        answers: opts(ans, [a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b, a + b]),
        explain: `${a} groups of ${b} make ${ans}. ${a} × ${b} = ${ans}.` };
    }
  });
  Q.addSkill({
    id: "div", name: "Division facts", group: "Multiplying and dividing",
    make() {
      const b = U.randi(2, 10), ans = U.randi(2, 10), a = b * ans;
      return { title: `What is ${a} ÷ ${b}?`, speak: `What is ${a} divided by ${b}?`,
        body: `<div class="big">${a} ÷ ${b} = <span class="qbox" data-fill>?</span></div>`,
        answers: opts(ans, [ans + 1, ans - 1, ans + 2, b]),
        explain: `Think: ${b} times what makes ${a}? ${b} × ${ans} = ${a}, so ${a} ÷ ${b} = ${ans}.` };
    }
  });

  /* ---------- Picking the next question ---------- */
  let bag = [];
  function enabled() {
    const on = (SD.save && SD.save.settings.skills) || {};
    const list = skills.filter((s) => on[s.id] !== false);
    return list.length ? list : skills.slice();
  }
  /** One question object from the teacher's chosen skills (shuffled bag so skills take turns). */
  Q.next = function () {
    if (!bag.length) bag = U.shuffle(enabled().map((s) => s.id));
    const sk = byId[bag.pop()] || enabled()[0];
    const q = sk.make(); q.skill = sk.id; return q;
  };
  /** Save the result to the current player's stats. Count only the first try. */
  Q.record = function (q, firstTryCorrect) { if (SD.save) SD.save.recordAnswer(q.skill, firstTryCorrect); };

  /* ---------- The question card ---------- */
  const card = $("qCard");
  let current = null;
  $("qHear").onclick = () => { if (current) A.say(current.speak || current.title, true); };

  /**
   * Show a question break.
   * o = { count, retry:false, label? }
   *   retry:false  one try each; a wrong answer shows the right one and explains (best for time-bank games)
   *   retry:true   keep trying until right; only first tries count as correct
   * Resolves { correct, total, results:[{skill, correct}] }.
   */
  Q.round = function (o) {
    o = o || {};
    const total = o.count || (SD.save && SD.save.settings.qCount) || 5;
    return new Promise((resolve) => {
      let i = 0, correct = 0; const results = [];
      const nextQ = () => {
        if (i >= total) { card.classList.remove("open"); current = null; A.hush(); setTimeout(() => resolve({ correct, total, results }), 350); return; }
        const q = Q.next(); current = q; let tries = 0, done = false;
        $("qCount").textContent = `${i + 1}/${total}`;
        $("qTitle").textContent = q.title;
        $("qBody").innerHTML = q.body || "";
        setFeed("", "");
        const nb = $("qNext"); nb.hidden = true;
        const box = $("qAnswers"); box.innerHTML = "";
        q.answers.forEach((a) => {
          const b = document.createElement("button"); b.className = "ans"; b.textContent = a.text; a.el = b;
          b.onclick = () => {
            if (done) return; tries++; A.unlock();
            if (a.correct) {
              done = true; b.classList.add("right"); lock(); A.sfx.right(); fill(q);
              const first = tries === 1; if (first) correct++;
              results.push({ skill: q.skill, correct: first }); Q.record(q, first);
              setFeed(first ? U.pick(["You got it!", "Yes!", "Nice work!", "Correct!"]) : "That’s it!", "good");
              if (o.onAnswer) o.onAnswer(first);
              setTimeout(() => { i++; nextQ(); }, 1100);
            } else {
              b.classList.add("wrong"); b.disabled = true; A.sfx.wrong();
              if (o.retry) { setFeed("Not quite. Try again!", "bad"); A.say("Not quite. Try again!"); return; }
              done = true; lock(); fill(q); results.push({ skill: q.skill, correct: false }); Q.record(q, false);
              q.answers.forEach((x) => { if (x.correct) x.el.classList.add("reveal"); });
              setFeed(q.explain, "info"); A.say(q.explainSay || q.explain);
              if (o.onAnswer) o.onAnswer(false);
              nb.textContent = i + 1 >= total ? "Done" : "Next"; nb.hidden = false; nb.onclick = () => { A.sfx.tap(); i++; nextQ(); };
            }
          };
          box.appendChild(b);
        });
        card.scrollTop = 0; card.classList.add("open"); A.say(q.speak || q.title);
      };
      nextQ();
    });
  };
  function lock() { $("qAnswers").querySelectorAll(".ans").forEach((b) => (b.disabled = true)); }
  function fill(q) { const f = $("qBody").querySelector("[data-fill]"); const c = q.answers.find((a) => a.correct); if (f && c) { f.textContent = c.text; f.classList.add("filled"); } }
  function setFeed(html, kind) { const f = $("qFeed"); f.innerHTML = html; f.className = "feedback " + (kind || ""); }
  Q.isOpen = () => card.classList.contains("open");

  SD.Q = Q;
})(window.SD);
