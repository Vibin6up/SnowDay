/* Snow Day core: Calm Post-Game Remediation & Teacher Alert System (SD.Remediation).
   Tracks per-skill consecutive misses on SD.save.player.skillStreaks, queues a calm
   standard-aligned refresher mini-lesson after 5 consecutive misses on a skill,
   notifies Teacher Alerts (kept on this device; nothing is sent anywhere), and guides the student through
   a gentle worked visual example + 1 no-pressure practice problem on return to the Village. */
(function (SD) {
  "use strict";

  const MISS_THRESHOLD = 5;
  let pendingSkillId = null, pendingFor = null;   // whose it is: on a shared computer the next child must not get it
  let pendingGrade = 3;
  let pendingAlertId = null;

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
    const message = `${studentName} missed ${MISS_THRESHOLD} questions of ${name} in a row and triggered a refresher lesson for additional practice.${standardSentence(st)}`;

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

  function syncPendingFromPlayer(p) {
    if (p && p.id !== pendingFor) { pendingFor = p.id; pendingSkillId = null; }
    if (pendingSkillId) return;
    const code = p && p.pendingRemediation && p.pendingRemediation.code;
    if (code && SD.Q.code) {                       // an account's save has only a code (D73)
      SD.Q.realSkills().forEach((s) => s.grades.forEach((g) => { if (SD.Q.code(s.id, g) === code) { pendingSkillId = s.id; pendingGrade = g; } }));
      return;
    }
    if (p && p.pendingRemediation && p.pendingRemediation.skillId) {
      pendingSkillId = p.pendingRemediation.skillId;
      pendingGrade = p.pendingRemediation.grade || p.grade || 3;
      pendingAlertId = p.pendingRemediation.alertId || null;
    }
  }

  function clearPending(p) {
    pendingSkillId = null;
    pendingAlertId = null;
    const pl = activePlayer(p);
    if (pl && pl.pendingRemediation) {
      delete pl.pendingRemediation;
      if (SD.save && typeof SD.save.persist === "function") {
        try { SD.save.persist(); } catch (e) {}
      }
    }
  }

  /**
   * Track consecutive misses per skillId on SD.save.player.
   * Any right answer resets p.skillStreaks[skillId] = 0.
   * Five misses in a row queues a post-game refresher lesson + emits a Teacher Alert.
   */
  function recordAnswer(skillId, correct, q) {
    const p = activePlayer();
    if (!p || !skillId) return;
    if (!p.skillStreaks || typeof p.skillStreaks !== "object" || Array.isArray(p.skillStreaks)) {
      p.skillStreaks = {};
    }

    const key = SD.save.skillKey ? SD.save.skillKey(skillId) : skillId;
    if (correct) {
      p.skillStreaks[key] = 0;
    } else {
      p.skillStreaks[key] = (Number(p.skillStreaks[key]) || 0) + 1;
      if (p.skillStreaks[key] >= MISS_THRESHOLD) {
        const info = skillInfo(skillId);
        const grade = (q && q.grade) || p.grade || 3;
        const standard = (q && q.standard) || standardFor(skillId, grade).code;
        pendingSkillId = skillId; pendingFor = p.id;
        pendingGrade = grade;
        p.skillStreaks[key] = 0;
        pendingAlertId = emitTeacherAlert(p, skillId, info.name, grade);
        p.pendingRemediation = SD.save.account ? { code: SD.Q.code(skillId, grade) } : {
          skillId,
          grade,
          standard,
          alertId: pendingAlertId
        };
      }
    }

    if (SD.save && typeof SD.save.persist === "function") {
      try { SD.save.persist(); } catch (e) {}
    }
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
        '      <h2 id="remedTitle">Hey! Looks like this kind of problem was a little tricky — let’s take a quick peek together!</h2>',
        '    </div>',
        '    <button type="button" class="btn white small remed-hear" id="remedHear">🔊 Hear Again</button>',
        '  </div>',
        '  <div class="remed-scroll" id="remedScroll">',
        '    <div class="remed-concept" id="remedConcept"></div>',
        '    <div class="remed-practice" id="remedPractice" hidden></div>',
        '  </div>',
        '  <div class="remed-foot" id="remedFoot">',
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

  function openModal(skillId, grade, alertId, player) {
    return new Promise((resolve) => {
      if (typeof document === "undefined") { resolve(false); return; }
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

      const wasPaused = SD.E ? !!SD.E.paused : false;
      if (SD.E) SD.E.paused = true;

      const badgesEl = modal.querySelector("#remedBadges");
      const titleEl = modal.querySelector("#remedTitle");
      const hearBtn = modal.querySelector("#remedHear");
      const conceptEl = modal.querySelector("#remedConcept");
      const practiceEl = modal.querySelector("#remedPractice");
      const scrollEl = modal.querySelector("#remedScroll");
      const tryBtn = modal.querySelector("#remedTryBtn");
      const doneBtn = modal.querySelector("#remedDoneBtn");

      titleEl.textContent = "Hey! Looks like this kind of problem was a little tricky — let’s take a quick peek together!";
      // students never see standard codes or grade levels
      badgesEl.innerHTML = `<span class="remed-pill skill">${esc(info.name)}</span>`;

      conceptEl.innerHTML = renderConceptMarkup(lesson, info);
      conceptEl.classList.remove("is-rehighlighted");
      practiceEl.hidden = true;
      practiceEl.innerHTML = "";
      tryBtn.hidden = false;
      tryBtn.disabled = false;
      doneBtn.hidden = true;
      doneBtn.disabled = false;

      let settled = false;
      let closeTimer = null;

      const finish = (passed) => {
        if (settled) return;
        settled = true;
        clearTimeout(closeTimer);
        if (SD.A && typeof SD.A.hush === "function") SD.A.hush();
        clearPending(player);
        if (SD.Whiteboard && SD.Whiteboard.mode() === "lesson") SD.Whiteboard.setQuestion(null);
        modal.hidden = true;
        if (SD.E) SD.E.paused = wasPaused;
        resolve(passed !== undefined ? true : true);
      };

      const lessonSpeech = [
        lesson.whatItMeans,
        ...(lesson.steps || []),
        lesson.example && lesson.example.summary ? lesson.example.summary : ""
      ].filter(Boolean).join(" ");

      hearBtn.onclick = () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        speakText(lessonSpeech);
      };

      doneBtn.onclick = () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        finish(false);
      };

      tryBtn.onclick = () => {
        if (SD.A && SD.A.sfx && SD.A.sfx.tap) SD.A.sfx.tap();
        if (SD.A && typeof SD.A.hush === "function") SD.A.hush();
        const q = buildQuestion(skillId, grade);
        if (!q) {
          finish(false);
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
              closeTimer = setTimeout(() => finish(true), 1700);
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
      speakClip(
        "narrator:remed_intro",
        "narrator",
        "It looks like you might not be too sure about this kind of problem — let's take a look real quick together!",
        true
      );
    });
  }

  /**
   * Called when returning to the Village after a game finishes.
   * If a refresher lesson is pending, opens #remediationModal and returns a Promise resolving when done.
   */
  function maybeShow(player) {
    const p = activePlayer(player);
    syncPendingFromPlayer(p);
    if (!pendingSkillId) return Promise.resolve(false);
    // the teacher switched this skill off since the misses: drop the refresher (the teacher alert stays)
    // so does a child whose questions in this subject are pictures now: these lessons have to be read
    const sk = SD.Q && SD.Q.byId && SD.Q.byId[pendingSkillId];
    if (SD.Q && SD.Q.isOn && (!SD.Q.isOn({ id: pendingSkillId }) || sk && SD.Q.level(sk.subject) === "K")) { clearPending(p); return Promise.resolve(false); }
    const skillId = pendingSkillId;
    const grade = pendingGrade || (p && p.grade) || 3;
    const alertId = pendingAlertId;
    return openModal(skillId, grade, alertId, p);
  }

  SD.Remediation = {
    MISS_THRESHOLD,
    recordAnswer,
    maybeShow,
    hasPending: (p) => { syncPendingFromPlayer(activePlayer(p)); return !!pendingSkillId; },
    clearPending,
    standardFor,
    alertView,
    openLesson: (skillId, grade) => {
      const p = activePlayer();
      return openModal(skillId, grade || (p && p.grade) || 3, null, p);
    }
  };
})(window.SD = window.SD || {});
