/* Snow Day core: Skill Badges by Mastery OR Growth (W-30, D92) and Shared Street Projects (W-32, W-34).
 *
 * Classic script (IIFE on window.SD, iOS 15.4-compatible, zero bundler/ESM).
 * Strictly inert visually on pilot "/" until opened via SD.SkillBadges.openModal(opts) or the Journal hub pill.
 * Rules upheld strictly:
 *   - 12 kid-friendly named picture badges; each earns ONCE per skill via EITHER:
 *       * Mastery path: >= 80% right over >= 10 recent answers across >= 2 distinct local days, OR
 *       * Growth path: climbing >= 2 adaptive tiers above start tier across >= 2 distinct local days
 *         with >= 20 counted answers (never shuts out struggling kids!).
 *   - Badge ladder unlocks: Star Roof (5 badges) and Snow Castle Trim (10 badges).
 *   - 3 Shared Street Projects (Neighborhood Spruce, Grand Snow Castle, Village Bridge Repair)
 *     progressing strictly by total questions finished (NOT right-only; NEVER storing or showing
 *     per-child totals, contributions, or rankings).
 *   - Persists idempotently in localStorage per player / street (NEVER mutates save.js).
 *   - Modal a11y & D60: role="dialog", aria-modal="true", >= 44px hit targets, Escape closes &
 *     restores focus, Tab focus trap, switch-scan & reduceMotion/calmMode/high-contrast safe,
 *     ZERO free text, ZERO grades, ZERO levels, ZERO tier labels, ZERO percentages shown to kids!
 */
