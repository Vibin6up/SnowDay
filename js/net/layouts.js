/* Snow Day neighborhood street layouts (SD.TownLayouts).
   Pure data + coordinate helpers (classic IIFE, zero DOM/THREE deps).
   Exposes window.SD.TownLayouts and CommonJS module.exports.

   3 rotating 10-lot layouts (layout_idx = seq % 3, D74):
     0: Maple Crescent  — sweeping northern ridge arc
     1: Pine Loop       — horseshoe loop around a northern pine green
     2: Aurora Lane     — staggered valley-wide ribbon with east/west/south groves

   All lots are uniform 10 x 5 m footprints (local x in [-5, 5], z in [-2.5, 2.5]),
   >= 16.5 m center-to-center pitch, clear front doors/ramps/mailboxes, strictly
   inside town bounds [-112, 112] x [-78, 78] (rounded corner r = 16, sled hill clear),
   with zero overlap against PLACES or major village landmarks. */
(function (root) {
  "use strict";

  const LOT_W = 10;
  const LOT_D = 5;
  const LOTS_PER_LAYOUT = 10;
  const CLEARINGS_PER_LAYOUT = 3;
  const MIN_PITCH = 16.5;

  const BOUND = Object.freeze({ x0: -112, x1: 112, z0: -78, z1: 78, r: 16 });
  const HILL = Object.freeze({ x: 126, z: -14, R: 28, clear: 1.3 });

  /* Mirrors PLACES[*].ent from js/core/town.js (lines 50-62). */
  const PLACES = Object.freeze({
    home: Object.freeze([0, -34.5]),
    snowball: Object.freeze([-48, 36]),
    snowman: Object.freeze([-76, 6]),
    sled: Object.freeze([88, -14]),
    fishing: Object.freeze([44, 41]),
    cocoa: Object.freeze([33, 4]),
    skating: Object.freeze([-18, 40]),
    studio: Object.freeze([-50, -3]),
    delivery: Object.freeze([84, 12]),
    bakery: Object.freeze([82, 34]),
    rideshop: Object.freeze([-24.6, 0.4])
  });

  const CREEK_PTS = Object.freeze([
    Object.freeze([4, 72]), Object.freeze([13, 59]), Object.freeze([23, 45]),
    Object.freeze([30, 36]), Object.freeze([34, 33]), Object.freeze([39, 29]),
    Object.freeze([46, 28]), Object.freeze([53, 35]), Object.freeze([56, 48])
  ]);

  /* Landmark keepout regions derived from js/core/town.js buildStatic(). */
  const EXCLUSIONS = Object.freeze([
    Object.freeze({ name: "lodge", kind: "circle", x: -28, z: -8, r: 14 }),
    Object.freeze({ name: "square", kind: "circle", x: 4, z: 4, r: 11 }),
    Object.freeze({ name: "firepit", kind: "circle", x: 16.5, z: 6.5, r: 6 }),
    Object.freeze({ name: "pond", kind: "circle", x: 56, z: 48, r: 15 }),
    Object.freeze({ name: "fishing_hut", kind: "circle", x: 63, z: 53, r: 6 }),
    Object.freeze({ name: "rink", kind: "circle", x: -18, z: 50, r: 9.5 }),
    Object.freeze({ name: "gazebo", kind: "circle", x: -6, z: 36, r: 6 }),
    Object.freeze({ name: "playground", kind: "box", x0: -73, x1: -60, z0: 8, z1: 18 }),
    Object.freeze({ name: "snowball_field", kind: "box", x0: -59, x1: -37, z0: 32, z1: 56 }),
    Object.freeze({ name: "snowman_yard", kind: "box", x0: -95, x1: -72, z0: -5, z1: 19 }),
    Object.freeze({ name: "sled_cabin", kind: "box", x0: 84, x1: 102, z0: -29, z1: -10 }),
    Object.freeze({ name: "cocoa_stand", kind: "box", x0: 29, x1: 43, z0: -3, z1: 12 }),
    Object.freeze({ name: "studio_cabin", kind: "circle", x: -54, z: -6, r: 8.5 }),
    Object.freeze({ name: "delivery_zone", kind: "box", x0: 81, x1: 95, z0: 7, z1: 17 }),
    Object.freeze({ name: "bakery_zone", kind: "box", x0: 79, x1: 94, z0: 28, z1: 40 }),
    Object.freeze({ name: "hill", kind: "circle", x: 126, z: -14, r: 29 })
  ]);

  /* Uniform local coordinates for every 10 x 5 lot (front faces +Z when ry = 0). */
  const LOCAL = Object.freeze({
    footprint: Object.freeze({ w: LOT_W, d: LOT_D, x0: -5, x1: 5, z0: -2.5, z1: 2.5 }),
    door: Object.freeze({ lx: 0, lz: 2.85, w: 1.4, clearR: 1.5 }),
    ramp: Object.freeze({ lx: 0, lz: 4.15, w: 1.8, d: 2.2, x0: -0.9, x1: 0.9, z0: 2.5, z1: 5.2 }),
    mailbox: Object.freeze({ lx: 2.4, lz: 4.55, r: 0.35 }),
    porch: Object.freeze({ x0: -2.8, x1: 2.8, z0: 2.5, z1: 4.8 }),
    ent: Object.freeze({ lx: 0, lz: 5.6 })
  });

  /* Single instanced fenced-plot descriptor for unclaimed lots (Spec section 7). */
  const EMPTY_PLOT_BASE = Object.freeze({
    kind: "empty_fenced_plot",
    w: LOT_W,
    d: LOT_D,
    gateW: 2.6,
    postSpacing: 1.6,
    postH: 1.05,
    railH: Object.freeze([0.42, 0.86]),
    label: "This lot is free!",
    signLocal: Object.freeze([0, 1.45, 2.65]),
    segments: Object.freeze([
      Object.freeze([-5, -2.5, 5, -2.5]),
      Object.freeze([-5, -2.5, -5, 2.5]),
      Object.freeze([5, -2.5, 5, 2.5]),
      Object.freeze([-5, 2.5, -1.3, 2.5]),
      Object.freeze([1.3, 2.5, 5, 2.5])
    ]),
    instanced: true
  });

  function inBounds(x, z) {
    const dx = Math.max(BOUND.x0 + BOUND.r - x, 0, x - (BOUND.x1 - BOUND.r));
    const dz = Math.max(BOUND.z0 + BOUND.r - z, 0, z - (BOUND.z1 - BOUND.r));
    return Math.hypot(dx, dz) <= BOUND.r &&
      Math.hypot(x - HILL.x, z - HILL.z) > HILL.R - HILL.clear;
  }

  function toWorld(x, z, ry, lx, lz) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const ox = lx || 0, oz = lz || 0;
    return [x + ox * c + oz * s, z - ox * s + oz * c];
  }

  function round2(n) { return Math.round(n * 100) / 100; }
  function round3(n) { return Math.round(n * 1000) / 1000; }

  function buildLot(lotNo, x, z, ry) {
    const door = toWorld(x, z, ry, LOCAL.door.lx, LOCAL.door.lz);
    const ramp = toWorld(x, z, ry, LOCAL.ramp.lx, LOCAL.ramp.lz);
    const mailbox = toWorld(x, z, ry, LOCAL.mailbox.lx, LOCAL.mailbox.lz);
    const ent = toWorld(x, z, ry, LOCAL.ent.lx, LOCAL.ent.lz);
    const dir = [round3(Math.sin(ry)), round3(Math.cos(ry))];
    return Object.freeze({
      lot_no: lotNo,
      x: round2(x),
      z: round2(z),
      ry: round3(ry),
      w: LOT_W,
      d: LOT_D,
      door: Object.freeze([round2(door[0]), round2(door[1])]),
      ramp: Object.freeze([round2(ramp[0]), round2(ramp[1])]),
      mailbox: Object.freeze([round2(mailbox[0]), round2(mailbox[1])]),
      ent: Object.freeze([round2(ent[0]), round2(ent[1])]),
      dir: Object.freeze(dir)
    });
  }

  function buildClearing(id, name, x, z, r) {
    return Object.freeze({ id, name, x: round2(x), z: round2(z), r: round2(r) });
  }

  function buildLayout(idx, key, name, desc, rawLots, rawClearings) {
    const lots = rawLots.map((l, i) => buildLot(i, l[0], l[1], l[2]));
    const clearings = rawClearings.map((c) => buildClearing(c[0], c[1], c[2], c[3], c[4]));
    return Object.freeze({
      idx,
      key,
      name,
      desc,
      lotCount: lots.length,
      lots: Object.freeze(lots),
      clearings: Object.freeze(clearings)
    });
  }

  /* Layout 0: Maple Crescent — 10 staggered lots along the sweeping northern arc. */
  const MAPLE_RAW = [-81, -63, -45, -27, -9, 9, 27, 45, 63, 81].map((x) => {
    const t = x / 81;
    return [x, -61 + t * t * 16, Math.atan2(-x * 0.25, 36)];
  });

  /* Layout 1: Pine Loop — 6 outer ridge lots + 4 inner pine-green lots forming a loop. */
  const PINE_RAW = [
    [-72, -62, 0.36],
    [-44, -68, 0.14],
    [-14, -68, 0.04],
    [16, -68, -0.04],
    [44, -68, -0.14],
    [72, -60, -0.38],
    [-88, -34, 1.32],
    [-52, -43, Math.PI],
    [26, -43, Math.PI],
    [62, -36, -2.55]
  ];

  /* Layout 2: Aurora Lane — valley-wide ribbon linking ridge, birch, meadow & south overlooks. */
  const AURORA_RAW = [
    [-70, -58, 0.32],
    [-44, -62, 0.16],
    [-18, -52, 0.06],
    [14, -60, -0.06],
    [44, -58, -0.22],
    [74, -48, -0.42],
    [-88, -32, 1.25],
    [58, 10, -1.55],
    [-80, 54, 2.86],
    [84, 56, -2.92]
  ];

  /* 3 fixed Santa fly-by clearings per layout (D77), clear of lots, PLACES, creek & landmarks. */
  const LAYOUTS = Object.freeze([
    buildLayout(
      0,
      "maple_crescent",
      "Maple Crescent",
      "Ten cozy lots curving along the northern crescent overlooking Village Square.",
      MAPLE_RAW,
      [
        ["maple_west", "West Birch Clearing", -62, -26, 5.5],
        ["maple_center", "Square North Meadow", 0, -18, 5.5],
        ["maple_east", "East Lantern Glade", 60, -16, 5.5]
      ]
    ),
    buildLayout(
      1,
      "pine_loop",
      "Pine Loop",
      "A two-sided evergreen loop framing a wide snowy neighborhood green.",
      PINE_RAW,
      [
        ["pine_west", "West Pine Glade", -66, -24, 5.5],
        ["pine_east", "East Meadow Clearing", 58, 12, 5.5],
        ["pine_south", "South Drift Clearing", -84, 42, 5.5]
      ]
    ),
    buildLayout(
      2,
      "aurora_lane",
      "Aurora Lane",
      "A starlight ribbon connecting the northern ridge, east meadow, and south overlooks.",
      AURORA_RAW,
      [
        ["aurora_north", "Aurora Arch Clearing", -60, -26, 5.5],
        ["aurora_east", "Starlight Meadow", 58, 25, 5.5],
        ["aurora_west", "Whispering Pines", -86, 32, 5.5]
      ]
    )
  ]);

  function normalizeLayoutIdx(layoutIdx) {
    const n = Number(layoutIdx);
    const k = Number.isFinite(n) ? Math.floor(n) : 0;
    return ((k % LAYOUTS.length) + LAYOUTS.length) % LAYOUTS.length;
  }

  function getLayout(layoutIdx) {
    return LAYOUTS[normalizeLayoutIdx(layoutIdx)];
  }

  function getLot(layoutIdx, lotNo) {
    if (!Number.isInteger(lotNo) || lotNo < 0 || lotNo >= LOTS_PER_LAYOUT) {
      throw new RangeError("lotNo must be an integer 0..9, got " + lotNo);
    }
    return getLayout(layoutIdx).lots[lotNo];
  }

  function lotWorld(layoutIdx, lotNo, lx, lz) {
    const lot = getLot(layoutIdx, lotNo);
    return toWorld(lot.x, lot.z, lot.ry, lx, lz);
  }

  function lotCorners(layoutIdx, lotNo) {
    const lot = getLot(layoutIdx, lotNo);
    const f = LOCAL.footprint;
    return [
      toWorld(lot.x, lot.z, lot.ry, f.x0, f.z0),
      toWorld(lot.x, lot.z, lot.ry, f.x1, f.z0),
      toWorld(lot.x, lot.z, lot.ry, f.x1, f.z1),
      toWorld(lot.x, lot.z, lot.ry, f.x0, f.z1)
    ];
  }

  function lotApronCorners(layoutIdx, lotNo) {
    const lot = getLot(layoutIdx, lotNo);
    return [
      toWorld(lot.x, lot.z, lot.ry, -5, -2.5),
      toWorld(lot.x, lot.z, lot.ry, 5, -2.5),
      toWorld(lot.x, lot.z, lot.ry, 5, 5.2),
      toWorld(lot.x, lot.z, lot.ry, -5, 5.2)
    ];
  }

  function santaClearings(layoutIdx) {
    return getLayout(layoutIdx).clearings;
  }

  function emptyPlot(layoutIdx, lotNo) {
    const lot = getLot(layoutIdx, lotNo);
    const worldSegments = EMPTY_PLOT_BASE.segments.map((seg) => {
      const a = toWorld(lot.x, lot.z, lot.ry, seg[0], seg[1]);
      const b = toWorld(lot.x, lot.z, lot.ry, seg[2], seg[3]);
      return [round2(a[0]), round2(a[1]), round2(b[0]), round2(b[1])];
    });
    const signXZ = toWorld(lot.x, lot.z, lot.ry, EMPTY_PLOT_BASE.signLocal[0], EMPTY_PLOT_BASE.signLocal[2]);
    return {
      kind: EMPTY_PLOT_BASE.kind,
      layout_idx: normalizeLayoutIdx(layoutIdx),
      lot_no: lot.lot_no,
      x: lot.x,
      z: lot.z,
      ry: lot.ry,
      w: LOT_W,
      d: LOT_D,
      gateW: EMPTY_PLOT_BASE.gateW,
      postSpacing: EMPTY_PLOT_BASE.postSpacing,
      postH: EMPTY_PLOT_BASE.postH,
      railH: EMPTY_PLOT_BASE.railH,
      label: EMPTY_PLOT_BASE.label,
      signPos: [round2(signXZ[0]), EMPTY_PLOT_BASE.signLocal[1], round2(signXZ[1])],
      corners: lotCorners(layoutIdx, lotNo),
      segments: EMPTY_PLOT_BASE.segments,
      worldSegments,
      door: lot.door,
      ramp: lot.ramp,
      mailbox: lot.mailbox,
      instanced: true
    };
  }

  /* Returns [x, z] points for all town PLACES plus all 10 lot doors and ramps. */
  function allEntrances(layoutIdx) {
    const out = [];
    const keys = Object.keys(PLACES);
    for (let i = 0; i < keys.length; i++) {
      const p = PLACES[keys[i]];
      out.push([p[0], p[1]]);
    }
    const lots = getLayout(layoutIdx).lots;
    for (let i = 0; i < lots.length; i++) {
      out.push([lots[i].door[0], lots[i].door[1]]);
      out.push([lots[i].ramp[0], lots[i].ramp[1]]);
    }
    return out;
  }

  const TownLayouts = {
    LOT_W,
    LOT_D,
    LOTS_PER_LAYOUT,
    CLEARINGS_PER_LAYOUT,
    MIN_PITCH,
    BOUND,
    HILL,
    PLACES,
    CREEK_PTS,
    EXCLUSIONS,
    LOCAL,
    EMPTY_PLOT_BASE,
    LAYOUTS,
    normalizeLayoutIdx,
    getLayout,
    getLot,
    lotWorld,
    lotCorners,
    lotApronCorners,
    santaClearings,
    emptyPlot,
    allEntrances,
    inBounds
  };

  root.SD = root.SD || {};
  root.SD.TownLayouts = TownLayouts;
  if (typeof module !== "undefined" && module.exports) module.exports = TownLayouts;
})(typeof window !== "undefined" ? window : globalThis);
