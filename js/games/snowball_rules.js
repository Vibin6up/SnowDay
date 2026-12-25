/* Pure deterministic rules & state machine for Snowball Fight (SD.SnowRules).
   Zero DOM / Three.js dependencies; safe to load in Node tests and classic browser scripts.
   Matches snowball.js CONST / RULES / bonusSeconds exactly, adds wall-time round clocks
   (phaseEndsAtMs), seeded mulberry32 RNG, Co-op ("Snow Pals Co-op") & Versus ("Friendly Fort Toss")
   modes with Calm Mode auto-steer to Co-op, and emits compact events per step(). */
(function (root) {
  "use strict";

  var CONST = Object.freeze({
    KID_Z: 4.9,
    WALL_Z: 3.55,
    FW_Z: -3.7,
    FOE_Z: -4.85,
    SPOT: 1.12,
    BH: 0.6,
    COLS: 7,
    MAXH: 3,
    XMAX: 3.4,
    GRAV: 14,
    NB: 30,
    DOWN_Y: -2.4,
    UP_Y: 0.12,
    PEEK_Y: -1.48,
    FOE_S: 1.15,
    FOV: 34,
    FOE_X: Object.freeze([-2.6, 0, 2.6]),
    FOE_BASE: Object.freeze([2, 3, 2, 2, 2, 3, 2]),
    PACK_S: 0.6,
    FORT_PACK_S: 1.15,
    AMMO_MAX: 6,
    COOL: 0.5,
    THROW_DELAY: 0.2,
    BUILD_S: 30,
    BUILD_BLOCKS: 14,
    SHARP_HITS: 10,
    WALL_HP_MINE: 3,
    WALL_HP_THEIRS: 2,
    FORT_HEIGHT_FACTOR: 0.94,
    INK: "#1d2b4f",
    GOLD: "#ffd23f",
    BUILD_ORDER: Object.freeze([3, 2, 4, 1, 5, 0, 6]),
    DECOY_X: 1.32,
    WALL_FRONT_OFF: 0.42
  });

  var RULES = Object.freeze({
    round1: 60,                        // seconds of the first round (a teacher may choose 90 or 120)
    bonusFull: 120, bonusLeast: 20,    // seconds of the bonus round with everything right, and at least
    autoCool: 0.9,                     // seconds between throws that aim by themselves
    blocksPerMega: 5,                  // snowballs blocked by the fort for one Mega Power Snowball
    shakeOff: 0.8                      // seconds of shaking off snow after a hit
  });

  /** Bonus seconds for a share of right answers, 0 to 1 (one child's, or a group's average). */
  function bonusSeconds(share) {
    return Math.max(RULES.bonusLeast, Math.round(RULES.bonusFull * Math.min(1, share || 0)));
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function spotX(c) { return (c - 3) * CONST.SPOT; }
  function colAt(x) {
    var c = Math.round(x / CONST.SPOT + 3);
    return c >= 0 && c < CONST.COLS && Math.abs(x - spotX(c)) <= 0.62 ? c : -1;
  }
  function wallH(fort, x) {
    var c = colAt(x);
    return c < 0 ? 0 : fort.cols[c].length * CONST.BH * CONST.FORT_HEIGHT_FACTOR;
  }

  /** Seeded PRNG (mulberry32). Returned function yields floats in [0, 1). */
  function mulberry32(seed) {
    var a = (seed >>> 0) || 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function nextRand(state) {
    var a = (state.rngState + 0x6D2B79F5) | 0;
    state.rngState = a;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rand(state, lo, hi) { return lo + nextRand(state) * (hi - lo); }
  function randi(state, lo, hi) { return lo + Math.floor(nextRand(state) * (hi - lo + 1)); }

  function defaultClock() {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return { now: function () { return performance.now(); } };
    }
    return { now: function () { return Date.now(); } };
  }

  /** Calm Mode auto-steer: if any player in the lobby has calmMode on, steer to Snow Pals Co-op. */
  function resolveMode(requestedMode, seats, calmMode) {
    var wantVersus = requestedMode === "versus";
    var anyCalm = !!calmMode;
    if (!anyCalm && Array.isArray(seats)) {
      for (var i = 0; i < seats.length; i++) {
        if (seats[i] && seats[i].calmMode) { anyCalm = true; break; }
      }
    }
    if (anyCalm) {
      return {
        mode: "coop",
        calm: true,
        autoSteered: wantVersus,
        notice: wantVersus ? "Snow Pals Co-op is starting!" : ""
      };
    }
    return {
      mode: wantVersus ? "versus" : "coop",
      calm: false,
      autoSteered: false,
      notice: ""
    };
  }

  function makeSides(mode) {
    if (mode === "versus") {
      return {
        A: { id: "A", label: "Breeze Side", pennant: 0x3f8fe0, trim: 0xffffff },
        B: { id: "B", label: "Sunbeam Side", pennant: 0xe86a4a, trim: 0xfff3c4 }
      };
    }
    return {
      A: { id: "A", label: "Snow Pals", pennant: 0x3f8fe0, trim: 0xffffff },
      B: { id: "B", label: "Snow Buddies", pennant: 0xe67e51, trim: 0xfff5d6 }
    };
  }

  /** Seeded Fisher-Yates shuffle into friendly sides (zero win/lose wording). */
  function shuffleSides(rawSeats, mode, rngFn) {
    var randFn = rngFn || mulberry32(1);
    var base = Array.isArray(rawSeats) && rawSeats.length
      ? rawSeats.slice(0, 4)
      : [{ id: "p0", name: "Player", isBot: false, calmMode: false }];
    var seats = base.map(function (s, idx) {
      return {
        id: s && s.id != null ? String(s.id) : "p" + idx,
        name: s && s.name ? String(s.name) : "Pal " + (idx + 1),
        isBot: !!(s && s.isBot),
        calmMode: !!(s && s.calmMode),
        look: s && s.look ? s.look : null,
        side: "A",
        slot: idx
      };
    });
    var sideMap = {};
    if (mode === "versus") {
      var order = seats.map(function (_, i) { return i; });
      for (var i = order.length - 1; i > 0; i--) {
        var j = Math.floor(randFn() * (i + 1));
        var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
      }
      var splitA = Math.ceil(order.length / 2);
      var countA = 0, countB = 0;
      for (var k = 0; k < order.length; k++) {
        var seat = seats[order[k]];
        if (k < splitA) {
          seat.side = "A"; seat.slot = countA++;
        } else {
          seat.side = "B"; seat.slot = countB++;
        }
        sideMap[seat.id] = seat.side;
      }
    } else {
      for (var m = 0; m < seats.length; m++) {
        seats[m].side = "A";
        seats[m].slot = m;
        sideMap[seats[m].id] = "A";
      }
    }
    return { seats: seats, sideMap: sideMap };
  }

  function sideOf(state, seatOrId) {
    if (!state) return "A";
    if (typeof seatOrId === "number") {
      var s = state.seats[seatOrId];
      return s ? s.side : "A";
    }
    if (seatOrId && typeof seatOrId === "object") {
      if (seatOrId.side) return seatOrId.side;
      if (seatOrId.id != null && state.sideMap[String(seatOrId.id)]) return state.sideMap[String(seatOrId.id)];
    }
    var key = seatOrId != null ? String(seatOrId) : state.localSeat;
    if (state.sideMap && state.sideMap[key]) return state.sideMap[key];
    return "A";
  }

  function mkFort(index, z, hp, cr, cg, cb, state) {
    var n = CONST.COLS * CONST.MAXH;
    var cols = [];
    for (var c = 0; c < CONST.COLS; c++) cols.push([]);
    var jx = new Array(n), jz = new Array(n), ry = new Array(n), sz = new Array(n), tint = new Array(n * 3), gp = new Array(n);
    for (var k = 0; k < n; k++) {
      var row = k % CONST.MAXH;
      gp[k] = 1;
      jx[k] = rand(state, -0.04, 0.04) + (row === 1 ? 0.07 : row === 2 ? -0.05 : 0);
      jz[k] = rand(state, -0.06, 0.06);
      ry[k] = rand(state, -0.09, 0.09);
      sz[k] = rand(state, 0.95, 1.06);
      var t = rand(state, 0.93, 1.02);
      tint[k * 3] = cr * t;
      tint[k * 3 + 1] = cg * t;
      tint[k * 3 + 2] = cb * t;
    }
    return { i: index, z: z, hp: hp, cols: cols, gp: gp, jx: jx, jz: jz, ry: ry, sz: sz, tint: tint, dirty: true, growing: false };
  }

  function addBlock(fort, c, delay) {
    var col = fort.cols[c];
    if (!col || col.length >= CONST.MAXH) return false;
    col.push(fort.hp);
    fort.gp[c * CONST.MAXH + col.length - 1] = -(delay || 0);
    fort.growing = true;
    fort.dirty = true;
    return true;
  }

  function makeBalls() {
    var list = [];
    for (var i = 0; i < CONST.NB; i++) {
      list.push({ on: false, own: 0, mega: false, x0: 0, y0: 0, z0: 0, vx: 0, vy: 0, vz: 0, t: 0, x: 0, y: 0, z: 0 });
    }
    return list;
  }

  function spawnBall(state, own, x0, y0, z0, tx, ty, tz, flightT, mega) {
    var idx = -1;
    for (var i = 0; i < CONST.NB; i++) {
      if (!state.balls[i].on) { idx = i; break; }
    }
    if (idx < 0) idx = randi(state, 0, CONST.NB - 1);
    var b = state.balls[idx];
    b.on = true; b.own = own; b.mega = !!mega;
    b.x0 = x0; b.y0 = y0; b.z0 = z0;
    b.vx = (tx - x0) / flightT;
    b.vy = (ty - y0 + 0.5 * CONST.GRAV * flightT * flightT) / flightT;
    b.vz = (tz - z0) / flightT;
    b.t = 0; b.x = x0; b.y = y0; b.z = z0;
    return idx;
  }

  function throwTime(tx, tz, hx, hz) {
    return clamp(0.36 + Math.hypot(tx - hx, tz - hz) * 0.03, 0.42, 0.75);
  }

  function headY(foe) { return foe.y + (foe.headH || 1.98) * CONST.FOE_S; }
  function foeAimX(foe) { return foe.x + (foe.x > 0 ? -0.16 : 0.16); }
  function foeAimY(foe) { return Math.max(headY(foe) - 0.62, foe.y + 1.25); }

  function setPhaseClock(state, durSec) {
    var nowMs = state._clock.now();
    state.phaseDurSec = durSec;
    state.phaseStartMs = nowMs;
    state.phaseEndsAtMs = nowMs + durSec * 1000;
    state.lastClockMs = nowMs;
    return nowMs;
  }

  function remainingSec(state, nowMs) {
    if (state.phaseEndsAtMs <= 0) return 0;
    return Math.max(0, (state.phaseEndsAtMs - nowMs) / 1000);
  }

  /** Create a pure deterministic match state. */
  function createMatch(cfg) {
    cfg = cfg || {};
    var seed = (cfg.seed != null ? cfg.seed : 20261224) >>> 0;
    var clock = cfg.clock && typeof cfg.clock.now === "function" ? cfg.clock : defaultClock();
    var modeInfo = resolveMode(cfg.mode, cfg.seats, cfg.calmMode);
    var shuffleRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    var assigned = shuffleSides(cfg.seats, modeInfo.mode, shuffleRng);
    var localSeat = cfg.localSeat != null ? String(cfg.localSeat) : assigned.seats[0].id;
    var round1Sec = [60, 90, 120].indexOf(+cfg.round1Sec) >= 0 ? +cfg.round1Sec : RULES.round1;
    var qCount = clamp(+cfg.qCount || 5, 3, 5);
    var buildSec = cfg.buildSec > 0 ? +cfg.buildSec : CONST.BUILD_S;
    var nowMs = clock.now();

    var state = {
      seed: seed,
      rngState: seed,
      _clock: clock,
      timeScale: cfg.timeScale > 0 ? +cfg.timeScale : 1,
      mode: modeInfo.mode,
      requestedMode: cfg.mode === "versus" ? "versus" : "coop",
      autoSteered: modeInfo.autoSteered,
      modeNotice: modeInfo.notice,
      calm: modeInfo.calm,
      young: !!cfg.young,
      grade: cfg.grade || 3,
      round1Sec: round1Sec,
      qCount: qCount,
      buildSec: buildSec,
      seats: assigned.seats,
      sideMap: assigned.sideMap,
      localSeat: localSeat,
      sides: makeSides(modeInfo.mode),
      localSide: assigned.sideMap[localSeat] || "A",
      sideScores: { A: 0, B: 0 },

      phase: "build",
      bonus: false,
      T: 0,
      phaseDurSec: buildSec,
      phaseStartMs: nowMs,
      phaseEndsAtMs: nowMs + buildSec * 1000,
      lastClockMs: nowMs,
      buildLeft: buildSec,
      timeLeft: 0,
      lastClockInt: -1,
      blocksLeft: CONST.BUILD_BLOCKS,
      built: [0, 0, 0, 0, 0, 0, 0],

      px: -3.85,
      pxT: -3.85,
      kidZ: 4.65,
      ducking: false,
      duckAmt: 0,
      moveAmt: 0,
      buildCrouch: 0,
      throwA: -1,
      aimBlend: 0,
      handPos: { x: -3.49, y: 1.55, z: CONST.KID_Z - 0.12 },
      playerHipY: 0.94,
      playerShY: 1.55,

      ammo: CONST.AMMO_MAX,
      packT: 0,
      fortPackT: 0,
      fortPacking: false,
      cd: 0,
      queued: false,
      selfQ: false,
      throwQ: -1,
      qx: 0,
      qy: 0,
      qz: 0,
      qMega: 0,
      snowyT: 0,
      regenT: 3,
      iceTick: 0,
      hintT: -99,
      playerBallInAir: false,

      hits: 0,
      taken: 0,
      blocked: 0,
      correct: 0,
      total: 0,
      bonusSecs: 0,
      streak: 0,
      bestStreak: 0,
      megaReady: false,
      guard: 0,
      bonusPts: 0,
      targetsHit: 0,
      ended: false,

      aim: { x: 0, y: 1.5, z: CONST.FOE_Z, foe: -1 },
      mine: null,
      theirs: null,
      foes: [],
      decoy: { x: CONST.DECOY_X, y: CONST.DOWN_Y, st: "down", t: 7.5, kb: 0, spin: 0, sparkT: 0 },
      balls: makeBalls(),

      sideOf: null
    };

    state.sideOf = function (seatOrId) { return sideOf(state, seatOrId); };
    state.mine = mkFort(0, CONST.WALL_Z, CONST.WALL_HP_MINE, 0.88, 0.94, 1.04, state);
    state.theirs = mkFort(1, CONST.FW_Z, CONST.WALL_HP_THEIRS, 0.9, 0.95, 1.04, state);
    for (var c = 0; c < CONST.COLS; c++) {
      for (var r = 0; r < CONST.FOE_BASE[c]; r++) addBlock(state.theirs, c, 0);
    }
    for (var k = 0; k < state.theirs.gp.length; k++) state.theirs.gp[k] = 1;
    for (var m = 0; m < state.mine.gp.length; m++) state.mine.gp[m] = 1;
    state.theirs.growing = false;
    state.mine.growing = false;

    for (var i = 0; i < CONST.FOE_X.length; i++) {
      var fx = CONST.FOE_X[i];
      state.foes.push({
        i: i,
        home: fx,
        x: fx,
        y: CONST.DOWN_Y,
        st: "down",
        t: 1.2 + i * 1.1,
        thrown: true,
        throwAt: 0,
        wind: -1,
        kb: 0,
        shook: true,
        headH: 1.98,
        shY: 1.55,
        ua: 0.36
      });
    }

    return state;
  }

  function countIceBlocks(state) {
    var n = 0;
    for (var c = 0; c < CONST.COLS; c++) {
      var col = state.mine.cols[c];
      for (var r = 0; r < col.length; r++) {
        if (col[r] > state.mine.hp) n++;
      }
    }
    return n;
  }

  function upgradeBlockAt(state, c, r, quiet, events) {
    var col = state.mine.cols[c];
    if (!col || r < 0 || r >= col.length) return false;
    col[r] = state.mine.hp + 1;
    state.mine.gp[c * CONST.MAXH + r] = 0.65;
    state.mine.growing = true;
    state.mine.dirty = true;
    var bx = spotX(c), by = (r + 0.55) * CONST.BH;
    events.push({ t: "iceUpgrade", col: c, row: r, x: bx, y: by, z: CONST.WALL_Z, quiet: !!quiet });
    return true;
  }

  function fortifyColumn(state, c, events) {
    if (c < 0 || c >= CONST.COLS) return false;
    var col = state.mine.cols[c];
    for (var r = col.length - 1; r >= 0; r--) {
      if (col[r] < state.mine.hp) {
        col[r] = state.mine.hp;
        state.mine.gp[c * CONST.MAXH + r] = 0.68;
        state.mine.growing = true;
        state.mine.dirty = true;
        events.push({ t: "fortify", kind: "fix", col: c, row: r, x: spotX(c), y: (r + 0.5) * CONST.BH, z: CONST.WALL_Z });
        return true;
      }
    }
    if (col.length < state.built[c] && addBlock(state.mine, c, 0)) {
      events.push({ t: "fortify", kind: "add", col: c, row: col.length - 1, x: spotX(c), y: col.length * CONST.BH, z: CONST.WALL_Z });
      return true;
    }
    for (var r2 = col.length - 1; r2 >= 0; r2--) {
      if (col[r2] === state.mine.hp) return upgradeBlockAt(state, c, r2, false, events);
    }
    return false;
  }

  function fortifyOneBlock(state, events) {
    var order = CONST.BUILD_ORDER;
    var i, c, col, r;
    for (i = 0; i < order.length; i++) {
      c = order[i]; col = state.mine.cols[c];
      for (r = col.length - 1; r >= 0; r--) if (col[r] < state.mine.hp) return upgradeBlockAt(state, c, r, false, events);
    }
    for (i = 0; i < order.length; i++) {
      c = order[i]; col = state.mine.cols[c];
      if (col.length < state.built[c] && addBlock(state.mine, c, 0)) return upgradeBlockAt(state, c, col.length - 1, false, events);
    }
    for (i = 0; i < order.length; i++) {
      c = order[i]; col = state.mine.cols[c];
      for (r = col.length - 1; r >= 0; r--) if (col[r] === state.mine.hp) return upgradeBlockAt(state, c, r, false, events);
    }
    return false;
  }

  function repairFort(state, iceCount, events) {
    var n = 0, iced = 0, c, r, col;
    for (c = 0; c < CONST.COLS; c++) {
      col = state.mine.cols[c];
      for (r = 0; r < col.length; r++) {
        if (col[r] < state.mine.hp) { col[r] = state.mine.hp; state.mine.gp[c * CONST.MAXH + r] = 0.6; n++; }
      }
      while (col.length < state.built[c]) { addBlock(state.mine, c, n * 0.07); n++; }
    }
    var order = CONST.BUILD_ORDER;
    for (var pass = 0; pass < CONST.MAXH && iced < (iceCount || 0); pass++) {
      for (var i = 0; i < order.length; i++) {
        if (iced >= iceCount) break;
        c = order[i]; col = state.mine.cols[c]; r = col.length - 1 - pass;
        if (r >= 0 && col[r] <= state.mine.hp) { upgradeBlockAt(state, c, r, true, events); iced++; }
      }
    }
    state.mine.growing = true;
    state.mine.dirty = true;
    return n + iced;
  }

  function packAt(state, c, quiet, events) {
    events = events || [];
    if (state.phase !== "build" || state.blocksLeft <= 0 || c < 0 || c >= CONST.COLS) return false;
    if (!addBlock(state.mine, c, 0)) return false;
    state.blocksLeft--;
    state.built[c]++;
    if (!quiet) {
      state.pxT = clamp(spotX(c), -CONST.XMAX, CONST.XMAX);
      state.buildCrouch = 1;
    }
    events.push({
      t: "pack", kind: "block", col: c, x: spotX(c), y: state.mine.cols[c].length * CONST.BH, z: CONST.WALL_Z,
      blocksLeft: state.blocksLeft, quiet: !!quiet
    });
    if (state.blocksLeft === 0 && state.phase === "build") {
      events.push({ t: "buildAllPacked" });
    }
    return true;
  }

  function finishBuild(state, events) {
    events = events || [];
    if (state.phase !== "build") return 0;
    state.phase = "pre";
    state.phaseEndsAtMs = 0;
    var extra = 0;
    var order = CONST.BUILD_ORDER;
    while (state.blocksLeft > 0) {
      var best = -1;
      for (var i = 0; i < order.length; i++) {
        var o = order[i];
        if (state.mine.cols[o].length < CONST.MAXH && (best < 0 || state.mine.cols[o].length < state.mine.cols[best].length)) {
          best = o;
        }
      }
      if (best < 0) break;
      addBlock(state.mine, best, extra * 0.06);
      state.built[best]++;
      state.blocksLeft--;
      extra++;
    }
    var iceUpgraded = false;
    if (extra === 0) {
      for (var j = 0; j < order.length; j++) {
        var col = order[j];
        if (state.mine.cols[col].length > 0) {
          iceUpgraded = upgradeBlockAt(state, col, state.mine.cols[col].length - 1, true, events);
          break;
        }
      }
    }
    state.pxT = clamp(Math.round(state.px / CONST.SPOT) * CONST.SPOT, -CONST.XMAX, CONST.XMAX);
    state.timeLeft = state.round1Sec;
    state.lastClockInt = -1;
    events.push({ t: "buildDone", extra: extra, iceUpgraded: iceUpgraded });
    return extra;
  }

  function startBuild(state, events) {
    events = events || [];
    state.phase = "build";
    state.bonus = false;
    setPhaseClock(state, state.buildSec);
    state.buildLeft = state.buildSec;
    state.lastClockInt = -1;
    events.push({ t: "buildStart", dur: state.buildSec });
  }

  function startFight(state, secs, isBonus, events) {
    events = events || [];
    var dur = secs > 0 ? +secs : state.round1Sec;
    state.bonus = !!isBonus;
    state.phase = "fight";
    setPhaseClock(state, dur);
    state.timeLeft = dur;
    state.lastClockInt = -1;
    state.cd = 0;
    for (var i = 0; i < state.foes.length; i++) {
      var f = state.foes[i];
      f.st = "down"; f.t = 0.4 + i * 0.7; f.thrown = true; f.wind = -1;
    }
    state.decoy.st = "down";
    state.decoy.t = state.bonus ? 5.5 : 7.5;
    state.decoy.y = CONST.DOWN_Y;
    events.push({ t: "fightStart", secs: dur, bonus: state.bonus });
  }

  function endQuiz(state, correct, total, events) {
    events = events || [];
    state.correct = correct || 0;
    state.total = total || 0;
    state.bonusSecs = bonusSeconds(state.total ? state.correct / state.total : 0);
    state.ammo = CONST.AMMO_MAX;
    state.timeLeft = state.bonusSecs;
    state.bonus = true;
    state.phase = "pre";
    state.phaseEndsAtMs = 0;
    var fixed = repairFort(state, state.correct, events);
    events.push({ t: "bonusReady", correct: state.correct, total: state.total, bonusSecs: state.bonusSecs, fixed: fixed });
    return state.bonusSecs;
  }

  function finishMatch(state, events) {
    events = events || [];
    state.phase = "end";
    state.ended = true;
    state.phaseEndsAtMs = 0;
    events.push({
      t: "matchEnd",
      hits: state.hits,
      bonusPts: state.bonusPts,
      bestStreak: state.bestStreak,
      correct: state.correct,
      total: state.total,
      bonusSecs: state.bonusSecs,
      blocked: state.blocked
    });
  }

  function giveMega(state, reason, events) {
    if (state.guard >= RULES.blocksPerMega) state.guard = 0;
    state.megaReady = true;
    events.push({ t: "megaReady", reason: reason || "guard" });
  }

  function autoAim(state) {
    var best = -1, bd = 1e9, lockDecoy = false;
    for (var i = 0; i < state.foes.length; i++) {
      var f = state.foes[i];
      if (f.y < -0.5 || f.st !== "up") continue;
      var d = Math.abs(f.x - state.px);
      if (d < bd) { bd = d; best = i; }
    }
    if (state.decoy.y >= -0.5 && state.decoy.st !== "hit") {
      var dd = Math.abs(state.decoy.x - state.px) - 0.35;
      if (dd < bd) { bd = dd; best = 3; lockDecoy = true; }
    }
    if (best < 0) {
      state.aim.x = state.px; state.aim.y = 1.2; state.aim.z = CONST.FW_Z; state.aim.foe = -1;
    } else if (lockDecoy) {
      state.aim.x = state.decoy.x; state.aim.y = state.decoy.y + 1.38; state.aim.z = CONST.FOE_Z + 0.15; state.aim.foe = 3;
    } else {
      var foe = state.foes[best];
      state.aim.x = foeAimX(foe);
      state.aim.y = foeAimY(foe) + Math.max(0, CONST.UP_Y - foe.y);
      state.aim.z = CONST.FOE_Z + 0.08;
      state.aim.foe = best;
    }
    return state.aim;
  }

  function doThrow(state, aimWorld, events) {
    if (state.selfQ) autoAim(state);
    else if (aimWorld) {
      state.aim.x = aimWorld.x;
      state.aim.y = aimWorld.y;
      state.aim.z = aimWorld.z;
      state.aim.foe = aimWorld.foe != null ? aimWorld.foe : -1;
    }
    state.queued = false;
    state.ammo--;
    state.cd = state.selfQ ? RULES.autoCool : CONST.COOL;
    state.throwQ = CONST.THROW_DELAY;
    state.qx = state.aim.x;
    state.qy = state.aim.y;
    state.qz = state.aim.z;
    state.qMega = state.megaReady ? 1 : 0;
    state.megaReady = false;
    if (state.guard >= RULES.blocksPerMega) giveMega(state, "guard", events);
    state.throwA = 0;
    events.push({
      t: "throwStart", x: state.qx, y: state.qy, z: state.qz,
      mega: !!state.qMega, ammo: state.ammo, self: state.selfQ
    });
  }

  function emitHint(state, text, speak, wiggleDuck, events) {
    if (state.T < state.hintT) return;
    state.hintT = state.T + 2.6;
    events.push({ t: "hint", text: text, speak: !!speak, wiggleDuck: !!wiggleDuck });
  }

  function requestThrow(state, self, aimWorld, events) {
    if (state.phase !== "fight") return false;
    if (state.ducking) { emitHint(state, "Let go of Duck to throw!", false, false, events); return false; }
    if (state.ammo <= 0) { emitHint(state, "Out of snowballs! Hold Duck to make more.", true, true, events); return false; }
    state.selfQ = !!self;
    if (state.cd > 0 || state.throwQ >= 0 || state.snowyT > 0) {
      state.queued = true;
      if (aimWorld && !state.selfQ) {
        state.aim.x = aimWorld.x; state.aim.y = aimWorld.y; state.aim.z = aimWorld.z; state.aim.foe = aimWorld.foe != null ? aimWorld.foe : -1;
      }
      return true;
    }
    doThrow(state, aimWorld, events);
    return true;
  }

  function addSidePts(state, pts) {
    var s = state.localSide || "A";
    state.sideScores[s] = (state.sideScores[s] || 0) + pts;
  }

  function onBlocked(state, x, y, z, events) {
    state.blocked++;
    var scored = false;
    if (!state.calm && state.guard < RULES.blocksPerMega) {
      state.guard++;
      scored = true;
      events.push({ t: "block", x: x, y: y, z: z, guard: state.guard, of: RULES.blocksPerMega });
      if (state.guard >= RULES.blocksPerMega && !state.megaReady) giveMega(state, "guard", events);
    } else {
      events.push({ t: "block", x: x, y: y, z: z, guard: state.guard, of: RULES.blocksPerMega, quiet: true });
    }
    return scored;
  }

  function hitDecoy(state, x, y, z, events) {
    state.decoy.st = "hit";
    state.decoy.t = 1.05;
    state.decoy.kb = 1;
    state.decoy.spin = 0;
    state.targetsHit++;
    state.bonusPts += 2;
    addSidePts(state, 2);
    events.push({ t: "hitDecoy", x: x, y: y, z: z, bonusPts: state.bonusPts, targetsHit: state.targetsHit });
  }

  function hitFoe(state, f, x, y, z, isSplash, events) {
    f.st = "hit"; f.t = 1.25; f.kb = 1; f.shook = false;
    state.hits++;
    addSidePts(state, 1);
    events.push({
      t: "hitFoe",
      foe: f.i,
      x: x, y: y, z: z,
      splash: !!isSplash,
      hits: state.hits,
      milestone5: state.hits === 5,
      milestone10: state.hits % 10 === 0,
      sharp: state.hits === CONST.SHARP_HITS
    });
  }

  function onPlayerHitSuccess(state, isMega, x, y, z, directFoe, directDecoy, tag, events) {
    state.streak++;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;
    if (state.streak > 0 && state.streak % 3 === 0) {
      if (!state.megaReady) giveMega(state, "streak", events);
    }
    events.push({ t: "streak", streak: state.streak, bestStreak: state.bestStreak, mega: !!isMega, tag: tag || (isMega ? "megaHit" : "hit") });
    if (isMega) {
      state.bonusPts += 2;
      addSidePts(state, 2);
      events.push({ t: "megaHit", x: x, y: y, z: z, bonusPts: state.bonusPts });
      fortifyOneBlock(state, events);
      for (var j = 0; j < state.foes.length; j++) {
        var o = state.foes[j];
        if (o === directFoe || o.y < -0.9 || o.st === "hit") continue;
        if (Math.hypot(o.x - x, CONST.FOE_Z - z) < 2.35) {
          hitFoe(state, o, o.x, headY(o) - 0.3, CONST.FOE_Z + 0.3, true, events);
        }
      }
      if (directDecoy !== state.decoy && state.decoy.y >= -0.75 && state.decoy.st !== "hit" &&
          Math.hypot(state.decoy.x - x, CONST.FOE_Z + 0.15 - z) < 2.35) {
        hitDecoy(state, state.decoy.x, state.decoy.y + 1.38, CONST.FOE_Z + 0.2, events);
      }
    }
  }

  function playerHit(state, x, y, z, events) {
    state.taken++;
    var startedShake = false;
    var brokeStreak = false;
    if (!state.calm) {
      if (state.snowyT <= 0) { state.snowyT = RULES.shakeOff; startedShake = true; }
      if (state.streak > 0) { state.streak = 0; brokeStreak = true; }
    }
    events.push({ t: "hitPlayer", x: x, y: y, z: z, startedShake: startedShake, calm: state.calm });
    if (brokeStreak) events.push({ t: "streakBreak", reason: "hitPlayer" });
  }

  function chipBlock(state, fort, c, x, y, z, dirZ, dmg, events) {
    if (c < 0 || c >= CONST.COLS) return;
    var col = fort.cols[c];
    if (!col.length) return;
    var top = col.length - 1;
    var wasIce = col[top] > fort.hp;
    col[top] -= (dmg || 1);
    var fortKey = fort === state.theirs ? "theirs" : "mine";
    var broken = col[top] <= 0;
    if (broken) {
      col.pop();
    } else {
      fort.gp[c * CONST.MAXH + top] = 0.72;
      fort.growing = true;
    }
    fort.dirty = true;
    events.push({
      t: "chipBlock",
      fort: fortKey,
      col: c,
      row: top,
      x: x, y: y, z: z,
      dirZ: dirZ,
      broken: broken,
      wasIce: wasIce
    });
  }

  function megaSplashAt(state, x, y, z, r, tag, events) {
    for (var j = 0; j < state.foes.length; j++) {
      var f = state.foes[j];
      if (f.y < -0.9 || f.st === "hit") continue;
      if (Math.hypot(f.x - x, CONST.FOE_Z - z) < r) {
        hitFoe(state, f, f.x, headY(f) - 0.3, CONST.FOE_Z + 0.3, false, events);
        onPlayerHitSuccess(state, true, x, y, z, f, null, tag, events);
        return true;
      }
    }
    if (state.decoy.y >= -0.75 && state.decoy.st !== "hit" &&
        Math.hypot(state.decoy.x - x, CONST.FOE_Z + 0.15 - z) < r) {
      hitDecoy(state, state.decoy.x, state.decoy.y + 1.38, CONST.FOE_Z + 0.2, events);
      onPlayerHitSuccess(state, true, x, y, z, null, state.decoy, "hitTarget", events);
      return true;
    }
    return false;
  }

  function stepBalls(state, dt, events) {
    var ducking = state.duckAmt > 0.55;
    var myCol = colAt(state.px);
    var wallOK = myCol >= 0 && state.mine.cols[myCol].length >= 2;
    state.playerBallInAir = false;

    for (var i = 0; i < CONST.NB; i++) {
      var b = state.balls[i];
      if (!b.on) continue;
      var pz = b.z, isMega = b.mega;
      var t = (b.t += dt);
      var x = b.x0 + b.vx * t;
      var y = b.y0 + b.vy * t - 0.5 * CONST.GRAV * t * t;
      var z = b.z0 + b.vz * t;
      b.x = x; b.y = y; b.z = z;
      var kill = false;

      if (b.own === 0) {
        var front = CONST.FW_Z + CONST.WALL_FRONT_OFF;
        if (pz > front && z <= front && y < wallH(state.theirs, x)) {
          var wc = colAt(x);
          chipBlock(state, state.theirs, wc, x, y, front, 1, isMega ? 2 : 1, events);
          if (isMega) {
            if (wc > 0) chipBlock(state, state.theirs, wc - 1, x - CONST.SPOT, y, front, 1, 1, events);
            if (wc >= 0 && wc < CONST.COLS - 1) chipBlock(state, state.theirs, wc + 1, x + CONST.SPOT, y, front, 1, 1, events);
            if (!megaSplashAt(state, x, y, front, 2.25, "megaHit", events)) {
              state.bonusPts += 2;
              addSidePts(state, 2);
              fortifyOneBlock(state, events);
              events.push({ t: "megaSmash", x: x, y: y, z: front, bonusPts: state.bonusPts });
              if (state.streak > 0) { state.streak = 0; events.push({ t: "streakBreak", reason: "wall" }); }
            }
          } else if (state.streak > 0) {
            state.streak = 0;
            events.push({ t: "streakBreak", reason: "wall" });
            events.push({ t: "miss", x: x, y: y, z: front, reason: "wall" });
          }
          kill = true;
        }
        if (!kill && state.decoy.y >= -0.75 && state.decoy.st !== "hit") {
          var rx = isMega ? 1.6 : (state.young ? 0.92 : 0.8);
          var ymin = isMega ? state.decoy.y + 0.3 : state.decoy.y + 0.55;
          var ymax = isMega ? state.decoy.y + 3.0 : state.decoy.y + 2.55;
          if (Math.abs(z - (CONST.FOE_Z + 0.15)) < (isMega ? 0.85 : 0.65) && Math.abs(x - state.decoy.x) < rx && y > ymin && y < ymax) {
            hitDecoy(state, x, y, z + 0.2, events);
            onPlayerHitSuccess(state, isMega, x, y, z + 0.2, null, state.decoy, "hitTarget", events);
            kill = true;
          }
        }
        for (var j = 0; j < state.foes.length && !kill; j++) {
          var f = state.foes[j];
          if (f.y < -0.9 || f.st === "hit") continue;
          var frx = isMega ? (state.young ? 1.65 : 1.55) : (state.young ? 0.82 : 0.72);
          var fymin = isMega ? f.y + 0.5 : f.y + 0.95;
          var fymax = isMega ? f.y + 3.5 : f.y + 3.1;
          if (Math.abs(z - CONST.FOE_Z) < (isMega ? 0.85 : 0.6) && Math.abs(x - f.x) < frx && y > fymin && y < fymax) {
            hitFoe(state, f, x, y, z + 0.3, false, events);
            onPlayerHitSuccess(state, isMega, x, y, z + 0.3, f, null, "hitFoe", events);
            kill = true;
          }
        }
        if (!kill && z < -18) {
          if (state.streak > 0) { state.streak = 0; events.push({ t: "streakBreak", reason: "far" }); }
          events.push({ t: "miss", x: x, y: y, z: z, reason: "far" });
          kill = true;
        }
      } else {
        var mFront = CONST.WALL_Z - CONST.WALL_FRONT_OFF;
        if (pz < mFront && z >= mFront) {
          var mc = colAt(x), mh = wallH(state.mine, x);
          var shield = ducking && wallOK && Math.abs(x - state.px) < 0.95;
          if (y < mh || shield) {
            chipBlock(state, state.mine, shield ? myCol : mc, x, Math.min(y, mh), mFront, -1, 1, events);
            if (shield) onBlocked(state, x, y, mFront, events);
            kill = true;
          }
        }
        if (!kill && pz < CONST.KID_Z && z >= CONST.KID_Z && state.phase === "fight" &&
            Math.abs(x - state.px) < 0.68 && y > 0.2 && y < (ducking ? 1.45 : 2.75)) {
          playerHit(state, x, y, z, events);
          kill = true;
        }
        if (!kill && z > 14) kill = true;
      }

      if (!kill && y < 0.05) {
        if (b.own === 0 && isMega && z < -1.5 && z > -8.5) {
          if (!megaSplashAt(state, x, 0.6, z, 2.2, "megaHit", events)) {
            if (state.streak > 0) { state.streak = 0; events.push({ t: "streakBreak", reason: "ground" }); }
            events.push({ t: "miss", x: x, y: 0.08, z: z, mega: true, reason: "ground" });
          }
        } else if (b.own === 0 && state.streak > 0) {
          state.streak = 0;
          events.push({ t: "streakBreak", reason: "ground" });
          events.push({ t: "miss", x: x, y: 0.08, z: z, reason: "ground" });
        }
        events.push({ t: "groundHit", own: b.own, x: x, z: z, mega: isMega });
        kill = true;
      }

      if (kill) {
        b.on = false; b.mega = false;
      } else if (b.own === 0) {
        state.playerBallInAir = true;
      }
    }
  }

  function foeThrow(state, f, events) {
    var spread = state.young ? 1.5 : state.bonus ? 0.9 : 1.2;
    var flightT = state.young ? 1.2 : state.bonus ? 0.85 : 1.0;
    var playerTy = state.duckAmt > 0.5 ? state.playerHipY * 0.88 : state.playerShY + 0.15;
    var tx = state.px + rand(state, -spread, spread);
    var ty = rand(state, playerTy - 0.18, playerTy + 0.22);
    var fHandY = f.y + (f.shY + f.ua * 0.7) * CONST.FOE_S;
    var sx = f.x + 0.42, sz = CONST.FOE_Z + 0.4;
    spawnBall(state, 1, sx, fHandY, sz, tx, ty, CONST.KID_Z, flightT, false);
    events.push({ t: "throw", own: 1, foe: f.i, x: sx, y: fHandY, z: sz, tx: tx, ty: ty, tz: CONST.KID_Z, mega: false });
  }

  function stepFoes(state, dt, events) {
    var live = state.phase === "fight";
    for (var i = 0; i < state.foes.length; i++) {
      var f = state.foes[i];
      f.t -= dt;
      if (f.st === "down") {
        if (f.y < CONST.DOWN_Y + 0.15 && nextRand(state) < dt * 0.6) {
          f.x = clamp(f.home + rand(state, -0.7, 0.7), -3.3, 3.3);
        }
        if (live && f.y < CONST.DOWN_Y + 0.15 && nextRand(state) < dt * 0.45) {
          events.push({ t: "foePack", foe: i, x: f.x, y: wallH(state.theirs, f.x) + 0.15, z: CONST.FW_Z - 0.55 });
        }
        if (f.t <= 0 && live) { f.st = "peek"; f.t = rand(state, 0.4, 0.65); }
      } else if (f.st === "peek") {
        if (f.t <= 0) {
          f.st = "up";
          f.t = (state.calm ? rand(state, 2.6, 4.0) : state.bonus ? rand(state, 1.6, 2.3) : rand(state, 2.2, 3.2)) + (state.young ? 0.5 : 0);
          f.thrown = state.calm;
          f.throwAt = f.t - (state.bonus ? rand(state, 0.35, 0.65) : rand(state, 0.6, 1.1));
          f.wind = -1;
          events.push({ t: "foeUp", foe: i });
        }
      } else if (f.st === "up") {
        if (!state.calm) {
          if (!f.thrown && f.t <= f.throwAt && f.wind < 0) {
            f.wind = 0.24;
            events.push({ t: "foeWind", foe: i });
          }
          if (f.wind >= 0) {
            f.wind -= dt;
            if (f.wind < 0) { f.thrown = true; if (live) foeThrow(state, f, events); }
          }
        }
        if (f.thrown && nextRand(state) < dt * (state.calm ? 0.35 : 0.5)) {
          events.push({ t: "foeEmote", foe: i, emote: nextRand(state) < 0.5 ? "wave" : "hop" });
        }
        if (f.t <= 0) {
          f.st = "down";
          f.t = state.calm ? rand(state, 1.0, 2.2) : state.bonus ? rand(state, 0.8, 1.6) : rand(state, 1.4, 2.8);
        }
      } else if (f.st === "hit") {
        if (!f.shook && f.t <= 0.62) {
          f.shook = true;
          events.push({ t: "foeShake", foe: i, x: f.x, y: headY(f), z: CONST.FOE_Z + 0.5 });
        }
        if (f.t <= 0) { f.st = "down"; f.t = 2.0; }
      }
      var goal = f.st === "up" || (f.st === "hit" && f.t > 0.15) ? CONST.UP_Y : f.st === "peek" ? CONST.PEEK_Y + wallH(state.theirs, f.x) : CONST.DOWN_Y;
      f.y += (goal - f.y) * Math.min(1, dt * (goal > f.y ? (state.bonus ? 13 : 11) : 8));
      f.kb = Math.max(0, f.kb - dt * 2.2);
    }

    var d = state.decoy;
    d.t -= dt;
    if (d.st === "down") {
      if (d.t <= 0 && live) {
        var leftDist = 9, rightDist = 9;
        for (var j = 0; j < state.foes.length; j++) {
          var fj = state.foes[j];
          if (fj.y > -1.2) {
            leftDist = Math.min(leftDist, Math.abs(fj.x + CONST.DECOY_X));
            rightDist = Math.min(rightDist, Math.abs(fj.x - CONST.DECOY_X));
          }
        }
        d.x = rightDist >= leftDist ? CONST.DECOY_X : -CONST.DECOY_X;
        d.st = "peek"; d.t = 0.35;
      }
    } else if (d.st === "peek") {
      if (d.t <= 0) {
        d.st = "up";
        d.t = (state.calm || state.young ? 5.2 : state.bonus ? 3.6 : 4.2);
        d.spin = 0;
        events.push({ t: "decoyUp", x: d.x, y: CONST.UP_Y + 1.6, z: CONST.FOE_Z + 0.2 });
      }
    } else if (d.st === "up") {
      d.sparkT -= dt;
      if (d.sparkT <= 0) {
        d.sparkT = 0.42;
        events.push({ t: "decoySpark", x: d.x, y: d.y + 2.05, z: CONST.FOE_Z + 0.25 });
      }
      if (d.t <= 0 || !live) { d.st = "down"; d.t = state.bonus ? rand(state, 7.5, 10.5) : rand(state, 10.5, 14.5); }
    } else if (d.st === "hit") {
      d.kb = Math.max(0, d.kb - dt * 1.9);
      d.spin += dt * 13;
      if (d.t <= 0) { d.st = "down"; d.t = state.bonus ? rand(state, 8, 11) : rand(state, 11, 15); }
    }
    var dGoal = d.st === "up" || (d.st === "hit" && d.t > 0.2) ? CONST.UP_Y + 0.14 : d.st === "peek" ? CONST.PEEK_Y + 1.1 : CONST.DOWN_Y;
    d.y += (dGoal - d.y) * Math.min(1, dt * (dGoal > d.y ? 12 : 8));
  }

  function regenEnemyFort(state, dt, events) {
    state.regenT -= dt;
    if (state.regenT > 0) return;
    state.regenT = state.bonus ? 3.0 : 4.0;
    for (var c = 0; c < CONST.COLS; c++) {
      var col = state.theirs.cols[c];
      if (col.length && col[col.length - 1] < state.theirs.hp) {
        col[col.length - 1] = state.theirs.hp;
        state.theirs.gp[c * CONST.MAXH + col.length - 1] = 0.6;
        state.theirs.growing = true;
        state.theirs.dirty = true;
        events.push({ t: "enemyFortRepair", col: c });
        return;
      }
    }
    var worst = -1, gap = 0;
    for (var c2 = 0; c2 < CONST.COLS; c2++) {
      var g = CONST.FOE_BASE[c2] - state.theirs.cols[c2].length;
      if (g > gap) { gap = g; worst = c2; }
    }
    if (worst >= 0) addBlock(state.theirs, worst, 0);
  }

  function stepFortGrowth(fort, dt) {
    if (!fort.growing) return;
    fort.growing = false;
    for (var k = 0; k < fort.gp.length; k++) {
      if (fort.gp[k] < 1) {
        fort.gp[k] = Math.min(1, fort.gp[k] + dt * 3.6);
        fort.growing = true;
      }
    }
    fort.dirty = true;
  }

  /** Advance simulation by dt seconds (simulation clock) using wall-clock phaseEndsAtMs for round timers. */
  function step(state, dt, input) {
    var events = [];
    if (state.ended) return events;
    input = input || {};
    var nowMs = state._clock.now();
    var wallDt = Math.max(0, nowMs - state.lastClockMs);
    state.lastClockMs = nowMs;
    if (!(dt > 0)) {
      if (state.phaseEndsAtMs > 0) state.phaseEndsAtMs += wallDt;
      return events;
    }
    if (state.timeScale !== 1 && state.phaseEndsAtMs > 0) {
      state.phaseEndsAtMs -= wallDt * (state.timeScale - 1);
    }

    var sDt = dt * state.timeScale;
    state.T += sDt;

    if (input.handPos) {
      state.handPos.x = input.handPos.x;
      state.handPos.y = input.handPos.y;
      state.handPos.z = input.handPos.z;
    }

    if (state.phase === "build") {
      if (input.packCol != null && input.packCol >= 0) packAt(state, input.packCol, !!input.quiet, events);
      if (input.readyReq) finishBuild(state, events);
    }

    if (input.slideX != null) {
      state.pxT = clamp(input.slideX, -CONST.XMAX, CONST.XMAX);
    } else if (input.moveX && state.phase !== "build") {
      state.pxT = clamp(state.pxT + input.moveX * 4.2 * sDt, -CONST.XMAX, CONST.XMAX);
    }

    var ox = state.px;
    state.px += (state.pxT - state.px) * Math.min(1, sDt * (state.phase === "build" ? 6 : 9));
    if (Math.abs(state.pxT - state.px) < 0.002) state.px = state.pxT;
    state.moveAmt += ((Math.abs(state.px - ox) > sDt * 0.4 ? 1 : 0) - state.moveAmt) * Math.min(1, sDt * 10);

    var ducking = (state.phase === "fight" || state.phase === "pre") && !!input.duck;
    state.ducking = ducking;
    if (state.snowyT > 0) state.snowyT = Math.max(0, state.snowyT - sDt);
    state.duckAmt += ((ducking ? 1 : 0) - state.duckAmt) * Math.min(1, sDt * 14);
    var aimingNow = !!input.aimShow && state.phase === "fight" && !ducking && state.duckAmt < 0.3 && state.throwQ < 0;
    state.aimBlend += ((aimingNow ? 1 : 0) - state.aimBlend) * Math.min(1, sDt * 18);

    var near = Math.abs(state.pxT - state.px) < 0.4;
    if (near) state.buildCrouch = Math.max(0, state.buildCrouch - sDt * 2.2);
    var targetZ = (state.phase === "build" ? 4.65 : CONST.KID_Z) - 0.38 * state.duckAmt;
    state.kidZ += (targetZ - state.kidZ) * Math.min(1, sDt * 9);

    state.fortPacking = false;
    if (ducking && state.duckAmt > 0.7 && state.phase === "fight" && state.snowyT <= 0) {
      if (state.ammo < CONST.AMMO_MAX) {
        state.fortPackT = 0;
        state.packT += sDt;
        if (state.packT >= CONST.PACK_S) {
          state.packT -= CONST.PACK_S;
          state.ammo++;
          events.push({ t: "pack", kind: "ammo", ammo: state.ammo, full: state.ammo === CONST.AMMO_MAX, x: state.handPos.x, y: state.handPos.y, z: state.handPos.z });
          if (state.ammo === CONST.AMMO_MAX) state.packT = 0;
        }
      } else {
        var fc = clamp(Math.round(state.px / CONST.SPOT + 3), 0, CONST.COLS - 1);
        var col = state.mine.cols[fc];
        var canFort = col.length < state.built[fc] || col.some(function (hp) { return hp <= state.mine.hp; });
        if (canFort) {
          state.fortPacking = true;
          state.fortPackT += sDt;
          if (state.fortPackT >= CONST.FORT_PACK_S) {
            state.fortPackT -= CONST.FORT_PACK_S;
            fortifyColumn(state, fc, events);
          }
        } else {
          state.fortPackT = 0;
        }
      }
    } else if (!ducking) {
      state.packT = 0;
      state.fortPackT = 0;
    }

    if (input.throwReq || input.selfAimReq) {
      requestThrow(state, !!input.selfAimReq, input.aimWorld, events);
    }

    if (state.cd > 0) state.cd -= sDt;
    if (state.throwQ >= 0) {
      state.throwQ -= sDt;
      if (state.throwQ < 0) {
        var hx = state.handPos.x, hy = state.handPos.y, hz = state.handPos.z;
        spawnBall(state, 0, hx, hy, hz, state.qx, state.qy, state.qz, throwTime(state.qx, state.qz, hx, hz), !!state.qMega);
        events.push({ t: "throw", own: 0, x: hx, y: hy, z: hz, tx: state.qx, ty: state.qy, tz: state.qz, mega: !!state.qMega });
      }
    }
    if (state.throwA >= 0) {
      state.throwA += sDt;
      if (state.throwA > 0.45) state.throwA = -1;
    }
    if (state.queued && state.cd <= 0 && state.throwQ < 0 && state.snowyT <= 0) {
      if (state.phase === "fight" && state.ammo > 0 && !ducking) doThrow(state, input.aimWorld, events);
      else state.queued = false;
    }

    if (state.phase === "build") {
      state.buildLeft = remainingSec(state, nowMs);
      var bClock = Math.floor(state.buildLeft);
      if (bClock !== state.lastClockInt) {
        state.lastClockInt = bClock;
        events.push({ t: "clock", phase: "build", secs: state.buildLeft, tick: state.buildLeft <= 5 && state.buildLeft > 0 });
      }
      if (state.buildLeft <= 0) finishBuild(state, events);
    } else if (state.phase === "fight") {
      state.timeLeft = remainingSec(state, nowMs);
      var fClock = Math.ceil(state.timeLeft);
      if (fClock !== state.lastClockInt) {
        state.lastClockInt = fClock;
        events.push({ t: "clock", phase: "fight", secs: state.timeLeft, tick: state.timeLeft <= 5 && state.timeLeft > 0 });
      }
      regenEnemyFort(state, sDt, events);
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        state.phase = "over";
        events.push({ t: "phaseEnd", phase: "fight", bonus: state.bonus });
      }
    }

    stepFoes(state, sDt, events);
    stepBalls(state, sDt, events);
    stepFortGrowth(state.mine, sDt);
    stepFortGrowth(state.theirs, sDt);
    return events;
  }

  /** Test/HUD-friendly plain snapshot matching SD_SNOW_TEST.state. */
  function snapshot(state, extra) {
    return {
      phase: state.phase,
      mode: state.mode,
      autoSteered: state.autoSteered,
      time: +state.timeLeft.toFixed(1),
      hits: state.hits,
      taken: state.taken,
      blocked: state.blocked,
      ammo: state.ammo,
      duck: state.ducking,
      blocksLeft: state.blocksLeft,
      correct: state.correct,
      total: state.total,
      bonusSecs: state.bonusSecs,
      calm: state.calm,
      streak: state.streak,
      bestStreak: state.bestStreak,
      megaReady: state.megaReady,
      guard: state.guard,
      snowy: state.snowyT > 0,
      bonusPts: state.bonusPts,
      targetsHit: state.targetsHit,
      iceBlocks: countIceBlocks(state),
      extra: extra || ""
    };
  }

  var api = {
    RULES: RULES,
    CONST: CONST,
    bonusSeconds: bonusSeconds,
    mulberry32: mulberry32,
    spotX: spotX,
    colAt: colAt,
    wallH: wallH,
    throwTime: throwTime,
    headY: headY,
    foeAimX: foeAimX,
    foeAimY: foeAimY,
    resolveMode: resolveMode,
    shuffleSides: shuffleSides,
    sideOf: sideOf,
    createMatch: createMatch,
    startBuild: startBuild,
    packAt: packAt,
    finishBuild: finishBuild,
    startFight: startFight,
    endQuiz: endQuiz,
    finishMatch: finishMatch,
    requestThrow: requestThrow,
    autoAim: autoAim,
    hitFoe: hitFoe,
    hitDecoy: hitDecoy,
    playerHit: playerHit,
    onPlayerHitSuccess: onPlayerHitSuccess,
    fortifyColumn: fortifyColumn,
    fortifyOneBlock: fortifyOneBlock,
    repairFort: repairFort,
    upgradeBlockAt: upgradeBlockAt,
    giveMega: giveMega,
    countIceBlocks: countIceBlocks,
    step: step,
    snapshot: snapshot
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && root.SD) root.SD.SnowRules = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
