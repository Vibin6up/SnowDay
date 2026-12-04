/* Snow Day core: saved players and teacher settings (localStorage, this browser only).
   Change the shape of saved data only here, and keep normPlayer() able to read older saves (DESIGN_v2 6.3). */
(function (SD) {
  "use strict";
  const U = SD.U, KEY = "snowDay.v1";
  const SUBJECTS = ["ela", "math", "both"];
  const RATES = [0.8, 0.93, 1.05];          // Slow / Normal / Brisk
  const DEFAULT_SETTINGS = {
    v: 2,
    skills: {},          // skillId -> false when the teacher turns it off (missing = on)
    qCount: 5,           // questions in each question break
    fightRound: 120,     // snowball fight: seconds in the first round
    calmMode: false,     // gentler games (no snowballs thrown back at you)
    cocoaBuild: true,    // Hot Cocoa Stand: build drinks with marshmallows (false = pick the answer mug only)
    readAloud: true,     // read questions and banners aloud
    readChoices: true,   // also read the answer choices
    voiceName: "",       // "" = Auto (best Edge Natural / Neural voice)
    speechRate: 0.93,    // real SpeechSynthesis rate: 0.8 Slow, 0.93 Normal, 1.05 Brisk
    sound: true,
    music: true,         // background music (audio.js)
    musicVolume: 0.35,   // music level relative to sound effects
    quality: "auto"      // "auto" | "low" | "high"
  };
  const S = { players: [], settings: Object.assign({}, DEFAULT_SETTINGS), canSave: true, player: null, SUBJECTS, RATES };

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
    if (out.ride != null && (typeof out.ride !== "string" || out.ride === "boots")) delete out.ride;
    return out;
  }
  function normPlayer(p) {
    p = p || {};
    const stats = obj(p.stats);
    return {
      id: p.id || U.uid(), name: String(p.name || "Player").slice(0, 14), v: 2,
      googleSub: p.googleSub || null, email: p.email || null, classId: p.classId || null,
      grade: clampGrade(p.grade),
      subject: SUBJECTS.includes(p.subject) ? p.subject : "both",
      lockedByTeacher: !!p.lockedByTeacher,
      look: SD.Kid.normLook(p.look),
      coins: Math.max(0, Math.floor(+p.coins || 0)),
      owned: Array.isArray(p.owned) ? p.owned.filter((x, i, a) => typeof x === "string" && a.indexOf(x) === i) : [],   // shop item ids ("ride:skis", ...)
      equip: normEquip(p.equip),                                 // slot -> item id (equip.ride = a ride id; missing = boots)
      stats: {
        plays: Object.assign({}, obj(stats.plays)), best: Object.assign({}, obj(stats.best)),
        skills: Object.assign({}, obj(stats.skills)), daily: normDaily(stats.daily)
      },
      pendingSync: Array.isArray(p.pendingSync) ? p.pendingSync.slice(-200) : [],
      townFound: p.townFound && typeof p.townFound === "object" ? { day: String(p.townFound.day || ""), ids: Array.isArray(p.townFound.ids) ? p.townFound.ids.slice() : [] } : undefined,
      townSeen: p.townSeen && typeof p.townSeen === "object" ? JSON.parse(JSON.stringify(p.townSeen)) : undefined,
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
    out.voiceName = typeof out.voiceName === "string" ? out.voiceName : "";
    out.v = 2;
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

  /** Give the current player coins (negative to spend). Returns the new total. */
  S.addCoins = function (n) {
    const p = S.player; if (!p) return 0;
    n = Math.round(+n || 0);
    p.coins = Math.max(0, p.coins + n);
    if (n > 0) today(p).coins += n;
    touch(p); S.persist(); return p.coins;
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
