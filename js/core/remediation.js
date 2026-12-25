/* Snow Day core: Calm Post-Game Remediation & Teacher Alert System (SD.Remediation).
   Keeps the last 4 answers of every skill. 3 misses among them and a short refresher lesson waits for the child: a
   worked visual example + 1 no-pressure practice problem, on return to the Village, one lesson at a time.
   Teacher Alerts are notified (kept on this device; nothing is sent anywhere).
   What the child sees and hears names no level, no code and no reason (D60, L-06; tools/test_level_hidden.py). */
(function (SD) {
  "use strict";

  const LAST = 4, MISSES = 3;          // the refresher waits after MISSES misses among the LAST tries on a skill
  /* player.skillStreaks[skill] is one number: NEW + a bit for each of the last 4 tries (1 = missed, the latest lowest)
     + WAITS while its lesson stands in line behind the one in player.pendingRemediation. Numbers below NEW come from
     older saves, which counted the misses in a row. */
  const NEW = 1 << LAST, WAITS = NEW << 1, TRIES = NEW - 1;
  const history = (n) => { n = Math.floor(+n || 0); return n >= NEW ? n : NEW | ((1 << Math.min(LAST, Math.max(0, n))) - 1); };
  const missesIn = (n) => { let c = 0; for (let b = n & TRIES; b; b >>= 1) c += b & 1; return c; };
  const INTRO = "Let’s take a quick peek at this together!";
  let notNow = null;      // the player who said "Not now": asked again once more questions have been answered
  const adaptiveByPlayer = new Map(); // in-memory SD.Adaptive state keyed by player id (never mutates persisted save shape)
  const lastErrBySkill = new Map();   // keyOf(skillId) -> closed-list misconception tag

  function normalizeErrorTag(tag) {
    if (tag == null || tag === "") return null;
    if (SD.Adaptive && typeof SD.Adaptive.normErrTag === "function") {
      const norm = SD.Adaptive.normErrTag(tag);
      return norm && norm !== "other" ? norm : null;
    }
    if (SD.StepCoach && typeof SD.StepCoach.normErrTag === "function") {
      const norm = SD.StepCoach.normErrTag(tag);
      return norm && norm !== "other" ? norm : null;
    }
    return null;
  }

  function errorTagOf(q) {
    if (!q || typeof q !== "object") return null;
    const raw = (q.picked && typeof q.picked === "object" && (q.picked.err || q.picked.why)) || q.err || q.why || q.errorTag || null;
    return normalizeErrorTag(raw);
  }

  function getScaffold(skillId, player) {
    const p = activePlayer(player);
    if (!p || !skillId || !SD.Adaptive || typeof SD.Adaptive.scaffoldFor !== "function") return null;
    const st = adaptiveByPlayer.get(p.id);
    return st ? SD.Adaptive.scaffoldFor(st, keyOf(skillId)) : null;
  }

  function lastErrorTag(skillId, player) {
    const p = activePlayer(player);
    if (!p || !skillId) return null;
    const sc = getScaffold(skillId, p);
    if (sc && sc.err && sc.err !== "other") return sc.err;
    return lastErrBySkill.get(`${p.id}:${keyOf(skillId)}`) || null;
  }

  const esc = (s) => (SD.U && SD.U.esc)
    ? SD.U.esc(s)
    : String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function activePlayer(p) {
    return p || (SD.save && SD.save.player) || null;
  }

  function speakClip(clipId, voiceRole, text, force) {
    const A = SD.A;
    if (!A) return;
    if (typeof A.playVoiceClip === "function") {
      try { A.playVoiceClip(clipId, voiceRole || "girl", text); return; } catch (e) {}
    }
    if (typeof A.say === "function") {
      A.say(text, force !== false);
    }
  }

  function speakText(textOrParts) {
    const A = SD.A;
    if (!A || typeof A.say !== "function") return;
    if (typeof A.unlock === "function") A.unlock();
    A.say(textOrParts, true);
  }

  const NO_STANDARD = "extra practice (no 2023 Indiana standard)";

  /**
   * What a teacher is told about a skill's standard at a grade: { code, label, note }. note is set only when the code
   * is just the closest one. Worked out from skill and grade each time, so codes stored in old saves are never shown.
   */
  function standardFor(skillId, grade, stored) {
    // own entries only: a skill id such as "constructor" must not find Object.prototype
    const S = SD.Standards, byGrade = S && Object.prototype.hasOwnProperty.call(S.CODES, skillId) ? S.CODES[skillId] : null;
    if (!byGrade) {   // a skill that is not in the table (the practice fallbacks): nothing better than what was stored
      const old = stored && stored !== "Indiana Academic Standard" ? stored : "";
      return { code: old, label: old, note: "" };
    }
    const g = Object.keys(byGrade).map(Number).reduce((a, b) => (Math.abs(b - grade) < Math.abs(a - grade) ? b : a));
    const code = S.code(skillId, g);
    return { code, label: code || NO_STANDARD, note: code && S.closest(skillId, g) ? S.note(skillId, g) : "" };
  }

  function standardSentence(st) {
    if (!st.label) return "";
    if (!st.code) return ` This skill is ${NO_STANDARD}.`;
    if (st.note) return ` The closest Indiana State Standard is ${st.code} (not an exact match: ${st.note}).`;
    return ` This skill measures Indiana State Standard ${st.code}.`;
  }

  /** A stored alert as the teacher should read it now: its standard label, note and message. */
  function alertView(a) {
    const st = standardFor(a.skillId, a.grade, a.standard);
    const base = String(a.message || "").replace(/\s*(This skill (measures|is extra)|The closest Indiana)[\s\S]*$/, "");
    return { label: st.label, note: st.note, message: base ? base + standardSentence(st) : "" };
  }

  function skillInfo(skillId) {
    const sk = SD.Q && SD.Q.byId && SD.Q.byId[skillId];
    const lesson = SD.Lessons && SD.Lessons.get ? SD.Lessons.get(skillId) : null;
    const name = (sk && sk.name) || (lesson && lesson.title) || skillId;
    return { sk, lesson, name };
  }

  function emitTeacherAlert(p, skillId, name, grade) {
    const settings = (SD.save && SD.save.settings) || {};
    if (settings.notifyRemediation === false) return null;
    const st = standardFor(skillId, grade), stdLabel = st.label;
    const studentName = (p && p.name) || "Student";
    const message = `${studentName} missed ${MISSES} of the last ${LAST} questions of ${name} and triggered a refresher lesson for additional practice.${standardSentence(st)}`;

    const alertObj = {
      id: (SD.U && SD.U.uid) ? SD.U.uid() : ("rem_" + Date.now()),
      type: "remediation",
      playerId: p ? p.id : null,
      playerName: studentName,
      skillId,
      skillName: name,
      standard: stdLabel,
      grade,
      message,
      timestamp: Date.now(),
      resolved: false
    };

    if (SD.save && typeof SD.save.addTeacherAlert === "function") {
      try {
        const res = SD.save.addTeacherAlert(alertObj);
        if (res && typeof res === "object" && res.id) alertObj.id = res.id;
        else if (typeof res === "string") alertObj.id = res;
      } catch (e) {}
    }

    return alertObj.id;
  }

  function markAlertResolved(p, skillId, alertId) {
    if (SD.save && typeof SD.save.resolveTeacherAlert === "function") {
      try { SD.save.resolveTeacherAlert(alertId || skillId, skillId); } catch (e) {}
    }
    const lists = [
      SD.save && SD.save.teacherAlerts,
      SD.save && SD.save.settings && SD.save.settings.teacherAlerts,
      p && p.teacherAlerts
    ];
    let touched = false;
    lists.forEach((arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((a) => {
        if (!a || a.resolved) return;
        if ((alertId && a.id === alertId) || (!alertId && a.skillId === skillId) || a.skillId === skillId) {
          a.resolved = true;
          a.resolvedAt = Date.now();
          touched = true;
        }
      });
    });
    if (touched && SD.save && typeof SD.save.persist === "function") {
      try { SD.save.persist(); } catch (e) {}
    }
  }

  function persist() {
    if (SD.save && typeof SD.save.persist === "function") {
      try { SD.save.persist(); } catch (e) {}
    }
  }
  const streaksOf = (p) => (p.skillStreaks && typeof p.skillStreaks === "object" && !Array.isArray(p.skillStreaks) ? p.skillStreaks : (p.skillStreaks = {}));

  /* Whose it is: all of it lies in the player, so the next child at a shared computer never gets the last one's lesson.
     An account's save names no skill and no level (D73): its tries lie under Q.code(skill, "*"), and the waiting lesson is
     { code: Q.code(skill, a level) }, which is also what the server takes. Everybody else's has the skill's id. */
  const keyOf = (id) => (SD.save && SD.save.skillKey ? SD.save.skillKey(id) : id);
  const allSkills = () => (SD.Q && SD.Q.realSkills ? SD.Q.realSkills() : []);
  /** The skill of a waiting lesson, "" when this game has none such. */
  function skillOf(r) {
    if (!r || r.skillId || !r.code) return (r && r.skillId) || "";
    const sk = allSkills().find((s) => s.grades.some((g) => SD.Q.code(s.id, g) === r.code));
    return sk ? sk.id : "";
  }
  /** What is kept of a lesson that waits. The level only makes the code one the server knows: the lesson asks for it when it opens. */
  function record(skillId, alertId) {
    const sk = SD.save && SD.save.account && SD.Q.byId[skillId]; if (!sk) return { skillId, alertId };
    const at = levelOf(skillId);
    return { code: SD.Q.code(skillId, sk.grades.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a))) };
  }

  /** The lesson to show next (see record()), or null. The next one in line moves up when there is none. */
  function pendingOf(p) {
    if (!p) return null;
    if (skillOf(p.pendingRemediation)) return p.pendingRemediation;
    const s = streaksOf(p); p.pendingRemediation = null;
    for (const k of Object.keys(s)) {
      if (!(s[k] & WAITS)) continue;
      s[k] = NEW;
      const id = SD.Q && SD.Q.byId && SD.Q.byId[k] ? k : (allSkills().find((x) => keyOf(x.id) === k) || {}).id;
      if (id) return (p.pendingRemediation = record(id, null));
    }
    return null;
  }
  /** Put a lesson in line behind the one that waits already (sync.js: two devices had one each). */
  function queue(p, r) {
    const id = skillOf(r); if (!id || id === skillOf(p.pendingRemediation)) return;
    const s = streaksOf(p), k = keyOf(id); s[k] = history(s[k]) | WAITS;
  }
  /** This lesson is done with (seen, or not wanted any more). The skill starts from nothing. */
  function drop(p) {
    if (!p || !p.pendingRemediation) return;
    const id = skillOf(p.pendingRemediation); if (id) streaksOf(p)[p.pendingRemediation.code ? SD.Q.code(id, "*") : id] = NEW;
    delete p.pendingRemediation;
    persist();
  }
  /** Forget every waiting lesson. */
  function clearPending(p) {
    const pl = activePlayer(p); if (!pl) return;
    const s = streaksOf(pl); Object.keys(s).forEach((k) => { if (s[k] & WAITS) s[k] = NEW; });
    drop(pl);
  }

  /** Note one answer (first try) of the active player; the third miss among the last four puts the lesson in line. */
  function recordAnswer(skillId, correct, q) {
    const p = activePlayer();
    if (!p || !skillId) return;
    notNow = null;
    const s = streaksOf(p), key = keyOf(skillId), was = history(s[key]), head = skillOf(p.pendingRemediation);
    const errTag = correct ? null : errorTagOf(q);
    if (errTag) lastErrBySkill.set(`${p.id}:${key}`, errTag);
    if (SD.Adaptive && typeof SD.Adaptive.record === "function") {
      try {
        const nextSt = SD.Adaptive.record(adaptiveByPlayer.get(p.id) || {}, key, {
          ok: !!correct,
          err: errTag,
          ms: q && (q.tapMs != null ? q.tapMs : q.ms),
          stepMiss: q && q.stepMiss,
          rushed: !!(q && q.rushed)
        });
        adaptiveByPlayer.set(p.id, nextSt);
      } catch (e) {}
    }
    let now = NEW | (was & WAITS) | ((was << 1 | (correct ? 0 : 1)) & TRIES);
    const waiting = !!(was & WAITS) || head === skillId;
    if (!correct && !waiting && missesIn(now) >= MISSES) {
      const alertId = emitTeacherAlert(p, skillId, skillInfo(skillId).name, (q && q.grade) || p.grade || 3);
      // the level is not kept here (D73): the lesson asks SD.Q for it when it opens
      if (head) { now = NEW | WAITS; delete s[key]; }      // written again below, as the last in line
      else { now = NEW; p.pendingRemediation = record(skillId, alertId); }
    }
    s[key] = now;
    persist();
  }

  /** The level this child gets this skill's questions at, now. */
  function levelOf(skillId) {
    const Q = SD.Q, sk = Q && Q.byId && Q.byId[skillId], p = activePlayer();
    const lv = sk && Q.level ? Q.level(sk.subject) : null;
    return lv && lv !== "K" ? lv : (p && p.grade) || 3;
  }

  function buildQuestion(skillId, grade) {
    const Q = SD.Q;
    if (!Q) return null;
    if (typeof Q.fromSkill === "function") {
      try {
        const q = Q.fromSkill(skillId, grade);
        if (q && Array.isArray(q.answers) && q.answers.length) return q;
      } catch (e) {}
    }
    const sk = Q.byId && Q.byId[skillId];
    if (sk && typeof sk.make === "function") {
      try {
        const q = sk.make(grade);
        if (q && Array.isArray(q.answers) && q.answers.length) {
          q.skill = sk.id;
          q.subject = sk.subject;
          q.grade = grade;
          return q;
        }
      } catch (e) {}
    }
    return null;
  }

  function ensureModal() {
    let modal = document.getElementById("remediationModal");
    if (!modal) {
      modal = document.createElement("section");
      modal.id = "remediationModal";
      modal.className = "screen dim";
      modal.hidden = true;
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-labelledby", "remedTitle");
      document.body.appendChild(modal);
    }
    if (!modal.querySelector(".remed-card")) {
      modal.innerHTML = [
        '<div class="card remed-card">',
        '  <div class="remed-head">',
        '    <div class="remed-title-wrap">',
        '      <div class="remed-badges" id="remedBadges"></div>',
        '      <h2 id="remedTitle">' + INTRO + '</h2>',
        '    </div>',
        '    <button type="button" class="btn white small remed-hear" id="remedHear">🔊 Hear Again</button>',
        '  </div>',
        '  <div class="remed-scroll" id="remedScroll">',
        '    <div class="remed-concept" id="remedConcept"></div>',
        '    <div class="remed-practice" id="remedPractice" hidden></div>',
        '  </div>',
        '  <div class="remed-foot" id="remedFoot">',
        '    <button type="button" class="btn white" id="remedLater">Not now</button>',
        '    <button type="button" class="btn green" id="remedTryBtn">Try One Quick Problem</button>',
        '    <button type="button" class="btn white" id="remedDoneBtn" hidden>Back to Neighborhood</button>',
        '  </div>',
        '</div>'
      ].join("\n");
    }
    return modal;
  }

  function renderConceptMarkup(lesson, info) {
    const stepsHtml = (lesson.steps || []).map((st, idx) =>
      `<li class="remed-step"><span class="remed-step-num">${idx + 1}</span><span>${esc(st.replace(/^Step\s*\d+\s*:\s*/i, ""))}</span></li>`
    ).join("");
    const ex = lesson.example || {};
    const visHtml = (SD.Lessons && typeof SD.Lessons.renderVisual === "function" && ex.visual)
      ? SD.Lessons.renderVisual(ex.visual)
      : "";
    return [
      `<div class="remed-meaning"><strong>What it means:</strong> ${esc(lesson.whatItMeans)}</div>`,
      `<div class="remed-cols">`,
      `  <div class="remed-steps-box"><h3>How to solve it</h3><ol class="remed-steps">${stepsHtml}</ol></div>`,
      `  <div class="remed-ex-box">`,
      `    <h3>Worked Example</h3>`,
      ex.prompt ? `<div class="remed-ex-prompt">${esc(ex.prompt)}</div>` : "",
      visHtml,
      ex.highlight ? `<div class="remed-ex-hi">${esc(ex.highlight)}</div>` : "",
      ex.answer ? `<div class="remed-ex-ans">Answer: <strong>${esc(ex.answer)}</strong></div>` : "",
      ex.summary ? `<p class="remed-ex-sum">${esc(ex.summary)}</p>` : "",
      `  </div>`,
      `</div>`
    ].join("\n");
  }

  function openModal(skillId, grade, alertId, player, errorTag) {
    return new Promise((resolve) => {
      if (typeof document === "undefined") { resolve(false); return; }
      if (SD.TTS && SD.TTS.loadQIndex && SD.TTS.status && !SD.TTS.status().qIndexLoaded) SD.TTS.loadQIndex();
      const modal = ensureModal();
      const info = skillInfo(skillId);
      const lesson = info.lesson || {
        skillId,
        title: info.name,
        whatItMeans: "Let’s walk through the steps calmly together.",
        steps: ["Read the problem slowly.", "Check what the question is asking.", "Use what you know to pick the best answer."],
        example: { prompt: info.name, answer: "", summary: "Take your time on every step." }
      };
      const stdCode = standardFor(skillId, grade).code;   // for the achievement record only: never on screen
      const coachTag = normalizeErrorTag(errorTag) || lastErrorTag(skillId, player);
      const scaffold = getScaffold(skillId, player);

      const wasPaused = SD.E ? !!SD.E.paused : false;
      if (SD.E) SD.E.paused = true;

      const badgesEl = modal.querySelector("#remedBadges");
      const hearBtn = modal.querySelector("#remedHear");
      const conceptEl = modal.querySelector("#remedConcept");
      const practiceEl = modal.querySelector("#remedPractice");
      const scrollEl = modal.querySelector("#remedScroll");
      const tryBtn = modal.querySelector("#remedTryBtn");
      const doneBtn = modal.querySelector("#remedDoneBtn");
      const laterBtn = modal.querySelector("#remedLater");

      // students never see standard codes or grade levels
      badgesEl.innerHTML = `<span class="remed-pill skill">${esc(lesson.title || info.name)}</span>`;

      conceptEl.innerHTML = renderConceptMarkup(lesson, info);
      let stepCoach = null;
      if (coachTag && SD.StepCoach && typeof SD.StepCoach.mount === "function") {
        const coachHost = document.createElement("div");
        coachHost.id = "remedStepCoach";
        coachHost.className = "remed-step-coach";
        conceptEl.appendChild(coachHost);
        try {
          stepCoach = SD.StepCoach.mount(coachHost, {
            title: lesson.title || info.name,
            problem: (lesson.example && lesson.example.prompt) || "",
            errorTag: coachTag,
            stepMiss: scaffold ? scaffold.stepMiss : null,
            steps: Array.isArray(lesson.steps) && lesson.steps.length
              ? lesson.steps.map((st) => ({ label: String(st).replace(/^Step\s*\d+\s*:\s*/i, "") }))
              : undefined
          }, {
            autoSpeak: false,
            onDone: () => { if (tryBtn && !tryBtn.hidden) tryBtn.click(); }
          });
        } catch (e) {
          stepCoach = null;
          coachHost.remove();
        }
      }
      conceptEl.classList.remove("is-rehighlighted");
      practiceEl.hidden = true;
      practiceEl.innerHTML = "";
      tryBtn.hidden = false;
      tryBtn.disabled = false;
      doneBtn.hidden = true;
      doneBtn.disabled = false;
      laterBtn.hidden = false;

      let settled = false;
      let closeTimer = null;

      const finish = (later) => {
        if (settled) return;
        settled = true;
        clearTimeout(closeTimer);
        if (SD.A && typeof SD.A.hush === "function") SD.A.hush();
        if (stepCoach && typeof stepCoach.destroy === "function") {
          try { stepCoach.destroy(); } catch (e) {}
          stepCoach = null;
        }
        if (later) notNow = player && player.id;
        else if (player && skillOf(player.pendingRemediation) === skillId) drop(player);
        if (SD.Whiteboard && SD.Whiteboard.mode() === "lesson") SD.Whiteboard.setQuestion(null);
        modal.hidden = true;
        if (SD.E) SD.E.paused = wasPaused;
        resolve(true);
      };

      const lessonSpeech = [
        lesson.whatItMeans,
        ...(lesson.steps || []),
        lesson.example && lesson.example.summary ? lesson.example.summary : ""
      ].filter(Boolean);

      hearBtn.onclick = () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        speakText(lessonSpeech);
      };

      doneBtn.onclick = () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        finish();
      };

      laterBtn.onclick = () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        finish(true);
      };

      tryBtn.onclick = () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        if (SD.A && typeof SD.A.hush === "function") SD.A.hush();
        const q = buildQuestion(skillId, grade);
        if (!q) {
          finish();
          return;
        }
        tryBtn.hidden = true;
        practiceEl.hidden = false;
        practiceEl.innerHTML = [
          `<div class="remed-q-head">`,
          `  <span class="remed-q-tag">Quick Practice</span>`,
          `  <h3 class="remed-q-title">${esc(q.title)}</h3>`,
          SD.Whiteboard && SD.Whiteboard.canShow(q) ? `  <button type="button" class="btn white small" id="remedQBoard" aria-label="Work it out on the board">✏️ Board</button>` : "",
          `  <button type="button" class="btn white small remed-q-hear" id="remedQHear" aria-label="Read problem aloud">🔊</button>`,
          `</div>`,
          q.body ? `<div class="remed-q-body">${q.body}</div>` : "",
          `<div class="remed-q-answers" id="remedQAnswers"></div>`,
          `<div class="remed-q-feed" id="remedQFeed" aria-live="polite"></div>`
        ].join("\n");

        const ansBox = practiceEl.querySelector("#remedQAnswers");
        const feedEl = practiceEl.querySelector("#remedQFeed");
        const qHearBtn = practiceEl.querySelector("#remedQHear");

        if (qHearBtn) {
          qHearBtn.onclick = () => {
            if (SD.Q && typeof SD.Q.speechParts === "function") speakText(SD.Q.speechParts(q, true));
            else speakText(q.speak || q.title);
          };
        }

        const longest = Math.max(0, ...q.answers.map((a) => (a.html ? 0 : String(a.text || "").length)));
        const sizeCls = longest > 16 ? "long" : longest > 5 ? "mid" : "";
        let answered = false;

        q.answers.forEach((a, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "ans" + (sizeCls ? " " + sizeCls : "");
          if (a.html) { btn.innerHTML = a.html; btn.classList.add("pic"); }
          else btn.textContent = a.text;
          btn.setAttribute("aria-label", `Choice ${idx + 1}: ${(SD.Q && SD.Q.choiceSay) ? SD.Q.choiceSay(a) : (a.say || a.text)}`);

          btn.onclick = () => {
            if (answered) return;
            answered = true;
            laterBtn.hidden = true;
            if (boardBtn) { boardBtn.hidden = true; SD.Whiteboard.setQuestion(null); }
            if (SD.A && typeof SD.A.unlock === "function") SD.A.unlock();
            if (SD.A && typeof SD.A.hush === "function") SD.A.hush();
            ansBox.querySelectorAll("button").forEach((b) => { b.disabled = true; });

            const fillBox = practiceEl.querySelector("[data-fill]");
            const rightAns = q.answers.find((x) => x.correct);
            if (fillBox && rightAns) {
              if (rightAns.html) fillBox.innerHTML = rightAns.html;
              else fillBox.textContent = rightAns.text;
              fillBox.classList.add("filled");
            }

            if (a.correct) {
              btn.classList.add("right");
              if (SD.A && SD.A.sfx && SD.A.sfx.right) SD.A.sfx.right();
              feedEl.className = "remed-q-feed is-good";
              feedEl.innerHTML = `<strong>You got it! Nice work!</strong> ${q.explain ? `<span>${esc(q.explain)}</span>` : ""}`;
              speakClip("narrator:remed_praise", "narrator", "You got it! Nice work!", true);
              markAlertResolved(player, skillId, alertId);
              if (SD.Ach && typeof SD.Ach.track === "function") {
                try { SD.Ach.track("refresher", { passed: true, skillId, standard: stdCode }); } catch (e) {}
              }
              doneBtn.hidden = false;
              clearTimeout(closeTimer);
              closeTimer = setTimeout(() => finish(), 1700);
            } else {
              btn.classList.add("wrong");
              const allBtns = Array.from(ansBox.querySelectorAll("button"));
              q.answers.forEach((cand, j) => {
                if (cand.correct && allBtns[j]) allBtns[j].classList.add("reveal");
              });
              if (SD.A && SD.A.sfx && SD.A.sfx.wrong) SD.A.sfx.wrong();
              conceptEl.classList.add("is-rehighlighted");
              feedEl.className = "remed-q-feed is-calm";
              feedEl.innerHTML = `<strong>No worries at all — let’s look at how it works one more time together!</strong>` +
                (q.explain ? `<div class="remed-q-exp">${esc(q.explain)}</div>` : "");
              speakClip("narrator:remed_retry", "narrator", "No worries at all — let's look at how it works one more time together!", true);
              if (SD.A && typeof SD.A.onIdleSpeech === "function" && (q.explainSay || q.explain)) {
                SD.A.onIdleSpeech(() => { if (!settled) speakText(q.explainSay || q.explain); });
              }
              if (SD.Ach && typeof SD.Ach.track === "function") {
                try { SD.Ach.track("refresher", { passed: false, skillId, standard: stdCode }); } catch (e) {}
              }
              doneBtn.hidden = false;
            }
          };

          ansBox.appendChild(btn);
        });

        const boardBtn = practiceEl.querySelector("#remedQBoard");
        if (boardBtn) {
          SD.Whiteboard.setQuestion(q, "lesson");
          SD.Whiteboard.setPick(q, q.answers, (i) => { const b = ansBox.querySelectorAll(".ans")[i]; if (b) b.click(); });
          boardBtn.onclick = () => { if (SD.A && SD.A.sfx) SD.A.sfx.tap(); if (!answered) SD.Whiteboard.open(); };
        }

        if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
        if (SD.Q && typeof SD.Q.speechParts === "function") speakText(SD.Q.speechParts(q, true));
        else speakText(q.speak || q.title);
      };

      if (SD.UI && typeof SD.UI.toast === "function") {
        try { SD.UI.toast(""); } catch (e) {}
      } else {
        const toastEl = document.getElementById("toast");
        if (toastEl) toastEl.classList.remove("show");
      }
      modal.hidden = false;
      if (scrollEl) scrollEl.scrollTop = 0;
      if (SD.A && typeof SD.A.say === "function") SD.A.say(INTRO);
    });
  }

  /**
   * Called when returning to the Village after a game finishes.
   * If a refresher lesson is pending, opens #remediationModal and returns a Promise resolving when done.
   */
  function maybeShow(player) {
    const p = activePlayer(player);
    if (p && notNow === p.id) return Promise.resolve(false);
    for (let next; (next = pendingOf(p));) {
      // the teacher switched this skill off since the misses: drop the refresher (the teacher alert stays)
      // so does a child whose questions in this subject are pictures now: these lessons have to be read
      const id = skillOf(next), sk = SD.Q && SD.Q.byId && SD.Q.byId[id];
      if (SD.Q && SD.Q.isOn && (!SD.Q.isOn({ id }) || sk && SD.Q.level(sk.subject) === "K")) { drop(p); continue; }
      return openModal(id, levelOf(id), next.alertId || null, p);
    }
    return Promise.resolve(false);
  }

  SD.Remediation = {
    LAST, MISSES, NEW, WAITS, history, skillOf, queue,
    recordAnswer,
    maybeShow,
    hasPending: (p) => !!pendingOf(activePlayer(p)),
    clearPending,
    standardFor,
    alertView,
    getScaffold,
    lastErrorTag,
    openLesson: (skillId, grade, opts) => {
      return openModal(skillId, grade || levelOf(skillId), null, activePlayer(), opts && opts.errorTag);
    }
  };
})(window.SD = window.SD || {});
