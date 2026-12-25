/* Snow Day core: Daily Child Session Loop — Today Card, Saving-For Tracker, Proud Wrap-Up & Founding Badge
 * (M9 Track 2: W-10, W-11, W-17, G-08, G-12, A-48).
 * Classic script (IIFE on window.SD.SessionLoop, no ES modules/bundler, iOS 15.4-compatible).
 *
 * Rules upheld strictly:
 *   - Strictly inert visually on pilot "/" and non-modal views (zero DOM/HUD elements until opened)
 *   - Never mutates save.js schema: Saving-For wish & idempotent bonus claims persist in localStorage keyed per player id
 *   - Zero FOMO, zero streak punishment, zero countdown pressure, zero free text, zero visible grade levels (D60)
 *   - Accessible: role="dialog", aria-modal="true", >= 44px hit targets, Escape closes + restores focus, reduceMotion safe
 */
(function (global) {
  "use strict";

  var SD = global.SD = global.SD || {};
  var SL = SD.SessionLoop = SD.SessionLoop || {};
  var doc = typeof document !== "undefined" ? document : null;

  var STORAGE_KEY = "snowDay.sessionLoop.v1";
  var DAILY_FIRST_GAME_BONUS = 5;
  var WEEKLY_EXPLORER_DAYS = 3;
  var WEEKLY_EXPLORER_BONUS = 15;
  var MAX_TRACKED_DAYS = 90;
  var MAX_TRACKED_WEEKS = 24;
  var DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var GRADE_WORD_TEST_RE = /\b(grade|kindergarten|k-?1|g[1-5])\b/i;
  var GRADE_WORD_STRIP_RE = /\b(grade|kindergarten|k-?1|g[1-5])\b/gi;

  /* Closed-set Winter Lodge fallback wish catalog (used when SD.Rides / SD.Pets are not loaded yet). */
  var FALLBACK_WISH_CATALOG = [
    { id: "ride:skates",    name: "Ice Skates",     icon: "⛸️", price: 30,  category: "Rides" },
    { id: "pet:bunny",      name: "Snow Bunny",     icon: "🐰", price: 40,  category: "Pets" },
    { id: "pet:penguin",    name: "Baby Penguin",   icon: "🐧", price: 45,  category: "Pets" },
    { id: "trail:gold",     name: "Starlight Dust", icon: "✨", price: 45,  category: "Trails" },
    { id: "trail:rainbow",  name: "Rainbow Ribbon", icon: "🌈", price: 55,  category: "Trails" },
    { id: "pet:snowman",    name: "Mini Snowman",   icon: "⛄", price: 65,  category: "Pets" },
    { id: "trail:aurora",   name: "Aurora Glow",    icon: "🌌", price: 65,  category: "Trails" },
    { id: "pet:fox",        name: "Arctic Fox",     icon: "🦊", price: 75,  category: "Pets" },
    { id: "ride:skis",      name: "Skis",           icon: "🎿", price: 80,  category: "Rides" },
    { id: "pet:owl",        name: "Snowy Owl",      icon: "🦉", price: 90,  category: "Pets" },
    { id: "ride:snowboard", name: "Snowboard",      icon: "🏂", price: 160, category: "Rides" }
  ];

  SL.STORAGE_KEY = STORAGE_KEY;
  SL.DAILY_FIRST_GAME_BONUS = DAILY_FIRST_GAME_BONUS;
  SL.WEEKLY_EXPLORER_DAYS = WEEKLY_EXPLORER_DAYS;
  SL.WEEKLY_EXPLORER_BONUS = WEEKLY_EXPLORER_BONUS;

  var _memStore = { v: 1, players: {} };
  var _stylesInjected = false;
  var _modalEl = null;
  var _modalOpen = false;
  var _activeTab = "today";
  var _pickerOpen = false;
  var _prevFocus = null;
  var _keyHandler = null;
  var _openOpts = null;
  var _uiBound = false;
  var _sessionStats = { games: 0, coins: 0 };

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isPlainObj(x) {
    return !!x && typeof x === "object" && !Array.isArray(x);
  }

  function clampInt(val, min, max) {
    var n = Number(val);
    if (!Number.isFinite(n)) return min;
    var f = Math.floor(n);
    return f < min ? min : f > max ? max : f;
  }

  function escHtml(s) {
    if (SD.U && typeof SD.U.esc === "function") return SD.U.esc(s);
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sanitizeLabel(raw, fallback, maxLen) {
    var s = String(raw == null ? "" : raw)
      .replace(/<[^>]*>/g, "")
      .replace(GRADE_WORD_STRIP_RE, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!s) return fallback;
    return s.slice(0, maxLen || 36);
  }

  function isCalm() {
    var sv = SD.save && SD.save.settings;
    if (sv && sv.calmMode) return true;
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function isReducedMotion() {
    if (SD.E && SD.E.reduceMotion) return true;
    if (SD.WeatherDirector && typeof SD.WeatherDirector.isReduceMotion === "function") {
      try { if (SD.WeatherDirector.isReduceMotion()) return true; } catch (e) {}
    }
    try {
      if (global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) {}
    return false;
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

  function playTap() {
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") {
      try { SD.A.sfx.tap(); } catch (e) {}
    }
  }

  function playCheer() {
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.chime === "function") {
      try { SD.A.sfx.chime(); return; } catch (e) {}
    }
    playTap();
  }

  /* =========================================================================
   * 1) Local Calendar Day & Week Helpers (Zero Streak Guilt)
   * ========================================================================= */
  function formatDateLocal(d) {
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function parseDayKey(key) {
    if (typeof key !== "string") return null;
    var m = DAY_KEY_RE.exec(key);
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    var d = new Date(y, mo - 1, da);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }

  function localDayKey(dateOrKey) {
    if (typeof dateOrKey === "string" && parseDayKey(dateOrKey)) return dateOrKey;
    if (dateOrKey instanceof Date && Number.isFinite(dateOrKey.getTime())) return formatDateLocal(dateOrKey);
    if (typeof dateOrKey === "number" && Number.isFinite(dateOrKey)) return formatDateLocal(new Date(dateOrKey));
    if (SD.save && typeof SD.save.dayKey === "function") {
      try {
        var k = SD.save.dayKey();
        if (parseDayKey(k)) return k;
      } catch (e) {}
    }
    return formatDateLocal(new Date());
  }

  SL.localDayKey = localDayKey;

  /** Return { weekKey (Monday YYYY-MM-DD), days: [Mon..Sun YYYY-MM-DD] } for a local day key. */
  function weekRangeFor(dateOrKey) {
    var key = localDayKey(dateOrKey);
    var d = parseDayKey(key) || new Date();
    var dow = d.getDay(); // 0=Sun..6=Sat
    var offsetToMon = dow === 0 ? -6 : 1 - dow;
    var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsetToMon);
    var days = [];
    for (var i = 0; i < 7; i++) {
      days.push(formatDateLocal(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)));
    }
    return {
      weekKey: days[0],
      days: days
    };
  }

  SL.weekRangeFor = weekRangeFor;

  /* =========================================================================
   * 2) Safe Per-Player Persistence (localStorage only — NEVER mutates save.js)
   * ========================================================================= */
  function resolvePlayer(playerOrOpts) {
    if (isPlainObj(playerOrOpts)) {
      if (isPlainObj(playerOrOpts.player)) return playerOrOpts.player;
      if (hasOwn(playerOrOpts, "id") || hasOwn(playerOrOpts, "coins") || hasOwn(playerOrOpts, "stats") || hasOwn(playerOrOpts, "founder")) {
        return playerOrOpts;
      }
    }
    return (SD.save && SD.save.player) || null;
  }

  function playerKey(player) {
    var p = resolvePlayer(player);
    if (p && p.id != null && String(p.id).trim()) return String(p.id).trim().slice(0, 64);
    return "guest";
  }

  function getStorage() {
    try {
      if (typeof global.localStorage !== "undefined" && global.localStorage &&
          typeof global.localStorage.getItem === "function" &&
          typeof global.localStorage.setItem === "function") {
        return global.localStorage;
      }
    } catch (e) {}
    return null;
  }

  function normalizeRecord(raw) {
    var rec = isPlainObj(raw) ? raw : {};
    var out = {
      savingFor: null,
      dailyBonusDays: {},
      weeklyBonusWeeks: {}
    };
    if (isPlainObj(rec.savingFor) && typeof rec.savingFor.id === "string" && rec.savingFor.id) {
      var price = clampInt(rec.savingFor.price, 1, 100000);
      out.savingFor = {
        id: String(rec.savingFor.id).slice(0, 64),
        name: sanitizeLabel(rec.savingFor.name, "Winter Lodge Wish", 36),
        icon: sanitizeLabel(rec.savingFor.icon, "🎁", 8),
        price: price,
        category: sanitizeLabel(rec.savingFor.category, "Winter Lodge", 24)
      };
    }
    if (isPlainObj(rec.dailyBonusDays)) {
      var dKeys = Object.keys(rec.dailyBonusDays).filter(function (k) { return !!parseDayKey(k); }).sort();
      var keptD = dKeys.slice(-MAX_TRACKED_DAYS);
      for (var i = 0; i < keptD.length; i++) {
        if (rec.dailyBonusDays[keptD[i]]) out.dailyBonusDays[keptD[i]] = 1;
      }
    }
    if (isPlainObj(rec.weeklyBonusWeeks)) {
      var wKeys = Object.keys(rec.weeklyBonusWeeks).filter(function (k) { return !!parseDayKey(k); }).sort();
      var keptW = wKeys.slice(-MAX_TRACKED_WEEKS);
      for (var j = 0; j < keptW.length; j++) {
        if (rec.weeklyBonusWeeks[keptW[j]]) out.weeklyBonusWeeks[keptW[j]] = 1;
      }
    }
    return out;
  }

  function readStore() {
    var st = getStorage();
    var parsed = null;
    if (st) {
      try {
        var raw = st.getItem(STORAGE_KEY);
        if (raw) parsed = JSON.parse(raw);
      } catch (e) {
        parsed = null;
      }
    }
    var src = isPlainObj(parsed) && isPlainObj(parsed.players) ? parsed : _memStore;
    var out = { v: 1, players: {} };
    var pKeys = Object.keys(src.players || {});
    for (var i = 0; i < pKeys.length; i++) {
      out.players[pKeys[i]] = normalizeRecord(src.players[pKeys[i]]);
    }
    return out;
  }

  function writeStore(store) {
    _memStore = store;
    var st = getStorage();
    if (!st) return false;
    try {
      st.setItem(STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch (e) {
      return false;
    }
  }

  function readPlayerRecord(player) {
    var id = playerKey(player);
    var store = readStore();
    return normalizeRecord(store.players[id]);
  }

  function updatePlayerRecord(player, mutator) {
    var id = playerKey(player);
    var store = readStore();
    var rec = normalizeRecord(store.players[id]);
    mutator(rec);
    store.players[id] = normalizeRecord(rec);
    writeStore(store);
    return store.players[id];
  }

  /* =========================================================================
   * 3) Currency Formatting (Zero Grade Levels — D60)
   * ========================================================================= */
  function formatCoinsCompact(baseCoins, player) {
    var n = Math.max(0, Math.floor(Number(baseCoins) || 0));
    var p = resolvePlayer(player);
    if (SD.Currency && typeof SD.Currency.format === "function") {
      try {
        var s = String(SD.Currency.format(n, p && p.grade, SD.save && SD.save.settings));
        if (s && !GRADE_WORD_TEST_RE.test(s)) return s;
      } catch (e) {}
    }
    return String(n);
  }

  function formatCoinsFull(baseCoins, player) {
    var n = Math.max(0, Math.floor(Number(baseCoins) || 0));
    var p = resolvePlayer(player);
    if (SD.Currency && typeof SD.Currency.formatFull === "function") {
      try {
        var s = String(SD.Currency.formatFull(n, p && p.grade, SD.save && SD.save.settings));
        if (s && !GRADE_WORD_TEST_RE.test(s)) return s;
      } catch (e) {}
    }
    return n + (n === 1 ? " coin" : " coins");
  }

  function formatCoinsPair(haveBase, costBase, player) {
    var have = Math.max(0, Math.floor(Number(haveBase) || 0));
    var cost = Math.max(1, Math.floor(Number(costBase) || 1));
    var p = resolvePlayer(player);
    if (SD.Currency && typeof SD.Currency.mode === "function" && typeof SD.Currency.format === "function") {
      try {
        var mode = SD.Currency.mode(p && p.grade, SD.save && SD.save.settings);
        if (mode === "dollars") {
          return SD.Currency.format(have, p && p.grade, SD.save && SD.save.settings) +
            " / " + SD.Currency.format(cost, p && p.grade, SD.save && SD.save.settings);
        }
        return SD.Currency.format(have, p && p.grade, SD.save && SD.save.settings) +
          " / " + SD.Currency.formatFull(cost, p && p.grade, SD.save && SD.save.settings);
      } catch (e) {}
    }
    return have + " / " + cost + (cost === 1 ? " coin" : " coins");
  }

  function isOwnedItem(itemId, player) {
    var p = resolvePlayer(player);
    if (!p || !itemId) return false;
    if (SD.save && typeof SD.save.owns === "function") {
      try { return !!SD.save.owns(itemId, p); } catch (e) {}
    }
    return Array.isArray(p.owned) && p.owned.indexOf(itemId) !== -1;
  }

  /* =========================================================================
   * 4) "Saving For..." Wish Tracker (G-12)
   * ========================================================================= */
  SL.getWishCatalog = function (player) {
    var p = resolvePlayer(player);
    var items = [];
    var seen = Object.create(null);

    function add(id, name, icon, price, category) {
      var pr = clampInt(price, 0, 100000);
      if (!id || pr <= 0 || seen[id]) return;
      seen[id] = true;
      items.push({
        id: String(id),
        name: sanitizeLabel(name, "Winter Lodge Item", 36),
        icon: sanitizeLabel(icon, "🎁", 8),
        price: pr,
        category: sanitizeLabel(category, "Winter Lodge", 24),
        owned: isOwnedItem(id, p)
      });
    }

    if (SD.Rides && Array.isArray(SD.Rides.LIST)) {
      for (var i = 0; i < SD.Rides.LIST.length; i++) {
        var r = SD.Rides.LIST[i];
        if (!r || r.secret || !(r.price > 0)) continue;
        add("ride:" + r.id, r.name, r.icon || "🛷", r.price, "Rides");
      }
    }
    if (SD.Pets && Array.isArray(SD.Pets.LIST)) {
      for (var j = 0; j < SD.Pets.LIST.length; j++) {
        var pet = SD.Pets.LIST[j];
        if (!pet || !(pet.price > 0)) continue;
        add("pet:" + pet.id, pet.name, pet.icon || "🐾", pet.price, "Pets");
      }
    }
    if (SD.Rides && Array.isArray(SD.Rides.TRAILS)) {
      for (var k = 0; k < SD.Rides.TRAILS.length; k++) {
        var tr = SD.Rides.TRAILS[k];
        if (!tr || !(tr.price > 0)) continue;
        add("trail:" + tr.id, tr.name, tr.icon || "✨", tr.price, "Trails");
      }
    }

    if (items.length === 0) {
      for (var m = 0; m < FALLBACK_WISH_CATALOG.length; m++) {
        var fb = FALLBACK_WISH_CATALOG[m];
        add(fb.id, fb.name, fb.icon, fb.price, fb.category);
      }
    }

    items.sort(function (a, b) {
      if (a.owned !== b.owned) return a.owned ? 1 : -1;
      return a.price - b.price;
    });
    return items;
  };

  function findCatalogItem(idOrShort, player) {
    if (typeof idOrShort !== "string" || !idOrShort.trim()) return null;
    var q = idOrShort.trim();
    var list = SL.getWishCatalog(player);
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === q) return list[i];
    }
    for (var j = 0; j < list.length; j++) {
      var colon = list[j].id.indexOf(":");
      if (colon > 0 && list[j].id.slice(colon + 1) === q) return list[j];
    }
    return null;
  }

  /** Save a Winter Lodge wish item for this player (persisted in localStorage per player id, never mutating save.js). */
  SL.setSavingFor = function (item, player) {
    var p = resolvePlayer(player);
    var resolved = null;
    if (typeof item === "string") {
      resolved = findCatalogItem(item, p);
    } else if (isPlainObj(item)) {
      var catHit = typeof item.id === "string" ? findCatalogItem(item.id, p) : null;
      var price = clampInt(item.price != null ? item.price : (catHit && catHit.price), 0, 100000);
      if (price > 0) {
        resolved = {
          id: String(item.id || (catHit && catHit.id) || ("wish:" + sanitizeLabel(item.name, "item", 20).toLowerCase().replace(/[^a-z0-9]+/g, "_"))).slice(0, 64),
          name: sanitizeLabel(item.name || (catHit && catHit.name), "Winter Lodge Wish", 36),
          icon: sanitizeLabel(item.icon || (catHit && catHit.icon), "🎁", 8),
          price: price,
          category: sanitizeLabel(item.category || (catHit && catHit.category), "Winter Lodge", 24)
        };
      }
    }
    if (!resolved) return null;

    updatePlayerRecord(p, function (rec) {
      rec.savingFor = {
        id: resolved.id,
        name: resolved.name,
        icon: resolved.icon,
        price: resolved.price,
        category: resolved.category
      };
    });

    var view = SL.getSavingFor(p);
    if (_modalOpen) {
      _pickerOpen = false;
      renderModal();
      announce("Saving for " + resolved.name + ".");
    }
    return view;
  };

  /** Read the current player's Saving-For wish tracker state, or null when unset. */
  SL.getSavingFor = function (player) {
    var p = resolvePlayer(player);
    var rec = readPlayerRecord(p);
    if (!rec.savingFor) return null;

    var item = rec.savingFor;
    var coins = Math.max(0, Math.floor(Number(p && p.coins) || 0));
    var price = clampInt(item.price, 1, 100000);
    var owned = isOwnedItem(item.id, p);
    var remaining = owned ? 0 : Math.max(0, price - coins);
    var reached = !owned && coins >= price;
    var pct = owned || reached ? 100 : Math.max(0, Math.min(99, Math.round((coins / price) * 100)));

    var pair = formatCoinsPair(coins, price, p);
    var progressText;
    var statusLabel;
    if (owned) {
      progressText = "You already own " + item.name + "!";
      statusLabel = "In Your Collection!";
    } else if (reached) {
      progressText = "Ready to buy in Winter Lodge!";
      statusLabel = "Ready to buy in Winter Lodge!";
    } else if (pct >= 60) {
      progressText = pair + " — almost there!";
      statusLabel = formatCoinsFull(remaining, p) + " to go";
    } else if (pct >= 30) {
      progressText = pair + " — great progress!";
      statusLabel = formatCoinsFull(remaining, p) + " to go";
    } else if (coins > 0) {
      progressText = pair + " — cozy start!";
      statusLabel = formatCoinsFull(remaining, p) + " to go";
    } else {
      progressText = pair + " — every game brings you closer!";
      statusLabel = formatCoinsFull(remaining, p) + " to go";
    }

    return {
      id: item.id,
      name: item.name,
      icon: item.icon,
      price: price,
      category: item.category,
      coins: coins,
      remaining: remaining,
      pct: pct,
      owned: owned,
      reached: reached,
      pairText: pair,
      progressText: progressText,
      statusLabel: statusLabel
    };
  };

  /** Clear the saved Saving-For wish item for this player. */
  SL.clearSavingFor = function (player) {
    var p = resolvePlayer(player);
    updatePlayerRecord(p, function (rec) {
      rec.savingFor = null;
    });
    if (_modalOpen) {
      _pickerOpen = false;
      renderModal();
      announce("Wish cleared.");
    }
    return true;
  };

  /* =========================================================================
   * 5) Daily First-Game Bonus & Weekly Explorer Bonus (W-10, G-08)
   * ========================================================================= */
  function readDayStats(player, dayKey) {
    var p = resolvePlayer(player);
    var daily = p && p.stats && isPlainObj(p.stats.daily) ? p.stats.daily : {};
    var row = isPlainObj(daily[dayKey]) ? daily[dayKey] : null;
    return {
      games: row ? clampInt(row.games, 0, 100000) : 0,
      coins: row ? clampInt(row.coins, 0, 10000000) : 0
    };
  }

  function isDayActive(player, dayKey) {
    var d = readDayStats(player, dayKey);
    if (d.games > 0 || d.coins > 0) return true;
    var p = resolvePlayer(player);
    var qj = p && isPlainObj(p.questJournal) && isPlainObj(p.questJournal.days) ? p.questJournal.days : null;
    if (qj && Array.isArray(qj[dayKey]) && qj[dayKey].length > 0) return true;
    return false;
  }

  /** Idempotent Daily First-Game Bonus status for player on dateOrKey. */
  SL.getDailyBonusStatus = function (player, dateOrKey) {
    var p = resolvePlayer(player);
    var day = localDayKey(dateOrKey);
    var rec = readPlayerRecord(p);
    var stats = readDayStats(p, day);
    var claimed = !!rec.dailyBonusDays[day];
    var ready = !claimed && stats.games >= 1;
    var status = claimed ? "earned" : ready ? "ready" : "waiting";
    var bonusText = "+" + formatCoinsFull(DAILY_FIRST_GAME_BONUS, p);

    var headline, detail;
    if (claimed) {
      headline = "Daily First-Game Bonus Earned!";
      detail = "You collected today’s " + bonusText + " welcome gift. Enjoy playing at your own pace!";
    } else if (ready) {
      headline = "First-Game Bonus Ready!";
      detail = "Nice job playing today! Claim your " + bonusText + " Daily First-Game Bonus.";
    } else {
      headline = "Daily First-Game Bonus";
      detail = "Play any mini-game whenever you like to unlock " + bonusText + " today.";
    }

    return {
      day: day,
      gamesToday: stats.games,
      bonusCoins: DAILY_FIRST_GAME_BONUS,
      bonusText: bonusText,
      status: status,
      ready: ready,
      claimed: claimed,
      headline: headline,
      detail: detail
    };
  };

  /** Idempotently claim the Daily First-Game Bonus (pays at most once per player per calendar day). */
  SL.claimDailyFirstGameBonus = function (player, opts) {
    var options = isPlainObj(opts) ? opts : {};
    var p = resolvePlayer(player || options.player);
    var day = localDayKey(options.day != null ? options.day : options.date);
    var before = SL.getDailyBonusStatus(p, day);

    if (before.claimed) {
      return {
        awarded: false,
        alreadyClaimed: true,
        eligible: true,
        coins: 0,
        day: day,
        status: "earned"
      };
    }
    if (!before.ready && !options.force) {
      return {
        awarded: false,
        alreadyClaimed: false,
        eligible: false,
        coins: 0,
        day: day,
        status: "waiting"
      };
    }

    updatePlayerRecord(p, function (rec) {
      rec.dailyBonusDays[day] = 1;
    });

    var coinsPaid = DAILY_FIRST_GAME_BONUS;
    if (typeof options.onAward === "function") {
      try { options.onAward(coinsPaid, { kind: "daily_first_game", day: day }); } catch (e) {}
    } else if (options.awardCoins) {
      if (SD.save && typeof SD.save.collectOnce === "function" && p === SD.save.player) {
        try {
          var ok = SD.save.collectOnce("session_daily_bonus:" + day, coinsPaid);
          if (!ok) coinsPaid = 0;
        } catch (e) {}
      } else if (SD.save && typeof SD.save.addCoins === "function" && p === SD.save.player) {
        try { SD.save.addCoins(coinsPaid); } catch (e) {}
      }
      if (coinsPaid > 0 && SD.UI && typeof SD.UI.setCoins === "function" && p) {
        try { SD.UI.setCoins(p.coins, true); } catch (e) {}
      }
    }

    if (SD.Captions && typeof SD.Captions.show === "function") {
      try { SD.Captions.show("star", "✨ Star bonus claimed!"); } catch (e) {}
    }

    if (_modalOpen) {
      playCheer();
      renderModal();
      announce("Daily First-Game Bonus claimed!");
    }

    return {
      awarded: true,
      alreadyClaimed: false,
      eligible: true,
      coins: coinsPaid,
      day: day,
      status: "earned"
    };
  };

  /** Gentle Weekly Explorer Bonus status (>= 3 active days this week — zero streak reset guilt). */
  SL.getWeeklyExplorerStatus = function (player, dateOrKey) {
    var p = resolvePlayer(player);
    var day = localDayKey(dateOrKey);
    var week = weekRangeFor(day);
    var rec = readPlayerRecord(p);
    var activeDates = [];
    for (var i = 0; i < week.days.length; i++) {
      if (isDayActive(p, week.days[i])) activeDates.push(week.days[i]);
    }
    var activeDays = activeDates.length;
    var targetDays = WEEKLY_EXPLORER_DAYS;
    var unlocked = activeDays >= targetDays;
    var claimed = !!rec.weeklyBonusWeeks[week.weekKey];
    var status = claimed ? "earned" : unlocked ? "ready" : "exploring";
    var bonusText = "+" + formatCoinsFull(WEEKLY_EXPLORER_BONUS, p);

    var headline, detail;
    if (claimed) {
      headline = "Weekly Explorer Bonus Earned!";
      detail = "You explored on " + activeDays + " days this week and collected " + bonusText + "!";
    } else if (unlocked) {
      headline = "Weekly Explorer Bonus Ready!";
      detail = "Hooray! You explored on " + activeDays + " days this week. Claim " + bonusText + "!";
    } else {
      var needed = targetDays - activeDays;
      headline = "Weekly Explorer Bonus";
      detail = activeDays === 0
        ? "Play on any " + targetDays + " days this week for " + bonusText + " — any days you like!"
        : activeDays + " of " + targetDays + " active days this week — just " + needed + " more " + (needed === 1 ? "day" : "days") + " whenever you like!";
    }

    return {
      weekKey: week.weekKey,
      days: week.days.slice(),
      activeDays: activeDays,
      activeDates: activeDates,
      targetDays: targetDays,
      bonusCoins: WEEKLY_EXPLORER_BONUS,
      bonusText: bonusText,
      unlocked: unlocked,
      claimed: claimed,
      status: status,
      headline: headline,
      detail: detail
    };
  };

  /** Idempotently claim the Weekly Explorer Bonus (pays at most once per player per calendar week). */
  SL.claimWeeklyExplorerBonus = function (player, opts) {
    var options = isPlainObj(opts) ? opts : {};
    var p = resolvePlayer(player || options.player);
    var day = localDayKey(options.day != null ? options.day : options.date);
    var before = SL.getWeeklyExplorerStatus(p, day);

    if (before.claimed) {
      return {
        awarded: false,
        alreadyClaimed: true,
        eligible: true,
        coins: 0,
        weekKey: before.weekKey,
        status: "earned"
      };
    }
    if (!before.unlocked && !options.force) {
      return {
        awarded: false,
        alreadyClaimed: false,
        eligible: false,
        coins: 0,
        weekKey: before.weekKey,
        status: "exploring"
      };
    }

    updatePlayerRecord(p, function (rec) {
      rec.weeklyBonusWeeks[before.weekKey] = 1;
    });

    var coinsPaid = WEEKLY_EXPLORER_BONUS;
    if (typeof options.onAward === "function") {
      try { options.onAward(coinsPaid, { kind: "weekly_explorer", weekKey: before.weekKey }); } catch (e) {}
    } else if (options.awardCoins) {
      if (SD.save && typeof SD.save.collectOnce === "function" && p === SD.save.player) {
        try {
          var ok = SD.save.collectOnce("session_weekly_bonus:" + before.weekKey, coinsPaid);
          if (!ok) coinsPaid = 0;
        } catch (e) {}
      } else if (SD.save && typeof SD.save.addCoins === "function" && p === SD.save.player) {
        try { SD.save.addCoins(coinsPaid); } catch (e) {}
      }
      if (coinsPaid > 0 && SD.UI && typeof SD.UI.setCoins === "function" && p) {
        try { SD.UI.setCoins(p.coins, true); } catch (e) {}
      }
    }

    if (SD.Captions && typeof SD.Captions.show === "function") {
      try { SD.Captions.show("star", "✨ Star bonus claimed!"); } catch (e) {}
    }

    if (_modalOpen) {
      playCheer();
      renderModal();
      announce("Weekly Explorer Bonus claimed!");
    }

    return {
      awarded: true,
      alreadyClaimed: false,
      eligible: true,
      coins: coinsPaid,
      weekKey: before.weekKey,
      status: "earned"
    };
  };

  /* =========================================================================
   * 6) Pure Summary Snapshots (Today Card, Wrap-Up & Founding Badge W-17)
   * ========================================================================= */
  SL.isFounder = function (player) {
    var p = resolvePlayer(player);
    return !!(p && p.founder);
  };

  function readStampsSnapshot(player, dayKey) {
    var p = resolvePlayer(player);
    if (SD.QuestJournal && typeof SD.QuestJournal.deckState === "function") {
      try {
        var deck = SD.QuestJournal.deckState(p, dayKey);
        return {
          todayStamped: deck.stampedCount || 0,
          todayTotal: deck.count || 3,
          totalStamps: deck.totalStamps || 0,
          cards: (deck.cards || []).map(function (c) {
            return {
              id: c.id,
              title: c.title,
              icon: c.icon,
              stampLabel: c.stampLabel,
              stamped: !!c.stamped
            };
          })
        };
      } catch (e) {}
    }
    return {
      todayStamped: 0,
      todayTotal: 3,
      totalStamps: 0,
      cards: []
    };
  }

  SL.getTodaySummary = function (opts) {
    var options = isPlainObj(opts) ? opts : {};
    var p = resolvePlayer(options);
    var day = localDayKey(options.day != null ? options.day : options.date);
    var dayStats = readDayStats(p, day);
    var gamesToday = options.gamesToday != null ? clampInt(options.gamesToday, 0, 100000) : dayStats.games;
    var coinsToday = options.coinsToday != null ? clampInt(options.coinsToday, 0, 10000000) : dayStats.coins;
    var walletCoins = p ? clampInt(p.coins, 0, 10000000) : 0;
    var founder = SL.isFounder(p);

    return {
      day: day,
      playerName: sanitizeLabel(p && p.name, "Snow Explorer", 16),
      gamesToday: gamesToday,
      coinsToday: coinsToday,
      coinsTodayText: formatCoinsFull(coinsToday, p),
      walletCoins: walletCoins,
      walletText: formatCoinsFull(walletCoins, p),
      dailyBonus: SL.getDailyBonusStatus(p, day),
      weeklyExplorer: SL.getWeeklyExplorerStatus(p, day),
      savingFor: SL.getSavingFor(p),
      stamps: readStampsSnapshot(p, day),
      founder: founder,
      founderBadge: founder
        ? {
            visible: true,
            title: "Founding Snow Friend",
            subtitle: "Golden Snowflake Pioneer · Forever Keepsake"
          }
        : { visible: false }
    };
  };

  SL.getWrapUpSummary = function (opts) {
    var options = isPlainObj(opts) ? opts : {};
    var base = SL.getTodaySummary(options);
    var sessionGames = options.sessionGames != null
      ? clampInt(options.sessionGames, 0, 100000)
      : Math.max(base.gamesToday, _sessionStats.games);
    var sessionCoins = options.sessionCoins != null
      ? clampInt(options.sessionCoins, 0, 10000000)
      : Math.max(base.coinsToday, _sessionStats.coins);

    var headline, praise;
    if (base.gamesToday >= 3 || base.stamps.todayStamped >= 2) {
      headline = "What a Wonderful Snow Day!";
      praise = "You played, explored, and made warm winter memories today.";
    } else if (base.gamesToday >= 1 || base.coinsToday > 0 || base.stamps.todayStamped >= 1) {
      headline = "Proud Snow Day Wrap-Up!";
      praise = "You did a great job today. Everything you earned is safely saved!";
    } else {
      headline = "Cozy Visit to Snow Day!";
      praise = "Thanks for stopping by the snowy village — come back anytime you like!";
    }

    return Object.assign({}, base, {
      sessionGames: sessionGames,
      sessionCoins: sessionCoins,
      headline: headline,
      praise: praise
    });
  };

  /* =========================================================================
   * 7) Accessible Dialog UI (Today Card, Saving-For, Wrap-Up & Founding Badge)
   * ========================================================================= */
  var GOLDEN_SNOWFLAKE_SVG =
    '<svg class="sl-founder-svg" viewBox="0 0 48 48" width="38" height="38" aria-hidden="true">' +
    '  <defs>' +
    '    <linearGradient id="slGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">' +
    '      <stop offset="0%" stop-color="#fff3b0"/>' +
    '      <stop offset="50%" stop-color="#f7b928"/>' +
    '      <stop offset="100%" stop-color="#c97a06"/>' +
    '    </linearGradient>' +
    '  </defs>' +
    '  <circle cx="24" cy="24" r="21" fill="url(#slGoldGrad)" stroke="#7c4700" stroke-width="2.4"/>' +
    '  <g stroke="#fffdf5" stroke-width="2.6" stroke-linecap="round" fill="none">' +
    '    <path d="M24 8v32M10.1 16l27.8 16M37.9 16L10.1 32"/>' +
    '    <path d="M20.5 11.5L24 14.5l3.5-3M20.5 36.5L24 33.5l3.5 3"/>' +
    '    <path d="M11.8 20.6l4.2-.6-1.5-4M36.2 27.4l-4.2.6 1.5 4"/>' +
    '    <path d="M36.2 20.6l-4.2-.6 1.5-4M11.8 27.4l4.2.6-1.5 4"/>' +
    '  </g>' +
    '  <circle cx="24" cy="24" r="3.6" fill="#fffdf5"/>' +
    '</svg>';

  function ensureStyles() {
    if (_stylesInjected || !doc) return;
    _stylesInjected = true;
    var st = doc.createElement("style");
    st.id = "sdSessionLoopStyle";
    st.textContent =
      "#sessionLoopModal{position:fixed;inset:0;z-index:88;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(19,31,61,.58);backdrop-filter:blur(4px);box-sizing:border-box;}" +
      "#sessionLoopModal[hidden]{display:none;}" +
      ".sl-card{width:min(780px,100%);max-height:min(94vh,690px);display:flex;flex-direction:column;gap:8px;padding:13px 18px;border-radius:24px;background:linear-gradient(180deg,#fffdf8 0%,#eef6ff 100%);border:3.5px solid #1d2b4f;box-shadow:0 12px 0 rgba(29,43,79,.26),0 24px 48px rgba(15,24,48,.34);color:#1d2b4f;box-sizing:border-box;overflow:hidden;font-family:var(--read,'Andika','Fredoka',system-ui,sans-serif);}" +
      ".sl-head{display:flex;align-items:center;justify-content:space-between;gap:10px;}" +
      ".sl-title-wrap{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 auto;}" +
      ".sl-badge-ic{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;font-size:23px;background:linear-gradient(180deg,#fff5d6,#ffd98a);border:2.5px solid #1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.2);flex:none;}" +
      ".sl-title{margin:0;font:800 1.28rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".sl-sub{margin:2px 0 0;font-size:.82rem;color:#38507d;font-weight:700;}" +
      ".sl-head-right{display:flex;align-items:center;gap:8px;flex:none;}" +
      ".sl-founder-pill{display:inline-flex;align-items:center;gap:6px;padding:3px 11px 3px 4px;border-radius:999px;background:linear-gradient(135deg,#fff8d6 0%,#ffe082 100%);border:2.5px solid #9a5b00;box-shadow:0 3px 0 rgba(154,91,0,.22);color:#5c3400;font:800 .8rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);white-space:nowrap;}" +
      ".sl-founder-pill[hidden]{display:none;}" +
      ".sl-founder-pill .sl-founder-svg{width:30px;height:30px;}" +
      ".sl-founder-svg{display:block;flex:none;}" +
      ".sl-close{min-width:44px;min-height:44px;width:44px;height:44px;border-radius:50%;border:2.5px solid #1d2b4f;background:#fff;color:#1d2b4f;cursor:pointer;display:grid;place-items:center;flex:none;box-shadow:0 3px 0 rgba(29,43,79,.2);}" +
      ".sl-close:focus-visible,.sl-tab:focus-visible,.sl-btn:focus-visible,.sl-wish-opt:focus-visible,.sl-done-btn:focus-visible{outline:3px solid #2b7de9;outline-offset:2px;}" +
      ".sl-tabs{display:flex;flex-wrap:wrap;gap:8px;}" +
      ".sl-tab{min-height:44px;min-width:44px;padding:7px 16px;border-radius:999px;border:2.5px solid rgba(29,43,79,.24);background:#fff;color:#1d2b4f;font:800 .94rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;gap:7px;}" +
      ".sl-tab[aria-selected='true']{background:#1d2b4f;color:#fff;border-color:#1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.24);}" +
      ".sl-body{overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-right:2px;}" +
      ".sl-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}" +
      ".sl-metric{padding:9px 12px;border-radius:16px;background:#fff;border:2.5px solid rgba(29,43,79,.18);box-shadow:0 3px 0 rgba(29,43,79,.1);display:flex;align-items:center;gap:10px;}" +
      ".sl-metric-ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;font-size:21px;background:#eef6ff;border:2px solid rgba(29,43,79,.14);flex:none;}" +
      ".sl-metric-val{margin:0;font:800 1.28rem/1.08 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".sl-metric-lbl{margin:1px 0 0;font-size:.8rem;font-weight:700;color:#3b5482;}" +
      ".sl-grid,.sl-bonus-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:stretch;}" +
      ".sl-panel{padding:10px 12px;border-radius:16px;background:#fff;border:2.5px solid rgba(29,43,79,.18);box-shadow:0 3px 0 rgba(29,43,79,.1);display:flex;flex-direction:column;gap:5px;box-sizing:border-box;}" +
      ".sl-bonus-grid>.sl-panel{display:flex;flex-direction:column;height:100%;}" +
      ".sl-panel>.sl-btn-row{margin-top:auto;padding-top:4px;}" +
      ".sl-panel-wide{grid-column:1 / -1;}" +
      ".sl-panel-warm{background:linear-gradient(135deg,#fffcf0 0%,#fef3c7 100%);border-color:#c27803;}" +
      ".sl-panel-ready{background:linear-gradient(135deg,#ecfdf5 0%,#fef9c3 100%);border-color:#1f7a48;}" +
      ".sl-panel h3{margin:0;font:800 .98rem/1.2 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}" +
      ".sl-tag{padding:3px 10px;border-radius:999px;background:#e8f2ff;border:1.8px solid rgba(29,43,79,.18);color:#1d2b4f;font-size:.78rem;font-weight:800;white-space:nowrap;}" +
      ".sl-tag-ok{background:#1f7a48;border-color:#145230;color:#fff;}" +
      ".sl-tag-gold{background:#ffe58f;border-color:#9a5b00;color:#4a2900;}" +
      ".sl-note{margin:0;font-size:.86rem;line-height:1.35;color:#354e7c;font-weight:600;}" +
      ".sl-week-dots{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px;}" +
      ".sl-dot{min-width:30px;height:30px;padding:0 8px;border-radius:999px;border:2px dashed rgba(29,43,79,.26);background:#f5f9ff;color:#4a638f;display:inline-flex;align-items:center;justify-content:center;gap:4px;font-size:.78rem;font-weight:800;}" +
      ".sl-dot.is-lit{border-style:solid;border-color:#1f7a48;background:#e6f7ee;color:#145230;}" +
      ".sl-wish-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}" +
      ".sl-wish-item{display:flex;align-items:center;gap:10px;}" +
      ".sl-wish-ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:21px;background:#fff7df;border:2px solid #d99a1e;flex:none;}" +
      ".sl-wish-name{margin:0;font:800 1.02rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".sl-wish-cat{margin:2px 0 0;font-size:.8rem;color:#3d5582;font-weight:700;}" +
      ".sl-bar-track{width:100%;height:15px;border-radius:999px;background:#e3eefb;border:2px solid rgba(29,43,79,.22);overflow:hidden;box-sizing:border-box;}" +
      ".sl-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#2b7de9 0%,#2ec486 100%);transition:width .25s ease;}" +
      ".sl-bar-fill.is-done{background:linear-gradient(90deg,#1f7a48 0%,#f59e0b 100%);}" +
      ".sl-wish-prog{margin:0;font-size:.9rem;font-weight:800;color:#1d2b4f;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}" +
      ".sl-wish-prog.is-done{color:#145230;}" +
      ".sl-btn-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}" +
      ".sl-btn{min-height:44px;min-width:44px;padding:8px 15px;border-radius:999px;border:2.5px solid #1d2b4f;background:#fff;color:#1d2b4f;font:800 .88rem/1.1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;box-shadow:0 3px 0 rgba(29,43,79,.16);}" +
      ".sl-btn-green{background:#1f7a48;color:#fff;box-shadow:0 3px 0 #145230;}" +
      ".sl-wish-picker{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-top:4px;}" +
      ".sl-wish-opt{min-height:44px;min-width:44px;padding:7px 10px;border-radius:14px;border:2px solid rgba(29,43,79,.22);background:#f7fbff;color:#1d2b4f;font:700 .84rem/1.15 inherit;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:6px;text-align:left;}" +
      ".sl-wish-opt.is-picked{background:#fff6d6;border-color:#c27803;}" +
      ".sl-wrap-hero{padding:14px 16px;border-radius:20px;background:linear-gradient(135deg,#e4f2ff 0%,#fff7df 100%);border:2.5px solid #3f8fe0;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}" +
      ".sl-wrap-hero h3{margin:0;font:800 1.18rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".sl-wrap-hero p{margin:3px 0 0;font-size:.88rem;color:#2f4a79;font-weight:700;}" +
      ".sl-founder-card{padding:12px 15px;border-radius:18px;background:linear-gradient(135deg,#fff9dc 0%,#fde68a 100%);border:2.5px solid #9a5b00;display:flex;align-items:center;gap:12px;box-shadow:0 3px 0 rgba(154,91,0,.22);}" +
      ".sl-founder-card h4{margin:0;font:800 1.02rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#5c3400;}" +
      ".sl-founder-card p{margin:2px 0 0;font-size:.84rem;color:#6e3f00;font-weight:700;}" +
      ".sl-stamps-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}" +
      ".sl-stamp{padding:8px 10px;border-radius:13px;background:#f7fbff;border:2px dashed rgba(29,43,79,.22);display:flex;flex-direction:column;gap:3px;}" +
      ".sl-stamp.is-stamped{border-style:solid;border-color:#c27803;background:linear-gradient(180deg,#fffcf0 0%,#fef3c7 100%);}" +
      ".sl-stamp-top{display:flex;align-items:center;justify-content:space-between;font-size:.78rem;font-weight:800;}" +
      ".sl-stamp-title{margin:0;font-size:.86rem;font-weight:800;color:#1d2b4f;}" +
      ".sl-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-top:4px;}" +
      ".sl-foot-note{margin:0;font-size:.82rem;color:#415b8c;font-weight:700;}" +
      ".sl-done-btn{min-height:44px;min-width:128px;padding:10px 20px;border-radius:999px;border:2.5px solid #1d2b4f;background:#1f7a48;color:#fff;font:800 .95rem/1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 0 #145230;}" +
      "#sessionLoopModal.is-calm .sl-bar-fill{transition:none;}" +
      "@media (max-width:640px){.sl-head{flex-wrap:wrap;}.sl-metrics,.sl-grid,.sl-wish-picker,.sl-stamps-row{grid-template-columns:1fr;}}" +
      "@media (prefers-reduced-motion:reduce){.sl-bar-fill{transition:none;}}";
    (doc.head || doc.documentElement).appendChild(st);
  }

  function ensureModalDom() {
    if (_modalEl || !doc || !doc.body) return _modalEl;
    ensureStyles();

    var sec = doc.createElement("section");
    sec.id = "sessionLoopModal";
    sec.className = "screen dim";
    sec.hidden = true;
    sec.setAttribute("role", "dialog");
    sec.setAttribute("aria-modal", "true");
    sec.setAttribute("aria-labelledby", "slTitle");

    sec.innerHTML =
      '<div class="sl-card">' +
      '  <div class="sl-head">' +
      '    <div class="sl-title-wrap">' +
      '      <span class="sl-badge-ic" id="slHeadIcon" aria-hidden="true">❄️</span>' +
      '      <div>' +
      '        <h2 class="sl-title" id="slTitle">Today’s Snow Day</h2>' +
      '        <p class="sl-sub" id="slSub">Play at your own pace — every cozy moment counts!</p>' +
      '      </div>' +
      '    </div>' +
      '    <div class="sl-head-right">' +
      '      <span class="sl-founder-pill" id="slFounderPill" hidden>' + GOLDEN_SNOWFLAKE_SVG + '<span>Founding Snow Friend</span></span>' +
      '      <button type="button" class="sl-close" id="slCloseBtn" aria-label="Close Today and Wrap-Up dialog">' +
      '        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '      </button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="sl-tabs" role="tablist" aria-label="Daily Snow Day views">' +
      '    <button type="button" class="sl-tab" id="slTabToday" role="tab" aria-selected="true" data-tab="today"><span aria-hidden="true">☀️</span><span>Today Card</span></button>' +
      '    <button type="button" class="sl-tab" id="slTabWrap" role="tab" aria-selected="false" data-tab="wrapup"><span aria-hidden="true">🌟</span><span>Proud Wrap-Up</span></button>' +
      '  </div>' +
      '  <div class="sl-body" id="slBody" aria-live="polite"></div>' +
      '  <div class="sl-foot">' +
      '    <p class="sl-foot-note" id="slFootNote">Your progress is safely saved — explore anytime you like.</p>' +
      '    <button type="button" class="sl-done-btn" id="slDoneBtn">Keep Exploring</button>' +
      '  </div>' +
      '</div>';

    doc.body.appendChild(sec);
    _modalEl = sec;

    var closeBtn = doc.getElementById("slCloseBtn");
    var doneBtn = doc.getElementById("slDoneBtn");
    var tabToday = doc.getElementById("slTabToday");
    var tabWrap = doc.getElementById("slTabWrap");

    if (closeBtn) closeBtn.onclick = function () { playTap(); SL.close(); };
    if (doneBtn) doneBtn.onclick = function () { playTap(); SL.close(); };
    if (tabToday) tabToday.onclick = function () { playTap(); _activeTab = "today"; _pickerOpen = false; renderModal(); };
    if (tabWrap) tabWrap.onclick = function () { playTap(); _activeTab = "wrapup"; _pickerOpen = false; renderModal(); };
    sec.addEventListener("click", function (e) {
      if (e && e.target === sec) SL.close();
    });

    return sec;
  }

  function renderWishSection(wish, player) {
    var catalog = SL.getWishCatalog(player);
    var pickerHtml = "";
    if (_pickerOpen || !wish) {
      var opts = catalog.slice(0, 6).map(function (it) {
        var picked = wish && wish.id === it.id;
        return '<button type="button" class="sl-wish-opt' + (picked ? ' is-picked' : '') + '" data-wish-pick="' + escHtml(it.id) + '">' +
          '<span><span aria-hidden="true">' + escHtml(it.icon) + '</span> ' + escHtml(it.name) + '</span>' +
          '<span class="sl-tag">' + escHtml(formatCoinsCompact(it.price, player)) + '</span>' +
          '</button>';
      }).join("");
      pickerHtml = '<div class="sl-wish-picker" role="group" aria-label="Pick a Winter Lodge wish">' + opts + '</div>';
    }

    if (!wish) {
      return '<section class="sl-panel sl-panel-wide" aria-label="Saving For wish tracker">' +
        '  <h3><span>🎯 Saving For…</span><span class="sl-tag">Winter Lodge Wish</span></h3>' +
        '  <p class="sl-note">Pick something cozy from Winter Lodge to save up for — switch or clear it anytime!</p>' +
        pickerHtml +
        '</section>';
    }

    var panelCls = "sl-panel sl-panel-wide" + (wish.reached ? " sl-panel-ready" : "");
    var pillCls = "sl-tag" + (wish.reached || wish.owned ? " sl-tag-ok" : " sl-tag-gold");
    return '<section class="' + panelCls + '" aria-label="Saving For wish tracker">' +
      '  <div class="sl-wish-head">' +
      '    <div class="sl-wish-item">' +
      '      <span class="sl-wish-ic" aria-hidden="true">' + escHtml(wish.icon) + '</span>' +
      '      <div>' +
      '        <p class="sl-wish-name">Saving For: ' + escHtml(wish.name) + '</p>' +
      '        <p class="sl-wish-cat">Winter Lodge · ' + escHtml(wish.category) + '</p>' +
      '      </div>' +
      '    </div>' +
      '    <span class="' + pillCls + '">' + escHtml(wish.statusLabel) + '</span>' +
      '  </div>' +
      '  <div class="sl-bar-track" role="progressbar" aria-label="Saving For progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + wish.pct + '">' +
      '    <div class="sl-bar-fill' + (wish.reached || wish.owned ? ' is-done' : '') + '" style="width:' + wish.pct + '%"></div>' +
      '  </div>' +
      '  <div class="sl-wish-prog' + (wish.reached || wish.owned ? ' is-done' : '') + '">' +
      '    <span>' + (wish.reached ? '🎉 ' : '') + escHtml(wish.progressText) + '</span>' +
      '    <div class="sl-btn-row">' +
      '      <button type="button" class="sl-btn" data-wish-toggle="1">' + (_pickerOpen ? 'Hide Picks' : 'Change Wish') + '</button>' +
      '      <button type="button" class="sl-btn" data-wish-clear="1">Clear</button>' +
      '    </div>' +
      '  </div>' +
      (_pickerOpen ? pickerHtml : '') +
      '</section>';
  }

  function renderTodayBody(summary, player) {
    var db = summary.dailyBonus;
    var wk = summary.weeklyExplorer;

    var dailyPill = db.claimed
      ? '<span class="sl-tag sl-tag-ok">✓ Earned Today</span>'
      : db.ready
        ? '<span class="sl-tag sl-tag-gold">Ready! ' + escHtml(db.bonusText) + '</span>'
        : '<span class="sl-tag">' + escHtml(db.bonusText) + '</span>';

    var dailyAction = db.ready
      ? '<div class="sl-btn-row"><button type="button" class="sl-btn sl-btn-green" data-claim-daily="1">✨ Claim ' + escHtml(db.bonusText) + '</button></div>'
      : '';

    var weekDots = "";
    for (var i = 0; i < wk.targetDays; i++) {
      var lit = i < wk.activeDays;
      weekDots += '<span class="sl-dot' + (lit ? ' is-lit' : '') + '">' +
        '<span aria-hidden="true">' + (lit ? '❄️' : '○') + '</span>' +
        '<span>Day ' + (i + 1) + '</span>' +
        '</span>';
    }
    var weekPill = wk.claimed
      ? '<span class="sl-tag sl-tag-ok">✓ Earned</span>'
      : wk.unlocked
        ? '<span class="sl-tag sl-tag-gold">Unlocked! ' + escHtml(wk.bonusText) + '</span>'
        : '<span class="sl-tag">' + wk.activeDays + ' / ' + wk.targetDays + ' days</span>';
    var weekAction = wk.unlocked && !wk.claimed
      ? '<div class="sl-btn-row"><button type="button" class="sl-btn sl-btn-green" data-claim-weekly="1">🧭 Claim ' + escHtml(wk.bonusText) + '</button></div>'
      : '';

    var gamesNote = summary.gamesToday === 0
      ? "Ready for your first snowy mini-game!"
      : summary.gamesToday === 1
        ? "1 cozy mini-game played today!"
        : summary.gamesToday + " mini-games played today!";

    return '<div class="sl-metrics">' +
      '  <div class="sl-metric">' +
      '    <span class="sl-metric-ic" aria-hidden="true">🎮</span>' +
      '    <div>' +
      '      <p class="sl-metric-val">' + summary.gamesToday + (summary.gamesToday === 1 ? ' Game' : ' Games') + '</p>' +
      '      <p class="sl-metric-lbl">' + escHtml(gamesNote) + '</p>' +
      '    </div>' +
      '  </div>' +
      '  <div class="sl-metric">' +
      '    <span class="sl-metric-ic" aria-hidden="true">🪙</span>' +
      '    <div>' +
      '      <p class="sl-metric-val">' + escHtml(summary.coinsTodayText) + ' today</p>' +
      '      <p class="sl-metric-lbl">Wallet total: ' + escHtml(summary.walletText) + '</p>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      '<div class="sl-grid sl-bonus-grid">' +
      '  <section class="sl-panel' + (db.claimed || db.ready ? ' sl-panel-warm' : '') + '" aria-label="Daily First-Game Bonus">' +
      '    <h3><span>✨ ' + escHtml(db.headline) + '</span>' + dailyPill + '</h3>' +
      '    <p class="sl-note">' + escHtml(db.detail) + '</p>' +
      dailyAction +
      '  </section>' +
      '  <section class="sl-panel' + (wk.unlocked || wk.claimed ? ' sl-panel-ready' : '') + '" aria-label="Weekly Explorer Bonus">' +
      '    <h3><span>🧭 ' + escHtml(wk.headline) + '</span>' + weekPill + '</h3>' +
      '    <p class="sl-note">' + escHtml(wk.detail) + '</p>' +
      '    <div class="sl-week-dots" aria-label="' + wk.activeDays + ' of ' + wk.targetDays + ' active days this week">' + weekDots + '</div>' +
      weekAction +
      '  </section>' +
      renderWishSection(summary.savingFor, player) +
      '</div>';
  }

  function renderWrapUpBody(wrap, player) {
    var founderHtml = wrap.founder
      ? '<section class="sl-founder-card" aria-label="Founding Snow Friends Keepsake Badge">' +
        GOLDEN_SNOWFLAKE_SVG +
        '  <div>' +
        '    <h4>Founding Snow Friend · Golden Snowflake Emblem</h4>' +
        '    <p>Early Winter Pioneer — thank you for playing in our very first Snow Day season!</p>' +
        '  </div>' +
        '</section>'
      : '';

    var stampsHtml;
    if (wrap.stamps.cards && wrap.stamps.cards.length > 0) {
      stampsHtml = '<div class="sl-stamps-row">' + wrap.stamps.cards.map(function (c) {
        return '<article class="sl-stamp' + (c.stamped ? ' is-stamped' : '') + '">' +
          '  <div class="sl-stamp-top"><span aria-hidden="true">' + escHtml(c.icon) + '</span><span>' + (c.stamped ? '★ Stamped' : 'Anytime') + '</span></div>' +
          '  <p class="sl-stamp-title">' + escHtml(c.title) + '</p>' +
          '</article>';
      }).join("") + '</div>';
    } else {
      stampsHtml = '<p class="sl-note">Your keepsake postcard stamps stay safely collected in your album!</p>';
    }

    var wishNote = wrap.savingFor
      ? '<section class="sl-panel sl-panel-wide' + (wrap.savingFor.reached ? ' sl-panel-ready' : '') + '" aria-label="Saving For summary">' +
        '  <h3><span>🎯 Saving For: ' + escHtml(wrap.savingFor.icon) + ' ' + escHtml(wrap.savingFor.name) + '</span><span class="sl-tag' + (wrap.savingFor.reached ? ' sl-tag-ok' : '') + '">' + escHtml(wrap.savingFor.statusLabel) + '</span></h3>' +
        '  <p class="sl-note">' + escHtml(wrap.savingFor.progressText) + '</p>' +
        '</section>'
      : '';

    return '<div class="sl-wrap-hero">' +
      '  <div>' +
      '    <h3>🌟 ' + escHtml(wrap.headline) + '</h3>' +
      '    <p>' + escHtml(wrap.playerName) + ' — ' + escHtml(wrap.praise) + '</p>' +
      '  </div>' +
      '  <span class="sl-tag sl-tag-ok">✓ Safely Saved</span>' +
      '</div>' +
      founderHtml +
      '<div class="sl-metrics">' +
      '  <div class="sl-metric">' +
      '    <span class="sl-metric-ic" aria-hidden="true">🎮</span>' +
      '    <div>' +
      '      <p class="sl-metric-val">' + wrap.gamesToday + (wrap.gamesToday === 1 ? ' Game' : ' Games') + ' Played</p>' +
      '      <p class="sl-metric-lbl">' + wrap.weeklyExplorer.activeDays + ' active ' + (wrap.weeklyExplorer.activeDays === 1 ? 'day' : 'days') + ' this week</p>' +
      '    </div>' +
      '  </div>' +
      '  <div class="sl-metric">' +
      '    <span class="sl-metric-ic" aria-hidden="true">🪙</span>' +
      '    <div>' +
      '      <p class="sl-metric-val">' + escHtml(wrap.coinsTodayText) + ' Earned</p>' +
      '      <p class="sl-metric-lbl">Wallet: ' + escHtml(wrap.walletText) + '</p>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      '<section class="sl-panel sl-panel-wide" aria-label="Keepsake Postcard Stamps">' +
      '  <h3><span>📮 Keepsake Stamps</span><span class="sl-tag">' + wrap.stamps.todayStamped + ' / ' + wrap.stamps.todayTotal + ' today · ' + wrap.stamps.totalStamps + ' total</span></h3>' +
      stampsHtml +
      '</section>' +
      wishNote;
  }

  function bindBodyControls(bodyEl, player) {
    if (!bodyEl || typeof bodyEl.querySelectorAll !== "function") return;
    var claimDaily = bodyEl.querySelectorAll("[data-claim-daily]");
    for (var i = 0; i < claimDaily.length; i++) {
      claimDaily[i].onclick = function () {
        SL.claimDailyFirstGameBonus(player, {
          day: _openOpts && _openOpts.day,
          awardCoins: true
        });
      };
    }
    var claimWeekly = bodyEl.querySelectorAll("[data-claim-weekly]");
    for (var j = 0; j < claimWeekly.length; j++) {
      claimWeekly[j].onclick = function () {
        SL.claimWeeklyExplorerBonus(player, {
          day: _openOpts && _openOpts.day,
          awardCoins: true
        });
      };
    }
    var toggleBtns = bodyEl.querySelectorAll("[data-wish-toggle]");
    for (var k = 0; k < toggleBtns.length; k++) {
      toggleBtns[k].onclick = function () {
        playTap();
        _pickerOpen = !_pickerOpen;
        renderModal();
      };
    }
    var clearBtns = bodyEl.querySelectorAll("[data-wish-clear]");
    for (var m = 0; m < clearBtns.length; m++) {
      clearBtns[m].onclick = function () {
        playTap();
        SL.clearSavingFor(player);
      };
    }
    var pickBtns = bodyEl.querySelectorAll("[data-wish-pick]");
    for (var n = 0; n < pickBtns.length; n++) {
      pickBtns[n].onclick = function () {
        playTap();
        var id = this.getAttribute("data-wish-pick");
        if (id) SL.setSavingFor(id, player);
      };
    }
  }

  function renderModal() {
    var sec = ensureModalDom();
    if (!sec) return;
    var isWrap = _activeTab === "wrapup";
    var player = resolvePlayer(_openOpts);
    var summary = isWrap ? SL.getWrapUpSummary(_openOpts) : SL.getTodaySummary(_openOpts);

    var calmCls = (isCalm() || isReducedMotion()) ? "screen dim is-calm" : "screen dim";
    sec.className = calmCls;

    var headIc = doc.getElementById("slHeadIcon");
    var titleEl = doc.getElementById("slTitle");
    var subEl = doc.getElementById("slSub");
    var founderPill = doc.getElementById("slFounderPill");
    var tabToday = doc.getElementById("slTabToday");
    var tabWrap = doc.getElementById("slTabWrap");
    var bodyEl = doc.getElementById("slBody");
    var doneBtn = doc.getElementById("slDoneBtn");

    if (headIc) headIc.textContent = isWrap ? "🌟" : "❄️";
    if (titleEl) titleEl.textContent = isWrap ? "Proud Snow Day Wrap-Up" : "Today’s Snow Day";
    if (subEl) {
      subEl.textContent = isWrap
        ? "Celebrating your snowy adventures, keepsake stamps & progress"
        : "Calm daily progress, gentle goals & Winter Lodge wish tracker";
    }
    if (founderPill) founderPill.hidden = !summary.founder;
    if (tabToday) tabToday.setAttribute("aria-selected", String(!isWrap));
    if (tabWrap) tabWrap.setAttribute("aria-selected", String(isWrap));
    if (doneBtn) doneBtn.textContent = isWrap ? "See You Next Snow Day!" : "Keep Exploring";

    if (bodyEl) {
      bodyEl.innerHTML = isWrap ? renderWrapUpBody(summary, player) : renderTodayBody(summary, player);
      bindBodyControls(bodyEl, player);
    }
  }

  function wireUiCloseOnce() {
    if (_uiBound) return;
    if (SD.UI && typeof SD.UI.hideAll === "function" && !SD.UI.hideAll._sessionLoopWrapped) {
      _uiBound = true;
      var origHideAll = SD.UI.hideAll;
      var wrappedHideAll = function () {
        SL.close();
        return origHideAll.apply(this, arguments);
      };
      wrappedHideAll._sessionLoopWrapped = true;
      SD.UI.hideAll = wrappedHideAll;
    }
  }

  function openDialog(tab, opts) {
    wireUiCloseOnce();
    var sec = ensureModalDom();
    if (!sec) return false;
    _openOpts = isPlainObj(opts) ? opts : null;
    _activeTab = tab === "wrapup" ? "wrapup" : "today";
    _pickerOpen = false;

    if (SD.WinterPlaces && typeof SD.WinterPlaces.close === "function") {
      try { SD.WinterPlaces.close(); } catch (e) {}
    }
    if (SD.KeepsakeBooks && typeof SD.KeepsakeBooks.close === "function") {
      try { SD.KeepsakeBooks.close(); } catch (e) {}
    }
    if (SD.ComfortPanel && typeof SD.ComfortPanel.close === "function") {
      try { SD.ComfortPanel.close(); } catch (e) {}
    }
    if (SD.AAAUI) {
      if (typeof SD.AAAUI.closeEmotes === "function") SD.AAAUI.closeEmotes();
      if (typeof SD.AAAUI.closeJournal === "function") SD.AAAUI.closeJournal();
      if (typeof SD.AAAUI.closePostcard === "function") SD.AAAUI.closePostcard();
    }

    _prevFocus = (_openOpts && _openOpts.trigger) || (doc && doc.activeElement) || null;
    _modalOpen = true;
    renderModal();
    sec.hidden = false;
    playTap();

    if (!_keyHandler && global.addEventListener) {
      _keyHandler = function (e) {
        if (!_modalOpen || !e) return;
        if (e.key === "Escape") {
          e.preventDefault();
          SL.close();
        }
      };
      global.addEventListener("keydown", _keyHandler, true);
    }

    var closeBtn = doc.getElementById("slCloseBtn");
    if (closeBtn && typeof closeBtn.focus === "function") {
      try { closeBtn.focus(); } catch (e) {}
    }

    announce(_activeTab === "wrapup" ? "Proud Snow Day Wrap-Up opened." : "Today’s Snow Day card opened.");
    return true;
  }

  /** Open the Today Card dialog (W-10, G-08, G-12, W-17). */
  SL.openToday = function (opts) {
    return openDialog("today", opts);
  };

  /** Open the Proud Wrap-Up Card dialog (W-11, G-25, W-17). */
  SL.openWrapUp = function (opts) {
    return openDialog("wrapup", opts);
  };

  /** Close the Session Loop dialog cleanly and restore focus. */
  SL.close = function () {
    if (!_modalOpen) return false;
    _modalOpen = false;
    _pickerOpen = false;
    if (_modalEl) _modalEl.hidden = true;
    if (_keyHandler && global.removeEventListener) {
      global.removeEventListener("keydown", _keyHandler, true);
      _keyHandler = null;
    }
    var prev = _prevFocus;
    _prevFocus = null;
    if (prev && typeof prev.focus === "function") {
      try { prev.focus(); } catch (e) {}
    }
    return true;
  };

  SL.isOpen = function () {
    return _modalOpen;
  };

  SL.activeTab = function () {
    return _activeTab;
  };
})(typeof window !== "undefined" ? window : globalThis);
