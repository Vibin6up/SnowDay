/* Snow Day remote greybox capsules, 1-draw-call instanced name-tag atlas (M-06),
   and 10 Hz door-clamped visual separation solver (SD.Capsules).
   Classic IIFE (zero ES modules, zero bundler). Pure math runs headless in Node
   with zero DOM/THREE dependencies; Three.js builders take THREE as a parameter
   (or window.THREE) and dispose cleanly with zero texture leaks.

   Sizing strictly follows appearanceGrade (never question grade / level):
     k1      : H 1.550, R 0.30, shaft 0.950
     g23     : H 1.800, R 0.34, shaft 1.120
     g45     : H 2.073, R 0.38, shaft 1.313
     teacher : H 2.320, R 0.40, shaft 1.520 (visible only; gold scarf + apple tag) */
(function (root) {
  "use strict";

  const BANDS = Object.freeze({
    k1: Object.freeze({
      key: "k1",
      label: "K-1",
      H: 1.55,
      R: 0.30,
      shaft: 0.95,
      visorW: 0.36,
      visorH: 0.14,
      visorD: 0.16,
      visorY: 1.24,
      visorZ: 0.285,
      scarf: false,
      scarfColor: 0,
      appleTag: false
    }),
    g23: Object.freeze({
      key: "g23",
      label: "2-3",
      H: 1.80,
      R: 0.34,
      shaft: 1.12,
      visorW: 0.40,
      visorH: 0.15,
      visorD: 0.18,
      visorY: 1.44,
      visorZ: 0.323,
      scarf: false,
      scarfColor: 0,
      appleTag: false
    }),
    g45: Object.freeze({
      key: "g45",
      label: "4-5",
      H: 2.073,
      R: 0.38,
      shaft: 1.313,
      visorW: 0.44,
      visorH: 0.16,
      visorD: 0.19,
      visorY: 1.66,
      visorZ: 0.361,
      scarf: false,
      scarfColor: 0,
      appleTag: false
    }),
    teacher: Object.freeze({
      key: "teacher",
      label: "Teacher",
      H: 2.32,
      R: 0.40,
      shaft: 1.52,
      visorW: 0.46,
      visorH: 0.17,
      visorD: 0.20,
      visorY: 1.90,
      visorZ: 0.38,
      scarf: true,
      scarfColor: 0xffcf4a,
      appleTag: true
    })
  });

  const DEFAULT_CAPSULE_COLOR = 0x5c8ad6;
  const TEACHER_SCARF_COLOR = 0xffcf4a;
  const VISOR_COLOR = 0x1d2b4f;
  const SEATED_RATIO = 0.78;

  /* M-06 Name-tag atlas constants */
  const TIER_CAPS = Object.freeze({
    low: 6,
    lite: 6,
    mid: 8,
    medium: 8,
    high: 10,
    0: 6,
    1: 8,
    2: 10
  });
  const TAG_MAX_DIST = 25.0;
  const TAG_SOLVE_INTERVAL = 0.1;
  const LARGE_PRINT_SCALE = 1.3;
  const ATLAS_COLS = 4;
  const ATLAS_ROWS = 8;
  const ATLAS_MAX_SLOTS = ATLAS_COLS * ATLAS_ROWS; /* 32 total: 0..30 tags, 31 dot */
  const DOT_SLOT = ATLAS_MAX_SLOTS - 1;
  const CELL_W = 256;
  const CELL_H = 64;
  const ATLAS_W = ATLAS_COLS * CELL_W; /* 1024 */
  const ATLAS_H = ATLAS_ROWS * CELL_H; /* 512 */
  const BASE_TAG_W = 116;
  const BASE_TAG_H = 28;
  const BASE_TAG_GAP = 4;
  const BASE_DOT_PX = 12;

  /* 10 Hz door-clamped separation constants (Spec section 9) */
  const SEP_RADIUS = 0.9;
  const SEP_INTERVAL = 0.1;
  const DOOR_CLAMP_DIST = 3.0;
  const DOOR_RAMP_DIST = 1.5;
  const MAX_SEP_OFFSET = 0.9;

  /* ---------------- Band & Capsule Pure Specs ---------------- */
  function isTeacherRole(person) {
    if (!person) return false;
    const role = person.role;
    return role === "staff" || role === "teacher";
  }

  function isInvisibleTeacher(person) {
    if (!isTeacherRole(person)) return false;
    return person.vis === 1 || person.vis === "invisible" || person.invisible === true;
  }

  /* Reads strictly appearanceGrade / appearance_grade (never questionGrade/level/grade). */
  function resolveBand(person) {
    if (isTeacherRole(person)) return "teacher";
    if (!person || typeof person !== "object") return "g23";
    const raw = person.appearanceGrade !== undefined ? person.appearanceGrade : person.appearance_grade;
    if (raw === undefined || raw === null || raw === "") return "g23";
    if (typeof raw === "string") {
      const s = raw.trim().toLowerCase();
      if (s === "k" || s === "kindergarten" || s === "k1" || s === "0" || s === "1") return "k1";
      if (s === "2" || s === "3" || s === "g23") return "g23";
      if (s === "4" || s === "5" || s === "g45") return "g45";
      const parsed = Number(s);
      if (!Number.isFinite(parsed)) return "g23";
      return parsed < 1.5 ? "k1" : parsed < 3.5 ? "g23" : "g45";
    }
    if (typeof raw === "number" && Number.isFinite(raw)) {
      return raw < 1.5 ? "k1" : raw < 3.5 ? "g23" : "g45";
    }
    return "g23";
  }

  function capsuleSpec(person, opts) {
    const o = opts || {};
    if (isInvisibleTeacher(person)) {
      return {
        visible: false,
        band: "teacher",
        H: 0,
        R: 0,
        shaft: 0,
        renderH: 0,
        pivotY: 0,
        facing: "+Z",
        seated: false,
        mobilityAid: false,
        scarf: false,
        scarfColor: 0,
        appleTag: false,
        visor: null,
        headY: 0,
        tagY: 0
      };
    }
    const bandKey = resolveBand(person);
    const b = BANDS[bandKey];
    const mobilityAid = !!(
      o.mobilityAid || o.wheelchair ||
      (person && (person.mobilityAid || person.mobility_aid || person.wheelchair))
    );
    const seated = !!(o.seated || mobilityAid || (person && person.seated));
    const renderH = seated ? Math.round(b.H * SEATED_RATIO * 1000) / 1000 : b.H;
    const visorY = seated ? Math.round(renderH * 0.80 * 1000) / 1000 : b.visorY;
    const headY = seated ? Math.round((renderH - b.R) * 1000) / 1000 : Math.round((b.H - b.R) * 1000) / 1000;
    return {
      visible: true,
      band: b.key,
      H: b.H,
      R: b.R,
      shaft: b.shaft,
      renderH,
      pivotY: 0,
      facing: "+Z",
      seated,
      mobilityAid,
      wheelR: mobilityAid ? Math.round(Math.min(b.R * 0.82, 0.30) * 1000) / 1000 : 0,
      scarf: b.scarf,
      scarfColor: b.scarf ? TEACHER_SCARF_COLOR : 0,
      appleTag: b.appleTag,
      visor: {
        w: b.visorW,
        h: b.visorH,
        d: b.visorD,
        y: visorY,
        z: b.visorZ
      },
      headY,
      tagY: Math.round((renderH + 0.42) * 1000) / 1000
    };
  }

  /* ---------------- Three.js Greybox Capsule Builder ---------------- */
  function makeCapsuleGeo(T3, R, shaft) {
    if (typeof T3.CapsuleGeometry === "function") {
      return new T3.CapsuleGeometry(R, shaft, 4, 8);
    }
    return new T3.CylinderGeometry(R, R, shaft + R * 2, 8);
  }

  function createCapsulePool(T3) {
    const geos = new Map();
    const mats = new Map();
    let disposed = false;

    function geo(key, fn) {
      let g = geos.get(key);
      if (!g) { g = fn(); geos.set(key, g); }
      return g;
    }
    function mat(color) {
      let m = mats.get(color);
      if (!m) {
        m = new T3.MeshLambertMaterial({ color });
        mats.set(color, m);
      }
      return m;
    }

    function build(person, opts) {
      if (disposed) return null;
      const spec = capsuleSpec(person, opts);
      if (!spec.visible) return null;
      const o = opts || {};
      const bodyColor = o.color != null ? o.color : (person && person.color != null ? person.color : DEFAULT_CAPSULE_COLOR);
      const group = new T3.Group();
      const bodyGroup = new T3.Group();
      group.add(bodyGroup);
      group.userData = group.userData || {};
      group.userData.capsuleBand = spec.band;
      group.userData.seated = spec.seated;
      group.userData.mobilityAid = spec.mobilityAid;

      const R = spec.R;
      const shaft = spec.shaft;
      const bMat = mat(bodyColor);
      const vMat = mat(VISOR_COLOR);

      if (spec.seated) {
        const seatY = R * 0.85;
        const torsoShaft = Math.max(0.24, spec.renderH - seatY - R * 1.4);
        const bodyMesh = new T3.Mesh(geo("seat:" + spec.band, () => makeCapsuleGeo(T3, R * 0.86, torsoShaft)), bMat);
        bodyMesh.position.set(0, seatY + torsoShaft * 0.5 + R * 0.86, 0.01);
        bodyGroup.add(bodyMesh);

        const baseMesh = new T3.Mesh(geo("base:" + spec.band, () => new T3.BoxGeometry(R * 1.5, 0.14, R * 1.65)), mat(0x4c5870));
        baseMesh.position.set(0, seatY * 0.65, -0.02);
        bodyGroup.add(baseMesh);

        const backMesh = new T3.Mesh(geo("back:" + spec.band, () => new T3.BoxGeometry(R * 1.45, R * 1.65, 0.08)), mat(0x4c5870));
        backMesh.position.set(0, seatY + R * 0.82, -R * 0.80);
        bodyGroup.add(backMesh);

        if (spec.mobilityAid) {
          const wr = spec.wheelR;
          const wGeo = geo("wheel:" + spec.band, () => new T3.TorusGeometry(wr, 0.035, 6, 12));
          const wMat = mat(0x2b344a);
          const wx = Math.max(0.12, R - 0.04);
          for (let s = -1; s <= 1; s += 2) {
            const wheel = new T3.Mesh(wGeo, wMat);
            wheel.rotation.y = Math.PI * 0.5;
            wheel.position.set(s * wx, wr + 0.02, -0.04);
            bodyGroup.add(wheel);
          }
        }
      } else {
        const bodyMesh = new T3.Mesh(geo("stand:" + spec.band, () => makeCapsuleGeo(T3, R, shaft)), bMat);
        bodyMesh.position.set(0, spec.H * 0.5, 0);
        bodyGroup.add(bodyMesh);
      }

      /* Facing +Z visor fin */
      const visor = new T3.Mesh(
        geo("visor:" + spec.band, () => new T3.BoxGeometry(spec.visor.w, spec.visor.h, spec.visor.d)),
        vMat
      );
      visor.position.set(0, spec.visor.y, spec.visor.z);
      bodyGroup.add(visor);

      /* Visible teacher gold scarf */
      if (spec.scarf) {
        const sMat = mat(TEACHER_SCARF_COLOR);
        const scarfY = spec.seated ? spec.renderH - R * 1.55 : spec.H - R * 2.05;
        const ring = new T3.Mesh(geo("scarfRing:" + spec.band, () => new T3.TorusGeometry(R * 0.96, 0.065, 6, 14)), sMat);
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(0, scarfY, 0);
        bodyGroup.add(ring);

        const tail = new T3.Mesh(geo("scarfTail:" + spec.band, () => new T3.BoxGeometry(0.14, 0.52, 0.06)), sMat);
        tail.position.set(R * 0.25, scarfY - 0.26, -R * 0.92);
        bodyGroup.add(tail);
      }

      /* Flat ground footprint ring centered at y = 0.02 */
      const shadowMesh = new T3.Mesh(
        geo("shadow:" + spec.band, () => new T3.CircleGeometry(R * 1.1, 12)),
        mat(0x28344c)
      );
      shadowMesh.rotation.x = -Math.PI * 0.5;
      shadowMesh.position.set(0, 0.02, 0);
      group.add(shadowMesh);

      const handle = {
        root: group,
        body: bodyGroup,
        shadow: shadowMesh,
        spec,
        phase: (o.phase || 0),
        bobAmp: spec.seated ? 0.015 : 0.055,
        disposed: false,
        dispose() {
          if (handle.disposed) return;
          handle.disposed = true;
          if (group.parent && typeof group.parent.remove === "function") group.parent.remove(group);
        }
      };
      return handle;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      geos.forEach((g) => { if (g && typeof g.dispose === "function") g.dispose(); });
      mats.forEach((m) => { if (m && typeof m.dispose === "function") m.dispose(); });
      geos.clear();
      mats.clear();
    }

    return {
      build,
      dispose,
      stats() {
        return { geometries: geos.size, materials: mats.size, disposed };
      }
    };
  }

  function createCapsuleMesh(T3, person, opts) {
    const pool = createCapsulePool(T3);
    const h = pool.build(person, opts);
    if (!h) { pool.dispose(); return null; }
    const origDispose = h.dispose;
    h.dispose = function () {
      origDispose();
      pool.dispose();
    };
    return h;
  }

  /* Zero per-frame allocations: mutates transforms in-place using scalars only. */
  function updateCapsuleTransform(handle, x, y, z, yaw, speed, airY, time) {
    if (!handle || handle.disposed) return;
    const ay = airY > 0 ? airY : 0;
    const spd = speed > 0 ? speed : 0;
    const moveK = spd > 1 ? 1 : spd;
    const bob = ay === 0 && moveK > 0.05
      ? Math.abs(Math.sin((time || 0) * (5.5 + spd * 0.35) + handle.phase)) * handle.bobAmp * moveK
      : 0;
    handle.root.position.set(x, y, z);
    handle.root.rotation.y = yaw;
    handle.body.position.set(0, ay + bob, 0);
    handle.shadow.position.set(0, 0.02, 0);
    const shScale = ay > 0 ? Math.max(0.55, 1 - ay * 0.14) : 1;
    handle.shadow.scale.set(shScale, shScale, 1);
  }

  /* ---------------- M-06 Name-Tag Atlas Pure Solver ---------------- */
  function tierCap(tier) {
    if (tier !== undefined && tier !== null && TIER_CAPS[tier] !== undefined) return TIER_CAPS[tier];
    return TIER_CAPS.mid;
  }

  function sanitizeTagName(name) {
    if (name == null) return "";
    return String(name).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 14);
  }

  function tagScale(opts) {
    if (opts && (opts.largePrint || opts.highContrast)) return LARGE_PRINT_SCALE;
    return 1.0;
  }

  function makeTagWorkspace(cap) {
    const size = Math.max(32, cap || 32);
    const candidates = [];
    const results = [];
    const placed = [];
    for (let i = 0; i < size; i++) {
      candidates.push({ item: null, idx: 0, sx: 0, sy: 0, dist: 0, depth: 1, isTeacher: false, idKey: "" });
      results.push({ id: "", mode: "hidden", row: 0, x: 0, y: 0, w: 0, h: 0, dist: 0, isTeacher: false, color: 0xffffff, name: "", sx: 0, sy: 0 });
      placed.push({ x0: 0, y0: 0, x1: 0, y1: 0 });
    }
    return {
      candidates,
      results,
      placed,
      proj: { sx: 0, sy: 0, visible: true, depth: 1 },
      out: { results, count: 0, pillCount: 0, dotCount: 0, skippedCount: 0, scale: 1, maxPills: 0 }
    };
  }

  function ensureWorkspaceCapacity(ws, n) {
    while (ws.candidates.length < n) {
      ws.candidates.push({ item: null, idx: 0, sx: 0, sy: 0, dist: 0, depth: 1, isTeacher: false, idKey: "" });
      ws.results.push({ id: "", mode: "hidden", row: 0, x: 0, y: 0, w: 0, h: 0, dist: 0, isTeacher: false, color: 0xffffff, name: "", sx: 0, sy: 0 });
      ws.placed.push({ x0: 0, y0: 0, x1: 0, y1: 0 });
    }
  }

  function overlapsAny(placed, placedCount, x0, y0, x1, y1) {
    for (let i = 0; i < placedCount; i++) {
      const p = placed[i];
      if (x0 < p.x1 && x1 > p.x0 && y0 < p.y1 && y1 > p.y0) return true;
    }
    return false;
  }

  /* Pure screen-space overlap solver (zero heap allocs when reusing workspace).
     Moves overlapping pills up 1 or 2 rows; if still overlapping (or beyond tier cap),
     demotes the tag to a colored dot ("dot"). */
  function solveTagLayout(items, opts, workspace, projectFn) {
    const o = opts || {};
    const n = items ? items.length : 0;
    const ws = workspace || makeTagWorkspace(n);
    ensureWorkspaceCapacity(ws, n);

    const range = o.range != null ? o.range : TAG_MAX_DIST;
    const scale = tagScale(o);
    const pillW = (o.baseW != null ? o.baseW : BASE_TAG_W) * scale;
    const pillH = (o.baseH != null ? o.baseH : BASE_TAG_H) * scale;
    const gap = (o.gap != null ? o.gap : BASE_TAG_GAP) * scale;
    const rowStep = o.rowStepPx != null ? o.rowStepPx : (pillH + gap);
    const dotPx = (o.dotSize != null ? o.dotSize : BASE_DOT_PX) * scale;
    const yDir = o.yUp ? 1 : -1;
    const vpH = o.viewportH != null ? o.viewportH : 0;
    const clampVp = o.clampViewport !== false && vpH > 0;
    const cap = o.maxCount != null ? Math.max(0, o.maxCount) : tierCap(o.tier);
    const maxPills = Math.min(cap, ATLAS_MAX_SLOTS - 1);

    let cCount = 0;
    let skippedCount = 0;
    const proj = ws.proj;

    for (let i = 0; i < n; i++) {
      const it = items[i];
      if (!it || it.visible === false) { skippedCount++; continue; }
      const dist = it.dist != null ? it.dist : 0;
      if (dist > range) { skippedCount++; continue; }
      let sx = it.sx != null ? it.sx : 0;
      let sy = it.sy != null ? it.sy : 0;
      let depth = it.depth != null ? it.depth : 1;
      if (projectFn) {
        proj.sx = sx; proj.sy = sy; proj.visible = true; proj.depth = depth;
        projectFn(it, proj);
        if (!proj.visible || proj.depth <= 0) { skippedCount++; continue; }
        sx = proj.sx; sy = proj.sy; depth = proj.depth;
      } else if (depth <= 0) {
        skippedCount++;
        continue;
      }
      const c = ws.candidates[cCount++];
      c.item = it;
      c.idx = i;
      c.sx = sx;
      c.sy = sy;
      c.dist = dist;
      c.depth = depth;
      c.isTeacher = !!(it.isTeacher || isTeacherRole(it));
      c.idKey = it.id != null ? String(it.id) : String(i);
    }

    /* In-place insertion sort: teacher first, then closest dist, then id ascending. */
    for (let i = 1; i < cCount; i++) {
      const cur = ws.candidates[i];
      let j = i - 1;
      while (j >= 0) {
        const prev = ws.candidates[j];
        let after = false;
        if (cur.isTeacher !== prev.isTeacher) after = cur.isTeacher;
        else if (cur.dist !== prev.dist) after = cur.dist < prev.dist;
        else after = cur.idKey < prev.idKey;
        if (!after) break;
        ws.candidates[j + 1] = prev;
        j--;
      }
      ws.candidates[j + 1] = cur;
    }

    let pillCount = 0;
    let dotCount = 0;
    const halfW = pillW * 0.5;
    const halfH = pillH * 0.5;
    const halfGap = gap * 0.5;

    for (let i = 0; i < cCount; i++) {
      const c = ws.candidates[i];
      const it = c.item;
      const r = ws.results[i];
      r.id = c.idKey;
      r.dist = c.dist;
      r.isTeacher = c.isTeacher;
      r.color = it.color != null ? it.color : (c.isTeacher ? TEACHER_SCARF_COLOR : DEFAULT_CAPSULE_COLOR);
      r.name = it.name != null ? sanitizeTagName(it.name) : "";
      r.sx = c.sx;
      r.sy = c.sy;

      let placedMode = "dot";
      let placedRow = 0;
      let py = c.sy;

      if (pillCount < maxPills && r.name.length > 0) {
        for (let row = 0; row <= 2; row++) {
          const tryY = c.sy + yDir * row * rowStep;
          if (clampVp && row > 0) {
            if (!o.yUp && tryY - halfH < 0) continue;
            if (o.yUp && tryY + halfH > vpH) continue;
          }
          const x0 = c.sx - halfW - halfGap;
          const x1 = c.sx + halfW + halfGap;
          const y0 = tryY - halfH - halfGap;
          const y1 = tryY + halfH + halfGap;
          if (!overlapsAny(ws.placed, pillCount, x0, y0, x1, y1)) {
            const box = ws.placed[pillCount];
            box.x0 = x0; box.y0 = y0; box.x1 = x1; box.y1 = y1;
            pillCount++;
            placedMode = "pill";
            placedRow = row;
            py = tryY;
            break;
          }
        }
      }

      if (placedMode === "pill") {
        r.mode = "pill";
        r.row = placedRow;
        r.x = c.sx;
        r.y = py;
        r.w = pillW;
        r.h = pillH;
      } else {
        r.mode = "dot";
        r.row = 0;
        r.x = c.sx;
        r.y = c.sy;
        r.w = dotPx;
        r.h = dotPx;
        dotCount++;
      }
    }

    const out = ws.out;
    out.results = ws.results;
    out.count = cCount;
    out.pillCount = pillCount;
    out.dotCount = dotCount;
    out.skippedCount = skippedCount;
    out.scale = scale;
    out.maxPills = maxPills;
    return out;
  }

  function createTagSolver(opts) {
    const baseOpts = Object.assign({}, opts || {});
    const interval = baseOpts.interval != null ? baseOpts.interval : TAG_SOLVE_INTERVAL;
    const ws = makeTagWorkspace(baseOpts.capacity || ATLAS_MAX_SLOTS);
    let accum = interval; /* solve immediately on first call */
    let dirty = true;
    let solveCount = 0;
    let last = ws.out;
    last.scale = tagScale(baseOpts);
    last.maxPills = tierCap(baseOpts.tier);
    const stepOut = { solved: false, result: last, solveCount: 0 };

    return {
      setOptions(patch) {
        if (!patch) return;
        const keys = Object.keys(patch);
        for (let i = 0; i < keys.length; i++) baseOpts[keys[i]] = patch[keys[i]];
        dirty = true;
      },
      markDirty() { dirty = true; },
      step(dt, items, projectFn) {
        const d = dt > 0 ? dt : 0;
        accum += d;
        if (!dirty && accum < interval) {
          stepOut.solved = false;
          stepOut.result = last;
          stepOut.solveCount = solveCount;
          return stepOut;
        }
        accum = accum >= interval ? (accum - interval) : 0;
        if (accum > interval) accum = 0;
        dirty = false;
        last = solveTagLayout(items, baseOpts, ws, projectFn);
        solveCount++;
        stepOut.solved = true;
        stepOut.result = last;
        stepOut.solveCount = solveCount;
        return stepOut;
      },
      last() { return last; },
      solveCount() { return solveCount; }
    };
  }

  /* ---------------- 1-Draw-Call Instanced Readable Name-Tag Atlas ---------------- */
  function defaultCreateCanvas(w, h) {
    if (typeof document !== "undefined" && typeof document.createElement === "function") {
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      return cv;
    }
    return null;
  }

  function slotRectUV(slot) {
    const col = slot % ATLAS_COLS;
    const row = Math.floor(slot / ATLAS_COLS);
    const u0 = col / ATLAS_COLS;
    const du = 1 / ATLAS_COLS;
    const dv = 1 / ATLAS_ROWS;
    /* Flip V for standard WebGL bottom-left UV origin. */
    const v0 = 1 - (row + 1) * dv;
    return [u0, v0, du, dv];
  }

  function drawDotCell(ctx) {
    if (!ctx) return;
    const col = DOT_SLOT % ATLAS_COLS;
    const row = Math.floor(DOT_SLOT / ATLAS_COLS);
    const ox = col * CELL_W;
    const oy = row * CELL_H;
    ctx.clearRect(ox, oy, CELL_W, CELL_H);
    const cx = ox + CELL_W * 0.5;
    const cy = oy + CELL_H * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = "#1d2b4f";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 19, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }

  function drawPillCell(ctx, slot, name, opts) {
    if (!ctx) return;
    const col = slot % ATLAS_COLS;
    const row = Math.floor(slot / ATLAS_COLS);
    const ox = col * CELL_W;
    const oy = row * CELL_H;
    const isTeacher = !!(opts && opts.isTeacher);
    const highContrast = !!(opts && opts.highContrast);
    ctx.clearRect(ox, oy, CELL_W, CELL_H);

    const padX = 10, padY = 6, w = CELL_W - padX * 2, h = CELL_H - padY * 2, r = 24;
    const x = ox + padX, y = oy + padY;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    if (typeof ctx.arcTo === "function") {
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.closePath();

    if (isTeacher) {
      ctx.fillStyle = highContrast ? "#000000" : "rgba(56,34,4,0.92)";
      ctx.fill();
      ctx.lineWidth = highContrast ? 5 : 4;
      ctx.strokeStyle = "#ffcf4a";
      ctx.stroke();

      /* Gold apple badge on left side of teacher pill */
      const ax = x + 28, ay = y + h * 0.5 + 2;
      ctx.beginPath();
      ctx.arc(ax, ay, 13, 0, Math.PI * 2);
      ctx.fillStyle = "#ffcf4a";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ax, ay, 9, 0, Math.PI * 2);
      ctx.fillStyle = "#d9483b";
      ctx.fill();
      ctx.fillStyle = "#4fa84b";
      ctx.fillRect(ax + 1, ay - 13, 6, 4);
      ctx.fillStyle = "#6e4627";
      ctx.fillRect(ax - 1, ay - 15, 2, 6);
    } else {
      ctx.fillStyle = highContrast ? "#000000" : "rgba(29,43,79,0.90)";
      ctx.fill();
      if (highContrast) {
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }
    }

    ctx.fillStyle = isTeacher ? "#fff6d6" : "#ffffff";
    ctx.font = highContrast ? '800 32px "Fredoka", "Andika", sans-serif' : '700 30px "Fredoka", "Andika", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const textX = isTeacher ? ox + CELL_W * 0.5 + 14 : ox + CELL_W * 0.5;
    const maxTextW = isTeacher ? w - 64 : w - 26;
    ctx.fillText(name, textX, oy + CELL_H * 0.5 + 1, maxTextW);
  }

  function createNameTagAtlas(T3, opts) {
    const o = opts || {};
    const createCanvas = o.createCanvas || defaultCreateCanvas;
    const canvas = createCanvas(ATLAS_W, ATLAS_H);
    const ctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
    const texture = new T3.CanvasTexture(canvas);
    texture.minFilter = T3.LinearFilter;
    texture.magFilter = T3.LinearFilter;
    texture.generateMipmaps = false;
    drawDotCell(ctx);
    texture.needsUpdate = true;

    const freeSlots = [];
    for (let s = DOT_SLOT - 1; s >= 0; s--) freeSlots.push(s);
    const entries = new Map(); /* id -> { slot, name, isTeacher, color } */

    let largePrint = !!o.largePrint;
    let highContrast = !!o.highContrast;
    let tier = o.tier || "mid";
    let disposed = false;

    const maxInstances = ATLAS_MAX_SLOTS;
    const aOrigin = new Float32Array(maxInstances * 3);
    const aShift = new Float32Array(maxInstances * 4); /* [dxPx, dyPx, wPx, hPx] */
    const aUvRect = new Float32Array(maxInstances * 4); /* [u0, v0, du, dv] */
    const aTint = new Float32Array(maxInstances * 4); /* [r, g, b, alpha] */

    const geo = new T3.PlaneGeometry(1, 1);
    const attrOrigin = new T3.InstancedBufferAttribute(aOrigin, 3);
    const attrShift = new T3.InstancedBufferAttribute(aShift, 4);
    const attrUvRect = new T3.InstancedBufferAttribute(aUvRect, 4);
    const attrTint = new T3.InstancedBufferAttribute(aTint, 4);
    geo.setAttribute("aOrigin", attrOrigin);
    geo.setAttribute("aShift", attrShift);
    geo.setAttribute("aUvRect", attrUvRect);
    geo.setAttribute("aTint", attrTint);

    const mat = new T3.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uAtlas: { value: texture },
        uViewport: { value: [1280, 720] }
      },
      vertexShader: [
        "attribute vec3 aOrigin;",
        "attribute vec4 aShift;",
        "attribute vec4 aUvRect;",
        "attribute vec4 aTint;",
        "uniform vec2 uViewport;",
        "varying vec2 vUv;",
        "varying vec4 vTint;",
        "void main() {",
        "  vec4 clip = projectionMatrix * modelViewMatrix * vec4(aOrigin, 1.0);",
        "  vec2 px = (position.xy * aShift.zw + aShift.xy) / max(uViewport, vec2(1.0)) * 2.0;",
        "  clip.xy += px * clip.w;",
        "  gl_Position = clip;",
        "  vUv = aUvRect.xy + uv * aUvRect.zw;",
        "  vTint = aTint;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uAtlas;",
        "varying vec2 vUv;",
        "varying vec4 vTint;",
        "void main() {",
        "  vec4 tex = texture2D(uAtlas, vUv);",
        "  if (tex.a < 0.04) discard;",
        "  gl_FragColor = vec4(tex.rgb * vTint.rgb, tex.a * vTint.a);",
        "}"
      ].join("\n")
    });

    const mesh = new T3.InstancedMesh(geo, mat, maxInstances);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    if (o.parent && typeof o.parent.add === "function") o.parent.add(mesh);

    const solver = createTagSolver({ tier, largePrint, highContrast, range: o.range != null ? o.range : TAG_MAX_DIST });
    const dotUv = slotRectUV(DOT_SLOT);
    let lastPillCount = 0;
    let lastDotCount = 0;

    function redrawAll() {
      entries.forEach((e) => {
        drawPillCell(ctx, e.slot, e.name, { isTeacher: e.isTeacher, highContrast });
      });
      drawDotCell(ctx);
      texture.needsUpdate = true;
    }

    function setTag(id, name, tagOpts) {
      if (disposed) return false;
      const key = String(id);
      const clean = sanitizeTagName(name);
      const to = tagOpts || {};
      const isTeacher = !!(to.isTeacher || isTeacherRole(to));
      const color = to.color != null ? to.color : (isTeacher ? TEACHER_SCARF_COLOR : DEFAULT_CAPSULE_COLOR);
      let entry = entries.get(key);
      if (!entry) {
        if (!freeSlots.length) return false;
        entry = { slot: freeSlots.pop(), name: clean, isTeacher, color, uv: null };
        entry.uv = slotRectUV(entry.slot);
        entries.set(key, entry);
      } else {
        if (entry.name === clean && entry.isTeacher === isTeacher && entry.color === color) return true;
        entry.name = clean;
        entry.isTeacher = isTeacher;
        entry.color = color;
      }
      drawPillCell(ctx, entry.slot, entry.name, { isTeacher: entry.isTeacher, highContrast });
      texture.needsUpdate = true;
      solver.markDirty();
      return true;
    }

    function removeTag(id) {
      if (disposed) return false;
      const key = String(id);
      const entry = entries.get(key);
      if (!entry) return false;
      const col = entry.slot % ATLAS_COLS;
      const row = Math.floor(entry.slot / ATLAS_COLS);
      if (ctx) ctx.clearRect(col * CELL_W, row * CELL_H, CELL_W, CELL_H);
      freeSlots.push(entry.slot);
      entries.delete(key);
      texture.needsUpdate = true;
      solver.markDirty();
      return true;
    }

    function setStyle(patch) {
      if (disposed || !patch) return;
      let needRedraw = false;
      if (patch.tier !== undefined && patch.tier !== tier) { tier = patch.tier; solver.setOptions({ tier }); }
      if (patch.largePrint !== undefined && !!patch.largePrint !== largePrint) {
        largePrint = !!patch.largePrint;
        solver.setOptions({ largePrint });
      }
      if (patch.highContrast !== undefined && !!patch.highContrast !== highContrast) {
        highContrast = !!patch.highContrast;
        solver.setOptions({ highContrast });
        needRedraw = true;
      }
      if (needRedraw) redrawAll();
    }

    /* Updates instanced buffers in-place (zero allocations). */
    function update(dt, items, projectFn, viewportW, viewportH) {
      if (disposed) return 0;
      const vw = viewportW > 0 ? viewportW : 1280;
      const vh = viewportH > 0 ? viewportH : 720;
      if (mat.uniforms && mat.uniforms.uViewport) {
        mat.uniforms.uViewport.value[0] = vw;
        mat.uniforms.uViewport.value[1] = vh;
      }
      solver.setOptions({ viewportW: vw, viewportH: vh });
      const res = solver.step(dt, items, projectFn).result;
      lastPillCount = res.pillCount;
      lastDotCount = res.dotCount;

      let outIdx = 0;
      for (let i = 0; i < res.count && outIdx < maxInstances; i++) {
        const r = res.results[i];
        const entry = entries.get(r.id);
        if (!entry) continue;
        const it = items[i];
        let ox = 0, oy = 0, oz = 0;
        if (it && it.id != null && String(it.id) === r.id) {
          ox = it.x || 0; oy = it.y || 0; oz = it.z || 0;
        } else {
          for (let k = 0; k < items.length; k++) {
            const q = items[k];
            if (q && String(q.id) === r.id) { ox = q.x || 0; oy = q.y || 0; oz = q.z || 0; break; }
          }
        }
        const i3 = outIdx * 3;
        const i4 = outIdx * 4;
        aOrigin[i3] = ox; aOrigin[i3 + 1] = oy; aOrigin[i3 + 2] = oz;

        const isPill = r.mode === "pill";
        const dyScreen = r.y - r.sy; /* positive when moved downward, negative when moved up */
        aShift[i4] = 0;
        aShift[i4 + 1] = -dyScreen; /* screen-up (-dy) maps to clip-up (+y) */
        aShift[i4 + 2] = r.w;
        aShift[i4 + 3] = r.h;

        const uv = isPill ? entry.uv : dotUv;
        aUvRect[i4] = uv[0]; aUvRect[i4 + 1] = uv[1]; aUvRect[i4 + 2] = uv[2]; aUvRect[i4 + 3] = uv[3];

        if (isPill) {
          aTint[i4] = 1; aTint[i4 + 1] = 1; aTint[i4 + 2] = 1; aTint[i4 + 3] = 1;
        } else {
          const c = entry.color;
          aTint[i4] = ((c >> 16) & 255) / 255;
          aTint[i4 + 1] = ((c >> 8) & 255) / 255;
          aTint[i4 + 2] = (c & 255) / 255;
          aTint[i4 + 3] = 1;
        }
        outIdx++;
      }

      mesh.count = outIdx;
      attrOrigin.needsUpdate = true;
      attrShift.needsUpdate = true;
      attrUvRect.needsUpdate = true;
      attrTint.needsUpdate = true;
      return outIdx;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (mesh.parent && typeof mesh.parent.remove === "function") mesh.parent.remove(mesh);
      if (typeof mesh.dispose === "function") mesh.dispose();
      if (texture && typeof texture.dispose === "function") texture.dispose();
      if (canvas) { canvas.width = 0; canvas.height = 0; }
      if (geo && typeof geo.dispose === "function") geo.dispose();
      if (mat && typeof mat.dispose === "function") mat.dispose();
      entries.clear();
      freeSlots.length = 0;
      mesh.count = 0;
    }

    return {
      mesh,
      texture,
      setTag,
      removeTag,
      setStyle,
      update,
      dispose,
      stats() {
        return {
          drawCalls: disposed ? 0 : (mesh.count > 0 ? 1 : 0),
          activeInstances: mesh.count,
          usedSlots: entries.size,
          freeSlots: freeSlots.length,
          pillCount: lastPillCount,
          dotCount: lastDotCount,
          texturesAllocated: disposed ? 0 : 1,
          disposed
        };
      }
    };
  }

  /* ---------------- 10 Hz Door-Clamped 0.9 u Visual Separation Solver ---------------- */
  function doorClampFactor(x, z, doors, clampDist, rampDist) {
    if (!doors || !doors.length) return 1;
    const cd = clampDist != null ? clampDist : DOOR_CLAMP_DIST;
    const rd = rampDist != null ? rampDist : DOOR_RAMP_DIST;
    let minD = Infinity;
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (!d) continue;
      let dx = 0, dz = 0;
      if (Array.isArray(d)) { dx = x - d[0]; dz = z - d[1]; }
      else if (d.ent && Array.isArray(d.ent)) { dx = x - d.ent[0]; dz = z - d.ent[1]; }
      else { dx = x - (d.x || 0); dz = z - (d.z || 0); }
      const dist = Math.hypot(dx, dz);
      if (dist < minD) minD = dist;
    }
    if (minD <= cd) return 0;
    if (rd <= 0 || minD >= cd + rd) return 1;
    const u = (minD - cd) / rd;
    return u * u * (3 - 2 * u);
  }

  /* Soft visual separation (never blocks physical movement; clamped to exact 0 inside 3.0 m of any door). */
  function solveSeparation(entities, doors, localPlayer, opts) {
    if (!entities || !entities.length) return;
    const o = opts || {};
    const radius = o.radius != null ? o.radius : SEP_RADIUS;
    const clampDist = o.clampDist != null ? o.clampDist : DOOR_CLAMP_DIST;
    const rampDist = o.rampDist != null ? o.rampDist : DOOR_RAMP_DIST;
    const maxOffset = o.maxOffset != null ? o.maxOffset : MAX_SEP_OFFSET;
    const n = entities.length;

    for (let i = 0; i < n; i++) {
      const a = entities[i];
      if (!a) continue;
      const w = doorClampFactor(a.x, a.z, doors, clampDist, rampDist);
      if (w === 0) {
        a.ox = 0;
        a.oz = 0;
        continue;
      }
      let sx = 0, sz = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const b = entities[j];
        if (!b) continue;
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d >= radius) continue;
        const push = (radius - d) / radius * 0.5;
        if (d > 0.001) {
          sx += (dx / d) * push;
          sz += (dz / d) * push;
        } else {
          const ang = (i * 2.399963) + 0.5;
          sx += Math.sin(ang) * push;
          sz += Math.cos(ang) * push;
        }
      }
      if (localPlayer) {
        const dx = a.x - localPlayer.x;
        const dz = a.z - localPlayer.z;
        const d = Math.hypot(dx, dz);
        if (d < radius) {
          const push = (radius - d) / radius * 0.75;
          if (d > 0.001) {
            sx += (dx / d) * push;
            sz += (dz / d) * push;
          } else {
            const ang = (i * 2.399963) + 1.1;
            sx += Math.sin(ang) * push;
            sz += Math.cos(ang) * push;
          }
        }
      }
      sx *= w;
      sz *= w;
      const mag = Math.hypot(sx, sz);
      if (mag > maxOffset) {
        const s = maxOffset / mag;
        sx *= s;
        sz *= s;
      }
      a.ox = sx;
      a.oz = sz;
    }
  }

  function createSeparationSolver(opts) {
    const baseOpts = Object.assign({}, opts || {});
    const interval = baseOpts.interval != null ? baseOpts.interval : SEP_INTERVAL;
    let accum = 0;
    let stepCount = 0;

    return {
      step(dt, entities, doors, localPlayer) {
        const d = dt > 0 ? dt : 0;
        accum += d;
        if (accum < interval) return false;
        accum = accum % interval;
        solveSeparation(entities, doors, localPlayer, baseOpts);
        stepCount++;
        return true;
      },
      reset() { accum = 0; },
      stepCount() { return stepCount; }
    };
  }

  /* ---------------- M-22 Lightweight Remote Rides & Companion Pets ---------------- */
  const RIDE_IDS = Object.freeze(["boots", "skates", "skis", "snowboard", "snowmobile", "reindeer"]);
  const RIDE_SET = Object.freeze({ boots: true, skates: true, skis: true, snowboard: true, snowmobile: true, reindeer: true });
  const PET_IDS = Object.freeze([
    "none", "penguin", "fox", "owl", "husky", "snowman",
    "cardinal", "yeti", "cat", "dog", "bunny", "bear", "reindeer"
  ]);
  const PET_SET = Object.freeze({
    none: true, penguin: true, fox: true, owl: true, husky: true, snowman: true,
    cardinal: true, yeti: true, cat: true, dog: true, bunny: true, bear: true, reindeer: true
  });

  const SOCIAL_BUDGETS = Object.freeze({
    low: Object.freeze({ maxRides: 3, maxPets: 3, maxDist: 26 }),
    lite: Object.freeze({ maxRides: 3, maxPets: 3, maxDist: 26 }),
    mid: Object.freeze({ maxRides: 6, maxPets: 5, maxDist: 34 }),
    medium: Object.freeze({ maxRides: 6, maxPets: 5, maxDist: 34 }),
    high: Object.freeze({ maxRides: 8, maxPets: 6, maxDist: 42 }),
    0: Object.freeze({ maxRides: 3, maxPets: 3, maxDist: 26 }),
    1: Object.freeze({ maxRides: 6, maxPets: 5, maxDist: 34 }),
    2: Object.freeze({ maxRides: 8, maxPets: 6, maxDist: 42 })
  });

  const PET_PALETTES = Object.freeze({
    penguin:  Object.freeze({ body: 0x26354d, accent: 0xf7fbff, trim: 0xf29f2e, fly: false }),
    fox:      Object.freeze({ body: 0xf4f7fc, accent: 0xe7eef8, trim: 0x3b4860, fly: false }),
    owl:      Object.freeze({ body: 0xf2f5fa, accent: 0xd9e3f0, trim: 0xf0b238, fly: true }),
    husky:    Object.freeze({ body: 0x6f7f98, accent: 0xf4f7fc, trim: 0x3a82d4, fly: false }),
    snowman:  Object.freeze({ body: 0xf7fbff, accent: 0x4e8cd9, trim: 0xf07a24, fly: false }),
    cardinal: Object.freeze({ body: 0xd4373e, accent: 0x232a36, trim: 0xf2a52e, fly: true }),
    yeti:     Object.freeze({ body: 0x89c4f4, accent: 0xf2f8ff, trim: 0x2f5a8a, fly: false }),
    cat:      Object.freeze({ body: 0xeb9b4b, accent: 0xfff5e6, trim: 0x3b4860, fly: false }),
    dog:      Object.freeze({ body: 0xc98c53, accent: 0xfff4e0, trim: 0xd94848, fly: false }),
    bunny:    Object.freeze({ body: 0xf8f9fc, accent: 0xffd1dc, trim: 0x3b4860, fly: false }),
    bear:     Object.freeze({ body: 0xf2f6fb, accent: 0xd94848, trim: 0x2c3648, fly: false }),
    reindeer: Object.freeze({ body: 0x8c5b37, accent: 0x5c3920, trim: 0xd93a48, fly: false })
  });

  function normalizeRide(ride) {
    if (typeof ride !== "string") return "boots";
    const s = ride.trim().toLowerCase();
    return RIDE_SET[s] ? s : "boots";
  }

  function normalizePet(pet) {
    if (typeof pet !== "string") return "none";
    const s = pet.trim().toLowerCase();
    return PET_SET[s] ? s : "none";
  }

  function remoteSocialBudget(tier, opts) {
    const o = opts || {};
    const base = (tier !== undefined && tier !== null && SOCIAL_BUDGETS[tier]) || SOCIAL_BUDGETS.mid;
    const calm = !!(o.calm || o.reduceMotion);
    return {
      maxRides: o.maxRides != null ? Math.max(0, o.maxRides | 0) : base.maxRides,
      maxPets: o.maxPets != null ? Math.max(0, o.maxPets | 0) : base.maxPets,
      maxDist: o.maxDist != null ? Math.max(4, Number(o.maxDist)) : base.maxDist,
      animate: !calm
    };
  }

  function makeBallGeo(T3, r) {
    if (typeof T3.SphereGeometry === "function") return new T3.SphereGeometry(r, 8, 6);
    if (typeof T3.CapsuleGeometry === "function") return new T3.CapsuleGeometry(r, 0.01, 4, 8);
    return new T3.CylinderGeometry(r, r, r * 2, 8);
  }

  /* Lightweight pooled builder for remote classmates' rides & winter pets (shared geos/mats, zero texture allocs). */
  function createSocialPropPool(T3) {
    const geos = new Map();
    const mats = new Map();
    let disposed = false;

    function geo(key, fn) {
      let g = geos.get(key);
      if (!g) { g = fn(); geos.set(key, g); }
      return g;
    }
    function mat(color) {
      let m = mats.get(color);
      if (!m) {
        m = new T3.MeshLambertMaterial({ color });
        mats.set(color, m);
      }
      return m;
    }

    function buildRide(rideId, opts) {
      if (disposed) return null;
      const id = normalizeRide(rideId);
      if (id === "boots") return null;
      const o = opts || {};
      const g = new T3.Group();
      g.userData = g.userData || {};
      g.userData.socialRide = id;

      if (id === "skates") {
        const bGeo = geo("ride:skateBlade", () => new T3.BoxGeometry(0.06, 0.14, 0.56));
        const bMat = mat(0xe6f2ff);
        for (let s = -1; s <= 1; s += 2) {
          const m = new T3.Mesh(bGeo, bMat);
          m.position.set(s * 0.16, 0.07, 0.02);
          g.add(m);
        }
      } else if (id === "skis") {
        const sGeo = geo("ride:ski", () => new T3.BoxGeometry(0.14, 0.05, 1.52));
        const sMat = mat(o.color != null ? o.color : 0x3b86d6);
        for (let s = -1; s <= 1; s += 2) {
          const m = new T3.Mesh(sGeo, sMat);
          m.position.set(s * 0.19, 0.03, 0.08);
          g.add(m);
        }
      } else if (id === "snowboard") {
        const dGeo = geo("ride:board", () => new T3.BoxGeometry(0.46, 0.07, 1.44));
        const deck = new T3.Mesh(dGeo, mat(o.color != null ? o.color : 0xd95b5b));
        deck.position.set(0, 0.04, 0);
        deck.rotation.y = 0.24;
        g.add(deck);
        const stripe = new T3.Mesh(
          geo("ride:boardStripe", () => new T3.BoxGeometry(0.16, 0.08, 1.32)),
          mat(0xffcf4a)
        );
        stripe.position.set(0, 0.045, 0);
        stripe.rotation.y = 0.24;
        g.add(stripe);
      } else if (id === "snowmobile") {
        const body = new T3.Mesh(
          geo("ride:smBody", () => new T3.BoxGeometry(0.86, 0.44, 1.82)),
          mat(o.color != null ? o.color : 0xd93a48)
        );
        body.position.set(0, 0.28, 0.05);
        g.add(body);
        const shield = new T3.Mesh(
          geo("ride:smShield", () => new T3.BoxGeometry(0.68, 0.34, 0.12)),
          mat(0x88d4ff)
        );
        shield.position.set(0, 0.62, 0.52);
        shield.rotation.x = -0.35;
        g.add(shield);
        const lamp = new T3.Mesh(
          geo("ride:smLamp", () => new T3.BoxGeometry(0.32, 0.14, 0.1)),
          mat(0xffe680)
        );
        lamp.position.set(0, 0.4, 0.96);
        g.add(lamp);
      } else if (id === "reindeer") {
        const santaOff = o.santaOn === false;
        const body = new T3.Mesh(
          geo("ride:deerBody", () => new T3.BoxGeometry(0.56, 0.48, 1.24)),
          mat(santaOff ? 0x4e8cd9 : 0x8b5a36)
        );
        body.position.set(0, 0.42, 0.22);
        g.add(body);
        const head = new T3.Mesh(
          geo("ride:deerHead", () => new T3.BoxGeometry(0.36, 0.34, 0.44)),
          mat(santaOff ? 0x3c74ba : 0x9c6842)
        );
        head.position.set(0, 0.86, 0.78);
        g.add(head);
        const nose = new T3.Mesh(
          geo("ride:deerNose", () => makeBallGeo(T3, 0.09)),
          mat(santaOff ? 0xffd24d : 0xe0323a)
        );
        nose.position.set(0, 0.84, 1.03);
        g.add(nose);
        if (!santaOff) {
          const antGeo = geo("ride:deerAntler", () => new T3.BoxGeometry(0.06, 0.38, 0.06));
          const antMat = mat(0xd8c3a5);
          for (let s = -1; s <= 1; s += 2) {
            const ant = new T3.Mesh(antGeo, antMat);
            ant.position.set(s * 0.18, 1.18, 0.74);
            ant.rotation.z = -s * 0.3;
            g.add(ant);
          }
        }
      }

      const handle = {
        root: g,
        rideId: id,
        disposed: false,
        dispose() {
          if (handle.disposed) return;
          handle.disposed = true;
          if (g.parent && typeof g.parent.remove === "function") g.parent.remove(g);
        }
      };
      return handle;
    }

    function buildPet(petId, opts) {
      if (disposed) return null;
      const id = normalizePet(petId);
      if (id === "none") return null;
      const pal = PET_PALETTES[id] || PET_PALETTES.penguin;
      const g = new T3.Group();
      const bodyGrp = new T3.Group();
      g.add(bodyGrp);
      g.userData = g.userData || {};
      g.userData.socialPet = id;

      const bodyMesh = new T3.Mesh(
        geo("pet:body:" + (id === "snowman" ? "snow" : "std"), () => makeBallGeo(T3, id === "snowman" ? 0.28 : 0.25)),
        mat(pal.body)
      );
      bodyMesh.position.set(0, pal.fly ? 1.25 : 0.28, 0);
      bodyGrp.add(bodyMesh);

      const headMesh = new T3.Mesh(
        geo("pet:head", () => makeBallGeo(T3, 0.18)),
        mat(id === "penguin" ? pal.body : pal.body)
      );
      headMesh.position.set(0, pal.fly ? 1.46 : 0.56, 0.08);
      bodyGrp.add(headMesh);

      const accentMesh = new T3.Mesh(
        geo("pet:accent:" + (pal.fly ? "wing" : "belly"), () =>
          pal.fly ? new T3.BoxGeometry(0.68, 0.06, 0.2) : new T3.BoxGeometry(0.24, 0.22, 0.14)
        ),
        mat(pal.accent)
      );
      accentMesh.position.set(0, pal.fly ? 1.28 : 0.30, pal.fly ? 0 : 0.19);
      bodyGrp.add(accentMesh);

      const trimMesh = new T3.Mesh(
        geo("pet:trim:" + (id === "bunny" ? "ears" : "nose"), () =>
          id === "bunny" ? new T3.BoxGeometry(0.22, 0.30, 0.08) : new T3.BoxGeometry(0.10, 0.08, 0.16)
        ),
        mat(pal.trim)
      );
      trimMesh.position.set(0, id === "bunny" ? 0.80 : (pal.fly ? 1.44 : 0.56), id === "bunny" ? 0.04 : 0.26);
      bodyGrp.add(trimMesh);

      const shadowMesh = new T3.Mesh(
        geo("pet:shadow", () => new T3.CircleGeometry(0.28, 10)),
        mat(0x28344c)
      );
      shadowMesh.rotation.x = -Math.PI * 0.5;
      shadowMesh.position.set(0, 0.02, 0);
      g.add(shadowMesh);

      const handle = {
        root: g,
        body: bodyGrp,
        shadow: shadowMesh,
        petId: id,
        flying: pal.fly,
        phase: (opts && opts.phase) || 0,
        disposed: false,
        dispose() {
          if (handle.disposed) return;
          handle.disposed = true;
          if (g.parent && typeof g.parent.remove === "function") g.parent.remove(g);
        }
      };
      return handle;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      geos.forEach((g) => { if (g && typeof g.dispose === "function") g.dispose(); });
      mats.forEach((m) => { if (m && typeof m.dispose === "function") m.dispose(); });
      geos.clear();
      mats.clear();
    }

    return {
      buildRide,
      buildPet,
      dispose,
      stats() {
        return { geometries: geos.size, materials: mats.size, disposed };
      }
    };
  }

  function updateSocialPropTransform(rideHandle, petHandle, x, y, z, yaw, speed, time, opts) {
    const o = opts || {};
    const animate = o.animate !== false;
    const t = time || 0;
    const spd = speed > 0 ? speed : 0;
    if (rideHandle && !rideHandle.disposed) {
      rideHandle.root.position.set(x, y, z);
      rideHandle.root.rotation.y = yaw;
    }
    if (petHandle && !petHandle.disposed) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const sideX = -0.88, backZ = -0.58;
      const px = x + sideX * c + backZ * s;
      const pz = z - sideX * s + backZ * c;
      const bob = animate
        ? (petHandle.flying
          ? Math.sin(t * 4.2 + petHandle.phase) * 0.14
          : Math.abs(Math.sin(t * (spd > 0.2 ? 6.2 : 2.6) + petHandle.phase)) * (spd > 0.2 ? 0.14 : 0.04))
        : 0;
      petHandle.root.position.set(px, y, pz);
      petHandle.root.rotation.y = yaw;
      if (petHandle.body) petHandle.body.position.set(0, bob, 0);
    }
  }

  const Capsules = {
    BANDS,
    DEFAULT_CAPSULE_COLOR,
    TEACHER_SCARF_COLOR,
    VISOR_COLOR,
    SEATED_RATIO,
    TIER_CAPS,
    TAG_MAX_DIST,
    TAG_SOLVE_INTERVAL,
    LARGE_PRINT_SCALE,
    ATLAS_COLS,
    ATLAS_ROWS,
    ATLAS_MAX_SLOTS,
    DOT_SLOT,
    SEP_RADIUS,
    SEP_INTERVAL,
    DOOR_CLAMP_DIST,
    DOOR_RAMP_DIST,
    MAX_SEP_OFFSET,
    RIDE_IDS,
    PET_IDS,
    SOCIAL_BUDGETS,
    isTeacherRole,
    isInvisibleTeacher,
    resolveBand,
    capsuleSpec,
    createCapsulePool,
    createCapsuleMesh,
    updateCapsuleTransform,
    tierCap,
    sanitizeTagName,
    tagScale,
    makeTagWorkspace,
    solveTagLayout,
    createTagSolver,
    createNameTagAtlas,
    doorClampFactor,
    solveSeparation,
    createSeparationSolver,
    normalizeRide,
    normalizePet,
    remoteSocialBudget,
    createSocialPropPool,
    updateSocialPropTransform
  };

  root.SD = root.SD || {};
  root.SD.Capsules = Capsules;
  if (typeof module !== "undefined" && module.exports) module.exports = Capsules;
})(typeof window !== "undefined" ? window : globalThis);
