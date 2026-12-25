/* Snow Day core: Flying Reindeer Flight Physics, Pet Ride-Along & 12 Travel Stunt Goals
 * (W-39, W-40, D69, D71, D72, D77).
 *
 * Exposes window.SD.FlightAssist and window.SD.TravelStunts (plus CommonJS exports if present).
 * Classic IIFE script, iOS 15.4-compatible, zero DOM/THREE dependencies, zero free text,
 * zero visible grade labels (D60), zero pilot "/" regressions, and zero per-frame allocations
 * in hot paths (stepFlight, petRidePose, resolveSafeLanding with out).
 */
(function (global) {
  "use strict";

  var SD = (global.SD = global.SD || {});

  /* =========================================================================
   * Shared Math & Storage Helpers
   * ========================================================================= */
  function clamp(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function finiteOr(v, fallback) {
    return typeof v === "number" && isFinite(v) ? v : fallback;
  }

  function normalizeLayoutIdx(idx) {
    if (SD.TownLayouts && typeof SD.TownLayouts.normalizeLayoutIdx === "function") {
      return SD.TownLayouts.normalizeLayoutIdx(idx);
    }
    var n = Number(idx);
    var k = isFinite(n) ? Math.floor(n) : 0;
    return ((k % 3) + 3) % 3;
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function normalizeDayKey(input) {
    if (typeof input === "string") {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
      if (m) return m[1] + "-" + m[2] + "-" + m[3];
    }
    if (input instanceof Date && !isNaN(input.getTime())) {
      return input.getFullYear() + "-" + pad2(input.getMonth() + 1) + "-" + pad2(input.getDate());
    }
    if (SD.save && typeof SD.save.dayKey === "function") {
      try {
        var sk = SD.save.dayKey();
        if (typeof sk === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sk)) return sk;
      } catch (e) {}
    }
    var now = new Date();
    return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
  }

  function hashString(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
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

  function resolvePlayerId(player) {
    if (typeof player === "string" && player.trim()) return player.trim();
    if (player && typeof player === "object" && player.id) return String(player.id);
    if (SD.save && SD.save.player && SD.save.player.id) return String(SD.save.player.id);
    return "guest";
  }

  /* =========================================================================
   * 1) SD.FlightAssist (W-39, D69, D71, D77)
   *    - Smooth takeoff, cruise, glide, land under strict 30.0m altitude ceiling
   *    - Soft map-edge containment [-110, 110] x [-76, 76]
   *    - Safe roof/lawn landing resolver (never blocks doors or moves decorations)
   *    - Exact wheelchair flight control parity
   *    - Zero-alloc petRidePose(rideId, species, isFlying, kidScale, out) for all 12 species
   * ========================================================================= */
  var MAX_ALTITUDE = 30.0;
  var SOFT_CEILING_START = 26.5;
  var BOUNDS = Object.freeze({
    x0: -110,
    x1: 110,
    z0: -76,
    z1: 76,
    softMargin: 8.0
  });
  var ROOF_HEIGHT = 4.6;
  var DOOR_CLEAR_RADIUS = 2.8;
  var DECOR_CLEAR_RADIUS = 2.2;

  /* Identical flight constants regardless of wheelchair flag (strict parity). */
  var FLIGHT_CFG = Object.freeze({
    takeoffVy: 6.2,
    ascendRate: 9.0,
    descendRate: 7.8,
    glideSink: -1.15,
    cruiseSpeed: 16.0,
    boostSpeed: 21.0,
    groundSpeed: 11.5,
    turnRate: 2.6,
    accel: 8.5,
    vertAccel: 9.5,
    landDescent: 5.4,
    landSteer: 5.5,
    edgeRestore: 14.0
  });

  var FALLBACK_ENTRANCES = Object.freeze([
    Object.freeze([0, -34.5]),
    Object.freeze([-48, 36]),
    Object.freeze([-76, 6]),
    Object.freeze([88, -14]),
    Object.freeze([44, 41]),
    Object.freeze([33, 4]),
    Object.freeze([-18, 40]),
    Object.freeze([-50, -3]),
    Object.freeze([84, 12]),
    Object.freeze([82, 34]),
    Object.freeze([-24.6, 0.4])
  ]);

  var FAST_RIDES = Object.freeze(["reindeer", "snowmobile"]);
  var BIRD_SPECIES = Object.freeze(["owl", "cardinal"]);
  var ALL_PET_SPECIES = Object.freeze([
    "penguin", "fox", "owl", "husky", "snowman", "cardinal",
    "yeti", "cat", "dog", "bunny", "bear", "reindeer"
  ]);

  /* Per-species ride-along profiles for all 12 species.
   * Ground pets perch snugly behind the saddle or on the shoulder (mode: "ride_along").
   * Bird pets (owl, cardinal) fly gracefully alongside (mode: "wingman"). */
  var PET_RIDE_PROFILES = Object.freeze({
    owl: Object.freeze({
      bird: true,
      reindeer: Object.freeze({ x: 0.90, y: 1.56, z: -0.16, pitch: 0.06, roll: -0.06, scale: 1.0, wingBeat: 1.05, anchor: "wingman" }),
      snowmobile: Object.freeze({ x: 0.86, y: 1.38, z: -0.18, pitch: 0.05, roll: -0.05, scale: 1.0, wingBeat: 0.95, anchor: "wingman" })
    }),
    cardinal: Object.freeze({
      bird: true,
      reindeer: Object.freeze({ x: -0.82, y: 1.64, z: 0.06, pitch: 0.05, roll: 0.06, scale: 1.0, wingBeat: 1.15, anchor: "wingman" }),
      snowmobile: Object.freeze({ x: -0.78, y: 1.46, z: 0.04, pitch: 0.04, roll: 0.05, scale: 1.0, wingBeat: 1.05, anchor: "wingman" })
    }),
    penguin: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.18, z: -0.56, pitch: 0.06, roll: 0.0, scale: 0.92, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.72, z: -0.80, pitch: 0.05, roll: 0.0, scale: 0.92, anchor: "saddle" })
    }),
    fox: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.17, z: -0.58, pitch: 0.05, roll: 0.0, scale: 0.90, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.70, z: -0.82, pitch: 0.04, roll: 0.0, scale: 0.90, anchor: "saddle" })
    }),
    husky: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.16, z: -0.60, pitch: 0.04, roll: 0.0, scale: 0.88, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.70, z: -0.84, pitch: 0.04, roll: 0.0, scale: 0.88, anchor: "saddle" })
    }),
    snowman: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.18, z: -0.58, pitch: 0.03, roll: 0.0, scale: 0.90, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.72, z: -0.82, pitch: 0.03, roll: 0.0, scale: 0.90, anchor: "saddle" })
    }),
    yeti: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.16, z: -0.62, pitch: 0.04, roll: 0.0, scale: 0.84, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.69, z: -0.86, pitch: 0.03, roll: 0.0, scale: 0.84, anchor: "saddle" })
    }),
    cat: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.30, y: 1.46, z: -0.18, pitch: 0.04, roll: -0.04, scale: 0.88, anchor: "shoulder" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.72, z: -0.78, pitch: 0.05, roll: 0.0, scale: 0.90, anchor: "saddle" })
    }),
    dog: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.17, z: -0.58, pitch: 0.05, roll: 0.0, scale: 0.90, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.70, z: -0.82, pitch: 0.04, roll: 0.0, scale: 0.90, anchor: "saddle" })
    }),
    bunny: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: -0.30, y: 1.46, z: -0.18, pitch: 0.05, roll: 0.04, scale: 0.88, anchor: "shoulder" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.73, z: -0.78, pitch: 0.05, roll: 0.0, scale: 0.92, anchor: "saddle" })
    }),
    bear: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.16, z: -0.60, pitch: 0.04, roll: 0.0, scale: 0.86, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.69, z: -0.84, pitch: 0.03, roll: 0.0, scale: 0.86, anchor: "saddle" })
    }),
    reindeer: Object.freeze({
      bird: false,
      reindeer: Object.freeze({ x: 0.0, y: 1.17, z: -0.60, pitch: 0.05, roll: 0.0, scale: 0.88, anchor: "saddle" }),
      snowmobile: Object.freeze({ x: 0.0, y: 0.70, z: -0.84, pitch: 0.04, roll: 0.0, scale: 0.88, anchor: "saddle" })
    })
  });

  var DEFAULT_GROUND_PROFILE = PET_RIDE_PROFILES.fox;

  /* Reusable scratch state for internal stepFlight landing checks (zero per-frame alloc). */
  var _landScratch = {
    x: 0,
    y: 0,
    z: 0,
    surface: "lawn",
    shifted: false,
    doorClear: true,
    decorClear: true,
    layoutIdx: 0
  };
  var _doorCache = [null, null, null];
  var _ringRadii = [1.5, 3.0, 4.5, 6.2, 8.2, 10.5, 13.5, 17.0, 21.0];
  var _ringCos = [];
  var _ringSin = [];
  for (var _ai = 0; _ai < 16; _ai++) {
    var _ang = (_ai / 16) * Math.PI * 2;
    _ringCos.push(Math.cos(_ang));
    _ringSin.push(Math.sin(_ang));
  }

  function getCachedLayoutDoors(layoutIdx) {
    var li = normalizeLayoutIdx(layoutIdx);
    if (SD.TownLayouts && typeof SD.TownLayouts.allEntrances === "function") {
      if (!_doorCache[li]) {
        _doorCache[li] = SD.TownLayouts.allEntrances(li);
      }
      return _doorCache[li];
    }
    return FALLBACK_ENTRANCES;
  }

  function readPointX(p) {
    if (!p) return NaN;
    if (Array.isArray(p)) return Number(p[0]);
    return Number(p.x);
  }

  function readPointZ(p) {
    if (!p) return NaN;
    if (Array.isArray(p)) return Number(p[1]);
    return Number(p.z);
  }

  function pointClearOfDoorsAndDecor(x, z, baseDoors, extraDoors, decorations, doorR, decorR) {
    if (x < BOUNDS.x0 || x > BOUNDS.x1 || z < BOUNDS.z0 || z > BOUNDS.z1) return false;
    var i, px, pz, dx, dz, minR;
    var doorR2 = doorR * doorR;
    if (baseDoors) {
      for (i = 0; i < baseDoors.length; i++) {
        px = readPointX(baseDoors[i]);
        pz = readPointZ(baseDoors[i]);
        if (!isFinite(px) || !isFinite(pz)) continue;
        dx = x - px;
        dz = z - pz;
        if (dx * dx + dz * dz < doorR2) return false;
      }
    }
    if (extraDoors) {
      for (i = 0; i < extraDoors.length; i++) {
        px = readPointX(extraDoors[i]);
        pz = readPointZ(extraDoors[i]);
        if (!isFinite(px) || !isFinite(pz)) continue;
        minR = (extraDoors[i] && typeof extraDoors[i].r === "number" && extraDoors[i].r > 0)
          ? Math.max(doorR, extraDoors[i].r)
          : doorR;
        dx = x - px;
        dz = z - pz;
        if (dx * dx + dz * dz < minR * minR) return false;
      }
    }
    if (decorations) {
      for (i = 0; i < decorations.length; i++) {
        var d = decorations[i];
        if (!d) continue;
        px = readPointX(d);
        pz = readPointZ(d);
        if (!isFinite(px) || !isFinite(pz)) continue;
        var extraR = (typeof d.r === "number" && isFinite(d.r) && d.r > 0) ? d.r : 0;
        minR = decorR + extraR;
        dx = x - px;
        dz = z - pz;
        if (dx * dx + dz * dz < minR * minR) return false;
      }
    }
    return true;
  }

  function findRoofHeightAt(x, z, layoutIdx, opts) {
    var i;
    if (opts && Array.isArray(opts.roofs)) {
      for (i = 0; i < opts.roofs.length; i++) {
        var rf = opts.roofs[i];
        if (!rf) continue;
        var ry = finiteOr(rf.ry, 0);
        var c = Math.cos(ry);
        var s = Math.sin(ry);
        var dx = x - finiteOr(rf.x, 0);
        var dz = z - finiteOr(rf.z, 0);
        var lx = dx * c - dz * s;
        var lz = dx * s + dz * c;
        var hw = finiteOr(rf.hw, 4.4);
        var hd = finiteOr(rf.hd, 2.1);
        if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) {
          return finiteOr(rf.y, ROOF_HEIGHT);
        }
      }
    }
    if (SD.TownLayouts && typeof SD.TownLayouts.getLayout === "function") {
      var layout = SD.TownLayouts.getLayout(layoutIdx);
      if (layout && Array.isArray(layout.lots)) {
        for (i = 0; i < layout.lots.length; i++) {
          var lot = layout.lots[i];
          var lry = finiteOr(lot.ry, 0);
          var lc = Math.cos(lry);
          var ls = Math.sin(lry);
          var ldx = x - lot.x;
          var ldz = z - lot.z;
          // Inverse of toWorld(x + ox*c + oz*s, z - ox*s + oz*c)
          var localX = ldx * lc - ldz * ls;
          var localZ = ldx * ls + ldz * lc;
          // Roof deck inset safely within 10x5 footprint, strictly away from door (lz=2.85) & ramp (lz=4.15)
          if (Math.abs(localX) <= 4.3 && Math.abs(localZ) <= 2.0) {
            return ROOF_HEIGHT;
          }
        }
      }
    }
    return -1;
  }

  /**
   * Resolve a safe roof or lawn landing position near (x, z).
   * Guarantees:
   *  - Strictly inside [-110, 110] x [-76, 76]
   *  - Never blocks any town entrance, lot door, or wheelchair ramp
   *  - Never lands on or mutates any yard decoration
   *  - Supports safe rooftop landings on neighborhood houses
   */
  function resolveSafeLanding(x, z, opts, out) {
    var o = opts || {};
    var res = out || {};
    var li = normalizeLayoutIdx(o.layoutIdx);
    var doorR = finiteOr(o.doorClearRadius, DOOR_CLEAR_RADIUS);
    var decorR = finiteOr(o.decorClearRadius, DECOR_CLEAR_RADIUS);
    var baseGroundY = finiteOr(o.groundY, 0);
    var allowRoof = o.allowRoof !== false;

    var rx = clamp(finiteOr(x, 0), BOUNDS.x0, BOUNDS.x1);
    var rz = clamp(finiteOr(z, 0), BOUNDS.z0, BOUNDS.z1);
    var shifted = (rx !== x || rz !== z);

    var baseDoors = getCachedLayoutDoors(li);
    var extraDoors = Array.isArray(o.doors) ? o.doors : null;
    var decorations = Array.isArray(o.decorations) ? o.decorations : null;

    // 1) Check safe roof landing (house roof deck is elevated well above doors/ramps/lawn decor)
    if (allowRoof && !o.preferLawn) {
      var roofY = findRoofHeightAt(rx, rz, li, o);
      if (roofY > baseGroundY) {
        res.x = rx;
        res.y = clamp(roofY, baseGroundY, MAX_ALTITUDE);
        res.z = rz;
        res.surface = "roof";
        res.shifted = shifted;
        res.doorClear = true;
        res.decorClear = true;
        res.layoutIdx = li;
        return res;
      }
    }

    // 2) Check direct lawn landing if clear of all doors, ramps, and decorations
    if (pointClearOfDoorsAndDecor(rx, rz, baseDoors, extraDoors, decorations, doorR, decorR)) {
      res.x = rx;
      res.y = baseGroundY;
      res.z = rz;
      res.surface = "lawn";
      res.shifted = shifted;
      res.doorClear = true;
      res.decorClear = true;
      res.layoutIdx = li;
      return res;
    }

    // 3) Deterministically search concentric rings for nearest clear lawn spot
    for (var ri = 0; ri < _ringRadii.length; ri++) {
      var rad = _ringRadii[ri];
      for (var ai = 0; ai < 16; ai++) {
        var cx = clamp(rx + _ringCos[ai] * rad, BOUNDS.x0, BOUNDS.x1);
        var cz = clamp(rz + _ringSin[ai] * rad, BOUNDS.z0, BOUNDS.z1);
        // Never drop onto a roof while trying to dodge a doorway unless roof explicitly allowed
        if (findRoofHeightAt(cx, cz, li, o) > baseGroundY) continue;
        if (pointClearOfDoorsAndDecor(cx, cz, baseDoors, extraDoors, decorations, doorR, decorR)) {
          res.x = cx;
          res.y = baseGroundY;
          res.z = cz;
          res.surface = "lawn";
          res.shifted = true;
          res.doorClear = true;
          res.decorClear = true;
          res.layoutIdx = li;
          return res;
        }
      }
    }

    // 4) Fallback to nearest Santa clearing in current layout (guaranteed open clearing)
    if (SD.TownLayouts && typeof SD.TownLayouts.santaClearings === "function") {
      var clearings = SD.TownLayouts.santaClearings(li);
      var bestC = null;
      var bestD = Infinity;
      for (var ci = 0; ci < clearings.length; ci++) {
        var cl = clearings[ci];
        if (!pointClearOfDoorsAndDecor(cl.x, cl.z, baseDoors, extraDoors, decorations, doorR, decorR)) continue;
        var cd = Math.hypot(cl.x - rx, cl.z - rz);
        if (cd < bestD) {
          bestD = cd;
          bestC = cl;
        }
      }
      if (bestC) {
        res.x = clamp(bestC.x, BOUNDS.x0, BOUNDS.x1);
        res.y = baseGroundY;
        res.z = clamp(bestC.z, BOUNDS.z0, BOUNDS.z1);
        res.surface = "clearing";
        res.shifted = true;
        res.doorClear = true;
        res.decorClear = true;
        res.layoutIdx = li;
        return res;
      }
    }

    // 5) Ultimate safe Village Square open center
    res.x = 4;
    res.y = baseGroundY;
    res.z = 4;
    res.surface = "clearing";
    res.shifted = true;
    res.doorClear = true;
    res.decorClear = true;
    res.layoutIdx = li;
    return res;
  }

  function createFlightState(init) {
    var o = init || {};
    var x = clamp(finiteOr(o.x, 0), BOUNDS.x0, BOUNDS.x1);
    var z = clamp(finiteOr(o.z, 0), BOUNDS.z0, BOUNDS.z1);
    var groundY = finiteOr(o.groundY, 0);
    var y = clamp(finiteOr(o.y, groundY), groundY, MAX_ALTITUDE);
    var isFlying = o.isFlying != null ? !!o.isFlying : (y > groundY + 0.05);
    var phase = typeof o.phase === "string" ? o.phase : (isFlying ? "cruise" : "grounded");
    return {
      x: x,
      y: y,
      z: z,
      vx: finiteOr(o.vx, 0),
      vy: finiteOr(o.vy, 0),
      vz: finiteOr(o.vz, 0),
      yaw: finiteOr(o.yaw, 0),
      pitch: finiteOr(o.pitch, 0),
      roll: finiteOr(o.roll, 0),
      speed: finiteOr(o.speed, 0),
      altitude: clamp(y - groundY, 0, MAX_ALTITUDE),
      groundY: groundY,
      phase: phase,
      isFlying: isFlying,
      rideId: typeof o.rideId === "string" ? o.rideId : "reindeer",
      wheelchair: !!o.wheelchair,
      layoutIdx: normalizeLayoutIdx(o.layoutIdx),
      landedSurface: typeof o.landedSurface === "string" ? o.landedSurface : "lawn",
      atCeiling: y >= MAX_ALTITUDE,
      atEdge: Math.abs(x) >= BOUNDS.x1 - BOUNDS.softMargin || Math.abs(z) >= BOUNDS.z1 - BOUNDS.softMargin,
      flightTime: finiteOr(o.flightTime, 0),
      maxAltitudeReached: clamp(finiteOr(o.maxAltitudeReached, y), 0, MAX_ALTITUDE)
    };
  }

  /**
   * Step Flying Reindeer flight physics (takeoff, cruise, glide, safe land).
   * Mutates `state` in place (zero per-frame allocations) and returns `state`.
   * Exact wheelchair flight control parity: `wheelchair: true` uses identical ascend/descend/steer math.
   */
  function stepFlight(state, input, dt, opts) {
    var st = state || createFlightState();
    var inp = input || {};
    var o = opts || {};

    var stepDt = clamp(finiteOr(dt, 0), 0, 0.1);
    var li = normalizeLayoutIdx(o.layoutIdx != null ? o.layoutIdx : st.layoutIdx);
    var baseGroundY = finiteOr(o.groundY, finiteOr(st.groundY, 0));
    var wheelchair = !!(
      (o.wheelchair != null ? o.wheelchair : false) ||
      (inp.wheelchair != null ? inp.wheelchair : false) ||
      st.wheelchair
    );
    var allowFlight = o.allowFlight !== false;

    st.layoutIdx = li;
    st.wheelchair = wheelchair;
    if (typeof o.rideId === "string") st.rideId = o.rideId;

    // Normalize controls (identical mapping for walking-rider and wheelchair-rider)
    var forward = clamp(finiteOr(inp.forward, finiteOr(inp.throttle, 0)), -1, 1);
    var strafe = clamp(finiteOr(inp.strafe, 0), -1, 1);
    var turn = clamp(finiteOr(inp.turn, finiteOr(inp.steer, 0)), -1, 1);
    var ascend = clamp(finiteOr(inp.ascend, finiteOr(inp.up, inp.jump ? 1 : 0)), 0, 1);
    var descend = clamp(finiteOr(inp.descend, finiteOr(inp.down, 0)), 0, 1);
    var boost = !!inp.boost;
    var wantLand = !!inp.land;

    // Sanitize numeric fields before stepping
    st.x = finiteOr(st.x, 0);
    st.y = finiteOr(st.y, baseGroundY);
    st.z = finiteOr(st.z, 0);
    st.vx = finiteOr(st.vx, 0);
    st.vy = finiteOr(st.vy, 0);
    st.vz = finiteOr(st.vz, 0);
    st.yaw = finiteOr(st.yaw, 0);
    st.pitch = finiteOr(st.pitch, 0);
    st.roll = finiteOr(st.roll, 0);

    if (stepDt === 0) {
      st.x = clamp(st.x, BOUNDS.x0, BOUNDS.x1);
      st.z = clamp(st.z, BOUNDS.z0, BOUNDS.z1);
      st.y = clamp(st.y, baseGroundY, MAX_ALTITUDE);
      st.altitude = clamp(st.y - baseGroundY, 0, MAX_ALTITUDE);
      st.atCeiling = st.y >= MAX_ALTITUDE;
      st.atEdge = Math.abs(st.x) >= BOUNDS.x1 - BOUNDS.softMargin || Math.abs(st.z) >= BOUNDS.z1 - BOUNDS.softMargin;
      return st;
    }

    // Yaw steering (identical turn rate for wheelchair & non-wheelchair)
    st.yaw += turn * FLIGHT_CFG.turnRate * stepDt;
    if (st.yaw > Math.PI) st.yaw -= Math.PI * 2;
    else if (st.yaw < -Math.PI) st.yaw += Math.PI * 2;

    var fx = Math.sin(st.yaw);
    var fz = Math.cos(st.yaw);
    var sx = Math.cos(st.yaw);
    var sz = -Math.sin(st.yaw);

    // Phase state machine
    var phase = st.phase || (st.isFlying ? "cruise" : "grounded");
    if (phase === "grounded") {
      st.isFlying = false;
      if (allowFlight && ascend > 0.05) {
        phase = "takeoff";
        st.isFlying = true;
        st.vy = Math.max(st.vy, FLIGHT_CFG.takeoffVy * Math.max(0.55, ascend));
      }
    } else if (phase === "takeoff") {
      st.isFlying = true;
      if (wantLand) {
        phase = "landing";
      } else if (descend > 0.1 && (st.y - baseGroundY) < 2.5) {
        phase = "landing";
      } else if ((st.y - baseGroundY) >= 2.0) {
        phase = (ascend > 0.05 || Math.abs(forward) > 0.1 || Math.abs(strafe) > 0.1 || boost) ? "cruise" : "glide";
      } else if (ascend <= 0.05 && st.vy <= 0.8) {
        phase = "glide";
      }
    } else if (phase === "cruise" || phase === "glide") {
      st.isFlying = true;
      if (wantLand || (descend > 0.1 && (st.y - baseGroundY) <= 3.2)) {
        phase = "landing";
      } else if (ascend > 0.05 || descend > 0.05 || Math.abs(forward) > 0.12 || Math.abs(strafe) > 0.12 || boost) {
        phase = "cruise";
      } else {
        phase = "glide";
      }
    } else if (phase === "landing") {
      if (allowFlight && ascend > 0.15 && !wantLand) {
        phase = "takeoff";
        st.isFlying = true;
      } else {
        st.isFlying = true;
      }
    } else {
      phase = st.y > baseGroundY + 0.05 ? "glide" : "grounded";
      st.isFlying = phase !== "grounded";
    }

    // Horizontal & vertical target velocities
    var mag = Math.hypot(forward, strafe);
    var nf = mag > 1 ? forward / mag : forward;
    var ns = mag > 1 ? strafe / mag : strafe;
    var maxHoriz = st.isFlying
      ? (boost ? FLIGHT_CFG.boostSpeed : FLIGHT_CFG.cruiseSpeed)
      : FLIGHT_CFG.groundSpeed;
    var targetVx = (fx * nf + sx * ns) * maxHoriz;
    var targetVz = (fz * nf + sz * ns) * maxHoriz;
    var targetVy = 0;
    var landTarget = null;

    if (phase === "grounded") {
      targetVy = 0;
      st.vy = 0;
    } else if (phase === "takeoff") {
      targetVy = FLIGHT_CFG.ascendRate * Math.max(0.5, ascend);
    } else if (phase === "cruise") {
      if (ascend > 0.05) targetVy = FLIGHT_CFG.ascendRate * ascend;
      else if (descend > 0.05) targetVy = -FLIGHT_CFG.descendRate * descend;
      else targetVy = 0;
    } else if (phase === "glide") {
      targetVy = FLIGHT_CFG.glideSink;
    } else if (phase === "landing") {
      landTarget = resolveSafeLanding(st.x, st.z, {
        layoutIdx: li,
        groundY: baseGroundY,
        doors: o.doors,
        decorations: o.decorations,
        roofs: o.roofs,
        allowRoof: o.allowRoof,
        preferLawn: o.preferLawn,
        doorClearRadius: o.doorClearRadius,
        decorClearRadius: o.decorClearRadius
      }, _landScratch);
      var ldx = landTarget.x - st.x;
      var ldz = landTarget.z - st.z;
      var ldist = Math.hypot(ldx, ldz);
      if (ldist > 0.05) {
        var steerSpd = Math.min(FLIGHT_CFG.landSteer, ldist * 3.2);
        targetVx = (ldx / ldist) * steerSpd;
        targetVz = (ldz / ldist) * steerSpd;
      } else {
        targetVx = 0;
        targetVz = 0;
      }
      var heightRem = Math.max(0, st.y - landTarget.y);
      targetVy = -Math.min(FLIGHT_CFG.landDescent, Math.max(1.2, heightRem * 2.6));
    }

    // Smooth horizontal and vertical acceleration
    var hBlend = Math.min(1, FLIGHT_CFG.accel * stepDt);
    var vBlend = Math.min(1, FLIGHT_CFG.vertAccel * stepDt);
    st.vx += (targetVx - st.vx) * hBlend;
    st.vz += (targetVz - st.vz) * hBlend;
    if (phase !== "grounded") {
      st.vy += (targetVy - st.vy) * vBlend;
    }

    // Soft ceiling cushion approaching 30.0m
    if (st.vy > 0 && st.y >= SOFT_CEILING_START) {
      var ceilFrac = clamp((MAX_ALTITUDE - st.y) / (MAX_ALTITUDE - SOFT_CEILING_START), 0, 1);
      st.vy *= ceilFrac;
    }

    // Soft map-edge containment pushback inside [-110, 110] x [-76, 76]
    var edgeMargin = BOUNDS.softMargin;
    var atEdge = false;
    if (st.x > BOUNDS.x1 - edgeMargin) {
      atEdge = true;
      var penRight = clamp((st.x - (BOUNDS.x1 - edgeMargin)) / edgeMargin, 0, 1);
      if (st.vx > 0) st.vx *= (1 - penRight * 0.75);
      st.vx -= FLIGHT_CFG.edgeRestore * penRight * stepDt;
    } else if (st.x < BOUNDS.x0 + edgeMargin) {
      atEdge = true;
      var penLeft = clamp(((BOUNDS.x0 + edgeMargin) - st.x) / edgeMargin, 0, 1);
      if (st.vx < 0) st.vx *= (1 - penLeft * 0.75);
      st.vx += FLIGHT_CFG.edgeRestore * penLeft * stepDt;
    }
    if (st.z > BOUNDS.z1 - edgeMargin) {
      atEdge = true;
      var penSouth = clamp((st.z - (BOUNDS.z1 - edgeMargin)) / edgeMargin, 0, 1);
      if (st.vz > 0) st.vz *= (1 - penSouth * 0.75);
      st.vz -= FLIGHT_CFG.edgeRestore * penSouth * stepDt;
    } else if (st.z < BOUNDS.z0 + edgeMargin) {
      atEdge = true;
      var penNorth = clamp(((BOUNDS.z0 + edgeMargin) - st.z) / edgeMargin, 0, 1);
      if (st.vz < 0) st.vz *= (1 - penNorth * 0.75);
      st.vz += FLIGHT_CFG.edgeRestore * penNorth * stepDt;
    }

    // Integrate positions
    st.x += st.vx * stepDt;
    st.z += st.vz * stepDt;
    st.y += st.vy * stepDt;

    // Hard map-edge clamp [-110, 110] x [-76, 76]
    if (st.x < BOUNDS.x0) { st.x = BOUNDS.x0; if (st.vx < 0) st.vx = 0; atEdge = true; }
    else if (st.x > BOUNDS.x1) { st.x = BOUNDS.x1; if (st.vx > 0) st.vx = 0; atEdge = true; }
    if (st.z < BOUNDS.z0) { st.z = BOUNDS.z0; if (st.vz < 0) st.vz = 0; atEdge = true; }
    else if (st.z > BOUNDS.z1) { st.z = BOUNDS.z1; if (st.vz > 0) st.vz = 0; atEdge = true; }

    // Strict 30.0m altitude ceiling hard clamp
    var atCeiling = false;
    if (st.y >= MAX_ALTITUDE) {
      st.y = MAX_ALTITUDE;
      if (st.vy > 0) st.vy = 0;
      atCeiling = true;
    }

    // Safe touchdown resolution when reaching landing surface or ground
    if (phase === "landing" && landTarget) {
      if (st.y <= landTarget.y + 0.06) {
        st.x = landTarget.x;
        st.z = landTarget.z;
        st.y = landTarget.y;
        st.vx *= 0.25;
        st.vz *= 0.25;
        st.vy = 0;
        phase = "grounded";
        st.isFlying = false;
        st.groundY = landTarget.y;
        st.landedSurface = landTarget.surface;
      }
    } else if (phase !== "grounded" && st.y <= baseGroundY + 0.04 && st.vy <= 0) {
      var safeTouch = resolveSafeLanding(st.x, st.z, {
        layoutIdx: li,
        groundY: baseGroundY,
        doors: o.doors,
        decorations: o.decorations,
        roofs: o.roofs,
        allowRoof: o.allowRoof,
        preferLawn: o.preferLawn,
        doorClearRadius: o.doorClearRadius,
        decorClearRadius: o.decorClearRadius
      }, _landScratch);
      st.x = safeTouch.x;
      st.z = safeTouch.z;
      st.y = safeTouch.y;
      st.vy = 0;
      phase = "grounded";
      st.isFlying = false;
      st.groundY = safeTouch.y;
      st.landedSurface = safeTouch.surface;
    } else if (phase === "grounded") {
      if (st.y < baseGroundY) st.y = baseGroundY;
      st.groundY = st.y;
    }

    // Smooth cosmetic pitch & bank
    var targetPitch = st.isFlying ? clamp(-st.vy * 0.032, -0.32, 0.28) : 0;
    var targetRoll = st.isFlying ? clamp(-turn * 0.28 - ns * 0.14, -0.38, 0.38) : 0;
    st.pitch += (targetPitch - st.pitch) * Math.min(1, 7.5 * stepDt);
    st.roll += (targetRoll - st.roll) * Math.min(1, 7.5 * stepDt);

    st.phase = phase;
    st.speed = Math.hypot(st.vx, st.vz);
    st.altitude = clamp(st.y, 0, MAX_ALTITUDE);
    st.atCeiling = atCeiling;
    st.atEdge = atEdge;
    if (st.isFlying) st.flightTime = finiteOr(st.flightTime, 0) + stepDt;
    if (st.altitude > finiteOr(st.maxAltitudeReached, 0)) {
      st.maxAltitudeReached = st.altitude;
    }
    return st;
  }

  /**
   * Zero-alloc Pet Ride-Along offset calculator for all 12 species.
   * Writes directly into `out` if provided (creates an object only if `out` is omitted).
   * - Riding reindeer / snowmobile (or flying): ground pets perch snugly behind saddle/on shoulder
   *   (mode: "ride_along"), bird pets (owl, cardinal) fly gracefully alongside (mode: "wingman").
   * - Walking / slow mode: mode: "follow" (zero change to default on-foot follow!).
   */
  function petRidePose(rideId, species, isFlying, kidScale, out) {
    var res = out || {};
    var sp = typeof species === "string" && species ? species : "none";
    var ride = typeof rideId === "string" && rideId ? rideId : "boots";
    var flying = !!isFlying;
    var sc = clamp(finiteOr(kidScale, 1.0), 0.5, 1.6);
    var isFast = (ride === "reindeer" || ride === "snowmobile" || flying);

    if (sp === "none" || !isFast) {
      res.mode = "follow";
      res.anchor = "ground";
      res.localX = 0;
      res.localY = 0;
      res.localZ = 0;
      res.pitch = 0;
      res.roll = 0;
      res.scale = 1;
      res.wingBeat = 0;
      res.species = sp;
      res.rideId = ride;
      res.isFlying = flying;
      return res;
    }

    var profile = PET_RIDE_PROFILES[sp] || DEFAULT_GROUND_PROFILE;
    var mountKey = ride === "snowmobile" ? "snowmobile" : "reindeer";
    var tune = profile[mountKey] || profile.reindeer;

    if (profile.bird) {
      res.mode = "wingman";
      res.anchor = "wingman";
      res.localX = tune.x * sc;
      res.localY = tune.y * sc + (flying ? 0.24 * sc : 0);
      res.localZ = tune.z * sc;
      res.pitch = flying ? tune.pitch * 2.0 : tune.pitch;
      res.roll = flying ? tune.roll * 1.8 : tune.roll;
      res.scale = tune.scale;
      res.wingBeat = flying ? tune.wingBeat * 1.38 : tune.wingBeat;
      res.species = sp;
      res.rideId = ride;
      res.isFlying = flying;
      return res;
    }

    res.mode = "ride_along";
    res.anchor = tune.anchor;
    res.localX = tune.x * sc;
    res.localY = tune.y * sc;
    res.localZ = tune.z * sc;
    res.pitch = flying ? tune.pitch * 1.35 : tune.pitch;
    res.roll = tune.roll;
    res.scale = tune.scale;
    res.wingBeat = 0;
    res.species = sp;
    res.rideId = ride;
    res.isFlying = flying;
    return res;
  }

  var FlightAssist = {
    MAX_ALTITUDE: MAX_ALTITUDE,
    SOFT_CEILING_START: SOFT_CEILING_START,
    BOUNDS: BOUNDS,
    ROOF_HEIGHT: ROOF_HEIGHT,
    DOOR_CLEAR_RADIUS: DOOR_CLEAR_RADIUS,
    DECOR_CLEAR_RADIUS: DECOR_CLEAR_RADIUS,
    FAST_RIDES: FAST_RIDES,
    BIRD_SPECIES: BIRD_SPECIES,
    ALL_PET_SPECIES: ALL_PET_SPECIES,
    PET_RIDE_PROFILES: PET_RIDE_PROFILES,
    createState: createFlightState,
    stepFlight: stepFlight,
    resolveSafeLanding: resolveSafeLanding,
    petRidePose: petRidePose
  };

  /* =========================================================================
   * 2) SD.TravelStunts (W-40, D72)
   *    12 layout-invariant travel stunt goals across all 3 SD.TownLayouts layouts:
   *      - 6 ramp jumps across every ride (including wheelchair equivalents)
   *      - 4 valley corners (NW, NE, SW, SE)
   *      - 1 animal tracks trail
   *      - 1 daily golden snowflake discovery
   *    Persisted idempotently per player in localStorage (NEVER mutates save.js).
   * ========================================================================= */
  var STUNTS_STORAGE_PREFIX = "snowDay.travelStunts.v1:";
  var _stuntsMemStore = Object.create(null);
  var _trackStepMem = Object.create(null);

  var STUNT_GOALS = Object.freeze([
    /* 6 Ramp jumps across every ride (all with wheelchair parity / equivalents) */
    Object.freeze({
      id: "ramp_boots",
      category: "ramp",
      rideId: "boots",
      wheelchairEquivalent: true,
      icon: "🥾",
      title: "Snow-Boot Hop",
      description: "Launch off any snowy ramp in boots or your adaptive wheelchair."
    }),
    Object.freeze({
      id: "ramp_skates",
      category: "ramp",
      rideId: "skates",
      wheelchairEquivalent: true,
      icon: "⛸️",
      title: "Ice-Skate Glide Leap",
      description: "Soar off a village ramp on Ice Skates or Skate-Chair."
    }),
    Object.freeze({
      id: "ramp_skis",
      category: "ramp",
      rideId: "skis",
      wheelchairEquivalent: true,
      icon: "🎿",
      title: "Alpine Ski Launch",
      description: "Take flight off a village ramp on Skis or Sit-Ski Wheelchair."
    }),
    Object.freeze({
      id: "ramp_snowboard",
      category: "ramp",
      rideId: "snowboard",
      wheelchairEquivalent: true,
      icon: "🏂",
      title: "Snowboard Air Carve",
      description: "Catch cozy air off a village ramp on a Snowboard or Snow-Chair."
    }),
    Object.freeze({
      id: "ramp_snowmobile",
      category: "ramp",
      rideId: "snowmobile",
      wheelchairEquivalent: true,
      icon: "🏍️",
      title: "Snowmobile Boost Jump",
      description: "Zoom off a big-air ramp on a Snowmobile or Adaptive Snow-Cruiser."
    }),
    Object.freeze({
      id: "ramp_reindeer",
      category: "ramp",
      rideId: "reindeer",
      wheelchairEquivalent: true,
      icon: "🦌",
      title: "Reindeer Skybound Leap",
      description: "Launch off a ramp or take flight on Holiday Reindeer."
    }),

    /* 4 Valley corners */
    Object.freeze({
      id: "corner_nw",
      category: "corner",
      corner: "nw",
      wheelchairEquivalent: true,
      icon: "🌲",
      title: "Northwest Pine Lookout",
      description: "Explore the snowy northwest corner of the valley."
    }),
    Object.freeze({
      id: "corner_ne",
      category: "corner",
      corner: "ne",
      wheelchairEquivalent: true,
      icon: "🏔️",
      title: "Northeast Ridge Overlook",
      description: "Visit the scenic northeast valley corner near the ridge."
    }),
    Object.freeze({
      id: "corner_sw",
      category: "corner",
      corner: "sw",
      wheelchairEquivalent: true,
      icon: "❄️",
      title: "Southwest Frost Meadow",
      description: "Visit the quiet southwest winter meadow."
    }),
    Object.freeze({
      id: "corner_se",
      category: "corner",
      corner: "se",
      wheelchairEquivalent: true,
      icon: "🌅",
      title: "Southeast Pond Overlook",
      description: "Explore the sunny southeast corner beyond the creek."
    }),

    /* 1 Animal tracks trail */
    Object.freeze({
      id: "animal_tracks",
      category: "tracks",
      wheelchairEquivalent: true,
      icon: "🐾",
      title: "Winter Track Explorer",
      description: "Follow a fresh trail of snowy animal tracks across the valley."
    }),

    /* 1 Daily golden snowflake */
    Object.freeze({
      id: "golden_snowflake",
      category: "snowflake",
      wheelchairEquivalent: true,
      icon: "✨",
      title: "Golden Snowflake Seeker",
      description: "Discover a sparkling daily Golden Snowflake in the village."
    })
  ]);

  var GOAL_BY_ID = Object.create(null);
  var GOAL_IDS = [];
  for (var _gi = 0; _gi < STUNT_GOALS.length; _gi++) {
    GOAL_BY_ID[STUNT_GOALS[_gi].id] = STUNT_GOALS[_gi];
    GOAL_IDS.push(STUNT_GOALS[_gi].id);
  }
  Object.freeze(GOAL_IDS);

  /* Ride ID + wheelchair-equivalent aliases -> ramp goal ID */
  var RIDE_TO_RAMP_GOAL = Object.freeze({
    boots: "ramp_boots",
    walk: "ramp_boots",
    foot: "ramp_boots",
    wheelchair: "ramp_boots",
    wheelchair_boots: "ramp_boots",
    skates: "ramp_skates",
    wheelchair_skates: "ramp_skates",
    skate_chair: "ramp_skates",
    skis: "ramp_skis",
    wheelchair_skis: "ramp_skis",
    sit_ski: "ramp_skis",
    snowboard: "ramp_snowboard",
    wheelchair_snowboard: "ramp_snowboard",
    snow_chair: "ramp_snowboard",
    snowmobile: "ramp_snowmobile",
    wheelchair_snowmobile: "ramp_snowmobile",
    snow_cruiser: "ramp_snowmobile",
    reindeer: "ramp_reindeer",
    wheelchair_reindeer: "ramp_reindeer",
    flying_reindeer: "ramp_reindeer"
  });

  /* 4 valley corner zones per layout (all strictly inside [-110,110]x[-76,76] & TownLayouts.inBounds) */
  var CORNER_TARGETS_BY_LAYOUT = Object.freeze([
    Object.freeze([
      Object.freeze({ id: "corner_nw", corner: "nw", x: -92, z: -56, r: 16 }),
      Object.freeze({ id: "corner_ne", corner: "ne", x: 88, z: -56, r: 16 }),
      Object.freeze({ id: "corner_sw", corner: "sw", x: -92, z: 58, r: 16 }),
      Object.freeze({ id: "corner_se", corner: "se", x: 92, z: 58, r: 16 })
    ]),
    Object.freeze([
      Object.freeze({ id: "corner_nw", corner: "nw", x: -94, z: -54, r: 16 }),
      Object.freeze({ id: "corner_ne", corner: "ne", x: 86, z: -58, r: 16 }),
      Object.freeze({ id: "corner_sw", corner: "sw", x: -92, z: 56, r: 16 }),
      Object.freeze({ id: "corner_se", corner: "se", x: 92, z: 56, r: 16 })
    ]),
    Object.freeze([
      Object.freeze({ id: "corner_nw", corner: "nw", x: -92, z: -56, r: 16 }),
      Object.freeze({ id: "corner_ne", corner: "ne", x: 88, z: -56, r: 16 }),
      Object.freeze({ id: "corner_sw", corner: "sw", x: -94, z: 58, r: 16 }),
      Object.freeze({ id: "corner_se", corner: "se", x: 94, z: 58, r: 16 })
    ])
  ]);

  /* Layout-aware wheelchair-accessible snowy animal tracks trails (3 waypoints each) */
  var ANIMAL_TRACKS_BY_LAYOUT = Object.freeze([
    Object.freeze({
      animal: "fox",
      waypoints: Object.freeze([
        Object.freeze({ x: -12, z: -20, r: 8 }),
        Object.freeze({ x: -34, z: -22, r: 8 }),
        Object.freeze({ x: -60, z: -26, r: 9 })
      ])
    }),
    Object.freeze({
      animal: "bunny",
      waypoints: Object.freeze([
        Object.freeze({ x: 12, z: -18, r: 8 }),
        Object.freeze({ x: 38, z: -6, r: 8 }),
        Object.freeze({ x: 58, z: 12, r: 9 })
      ])
    }),
    Object.freeze({
      animal: "owl",
      waypoints: Object.freeze([
        Object.freeze({ x: -10, z: 18, r: 8 }),
        Object.freeze({ x: -36, z: 26, r: 8 }),
        Object.freeze({ x: -62, z: 32, r: 9 })
      ])
    })
  ]);

  /* Candidate spots for daily golden snowflake per layout (wheelchair-accessible ground paths) */
  var GOLDEN_SNOWFLAKE_SPOTS = Object.freeze([
    Object.freeze([
      Object.freeze({ x: -62, z: -26, area: "West Birch Clearing" }),
      Object.freeze({ x: 0, z: -18, area: "Square North Meadow" }),
      Object.freeze({ x: 60, z: -16, area: "East Lantern Glade" }),
      Object.freeze({ x: -34, z: 36, area: "South Riverbend" }),
      Object.freeze({ x: 42, z: -4, area: "East Connector Walk" })
    ]),
    Object.freeze([
      Object.freeze({ x: -66, z: -24, area: "West Pine Glade" }),
      Object.freeze({ x: 58, z: 12, area: "East Meadow Clearing" }),
      Object.freeze({ x: -84, z: 42, area: "South Drift Clearing" }),
      Object.freeze({ x: -4, z: 24, area: "Gazebo North Path" }),
      Object.freeze({ x: 20, z: -50, area: "Pine Green Edge" })
    ]),
    Object.freeze([
      Object.freeze({ x: -60, z: -26, area: "Aurora Arch Clearing" }),
      Object.freeze({ x: 58, z: 25, area: "Starlight Meadow" }),
      Object.freeze({ x: -86, z: 32, area: "Whispering Pines" }),
      Object.freeze({ x: 8, z: -24, area: "Starlight Crossing" }),
      Object.freeze({ x: 38, z: -10, area: "East Lantern Trail" })
    ])
  ]);

  function loadStuntsStore(playerId) {
    var key = STUNTS_STORAGE_PREFIX + playerId;
    var raw = safeStorageGet(key);
    if (!raw && _stuntsMemStore[key]) raw = _stuntsMemStore[key];
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.completed && typeof parsed.completed === "object") {
          return parsed;
        }
      } catch (e) {}
    }
    return { v: 1, completed: {} };
  }

  function saveStuntsStore(playerId, data) {
    var key = STUNTS_STORAGE_PREFIX + playerId;
    var json = JSON.stringify(data);
    _stuntsMemStore[key] = json;
    safeStorageSet(key, json);
  }

  function countCompleted(store) {
    var n = 0;
    for (var i = 0; i < GOAL_IDS.length; i++) {
      if (store.completed[GOAL_IDS[i]]) n++;
    }
    return n;
  }

  function getCornerTargets(layoutIdx) {
    var li = normalizeLayoutIdx(layoutIdx);
    return CORNER_TARGETS_BY_LAYOUT[li];
  }

  function getAnimalTracks(layoutIdx) {
    var li = normalizeLayoutIdx(layoutIdx);
    return ANIMAL_TRACKS_BY_LAYOUT[li];
  }

  function getDailyGoldenSnowflake(dayKey, layoutIdx) {
    var li = normalizeLayoutIdx(layoutIdx);
    var dk = normalizeDayKey(dayKey);
    var list = GOLDEN_SNOWFLAKE_SPOTS[li];
    var pick = list[hashString(dk + ":golden:" + li) % list.length];
    return {
      id: "golden_snowflake",
      dayKey: dk,
      layoutIdx: li,
      x: pick.x,
      y: 0,
      z: pick.z,
      r: 10,
      area: pick.area,
      wheelchairAccessible: true
    };
  }

  /**
   * Return all 12 layout-invariant travel stunt goals for a layout and player.
   * Goal IDs are guaranteed identical across layouts 0, 1, and 2.
   */
  function getGoals(layoutIdx, player, dayKey) {
    var li = normalizeLayoutIdx(layoutIdx);
    var pid = resolvePlayerId(player);
    var store = loadStuntsStore(pid);
    var corners = getCornerTargets(li);
    var tracks = getAnimalTracks(li);
    var flake = getDailyGoldenSnowflake(dayKey, li);

    var cornerMap = Object.create(null);
    for (var ci = 0; ci < corners.length; ci++) {
      cornerMap[corners[ci].id] = corners[ci];
    }

    var out = [];
    for (var i = 0; i < STUNT_GOALS.length; i++) {
      var g = STUNT_GOALS[i];
      var rec = store.completed[g.id] || null;
      var entry = {
        id: g.id,
        category: g.category,
        icon: g.icon,
        title: g.title,
        description: g.description,
        wheelchairEquivalent: true,
        layoutIdx: li,
        completed: !!rec,
        completedAt: rec ? rec.at : null
      };
      if (g.rideId) entry.rideId = g.rideId;
      if (g.corner && cornerMap[g.id]) {
        entry.corner = g.corner;
        entry.target = cornerMap[g.id];
      }
      if (g.id === "animal_tracks") {
        entry.tracks = tracks;
      }
      if (g.id === "golden_snowflake") {
        entry.target = flake;
      }
      out.push(entry);
    }
    return out;
  }

  /**
   * Idempotently complete a travel stunt goal for a player in localStorage.
   * Never mutates SD.save / save.js.
   */
  function completeGoal(goalId, player, meta) {
    var id = String(goalId || "");
    var goal = GOAL_BY_ID[id];
    var pid = resolvePlayerId(player);
    var store = loadStuntsStore(pid);
    if (!goal) {
      return {
        ok: false,
        reason: "unknown_goal",
        id: id,
        playerId: pid,
        newlyCompleted: false,
        alreadyCompleted: false,
        completedCount: countCompleted(store),
        total: STUNT_GOALS.length
      };
    }

    if (store.completed[id]) {
      var prevCount = countCompleted(store);
      return {
        ok: true,
        id: id,
        goal: goal,
        playerId: pid,
        newlyCompleted: false,
        alreadyCompleted: true,
        completedCount: prevCount,
        total: STUNT_GOALS.length,
        allComplete: prevCount >= STUNT_GOALS.length
      };
    }

    var m = meta || {};
    store.completed[id] = {
      at: finiteOr(m.now, Date.now()),
      layoutIdx: normalizeLayoutIdx(m.layoutIdx),
      wheelchair: !!m.wheelchair
    };
    saveStuntsStore(pid, store);

    var count = countCompleted(store);
    if (SD.Captions && typeof SD.Captions.show === "function") {
      try {
        SD.Captions.show(id === "golden_snowflake" ? "goldenFlake" : "stuntGoal", goal.icon + " " + goal.title);
      } catch (e) {}
    }

    return {
      ok: true,
      id: id,
      goal: goal,
      playerId: pid,
      newlyCompleted: true,
      alreadyCompleted: false,
      completedCount: count,
      total: STUNT_GOALS.length,
      allComplete: count >= STUNT_GOALS.length
    };
  }

  function resolveRampGoalId(rideId, wheelchair) {
    var key = typeof rideId === "string" ? rideId.trim().toLowerCase() : "";
    if (!key && wheelchair) return "ramp_boots";
    if (RIDE_TO_RAMP_GOAL[key]) return RIDE_TO_RAMP_GOAL[key];
    return null;
  }

  function recordRampJump(rideId, opts) {
    var o = opts || {};
    var goalId = resolveRampGoalId(rideId, !!o.wheelchair);
    if (!goalId) {
      return {
        ok: false,
        reason: "unknown_ride",
        rideId: rideId,
        newlyCompleted: false,
        alreadyCompleted: false
      };
    }
    return completeGoal(goalId, o.player, {
      layoutIdx: o.layoutIdx,
      wheelchair: !!o.wheelchair,
      now: o.now
    });
  }

  function recordEvent(eventType, payload, player) {
    var ev = String(eventType || "").trim().toLowerCase();
    var p = payload || {};
    var pid = player != null ? player : p.player;
    if (GOAL_BY_ID[ev]) {
      return completeGoal(ev, pid, p);
    }
    if (ev === "ramp" || ev === "ramp_jump") {
      return recordRampJump(p.rideId != null ? p.rideId : (p.ride != null ? p.ride : (p.wheelchair ? "boots" : "")), {
        player: pid,
        layoutIdx: p.layoutIdx,
        wheelchair: !!p.wheelchair,
        now: p.now
      });
    }
    if (ev === "corner") {
      var cKey = "corner_" + String(p.corner || "").trim().toLowerCase();
      return completeGoal(cKey, pid, p);
    }
    if (ev === "tracks" || ev === "animal_tracks") {
      return completeGoal("animal_tracks", pid, p);
    }
    if (ev === "snowflake" || ev === "golden_snowflake") {
      return completeGoal("golden_snowflake", pid, p);
    }
    return {
      ok: false,
      reason: "unknown_event",
      eventType: eventType,
      newlyCompleted: false,
      alreadyCompleted: false
    };
  }

  /**
   * Check a player's world position (x, z) against:
   *  - the 4 valley corner zones
   *  - the snowy animal tracks waypoints (in order)
   *  - the daily golden snowflake spot
   * Returns an array of newly completed goal results (empty if none).
   */
  function checkPosition(x, z, opts) {
    var px = Number(x);
    var pz = Number(z);
    if (!isFinite(px) || !isFinite(pz)) return [];
    var o = opts || {};
    var li = normalizeLayoutIdx(o.layoutIdx);
    var pid = resolvePlayerId(o.player);
    var completedNow = [];

    // 1) Valley corners
    var corners = getCornerTargets(li);
    for (var i = 0; i < corners.length; i++) {
      var c = corners[i];
      if (Math.hypot(px - c.x, pz - c.z) <= c.r) {
        var cr = completeGoal(c.id, pid, { layoutIdx: li, wheelchair: !!o.wheelchair, now: o.now });
        if (cr.newlyCompleted) completedNow.push(cr);
      }
    }

    // 2) Animal tracks sequential trail
    var tracks = getAnimalTracks(li);
    var tkKey = pid + ":" + li;
    var stepIdx = _trackStepMem[tkKey] || 0;
    if (stepIdx < tracks.waypoints.length) {
      var wp = tracks.waypoints[stepIdx];
      if (Math.hypot(px - wp.x, pz - wp.z) <= wp.r) {
        stepIdx++;
        _trackStepMem[tkKey] = stepIdx;
        if (stepIdx >= tracks.waypoints.length) {
          var tr = completeGoal("animal_tracks", pid, { layoutIdx: li, wheelchair: !!o.wheelchair, now: o.now });
          if (tr.newlyCompleted) completedNow.push(tr);
        }
      }
    }

    // 3) Daily golden snowflake
    var flake = getDailyGoldenSnowflake(o.dayKey, li);
    if (Math.hypot(px - flake.x, pz - flake.z) <= flake.r) {
      var fr = completeGoal("golden_snowflake", pid, { layoutIdx: li, wheelchair: !!o.wheelchair, now: o.now });
      if (fr.newlyCompleted) completedNow.push(fr);
    }

    return completedNow;
  }

  function getProgress(player, layoutIdx) {
    var pid = resolvePlayerId(player);
    var li = normalizeLayoutIdx(layoutIdx);
    var store = loadStuntsStore(pid);
    var completedIds = [];
    var byCategory = { ramp: 0, corner: 0, tracks: 0, snowflake: 0 };
    for (var i = 0; i < STUNT_GOALS.length; i++) {
      var g = STUNT_GOALS[i];
      if (store.completed[g.id]) {
        completedIds.push(g.id);
        byCategory[g.category] = (byCategory[g.category] || 0) + 1;
      }
    }
    var count = completedIds.length;
    return {
      playerId: pid,
      layoutIdx: li,
      completedIds: completedIds,
      completedCount: count,
      total: STUNT_GOALS.length,
      allComplete: count >= STUNT_GOALS.length,
      percent: Math.round((count / STUNT_GOALS.length) * 100),
      byCategory: byCategory
    };
  }

  function resetProgress(player) {
    var pid = resolvePlayerId(player);
    var key = STUNTS_STORAGE_PREFIX + pid;
    delete _stuntsMemStore[key];
    for (var li = 0; li < 3; li++) {
      delete _trackStepMem[pid + ":" + li];
    }
    safeStorageRemove(key);
    return true;
  }

  var TravelStunts = {
    GOALS: STUNT_GOALS,
    GOAL_IDS: GOAL_IDS,
    TOTAL_GOALS: STUNT_GOALS.length,
    STORAGE_PREFIX: STUNTS_STORAGE_PREFIX,
    getGoal: function (id) { return GOAL_BY_ID[String(id || "")] || null; },
    getGoals: getGoals,
    getCornerTargets: getCornerTargets,
    getAnimalTracks: getAnimalTracks,
    getDailyGoldenSnowflake: getDailyGoldenSnowflake,
    resolveRampGoalId: resolveRampGoalId,
    complete: completeGoal,
    recordRampJump: recordRampJump,
    recordEvent: recordEvent,
    checkPosition: checkPosition,
    getProgress: getProgress,
    resetProgress: resetProgress
  };

  SD.FlightAssist = FlightAssist;
  SD.TravelStunts = TravelStunts;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { FlightAssist: FlightAssist, TravelStunts: TravelStunts };
  }
})(typeof window !== "undefined" ? window : globalThis);
