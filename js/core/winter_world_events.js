/* Snow Day core: Snowball Meadow (M-35), 20 Daily Little Finds (W-27, D74),
 * Seasonal Events Calendar (W-31), and Winter World Events Hub Modal.
 *
 * Classic script (IIFE on window.SD, iOS 15.4-compatible, zero bundler/ESM).
 * Strictly inert visually on pilot "/" (zero DOM/HUD mutations until ?kit=1 or opened).
 * Rules upheld strictly:
 *   - Snowball Meadow: roped patch beside Village Square / Snowball Arena, optional <= 2 draw calls
 *     under ?kit=1 with clean teardown on Town.exit, 1.2s cooldown, 3s snow-hat on hit,
 *     3 hits in 10s -> 10s sparkle shield, zero effect outside rope, respects mute/freeze & class switch,
 *     zero coins, zero scores, zero knock-back.
 *   - 20 Daily Little Finds: 20 deterministic wheelchair-accessible spots across all 3 town layouts,
 *     3 chosen deterministically per local YYYY-MM-DD so any 30-day window covers all 20 spots,
 *     < 20u proximity helper, idempotent per-player localStorage persistence (NEVER mutates save.js),
 *     guarded SD.Captions.show("goldenFlake", ...), explorer stamp at 3/3.
 *   - Seasonal Events Calendar: 5 complete winter events, deterministic date windows + test-date override,
 *     zero countdown clocks, teacher toggle/manual-start override, respects santaVisits === false.
 *   - Hub Modal: role="dialog", aria-modal="true", >= 44px hit targets, Escape restores focus,
 *     reduceMotion/calmMode safe, zero free text, zero chat, zero visible grade/level labels (D60).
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

  function isKitEnabled() {
    return !!(SD.Kit && SD.Kit.enabled);
  }

  function isCalmMode() {
    var sv = SD.save && SD.save.settings;
    if (sv && sv.calmMode) return true;
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function isReducedMotion() {
    if (SD.E && SD.E.reduceMotion) return true;
    var sv = SD.save && SD.save.settings;
    if (sv && sv.reduceMotion) return true;
    try {
      if (global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) {}
    return false;
  }

  function playTap() {
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") {
      try { SD.A.sfx.tap(); } catch (e) {}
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
        var y = parseInt(m[1], 10);
        var mo = parseInt(m[2], 10);
        var da = parseInt(m[3], 10);
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
          return { year: y, month: mo, day: da, key: m[1] + "-" + m[2] + "-" + m[3] };
        }
      }
    }
    if (input instanceof Date && !isNaN(input.getTime())) {
      var k = formatLocalDayKey(input);
      return { year: input.getFullYear(), month: input.getMonth() + 1, day: input.getDate(), key: k };
    }
    if (SD.save && typeof SD.save.dayKey === "function") {
      try {
        var sk = SD.save.dayKey();
        if (typeof sk === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sk)) {
          return parseDayKey(sk);
        }
      } catch (e) {}
    }
    var now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
      key: formatLocalDayKey(now)
    };
  }

  function normalizeLayoutIdx(idx) {
    var n = Number(idx);
    if (!isFinite(n)) {
      if (SD.Town && SD.Town.test && typeof SD.Town.test.state === "function") {
        try {
          var st = SD.Town.test.state();
          if (st && typeof st.layoutIdx === "number") n = st.layoutIdx;
        } catch (e) {}
      }
      if (!isFinite(n)) n = 0;
    }
    var k = Math.floor(n);
    return ((k % 3) + 3) % 3;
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

  /* =========================================================================
   * 1) SD.SnowballMeadow (M-35)
   *    Roped-off casual snowball patch beside Village Square / Snowball Arena.
   * ========================================================================= */
  var MEADOW_BOUNDS = Object.freeze({
    x0: -33.5,
    x1: -18.5,
    z0: 14.5,
    z1: 27.5,
    cx: -26.0,
    cz: 21.0,
    halfW: 7.5,
    halfD: 6.5,
    label: "Snowball Meadow"
  });

  var THROW_COOLDOWN_MS = 1200;
  var SNOW_HAT_MS = 3000;
  var SHIELD_WINDOW_MS = 10000;
  var SHIELD_HITS_THRESHOLD = 3;
  var SHIELD_DURATION_MS = 10000;

  var _meadowMembers = Object.create(null);
  var _meadowPlayers = Object.create(null);
  var _meadowMounted = [];
  var _meadowLastRoot = null;
  var _meadowStats = { drawCalls: 0, mounted: 0, teardowns: 0, throws: 0, hits: 0, shields: 0 };

  function extractPos(posOrX, maybeZ) {
    if (posOrX == null) return null;
    if (typeof posOrX === "number" && typeof maybeZ === "number") {
      if (!isFinite(posOrX) || !isFinite(maybeZ)) return null;
      return { x: posOrX, z: maybeZ };
    }
    if (Array.isArray(posOrX) && posOrX.length >= 2) {
      var ax = Number(posOrX[0]);
      var az = Number(posOrX[1]);
      if (!isFinite(ax) || !isFinite(az)) return null;
      return { x: ax, z: az };
    }
    if (typeof posOrX === "object" && typeof posOrX.x === "number" && typeof posOrX.z === "number") {
      if (!isFinite(posOrX.x) || !isFinite(posOrX.z)) return null;
      return { x: posOrX.x, z: posOrX.z };
    }
    return null;
  }

  function meadowPlayerRec(playerId) {
    var id = String(playerId || "local");
    if (!_meadowPlayers[id]) {
      _meadowPlayers[id] = {
        id: id,
        lastThrowMs: -1e12,
        snowHatUntilMs: 0,
        shieldUntilMs: 0,
        recentHits: []
      };
    }
    return _meadowPlayers[id];
  }

  function meadowIsInside(posOrX, maybeZ) {
    var p = extractPos(posOrX, maybeZ);
    if (!p) return false;
    return p.x >= MEADOW_BOUNDS.x0 && p.x <= MEADOW_BOUNDS.x1 &&
      p.z >= MEADOW_BOUNDS.z0 && p.z <= MEADOW_BOUNDS.z1;
  }

  function meadowIsEnabled(opts) {
    var o = opts || {};
    if (typeof o.snowballMeadowEnabled === "boolean") return o.snowballMeadowEnabled;
    if (o.settings && typeof o.settings.snowballMeadowEnabled === "boolean") return o.settings.snowballMeadowEnabled;
    var sv = SD.save && SD.save.settings;
    if (sv && typeof sv.snowballMeadowEnabled === "boolean") return sv.snowballMeadowEnabled;
    return true;
  }

  function meadowIsModerated(opts) {
    var o = opts || {};
    if (o.frozen === true || o.classFrozen === true) return { blocked: true, reason: "frozen" };
    if (o.muted === true || o.playerMuted === true) return { blocked: true, reason: "muted" };
    if (o.settings && o.settings.frozen === true) return { blocked: true, reason: "frozen" };
    if (o.settings && o.settings.muted === true) return { blocked: true, reason: "muted" };
    var sv = SD.save && SD.save.settings;
    if (sv && (sv.frozen === true || sv.classFreeze === true)) return { blocked: true, reason: "frozen" };
    if (sv && sv.muted === true) return { blocked: true, reason: "muted" };
    if (SD.Live) {
      if (SD.Live.frozen === true || (typeof SD.Live.isFrozen === "function" && SD.Live.isFrozen())) {
        return { blocked: true, reason: "frozen" };
      }
      if (SD.Live.muted === true || (typeof SD.Live.isMuted === "function" && SD.Live.isMuted())) {
        return { blocked: true, reason: "muted" };
      }
    }
    return { blocked: false, reason: "" };
  }

  function meadowUpdatePosition(playerId, pos, opts) {
    var id = String(playerId || "local");
    var wasIn = !!_meadowMembers[id];
    var inside = meadowIsEnabled(opts) && meadowIsInside(pos);
    var joined = !wasIn && inside;
    var left = wasIn && !inside;
    if (inside) {
      _meadowMembers[id] = true;
    } else {
      delete _meadowMembers[id];
    }
    return {
      playerId: id,
      inMeadow: inside,
      joined: joined,
      left: left,
      event: joined ? "joined" : (left ? "left" : (inside ? "inside" : "outside"))
    };
  }

  function meadowCanThrow(pos, opts) {
    var o = opts || {};
    if (!meadowIsEnabled(o)) return false;
    if (meadowIsModerated(o).blocked) return false;
    if (!meadowIsInside(pos)) return false;
    if (o.ignoreCooldown === true) return true;
    var now = typeof o.now === "number" ? o.now : Date.now();
    var rec = meadowPlayerRec(o.playerId || "local");
    return (now - rec.lastThrowMs) >= THROW_COOLDOWN_MS;
  }

  function meadowThrow(throwerId, fromPos, targetPos, opts) {
    var o = opts || {};
    var id = String(throwerId || o.playerId || "local");
    var now = typeof o.now === "number" ? o.now : Date.now();

    if (!meadowIsEnabled(o)) {
      return { ok: false, reason: "disabled", coins: 0, score: 0, knockback: 0 };
    }
    var mod = meadowIsModerated(o);
    if (mod.blocked) {
      return { ok: false, reason: mod.reason, coins: 0, score: 0, knockback: 0 };
    }
    if (!meadowIsInside(fromPos)) {
      return { ok: false, reason: "outside_rope", coins: 0, score: 0, knockback: 0 };
    }
    var rec = meadowPlayerRec(id);
    var elapsed = now - rec.lastThrowMs;
    if (elapsed < THROW_COOLDOWN_MS) {
      return {
        ok: false,
        reason: "cooldown",
        remainingMs: THROW_COOLDOWN_MS - elapsed,
        coins: 0,
        score: 0,
        knockback: 0
      };
    }

    // Walking in joins automatically
    _meadowMembers[id] = true;

    // Snowballs never affect players standing outside the rope
    if (targetPos != null && !meadowIsInside(targetPos)) {
      return { ok: false, reason: "target_outside_rope", coins: 0, score: 0, knockback: 0 };
    }

    rec.lastThrowMs = now;
    _meadowStats.throws++;

    if (SD.A && SD.A.sfx && typeof SD.A.sfx.pop === "function") {
      try { SD.A.sfx.pop(); } catch (e) {}
    }

    return {
      ok: true,
      throwerId: id,
      effect: "snow_puff",
      sound: "giggle",
      cooldownMs: THROW_COOLDOWN_MS,
      calmVisual: isCalmMode() || isReducedMotion(),
      coins: 0,
      score: 0,
      knockback: 0
    };
  }

  function meadowApplyHit(targetId, targetPos, opts) {
    var o = opts || {};
    var id = String(targetId || "local");
    var now = typeof o.now === "number" ? o.now : Date.now();

    if (!meadowIsEnabled(o)) {
      return { ok: false, blocked: false, reason: "disabled", coins: 0, score: 0, knockback: 0 };
    }
    var mod = meadowIsModerated(o);
    if (mod.blocked) {
      return { ok: false, blocked: false, reason: mod.reason, coins: 0, score: 0, knockback: 0 };
    }
    if (!meadowIsInside(targetPos)) {
      return { ok: false, blocked: false, reason: "outside_rope", coins: 0, score: 0, knockback: 0 };
    }

    var rec = meadowPlayerRec(id);
    if (now < rec.shieldUntilMs) {
      return {
        ok: false,
        blocked: true,
        reason: "sparkle_shield",
        shieldRemainingMs: rec.shieldUntilMs - now,
        snowHat: now < rec.snowHatUntilMs,
        coins: 0,
        score: 0,
        knockback: 0
      };
    }

    // Prune rolling 10s hit window
    var kept = [];
    for (var i = 0; i < rec.recentHits.length; i++) {
      if (now - rec.recentHits[i] <= SHIELD_WINDOW_MS) kept.push(rec.recentHits[i]);
    }
    kept.push(now);
    rec.recentHits = kept;

    // Soft snow-puff + giggle + 3s snow-hat state
    rec.snowHatUntilMs = now + SNOW_HAT_MS;
    _meadowStats.hits++;

    var shieldGranted = false;
    if (rec.recentHits.length >= SHIELD_HITS_THRESHOLD) {
      rec.shieldUntilMs = now + SHIELD_DURATION_MS;
      rec.recentHits = [];
      shieldGranted = true;
      _meadowStats.shields++;
    }

    if (SD.A && SD.A.sfx) {
      try {
        if (typeof SD.A.sfx.giggle === "function") SD.A.sfx.giggle();
        else if (typeof SD.A.sfx.pop === "function") SD.A.sfx.pop();
      } catch (e) {}
    }

    return {
      ok: true,
      targetId: id,
      effect: "snow_puff",
      sound: "giggle",
      snowHat: true,
      snowHatDurationMs: SNOW_HAT_MS,
      snowHatUntilMs: rec.snowHatUntilMs,
      shieldGranted: shieldGranted,
      shieldDurationMs: shieldGranted ? SHIELD_DURATION_MS : 0,
      shieldUntilMs: rec.shieldUntilMs,
      recentHitsCount: rec.recentHits.length,
      coins: 0,
      score: 0,
      knockback: 0
    };
  }

  function meadowGetPlayerState(playerId, nowMs) {
    var id = String(playerId || "local");
    var now = typeof nowMs === "number" ? nowMs : Date.now();
    var rec = _meadowPlayers[id];
    var hatRem = rec && rec.snowHatUntilMs > now ? (rec.snowHatUntilMs - now) : 0;
    var shieldRem = rec && rec.shieldUntilMs > now ? (rec.shieldUntilMs - now) : 0;
    var cdRem = rec && (now - rec.lastThrowMs) < THROW_COOLDOWN_MS ? (THROW_COOLDOWN_MS - (now - rec.lastThrowMs)) : 0;
    var recentCount = 0;
    if (rec && rec.recentHits) {
      for (var i = 0; i < rec.recentHits.length; i++) {
        if (now - rec.recentHits[i] <= SHIELD_WINDOW_MS) recentCount++;
      }
    }
    return {
      playerId: id,
      inMeadow: !!_meadowMembers[id],
      hasSnowHat: hatRem > 0,
      snowHatRemainingMs: hatRem,
      hasSparkleShield: shieldRem > 0,
      shieldRemainingMs: shieldRem,
      cooldownRemainingMs: cdRem,
      recentHitsCount: recentCount,
      coins: 0,
      score: 0,
      knockback: 0
    };
  }

  function meadowReset() {
    _meadowMembers = Object.create(null);
    _meadowPlayers = Object.create(null);
  }

  /* Optional <= 2 draw calls under ?kit=1 with clean teardown on Town.exit. */
  function buildMergedPostsAndRopeMesh(T) {
    var b = MEADOW_BOUNDS;
    var positions = [];
    var normals = [];

    function pushBox(cx, cy, cz, w, h, d) {
      var hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      var x0 = cx - hw, x1 = cx + hw;
      var y0 = cy - hh, y1 = cy + hh;
      var z0 = cz - hd, z1 = cz + hd;
      var faces = [
        { n: [0, 0, 1], v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
        { n: [0, 0, -1], v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
        { n: [1, 0, 0], v: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] },
        { n: [-1, 0, 0], v: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] },
        { n: [0, 1, 0], v: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] }
      ];
      for (var f = 0; f < faces.length; f++) {
        var fc = faces[f];
        var v = fc.v;
        var n = fc.n;
        var tris = [v[0], v[1], v[2], v[0], v[2], v[3]];
        for (var t = 0; t < tris.length; t++) {
          positions.push(tris[t][0], tris[t][1], tris[t][2]);
          normals.push(n[0], n[1], n[2]);
        }
      }
    }

    // Perimeter wooden posts (leaving a wide friendly north entrance facing Village Square)
    var posts = [
      [b.x0, b.z0], [b.x0 + 4.5, b.z0], [b.x1 - 4.5, b.z0], [b.x1, b.z0],
      [b.x1, b.cz], [b.x1, b.z1], [b.cx, b.z1], [b.x0, b.z1], [b.x0, b.cz]
    ];
    for (var i = 0; i < posts.length; i++) {
      pushBox(posts[i][0], 0.55, posts[i][1], 0.24, 1.1, 0.24);
    }

    // Rope rails connecting posts along all sides (with inviting north entry gap)
    pushBox((b.x0 + b.x0 + 4.5) * 0.5, 0.82, b.z0, 4.5, 0.11, 0.11);
    pushBox((b.x1 - 4.5 + b.x1) * 0.5, 0.82, b.z0, 4.5, 0.11, 0.11);
    pushBox(b.cx, 0.82, b.z1, b.x1 - b.x0, 0.11, 0.11);
    pushBox(b.x0, 0.82, b.cz, 0.11, 0.11, b.z1 - b.z0);
    pushBox(b.x1, 0.82, b.cz, 0.11, 0.11, b.z1 - b.z0);

    var geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    var mat = new T.MeshLambertMaterial({ color: 0xc8553d });
    var mesh = new T.Mesh(geo, mat);
    mesh.name = "sd_meadow_rope_perimeter";
    mesh.frustumCulled = false;
    mesh.userData = { snowballMeadow: true, geo: geo, mat: mat };
    return mesh;
  }

  function buildMeadowSnowPatchMesh(T) {
    var b = MEADOW_BOUNDS;
    var geo = new T.PlaneGeometry(b.halfW * 2 - 0.6, b.halfD * 2 - 0.6);
    if (typeof geo.rotateX === "function") geo.rotateX(-Math.PI * 0.5);
    var mat = new T.MeshBasicMaterial({
      color: 0xdff1ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    var mesh = new T.Mesh(geo, mat);
    mesh.name = "sd_meadow_snow_patch";
    if (mesh.position && typeof mesh.position.set === "function") {
      mesh.position.set(b.cx, 0.04, b.cz);
    }
    mesh.frustumCulled = false;
    mesh.userData = { snowballMeadow: true, geo: geo, mat: mat };
    return mesh;
  }

  function meadowTeardown(sceneGroup) {
    var kept = [];
    for (var i = 0; i < _meadowMounted.length; i++) {
      var rec = _meadowMounted[i];
      if (!sceneGroup || rec.root === sceneGroup) {
        if (rec.mesh && rec.mesh.parent && typeof rec.mesh.parent.remove === "function") {
          rec.mesh.parent.remove(rec.mesh);
        }
        if (rec.geo && typeof rec.geo.dispose === "function") {
          try { rec.geo.dispose(); } catch (e) {}
        }
        if (rec.mat && typeof rec.mat.dispose === "function") {
          try { rec.mat.dispose(); } catch (e) {}
        }
      } else {
        kept.push(rec);
      }
    }
    _meadowMounted = kept;
    _meadowStats.mounted = _meadowMounted.length;
    _meadowStats.drawCalls = _meadowMounted.length;
    _meadowStats.teardowns++;
    meadowReset();
    return true;
  }

  function meadowMountInTown(sceneGroup, opts) {
    if (!isKitEnabled() || !sceneGroup || !global.THREE) return false;
    meadowTeardown(sceneGroup);
    if (!meadowIsEnabled(opts)) return false;

    _meadowLastRoot = sceneGroup;
    var T = global.THREE;
    // Strictly <= 2 draw calls total: 1 merged posts+rope mesh + 1 snow-play patch mesh
    if (typeof T.BufferGeometry === "function" && typeof T.Float32BufferAttribute === "function" && typeof T.Mesh === "function") {
      var m1 = buildMergedPostsAndRopeMesh(T);
      if (m1 && typeof sceneGroup.add === "function") {
        sceneGroup.add(m1);
        _meadowMounted.push({ root: sceneGroup, mesh: m1, geo: m1.userData.geo, mat: m1.userData.mat });
      }
    }
    if (typeof T.PlaneGeometry === "function" && typeof T.Mesh === "function") {
      var m2 = buildMeadowSnowPatchMesh(T);
      if (m2 && typeof sceneGroup.add === "function") {
        sceneGroup.add(m2);
        _meadowMounted.push({ root: sceneGroup, mesh: m2, geo: m2.userData.geo, mat: m2.userData.mat });
      }
    }
    _meadowStats.mounted = _meadowMounted.length;
    _meadowStats.drawCalls = _meadowMounted.length;
    return _meadowMounted.length > 0;
  }

  var SnowballMeadow = {
    BOUNDS: MEADOW_BOUNDS,
    THROW_COOLDOWN_MS: THROW_COOLDOWN_MS,
    SNOW_HAT_MS: SNOW_HAT_MS,
    SHIELD_WINDOW_MS: SHIELD_WINDOW_MS,
    SHIELD_HITS_THRESHOLD: SHIELD_HITS_THRESHOLD,
    SHIELD_DURATION_MS: SHIELD_DURATION_MS,
    MAX_DRAW_CALLS: 2,
    isInside: meadowIsInside,
    isEnabled: meadowIsEnabled,
    isModerated: meadowIsModerated,
    canThrow: meadowCanThrow,
    updatePosition: meadowUpdatePosition,
    isParticipant: function (playerId) { return !!_meadowMembers[String(playerId || "local")]; },
    participants: function () { return Object.keys(_meadowMembers); },
    throwSnowball: meadowThrow,
    applyHit: meadowApplyHit,
    getPlayerState: meadowGetPlayerState,
    mountInTown: meadowMountInTown,
    teardown: meadowTeardown,
    reset: meadowReset,
    _stats: _meadowStats
  };

  /* =========================================================================
   * 2) SD.LittleFinds (W-27, D74)
   *    20 deterministic wheelchair-accessible spots across all 3 town layouts.
   *    3 active per local calendar day (YYYY-MM-DD), covering all 20 over 30 days.
   * ========================================================================= */
  var LITTLE_FIND_PROXIMITY = 20;
  var FINDS_PER_DAY = 3;
  var FINDS_STORAGE_PREFIX = "snowDay.littleFinds.v1:";
  var _findsMemStore = Object.create(null);

  /* 20 wheelchair-accessible ground-level spots (y = 0) with distinct coordinates across layouts 0, 1, 2. */
  var LITTLE_FIND_SPOTS = Object.freeze([
    Object.freeze({
      id: "lost_mitten",
      name: "Lost Mitten",
      icon: "🧤",
      hint: "Dropped softly along a cleared village walkway.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -12, z: -28, area: "Maple Crescent Walk" }),
        Object.freeze({ x: -16, z: -48, area: "Pine Loop Walk" }),
        Object.freeze({ x: -24, z: -38, area: "Aurora North Path" })
      ])
    }),
    Object.freeze({
      id: "bunny_tracks",
      name: "Bunny Tracks",
      icon: "🐾",
      hint: "Little powdery pawprints hopping beside the snow path.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 14, z: -26, area: "East Crescent Path" }),
        Object.freeze({ x: 20, z: -50, area: "Pine Green Edge" }),
        Object.freeze({ x: 24, z: -34, area: "Aurora Ridge Trail" })
      ])
    }),
    Object.freeze({
      id: "robins_feather",
      name: "Robin's Feather",
      icon: "🪶",
      hint: "A bright winter feather resting near the lantern posts.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -6, z: -14, area: "North Square Path" }),
        Object.freeze({ x: 6, z: -18, area: "Lantern Connector" }),
        Object.freeze({ x: -14, z: -18, area: "Birch Lantern Way" })
      ])
    }),
    Object.freeze({
      id: "pinecone_owl",
      name: "Pinecone Owl",
      icon: "🦉",
      hint: "A tiny crafted pinecone perched beside a smooth bench.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 10, z: -4, area: "Village Square East" }),
        Object.freeze({ x: -4, z: 12, area: "Village Square South" }),
        Object.freeze({ x: 12, z: 12, area: "Square Firepit Edge" })
      ])
    }),
    Object.freeze({
      id: "frost_acorn",
      name: "Frosty Acorn",
      icon: "🌰",
      hint: "Sparkling with frost along the wide lodge boardwalk.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -18, z: 2, area: "Winter Lodge Approach" }),
        Object.freeze({ x: -20, z: 8, area: "Lodge Lantern Turn" }),
        Object.freeze({ x: -14, z: 6, area: "West Square Walk" })
      ])
    }),
    Object.freeze({
      id: "jingle_button",
      name: "Jingle Button",
      icon: "🔔",
      hint: "A shiny brass coat button glinting on the wide square path.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 24, z: -2, area: "Cocoa Walkway" }),
        Object.freeze({ x: 26, z: 10, area: "South Cocoa Path" }),
        Object.freeze({ x: 22, z: -8, area: "East Square Curve" })
      ])
    }),
    Object.freeze({
      id: "ice_crystal",
      name: "Star Ice Crystal",
      icon: "❄️",
      hint: "A glistening star-shaped snowflake by the skating plaza.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -16, z: 34, area: "Skating Rink Plaza" }),
        Object.freeze({ x: -24, z: 36, area: "West Rink Walk" }),
        Object.freeze({ x: -10, z: 30, area: "Gazebo Walkway" })
      ])
    }),
    Object.freeze({
      id: "woolly_scarf",
      name: "Striped Scarf",
      icon: "🧣",
      hint: "Folded neatly on a low snowbank by the scenic curve.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -42, z: 12, area: "West Scenic Loop" }),
        Object.freeze({ x: -44, z: 22, area: "Snowball Trail Edge" }),
        Object.freeze({ x: -38, z: 4, area: "Studio Curve Walk" })
      ])
    }),
    Object.freeze({
      id: "cocoa_mug_charm",
      name: "Tiny Cocoa Mug",
      icon: "☕",
      hint: "A miniature clay mug charm near the warm cocoa trail.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 42, z: -4, area: "East Connector Walk" }),
        Object.freeze({ x: 48, z: 4, area: "Sunny Meadow Path" }),
        Object.freeze({ x: 38, z: -10, area: "East Lantern Trail" })
      ])
    }),
    Object.freeze({
      id: "cardinal_berry",
      name: "Winter Holly Berry",
      icon: "🫐",
      hint: "Bright winter berries resting beside the riverside trail.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 18, z: 24, area: "Riverbend Walk" }),
        Object.freeze({ x: 12, z: 26, area: "South Creek Path" }),
        Object.freeze({ x: 24, z: 22, area: "Bridge Approach" })
      ])
    }),
    Object.freeze({
      id: "snow_lantern",
      name: "Mini Snow Lantern",
      icon: "🏮",
      hint: "A glowing snow-globe lantern along the western clearing.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -60, z: -24, area: "West Birch Clearing" }),
        Object.freeze({ x: -66, z: -22, area: "West Pine Glade" }),
        Object.freeze({ x: -58, z: -28, area: "Aurora Arch Clearing" })
      ])
    }),
    Object.freeze({
      id: "maple_leaf_ice",
      name: "Frozen Maple Leaf",
      icon: "🍁",
      hint: "A golden autumn leaf preserved in clear winter ice.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 58, z: -16, area: "East Lantern Glade" }),
        Object.freeze({ x: 56, z: 12, area: "East Meadow Clearing" }),
        Object.freeze({ x: 56, z: 24, area: "Starlight Meadow" })
      ])
    }),
    Object.freeze({
      id: "wooden_top",
      name: "Painted Spinning Top",
      icon: "🪀",
      hint: "A cheerful painted wooden toy waiting by the craft lane.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -46, z: -14, area: "Studio North Lane" }),
        Object.freeze({ x: -42, z: -22, area: "Pine West Curve" }),
        Object.freeze({ x: -48, z: -20, area: "Craft Cabin Walk" })
      ])
    }),
    Object.freeze({
      id: "pebble_heart",
      name: "Heart-Shaped Pebble",
      icon: "🪨",
      hint: "A smooth river pebble shaped like a little heart.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 28, z: 28, area: "Footbridge Overlook" }),
        Object.freeze({ x: 32, z: 24, area: "Creekside Walk" }),
        Object.freeze({ x: 36, z: 20, area: "East Bridge Path" })
      ])
    }),
    Object.freeze({
      id: "gingerbread_button",
      name: "Sugar Star Cookie",
      icon: "🍪",
      hint: "A frosted star cookie tin left by the bakery path.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 72, z: 28, area: "Bakery Corner Path" }),
        Object.freeze({ x: 70, z: 20, area: "East Valley Walk" }),
        Object.freeze({ x: 74, z: 36, area: "Sweet Street Curve" })
      ])
    }),
    Object.freeze({
      id: "tiny_sled_charm",
      name: "Pocket Wooden Sled",
      icon: "🛷",
      hint: "A mini wooden sled charm parked near the sled hill road.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 76, z: -14, area: "Sled Road Curve" }),
        Object.freeze({ x: 78, z: -4, area: "East Valley Bend" }),
        Object.freeze({ x: 74, z: -20, area: "North Sled Trail" })
      ])
    }),
    Object.freeze({
      id: "sparkle_pine",
      name: "Silver Pine Sprig",
      icon: "🌲",
      hint: "A frosty evergreen sprig resting on the south path.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -34, z: 36, area: "South Riverbend" }),
        Object.freeze({ x: -40, z: 34, area: "Meadow South Edge" }),
        Object.freeze({ x: -28, z: 36, area: "Skating Trail West" })
      ])
    }),
    Object.freeze({
      id: "polar_marble",
      name: "Swirly Snow Marble",
      icon: "🔮",
      hint: "A glass marble with a tiny snowstorm swirl inside.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 2, z: 20, area: "South Square Trail" }),
        Object.freeze({ x: -4, z: 24, area: "Gazebo North Path" }),
        Object.freeze({ x: 6, z: 22, area: "Lantern Meadow Walk" })
      ])
    }),
    Object.freeze({
      id: "birch_scroll",
      name: "Birch Bark Scroll",
      icon: "📜",
      hint: "A rolled birch ribbon tied with cozy red yarn.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: -64, z: 38, area: "Southwest Lookout" }),
        Object.freeze({ x: -82, z: 42, area: "South Drift Clearing" }),
        Object.freeze({ x: -84, z: 32, area: "Whispering Pines" })
      ])
    }),
    Object.freeze({
      id: "golden_bell",
      name: "Little Sleigh Bell",
      icon: "✨",
      hint: "A cheerful golden bell resting by the village welcome path.",
      wheelchairAccessible: true,
      layouts: Object.freeze([
        Object.freeze({ x: 0, z: -20, area: "Square North Meadow" }),
        Object.freeze({ x: -2, z: -30, area: "Front Path Crossing" }),
        Object.freeze({ x: 8, z: -24, area: "Starlight Crossing" })
      ])
    })
  ]);

  var SPOT_BY_ID = Object.create(null);
  for (var _si = 0; _si < LITTLE_FIND_SPOTS.length; _si++) {
    SPOT_BY_ID[LITTLE_FIND_SPOTS[_si].id] = LITTLE_FIND_SPOTS[_si];
  }

  function dayNumberFromKey(dayKey) {
    var p = parseDayKey(dayKey);
    var epoch = Date.UTC(2020, 0, 1);
    var target = Date.UTC(p.year, p.month - 1, p.day);
    return Math.floor((target - epoch) / 86400000);
  }

  function mulberry32(seedVal) {
    var a = seedVal >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleCopy(arr, rand) {
    var out = arr.slice();
    for (var j = out.length - 1; j > 0; j--) {
      var k = Math.floor(rand() * (j + 1));
      var tmp = out[j];
      out[j] = out[k];
      out[k] = tmp;
    }
    return out;
  }

  function buildDeckBlock(blockIdx) {
    // Partition 20 spots into two disjoint 10-spot halves A=[0..9], B=[10..19].
    // Laying out [A[0..4], B[0..4], A[5..9], B[5..9]] guarantees:
    //  1) All 20 spots appear exactly once per block (so every 14/30-day window covers all 20).
    //  2) Tail of block b is strictly in B and head of block b+1 is strictly in A (A ∩ B = empty),
    //     so NO 3-slot daily window can ever duplicate a spot across a block boundary.
    var halfA = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    var halfB = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
    var seed = ((blockIdx * 2654435761) ^ 0x517cc1b7) >>> 0;
    var rand = mulberry32(seed);
    var a = shuffleCopy(halfA, rand);
    var b = shuffleCopy(halfB, rand);
    return a.slice(0, 5).concat(b.slice(0, 5), a.slice(5, 10), b.slice(5, 10));
  }

  function slotSpotIndex(slotIdx) {
    var n = LITTLE_FIND_SPOTS.length;
    var blockIdx = Math.floor(slotIdx / n);
    var offset = ((slotIdx % n) + n) % n;
    var block = buildDeckBlock(blockIdx);
    return block[offset];
  }

  function resolvePlayerId(player) {
    if (typeof player === "string" && player.trim()) return player.trim();
    if (player && typeof player === "object" && player.id) return String(player.id);
    if (SD.save && SD.save.player && SD.save.player.id) return String(SD.save.player.id);
    return "guest";
  }

  function loadFindsStore(playerId) {
    var key = FINDS_STORAGE_PREFIX + playerId;
    var raw = safeStorageGet(key);
    if (!raw && _findsMemStore[key]) raw = _findsMemStore[key];
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.days && typeof parsed.days === "object") {
          return parsed;
        }
      } catch (e) {}
    }
    return { v: 1, days: {}, stamps: 0 };
  }

  function saveFindsStore(playerId, data) {
    var key = FINDS_STORAGE_PREFIX + playerId;
    var json = JSON.stringify(data);
    _findsMemStore[key] = json;
    safeStorageSet(key, json);
  }

  function formatSpotForLayout(spot, layoutIdx, dayKey, collected) {
    var li = normalizeLayoutIdx(layoutIdx);
    var loc = spot.layouts[li];
    return {
      id: spot.id,
      name: spot.name,
      icon: spot.icon,
      hint: spot.hint,
      area: loc.area,
      x: loc.x,
      y: 0,
      z: loc.z,
      layoutIdx: li,
      dayKey: dayKey,
      wheelchairAccessible: true,
      collected: !!collected
    };
  }

  function getDailyFinds(dayKey, layoutIdx, player) {
    var parsed = parseDayKey(dayKey);
    var dayNum = dayNumberFromKey(parsed.key);
    var li = normalizeLayoutIdx(layoutIdx);
    var pid = resolvePlayerId(player);
    var store = loadFindsStore(pid);
    var dayRec = store.days[parsed.key];
    var foundList = dayRec && Array.isArray(dayRec.found) ? dayRec.found : [];

    var seen = Object.create(null);
    var out = [];
    var baseSlot = dayNum * FINDS_PER_DAY;
    for (var k = 0; k < FINDS_PER_DAY; k++) {
      var idx = slotSpotIndex(baseSlot + k);
      var spot = LITTLE_FIND_SPOTS[idx];
      if (!spot || seen[spot.id]) continue;
      seen[spot.id] = true;
      out.push(formatSpotForLayout(spot, li, parsed.key, foundList.indexOf(spot.id) >= 0));
    }
    return out;
  }

  function getAllSpots(layoutIdx) {
    var li = normalizeLayoutIdx(layoutIdx);
    var out = [];
    for (var i = 0; i < LITTLE_FIND_SPOTS.length; i++) {
      out.push(formatSpotForLayout(LITTLE_FIND_SPOTS[i], li, "", false));
    }
    return out;
  }

  function nearestActive(x, z, layoutIdx, dayKey, player) {
    var px = Number(x);
    var pz = Number(z);
    if (!isFinite(px) || !isFinite(pz)) return null;
    var active = getDailyFinds(dayKey, layoutIdx, player);
    var best = null;
    var bestDist = LITTLE_FIND_PROXIMITY;
    for (var i = 0; i < active.length; i++) {
      var s = active[i];
      var d = Math.hypot(px - s.x, pz - s.z);
      if (d < bestDist) {
        bestDist = d;
        best = Object.assign({}, s, { dist: Math.round(d * 100) / 100 });
      }
    }
    return best;
  }

  function getProgress(dayKey, player) {
    var parsed = parseDayKey(dayKey);
    var pid = resolvePlayerId(player);
    var store = loadFindsStore(pid);
    var dayRec = store.days[parsed.key] || { found: [], stamp: false };
    var foundIds = Array.isArray(dayRec.found) ? dayRec.found.slice() : [];
    var count = foundIds.length;
    var allFound = count >= FINDS_PER_DAY;
    return {
      playerId: pid,
      dayKey: parsed.key,
      foundIds: foundIds,
      count: count,
      total: FINDS_PER_DAY,
      allFound: allFound,
      stampEarned: !!dayRec.stamp || allFound,
      totalStamps: Number(store.stamps) || 0,
      cheer: allFound ? "Explorer Stamp earned! You spotted all 3 Little Finds today!" : ""
    };
  }

  function collectFind(findId, dayKey, player) {
    var id = String(findId || "");
    var parsed = parseDayKey(dayKey);
    var pid = resolvePlayerId(player);
    var active = getDailyFinds(parsed.key, 0, pid);
    var spot = null;
    for (var i = 0; i < active.length; i++) {
      if (active[i].id === id) {
        spot = active[i];
        break;
      }
    }

    var store = loadFindsStore(pid);
    if (!store.days[parsed.key]) {
      store.days[parsed.key] = { found: [], stamp: false };
    }
    var dayRec = store.days[parsed.key];
    if (!Array.isArray(dayRec.found)) dayRec.found = [];

    if (!spot) {
      return {
        ok: false,
        collected: false,
        alreadyCollected: false,
        reason: "not_active_today",
        id: id,
        dayKey: parsed.key,
        count: dayRec.found.length,
        total: FINDS_PER_DAY,
        allFound: dayRec.found.length >= FINDS_PER_DAY,
        stampEarned: false,
        totalStamps: Number(store.stamps) || 0
      };
    }

    if (dayRec.found.indexOf(id) >= 0) {
      return {
        ok: true,
        collected: false,
        alreadyCollected: true,
        id: id,
        spot: spot,
        dayKey: parsed.key,
        count: dayRec.found.length,
        total: FINDS_PER_DAY,
        allFound: dayRec.found.length >= FINDS_PER_DAY,
        stampEarned: false,
        totalStamps: Number(store.stamps) || 0,
        cheer: dayRec.found.length >= FINDS_PER_DAY ? "Explorer Stamp earned! You spotted all 3 Little Finds today!" : ""
      };
    }

    dayRec.found.push(id);
    var count = dayRec.found.length;
    var stampJustEarned = false;
    if (count >= FINDS_PER_DAY && !dayRec.stamp) {
      dayRec.stamp = true;
      store.stamps = (Number(store.stamps) || 0) + 1;
      stampJustEarned = true;
    }

    // Persist strictly to localStorage (NEVER mutates SD.save / save.js)
    saveFindsStore(pid, store);

    var captionText = stampJustEarned
      ? ("✨ Explorer Stamp! Found " + spot.name + " (3/3)!")
      : ("✨ Little Find spotted: " + spot.name + " (" + count + "/" + FINDS_PER_DAY + ")");

    if (SD.Captions && typeof SD.Captions.show === "function") {
      try {
        SD.Captions.show("goldenFlake", captionText);
      } catch (e) {}
    }

    if (SD.A && SD.A.sfx) {
      try {
        if (stampJustEarned && typeof SD.A.sfx.cheer === "function") SD.A.sfx.cheer();
        else if (typeof SD.A.sfx.chime === "function") SD.A.sfx.chime();
      } catch (e) {}
    }

    var cheer = stampJustEarned
      ? "Explorer Stamp earned! You spotted all 3 Little Finds today!"
      : ("Nice spotting! " + count + " of " + FINDS_PER_DAY + " Little Finds found today.");

    if (typeof _hubOpen !== "undefined" && _hubOpen) {
      renderHubModal();
    }

    return {
      ok: true,
      collected: true,
      alreadyCollected: false,
      id: id,
      spot: spot,
      dayKey: parsed.key,
      count: count,
      total: FINDS_PER_DAY,
      allFound: count >= FINDS_PER_DAY,
      stampEarned: stampJustEarned,
      totalStamps: Number(store.stamps) || 0,
      cheer: cheer
    };
  }

  function clearFindsStorage(player) {
    var pid = resolvePlayerId(player);
    var key = FINDS_STORAGE_PREFIX + pid;
    delete _findsMemStore[key];
    safeStorageRemove(key);
    return true;
  }

  var LittleFinds = {
    SPOTS: LITTLE_FIND_SPOTS,
    TOTAL_SPOTS: LITTLE_FIND_SPOTS.length,
    FINDS_PER_DAY: FINDS_PER_DAY,
    PROXIMITY_RADIUS: LITTLE_FIND_PROXIMITY,
    getAllSpots: getAllSpots,
    getDailyFinds: getDailyFinds,
    nearestActive: nearestActive,
    collect: collectFind,
    getProgress: getProgress,
    clearStorage: clearFindsStorage
  };

  /* =========================================================================
   * 3) SD.EventsCalendar (W-31)
   *    5 complete winter events, deterministic windows + test-date override,
   *    zero countdown clocks, teacher toggle/manual-start, santaVisits=false safe.
   * ========================================================================= */
  var CALENDAR_OVERRIDE_KEY = "snowDay.eventsCalendar.override.v1";
  var _testDateOverride = null;
  var _teacherOverrideMem = null;

  var SEASONAL_EVENTS = Object.freeze([
    Object.freeze({
      id: "snow_festival",
      title: "Snow Festival",
      icon: "❄️",
      seasonLabel: "Early Winter Celebration",
      startMonth: 12, startDay: 1,
      endMonth: 12, endDay: 26,
      palette: Object.freeze({ bg: "#e8f4ff", border: "#2c74c7", accent: "#c84046" }),
      summary: "Twinkling village lanterns, cheerful winter chimes, and snowy square gatherings.",
      santaSummary: "Twinkling village lanterns, Santa's sleigh bells overhead, and snowy square gatherings.",
      activities: Object.freeze([
        "Explore snowy village paths for Daily Little Finds",
        "Play a friendly round inside Snowball Meadow",
        "Warm up by the glowing Village Square firepit"
      ]),
      santaActivity: "Wave up at the sky when Santa's sleigh flies past!",
      nonSantaActivity: "Watch snowy owls glide above the lantern square!",
      hasHolidaySanta: true,
      showCountdown: false
    }),
    Object.freeze({
      id: "winter_lights",
      title: "Winter Lights",
      icon: "🏮",
      seasonLabel: "Mid-Winter Lantern Glow",
      startMonth: 12, startDay: 27,
      endMonth: 1, endDay: 15,
      palette: Object.freeze({ bg: "#eef0ff", border: "#4d5bb8", accent: "#d99a1e" }),
      summary: "Warm paper lanterns and shimmering northern skies brighten every corner of the village.",
      activities: Object.freeze([
        "Stroll beneath the glowing Village Square garlands",
        "Check the Alpine Weather Station for Aurora Night",
        "Collect twinkling Little Finds along lantern walks"
      ]),
      hasHolidaySanta: false,
      showCountdown: false
    }),
    Object.freeze({
      id: "hundredth_day",
      title: "100th Day Celebration",
      icon: "💯",
      seasonLabel: "Winter Milestone Jubilee",
      startMonth: 1, startDay: 16,
      endMonth: 2, endDay: 5,
      palette: Object.freeze({ bg: "#fff6e6", border: "#c77d1a", accent: "#1f7a48" }),
      summary: "Celebrate 100 joyful days of discovery with festive snowflakes, parades, and village fun!",
      activities: Object.freeze([
        "Take a celebratory 100-step stroll around Maple Crescent",
        "Decorate your snowy porch for the jubilee",
        "Share cheerful waves with friends in Village Square"
      ]),
      hasHolidaySanta: false,
      showCountdown: false
    }),
    Object.freeze({
      id: "heart_lights",
      title: "Heart Lights",
      icon: "💖",
      seasonLabel: "Cozy Heart Glow",
      startMonth: 2, startDay: 6,
      endMonth: 2, endDay: 18,
      palette: Object.freeze({ bg: "#fff0f4", border: "#c94b78", accent: "#e06d96" }),
      summary: "Rosy heart-shaped lanterns shine across the village to celebrate friendship and warm cocoa.",
      activities: Object.freeze([
        "Send a friendly Winter Mailbox sticker to a neighbor",
        "Sip warm cocoa together by the Village Square firepit",
        "Spot the Heart-Shaped Pebble on the riverside trail"
      ]),
      hasHolidaySanta: false,
      showCountdown: false
    }),
    Object.freeze({
      id: "kindness_week",
      title: "Kindness Week",
      icon: "🤝",
      seasonLabel: "Community Care Celebration",
      startMonth: 2, startDay: 19,
      endMonth: 3, endDay: 15,
      palette: Object.freeze({ bg: "#edfaf3", border: "#1f7a48", accent: "#2c74c7" }),
      summary: "Celebrate helpful hands, welcoming waves, and gentle play across every snowy lane.",
      activities: Object.freeze([
        "Share a friendly wave emote in Village Square",
        "Welcome a friend to gentle play in Snowball Meadow",
        "Cheer on neighbors in your Keepsake Stamp Album"
      ]),
      hasHolidaySanta: false,
      showCountdown: false
    })
  ]);

  var EVENT_BY_ID = Object.create(null);
  for (var _ei = 0; _ei < SEASONAL_EVENTS.length; _ei++) {
    EVENT_BY_ID[SEASONAL_EVENTS[_ei].id] = SEASONAL_EVENTS[_ei];
  }

  function isSantaVisitsAllowed(opts) {
    var o = opts || {};
    if (typeof o.santaVisits === "boolean") return o.santaVisits;
    if (o.settings && typeof o.settings.santaVisits === "boolean") return o.settings.santaVisits;
    var sv = SD.save && SD.save.settings;
    if (sv && typeof sv.santaVisits === "boolean") return sv.santaVisits;
    return true;
  }

  function monthDayNum(month, day) {
    return month * 100 + day;
  }

  function dateInEventWindow(ev, month, day) {
    var cur = monthDayNum(month, day);
    var start = monthDayNum(ev.startMonth, ev.startDay);
    var end = monthDayNum(ev.endMonth, ev.endDay);
    if (start <= end) {
      return cur >= start && cur <= end;
    }
    // Cross-year window (e.g., Dec 27 .. Jan 15)
    return cur >= start || cur <= end;
  }

  function loadTeacherOverride() {
    if (_teacherOverrideMem) return _teacherOverrideMem;
    var raw = safeStorageGet(CALENDAR_OVERRIDE_KEY);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        _teacherOverrideMem = parsed;
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function setTeacherOverride(override) {
    if (!override || typeof override !== "object") {
      return clearTeacherOverride();
    }
    var clean = {
      enabled: override.enabled !== false,
      activeEventId: override.activeEventId && EVENT_BY_ID[override.activeEventId] ? String(override.activeEventId) : null
    };
    _teacherOverrideMem = clean;
    safeStorageSet(CALENDAR_OVERRIDE_KEY, JSON.stringify(clean));
    if (typeof _hubOpen !== "undefined" && _hubOpen) renderHubModal();
    return Object.assign({}, clean);
  }

  function clearTeacherOverride() {
    _teacherOverrideMem = null;
    safeStorageRemove(CALENDAR_OVERRIDE_KEY);
    if (typeof _hubOpen !== "undefined" && _hubOpen) renderHubModal();
    return null;
  }

  function getTeacherOverride(opts) {
    var o = opts || {};
    if (o.teacherOverride && typeof o.teacherOverride === "object") return o.teacherOverride;
    var sv = (o.settings && typeof o.settings === "object") ? o.settings : (SD.save && SD.save.settings);
    var stored = loadTeacherOverride();
    var enabled = true;
    var activeEventId = null;
    if (stored) {
      if (stored.enabled === false) enabled = false;
      if (stored.activeEventId && EVENT_BY_ID[stored.activeEventId]) activeEventId = stored.activeEventId;
    }
    if (sv) {
      if (sv.seasonalEventsEnabled === false) enabled = false;
      if (sv.activeEventOverride && EVENT_BY_ID[sv.activeEventOverride]) activeEventId = sv.activeEventOverride;
    }
    if (typeof o.seasonalEventsEnabled === "boolean") enabled = o.seasonalEventsEnabled;
    if (o.activeEventOverride && EVENT_BY_ID[o.activeEventOverride]) activeEventId = o.activeEventOverride;
    return { enabled: enabled, activeEventId: activeEventId };
  }

  function resolveEventForRender(ev, santaAllowed, manualStart) {
    if (!ev) return null;
    var useSanta = !!(ev.hasHolidaySanta && santaAllowed);
    var summary = useSanta && ev.santaSummary ? ev.santaSummary : ev.summary;
    var acts = ev.activities.slice();
    if (ev.hasHolidaySanta) {
      acts.push(useSanta ? ev.santaActivity : ev.nonSantaActivity);
    }
    return {
      id: ev.id,
      title: ev.title,
      icon: ev.icon,
      seasonLabel: ev.seasonLabel,
      palette: ev.palette,
      summary: summary,
      activities: acts,
      santaActive: useSanta,
      holidaySafe: !useSanta,
      manualStart: !!manualStart,
      showCountdown: false,
      countdown: null
    };
  }

  function setTestDate(dateOrKey) {
    if (dateOrKey == null || dateOrKey === "") {
      _testDateOverride = null;
      return null;
    }
    _testDateOverride = parseDayKey(dateOrKey).key;
    return _testDateOverride;
  }

  function getTestDate() {
    return _testDateOverride;
  }

  function getActiveEvent(opts) {
    var o = opts || {};
    var override = getTeacherOverride(o);
    if (override.enabled === false) return null;

    var santaAllowed = isSantaVisitsAllowed(o);
    if (override.activeEventId && EVENT_BY_ID[override.activeEventId]) {
      return resolveEventForRender(EVENT_BY_ID[override.activeEventId], santaAllowed, true);
    }

    var parsed = parseDayKey(o.date || o.dayKey || _testDateOverride);
    for (var i = 0; i < SEASONAL_EVENTS.length; i++) {
      if (dateInEventWindow(SEASONAL_EVENTS[i], parsed.month, parsed.day)) {
        return resolveEventForRender(SEASONAL_EVENTS[i], santaAllowed, false);
      }
    }
    return null;
  }

  function getCalendarState(opts) {
    var o = opts || {};
    var parsed = parseDayKey(o.date || o.dayKey || _testDateOverride);
    var override = getTeacherOverride(o);
    var santaAllowed = isSantaVisitsAllowed(o);
    var active = getActiveEvent(o);
    var all = [];
    for (var i = 0; i < SEASONAL_EVENTS.length; i++) {
      var resolved = resolveEventForRender(SEASONAL_EVENTS[i], santaAllowed, false);
      resolved.active = !!(active && active.id === resolved.id);
      all.push(resolved);
    }
    return {
      dayKey: parsed.key,
      enabled: override.enabled !== false,
      disabledByTeacher: override.enabled === false,
      manualStart: !!(active && active.manualStart),
      santaVisits: santaAllowed,
      showCountdown: false,
      activeEvent: active,
      events: all
    };
  }

  var EventsCalendar = {
    EVENTS: SEASONAL_EVENTS,
    setTestDate: setTestDate,
    getTestDate: getTestDate,
    setTeacherOverride: setTeacherOverride,
    clearTeacherOverride: clearTeacherOverride,
    getTeacherOverride: getTeacherOverride,
    isSantaVisitsAllowed: isSantaVisitsAllowed,
    getActiveEvent: getActiveEvent,
    getState: getCalendarState
  };

  /* =========================================================================
   * 4) SD.WinterWorldEvents (Storybook Hub Modal + Non-Invasive ?kit=1 Lifecycle)
   * ========================================================================= */
  var _hubEl = null;
  var _hubOpen = false;
  var _hubPrevFocus = null;
  var _hubKeyFn = null;
  var _hubOpts = null;
  var _hubTownBound = false;
  var _selectedSpotId = null;

  function ensureHubStyles() {
    if (!doc || doc.getElementById("sdWinterWorldEventsStyle")) return;
    var st = doc.createElement("style");
    st.id = "sdWinterWorldEventsStyle";
    st.textContent =
      "#winterWorldEventsModal{position:fixed;inset:0;z-index:87;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(17,28,56,.6);backdrop-filter:blur(4px);box-sizing:border-box;}" +
      "#winterWorldEventsModal[hidden]{display:none !important;}" +
      ".wwe-card{width:min(820px,100%);max-height:min(92vh,672px);display:flex;flex-direction:column;gap:8px;padding:14px 18px;border-radius:24px;background:linear-gradient(180deg,#fffdf8 0%,#eef6ff 100%);border:3.5px solid #1d2b4f;box-shadow:0 10px 0 rgba(29,43,79,.28),0 20px 44px rgba(14,24,48,.36);color:#1d2b4f;box-sizing:border-box;overflow:hidden;font-family:var(--read,'Andika','Fredoka',system-ui,sans-serif);}" +
      ".wwe-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none;}" +
      ".wwe-title-wrap{display:flex;align-items:center;gap:10px;min-width:0;}" +
      ".wwe-badge{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;font-size:24px;background:linear-gradient(180deg,#fff3d6,#ffd88a);border:2.5px solid #1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.22);flex:none;}" +
      ".wwe-title{margin:0;font:800 1.28rem/1.12 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".wwe-sub{margin:2px 0 0;font-size:.84rem;color:#38507d;font-weight:700;}" +
      ".wwe-close{min-width:44px;min-height:44px;width:44px;height:44px;border-radius:50%;border:2.5px solid #1d2b4f;background:#fff;color:#1d2b4f;cursor:pointer;display:grid;place-items:center;flex:none;box-shadow:0 3px 0 rgba(29,43,79,.2);}" +
      ".wwe-body{overflow-y:auto;display:flex;flex-direction:column;gap:9px;padding-right:2px;}" +
      ".wwe-event-banner{padding:11px 14px;border-radius:18px;border:2.5px solid #2c74c7;background:linear-gradient(135deg,#e8f4ff 0%,#fff9ec 100%);display:flex;flex-direction:column;gap:6px;}" +
      ".wwe-event-top{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;}" +
      ".wwe-event-name{display:flex;align-items:center;gap:8px;font:800 1.06rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;margin:0;}" +
      ".wwe-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;background:#fff;border:2px solid rgba(29,43,79,.2);font-size:.77rem;font-weight:800;color:#1d2b4f;}" +
      ".wwe-pill.is-good{background:#dff7e8;border-color:#1f7a48;color:#145230;}" +
      ".wwe-pill.is-warm{background:#fff3c4;border-color:#c27803;color:#78350f;}" +
      ".wwe-event-desc{margin:0;font-size:.86rem;line-height:1.3;color:#2c4a7a;font-weight:600;}" +
      ".wwe-act-row{display:flex;flex-wrap:wrap;gap:6px;}" +
      ".wwe-act-chip{padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.88);border:1.8px solid rgba(29,43,79,.16);font-size:.78rem;font-weight:700;color:#1d2b4f;}" +
      ".wwe-grid{display:grid;grid-template-columns:1.32fr 1fr;gap:10px;align-items:stretch;}" +
      ".wwe-panel{padding:11px 13px;border-radius:18px;background:#fff;border:2.5px solid rgba(29,43,79,.18);box-shadow:0 3px 0 rgba(29,43,79,.1);display:flex;flex-direction:column;gap:7px;}" +
      ".wwe-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}" +
      ".wwe-panel h3{margin:0;font:800 .98rem/1.18 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;display:flex;align-items:center;gap:6px;}" +
      ".wwe-finds-list{display:flex;flex-direction:column;gap:6px;}" +
      ".wwe-find-btn{min-height:46px;min-width:44px;width:100%;text-align:left;padding:7px 10px;border-radius:14px;border:2px solid rgba(29,43,79,.18);background:#f7fbff;color:#1d2b4f;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;font:inherit;transition:transform .1s ease,border-color .12s ease;box-sizing:border-box;}" +
      ".wwe-find-btn:hover{border-color:#2c74c7;background:#eef6ff;}" +
      ".wwe-find-btn.is-found{background:linear-gradient(180deg,#fffdf0 0%,#fef3c7 100%);border-color:#c27803;}" +
      ".wwe-find-btn.is-selected{border-color:#1d2b4f;box-shadow:0 2px 0 rgba(29,43,79,.22);}" +
      ".wwe-find-left{display:flex;align-items:center;gap:8px;min-width:0;}" +
      ".wwe-find-ic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;font-size:19px;background:#fff;border:1.8px solid rgba(29,43,79,.16);flex:none;}" +
      ".wwe-find-name{display:block;font:800 .88rem/1.15 var(--display,'Fredoka',system-ui,sans-serif);color:#1d2b4f;}" +
      ".wwe-find-area{display:block;font-size:.76rem;color:#38507d;font-weight:700;}" +
      ".wwe-find-tag{padding:3px 9px;border-radius:999px;font-size:.74rem;font-weight:800;white-space:nowrap;background:#e8f2ff;color:#1d2b4f;}" +
      ".wwe-find-btn.is-found .wwe-find-tag{background:#1f7a48;color:#fff;}" +
      ".wwe-hint-box{padding:7px 10px;border-radius:12px;background:#eef6ff;border:1.8px solid rgba(44,116,199,.32);font-size:.8rem;color:#1d2b4f;font-weight:700;line-height:1.28;}" +
      ".wwe-meadow-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;}" +
      ".wwe-meadow-item{display:flex;align-items:flex-start;gap:7px;padding:6px 9px;border-radius:12px;background:#f5faff;border:1.8px solid rgba(29,43,79,.12);font-size:.8rem;line-height:1.26;font-weight:700;color:#1d2b4f;}" +
      ".wwe-meadow-ic{flex:none;font-size:16px;line-height:1.2;}" +
      ".wwe-meadow-promise{margin-top:auto;padding:7px 10px;border-radius:12px;background:#edfaf3;border:1.8px solid rgba(31,122,72,.3);font-size:.78rem;font-weight:800;color:#145230;}" +
      ".wwe-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-top:2px;flex:none;}" +
      ".wwe-foot-note{margin:0;font-size:.8rem;color:#415b8c;font-weight:700;}" +
      ".wwe-done-btn{min-height:44px;min-width:120px;padding:9px 20px;border-radius:999px;border:2.5px solid #1d2b4f;background:#1f7a48;color:#fff;font:800 .94rem/1 var(--display,'Fredoka',system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 0 #145230;}" +
      ".wwe-card button:focus-visible{outline:3px solid #2b7de9;outline-offset:2px;}" +
      "body.a11y-contrast .wwe-card,body.a11y-contrast .wwe-panel,body.a11y-contrast .wwe-find-btn,body.a11y-contrast .wwe-event-banner{background:#fff;color:#0b1224;border-color:#0b1224;}" +
      "body.a11y-contrast .wwe-card button:focus-visible{outline:4px solid #ffe14d;box-shadow:0 0 0 7px #0b1224;}" +
      "body.a11y-calm .wwe-find-btn,body.sd-reduce-motion .wwe-find-btn{transition:none !important;animation:none !important;}" +
      "@media (prefers-reduced-motion:reduce){.wwe-find-btn{transition:none !important;animation:none !important;}}" +
      "@media (max-width:680px){.wwe-grid{grid-template-columns:1fr;}}";
    (doc.head || doc.documentElement).appendChild(st);
  }

  function focusablesIn(el) {
    if (!el || typeof el.querySelectorAll !== "function") return [];
    return Array.prototype.slice.call(el.querySelectorAll("button")).filter(function (b) {
      return !b.disabled && !b.hidden;
    });
  }

  function ensureHubDom() {
    if (_hubEl || !doc || !doc.body || !doc.createElement) return _hubEl;
    ensureHubStyles();

    var sec = doc.createElement("section");
    sec.id = "winterWorldEventsModal";
    sec.className = "screen dim";
    sec.hidden = true;
    sec.setAttribute("role", "dialog");
    sec.setAttribute("aria-modal", "true");
    sec.setAttribute("aria-labelledby", "wweTitle");

    sec.innerHTML =
      '<div class="wwe-card">' +
      '  <div class="wwe-head">' +
      '    <div class="wwe-title-wrap">' +
      '      <span class="wwe-badge" aria-hidden="true">🎉</span>' +
      '      <div>' +
      '        <h2 class="wwe-title" id="wweTitle">Village Events &amp; Little Finds</h2>' +
      '        <p class="wwe-sub" id="wweSub">Seasonal celebrations, today\'s village finds &amp; Snowball Meadow guide</p>' +
      '      </div>' +
      '    </div>' +
      '    <button type="button" class="wwe-close" id="wweCloseBtn" aria-label="Close Village Events and Little Finds">' +
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '    </button>' +
      '  </div>' +
      '  <div class="wwe-body" id="wweBody" aria-live="polite"></div>' +
      '  <div class="wwe-foot">' +
      '    <p class="wwe-foot-note" id="wweFootNote">All Little Finds sit on smooth, step-free winter paths.</p>' +
      '    <button type="button" class="wwe-done-btn" id="wweDoneBtn">Back to Village</button>' +
      '  </div>' +
      '</div>';

    doc.body.appendChild(sec);
    _hubEl = sec;

    var closeBtn = doc.getElementById("wweCloseBtn");
    var doneBtn = doc.getElementById("wweDoneBtn");
    if (closeBtn) closeBtn.onclick = function () { playTap(); closeHub(); };
    if (doneBtn) doneBtn.onclick = function () { playTap(); closeHub(); };
    if (sec.addEventListener) {
      sec.addEventListener("click", function (e) {
        if (e && e.target === sec) closeHub();
      });
    }
    return sec;
  }

  function renderHubModal() {
    var sec = ensureHubDom();
    if (!sec) return;
    var o = _hubOpts || {};
    var dayKey = parseDayKey(o.date || o.dayKey || _testDateOverride).key;
    var layoutIdx = normalizeLayoutIdx(o.layoutIdx);
    var player = o.player || null;

    var cal = EventsCalendar.getState(Object.assign({}, o, { date: dayKey }));
    var finds = LittleFinds.getDailyFinds(dayKey, layoutIdx, player);
    var prog = LittleFinds.getProgress(dayKey, player);
    var meadowOn = SnowballMeadow.isEnabled(o);

    var selectedSpot = finds[0] || null;
    if (_selectedSpotId) {
      for (var i = 0; i < finds.length; i++) {
        if (finds[i].id === _selectedSpotId) {
          selectedSpot = finds[i];
          break;
        }
      }
    }

    // 1) Active Seasonal Event Banner Card (zero countdowns, santaVisits=false safe)
    var ev = cal.activeEvent;
    var eventHtml;
    if (ev) {
      var actHtml = ev.activities.map(function (a) {
        return '<span class="wwe-act-chip">' + escHtml(a) + '</span>';
      }).join("");
      var evStyle = 'style="background:' + escHtml(ev.palette.bg) + ';border-color:' + escHtml(ev.palette.border) + ';"';
      eventHtml =
        '<section class="wwe-event-banner" ' + evStyle + ' aria-label="Active Seasonal Event">' +
        '  <div class="wwe-event-top">' +
        '    <h3 class="wwe-event-name"><span aria-hidden="true">' + escHtml(ev.icon) + '</span><span>' + escHtml(ev.title) + '</span></h3>' +
        '    <span class="wwe-pill is-warm">' + escHtml(ev.seasonLabel) + '</span>' +
        '  </div>' +
        '  <p class="wwe-event-desc">' + escHtml(ev.summary) + '</p>' +
        '  <div class="wwe-act-row">' + actHtml + '</div>' +
        '</section>';
    } else {
      eventHtml =
        '<section class="wwe-event-banner" aria-label="Active Seasonal Event">' +
        '  <div class="wwe-event-top">' +
        '    <h3 class="wwe-event-name"><span aria-hidden="true">⛄</span><span>Cozy Winter Village</span></h3>' +
        '    <span class="wwe-pill">' + (cal.disabledByTeacher ? 'Quiet Season Mode' : 'Peaceful Snow Day') + '</span>' +
        '  </div>' +
        '  <p class="wwe-event-desc">Enjoy calm snowy trails, warm village lanterns, and everyday outdoor play.</p>' +
        '</section>';
    }

    // 2) Today's 3 Little Finds Card
    var countPillCls = prog.allFound ? "wwe-pill is-good" : "wwe-pill";
    var countText = prog.count + "/" + prog.total + (prog.allFound ? " ★ Explorer Stamp!" : " Found Today");
    var findsHtml = finds.map(function (f) {
      var cls = "wwe-find-btn" + (f.collected ? " is-found" : "") + (selectedSpot && selectedSpot.id === f.id ? " is-selected" : "");
      return (
        '<button type="button" class="' + cls + '" data-find-id="' + escHtml(f.id) + '" aria-pressed="' + String(!!(selectedSpot && selectedSpot.id === f.id)) + '">' +
        '  <span class="wwe-find-left">' +
        '    <span class="wwe-find-ic" aria-hidden="true">' + escHtml(f.icon) + '</span>' +
        '    <span>' +
        '      <span class="wwe-find-name">' + escHtml(f.name) + '</span>' +
        '      <span class="wwe-find-area">' + escHtml(f.area) + '</span>' +
        '    </span>' +
        '  </span>' +
        '  <span class="wwe-find-tag">' + (f.collected ? '✓ Found' : 'Explore') + '</span>' +
        '</button>'
      );
    }).join("");

    var hintHtml = selectedSpot
      ? '<div class="wwe-hint-box" role="status">🧭 <strong>' + escHtml(selectedSpot.name) + ':</strong> ' + escHtml(selectedSpot.hint) + '</div>'
      : '';

    var findsCardHtml =
      '<section class="wwe-panel" aria-label="Today\'s 3 Little Finds">' +
      '  <div class="wwe-panel-head">' +
      '    <h3><span aria-hidden="true">🔍</span><span>Today\'s Little Finds</span></h3>' +
      '    <span class="' + countPillCls + '">' + escHtml(countText) + '</span>' +
      '  </div>' +
      '  <div class="wwe-finds-list">' + findsHtml + '</div>' +
      hintHtml +
      '</section>';

    // 3) Snowball Meadow Casual Play Guide Card (M-35)
    var meadowStatusPill = meadowOn
      ? '<span class="wwe-pill is-good">Open Beside Square</span>'
      : '<span class="wwe-pill">Paused by Teacher</span>';

    var meadowCardHtml =
      '<section class="wwe-panel" aria-label="Snowball Meadow Casual Play Guide">' +
      '  <div class="wwe-panel-head">' +
      '    <h3><span aria-hidden="true">❄️</span><span>Snowball Meadow</span></h3>' +
      meadowStatusPill +
      '  </div>' +
      '  <ul class="wwe-meadow-list">' +
      '    <li class="wwe-meadow-item"><span class="wwe-meadow-ic" aria-hidden="true">🪢</span><span>Step inside the roped patch beside Village Square to join; walk out any time to leave.</span></li>' +
      '    <li class="wwe-meadow-item"><span class="wwe-meadow-ic" aria-hidden="true">⛄</span><span>Soft snow-puffs bring a giggle and a cozy 3-second snow-hat!</span></li>' +
      '    <li class="wwe-meadow-item"><span class="wwe-meadow-ic" aria-hidden="true">✨</span><span>Three playful puffs in a row grant a 10-second Sparkle Shield.</span></li>' +
      '  </ul>' +
      '  <div class="wwe-meadow-promise">Just for giggles: zero scores, zero coins, zero knock-back, and snowballs stay inside the rope!</div>' +
      '</section>';

    var bodyEl = doc.getElementById("wweBody");
    if (bodyEl) {
      bodyEl.innerHTML = eventHtml + '<div class="wwe-grid">' + findsCardHtml + meadowCardHtml + '</div>';
      var findBtns = bodyEl.querySelectorAll(".wwe-find-btn");
      for (var b = 0; b < findBtns.length; b++) {
        findBtns[b].onclick = function () {
          playTap();
          _selectedSpotId = this.getAttribute("data-find-id");
          renderHubModal();
        };
      }
    }
  }

  function closeOtherModalsForHub() {
    if (SD.AAAUI) {
      if (typeof SD.AAAUI.closeEmotes === "function") try { SD.AAAUI.closeEmotes(); } catch (e) {}
      if (typeof SD.AAAUI.closeJournal === "function") try { SD.AAAUI.closeJournal(); } catch (e) {}
      if (typeof SD.AAAUI.closePostcard === "function") try { SD.AAAUI.closePostcard(); } catch (e) {}
    }
    if (SD.SessionLoop && typeof SD.SessionLoop.close === "function") try { SD.SessionLoop.close(); } catch (e) {}
    if (SD.KeepsakeBooks && typeof SD.KeepsakeBooks.close === "function") try { SD.KeepsakeBooks.close(); } catch (e) {}
    if (SD.WinterPlaces && typeof SD.WinterPlaces.close === "function") try { SD.WinterPlaces.close(); } catch (e) {}
    if (SD.ComfortPanel && typeof SD.ComfortPanel.close === "function") try { SD.ComfortPanel.close(); } catch (e) {}
  }

  function openHub(opts) {
    var sec = ensureHubDom();
    if (!sec) return false;
    closeOtherModalsForHub();

    _hubOpts = opts || null;
    _selectedSpotId = null;
    if (!_hubOpen) {
      _hubPrevFocus = (opts && opts.trigger) || (doc && doc.activeElement) || null;
    }
    _hubOpen = true;
    renderHubModal();
    sec.hidden = false;
    playTap();

    if (!_hubKeyFn && global.addEventListener) {
      _hubKeyFn = function (e) {
        if (!_hubOpen || !e) return;
        if (e.key === "Escape") {
          if (typeof e.preventDefault === "function") e.preventDefault();
          if (typeof e.stopPropagation === "function") e.stopPropagation();
          closeHub();
          return;
        }
        if (e.key === "Tab" && _hubEl) {
          var items = focusablesIn(_hubEl);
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
      global.addEventListener("keydown", _hubKeyFn, true);
    }

    var closeBtn = doc.getElementById("wweCloseBtn");
    if (closeBtn && typeof closeBtn.focus === "function") {
      try { closeBtn.focus(); } catch (e) {}
    }

    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("switchScan") && typeof SD.Access.startScan === "function") {
      try { SD.Access.startScan(focusablesIn(sec), function (btn) { if (btn && btn.click) btn.click(); }); } catch (e) {}
    }

    announce("Village Events and Little Finds opened.");
    return true;
  }

  function closeHub() {
    if (!_hubOpen && (!_hubEl || _hubEl.hidden)) return false;
    _hubOpen = false;
    if (_hubEl) _hubEl.hidden = true;
    if (_hubKeyFn && global.removeEventListener) {
      global.removeEventListener("keydown", _hubKeyFn, true);
      _hubKeyFn = null;
    }
    if (SD.Access && typeof SD.Access.stopScan === "function") {
      try { SD.Access.stopScan(); } catch (e) {}
    }
    var prev = _hubPrevFocus;
    _hubPrevFocus = null;
    if (prev && prev.isConnected !== false && typeof prev.focus === "function") {
      try { prev.focus(); } catch (e) {}
    }
    return true;
  }

  /* Non-invasive ?kit=1 Town lifecycle wiring (strictly inert on pilot "/"). */
  function registerTownHooks() {
    if (!isKitEnabled() || _hubTownBound || !SD.Town) return;
    _hubTownBound = true;

    if (typeof SD.Town.exit === "function" && !SD.Town.exit._worldEventsWrapped) {
      var origExit = SD.Town.exit;
      var wrappedExit = function () {
        SnowballMeadow.teardown(_meadowLastRoot);
        closeHub();
        return origExit.apply(this, arguments);
      };
      wrappedExit._worldEventsWrapped = true;
      SD.Town.exit = wrappedExit;
    }
    if (typeof SD.Town.enter === "function" && !SD.Town.enter._worldEventsWrapped) {
      var origEnter = SD.Town.enter;
      var wrappedEnter = function () {
        var res = origEnter.apply(this, arguments);
        if (_meadowLastRoot && _meadowLastRoot.parent && _meadowMounted.length === 0) {
          SnowballMeadow.mountInTown(_meadowLastRoot);
        }
        return res;
      };
      wrappedEnter._worldEventsWrapped = true;
      SD.Town.enter = wrappedEnter;
    }
  }

  function wireBoot() {
    if (SD.UI && typeof SD.UI.hideAll === "function" && !SD.UI.hideAll._worldEventsWrapped) {
      var origHide = SD.UI.hideAll;
      var wrappedHide = function () {
        closeHub();
        return origHide.apply(this, arguments);
      };
      wrappedHide._worldEventsWrapped = true;
      SD.UI.hideAll = wrappedHide;
    }
    if (!isKitEnabled()) return;
    registerTownHooks();
  }

  if (isKitEnabled()) {
    if (SD.KitBridge && typeof SD.KitBridge.upgradeTownProps === "function" && !SD.KitBridge.upgradeTownProps._worldEventsWrapped) {
      var prevUpgrade = SD.KitBridge.upgradeTownProps;
      var wrappedUpgrade = function (root) {
        var res = prevUpgrade.apply(this, arguments);
        SnowballMeadow.mountInTown(root);
        registerTownHooks();
        return res;
      };
      wrappedUpgrade._worldEventsWrapped = true;
      SD.KitBridge.upgradeTownProps = wrappedUpgrade;
    }
  }

  if (doc) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wireBoot);
    else wireBoot();
  } else {
    wireBoot();
  }

  var WinterWorldEvents = {
    openHub: openHub,
    open: openHub,
    close: closeHub,
    isOpen: function () { return _hubOpen; },
    render: renderHubModal,
    SnowballMeadow: SnowballMeadow,
    LittleFinds: LittleFinds,
    EventsCalendar: EventsCalendar
  };

  SD.SnowballMeadow = SnowballMeadow;
  SD.LittleFinds = LittleFinds;
  SD.EventsCalendar = EventsCalendar;
  SD.WinterWorldEvents = WinterWorldEvents;
})(typeof window !== "undefined" ? window : globalThis);
