/* Snow Day core: saved players and teacher settings (localStorage, this browser only).
   Change the shape of saved data only here, and keep normPlayer() able to read older saves (DESIGN_v2 6.3). */
(function (SD) {
  "use strict";
  const U = SD.U, KEY = "snowDay.v1";
  const SUBJECTS = ["ela", "math", "both"];
  const RATES = [0.8, 0.93, 1.05];          // Slow / Normal / Brisk
  const DEFAULT_SETTINGS = {
    v: 3,
    skills: {},          // skillId -> false when the teacher turns it off (missing = on)
    qCount: 5,           // questions in each question break
    fightRound: 60,      // snowball fight: seconds in the first round (1 minute, Michael 12-09)
    calmMode: false,     // gentler games (no snowballs thrown back at you)
    cocoaBuild: true,    // Hot Cocoa Stand: build drinks with marshmallows (false = pick the answer mug only)
    readAloud: true,     // read questions and banners aloud
    readChoices: true,   // also read the answer choices
    voiceName: "",       // "" = Auto (best Edge Natural / Neural voice)
    speechRate: 0.93,    // real SpeechSynthesis rate: 0.8 Slow, 0.93 Normal, 1.05 Brisk
    sound: true,
    music: true,         // background music (audio.js)
    musicVolume: 0.28,   // music level relative to sound effects
    sfxVolume: 0.90,     // sound effects level (0..1)
    quality: "auto",     // "auto" | "low" | "high"
    currencyMode: "auto",// "auto" | "small" | "big" | "dollars"
    unlockAllGames: false, // teacher toggle: unlock all mini-games
    roamLimit: 180,        // Brain Boost timer in seconds between games (0 = Off / Free Play)
    timeOfDay: "cycle",    // "cycle" | pinned mood ("morning", "midday", "afternoon", "twilight")
    notifyRemediation: true,
    teacherWebhookUrl: "",
    teacherAlerts: []
  };
  const CURRENCY_MODES = ["auto", "small", "big", "dollars"];
  const ROAM_LIMITS = [0, 120, 180, 300, 480];
  const EQUIP_SLOTS = ["ride", "pet", "trail", "sledPaint"];
  const PORCH_SPOTS_DEFAULT = {
    porchLeft: "mini_pine", porchRight: "none",
    lawnLeft: "none", lawnCenter: "none", lawnRight: "none"
  };
  const PORCH_SPOT_KEYS = Object.keys(PORCH_SPOTS_DEFAULT);
  const PORCH_DEFAULT = {
    door: "classic", wreath: "classic", lights: "classic", icicles: "none", lantern: "classic",
    mat: "classic", mailbox: "classic", yardProp: "none",
    spots: Object.assign({}, PORCH_SPOTS_DEFAULT),
    jingle: null
  };
  const PORCH_STR_KEYS = ["door", "wreath", "lights", "icicles", "lantern", "mat", "mailbox", "yardProp"];
  const STARTER_GAMES = ["snowball", "snowman", "sled", "fishing", "cocoa"];
  const RIDE_GAMES = { skating: "skates", delivery: "snowmobile" };
  const LARGE_PRINTS = ["normal", "large", "xlarge"];
  const SWITCH_SCANS = [0, 1500, 2500, 4000];
  const ACCESS_DEFAULT = {
    blind: false,
    voice: false,
    dyslexia: false,
    largePrint: "normal",
    highContrast: false,
    colorblind: false,
    switchScan: 0,
    untimed: false,
    sensoryCalm: false,
    captions: false,
    hundredsChart: false,
    multTable: false
  };
  const MAX_TEACHER_ALERTS = 100;
  const S = { players: [], settings: Object.assign({}, DEFAULT_SETTINGS), canSave: true, player: null, SUBJECTS, RATES, ACCESS_DEFAULT };

  const clampGrade = (g) => { g = Math.round(+g); return g >= 1 && g <= 5 ? g : 3; };
  const obj = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});

  function normDaily(d) {
    const out = {};
    Object.keys(obj(d)).forEach((day) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      const r = obj(d[day]), sk = {};
      Object.keys(obj(r.skills)).forEach((id) => {
        const a = r.skills[id];
        if (Array.isArray(a)) sk[id] = [Math.max(0, +a[0] || 0), Math.max(0, +a[1] || 0), Math.max(0, +a[2] || 0)];
      });
      out[day] = { skills: sk, games: Math.max(0, +r.games || 0), coins: Math.max(0, +r.coins || 0) };
    });
    return out;
  }

  function normEquip(e) {
    const out = Object.assign({}, obj(e));
    EQUIP_SLOTS.forEach((slot) => {
      const v = out[slot];
      if (v != null && (typeof v !== "string" || !v || v === "none" || v === "boots")) delete out[slot];
    });
    if (out.petColors && typeof out.petColors === "object" && !Array.isArray(out.petColors)) {
      const pc = {};
      Object.keys(out.petColors).forEach((sp) => {
        const val = out.petColors[sp];
        if (typeof val === "string" && val.trim()) pc[sp] = val.trim().slice(0, 32);
      });
      if (Object.keys(pc).length) out.petColors = pc;
      else delete out.petColors;
    } else {
      delete out.petColors;
    }
    if (out.suitColors && typeof out.suitColors === "object" && !Array.isArray(out.suitColors)) {
      const sc = {};
      Object.keys(out.suitColors).forEach((id) => {
        const val = out.suitColors[id];
        if (typeof val === "string" && val.trim()) sc[id] = val.trim().slice(0, 32);
      });
      if (Object.keys(sc).length) out.suitColors = sc;
      else delete out.suitColors;
    } else {
      delete out.suitColors;
    }
    if (out.petMeta && typeof out.petMeta === "object" && !Array.isArray(out.petMeta)) {
      const pm = {};
      Object.keys(out.petMeta).forEach((sp) => {
        const raw = out.petMeta[sp];
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
        const entry = {};
        if (typeof raw.name === "string") {
          const nm = raw.name.trim().slice(0, 16);
          if (nm) entry.name = nm;
        }
        if (raw.gender === "boy" || raw.gender === "girl") entry.gender = raw.gender;
        if (Object.keys(entry).length) pm[sp] = entry;
      });
      if (Object.keys(pm).length) out.petMeta = pm;
      else delete out.petMeta;
    } else {
      delete out.petMeta;
    }
    return out;
  }

  function normStep(st) {
    if (st == null || st === false || st === -1) return null;
    if (typeof st === "number") return isFinite(st) ? Math.round(st) : null;
    if (Array.isArray(st)) {
      const a = st.slice(0, 6).map(normStep).filter((x) => x != null);
      return a.length ? a : null;
    }
    if (typeof st === "object") {
      const o = {};
      if (st.d != null && isFinite(+st.d)) o.d = Math.round(+st.d);
      else if (st.n != null && isFinite(+st.n)) o.d = Math.round(+st.n);
      else if (st.note != null && isFinite(+st.note)) o.d = Math.round(+st.note);
      if (typeof st.inst === "string" && st.inst) o.inst = st.inst.slice(0, 24);
      if (st.v != null && isFinite(+st.v)) o.v = Math.max(0.05, Math.min(1, +st.v));
      return o.d != null ? o : null;
    }
    return null;
  }
  function normJingle(j) {
    if (!j || typeof j !== "object" || Array.isArray(j)) return null;
    if (!Array.isArray(j.steps) || !j.steps.length) return null;
    const steps = j.steps.slice(0, 64).map(normStep);
    if (!steps.some((x) => x != null)) return null;
    const out = {
      bpm: Math.max(50, Math.min(200, Math.round(+j.bpm || 100))),
      inst: typeof j.inst === "string" && j.inst ? j.inst.slice(0, 24) : "celesta",
      steps
    };
    if (j.root != null && isFinite(+j.root)) out.root = Math.max(48, Math.min(84, Math.round(+j.root)));
    return out;
  }
  function normPorch(pr) {
    pr = obj(pr);
    const out = Object.assign({}, PORCH_DEFAULT);
    PORCH_STR_KEYS.forEach((k) => {
      if (typeof pr[k] === "string" && pr[k].trim()) out[k] = pr[k].trim().slice(0, 32);
    });
    const spots = Object.assign({}, PORCH_SPOTS_DEFAULT);
    const hasSpots = pr.spots && typeof pr.spots === "object" && !Array.isArray(pr.spots);
    if (hasSpots) {
      PORCH_SPOT_KEYS.forEach((k) => {
        if (typeof pr.spots[k] === "string" && pr.spots[k].trim()) spots[k] = pr.spots[k].trim().slice(0, 32);
      });
    } else if (out.yardProp && out.yardProp !== "none") {
      spots.lawnLeft = out.yardProp;
    }
    out.spots = spots;
    out.jingle = normJingle(pr.jingle);
    return out;
  }
  S.normPorch = normPorch;

  function normAccess(a) {
    a = obj(a);
    const sc = +a.switchScan;
    return {
      blind: !!a.blind,
      voice: !!a.voice,
      dyslexia: !!a.dyslexia,
      largePrint: LARGE_PRINTS.includes(a.largePrint) ? a.largePrint : "normal",
      highContrast: !!a.highContrast,
      colorblind: !!a.colorblind,
      switchScan: SWITCH_SCANS.includes(sc) ? sc : 0,
      untimed: !!a.untimed,
      sensoryCalm: !!a.sensoryCalm,
      captions: !!a.captions,
      hundredsChart: !!a.hundredsChart,
      multTable: !!a.multTable
    };
  }
  S.normAccess = normAccess;

  function normUniqueIds(arr) {
    return Array.isArray(arr)
      ? arr.filter((x, i, a) => typeof x === "string" && x && a.indexOf(x) === i)
      : [];
  }

  function normSkillStreaks(ss) {
    const out = {};
    Object.keys(obj(ss)).forEach((k) => {
      if (!k) return;
      const v = Math.max(0, Math.floor(+ss[k] || 0));
      if (isFinite(v)) out[k] = v;
    });
    return out;
  }

  function normPendingRemediation(pr, fallbackGrade) {
    if (!pr || typeof pr !== "object" || Array.isArray(pr) || typeof pr.skillId !== "string" || !pr.skillId.trim()) {
      return null;
    }
    return {
      skillId: pr.skillId.trim().slice(0, 64),
      grade: clampGrade(pr.grade != null ? pr.grade : fallbackGrade),
      standard: typeof pr.standard === "string" ? pr.standard.slice(0, 64) : "",
      alertId: pr.alertId != null ? String(pr.alertId).slice(0, 64) : null
    };
  }

  function normMathScaffold(ms) {
    ms = obj(ms);
    return {
      addSubMiss: Math.max(0, Math.floor(+ms.addSubMiss || 0)),
      addSubHit: Math.max(0, Math.floor(+ms.addSubHit || 0)),
      forcedHundreds: !!ms.forcedHundreds,
      hundredsGuideLeft: Math.max(0, Math.floor(+ms.hundredsGuideLeft || 0)),
      multDivMiss: Math.max(0, Math.floor(+ms.multDivMiss || 0)),
      multDivHit: Math.max(0, Math.floor(+ms.multDivHit || 0)),
      forcedMult: !!ms.forcedMult,
      multGuideLeft: Math.max(0, Math.floor(+ms.multGuideLeft || 0))
    };
  }

  function normTeacherAlert(a) {
    a = obj(a);
    const ts = +a.timestamp;
    const resolved = !!a.resolved;
    const resAt = a.resolvedAt != null && isFinite(+a.resolvedAt) ? Math.round(+a.resolvedAt) : null;
    return {
      id: typeof a.id === "string" && a.id.trim() ? a.id.trim().slice(0, 64) : U.uid(),
      type: typeof a.type === "string" && a.type.trim() ? a.type.trim().slice(0, 32) : "remediation",
      playerId: a.playerId != null ? String(a.playerId) : null,
      playerName: typeof a.playerName === "string" && a.playerName.trim() ? a.playerName.trim().slice(0, 32) : "Student",
      skillId: typeof a.skillId === "string" ? a.skillId.slice(0, 64) : "",
      skillName: typeof a.skillName === "string" ? a.skillName.slice(0, 96) : "",
      standard: typeof a.standard === "string" ? a.standard.slice(0, 64) : "",
      grade: clampGrade(a.grade),
      message: typeof a.message === "string" ? a.message.slice(0, 400) : "",
      timestamp: isFinite(ts) && ts > 0 ? Math.round(ts) : Date.now(),
      resolved,
      resolvedAt: resolved ? (resAt || Date.now()) : null,
      read: !!a.read
    };
  }

  /* The player's world clock (E.worldClock while they play). sky: 0 = morning ... 0.75 = twilight. play / townT: seconds
     played / spent in town today. flurryAt: the townT of the next snow flurry, santaAt: the play second of Santa's next
     visit (0 = not planned yet). flurries: how many today. last: when it was last saved.
     backAt: when the device's date was first seen earlier than `day` (0 = it is not). */
  const CLOCK_NUMS = ["sky", "play", "townT", "flurryAt", "flurries", "santaAt", "last", "backAt"];
  function normClock(c) {
    c = obj(c);
    const out = { day: typeof c.day === "string" ? c.day.slice(0, 10) : "" };
    CLOCK_NUMS.forEach((k) => { const v = +c[k]; out[k] = isFinite(v) && v > 0 ? v : 0; });
    if (out.sky >= 1) out.sky = 0;
    return out;
  }

  function normPlayer(p) {
    p = p || {};
    const stats = obj(p.stats);
    const grade = clampGrade(p.grade);
    return {
      id: p.id || U.uid(), name: String(p.name || "Player").slice(0, 14), v: 2,
      googleSub: p.googleSub || null, email: p.email || null, classId: p.classId || null,
      grade,
      subject: SUBJECTS.includes(p.subject) ? p.subject : "both",
      lockedByTeacher: !!p.lockedByTeacher,
      look: SD.Kid.normLook(p.look),
      coins: Math.max(0, Math.floor(+p.coins || 0)),
      owned: normUniqueIds(p.owned),   // shop item ids ("ride:skis", ...)
      equip: normEquip(p.equip),                                 // slot -> item id (equip.ride = a ride id; missing = boots)
      porch: normPorch(p.porch),                                 // house porch & yard decorations + optional Porch Jingle
      access: normAccess(p.access),
      skillStreaks: normSkillStreaks(p.skillStreaks),
      pendingRemediation: normPendingRemediation(p.pendingRemediation, grade),
      mathScaffold: normMathScaffold(p.mathScaffold),
      achievements: normUniqueIds(p.achievements),
      unseenGoals: normUniqueIds(p.unseenGoals),
      stats: {
        plays: Object.assign({}, obj(stats.plays)), best: Object.assign({}, obj(stats.best)),
        skills: Object.assign({}, obj(stats.skills)), daily: normDaily(stats.daily)
      },
      pendingSync: Array.isArray(p.pendingSync) ? p.pendingSync.slice(-200) : [],
      townFound: p.townFound && typeof p.townFound === "object" ? { day: String(p.townFound.day || ""), ids: Array.isArray(p.townFound.ids) ? p.townFound.ids.slice() : [] } : undefined,
      townSeen: p.townSeen && typeof p.townSeen === "object" ? JSON.parse(JSON.stringify(p.townSeen)) : undefined,
      clock: normClock(p.clock),
      created: p.created || Date.now(), updatedAt: p.updatedAt || p.created || Date.now()
    };
  }
  S.normPlayer = normPlayer;

  function normSettings(s) {
    s = obj(s);
    const out = Object.assign({}, DEFAULT_SETTINGS, s);
    out.skills = Object.assign({}, obj(s.skills));
    // v1 stored speechRate as a multiplier on 0.93 (1 = normal); v2 stores the real rate.
    if (!s.v) out.speechRate = (+s.speechRate || 1) * 0.93;
    out.speechRate = RATES.reduce((b, r) => (Math.abs(r - out.speechRate) < Math.abs(b - out.speechRate) ? r : b), 0.93);
    out.calmMode = !!out.calmMode; out.readChoices = out.readChoices !== false;
    out.sound = s.sound !== false;
    out.music = s.music !== false;
    out.musicVolume = s.musicVolume != null && s.musicVolume !== "" && isFinite(+s.musicVolume)
      ? U.clamp(+s.musicVolume, 0, 1)
      : DEFAULT_SETTINGS.musicVolume;
    out.sfxVolume = s.sfxVolume != null && s.sfxVolume !== "" && isFinite(+s.sfxVolume)
      ? U.clamp(+s.sfxVolume, 0, 1)
      : DEFAULT_SETTINGS.sfxVolume;
    out.voiceName = typeof out.voiceName === "string" ? out.voiceName : "";
    out.currencyMode = CURRENCY_MODES.includes(out.currencyMode) ? out.currencyMode : "auto";
    out.unlockAllGames = !!out.unlockAllGames;
    const rl = s.roamLimit == null || s.roamLimit === "" ? DEFAULT_SETTINGS.roamLimit : +s.roamLimit;
    out.roamLimit = ROAM_LIMITS.includes(rl) ? rl : DEFAULT_SETTINGS.roamLimit;
    out.timeOfDay = typeof out.timeOfDay === "string" && out.timeOfDay.trim() ? out.timeOfDay.trim() : "cycle";
    out.notifyRemediation = s.notifyRemediation !== false;
    out.teacherWebhookUrl = typeof s.teacherWebhookUrl === "string" ? s.teacherWebhookUrl.trim().slice(0, 500) : "";
    out.teacherAlerts = Array.isArray(s.teacherAlerts)
      ? s.teacherAlerts.filter((x) => x && typeof x === "object").slice(0, MAX_TEACHER_ALERTS).map(normTeacherAlert)
      : [];
    // v3 (12-09): the snowball fight default went from 2 minutes to 1. Saves still on the old default move to 1 minute;
    // a teacher's own 1½-minute pick is kept.
    if ((+s.v || 0) < 3 && +out.fightRound === 120) out.fightRound = 60;
    out.v = 3;
    return out;
  }
  S.normSettings = normSettings;

  S.load = function () {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.players)) { S.players = d.players.map(normPlayer); S.settings = normSettings(d.settings); }
      }
      localStorage.setItem(KEY + ".test", "1"); localStorage.removeItem(KEY + ".test");
    } catch (e) { S.canSave = false; }
  };
  S.persist = function () { try { localStorage.setItem(KEY, JSON.stringify({ players: S.players, settings: S.settings })); } catch (e) { S.canSave = false; } };
  S.exportJSON = () => JSON.stringify({ players: S.players, settings: S.settings }, null, 2);
  S.importJSON = function (text) {
    const d = JSON.parse(text);
    if (!d || !Array.isArray(d.players)) throw new Error("Not a Snow Day backup");
    S.players = d.players.map(normPlayer); S.settings = normSettings(d.settings); S.persist();
  };

  /** Local calendar day "YYYY-MM-DD" (the classroom's day, not UTC). */
  S.dayKey = function (t) {
    const d = t ? new Date(t) : new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  /**
   * Player p's world clock, the live object (change it in place, S.saveClock() saves it). The day's counts start over on
   * a later local day. Turning the device's date back does not start them over; if `day` was simply wrong (a device that
   * was ahead), they start over after 24 hours. signIn: morning again, unless they played under 30 minutes
   * ago (a reload or a quick swap of players).
   */
  S.clockOf = function (p, signIn) {
    const c = p.clock || (p.clock = normClock(null)), k = S.dayKey(), now = Date.now();
    if (k >= c.day) c.backAt = 0;
    else if (!c.backAt || now < c.backAt) c.backAt = now;
    if (k > c.day || (c.backAt && now - c.backAt >= 864e5)) {
      c.day = k; c.play = c.townT = c.flurryAt = c.flurries = c.santaAt = c.backAt = 0;
    }
    if (signIn && Math.abs(now - c.last) > 18e5) c.sky = 0;
    return c;
  };
  /**
   * Save only the current player's clock, into the save as it is on disk now. Another tab may have saved coins since this
   * one loaded, so this never writes S.players. Same-day counts never go down (the other tab may be further on).
   */
  S.saveClock = function () {
    const p = S.player; if (!p || !p.clock) return false;
    const c = S.clockOf(p); c.last = Date.now();
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      const q = d && Array.isArray(d.players) && d.players.find((x) => x && x.id === p.id);
      if (!q) return false;
      const was = normClock(q.clock);
      if (was.day === c.day) ["play", "townT", "flurryAt", "flurries", "santaAt"].forEach((k) => { c[k] = Math.max(c[k], was[k]); });
      q.clock = c;
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    } catch (e) { return false; }
  };
  function today(p) {
    const k = S.dayKey();
    return p.stats.daily[k] || (p.stats.daily[k] = { skills: {}, games: 0, coins: 0 });
  }
  function touch(p) { p.updatedAt = Date.now(); }

  /** Change a player's grade / subject / lock. fields = {grade?, subject?, lockedByTeacher?}. Returns the player. */
  S.updatePlayer = function (p, fields) {
    if (!p) return p; fields = fields || {};
    if (fields.grade != null) p.grade = clampGrade(fields.grade);
    if (fields.subject != null && SUBJECTS.includes(fields.subject)) p.subject = fields.subject;
    if (fields.lockedByTeacher != null) p.lockedByTeacher = !!fields.lockedByTeacher;
    touch(p); S.persist(); return p;
  };

  /** Return normalized accessibility settings for player p (defaults to S.player). */
  S.accessOf = function (p) {
    p = p || S.player;
    if (!p) return normAccess(null);
    p.access = normAccess(p.access);
    return p.access;
  };

  /** Merge patch into player p's accessibility profile, persist, and re-apply if p is the active player. */
  S.updateAccess = function (p, patch) {
    if (patch === undefined && p && typeof p === "object" && !p.id && !p.stats && !p.look && p !== S.player) {
      patch = p;
      p = S.player;
    } else {
      p = p || S.player;
    }
    if (!p) return normAccess(null);
    p.access = normAccess(Object.assign({}, normAccess(p.access), obj(patch)));
    touch(p);
    S.persist();
    if (p === S.player && SD.Access && typeof SD.Access.apply === "function") SD.Access.apply(p);
    return p.access;
  };

  /** Prepend a normalized teacher alert, cap at 100 entries, persist, and return the alert. */
  S.addTeacherAlert = function (alertObj) {
    if (!S.settings) S.settings = normSettings(null);
    if (!Array.isArray(S.settings.teacherAlerts)) S.settings.teacherAlerts = [];
    const entry = normTeacherAlert(Object.assign({}, obj(alertObj), { read: !!(alertObj && alertObj.read === true) }));
    S.settings.teacherAlerts.unshift(entry);
    if (S.settings.teacherAlerts.length > MAX_TEACHER_ALERTS) {
      S.settings.teacherAlerts.length = MAX_TEACHER_ALERTS;
    }
    S.persist();
    return entry;
  };

  /** Mark matching teacher alerts as resolved and persist. */
  S.resolveTeacherAlert = function (idOrSkill, skillId) {
    const list = S.settings && S.settings.teacherAlerts;
    if (!Array.isArray(list) || !list.length) return;
    let changed = false;
    const now = Date.now();
    list.forEach((a) => {
      if (!a || a.resolved) return;
      const hitByArg = idOrSkill && (a.id === idOrSkill || a.skillId === idOrSkill);
      const hitBySkill = skillId && a.skillId === skillId;
      if (hitByArg || hitBySkill) {
        a.resolved = true;
        a.resolvedAt = now;
        changed = true;
      }
    });
    if (changed) S.persist();
  };

  /** Mark all teacher alerts as read and persist. */
  S.markTeacherAlertsRead = function () {
    const list = S.settings && S.settings.teacherAlerts;
    if (!Array.isArray(list) || !list.length) return;
    let changed = false;
    list.forEach((a) => {
      if (a && !a.read) { a.read = true; changed = true; }
    });
    if (changed) S.persist();
  };

  /** Clear all teacher alerts and persist. */
  S.clearTeacherAlerts = function () {
    if (!S.settings) S.settings = normSettings(null);
    S.settings.teacherAlerts = [];
    S.persist();
  };

  /** Give the current player coins (negative to spend). Returns the new total. */
  S.addCoins = function (n) {
    const p = S.player; if (!p) return 0;
    n = Math.round(+n || 0);
    p.coins = Math.max(0, p.coins + n);
    if (n > 0) today(p).coins += n;
    touch(p); S.persist();
    if (SD.Ach && SD.Ach.track && n > 0) try { SD.Ach.track("coin", { amount: n, total: p.coins }); } catch (e) {}
    return p.coins;
  };
  /**
   * Shop purchase for the current player: itemId (e.g. "ride:skis") for price coins. Returns true when bought.
   * False when there is no player, not enough coins, or it is already owned. Spending never touches the daily
   * earned-coins rollup (that counts coins earned only).
   */
  S.buy = function (itemId, price) {
    const p = S.player; if (!p || !itemId) return false;
    price = Math.max(0, Math.round(+price || 0));
    if (p.owned.includes(itemId) || p.coins < price) return false;
    p.coins -= price; p.owned.push(String(itemId));
    touch(p); S.persist(); return true;
  };
  /** Does player p (default: current) own ride id? Boots (and no ride) are always owned. */
  S.ownsRide = function (id, p) {
    p = p || S.player;
    return !id || id === "boots" || !!(p && p.owned.includes("ride:" + id));
  };
  /** The ride player p (default: current) has on: a ride id, "boots" when none. */
  S.rideOf = function (p) { p = p || S.player; const r = p && p.equip && p.equip.ride; return r && S.ownsRide(r, p) ? r : "boots"; };
  /** Put on a ride the player owns ("boots" = on foot). Persists. Returns true when equipped. */
  S.equipRide = function (id) {
    const p = S.player; if (!p || !S.ownsRide(id, p)) return false;
    if (!id || id === "boots") delete p.equip.ride; else p.equip.ride = id;
    touch(p); S.persist(); return true;
  };
  /** Does player p (default: current) own shop itemId? */
  S.owns = function (itemId, p) {
    p = p || S.player;
    if (!itemId || typeof itemId !== "string") return false;
    if (itemId === "yard:mini_pine" || itemId === "porch:yard:mini_pine" || itemId === "icicles:none" || itemId === "porch:icicles:none") return true;
    const colon = itemId.indexOf(":");
    if (colon > 0) {
      const suf = itemId.slice(colon + 1);
      if (suf === "none" || suf === "classic") return true;
      if (itemId.slice(0, colon) === "paint") return S.ownsRide("snowmobile", p);
    }
    return !!(p && Array.isArray(p.owned) && p.owned.includes(itemId));
  };
  /** Equip an item id into an equip slot (deletes if null/empty/"none"/"boots"). Persists. Returns true when updated. */
  S.equipItem = function (slot, id) {
    const p = S.player; if (!p || !slot || typeof slot !== "string") return false;
    p.equip = p.equip || {};
    if (slot === "petColors" || slot === "suitColors" || slot === "petMeta") {
      p.equip = normEquip(Object.assign({}, p.equip, { [slot]: id }));
      touch(p); S.persist(); return true;
    }
    if (id == null || id === "" || id === "none" || id === "boots") delete p.equip[slot];
    else p.equip[slot] = String(id);
    touch(p); S.persist(); return true;
  };
  /** Return saved pet color/breed variant for species, falling back to SD.Pets.defaultVariant(species). */
  S.petVariantOf = function (species, p) {
    p = p || S.player;
    const def = (SD.Pets && SD.Pets.defaultVariant) ? SD.Pets.defaultVariant(species) : "default";
    if (!species || species === "none") return def || "default";
    const saved = p && p.equip && p.equip.petColors && typeof p.equip.petColors[species] === "string"
      ? p.equip.petColors[species] : null;
    if (saved) {
      const list = SD.Pets && SD.Pets.VARIANTS && SD.Pets.VARIANTS[species];
      if (!list || list.some((v) => v.id === saved)) return saved;
    }
    return def || "default";
  };
  /** Persist a pet color/breed variant choice for species on the active player. */
  S.setPetVariant = function (species, variantId) {
    const p = S.player; if (!p || !species || species === "none") return false;
    p.equip = p.equip || {};
    if (!p.equip.petColors || typeof p.equip.petColors !== "object" || Array.isArray(p.equip.petColors)) p.equip.petColors = {};
    const val = typeof variantId === "string" && variantId.trim() ? variantId.trim().slice(0, 32) : "";
    if (!val || val === "default") delete p.equip.petColors[species];
    else p.equip.petColors[species] = val;
    if (!Object.keys(p.equip.petColors).length) delete p.equip.petColors;
    touch(p); S.persist(); return true;
  };
  /** Return saved animal-suit color variant for suitId, falling back to SD.Pets.defaultVariant(suitId). */
  S.suitVariantOf = function (suitId, p) {
    p = p || S.player;
    const def = (SD.Pets && SD.Pets.defaultVariant) ? SD.Pets.defaultVariant(suitId) : "default";
    if (!suitId || suitId === "none") return def || "default";
    const saved = p && p.equip && p.equip.suitColors && typeof p.equip.suitColors[suitId] === "string"
      ? p.equip.suitColors[suitId] : null;
    if (saved) {
      const list = SD.Pets && SD.Pets.VARIANTS && SD.Pets.VARIANTS[suitId];
      if (!list || list.some((v) => v.id === saved)) return saved;
    }
    return def || "default";
  };
  /** Persist an animal-suit color variant choice for suitId on the active player. */
  S.setSuitVariant = function (suitId, variantId) {
    const p = S.player; if (!p || !suitId || suitId === "none") return false;
    p.equip = p.equip || {};
    if (!p.equip.suitColors || typeof p.equip.suitColors !== "object" || Array.isArray(p.equip.suitColors)) p.equip.suitColors = {};
    const val = typeof variantId === "string" && variantId.trim() ? variantId.trim().slice(0, 32) : "";
    if (!val || val === "default") delete p.equip.suitColors[suitId];
    else p.equip.suitColors[suitId] = val;
    if (!Object.keys(p.equip.suitColors).length) delete p.equip.suitColors;
    touch(p); S.persist(); return true;
  };
  /** Return saved custom pet name for species (trimmed, max 16 chars, fallback ""). */
  S.petNameOf = function (species, p) {
    p = p || S.player;
    if (!species || species === "none") return "";
    const meta = p && p.equip && p.equip.petMeta && p.equip.petMeta[species];
    if (meta && typeof meta.name === "string") return meta.name.trim().slice(0, 16);
    return "";
  };
  /** Persist custom pet name for species on the active player (sanitized, max 16 chars). */
  S.setPetName = function (species, name) {
    const p = S.player; if (!p || !species || species === "none") return false;
    p.equip = p.equip || {};
    if (!p.equip.petMeta || typeof p.equip.petMeta !== "object" || Array.isArray(p.equip.petMeta)) p.equip.petMeta = {};
    const entry = (p.equip.petMeta[species] && typeof p.equip.petMeta[species] === "object" && !Array.isArray(p.equip.petMeta[species]))
      ? p.equip.petMeta[species] : {};
    const val = typeof name === "string" ? name.trim().slice(0, 16) : "";
    if (val) entry.name = val;
    else delete entry.name;
    if (Object.keys(entry).length) p.equip.petMeta[species] = entry;
    else delete p.equip.petMeta[species];
    if (!Object.keys(p.equip.petMeta).length) delete p.equip.petMeta;
    touch(p); S.persist(); return true;
  };
  /** Return saved pet collar gender ("boy" | "girl", default "girl") for species. */
  S.petGenderOf = function (species, p) {
    p = p || S.player;
    if (!species || species === "none") return "girl";
    const meta = p && p.equip && p.equip.petMeta && p.equip.petMeta[species];
    return meta && meta.gender === "boy" ? "boy" : "girl";
  };
  /** Persist pet collar gender ("boy" | "girl") for species on the active player. */
  S.setPetGender = function (species, gender) {
    const p = S.player; if (!p || !species || species === "none") return false;
    const g = gender === "boy" ? "boy" : "girl";
    p.equip = p.equip || {};
    if (!p.equip.petMeta || typeof p.equip.petMeta !== "object" || Array.isArray(p.equip.petMeta)) p.equip.petMeta = {};
    const entry = (p.equip.petMeta[species] && typeof p.equip.petMeta[species] === "object" && !Array.isArray(p.equip.petMeta[species]))
      ? p.equip.petMeta[species] : {};
    entry.gender = g;
    p.equip.petMeta[species] = entry;
    touch(p); S.persist(); return true;
  };
  /** Merge allowed porch decoration / jingle fields into current player's porch, persist, and return p.porch. */
  S.setPorch = function (fields) {
    const p = S.player; if (!p) return null;
    fields = obj(fields);
    const cur = normPorch(p.porch);
    PORCH_STR_KEYS.forEach((k) => {
      if (fields[k] !== undefined) {
        cur[k] = (typeof fields[k] === "string" && fields[k].trim()) ? fields[k].trim().slice(0, 32) : PORCH_DEFAULT[k];
      }
    });
    if (fields.spots && typeof fields.spots === "object" && !Array.isArray(fields.spots)) {
      PORCH_SPOT_KEYS.forEach((k) => {
        if (fields.spots[k] !== undefined) {
          cur.spots[k] = (typeof fields.spots[k] === "string" && fields.spots[k].trim())
            ? fields.spots[k].trim().slice(0, 32)
            : PORCH_SPOTS_DEFAULT[k];
        }
      });
    }
    if (fields.jingle !== undefined) cur.jingle = normJingle(fields.jingle);
    p.porch = cur;
    touch(p); S.persist(); return p.porch;
  };
  /** Update a single porch/lawn yard decoration spot ("porchLeft", "porchRight", "lawnLeft", "lawnCenter", "lawnRight") and persist. */
  S.setYardSpot = function (slotId, itemId) {
    const p = S.player; if (!p || !slotId || !PORCH_SPOT_KEYS.includes(slotId)) return null;
    const cur = normPorch(p.porch);
    const val = typeof itemId === "string" && itemId.trim() ? itemId.trim().slice(0, 32) : PORCH_SPOTS_DEFAULT[slotId];
    cur.spots[slotId] = val;
    if (slotId === "lawnLeft") cur.yardProp = val;
    p.porch = cur;
    touch(p); S.persist(); return p.porch;
  };
  /** Is gameId playable by player p (starter games, Teacher unlockAllGames, ride-linked, or owned via "game:<id>")? */
  S.ownsGame = function (gameId, p) {
    if (!gameId) return false;
    if (STARTER_GAMES.includes(gameId)) return true;
    if (S.settings && S.settings.unlockAllGames) return true;
    p = p || S.player;
    if (!p) return false;
    if (RIDE_GAMES[gameId] && S.ownsRide(RIDE_GAMES[gameId], p)) return true;
    return S.owns("game:" + gameId, p);
  };
  /** Called by SD.Q.record. right = first try correct; ms = response time (card open to first tap), optional. */
  S.recordAnswer = function (skill, right, ms) {
    const p = S.player; if (!p || !skill) return;
    const a = p.stats.skills[skill] || [0, 0]; a[1]++; if (right) a[0]++; p.stats.skills[skill] = a;
    const d = today(p), r = d.skills[skill] || [0, 0, 0];
    r[1]++; if (right) r[0]++;
    ms = +ms; if (isFinite(ms) && ms > 0) r[2] += Math.min(Math.round(ms), 120000);
    d.skills[skill] = r;
    touch(p); S.persist();
  };
  /**
   * Called when a game ends. score is whatever the game counts (hits, fish, cups...).
   * session = {secs, right, total, coins} is queued in pendingSync for the future sync (kept to the last 200).
   */
  S.recordGame = function (gameId, score, session) {
    const p = S.player; if (!p) return;
    p.stats.plays[gameId] = (p.stats.plays[gameId] || 0) + 1;
    if (score != null && score > (p.stats.best[gameId] || 0)) p.stats.best[gameId] = score;
    today(p).games++;
    p.pendingSync.push(Object.assign({ type: "session", game: gameId, score: score == null ? null : score, day: S.dayKey(), t: Date.now() }, session || {}));
    if (p.pendingSync.length > 200) p.pendingSync.splice(0, p.pendingSync.length - 200);
    touch(p); S.persist();
  };

  /**
   * First-try accuracy on one skill for player p (default: current), from the last `days` days of daily rollups
   * (default 14). Falls back to all-time stats.skills when there are no recent rollups.
   * Returns {right, total, avgMs} (avgMs null when unknown).
   */
  S.skillAccuracy = function (skill, p, days) {
    p = p || S.player; if (!p) return { right: 0, total: 0, avgMs: null };
    days = days || 14;
    let right = 0, total = 0, ms = 0;
    const now = Date.now();
    for (let i = 0; i < days; i++) {
      const d = p.stats.daily[S.dayKey(now - i * 864e5)];
      const r = d && d.skills[skill];
      if (r) { right += r[0]; total += r[1]; ms += r[2] || 0; }
    }
    if (!total) { const a = p.stats.skills[skill]; if (a) return { right: a[0], total: a[1], avgMs: null }; }
    return { right, total, avgMs: total && ms ? Math.round(ms / total) : null };
  };
  /** All-time average response ms for a skill (from every daily rollup), or null. */
  S.skillAvgMs = function (skill, p) {
    p = p || S.player; if (!p) return null;
    let t = 0, ms = 0;
    Object.values(p.stats.daily).forEach((d) => { const r = d.skills[skill]; if (r && r[2]) { t += r[1]; ms += r[2]; } });
    return t ? Math.round(ms / t) : null;
  };

  SD.save = S;
})(window.SD);
