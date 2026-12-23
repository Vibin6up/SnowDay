/* Snow Day core: saved players and teacher settings (localStorage, this browser only).
   Change the shape of saved data only here, and keep normPlayer() able to read older saves (DESIGN_v2 6.3). */
(function (SD) {
  "use strict";
  const U = SD.U, GUESTS = "snowDay.v1";   // an account has its own file: S.use
  const DEVICE_KEY = "snowDay.device.v1";   // sound, picture and voice choices of this computer: never part of a player's save
  let KEY, BAK_KEY, CORRUPT_KEY, DECIDED_KEY;
  function openKeys(k) {
    KEY = k;
    BAK_KEY = k + ".bak";            // the last save that opened fine, renewed on the first visit of each day (guests only)
    CORRUPT_KEY = k + ".corrupt.";   // + time: raw text of a save that could not be read. Kept 30 days, see dropOldCorrupt.
    DECIDED_KEY = k + ".corruptDone";   // time of the last "bring back" or "start fresh"
  }
  openKeys(GUESTS);
  const ALL_DEVICE = ["quality", "sound", "music", "musicVolume", "sfxVolume", "voiceName"];
  let DEVICE_FIELDS = ALL_DEVICE;    // an account's sound follows the child (D82)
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
  const CLOCK_ROOM = 4000;
  function normClock(c) {
    c = obj(c);
    const out = { day: typeof c.day === "string" ? c.day.slice(0, 10) : "" };
    CLOCK_NUMS.forEach((k) => { const v = +c[k]; out[k] = isFinite(v) && v > 0 ? v : 0; });
    if (out.sky >= 1) out.sky = 0;
    // Other parts keep their own records in here (`santa`): keep what this file does not know, up to a size.
    let room = CLOCK_ROOM;
    Object.keys(c).sort().forEach((k) => {
      if (k in out || c[k] === undefined) return;
      const t = JSON.stringify(c[k]); if (t && t.length <= room) { room -= t.length; out[k] = JSON.parse(t); }
    });
    return out;
  }

  /** Question levels set apart from the grade: one code per subject (SD.Q.setLevels), never the level itself (D73). */
  function normQs(q) {
    const out = {}; ["math", "ela"].forEach((s) => { if (/^[0-9a-f]{8}$/.test(obj(q)[s])) out[s] = q[s]; });
    return Object.keys(out).length ? out : undefined;
  }

  /* What a child at the picture questions still has to practise, numbers only: { n: answers so far, at: { spot: [right,
     wrong, need, due] } }. What a spot is and how it is used: SD.Practice in js/skills/pictures.js. */
  function normPractice(x) {
    const at = {}, num = (v, top) => Math.min(top, Math.max(0, Math.floor(+v || 0)));
    Object.keys(obj(obj(x).at)).forEach((k) => { const a = x.at[k]; if (/^([0-9]|[1-4][0-9]|5[01])$/.test(k) && Array.isArray(a)) at[k] = [num(a[0], 9999), num(a[1], 9999), num(a[2], 9), num(a[3], 1e9)]; });
    return Object.keys(at).length ? { n: num(x.n, 1e9), at } : undefined;
  }

  const MAX_BOUGHT = 20;
  function normBought(l) {
    return (Array.isArray(l) ? l : []).filter((x) => x && typeof x.i === "string" && x.i && +x.p >= 0 && +x.t > 0).map((x) => ({ i: x.i, p: Math.round(+x.p), t: +x.t, b: String(x.b || "") })).slice(-MAX_BOUGHT);
  }
  /** Did this finished game earn every star? */
  const allStars = (s) => !!s && s.type === "session" && !s.quit && +s.stars > 0 && +s.maxStars > 0 && +s.stars >= +s.maxStars;
  /* Games finished with every star. Older saves had no counter: count them once from the sync queue, which will be emptied
     when saves sync. */
  function normTopStars(n, queue) {
    if (n != null && isFinite(+n)) return Math.max(0, Math.floor(+n));
    return Array.isArray(queue) ? queue.filter(allStars).length : 0;
  }

  function normPlayer(p) {
    p = p || {};
    const stats = obj(p.stats);
    const grade = clampGrade(p.grade);
    return {
      id: p.id ? String(p.id) : U.uid(), name: String(p.name || "Player").slice(0, 14), v: 2,
      classId: p.classId || null,   // never an email address or a Google id: this browser is shared
      grade,
      subject: SUBJECTS.includes(p.subject) ? p.subject : "both",
      qs: normQs(p.qs), practice: normPractice(p.practice),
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
        skills: Object.assign({}, obj(stats.skills)), daily: normDaily(stats.daily),
        topStars: normTopStars(stats.topStars, p.pendingSync)
      },
      pendingSync: Array.isArray(p.pendingSync) ? p.pendingSync.slice(-200) : [],
      bought: normBought(p.bought),   // the last purchases {i: item, p: price, t: time, b: tab}, so tabs can settle who paid for what
      // paid: coins already given for a find, so the same find in two tabs pays once
      townFound: p.townFound && typeof p.townFound === "object" ? { day: String(p.townFound.day || ""), ids: normUniqueIds(p.townFound.ids), paid: Object.assign({}, obj(p.townFound.paid)) } : undefined,
      townSeen: p.townSeen && typeof p.townSeen === "object" ? JSON.parse(JSON.stringify(p.townSeen)) : undefined,
      clock: normClock(p.clock),
      haste: normHaste(p.haste),
      jingleDay: p.jingleDay ? String(p.jingleDay).slice(0, 10) : undefined,   // the studio's once-a-day bonus
      founder: p.founder ? 1 : undefined,   // played before accounts (D38)
      created: p.created || Date.now(), updatedAt: p.updatedAt || p.created || Date.now(),
      ...(S.x && S.x.norm(p))
    };
  }
  S.normPlayer = normPlayer;
  /* How hasty this player's latest answers were, for SD.Q.rushWait. last: [time, 1 = wrong and fast, a number that makes
     it unlike any other], oldest first. open: when the round that is not finished was last played (0 = none). */
  const MAX_HASTE = 12, byTime = (l) => l.sort((x, y) => x[0] - y[0]).slice(-MAX_HASTE);
  function normHaste(h) {
    h = obj(h);
    return { last: byTime((Array.isArray(h.last) ? h.last : []).filter((x) => Array.isArray(x) && +x[0] > 0).map((x) => [+x[0], x[1] ? 1 : 0, +x[2] || 0])), open: Math.max(0, +h.open || 0) };
  }

  function normSettings(s) {
    s = obj(s);
    const out = Object.assign({}, DEFAULT_SETTINGS, s);
    out.skills = Object.assign({}, obj(s.skills));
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
    delete out.mk;   // see FORMAT
    delete out.teacherWebhookUrl;   // removed: it could send a child's name to any address
    out.teacherAlerts = Array.isArray(s.teacherAlerts)
      ? s.teacherAlerts.filter((x) => x && typeof x === "object").slice(0, MAX_TEACHER_ALERTS).map(normTeacherAlert)
      : [];
    out.v = 3;
    return out;
  }
  S.normSettings = normSettings;

  /* ---------- Reading and writing the save ----------
     The whole save is one string, and several tabs can have it open. Every write that changes something is numbered per
     tab (1, 2, 3 ...), and its change is kept as a small difference (`known`). A stored text says which changes it holds:
       w = {f: format, by, g, cut, seen: {tab: [number of its newest change in here, g of that change]}},  d = the newest changes
     A change is added to a text if, and only if, its number is higher than the one in `seen`. So none can be counted twice
     or lost, whatever order the texts arrive in. When two tabs write in the same instant one text is gone, but the storage
     event still brings its `d`, so every open tab can add the missing change again, even if the tab that made it is closed.
     g counts writes over all tabs (each write is one higher than any its tab has seen). It says which of two choices is
     newer and which tabs have been silent longest; only the newest MAX_SEEN tabs stay in `seen`, and `cut` is the highest g
     dropped that way: a change up to there, from a tab not in `seen`, counts as added. The clock decides nothing here:
     Chromebook clocks jump. */
  let ME = U.uid();
  /* The format of the stored text. Raise it when an older version of the game must no longer write over newer saves: a tab
     that sees a higher number than its own stops writing and asks to be refreshed. The text must always start with
     {"w":{"f":<number>. Texts from before this number have no w. Those versions keep settings they do not know, so
     settings.mk repeats the marks: it says which changes such a tab had when it loaded the save. */
  const FORMAT = 1, formatOf = (raw) => +(/^\{"w":\{"f":(\d+)/.exec((raw || "").slice(0, 40)) || [0, 0])[1];
  let outdated = false;
  const WRITE_GAP = 2000, HIDDEN_GAP = 10000, RETRY_GAP = 10000, MAX_SEEN = 200, KEEP_MINE = 3000, KEEP_OTHERS = 50;
  let lastRaw = null;         // the stored text as this tab last read or wrote it
  let synced = new Map();     // player id -> JSON of the player in that text
  let baseRaw = null;         // set while `synced` still has to be made from this text (see makeBase)
  let syncedSet = "", syncedDev = "{}", devMoved = false;   // devMoved: the device choices have their own key
  let loaded = false, lastW = null, removed = false;
  let seen = {}, cut = 0, G = 0, seq = 0;   // what `synced` holds; the highest g met; the number of this tab's newest change
  const known = new Map();    // tab -> its changes, oldest first: {b: tab, n: number, g, c: JSON of {p: {player id: [before, after]}, s: [before, after]}}
  let dirty = false, rewrite = false, timer = 0, lastTry = 0, failing = false, unsafeRaw = null;

  const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const parse = (str) => (str == null ? undefined : JSON.parse(str));

  /* Three-way merges. b = before, m = mine, t = theirs, win = on a real conflict mine is the newer one. */
  const unionKeys = (...os) => Object.keys(Object.assign({}, ...os));
  function mAdd(b, m, t) {   // counters: both tabs' additions count
    if (isObj(m) || isObj(t)) {
      const out = {}; b = obj(b); m = obj(m); t = obj(t);
      unionKeys(t, m).forEach((k) => { out[k] = mAdd(b[k], m[k], t[k]); });
      return out;
    }
    if (Array.isArray(m) || Array.isArray(t)) {
      b = b || []; m = m || []; t = t || [];
      return Array.from({ length: Math.max(m.length, t.length) }, (_, i) => mAdd(b[i], m[i], t[i]));
    }
    return Math.max(0, (+t || 0) + (+m || 0) - (+b || 0));
  }
  function mList(b, m, t) {   // lists without repeats: keep theirs, add what I added, drop what I dropped
    const str = (l) => (Array.isArray(l) ? l : []).map((x) => JSON.stringify(x));
    const B = new Set(str(b)), M = str(m), T = str(t), hasM = new Set(M);
    return T.filter((x) => hasM.has(x) || !B.has(x)).concat(M.filter((x) => !B.has(x))).filter((x, i, a) => a.indexOf(x) === i).map(parse);
  }
  const mPick = (b, m, t, win) => (same(m, b) ? t : same(t, b) || win ? m : t);
  const mMax = (b, m, t) => Math.max(+m || 0, +t || 0);
  function mMap(b, m, t, win, rules) {
    if (!isObj(m) || !isObj(t)) return mPick(b, m, t, win);
    const out = {}; b = obj(b); rules = rules || {};
    unionKeys(t, m).forEach((k) => {
      const v = rules[k] ? rules[k](b[k], m[k], t[k], win) : mMap(b[k], m[k], t[k], win);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  function mSanta(b, m, t, win) {   // {day, n: presents paid today, orn: ornaments ever, ...}: counts never go down on a day
    if (!isObj(m) || !isObj(t)) return m || t;
    const out = m.day !== t.day ? Object.assign({}, String(m.day) > String(t.day) ? m : t) : mMap(b, m, t, win, { n: mMax });
    out.orn = mAdd(obj(b).orn, m.orn, t.orn);
    return out;
  }
  function mClock(b, m, t, win) {
    b = normClock(b); m = normClock(m); t = normClock(t);
    const late = m.day > t.day, out = Object.assign({}, m.day !== t.day ? (late ? m : t) : same(m, b) || !win ? t : m);
    if (m.day === t.day) ["play", "townT", "flurryAt", "flurries", "santaAt", "last"].forEach((k) => { out[k] = Math.max(m[k], t[k]); });
    unionKeys(m, t).forEach((k) => {   // records of other parts: whoever changed something
      if (k === "day" || CLOCK_NUMS.includes(k)) return;
      const v = k === "santa" ? mSanta(b[k], m[k], t[k], win) : mMap(b[k], m[k], t[k], win);
      if (v === undefined) delete out[k]; else out[k] = v;
    });
    return out;
  }
  function mFound(b, m, t) {   // today's town finds
    if (!m || !t) return m || t;
    if (m.day !== t.day) return m.day > t.day ? m : t;
    return { day: t.day, ids: mList(b && b.day === t.day ? b.ids : [], m.ids, t.ids), paid: Object.assign({}, m.paid, t.paid) };
  }
  const buyOrder = (x, y) => x.t - y.t || (x.b < y.b ? -1 : x.b > y.b ? 1 : 0);   // the same in every tab, also in the same millisecond
  function mBought(b, m, t) {   // recent purchases, one per item
    const at = (l, x) => (l || []).find((y) => y.i === x.i), first = (x, y) => (y && buyOrder(y, x) < 0 ? y : x);
    return (t || []).filter((x) => at(m, x) || !at(b, x)).map((x) => first(x, at(m, x))).concat((m || []).filter((x) => !at(b, x) && !at(t, x))).sort(buyOrder).slice(-MAX_BOUGHT);
  }
  function mAlerts(b, m, t, win) {   // teacher alerts, by id
    const by = (l) => { const o = {}; (Array.isArray(l) ? l : []).forEach((a) => { if (a && a.id) o[a.id] = a; }); return o; };
    const B = by(b), M = by(m), T = by(t), out = [];
    unionKeys(T, M).forEach((id) => {
      if (B[id] && (!M[id] || !T[id])) return;   // cleared in one tab
      out.push(M[id] && T[id] ? mMap(B[id], M[id], T[id], win) : M[id] || T[id]);
    });
    return out.sort((x, y) => (y.timestamp || 0) - (x.timestamp || 0)).slice(0, MAX_TEACHER_ALERTS);
  }
  const PLAYER_RULES = {
    coins: mAdd, owned: mList, achievements: mList, unseenGoals: mList, look: mPick, clock: mClock, townFound: mFound, bought: mBought, updatedAt: mMax,
    practice: (b, m, t, win) => mMap(b, m, t, win, { n: mMax }),
    pendingSync: (b, m, t) => mList(b, m, t).sort((x, y) => ((x && x.t) || 0) - ((y && y.t) || 0)).slice(-200),
    stats: (b, m, t, win) => mMap(b, m, t, win, {
      plays: mAdd, skills: mAdd, daily: mAdd, topStars: mAdd,
      best: (b2, m2, t2) => { const o = {}; unionKeys(obj(t2), obj(m2)).forEach((k) => { o[k] = mMax(0, obj(m2)[k], obj(t2)[k]); }); return o; }
    }),
    porch: (b, m, t, win) => mMap(b, m, t, win, { jingle: mPick }),
    haste: (b, m, t, win) => mMap(b, m, t, win, { last: (b2, m2, t2) => byTime(mList(b2, m2, t2)) })   // answers from every tab
  };
  /* Coins add up, except where both tabs did the same one-time thing (that counts once) or together spent more than there
     was (then the latest purchase goes back to the shop: no item for coins that were already used). */
  function mPlayer(b, m, t, win) {
    const out = mMap(b, m, t, win, PLAYER_RULES); b = obj(b);
    let coins = (+t.coins || 0) + (+m.coins || 0) - (+b.coins || 0);
    const mf = m.townFound, tf = t.townFound, bf = b.townFound;
    if (mf && tf && mf.day === tf.day) {
      const old = bf && bf.day === mf.day ? bf.ids : [];
      new Set(mf.ids).forEach((id) => {
        const pay = (!old.includes(id) && tf.ids.includes(id) && +obj(mf.paid)[id]) || 0, d = out.stats && out.stats.daily && out.stats.daily[mf.day];
        coins -= pay; if (pay && d) d.coins = Math.max(0, d.coins - pay);
      });
    }
    const wasBought = (x) => (b.bought || []).some((y) => y.i === x.i);
    (m.bought || []).forEach((x) => { if (!wasBought(x) && (t.bought || []).some((y) => y.i === x.i)) coins += x.p; });
    const fresh = (out.bought || []).filter((x) => !wasBought(x));
    while (coins < 0 && fresh.length) {
      const x = fresh.pop(); coins += x.p;
      out.bought = out.bought.filter((y) => y.i !== x.i); out.owned = out.owned.filter((id) => id !== x.i);
    }
    out.coins = Math.max(0, coins);
    return onlyOwned(out, b, m, t);
  }
  const LOOK_OF = { hat: "hat", jacket: "jacketStyle", pack: "backpack", suit: "suit" };   // item kind -> field of the look
  /** Take off and put away what is not owned any more after a merge (a purchase that went back to the shop). */
  function onlyOwned(out, b, m, t) {
    const own = new Set(out.owned), eq = obj(out.equip), was = obj(b.equip);
    ["ride", "pet", "trail"].forEach((k) => {
      if (!eq[k] || own.has(k + ":" + eq[k])) return;
      if (was[k] && own.has(k + ":" + was[k])) eq[k] = was[k]; else delete eq[k];
    });
    if (eq.sledPaint && !own.has("ride:snowmobile")) delete eq.sledPaint;
    new Set([].concat(b.owned || [], m.owned || [], t.owned || [])).forEach((key) => {
      if (own.has(key)) return;
      const [kind, a, c] = String(key).split(":"), f = LOOK_OF[kind], look = out.look, pr = out.porch;
      if (f && look && look[f] === a) {
        const prev = b.look && b.look[f];
        out.look = SD.Kid.normLook(Object.assign({}, look, { [f]: prev && prev !== a && (prev === "none" || own.has(kind + ":" + prev)) ? prev : undefined }, kind === "suit" ? { suitVariant: undefined } : {}));
      }
      if (!pr || (kind !== "porch" && kind !== "yard")) return;
      const cat = kind === "yard" ? "yard" : a, id = kind === "yard" ? a : c;
      if (cat === "yard" || cat === "yardProp") {
        Object.keys(obj(pr.spots)).forEach((sp) => { if (pr.spots[sp] === id) pr.spots[sp] = "none"; });
        if (pr.yardProp === id) pr.yardProp = "none";
      } else if (pr[cat] === id) pr[cat] = PORCH_DEFAULT[cat];
    });
    return out;
  }

  /* The difference between two states, small enough to keep and to send along: [b, m] with only what changed, in a form the
     merge rules above take as "before" and "mine". Undefined when nothing changed. */
  const AS_LIST = ["owned", "achievements", "unseenGoals", "pendingSync"], AS_ONE = ["look", "clock", "townFound", "jingle"];
  function diff(b, m, key) {
    if (same(b, m)) return undefined;
    if (AS_LIST.includes(key) && Array.isArray(b) && Array.isArray(m)) {
      const B = new Set(b.map((x) => JSON.stringify(x))), M = new Set(m.map((x) => JSON.stringify(x)));
      return [b.filter((x) => !M.has(JSON.stringify(x))), m.filter((x) => !B.has(JSON.stringify(x)))];
    }
    if (AS_ONE.includes(key) || !isObj(b) || !isObj(m)) return [b, m];
    const out = [{}, {}];
    unionKeys(b, m).forEach((k) => {
      const d = diff(b[k], m[k], k); if (!d) return;
      if (d[0] !== undefined) out[0][k] = d[0];
      if (d[1] !== undefined) out[1][k] = d[1];
    });
    return out;
  }
  /** A change of one player; the purchases always go along, the merge needs all of them to settle who paid. */
  function playerDiff(b, m) {
    if (b == null || m == null) return [b == null ? null : {}, m == null ? null : m];
    const d = diff(b, m); d[0].bought = b.bought; d[1].bought = m.bought;
    // Items worn or placed after they were bought: name them on both sides (= no change), so onlyOwned() knows they had to be bought.
    const had = m.bought.filter((x) => m.owned.includes(x.i) && !(d[1].owned || []).includes(x.i)).map((x) => x.i);
    if (had.length && (d[1].look || d[1].porch)) { d[0].owned = (d[0].owned || []).concat(had); d[1].owned = (d[1].owned || []).concat(had); }
    return d;
  }
  const mSettings = (b, m, t, win) => mMap(b, m, t, win, { teacherAlerts: mAlerts });

  /** Put val into the live object: the town, the clock and the menus hold on to these objects, so they must stay the same ones. */
  function putInto(live, val) {
    Object.keys(live).forEach((k) => { if (!(k in val)) delete live[k]; });
    Object.keys(val).forEach((k) => {
      const a = live[k], v = val[k];
      if (k !== "look" && isObj(a) && isObj(v)) putInto(a, v);
      else if (Array.isArray(a) && Array.isArray(v)) { a.length = 0; v.forEach((x) => a.push(x)); }
      else live[k] = v;
    });
  }

  /** The settings as saved with the players: without this computer's own choices. */
  function setJSON() {
    const o = Object.assign({}, S.settings); DEVICE_FIELDS.forEach((k) => { delete o[k]; });
    return JSON.stringify(o);
  }
  function devJSON() { const o = {}; DEVICE_FIELDS.forEach((k) => { o[k] = S.settings[k]; }); return JSON.stringify(o); }
  function readDevice() {
    try { const d = JSON.parse(localStorage.getItem(DEVICE_KEY)); return isObj(d) ? d : null; } catch (e) { return null; }
  }
  /** Take over the stored device choices, except the ones changed here and not saved yet. */
  function pullDevice() {
    const d = readDevice(); if (!d) return;
    const was = JSON.parse(syncedDev), n = normSettings(Object.assign({ v: 3 }, d));
    DEVICE_FIELDS.forEach((k) => { if (!(k in d)) return; if (same(S.settings[k], was[k])) S.settings[k] = n[k]; was[k] = n[k]; });
    syncedDev = JSON.stringify(was); devMoved = true;
  }
  function writeDevice() {
    if (devMoved && devJSON() === syncedDev) return;
    pullDevice();
    const now = devJSON(); localStorage.setItem(DEVICE_KEY, now); syncedDev = now; devMoved = true;
  }

  /* `v` of the stored text = how many of these steps it has had. New ones go at the end, with an example in
     tests/save_account.test.mjs. Older versions of the game drop `v`: a step that runs twice must change nothing. */
  const STEPS = [
    // speechRate was a multiplier on 0.93 (1 = normal): now it is the real rate
    (d, t) => { if (!t.v) { t.speechRate = (+t.speechRate || 1) * 0.93; t.v = 2; } },
    // 12-09: the snowball fight went from 2 minutes to 1. A teacher's own 1½-minute pick is kept
    (d, t) => { if (!(t.v >= 3)) { if (+t.fightRound === 120) t.fightRound = 60; t.v = 3; } },
    // the day of the studio's bonus was only in the list of finished games
    (d, t, ps) => ps.forEach((p) => { const l = Array.isArray(p.pendingSync) ? p.pendingSync.filter((x) => x && x.daily) : []; if (!p.jingleDay && l.length) p.jingleDay = l.pop().day; }),
    // everybody in a save from before accounts is a Founding Snow Friend
    (d, t, ps) => ps.forEach((p) => { p.founder = 1; })
  ];
  /** Stored text -> {players, settings, w, damaged}, or null when it is not a save. One broken player never costs the others. */
  function readSave(raw) {
    let d; try { d = JSON.parse(raw); } catch (e) { return null; }
    if (!d || !Array.isArray(d.players)) return null;
    d.settings = obj(d.settings);
    for (let i = Math.max(0, +d.v || 0); i < STEPS.length; i++) STEPS[i](d, d.settings, d.players.filter(isObj));
    const marks = (w) => isObj(w) && isObj(w.seen) && w.g > 0 && Object.values(w.seen).every(Array.isArray), mk = obj(d.settings).mk;
    const ids = {}, out = { players: [], settings: obj(d.settings), mk: marks(mk) ? mk : null, w: marks(d.w) ? d.w : null, d: d.d, damaged: 0 };
    d.players.forEach((p, i) => {
      if (!isObj(p)) { out.damaged++; return; }
      // no id (very old saves) or a repeated one: give it the same new id in every tab
      let id = p.id ? String(p.id) : "old" + i + "-" + (p.created || 0);
      while (ids[id]) id += "x";
      ids[id] = 1; if (p.id !== id) p.id = id;
      out.players.push(p);
    });
    return out;
  }
  const tryNorm = (p) => { try { return normPlayer(p); } catch (e) { return null; } };

  /** Times of the kept unreadable saves, newest first. */
  function corruptTimes() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(CORRUPT_KEY)) out.push(+k.slice(CORRUPT_KEY.length) || 0); }
    return out.sort((x, y) => y - x);
  }
  const decidedAt = () => +localStorage.getItem(DECIDED_KEY) || 0;
  /** Is there an unreadable save nobody has decided about (bring players back, or start fresh)? The spare copy must stay as it is until then. */
  function undecided() { try { return !!unsafeRaw || corruptTimes().some((t) => t > decidedAt()); } catch (e) { return true; } }
  function decide() { try { localStorage.setItem(DECIDED_KEY, String(Math.max(Date.now(), corruptTimes()[0] || 0))); } catch (e) {} }
  /** Keep the raw text of a save that could not be read. False = there was no room, so nothing may write over it. */
  function keepCorrupt(raw) {
    unsafeRaw = raw;
    try {
      const had = corruptTimes().find((t) => localStorage.getItem(CORRUPT_KEY + t) === raw);
      if (had && had > decidedAt()) { unsafeRaw = null; return true; }
      if (had) localStorage.removeItem(CORRUPT_KEY + had);   // the same damage again after a decision: ask again
      const k = CORRUPT_KEY + Math.max(Date.now(), decidedAt() + 1);
      localStorage.setItem(k, raw);
      if (localStorage.getItem(k) === raw) { unsafeRaw = null; return true; }
    } catch (e) {}
    return false;
  }
  /** Unreadable saves are big: keep the 3 newest, and those already decided about for 30 days. */
  function dropOldCorrupt() {
    try {
      const done = decidedAt();
      corruptTimes().forEach((t, i) => { if (i >= 3 || (t <= done && Date.now() - t > 30 * 864e5)) localStorage.removeItem(CORRUPT_KEY + t); });
    } catch (e) {}
  }

  /* ---------- Telling the child ---------- */
  const NOTICES = {
    corrupt: "Some saved players could not be opened. Nothing was erased: a copy is kept. Please tell your teacher.",
    full: "This Chromebook can’t save right now. Please tell your teacher, and keep this page open.",
    ok: "Saving works again!",
    undone: "Those coins were already used in another tab, so the last thing you bought went back to the shop.",
    notbought: "This Chromebook can’t save right now, so nothing was bought. Your coins are safe!",
    update: "Snow Day was updated! Tap to refresh.",
    removed: "This player was taken off this Chromebook in another tab. Let’s go back to the start."
  };
  /** Set this to show the messages another way: S.onNotice(kind, text, info), kind "corrupt" | "full" | "ok" | "undone" | "notbought" | "update" | "removed". Return true when shown.
     "corrupt" needs the choice between S.restoreGood() and S.startFresh(); after "removed" and "update" the page has to reload. */
  S.onNotice = null;
  let bar = null, fullShownAt = 0;
  function notice(kind, info) {
    if (outdated && kind !== "update") return;
    if (kind === "full") { if (Math.abs(Date.now() - fullShownAt) < 120000) return; fullShownAt = Date.now(); }
    try { if (S.onNotice && S.onNotice(kind, NOTICES[kind], info || {})) return; } catch (e) {}
    if (!document.body) return;
    if (bar) bar.remove();
    bar = document.createElement("div");
    const me = bar;
    bar.id = "saveNotice"; bar.setAttribute("role", "alert");
    bar.style.cssText = "position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:9999;box-sizing:border-box;width:max-content;max-width:min(680px,94vw);" +
      "display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:center;padding:10px 16px;border-radius:16px;background:#fff8e1;color:#3b2a00;" +
      "border:3px solid " + (kind === "ok" ? "#2e7d32" : "#b26a00") + ";font:600 18px/1.35 Andika,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3)";
    const text = document.createElement("span"); text.style.flex = "1 1 300px"; text.textContent = NOTICES[kind]; bar.appendChild(text);
    const btn = (label, fn) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.onclick = fn;
      b.style.cssText = "min-height:44px;padding:6px 16px;border:0;border-radius:12px;background:#1f5fa8;color:#fff;font:inherit;cursor:pointer";
      bar.appendChild(b);
    };
    const close = () => { me.remove(); if (bar === me) bar = null; };
    const say = (t) => { text.textContent = t; me.querySelectorAll("button").forEach((b) => b.remove()); };
    const offer = () => {
      say(NOTICES.corrupt);
      btn("Bring back the players from " + info.goodDay, () => {
        const n = S.restoreGood(); say(n ? "Players are back: " + n + "." : "All the players in the copy are already here."); btn("OK", close);
      });
      btn("Not now", close);   // asked again on the next visit
      btn("Start fresh…", () => {
        say("Grown-ups: start fresh? The players saved on " + info.goodDay + " will not be offered again, and their copy will be replaced. This cannot be undone.");
        btn("Go back", offer); btn("Yes, start fresh without them", () => { S.startFresh(); close(); });
      });
    };
    document.body.appendChild(bar);
    if (kind === "corrupt" && info && info.goodDay) { offer(); return; }
    if (kind === "update") { btn("Refresh", () => location.reload()); return; }
    if (kind === "removed") { btn("OK", () => location.reload()); setTimeout(() => location.reload(), 8000); return; }
    btn("OK", () => { if (kind === "corrupt") decide(); close(); });   // corrupt without a spare copy: nothing to choose
    if (kind === "ok") setTimeout(close, 4000);
  }

  /** {day, raw} of the last good copy, or null. */
  function goodCopy() {
    try {
      const v = localStorage.getItem(BAK_KEY); if (!v) return null;
      const i = v.indexOf("|"); return { day: v.slice(0, i), raw: v.slice(i + 1) };
    } catch (e) { return null; }
  }
  function keepGood(raw) {
    try {
      if (S.account || undecided()) return;
      const day = S.dayKey(), old = localStorage.getItem(BAK_KEY);
      if (!old || !old.startsWith(day + "|")) localStorage.setItem(BAK_KEY, day + "|" + raw);
    } catch (e) {}   // no room for a spare copy: the save itself matters more
  }
  /** Add the players of the last good copy that are not here now (nobody here is changed). Returns how many came back. */
  S.restoreGood = function () {
    const g = goodCopy(), d = g && readSave(g.raw); if (!d) return 0;
    const add = d.players.filter((p) => !S.players.some((q) => q.id === p.id)).map(tryNorm).filter(Boolean);
    const w = d.w || d.mk;
    if (w) {
      /* The copy's marks say which changes its players hold, so no open tab may add those again. Changes this text counts
         as added since then belong to these players too. */
      learn(d.d);
      const later = missing({ seen: w.seen, cut: +w.cut || 0 }).filter((e) => seen[e.b] && seen[e.b][0] >= e.n).map((e) => JSON.parse(e.c).p);
      add.forEach((p) => later.forEach((c) => { const ch = c[p.id]; if (ch && ch[0] && ch[1]) putInto(p, JSON.parse(JSON.stringify(mPlayer(ch[0], ch[1], JSON.parse(JSON.stringify(p)), true)))); }));
      Object.keys(w.seen).forEach((k) => { if (!seen[k] || seen[k][0] < w.seen[k][0]) seen[k] = w.seen[k]; });
      cut = Math.max(cut, +w.cut || 0); G = Math.max(G, w.g);
    }
    const dev = JSON.parse(devJSON()), now = setJSON(), plain = normSettings(null); DEVICE_FIELDS.forEach((k) => { delete plain[k]; });
    if (now === JSON.stringify(plain)) {   // the teacher's settings were lost too, and nobody has set new ones
      putInto(S.settings, Object.assign(normSettings(d.settings), dev));
    }
    add.forEach((p) => S.players.push(p));
    if (flush()) decide();
    changed();
    return add.length;
  };
  /** Go on without the players of the last good copy (a grown-up's choice). */
  S.startFresh = decide;

  /** Other parts show coins and players: refresh them after another tab's changes came in. */
  function changed(coins) {
    const UI = SD.UI; if (!UI) return;
    try { if (S.player && coins != null && S.player.coins !== coins && UI.setCoins) UI.setCoins(S.player.coins); } catch (e) {}
    try { if (UI.onPlayersChanged) UI.onPlayersChanged(); } catch (e) {}
  }

  /* What the players looked like in the stored text, to tell later what this tab changed. Made from the text itself when
     first needed or when the page is idle, not while the game starts. */
  function makeBase() {
    if (baseRaw == null) return;
    const d = readSave(baseRaw); baseRaw = null;
    if (d) d.players.forEach((p) => { const n = tryNorm(p); if (n) synced.set(n.id, JSON.stringify(n)); });
  }
  const idle = (fn) => setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 5000 }) : fn()), 2000);

  S.load = function () {
    let raw = null, bad = false, good = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { S.canSave = false; }
    const d = raw ? readSave(raw) : null, newer = formatOf(raw) > FORMAT;
    if (d) {
      S.players = d.players.map(tryNorm).filter(Boolean); S.settings = normSettings(d.settings);
      bad = d.damaged > 0 || S.players.length < d.players.length;
      if (d.w) { seen = Object.assign({}, d.w.seen); cut = +d.w.cut || 0; G = d.w.g; lastW = d.w; learn(d.d); }
      else if (d.mk) { seen = Object.assign({}, d.mk.seen); cut = +d.mk.cut || 0; G = d.mk.g; }
      // An older save: the next write brings it up to date even if nothing else changed. Fields that must not stay in this
      // browser (see normPlayer, normSettings) are left out of the spare copy too.
      const priv = "teacherWebhookUrl" in d.settings || d.players.some((p) => p.email || p.googleSub);
      rewrite = priv || !d.w;
      if (!bad && S.players.length) good = priv ? S.exportJSON() : raw;
    } else bad = !!raw;
    if (newer) { loaded = true; stop(); return; }   // shown, but not touched
    if (bad) keepCorrupt(raw);
    lastRaw = baseRaw = raw; synced = new Map(); syncedSet = setJSON();
    // Older saves kept this computer's choices with the settings: S.settings has them already, and the first write moves them.
    syncedDev = devJSON(); pullDevice(); loaded = true;
    try { localStorage.setItem(KEY + ".test", "1"); localStorage.removeItem(KEY + ".test"); } catch (e) { S.canSave = false; }
    if (raw || bad) askAboutLost();
    const at = KEY; idle(() => { if (at !== KEY) return; makeBase(); if (good) keepGood(good); dropOldCorrupt(); });
    if (dirty) S.persist();   // asked for before the save was read
  };
  /** Open an account's file (its id) or the guests' (nothing). Only the open one's players are in S.players. For sync.js. False: not stored, stays open. */
  S.use = function (id, force) {
    if (loaded && (dirty || rewrite) && !flush() && !force) return false;
    try { writeDevice(); } catch (e) {}
    clearTimeout(timer); timer = 0;
    openKeys(id ? "snowDay.acct." + id : GUESTS); S.account = id || null; S.player = null;
    ME = U.uid(); lastRaw = baseRaw = lastW = unsafeRaw = null; synced = new Map(); known.clear(); seen = {}; cut = G = seq = 0;
    dirty = rewrite = failing = removed = devMoved = loaded = false; clockSaved = "";
    const live = S.settings, now = normSettings({ v: 3 });
    ALL_DEVICE.forEach((k) => { now[k] = live[k]; });
    DEVICE_FIELDS = id ? ["quality", "voiceName"] : ALL_DEVICE;
    S.players = []; S.settings = now; S.load();
    putInto(live, S.settings); S.settings = live;
    return true;
  };
  /** On every visit until someone decides: offer the players of the spare copy. */
  function askAboutLost() {
    if (S.account || !undecided()) return;
    const g = goodCopy(), d = g && readSave(g.raw);
    notice("corrupt", { goodDay: d && d.players.length ? g.day : null });
  }

  /** Remember the changes that came along with a text. */
  function learn(list) {
    (Array.isArray(list) ? list : []).forEach((e) => {
      if (!isObj(e) || typeof e.b !== "string" || !(e.n > 0) || !(e.g > 0) || !isObj(e.c) || e.b === ME) return;
      const l = known.get(e.b) || []; if (l.some((x) => x.n === e.n)) return;
      l.push({ b: e.b, n: e.n, g: e.g, c: JSON.stringify(e.c) }); l.sort((x, y) => x.n - y.n);
      known.set(e.b, l.slice(-KEEP_OTHERS));
    });
    if (known.size > MAX_SEEN) {   // forget the tabs that have been silent longest
      const last = (l) => l[l.length - 1].g;
      [...known].filter(([b]) => b !== ME).sort((x, y) => last(x[1]) - last(y[1])).slice(0, known.size - MAX_SEEN).forEach(([b]) => known.delete(b));
    }
  }
  /** The known changes that a text with mark w does not hold, in the order they were made. */
  function missing(w) {
    const out = [];
    known.forEach((list, by) => {
      const at = w.seen[by]; let n = at ? at[0] : 0;
      list.forEach((e) => {
        if (e.n <= n) return;
        if (!at && e.g <= w.cut) { n = e.n; return; }   // from a tab dropped from the list: counts as added
        if (by === ME || e.n === n + 1) { out.push(e); n = e.n; }   // another tab's changes only without a gap
      });
    });
    return out.sort((x, y) => x.g - y.g || (x.b < y.b ? -1 : 1));
  }
  /** Does a text with mark a hold every change that one with mark b holds? */
  const covers = (a, b) => Object.keys(b.seen).every((k) => (a.seen[k] ? a.seen[k][0] >= b.seen[k][0] : b.seen[k][1] <= a.cut));
  const plus = (sn, list) => { const o = Object.assign({}, sn); list.forEach((e) => { o[e.b] = [e.n, e.g]; }); return o; };
  const mark = () => ({ seen, cut });

  /** The stored text is not the one this tab knows: take its news in and keep this tab's own changes on top. */
  function absorb(raw) {
    const d = readSave(raw), w = d && d.w;
    if (!d || d.damaged) {   // this tab still has the players, so there is nothing to ask unless there was before
      const asked = undecided(); keepCorrupt(raw);
      if (!asked && !unsafeRaw && S.players.length) decide();
    }
    if (!d) { lastRaw = raw; rewrite = true; return; }
    const edited = w && same(w, lastW);   // the mark I know but other content: edited by hand, take it
    lastRaw = raw; lastW = w;
    if (!w) { fromOld(d); rewrite = true; return; }
    learn(d.d); G = Math.max(G, w.g);
    if (w.seen[ME] && w.seen[ME][0] > seq) { ME = U.uid(); seq = 0; }   // another tab has my id
    if (!edited && !covers(w, mark())) {   // it misses changes that are in here
      const add = missing(mark());
      if (covers({ seen: plus(seen, add), cut }, w)) { mine(add); rewrite = true; return; }   // and I know all it has: mine is the fuller one
    } else if (!edited && covers(mark(), w)) { merge(d, w, []); rewrite = false; return; }   // the same changes; the stored text may hold more from an old version
    const add = missing(w);
    merge(d, w, add); rewrite = add.length > 0;
  }
  /* A tab with an older version of the game wrote: what it had when it was opened, plus its own unnumbered changes.
     settings.mk says which numbered changes are in there; without it that tab was opened before the first numbered one.
     Add the others again, each once. When this tab does not know them all, what it has is the fuller save: keep that. (Then
     what the old tab did is lost until it is refreshed. Guessing it could pay twice.) */
  function fromOld(d) {
    const w = { by: "", g: d.mk ? d.mk.g : 0, cut: d.mk ? +d.mk.cut || 0 : 0, seen: d.mk ? d.mk.seen : {} };
    G = Math.max(G, w.g);
    const add = missing(w);
    if (covers({ seen: plus(w.seen, add), cut: w.cut }, mark())) {
      d.players.forEach((p) => {   // that version drops the count of all-star games and counts the short queue instead
        const was = synced.get(p.id), n = was ? +obj(parse(was).stats).topStars || 0 : 0;
        if (!add.some((e) => JSON.parse(e.c).p[p.id]) && isObj(p.stats) && p.stats.topStars == null) p.stats.topStars = Math.max(n, normTopStars(null, p.pendingSync));
      });
      merge(d, w, add); return;
    }
  }
  /** Add known changes to what this tab has. */
  function mine(add) {
    if (!add.length) return;
    merge({ players: [...synced.values()].map(parse), settings: parse(syncedSet) }, { seen, cut, g: lastW ? lastW.g : 0, by: "" }, add);
  }
  /** Make base d (with mark w) plus the changes in add the new common state, and put this tab's unsaved changes on top. */
  function merge(d, w, add) {
    const me = S.player, coins = me && me.coins, bought = me && me.bought ? me.bought.filter((x) => x.b === ME).map((x) => x.i) : [];
    const newer = (e) => e.g > w.g || (e.g === w.g && e.b > w.by), adds = add.map((e) => ({ e, c: JSON.parse(e.c) }));
    const theirs = new Map(d.players.map((p) => [p.id, p])), live = new Map(S.players.map((p) => [p.id, p]));
    const next = [], nextSynced = new Map(), wasHere = !!me && live.has(me.id);
    new Set([...theirs.keys(), ...live.keys(), ...adds.flatMap((x) => Object.keys(x.c.p))]).forEach((id) => {
      const mineP = live.get(id), was = synced.get(id);
      let t = theirs.get(id);
      if (t && JSON.stringify(t) === was && !adds.some((x) => x.c.p[id])) {   // nothing new about this player
        if (mineP) next.push(mineP);
        nextSynced.set(id, was); return;
      }
      if (t) { const n = tryNorm(t); t = n ? JSON.parse(JSON.stringify(n)) : undefined; }
      adds.forEach(({ e, c }) => {
        const ch = c.p[id]; if (!ch) return;
        if (ch[1] == null) t = undefined;
        else if (ch[0] == null) { if (!t || newer(e)) t = ch[1]; }   // new, or brought back from a file in both tabs
        else if (t) t = mPlayer(ch[0], ch[1], t, newer(e));
      });
      if (t) t = JSON.parse(JSON.stringify(t));
      if (!t && mineP && was != null && w) return;   // removed in the other tab
      if (t) nextSynced.set(id, JSON.stringify(t));
      if (!mineP) { if (t && was == null) next.push(normPlayer(t)); return; }   // new there, or removed here
      if (t) putInto(mineP, mPlayer(was == null ? t : parse(was), JSON.parse(JSON.stringify(mineP)), t, true));
      next.push(mineP);
    });
    S.players.length = 0; next.forEach((p) => S.players.push(p));
    const dev = JSON.parse(devJSON()), strip = (o) => { DEVICE_FIELDS.forEach((k) => { delete o[k]; }); return o; };
    let ts = strip(JSON.parse(JSON.stringify(normSettings(d.settings))));
    adds.forEach(({ e, c }) => { if (c.s) ts = mSettings(c.s[0], c.s[1], ts, newer(e)); });
    const ms = mSettings(syncedSet ? parse(syncedSet) : ts, JSON.parse(setJSON()), ts, true);
    syncedSet = JSON.stringify(ts); putInto(S.settings, JSON.parse(JSON.stringify(Object.assign(ms, dev))));
    synced = nextSynced;
    if (w) { seen = plus(w.seen, add); cut = +w.cut || 0; }
    changed(coins);
    if (me && bought.some((i) => !me.owned.includes(i))) { notice("undone"); setTimeout(showOwned, 0); }
    if (me && !removed && !S.players.includes(me) && wasHere) { removed = true; if (SD.E) SD.E.paused = true; notice("removed"); }
  }
  /** A purchase went back to the shop: the pet, ride and clothes on screen follow. */
  function showOwned() {
    const p = S.player; if (!p) return;
    [() => SD.App.kid.setLook(p.look), () => SD.Town.refreshPet(p), () => SD.Town.setRide(S.rideOf(p), true), () => SD.Lodge.refreshPlayer()].forEach((f) => { try { f(); } catch (e) {} });
  }

  /** The save belongs to a newer version of the game: never write again, ask for a refresh. */
  function stop() {
    if (outdated) return;
    outdated = true; dirty = rewrite = false; clearTimeout(timer); timer = 0; notice("update");
  }
  /** Bring this tab up to date with the stored text and with changes that arrived but are in no text any more. */
  function pull() {
    const raw = localStorage.getItem(KEY);
    if (outdated || formatOf(raw) > FORMAT) { stop(); return raw; }
    makeBase();
    if (raw && raw !== lastRaw) absorb(raw);
    else { const add = missing(mark()); if (add.length) { mine(add); rewrite = true; } }
    return raw;
  }
  /** After pull(): write if the stored text misses something. A lost purchase and a save from an old version at once, my other changes soon; another tab's a little later, as it will usually do that itself. */
  function repair() {
    if (!rewrite) return;
    const lost = lastW ? missing(lastW) : [], own = lost.filter((e) => e.b === ME);
    if (!lastW || own.some((e) => e.buy)) flush();   // !lastW: an old version wrote over everything, also when this tab is hidden
    else schedule(own.length ? 0 : 1000 + Math.random() * 3000);
  }

  /** Take in what another tab saved. Cheap when nothing changed (one read and compare, no parsing). */
  function sync() {
    if (!loaded) return;
    try { pull(); } catch (e) {}
    repair();
  }
  S.sync = sync;

  function failed() {
    S.canSave = false; failing = true; dirty = true; notice("full");
    clearTimeout(timer); timer = setTimeout(flush, RETRY_GAP);   // room may be made later
    return false;
  }
  /** setItem that gives up the spare copy when there is no room for the save itself. */
  function store(text) {
    try { localStorage.setItem(KEY, text); return; } catch (e) {
      const bak = localStorage.getItem(BAK_KEY); if (!bak || undecided()) throw e;
      localStorage.setItem(BAK_KEY, bak);   // throws when the browser refuses every write: then keep the copy, it could not be put back
      localStorage.removeItem(BAK_KEY);
      try { localStorage.setItem(KEY, text); } catch (e2) { try { localStorage.setItem(BAK_KEY, bak); } catch (e3) {} throw e2; }
    }
  }
  /** The newest changes of all tabs, for tabs that miss them (big ones stay with the tab that made them). */
  function newest(e) {
    const all = e ? [e] : []; let room = 8000;
    known.forEach((l) => all.push(...l.slice(-12)));
    return all.sort((x, y) => y.g - x.g).slice(0, 12).filter((x) => x.c.length < 4000 && (room -= x.c.length) > 0)
      .map((x) => '{"b":' + JSON.stringify(x.b) + ',"n":' + x.n + ',"g":' + x.g + ',"c":' + x.c + "}").join(",");
  }
  /** Write now what is waiting. Returns true when everything is stored. */
  function flush() {
    clearTimeout(timer); timer = 0;
    if (!loaded) return false;
    lastTry = Date.now();
    try {
      const raw = pull(); if (outdated) return false;
      if (unsafeRaw && !keepCorrupt(unsafeRaw)) return failed();
      if (S.x) S.players.forEach(S.x.before);
      const strs = S.players.map((p) => JSON.stringify(p)), set = setJSON(), next = new Map(), c = { p: {}, s: null };
      let buy = false;
      S.players.forEach((p, i) => {
        const was = synced.get(p.id); next.set(p.id, strs[i]); if (was === strs[i]) return;
        const d = c.p[p.id] = playerDiff(parse(was), parse(strs[i]));
        if (d[0] && !same(d[0].bought, d[1].bought)) buy = true;
      });
      synced.forEach((v, id) => { if (!next.has(id)) c.p[id] = [{}, null]; });
      if (set !== syncedSet) c.s = diff(parse(syncedSet), parse(set)) || null;
      const news = !!c.s || Object.keys(c.p).length > 0;
      if (news || rewrite || !raw) {
        const g = G + 1, e = news ? { b: ME, n: seq + 1, g, c: JSON.stringify(c), buy } : null, see = plus(seen, e ? [e] : []); let cutNow = cut;
        Object.keys(see).sort((x, y) => see[y][1] - see[x][1]).slice(MAX_SEEN).forEach((k) => { cutNow = Math.max(cutNow, see[k][1]); delete see[k]; });
        const w = { f: FORMAT, by: ME, g, cut: cutNow, seen: see };
        const text = '{"w":' + JSON.stringify(w) + ',"d":[' + newest(e) + '],"players":[' + strs.join(",") + '],"settings":' + set.slice(0, -1) + ',"mk":' + JSON.stringify({ g, cut: cutNow, seen: see }) + '},"v":' + STEPS.length + "}";
        store(text);
        lastRaw = text; lastW = w; synced = next; syncedSet = set; seen = see; cut = cutNow; G = g; rewrite = false;
        if (e) { seq = e.n; known.set(ME, (known.get(ME) || []).concat(e).slice(-KEEP_MINE)); }
      }
      dirty = false; S.canSave = true;
      try { writeDevice(); } catch (e) { failed(); return true; }   // the players are stored; the volume and such follow later
      if (failing) { failing = false; fullShownAt = 0; notice("ok"); }
      return true;
    } catch (e) { return failed(); }
  }
  S.flush = flush;

  /** Save soon: at most one write every 2 s, and one for everything changed in the same moment. At once with now = true
     (purchases) and in a hidden tab, whose timers the browser slows down and which it may close without a word. */
  S.persist = function (now) {
    dirty = true;
    if (!loaded || outdated) return;   // before loading: S.load() writes it, after reading what is stored
    if (now === true || document.hidden) flush(); else schedule(0);
  };
  function schedule(extra) {
    if (timer) return;
    const gap = failing ? RETRY_GAP : document.hidden ? HIDDEN_GAP : WRITE_GAP;
    timer = setTimeout(flush, Math.min(gap, Math.max(0, lastTry + gap - Date.now())) + extra);   // min: the clock may have been set back
  }
  const leave = () => { if (S.player && S.saveClock() && !rewrite) return; if (dirty || rewrite) flush(); };
  window.addEventListener("pagehide", leave);
  document.addEventListener("freeze", leave);   // the browser puts a hidden tab to sleep
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (dirty || rewrite) flush(); return; }
    clearTimeout(timer); timer = 0; sync(); if (dirty || rewrite) schedule(0);
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) sync(); });
  /** Only the start of a stored text: {w, d}. */
  function head(raw) {
    const i = raw && raw.startsWith('{"w":') ? raw.indexOf(',"players":[') : -1;
    try { const h = i > 0 ? JSON.parse(raw.slice(0, i) + "}") : null; return h && isObj(h.w) && isObj(h.w.seen) && h.w.g > 0 ? h : null; } catch (e) { return null; }
  }
  window.addEventListener("storage", (e) => {
    if (!loaded) return;
    if (e.key === DEVICE_KEY) { pullDevice(); return; }
    if (e.key !== KEY || !e.newValue || e.newValue === lastRaw) return;
    if (formatOf(e.newValue) > FORMAT) { stop(); return; }
    const h = head(e.newValue);
    if (h) { learn(h.d); G = Math.max(G, h.w.g); }
    if (document.hidden) {   // a hidden tab catches up when it is shown or writes, unless the stored text misses something
      let raw = null; try { raw = localStorage.getItem(KEY); } catch (err) {}
      const now = raw === e.newValue ? h : head(raw);
      if (now && !missing(now.w).length) return;
    }
    sync();
  });

  const guests = (l) => l.filter((p) => !String(p.id).startsWith("acct-"));
  S.exportJSON = () => JSON.stringify({ v: STEPS.length, players: guests(S.players), settings: Object.assign(JSON.parse(setJSON()), G ? { mk: { g: G, cut, seen } } : {}) }, null, 2);
  S.importJSON = function (text) {
    const d = readSave(text);
    if (!d) throw new Error("Not a Snow Day backup");
    const dev = JSON.parse(devJSON());   // this computer keeps its own volume, picture and voice
    S.players = guests(d.players).map(normPlayer); S.settings = Object.assign(normSettings(d.settings), dev); S.persist(true);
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
   * Save the current player's clock now (with anything else still waiting). flush() merges with what another tab saved, so
   * this cannot take back its coins; same-day counts never go down.
   */
  let clockSaved = "";
  S.saveClock = function () {
    const p = S.player; if (!p || !p.clock || !S.players.includes(p)) return false;
    const c = S.clockOf(p), key = p.id + JSON.stringify(Object.assign({}, c, { last: 0 }));
    if (!dirty && key === clockSaved) return true;   // page close asks twice
    // the save was cleared by someone: a clock alone must not bring it back
    if (!dirty) try { if (lastRaw && localStorage.getItem(KEY) == null) return false; } catch (e) { return false; }
    c.last = Date.now();
    if (!flush()) return false;
    clockSaved = p.id + JSON.stringify(Object.assign({}, c, { last: 0 }));
    return true;
  };
  function today(p) {
    const k = S.dayKey();
    return p.stats.daily[k] || (p.stats.daily[k] = { skills: {}, games: 0, coins: 0 });
  }
  function touch(p) { p.updatedAt = Date.now(); }

  /* ---------- Accounts: net.js and sync.js, fetched at the first sign-in. All about them, S.x too, is in sync.js. ---------- */
  S.x = null; S.account = null;
  const note = (type, d) => (S.x && S.account ? S.x.note(type, d) : null);
  let cloud = null;
  const script = (f) => new Promise((ok, no) => {
    const s = document.createElement("script"), m = document.querySelector('meta[name="snowday-build"]');
    s.src = f + (m ? "?v=" + m.content : ""); s.onload = ok; s.onerror = no; document.head.appendChild(s);
  });
  S.cloud = () => cloud || (cloud = script("js/core/net.js").then(() => script("js/core/sync.js")).then(() => SD.Sync).catch((e) => { cloud = null; throw e; }));
  S.signIn = (me) => S.cloud().then((C) => C.signIn(me));
  S.signOut = (o) => (SD.Sync ? SD.Sync.signOut(o) : S.cloud().then((C) => C.signOut(o)));
  S.parts = { rules: PLAYER_RULES, lists: AS_LIST, known, onlyOwned, showOwned, changed };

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
    if (n > 0) { today(p).coins += n; note("coins", { amount: n }); }
    touch(p); S.persist();
    if (SD.Ach && SD.Ach.track && n > 0) try { SD.Ach.track("coin", { amount: n, total: p.coins }); } catch (e) {}
    return p.coins;
  };
  /** Store a change that must not wait. False = it could not be stored, and the caller has to take the change back. */
  function atOnce() { dirty = true; return !loaded || flush(); }
  /**
   * Shop purchase for the current player: itemId (e.g. "ride:skis") for price coins. Returns true when bought.
   * False when there is no player, not enough coins, or it is already owned. Spending never touches the daily
   * earned-coins rollup (that counts coins earned only).
   */
  S.buy = function (itemId, price) {
    const p = S.player; if (!p || !itemId) return false;
    sync();   // coins may have been spent in another tab
    price = Math.max(0, Math.round(+price || 0));
    if (p.owned.includes(itemId) || p.coins < price) return false;
    p.coins -= price; p.owned.push(String(itemId));
    p.bought = (p.bought || []).concat({ i: String(itemId), p: price, t: Date.now(), b: ME }).slice(-MAX_BOUGHT);
    const e = note("purchase", { item: String(itemId), price });
    touch(p);
    if (atOnce()) return true;
    if (e) S.x.undo(e);
    // Not stored: no purchase. An unwritten one could end as two things for one price.
    const x = p.bought.find((y) => y.i === String(itemId) && y.b === ME);
    if (x) { p.coins += price; p.owned = p.owned.filter((i) => i !== x.i); p.bought = p.bought.filter((y) => y !== x); }
    notice("notbought");
    setTimeout(() => { try { SD.UI.toast("Nothing was bought. Your coins are safe!"); } catch (e) {} }, 0);   // over the shop's "not enough coins"
    return false;
  };
  /**
   * S.buy() while no other tab can buy: resolves to true when bought. Use this one in shops (await it). Two plain S.buy()
   * calls in two tabs in the same instant can both say yes; when the tabs merge, the later one is undone (see mPlayer).
   */
  S.buyAsync = function (itemId, price) {
    const L = typeof navigator !== "undefined" && navigator.locks;
    if (!L || typeof L.request !== "function") return Promise.resolve(S.buy(itemId, price));
    return L.request("snowDay.buy", () => {
      const ok = S.buy(itemId, price);
      return ok ? U.sleep(80).then(() => { sync(); return S.owns(itemId); }) : ok;   // time for the write to reach the other tabs before one of them may buy
    });
  };
  /**
   * Something that can be collected once a day (a golden snowflake): true when it is new, and then coins are paid. False when it was taken
   * before, or cannot be stored now. Reads what other tabs found first; if two tabs still take it in the same instant, the merge pays it once.
   */
  S.collectOnce = function (id, coins) {
    const p = S.player; if (!p || !id) return false;
    sync();
    const f = p.townFound || (p.townFound = { day: S.dayKey(), ids: [], paid: {} });
    if (f.ids.includes(id)) return false;
    const paid = f.paid || (f.paid = {}), day = today(p);
    f.ids.push(id);
    if (coins > 0) { paid[id] = coins; p.coins += coins; day.coins += coins; }
    const e = note("collect", { id, coins: coins || 0 });
    touch(p);
    if (!atOnce()) {
      if (e) S.x.undo(e);
      f.ids = f.ids.filter((x) => x !== id);
      if (coins > 0) { delete paid[id]; p.coins = Math.max(0, p.coins - coins); day.coins = Math.max(0, day.coins - coins); }
      return false;
    }
    if (coins > 0 && SD.Ach && SD.Ach.track) try { SD.Ach.track("coin", { amount: coins, total: p.coins }); } catch (e) {}
    return true;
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
    note("answer", { skill, right: !!right, ms });
    touch(p); S.persist();
  };
  /** Remember one answer for SD.Q.rushWait: hasty = wrong and fast. Hasty ones are stored at once, for a reload or another tab. */
  S.noteHaste = function (hasty) {
    const p = S.player; if (!p) return;
    const h = p.haste = normHaste(p.haste);
    h.last = byTime(h.last.concat([[Math.max(Date.now(), h.last.length ? h.last[h.last.length - 1][0] + 1 : 0), hasty ? 1 : 0, Math.floor(Math.random() * 1e6)]]));
    S.persist(!!hasty);
  };
  /** The latest answers, oldest first, true for each hasty one; those from other tabs too. */
  S.hasteOf = function () {
    if (!S.player) return [];
    sync();
    return normHaste(S.player.haste).last.map((x) => !!x[1]);
  };
  /** A round is being played now (true), or is finished (false). Returns when it was last played before this, 0 = finished. */
  S.roundOpen = function (on) {
    const p = S.player; if (!p) return 0;
    const h = p.haste = normHaste(p.haste), was = h.open;
    h.open = on ? Date.now() : 0; S.persist();
    return was;
  };
  /** The active player's practice record (see normPractice). change(record) may change it; it is then saved. */
  S.practice = function (change) {
    const p = S.player; if (!p) return { n: 0, at: {} };
    const x = p.practice || { n: 0, at: {} };
    if (change) { change(x); p.practice = normPractice(x); touch(p); S.persist(); }
    return x;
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
    const entry = Object.assign({ type: "session", game: gameId, score: score == null ? null : score, day: S.dayKey(), t: Date.now() }, session || {});
    p.pendingSync.push(entry); note("game_end", entry);
    if (entry.daily) p.jingleDay = entry.day;
    if (allStars(entry)) p.stats.topStars = (p.stats.topStars || 0) + 1;
    if (p.pendingSync.length > 200) p.pendingSync.splice(0, p.pendingSync.length - 200);
    touch(p); S.persist(true);   // at once, with the coins of the results card: a crash now must not take them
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