(function (global) {
  "use strict";

  var SD = (global.SD = global.SD || {});
  var doc = typeof document !== "undefined" ? document : null;

  /* =========================================================================
   * Shared Helpers
   * ========================================================================= */
  function escHtml(s) {
    if (SD.U && typeof SD.U.esc === "function") return SD.U.esc(s);
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatLocalDayKey(dateObj) {
    var d = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseDayKey(input) {
    if (typeof input === "string") {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
      if (m) {
        var mo = parseInt(m[2], 10);
        var da = parseInt(m[3], 10);
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
          return m[1] + "-" + m[2] + "-" + m[3];
        }
      }
    }
    if (input instanceof Date && !isNaN(input.getTime())) {
      return formatLocalDayKey(input);
    }
    if (SD.save && typeof SD.save.dayKey === "function") {
      try {
        var sk = SD.save.dayKey();
        if (typeof sk === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sk)) return sk;
      } catch (e) {}
    }
    return formatLocalDayKey(new Date());
  }

  function safeStorageGet(key) {
    try {
      if (global.localStorage && typeof global.localStorage.getItem === "function") {
        return global.localStorage.getItem(key);
      }
    } catch (e) {}
    return null;
  }

  function safeStorageSet(key, val) {
    try {
      if (global.localStorage && typeof global.localStorage.setItem === "function") {
        global.localStorage.setItem(key, val);
        return true;
      }
    } catch (e) {}
    return false;
  }

  function safeStorageRemove(key) {
    try {
      if (global.localStorage && typeof global.localStorage.removeItem === "function") {
        global.localStorage.removeItem(key);
        return true;
      }
    } catch (e) {}
    return false;
  }

  function playTap() {
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") {
      try { SD.A.sfx.tap(); } catch (e) {}
    }
  }

  function playChime() {
    if (SD.A && SD.A.sfx) {
      try {
        if (typeof SD.A.sfx.chime === "function") SD.A.sfx.chime();
        else if (typeof SD.A.sfx.jingle === "function") SD.A.sfx.jingle();
      } catch (e) {}
    }
  }

  function announce(msg) {
    if (!msg) return;
    if (SD.AAA && typeof SD.AAA.announce === "function") {
      try { SD.AAA.announce(msg, "polite"); return; } catch (e) {}
    }
    if (SD.Access && typeof SD.Access.announce === "function") {
      try { SD.Access.announce(msg); } catch (e) {}
    }
  }

  function showCaption(cueId, text) {
    if (!text) return;
    if (SD.Captions && typeof SD.Captions.show === "function") {
      try { SD.Captions.show(cueId || "star", text); } catch (e) {}
    }
  }

  function resolvePlayerId(opts) {
    var o = opts || {};
    if (typeof o.playerId === "string" && o.playerId.trim()) return o.playerId.trim();
    if (o.player && typeof o.player.id === "string" && o.player.id.trim()) return o.player.id.trim();
    if (SD.save && SD.save.player && typeof SD.save.player.id === "string" && SD.save.player.id.trim()) {
      return SD.save.player.id.trim();
    }
    return "local";
  }

  function resolveStreetId(opts) {
    var o = opts || {};
    if (typeof o.streetId === "string" && o.streetId.trim()) return o.streetId.trim();
    if (SD.Live && typeof SD.Live.streetId === "string" && SD.Live.streetId.trim()) {
      return SD.Live.streetId.trim();
    }
    if (SD.save && SD.save.player && typeof SD.save.player.streetId === "string" && SD.save.player.streetId.trim()) {
      return SD.save.player.streetId.trim();
    }
    return "maple-crescent";
  }

  function normalizeTier(val) {
    if (val === "K" || val === "k") return 0;
    if (typeof val === "number" && isFinite(val)) return Math.floor(val);
    if (typeof val === "string" && /^-?\d+$/.test(val.trim())) return parseInt(val.trim(), 10);
    return null;
  }

  /* =========================================================================
   * 1) SD.SkillBadges (W-30, D92)
   *    12 kid-friendly picture badges earned ONCE via Mastery OR Growth.
   * ========================================================================= */
  var BADGES_STORAGE_PREFIX = "snowDay.skillBadges.v1:";
  var MASTERY_MIN_ANSWERS = 10;
  var MASTERY_RECENT_CAP = 20;
  var MASTERY_MIN_RATE = 0.8;
  var MASTERY_MIN_DAYS = 2;
  var GROWTH_MIN_TIER_CLIMB = 2;
  var GROWTH_MIN_DAYS = 2;
  var GROWTH_MIN_ANSWERS = 20;
  var MAX_EVENT_IDS = 160;

  var SKILL_BADGES = Object.freeze([
    Object.freeze({
      id: "number_navigator",
      name: "Number Navigator",
      icon: "🧭",
      subject: "math",
      desc: "Exploring numbers and operations with steady curiosity."
    }),
    Object.freeze({
      id: "fraction_friend",
      name: "Fraction Friend",
      icon: "🍕",
      subject: "math",
      desc: "Sharing and comparing equal parts with care."
    }),
    Object.freeze({
      id: "story_detective",
      name: "Story Detective",
      icon: "🔎",
      subject: "ela",
      desc: "Spotting big ideas, clues, and memorable story moments."
    }),
    Object.freeze({
      id: "time_explorer",
      name: "Time Explorer",
      icon: "⏰",
      subject: "math",
      desc: "Reading winter clocks, schedules, and cozy minutes."
    }),
    Object.freeze({
      id: "shape_builder",
      name: "Shape Builder",
      icon: "🔷",
      subject: "math",
      desc: "Building sides, angles, area, and frosty geometry."
    }),
    Object.freeze({
      id: "word_weaver",
      name: "Word Weaver",
      icon: "🧶",
      subject: "ela",
      desc: "Weaving sounds, rhymes, roots, and bright new words."
    }),
    Object.freeze({
      id: "pattern_scout",
      name: "Pattern Scout",
      icon: "❄️",
      subject: "math",
      desc: "Discovering clever rhythms, skip-counts, and number rules."
    }),
    Object.freeze({
      id: "measurement_pro",
      name: "Measurement Pro",
      icon: "📏",
      subject: "math",
      desc: "Measuring length, coins, cocoa cups, and winter supplies."
    }),
    Object.freeze({
      id: "graph_guide",
      name: "Graph Guide",
      icon: "📊",
      subject: "math",
      desc: "Reading snowy tallies, picture charts, and village data."
    }),
    Object.freeze({
      id: "logic_lantern",
      name: "Logic Lantern",
      icon: "🏮",
      subject: "math",
      desc: "Lighting the way through puzzles and multi-step thinking."
    }),
    Object.freeze({
      id: "place_value_pioneer",
      name: "Place-Value Pioneer",
      icon: "🏔️",
      subject: "math",
      desc: "Climbing tens, hundreds, thousands, and smart rounding."
    }),
    Object.freeze({
      id: "sentence_sculptor",
      name: "Sentence Sculptor",
      icon: "✍️",
      subject: "ela",
      desc: "Shaping clear sentences, punctuation, and smooth grammar."
    })
  ]);

  var LADDER_MILESTONES = Object.freeze([
    Object.freeze({
      id: "star_roof",
      name: "Star Roof",
      icon: "⭐",
      requiredBadges: 5,
      rewardText: "Twinkling golden star roof trim for your cozy snow house!"
    }),
    Object.freeze({
      id: "snow_castle_trim",
      name: "Snow Castle Trim",
      icon: "🏰",
      requiredBadges: 10,
      rewardText: "Sparkling frost turrets and snow castle trim for your porch!"
    })
  ]);

  var BADGE_BY_ID = Object.create(null);
  var BADGE_BY_NAME_LC = Object.create(null);
  for (var _bi = 0; _bi < SKILL_BADGES.length; _bi++) {
    BADGE_BY_ID[SKILL_BADGES[_bi].id] = SKILL_BADGES[_bi];
    BADGE_BY_NAME_LC[SKILL_BADGES[_bi].name.toLowerCase()] = SKILL_BADGES[_bi].id;
  }

  var _badgesMemStore = Object.create(null);

  function resolveBadgeId(skillOrBadgeId) {
    if (typeof skillOrBadgeId !== "string") return null;
    var raw = skillOrBadgeId.trim();
    if (!raw) return null;
    if (BADGE_BY_ID[raw]) return raw;
    var lc = raw.toLowerCase();
    if (BADGE_BY_ID[lc]) return lc;
    if (BADGE_BY_NAME_LC[lc]) return BADGE_BY_NAME_LC[lc];
    var slug = lc.replace(/[\s-]+/g, "_");
    if (BADGE_BY_ID[slug]) return slug;

    // Map Snow Day math/ELA skill IDs cleanly to the 12 badges
    if (/frac|decim|half|quarter/.test(lc)) return "fraction_friend";
    if (/time|clock|sched|calen/.test(lc)) return "time_explorer";
    if (/shape|angle|area|perim|vol|geom/.test(lc)) return "shape_builder";
    if (/place|tens|hundred|round|digit/.test(lc)) return "place_value_pioneer";
    if (/graph|chart|tally|data|plot/.test(lc)) return "graph_guide";
    if (/skip|array|factor|pattern|seq/.test(lc)) return "pattern_scout";
    if (/coin|money|convert|meas|length|weight|mass/.test(lc)) return "measurement_pro";
    if (/order|compare|logic|puzzle/.test(lc)) return "logic_lantern";
    if (/^wp\d|keydetail|causeeffect|mainidea|inference|evidence|theme|tone|story|passage/.test(lc)) return "story_detective";
    if (/punct|contract|plural|wordtype|partsofspeech|irregular|agree|comma|tense|conjunct|sent|gram/.test(lc)) return "sentence_sculptor";
    if (/^e\d|^e_|rhyme|vowel|blend|sight|synon|affix|homo|context|root|figur|idiom|shade|morph|letter|sound|word|phon/.test(lc)) return "word_weaver";
    if (/^m\d|^m_|add|sub|mult|div|count|num/.test(lc)) return "number_navigator";
    return null;
  }

  function makeEmptyBadgeStore() {
    return {
      v: 1,
      skills: {},
      seenEvents: []
    };
  }

  function sanitizeSkillRecord(rec) {
    var r = rec && typeof rec === "object" ? rec : {};
    var recent = [];
    if (Array.isArray(r.recent)) {
      for (var i = 0; i < r.recent.length; i++) {
        recent.push(r.recent[i] ? 1 : 0);
      }
      if (recent.length > MASTERY_RECENT_CAP) recent = recent.slice(-MASTERY_RECENT_CAP);
    }
    var days = [];
    if (Array.isArray(r.days)) {
      for (var d = 0; d < r.days.length; d++) {
        if (typeof r.days[d] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.days[d]) && days.indexOf(r.days[d]) === -1) {
          days.push(r.days[d]);
        }
      }
    }
    var counted = typeof r.counted === "number" && isFinite(r.counted) && r.counted > 0 ? Math.floor(r.counted) : 0;
    var startTier = normalizeTier(r.startTier);
    var currentTier = normalizeTier(r.currentTier);
    var peakTier = normalizeTier(r.peakTier);
    if (startTier !== null) {
      if (currentTier === null) currentTier = startTier;
      if (peakTier === null) peakTier = Math.max(startTier, currentTier);
    }
    var earned = false;
    var path = null;
    var earnedAtDay = null;
    if (r.earned === true && (r.path === "mastery" || r.path === "growth")) {
      earned = true;
      path = r.path;
      earnedAtDay = typeof r.earnedAtDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.earnedAtDay) ? r.earnedAtDay : null;
    }
    return {
      recent: recent,
      days: days,
      counted: counted,
      startTier: startTier,
      currentTier: currentTier,
      peakTier: peakTier,
      earned: earned,
      path: path,
      earnedAtDay: earnedAtDay
    };
  }

  function loadBadgeStore(playerId) {
    var pid = String(playerId || "local");
    var storageKey = BADGES_STORAGE_PREFIX + pid;
    var raw = safeStorageGet(storageKey);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          var clean = makeEmptyBadgeStore();
          if (parsed.skills && typeof parsed.skills === "object") {
            var keys = Object.keys(parsed.skills);
            for (var i = 0; i < keys.length; i++) {
              if (BADGE_BY_ID[keys[i]]) {
                clean.skills[keys[i]] = sanitizeSkillRecord(parsed.skills[keys[i]]);
              }
            }
          }
          if (Array.isArray(parsed.seenEvents)) {
            clean.seenEvents = parsed.seenEvents
              .filter(function (x) { return typeof x === "string" && x; })
              .slice(-MAX_EVENT_IDS);
          }
          _badgesMemStore[pid] = clean;
          return clean;
        }
      } catch (e) {}
    }
    if (_badgesMemStore[pid]) return _badgesMemStore[pid];
    var empty = makeEmptyBadgeStore();
    _badgesMemStore[pid] = empty;
    return empty;
  }

  function saveBadgeStore(playerId, store) {
    var pid = String(playerId || "local");
    _badgesMemStore[pid] = store;
    safeStorageSet(BADGES_STORAGE_PREFIX + pid, JSON.stringify(store));
  }

  function countRight(arr) {
    var right = 0;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i]) right++;
    }
    return right;
  }

  function checkMasteryEarned(rec) {
    if (rec.days.length < MASTERY_MIN_DAYS) return false;
    if (rec.recent.length < MASTERY_MIN_ANSWERS) return false;
    // Check last 10 recent answers (>= 80% right)
    var last10 = rec.recent.slice(-MASTERY_MIN_ANSWERS);
    if (countRight(last10) / last10.length >= MASTERY_MIN_RATE) return true;
    // Also check full recent window (up to 20) if >= 10 answers
    if (countRight(rec.recent) / rec.recent.length >= MASTERY_MIN_RATE) return true;
    return false;
  }

  function checkGrowthEarned(rec) {
    if (rec.days.length < GROWTH_MIN_DAYS) return false;
    if (rec.counted < GROWTH_MIN_ANSWERS) return false;
    if (rec.startTier === null || rec.peakTier === null) return false;
    return (rec.peakTier - rec.startTier) >= GROWTH_MIN_TIER_CLIMB;
  }

  function computeLadderState(store) {
    var earnedCount = 0;
    for (var i = 0; i < SKILL_BADGES.length; i++) {
      var rec = store.skills[SKILL_BADGES[i].id];
      if (rec && rec.earned) earnedCount++;
    }
    var unlockedIds = [];
    var nextMilestone = null;
    var milestones = [];
    for (var m = 0; m < LADDER_MILESTONES.length; m++) {
      var ms = LADDER_MILESTONES[m];
      var unlocked = earnedCount >= ms.requiredBadges;
      if (unlocked) unlockedIds.push(ms.id);
      else if (!nextMilestone) nextMilestone = ms;
      milestones.push({
        id: ms.id,
        name: ms.name,
        icon: ms.icon,
        requiredBadges: ms.requiredBadges,
        rewardText: ms.rewardText,
        unlocked: unlocked,
        remainingBadges: Math.max(0, ms.requiredBadges - earnedCount)
      });
    }
    return {
      earnedCount: earnedCount,
      totalBadges: SKILL_BADGES.length,
      starRoofUnlocked: earnedCount >= 5,
      snowCastleTrimUnlocked: earnedCount >= 10,
      unlockedIds: unlockedIds,
      nextMilestone: nextMilestone ? {
        id: nextMilestone.id,
        name: nextMilestone.name,
        icon: nextMilestone.icon,
        requiredBadges: nextMilestone.requiredBadges,
        remainingBadges: Math.max(0, nextMilestone.requiredBadges - earnedCount)
      } : null,
      milestones: milestones
    };
  }

  function recordAnswer(badgeOrSkillId, ok, opts) {
    var o = opts || {};
    var badgeId = resolveBadgeId(badgeOrSkillId);
    if (!badgeId) {
      return {
        ok: false,
        reason: "unknown_badge",
        badgeId: null,
        earned: false,
        newlyEarned: false,
        path: null
      };
    }

    var playerId = resolvePlayerId(o);
    var store = loadBadgeStore(playerId);
    var dayKey = parseDayKey(o.dayKey || o.date);

    // Optional idempotency guard for replayed answer events
    var eventId = typeof o.eventId === "string" && o.eventId.trim() ? o.eventId.trim() : null;
    if (eventId && store.seenEvents.indexOf(eventId) !== -1) {
      var existingRec = sanitizeSkillRecord(store.skills[badgeId]);
      var existingLadder = computeLadderState(store);
      return {
        ok: true,
        duplicate: true,
        badgeId: badgeId,
        badgeName: BADGE_BY_ID[badgeId].name,
        earned: existingRec.earned,
        newlyEarned: false,
        path: existingRec.path,
        earnedCount: existingLadder.earnedCount,
        ladder: existingLadder,
        newlyUnlockedLadder: []
      };
    }

    var beforeLadder = computeLadderState(store);
    var rec = sanitizeSkillRecord(store.skills[badgeId]);
    var wasEarned = rec.earned;

    var rushed = o.rushed === true;
    var passedStart = normalizeTier(o.startTier);
    var passedTier = normalizeTier(o.tier);

    if (passedStart !== null && rec.startTier === null) {
      rec.startTier = passedStart;
      if (rec.currentTier === null) rec.currentTier = passedStart;
      if (rec.peakTier === null) rec.peakTier = passedStart;
    }

    if (passedTier !== null) {
      if (rec.startTier === null) rec.startTier = passedTier;
      rec.currentTier = passedTier;
      rec.peakTier = rec.peakTier === null ? passedTier : Math.max(rec.peakTier, passedTier);
    }

    if (!rushed) {
      rec.counted += 1;
      rec.recent.push(ok ? 1 : 0);
      if (rec.recent.length > MASTERY_RECENT_CAP) {
        rec.recent = rec.recent.slice(-MASTERY_RECENT_CAP);
      }
      if (rec.days.indexOf(dayKey) === -1) {
        rec.days.push(dayKey);
      }
    }

    var newlyEarned = false;
    if (!wasEarned) {
      if (checkMasteryEarned(rec)) {
        rec.earned = true;
        rec.path = "mastery";
        rec.earnedAtDay = dayKey;
        newlyEarned = true;
      } else if (checkGrowthEarned(rec)) {
        rec.earned = true;
        rec.path = "growth";
        rec.earnedAtDay = dayKey;
        newlyEarned = true;
      }
    }

    store.skills[badgeId] = rec;
    if (eventId) {
      store.seenEvents.push(eventId);
      if (store.seenEvents.length > MAX_EVENT_IDS) {
        store.seenEvents = store.seenEvents.slice(-MAX_EVENT_IDS);
      }
    }
    saveBadgeStore(playerId, store);

    var afterLadder = computeLadderState(store);
    var newlyUnlockedLadder = [];
    for (var u = 0; u < afterLadder.unlockedIds.length; u++) {
      if (beforeLadder.unlockedIds.indexOf(afterLadder.unlockedIds[u]) === -1) {
        newlyUnlockedLadder.push(afterLadder.unlockedIds[u]);
      }
    }

    if (newlyEarned && !o.silent) {
      playChime();
      showCaption("star", "🏅 New Skill Badge: " + BADGE_BY_ID[badgeId].name + "!");
      announce("New skill badge earned: " + BADGE_BY_ID[badgeId].name);
    }

    if (_modalOpen) renderModal();

    return {
      ok: true,
      duplicate: false,
      badgeId: badgeId,
      badgeName: BADGE_BY_ID[badgeId].name,
      earned: rec.earned,
      newlyEarned: newlyEarned,
      path: rec.path,
      earnedAtDay: rec.earnedAtDay,
      countedAnswers: rec.counted,
      distinctDays: rec.days.length,
      tierClimb: (rec.startTier !== null && rec.peakTier !== null) ? (rec.peakTier - rec.startTier) : 0,
      earnedCount: afterLadder.earnedCount,
      ladder: afterLadder,
      newlyUnlockedLadder: newlyUnlockedLadder
    };
  }

  function getBadgeProgress(badgeOrSkillId, opts) {
    var badgeId = resolveBadgeId(badgeOrSkillId);
    if (!badgeId) return null;
    var playerId = resolvePlayerId(opts);
    var store = loadBadgeStore(playerId);
    var rec = sanitizeSkillRecord(store.skills[badgeId]);
    var meta = BADGE_BY_ID[badgeId];
    return {
      id: meta.id,
      name: meta.name,
      icon: meta.icon,
      subject: meta.subject,
      desc: meta.desc,
      earned: rec.earned,
      path: rec.path,
      earnedAtDay: rec.earnedAtDay,
      countedAnswers: rec.counted,
      recentCount: rec.recent.length,
      recentRight: countRight(rec.recent),
      distinctDays: rec.days.length,
      startTier: rec.startTier,
      currentTier: rec.currentTier,
      peakTier: rec.peakTier,
      tierClimb: (rec.startTier !== null && rec.peakTier !== null) ? (rec.peakTier - rec.startTier) : 0
    };
  }

  function getAllBadges(opts) {
    var playerId = resolvePlayerId(opts);
    var store = loadBadgeStore(playerId);
    var out = [];
    for (var i = 0; i < SKILL_BADGES.length; i++) {
      var meta = SKILL_BADGES[i];
      var rec = sanitizeSkillRecord(store.skills[meta.id]);
      out.push({
        id: meta.id,
        name: meta.name,
        icon: meta.icon,
        subject: meta.subject,
        desc: meta.desc,
        earned: rec.earned,
        path: rec.path,
        earnedAtDay: rec.earnedAtDay,
        countedAnswers: rec.counted,
        distinctDays: rec.days.length
      });
    }
    return out;
  }

  function getEarnedBadges(opts) {
    return getAllBadges(opts).filter(function (b) { return b.earned; });
  }

  function getLadderState(opts) {
    var playerId = resolvePlayerId(opts);
    var store = loadBadgeStore(playerId);
    return computeLadderState(store);
  }

  function resetBadgePlayer(opts) {
    var playerId = resolvePlayerId(opts);
    delete _badgesMemStore[playerId];
    safeStorageRemove(BADGES_STORAGE_PREFIX + playerId);
    if (_modalOpen) renderModal();
    return true;
  }

  /* =========================================================================
   * 2) SD.StreetProjects (W-32, W-34)
   *    3 Shared Street Community Builds progressing strictly by TOTAL questions
   *    finished — NEVER right-only, NEVER per-child totals or rankings!
   * ========================================================================= */
  var STREET_STORAGE_PREFIX = "snowDay.streetProjects.v1:";
  var MAX_STREET_EVENTS = 240;

  var STREET_PROJECTS = Object.freeze([
    Object.freeze({
      id: "neighborhood_spruce",
      name: "Neighborhood Spruce",
      shortLabel: "Spruce",
      icon: "🎄",
      subtitle: "Decorating our street's towering winter evergreen together.",
      goal: 150,
      milestones: Object.freeze([
        Object.freeze({ target: 25, label: "Snowy Clearing", icon: "🌲" }),
        Object.freeze({ target: 60, label: "Stringing Warm Lights", icon: "✨" }),
        Object.freeze({ target: 100, label: "Hanging Wood Ornaments", icon: "🔔" }),
        Object.freeze({ target: 150, label: "Starlit Spruce Complete!", icon: "⭐" })
      ])
    }),
    Object.freeze({
      id: "grand_snow_castle",
      name: "Grand Snow Castle",
      shortLabel: "Snow Castle",
      icon: "🏰",
      subtitle: "Sculpting glittering snow towers and cozy arches for everyone.",
      goal: 240,
      milestones: Object.freeze([
        Object.freeze({ target: 40, label: "Packed Snow Walls", icon: "🧱" }),
        Object.freeze({ target: 90, label: "Twin Watchtowers", icon: "🗼" }),
        Object.freeze({ target: 160, label: "Ice-Lantern Courtyard", icon: "🏮" }),
        Object.freeze({ target: 240, label: "Grand Snow Castle Complete!", icon: "👑" })
      ])
    }),
    Object.freeze({
      id: "village_bridge_repair",
      name: "Village Bridge Repair",
      shortLabel: "Bridge",
      icon: "🌉",
      subtitle: "Rebuilding the storybook wooden footbridge across the snowy creek.",
      goal: 200,
      milestones: Object.freeze([
        Object.freeze({ target: 30, label: "Timber Planks Gathered", icon: "🪵" }),
        Object.freeze({ target: 75, label: "Sturdy Side Rails", icon: "🛠️" }),
        Object.freeze({ target: 130, label: "Lantern Posts Lit", icon: "🕯️" }),
        Object.freeze({ target: 200, label: "Village Bridge Open!", icon: "🎉" })
      ])
    })
  ]);

  var PROJECT_BY_ID = Object.create(null);
  for (var _pi = 0; _pi < STREET_PROJECTS.length; _pi++) {
    PROJECT_BY_ID[STREET_PROJECTS[_pi].id] = STREET_PROJECTS[_pi];
  }

  var _streetMemStore = Object.create(null);

  function makeEmptyStreetStore() {
    var totals = {};
    for (var i = 0; i < STREET_PROJECTS.length; i++) {
      totals[STREET_PROJECTS[i].id] = 0;
    }
    return {
      v: 1,
      activeProjectId: STREET_PROJECTS[0].id,
      totals: totals,
      seenEvents: []
    };
  }

  function loadStreetStore(streetId) {
    var sid = String(streetId || "maple-crescent");
    var storageKey = STREET_STORAGE_PREFIX + sid;
    var raw = safeStorageGet(storageKey);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          var clean = makeEmptyStreetStore();
          if (typeof parsed.activeProjectId === "string" && PROJECT_BY_ID[parsed.activeProjectId]) {
            clean.activeProjectId = parsed.activeProjectId;
          }
          if (parsed.totals && typeof parsed.totals === "object") {
            for (var i = 0; i < STREET_PROJECTS.length; i++) {
              var pid = STREET_PROJECTS[i].id;
              var n = Number(parsed.totals[pid]);
              clean.totals[pid] = isFinite(n) && n > 0 ? Math.floor(n) : 0;
            }
          }
          if (Array.isArray(parsed.seenEvents)) {
            clean.seenEvents = parsed.seenEvents
              .filter(function (x) { return typeof x === "string" && x; })
              .slice(-MAX_STREET_EVENTS);
          }
          _streetMemStore[sid] = clean;
          return clean;
        }
      } catch (e) {}
    }
    if (_streetMemStore[sid]) return _streetMemStore[sid];
    var empty = makeEmptyStreetStore();
    _streetMemStore[sid] = empty;
    return empty;
  }

  function saveStreetStore(streetId, store) {
    var sid = String(streetId || "maple-crescent");
    // Strip any accidental per-child keys before persisting (strict W-32/W-34 guarantee)
    var safeTotals = {};
    for (var i = 0; i < STREET_PROJECTS.length; i++) {
      var pid = STREET_PROJECTS[i].id;
      var n = Number(store.totals && store.totals[pid]);
      safeTotals[pid] = isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }
    var sanitized = {
      v: 1,
      activeProjectId: PROJECT_BY_ID[store.activeProjectId] ? store.activeProjectId : STREET_PROJECTS[0].id,
      totals: safeTotals,
      seenEvents: Array.isArray(store.seenEvents) ? store.seenEvents.slice(-MAX_STREET_EVENTS) : []
    };
    _streetMemStore[sid] = sanitized;
    safeStorageSet(STREET_STORAGE_PREFIX + sid, JSON.stringify(sanitized));
  }

  function buildProjectState(spec, totalFinished, activeProjectId) {
    var total = Math.max(0, Math.floor(Number(totalFinished) || 0));
    var reachedCount = 0;
    var nextMilestone = null;
    var milestones = [];
    for (var i = 0; i < spec.milestones.length; i++) {
      var m = spec.milestones[i];
      var reached = total >= m.target;
      if (reached) reachedCount++;
      else if (!nextMilestone) nextMilestone = m;
      milestones.push({
        index: i,
        target: m.target,
        label: m.label,
        icon: m.icon,
        reached: reached,
        remaining: Math.max(0, m.target - total)
      });
    }
    var completed = total >= spec.goal;
    return {
      id: spec.id,
      name: spec.name,
      shortLabel: spec.shortLabel,
      icon: spec.icon,
      subtitle: spec.subtitle,
      totalFinished: total,
      goal: spec.goal,
      completed: completed,
      reachedCount: reachedCount,
      totalMilestones: spec.milestones.length,
      nextMilestone: nextMilestone ? {
        target: nextMilestone.target,
        label: nextMilestone.label,
        icon: nextMilestone.icon,
        remaining: Math.max(0, nextMilestone.target - total)
      } : null,
      milestones: milestones,
      active: spec.id === activeProjectId
    };
  }

  function recordQuestionFinished(opts) {
    var o = opts || {};
    var streetId = resolveStreetId(o);
    var store = loadStreetStore(streetId);
    var projectId = (typeof o.projectId === "string" && PROJECT_BY_ID[o.projectId])
      ? o.projectId
      : store.activeProjectId;
    var spec = PROJECT_BY_ID[projectId] || STREET_PROJECTS[0];
    projectId = spec.id;

    var eventId = typeof o.eventId === "string" && o.eventId.trim() ? o.eventId.trim() : null;
    if (eventId && store.seenEvents.indexOf(eventId) !== -1) {
      var dupState = buildProjectState(spec, store.totals[projectId], store.activeProjectId);
      return {
        ok: true,
        counted: false,
        duplicate: true,
        projectId: projectId,
        totalFinished: dupState.totalFinished,
        goal: dupState.goal,
        completed: dupState.completed,
        reachedCount: dupState.reachedCount,
        newlyReachedMilestone: null,
        project: dupState
      };
    }

    var addCount = typeof o.count === "number" && isFinite(o.count) && o.count > 0 ? Math.floor(o.count) : 1;
    var prevTotal = Math.max(0, Math.floor(Number(store.totals[projectId]) || 0));
    var nextTotal = prevTotal + addCount;

    var newlyReached = null;
    for (var i = 0; i < spec.milestones.length; i++) {
      var ms = spec.milestones[i];
      if (prevTotal < ms.target && nextTotal >= ms.target) {
        newlyReached = { target: ms.target, label: ms.label, icon: ms.icon };
      }
    }

    store.totals[projectId] = nextTotal;
    if (eventId) {
      store.seenEvents.push(eventId);
      if (store.seenEvents.length > MAX_STREET_EVENTS) {
        store.seenEvents = store.seenEvents.slice(-MAX_STREET_EVENTS);
      }
    }
    saveStreetStore(streetId, store);

    var state = buildProjectState(spec, nextTotal, store.activeProjectId);

    if (newlyReached && !o.silent) {
      playChime();
      showCaption("star", spec.icon + " Street Milestone: " + newlyReached.label + "!");
      announce("Street project milestone reached: " + newlyReached.label);
    }

    if (_modalOpen) renderModal();

    return {
      ok: true,
      counted: true,
      duplicate: false,
      projectId: projectId,
      totalFinished: state.totalFinished,
      goal: state.goal,
      completed: state.completed,
      reachedCount: state.reachedCount,
      newlyReachedMilestone: newlyReached,
      project: state
    };
  }

  function setActiveProject(projectId, opts) {
    if (typeof projectId !== "string" || !PROJECT_BY_ID[projectId]) return null;
    var streetId = resolveStreetId(opts);
    var store = loadStreetStore(streetId);
    store.activeProjectId = projectId;
    saveStreetStore(streetId, store);
    if (_modalOpen) renderModal();
    return buildProjectState(PROJECT_BY_ID[projectId], store.totals[projectId], store.activeProjectId);
  }

  function getProjectState(projectId, opts) {
    var streetId = resolveStreetId(opts);
    var store = loadStreetStore(streetId);
    var pid = (typeof projectId === "string" && PROJECT_BY_ID[projectId]) ? projectId : store.activeProjectId;
    return buildProjectState(PROJECT_BY_ID[pid], store.totals[pid], store.activeProjectId);
  }

  function getAllProjects(opts) {
    var streetId = resolveStreetId(opts);
    var store = loadStreetStore(streetId);
    var out = [];
    for (var i = 0; i < STREET_PROJECTS.length; i++) {
      var spec = STREET_PROJECTS[i];
      out.push(buildProjectState(spec, store.totals[spec.id], store.activeProjectId));
    }
    return out;
  }

  function getActiveProject(opts) {
    var streetId = resolveStreetId(opts);
    var store = loadStreetStore(streetId);
    var spec = PROJECT_BY_ID[store.activeProjectId] || STREET_PROJECTS[0];
    return buildProjectState(spec, store.totals[spec.id], store.activeProjectId);
  }

  function resetStreet(opts) {
    var streetId = resolveStreetId(opts);
    delete _streetMemStore[streetId];
    safeStorageRemove(STREET_STORAGE_PREFIX + streetId);
    if (_modalOpen) renderModal();
    return true;
  }

  /* =========================================================================
   * 3) Storybook Modal UI (SD.SkillBadges.openModal)
   *    Zero DOM/HUD mutations until opened!
   *    Zero grades, zero levels, zero tiers, zero percentages anywhere!
   * ========================================================================= */
  var _modalEl = null;
  var _modalOpen = false;
  var _modalPrevFocus = null;
  var _modalKeyFn = null;
  var _modalOpts = null;
  var _selectedBadgeId = null;

  function ensureStyles() {
    if (!doc || doc.getElementById("sdSkillBadgesStyle")) return;
    var st = doc.createElement("style");
    st.id = "sdSkillBadgesStyle";
    st.textContent =
      "#skillBadgesModal{position:fixed;inset:0;z-index:88;display:flex;align-items:center;justify-content:center;padding:10px;background:rgba(17,28,56,.62);backdrop-filter:blur(4px);box-sizing:border-box;}" +
      "#skillBadgesModal[hidden]{display:none !important;}" +
      ".sb-card{width:min(900px,100%);max-height:min(94vh,678px);display:flex;flex-direction:column;gap:8px;padding:13px 17px;border-radius:24px;background:linear-gradient(180deg,#fffdf8 0%,#eef6ff 100%);border:3.5px solid #1d2b4f;box-shadow:0 10px 0 rgba(29,43,79,.28),0 20px 44px rgba(14,24,48,.36);color:#1d2b4f;box-sizing:border-box;overflow:hidden;font-family:var(--read,'Andika','Fredoka',system-ui,sans-serif);}" +
      ".sb-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none;}" +
      ".sb-title-wrap{display:flex;align-items:center;gap:10px;min-width:0;}" +
      ".sb-emblem{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;font-size:24px;background:linear-gradient(180deg,#fff3c4,#ffd36e);border:2.5px solid #1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.22);flex:none;}" +
      ".sb-title{margin:0;font:800 1.24rem/1.12 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".sb-sub{margin:2px 0 0;font-size:.82rem;color:#38507d;font-weight:700;}" +
      ".sb-close{min-width:44px;min-height:44px;width:44px;height:44px;border-radius:50%;border:2.5px solid #1d2b4f;background:#fff;color:#1d2b4f;cursor:pointer;display:grid;place-items:center;flex:none;box-shadow:0 3px 0 rgba(29,43,79,.2);}" +
      ".sb-body{overflow-y:auto;display:flex;flex-direction:column;gap:9px;padding-right:2px;}" +
      ".sb-ladder{padding:9px 13px;border-radius:18px;border:2.5px solid #c27803;background:linear-gradient(135deg,#fffbef 0%,#fef3c7 55%,#e8f4ff 100%);display:flex;flex-direction:column;gap:6px;}" +
      ".sb-ladder-top{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;}" +
      ".sb-ladder-title{margin:0;font:800 .96rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;display:flex;align-items:center;gap:6px;}" +
      ".sb-ladder-pills{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}" +
      ".sb-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;background:#fff;border:2px solid rgba(29,43,79,.2);font-size:.75rem;font-weight:800;color:#1d2b4f;}" +
      ".sb-pill.is-unlocked{background:#dff7e8;border-color:#1f7a48;color:#145230;}" +
      ".sb-pill.is-warm{background:#fff3c4;border-color:#c27803;color:#78350f;}" +
      ".sb-pips{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;align-items:center;}" +
      ".sb-pip{height:12px;border-radius:999px;background:rgba(29,43,79,.13);border:1.5px solid rgba(29,43,79,.22);position:relative;}" +
      ".sb-pip.is-filled{background:linear-gradient(180deg,#fbbf24,#d97706);border-color:#92400e;}" +
      ".sb-pip.is-milestone{border-color:#1d2b4f;box-shadow:0 0 0 1.5px #fff inset;}" +
      ".sb-grid{display:grid;grid-template-columns:1.42fr 1fr;gap:10px;align-items:stretch;}" +
      ".sb-panel{padding:10px 12px;border-radius:18px;background:#fff;border:2.5px solid rgba(29,43,79,.18);box-shadow:0 3px 0 rgba(29,43,79,.1);display:flex;flex-direction:column;gap:7px;box-sizing:border-box;}" +
      ".sb-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}" +
      ".sb-panel h3{margin:0;font:800 .96rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;display:flex;align-items:center;gap:6px;}" +
      ".sb-badges-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;}" +
      ".sb-badge-tile{min-height:80px;min-width:44px;padding:6px 5px;border-radius:14px;border:2px dashed rgba(29,43,79,.22);background:#f7fbff;color:#355182;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:3px;font:inherit;box-sizing:border-box;transition:transform .1s ease,border-color .12s ease;}" +
      ".sb-badge-tile:hover{border-color:#2c74c7;background:#eef6ff;}" +
      ".sb-badge-tile.is-earned{border-style:solid;border-color:#b45309;background:linear-gradient(180deg,#fffdf0 0%,#fef3c7 100%);color:#1d2b4f;box-shadow:0 2px 0 rgba(180,83,9,.22);}" +
      ".sb-badge-tile.is-selected{border-style:solid;border-color:#1d2b4f;box-shadow:0 0 0 2px rgba(43,125,233,.35);}" +
      ".sb-badge-ic{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-size:18px;background:#fff;border:1.8px solid rgba(29,43,79,.16);flex:none;}" +
      ".sb-badge-tile.is-earned .sb-badge-ic{border-color:#b45309;}" +
      ".sb-badge-nm{font:800 .73rem/1.12 var(--display,'Fredoka',system-ui,sans-serif);color:inherit;}" +
      ".sb-badge-tag{font-size:.66rem;font-weight:800;padding:2px 6px;border-radius:999px;background:#e8f2ff;color:#355182;white-space:nowrap;}" +
      ".sb-badge-tile.is-earned .sb-badge-tag{background:#fde68a;color:#78350f;}" +
      ".sb-badge-tile.is-growth .sb-badge-tag{background:#dff7e8;color:#145230;}" +
      ".sb-detail-note{padding:7px 10px;border-radius:12px;background:#eef6ff;border:1.8px solid rgba(44,116,199,.32);font-size:.78rem;color:#1d2b4f;font-weight:700;line-height:1.28;}" +
      ".sb-proj-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;}" +
      ".sb-proj-tab{min-height:44px;min-width:44px;padding:5px 6px;border-radius:12px;border:2px solid rgba(29,43,79,.2);background:#f7fbff;color:#1d2b4f;cursor:pointer;font:800 .76rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);display:flex;align-items:center;justify-content:center;gap:4px;text-align:center;box-sizing:border-box;}" +
      ".sb-proj-tab[aria-pressed='true']{background:#1d2b4f;color:#fff;border-color:#1d2b4f;box-shadow:0 2px 0 rgba(29,43,79,.24);}" +
      ".sb-proj-hero{padding:9px 11px;border-radius:14px;background:linear-gradient(180deg,#f5faff 0%,#e9f4ff 100%);border:2px solid rgba(44,116,199,.3);display:flex;flex-direction:column;gap:6px;}" +
      ".sb-proj-top{display:flex;align-items:center;gap:8px;}" +
      ".sb-proj-ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:21px;background:#fff;border:2px solid rgba(29,43,79,.18);flex:none;}" +
      ".sb-proj-name{margin:0;font:800 .94rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".sb-proj-sub{margin:2px 0 0;font-size:.75rem;color:#38507d;font-weight:700;line-height:1.22;}" +
      ".sb-bar-track{height:12px;border-radius:999px;background:rgba(29,43,79,.13);border:1.5px solid rgba(29,43,79,.22);overflow:hidden;position:relative;}" +
      ".sb-bar-fill{position:absolute;inset:0;background:linear-gradient(90deg,#1f7a48,#2ea063);transform-origin:left center;transform:scaleX(var(--sb-ratio,0));border-radius:999px;}" +
      ".sb-proj-count{font:800 .8rem/1.2 var(--display,'Fredoka',system-ui,sans-serif);color:#145230;}" +
      ".sb-ms-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px;}" +
      ".sb-ms-item{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:10px;background:#f7fbff;border:1.6px solid rgba(29,43,79,.14);font-size:.76rem;font-weight:700;color:#2c4a7a;}" +
      ".sb-ms-item.is-done{background:#edfaf3;border-color:rgba(31,122,72,.35);color:#145230;}" +
      ".sb-ms-left{display:flex;align-items:center;gap:6px;min-width:0;}" +
      ".sb-ms-num{font-weight:800;white-space:nowrap;font-size:.73rem;}" +
      ".sb-team-note{margin-top:auto;padding:6px 9px;border-radius:11px;background:#edfaf3;border:1.6px solid rgba(31,122,72,.3);font-size:.74rem;font-weight:800;color:#145230;line-height:1.24;}" +
      ".sb-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-top:2px;flex:none;}" +
      ".sb-foot-note{margin:0;font-size:.78rem;color:#415b8c;font-weight:700;}" +
      ".sb-done-btn{min-height:44px;min-width:128px;padding:9px 20px;border-radius:999px;border:2.5px solid #1d2b4f;background:#1f7a48;color:#fff;font:800 .92rem/1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 0 #145230;}" +
      ".sb-card button:focus-visible{outline:3px solid #2b7de9;outline-offset:2px;}" +
      "body.a11y-contrast .sb-card,body.a11y-contrast .sb-panel,body.a11y-contrast .sb-badge-tile,body.a11y-contrast .sb-ladder,body.a11y-contrast .sb-proj-hero{background:#fff;color:#0b1224;border-color:#0b1224;}" +
      "body.a11y-contrast .sb-card button:focus-visible{outline:4px solid #ffe14d;box-shadow:0 0 0 7px #0b1224;}" +
      "body.a11y-calm .sb-badge-tile,body.sd-reduce-motion .sb-badge-tile{transition:none !important;animation:none !important;}" +
      "@media (prefers-reduced-motion:reduce){.sb-badge-tile{transition:none !important;animation:none !important;}}" +
      "@media (max-width:740px){.sb-grid{grid-template-columns:1fr;}.sb-badges-grid{grid-template-columns:repeat(3,minmax(0,1fr));}}";
    (doc.head || doc.documentElement).appendChild(st);
  }

  function focusablesIn(el) {
    if (!el || typeof el.querySelectorAll !== "function") return [];
    return Array.prototype.slice.call(el.querySelectorAll("button")).filter(function (b) {
      return !b.disabled && !b.hidden;
    });
  }

  function ensureModalDom() {
    if (_modalEl || !doc || !doc.body || !doc.createElement) return _modalEl;
    ensureStyles();

    var sec = doc.createElement("section");
    sec.id = "skillBadgesModal";
    sec.className = "screen dim";
    sec.hidden = true;
    sec.setAttribute("role", "dialog");
    sec.setAttribute("aria-modal", "true");
    sec.setAttribute("aria-labelledby", "sbTitle");

    sec.innerHTML =
      '<div class="sb-card">' +
      '  <div class="sb-head">' +
      '    <div class="sb-title-wrap">' +
      '      <span class="sb-emblem" aria-hidden="true">🏅</span>' +
      '      <div>' +
      '        <h2 class="sb-title" id="sbTitle">Skill Badges &amp; Street Projects</h2>' +
      '        <p class="sb-sub" id="sbSub">Earn picture badges through mastery or steady growth — and build our street together</p>' +
      '      </div>' +
      '    </div>' +
      '    <button type="button" class="sb-close" id="sbCloseBtn" aria-label="Close Skill Badges and Street Projects">' +
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '    </button>' +
      '  </div>' +
      '  <div class="sb-body" id="sbBody" aria-live="polite"></div>' +
      '  <div class="sb-foot">' +
      '    <p class="sb-foot-note" id="sbFootNote">Every question you finish adds to our shared street build.</p>' +
      '    <button type="button" class="sb-done-btn" id="sbDoneBtn">Back to Village</button>' +
      '  </div>' +
      '</div>';

    doc.body.appendChild(sec);
    _modalEl = sec;

    var closeBtn = doc.getElementById("sbCloseBtn");
    var doneBtn = doc.getElementById("sbDoneBtn");
    if (closeBtn) closeBtn.onclick = function () { playTap(); closeModal(); };
    if (doneBtn) doneBtn.onclick = function () { playTap(); closeModal(); };
    if (sec.addEventListener) {
      sec.addEventListener("click", function (e) {
        if (e && e.target === sec) closeModal();
      });
    }
    return sec;
  }

  function renderModal() {
    var sec = ensureModalDom();
    if (!sec) return;
    var o = _modalOpts || {};
    var badges = getAllBadges(o);
    var ladder = getLadderState(o);
    var projects = getAllProjects(o);
    var activeProject = getActiveProject(o);

    var selectedBadge = badges[0] || null;
    if (_selectedBadgeId) {
      for (var i = 0; i < badges.length; i++) {
        if (badges[i].id === _selectedBadgeId) {
          selectedBadge = badges[i];
          break;
        }
      }
    } else {
      for (var j = 0; j < badges.length; j++) {
        if (badges[j].earned) {
          selectedBadge = badges[j];
          break;
        }
      }
    }

    // 1) Badge Ladder Progress Banner (badge counts ONLY — zero grades/levels/percents)
    var starRoofPill = ladder.starRoofUnlocked
      ? '<span class="sb-pill is-unlocked">⭐ Star Roof · Unlocked!</span>'
      : '<span class="sb-pill is-warm">⭐ Star Roof · 5 badges</span>';
    var snowCastlePill = ladder.snowCastleTrimUnlocked
      ? '<span class="sb-pill is-unlocked">🏰 Snow Castle Trim · Unlocked!</span>'
      : '<span class="sb-pill is-warm">🏰 Snow Castle Trim · 10 badges</span>';

    var pipsHtml = "";
    for (var p = 1; p <= ladder.totalBadges; p++) {
      var pipCls = "sb-pip" + (p <= ladder.earnedCount ? " is-filled" : "") + ((p === 5 || p === 10) ? " is-milestone" : "");
      pipsHtml += '<span class="' + pipCls + '" aria-hidden="true"></span>';
    }

    var ladderHtml =
      '<section class="sb-ladder" aria-label="Skill badge ladder">' +
      '  <div class="sb-ladder-top">' +
      '    <h3 class="sb-ladder-title"><span aria-hidden="true">🌟</span><span>Badge Ladder · ' + ladder.earnedCount + ' of ' + ladder.totalBadges + ' badges</span></h3>' +
      '    <div class="sb-ladder-pills">' + starRoofPill + snowCastlePill + '</div>' +
      '  </div>' +
      '  <div class="sb-pips" role="img" aria-label="' + ladder.earnedCount + ' of ' + ladder.totalBadges + ' skill badges earned">' + pipsHtml + '</div>' +
      '</section>';

    // 2) Earned Skill Badges Grid (12 Picture Badges)
    var tilesHtml = badges.map(function (b) {
      var cls = "sb-badge-tile" +
        (b.earned ? " is-earned" : "") +
        (b.path === "growth" ? " is-growth" : "") +
        (selectedBadge && selectedBadge.id === b.id ? " is-selected" : "");
      var tag = b.earned ? (b.path === "growth" ? "🌱 Grown!" : "★ Earned") : "Exploring";
      var ariaState = b.earned ? (b.path === "growth" ? "earned by steady growth" : "earned") : "in progress";
      return (
        '<button type="button" class="' + cls + '" data-badge-id="' + escHtml(b.id) + '" aria-pressed="' + String(!!(selectedBadge && selectedBadge.id === b.id)) + '" aria-label="' + escHtml(b.name + ", " + ariaState) + '">' +
        '  <span class="sb-badge-ic" aria-hidden="true">' + escHtml(b.icon) + '</span>' +
        '  <span class="sb-badge-nm">' + escHtml(b.name) + '</span>' +
        '  <span class="sb-badge-tag">' + escHtml(tag) + '</span>' +
        '</button>'
      );
    }).join("");

    var detailMsg = "";
    if (selectedBadge) {
      var statusNote = selectedBadge.earned
        ? (selectedBadge.path === "growth"
            ? "Earned by growing step by step across snowy days!"
            : "Earned with bright, steady mastery across snowy days!")
        : "Keep practicing across different days to earn this picture badge!";
      detailMsg =
        '<div class="sb-detail-note" role="status">' +
        escHtml(selectedBadge.icon) + ' <strong>' + escHtml(selectedBadge.name) + ':</strong> ' +
        escHtml(selectedBadge.desc) + ' ' + escHtml(statusNote) +
        '</div>';
    }

    var badgesPanelHtml =
      '<section class="sb-panel" aria-label="Skill badges collection">' +
      '  <div class="sb-panel-head">' +
      '    <h3><span aria-hidden="true">🏅</span><span>Skill Badges</span></h3>' +
      '    <span class="sb-pill is-warm">' + ladder.earnedCount + ' / ' + ladder.totalBadges + ' Earned</span>' +
      '  </div>' +
      '  <div class="sb-badges-grid">' + tilesHtml + '</div>' +
      detailMsg +
      '</section>';

    // 3) Active Shared Street Project Milestone Tracker (total questions finished ONLY)
    var projTabsHtml = projects.map(function (pr) {
      return (
        '<button type="button" class="sb-proj-tab" data-project-id="' + escHtml(pr.id) + '" aria-pressed="' + String(pr.active) + '">' +
        '  <span aria-hidden="true">' + escHtml(pr.icon) + '</span>' +
        '  <span>' + escHtml(pr.shortLabel) + '</span>' +
        '</button>'
      );
    }).join("");

    var ratio = activeProject.goal > 0
      ? Math.min(1, Math.max(0, activeProject.totalFinished / activeProject.goal))
      : 0;
    var ratioStr = String(Math.round(ratio * 1000) / 1000);

    var msItemsHtml = activeProject.milestones.map(function (ms) {
      var cls = "sb-ms-item" + (ms.reached ? " is-done" : "");
      var badgeTxt = ms.reached ? "✓ Reached" : (ms.target + " finished");
      return (
        '<li class="' + cls + '">' +
        '  <span class="sb-ms-left"><span aria-hidden="true">' + escHtml(ms.icon) + '</span><span>' + escHtml(ms.label) + '</span></span>' +
        '  <span class="sb-ms-num">' + escHtml(badgeTxt) + '</span>' +
        '</li>'
      );
    }).join("");

    var countLine = activeProject.completed
      ? (activeProject.totalFinished + " questions finished together — Build Complete!")
      : (activeProject.totalFinished + " of " + activeProject.goal + " questions finished together");

    var projectPanelHtml =
      '<section class="sb-panel" aria-label="Shared street projects">' +
      '  <div class="sb-panel-head">' +
      '    <h3><span aria-hidden="true">🏘️</span><span>Street Projects</span></h3>' +
      '    <span class="sb-pill is-unlocked">Team Build</span>' +
      '  </div>' +
      '  <div class="sb-proj-tabs" role="group" aria-label="Choose a street project">' + projTabsHtml + '</div>' +
      '  <div class="sb-proj-hero">' +
      '    <div class="sb-proj-top">' +
      '      <span class="sb-proj-ic" aria-hidden="true">' + escHtml(activeProject.icon) + '</span>' +
      '      <div>' +
      '        <h4 class="sb-proj-name">' + escHtml(activeProject.name) + '</h4>' +
      '        <p class="sb-proj-sub">' + escHtml(activeProject.subtitle) + '</p>' +
      '      </div>' +
      '    </div>' +
      '    <div class="sb-bar-track" role="img" aria-label="' + escHtml(countLine) + '">' +
      '      <div class="sb-bar-fill" style="--sb-ratio:' + ratioStr + ';"></div>' +
      '    </div>' +
      '    <div class="sb-proj-count">' + escHtml(countLine) + '</div>' +
      '  </div>' +
      '  <ul class="sb-ms-list">' + msItemsHtml + '</ul>' +
      '  <div class="sb-team-note">Every finished question from our whole street moves the build forward — we build as one team!</div>' +
      '</section>';

    var bodyEl = doc.getElementById("sbBody");
    if (bodyEl) {
      bodyEl.innerHTML = ladderHtml + '<div class="sb-grid">' + badgesPanelHtml + projectPanelHtml + '</div>';

      var badgeBtns = bodyEl.querySelectorAll(".sb-badge-tile");
      for (var bi = 0; bi < badgeBtns.length; bi++) {
        badgeBtns[bi].onclick = function () {
          playTap();
          _selectedBadgeId = this.getAttribute("data-badge-id");
          renderModal();
        };
      }

      var projBtns = bodyEl.querySelectorAll(".sb-proj-tab");
      for (var pi = 0; pi < projBtns.length; pi++) {
        projBtns[pi].onclick = function () {
          playTap();
          var pid = this.getAttribute("data-project-id");
          setActiveProject(pid, _modalOpts || {});
        };
      }
    }
  }

  function closeOtherModals() {
    if (SD.AAAUI) {
      if (typeof SD.AAAUI.closeEmotes === "function") try { SD.AAAUI.closeEmotes(); } catch (e) {}
      if (typeof SD.AAAUI.closeJournal === "function") try { SD.AAAUI.closeJournal(); } catch (e) {}
      if (typeof SD.AAAUI.closePostcard === "function") try { SD.AAAUI.closePostcard(); } catch (e) {}
    }
    if (SD.SessionLoop && typeof SD.SessionLoop.close === "function") try { SD.SessionLoop.close(); } catch (e) {}
    if (SD.KeepsakeBooks && typeof SD.KeepsakeBooks.close === "function") try { SD.KeepsakeBooks.close(); } catch (e) {}
    if (SD.WinterPlaces && typeof SD.WinterPlaces.close === "function") try { SD.WinterPlaces.close(); } catch (e) {}
    if (SD.ComfortPanel && typeof SD.ComfortPanel.close === "function") try { SD.ComfortPanel.close(); } catch (e) {}
    if (SD.WinterWorldEvents && typeof SD.WinterWorldEvents.close === "function") try { SD.WinterWorldEvents.close(); } catch (e) {}
  }

  function openModal(opts) {
    var sec = ensureModalDom();
    if (!sec) return false;
    closeOtherModals();

    _modalOpts = opts || null;
    if (!_modalOpen) {
      _modalPrevFocus = (opts && opts.trigger) || (doc && doc.activeElement) || null;
    }
    _modalOpen = true;
    renderModal();
    sec.hidden = false;
    playTap();

    if (!_modalKeyFn && global.addEventListener) {
      _modalKeyFn = function (e) {
        if (!_modalOpen || !e) return;
        if (e.key === "Escape") {
          if (typeof e.preventDefault === "function") e.preventDefault();
          if (typeof e.stopPropagation === "function") e.stopPropagation();
          closeModal();
          return;
        }
        if (e.key === "Tab" && _modalEl) {
          var items = focusablesIn(_modalEl);
          if (!items.length) return;
          var first = items[0];
          var last = items[items.length - 1];
          var active = doc && doc.activeElement;
          if (e.shiftKey && active === first) {
            if (typeof e.preventDefault === "function") e.preventDefault();
            if (typeof last.focus === "function") last.focus();
          } else if (!e.shiftKey && active === last) {
            if (typeof e.preventDefault === "function") e.preventDefault();
            if (typeof first.focus === "function") first.focus();
          }
        }
      };
      global.addEventListener("keydown", _modalKeyFn, true);
    }

    var closeBtn = doc.getElementById("sbCloseBtn");
    if (closeBtn && typeof closeBtn.focus === "function") {
      try { closeBtn.focus(); } catch (e) {}
    }

    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("switchScan") && typeof SD.Access.startScan === "function") {
      try { SD.Access.startScan(focusablesIn(sec), function (btn) { if (btn && btn.click) btn.click(); }); } catch (e) {}
    }

    announce("Skill Badges and Street Projects opened.");
    return true;
  }

  function closeModal() {
    if (!_modalOpen && (!_modalEl || _modalEl.hidden)) return false;
    _modalOpen = false;
    if (_modalEl) _modalEl.hidden = true;
    if (_modalKeyFn && global.removeEventListener) {
      global.removeEventListener("keydown", _modalKeyFn, true);
      _modalKeyFn = null;
    }
    if (SD.Access && typeof SD.Access.stopScan === "function") {
      try { SD.Access.stopScan(); } catch (e) {}
    }
    var prev = _modalPrevFocus;
    _modalPrevFocus = null;
    if (prev && prev.isConnected !== false && typeof prev.focus === "function") {
      try { prev.focus(); } catch (e) {}
    }
    return true;
  }

  /* =========================================================================
   * 4) Non-Invasive Boot Hooks (SD.Q.record & SD.UI.hideAll, zero DOM touch)
   * ========================================================================= */
  function wireBoot() {
    if (SD.UI && typeof SD.UI.hideAll === "function" && !SD.UI.hideAll._skillBadgesWrapped) {
      var origHide = SD.UI.hideAll;
      var wrappedHide = function () {
        closeModal();
        return origHide.apply(this, arguments);
      };
      wrappedHide._skillBadgesWrapped = true;
      SD.UI.hideAll = wrappedHide;
    }

    if (SD.Q && typeof SD.Q.record === "function" && !SD.Q.record._skillBadgesWrapped) {
      var origRecord = SD.Q.record;
      var wrappedRecord = function (qOrSkill, firstTryCorrect, responseMs, qExtra) {
        var res = origRecord.apply(this, arguments);
        try {
          var q = (qOrSkill && typeof qOrSkill === "object") ? qOrSkill : ((qExtra && typeof qExtra === "object") ? qExtra : null);
          var skillId = typeof qOrSkill === "string" ? qOrSkill : (q && q.skill ? q.skill : null);
          var ok = !!firstTryCorrect;
          var tier = null;
          if (q && q.grade != null) tier = normalizeTier(q.grade);
          else if (SD.Q && typeof SD.Q.level === "function" && q && q.subject) tier = normalizeTier(SD.Q.level(q.subject));
          if (skillId) {
            recordAnswer(skillId, ok, { tier: tier });
          }
          recordQuestionFinished({ correct: ok });
        } catch (e) {}
        return res;
      };
      wrappedRecord._skillBadgesWrapped = true;
      SD.Q.record = wrappedRecord;
    }
  }

  if (doc) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wireBoot);
    else wireBoot();
  } else {
    wireBoot();
  }

  var SkillBadges = {
    BADGES: SKILL_BADGES,
    LADDER_MILESTONES: LADDER_MILESTONES,
    MASTERY_MIN_ANSWERS: MASTERY_MIN_ANSWERS,
    MASTERY_MIN_RATE: MASTERY_MIN_RATE,
    MASTERY_MIN_DAYS: MASTERY_MIN_DAYS,
    GROWTH_MIN_TIER_CLIMB: GROWTH_MIN_TIER_CLIMB,
    GROWTH_MIN_DAYS: GROWTH_MIN_DAYS,
    GROWTH_MIN_ANSWERS: GROWTH_MIN_ANSWERS,
    resolveBadgeId: resolveBadgeId,
    recordAnswer: recordAnswer,
    getProgress: getBadgeProgress,
    getAllBadges: getAllBadges,
    getEarnedBadges: getEarnedBadges,
    getLadderState: getLadderState,
    resetPlayer: resetBadgePlayer,
    openModal: openModal,
    open: openModal,
    closeModal: closeModal,
    close: closeModal,
    isOpen: function () { return _modalOpen; },
    render: renderModal,
    wireBoot: wireBoot
  };

  var StreetProjects = {
    PROJECTS: STREET_PROJECTS,
    recordQuestionFinished: recordQuestionFinished,
    setActiveProject: setActiveProject,
    getProjectState: getProjectState,
    getAllProjects: getAllProjects,
    getActiveProject: getActiveProject,
    resetStreet: resetStreet
  };

  SD.SkillBadges = SkillBadges;
  SD.StreetProjects = StreetProjects;
})(typeof window !== "undefined" ? window : globalThis);
