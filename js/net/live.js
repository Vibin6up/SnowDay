/* Snow Day net: SD.Live client runtime (sockets, roster, smoothing, silent fallbacks, loopback).
   Owns multiplayer outside Town.exit(); SD.Net remains reserved for PHP sign-in/sync.
   Completely inert when neighborhoods flag is "off" and no valid ?rt=loop is active.
   State machine: off -> ticket -> connecting -> live -> waiting -> ticket.
   Privacy invariant: never emits a paused/question state; omits invisible staff (vis=1) from visible roster. */
(function (root) {
  "use strict";

  const SD = (typeof window !== "undefined" && window && window.SD) || (root && root.SD) || (root && root.window && root.window.SD) || {};
  const P = SD.NetProto || (typeof require === "function" ? (() => { try { return require("./proto.js"); } catch (e) { return null; } })() : null);

  const TAU = Math.PI * 2;
  const BACKOFF_S = Object.freeze([1, 2, 4, 8, 15, 30, 60]);
  const JITTER_FRAC = 0.3;
  const HEALTHY_RESET_MS = 30000;
  const RESUME_TTL_MS = 30000;
  const INTERP_WS_MS = 150;
  const INTERP_POLL_MS = 300;
  const JITTER_MAX_MS = 300;
  const DR_CAP_MS = 400;
  const DR_STOP_MS = 150;
  const CORR_BLEND_MS = 150;
  const SNAP_JUMP_DIST = 8;
  const STALE_DOT_MS = 5000;
  const CHIP_DELAY_MS = 5000;
  const PING_EVERY_MS = 5000;
  const MOVE_MIN_MS = 100; // <= 10 Hz
  const TICKET_REFRESH_MS = 600000; // 10 min
  const WS_FAIL_WINDOW_MS = 8000;
  const WS_RETRY_MS = 300000; // 5 min
  const POLL_COALESCE_MS = 200;
  const POLL_HOLD_MS = 25000;
  const IDLE_AWAY_MS = 60000;
  const AWAY_CLOSE_MS = 600000;
  const LOOP_NEIGHBORS = 10;
  const LOOP_HZ = 10;
  const MAX_SAMPLES = 16;

  // Section 9 greybox capsule dimensions keyed strictly by appearanceGrade (never question grade).
  const CAPSULE_SPECS = Object.freeze({
    lower: Object.freeze({ band: "lower", height: 1.55, radius: 0.30, shaft: 0.95 }),
    mid: Object.freeze({ band: "mid", height: 1.80, radius: 0.34, shaft: 1.12 }),
    upper: Object.freeze({ band: "upper", height: 2.073, radius: 0.38, shaft: 1.313 })
  });

  function getCapsuleSpec(appearanceGrade) {
    const g = Number(appearanceGrade);
    if (g >= 4) return CAPSULE_SPECS.upper;
    if (g === 3) return CAPSULE_SPECS.mid;
    return CAPSULE_SPECS.lower;
  }

  function angDiff(to, from) {
    let d = (to - from) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function tickDeltaU16(tick, ref) {
    return ((tick - ref + 32768) & 0xffff) - 32768;
  }

  function median(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const mid = s.length >> 1;
    return (s.length & 1) ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;
  }

  function calcBackoffMs(attempt, rng) {
    const idx = clamp(Math.floor(attempt || 0), 0, BACKOFF_S.length - 1);
    const base = BACKOFF_S[idx] * 1000;
    const r = typeof rng === "function" ? rng() : Math.random();
    const factor = 1 + (clamp(r, 0, 1) * 2 - 1) * JITTER_FRAC;
    return Math.round(base * factor);
  }

  function isLoopHostAllowed(loc, opts) {
    if (opts && opts.allowLoop === true) return true;
    if (typeof window !== "undefined" && window && window.SD_ALLOW_RT_LOOP === true) return true;
    const host = String((loc && loc.hostname) || "").toLowerCase();
    if (!host) return false;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" ||
      host.endsWith(".local") || host.endsWith(".test");
  }

  function hasLoopParam(loc) {
    try {
      const search = (loc && loc.search) || "";
      if (!search) return false;
      const p = new URLSearchParams(search);
      return p.get("rt") === "loop";
    } catch (e) {
      return /[?&]rt=loop\b/.test(String((loc && loc.search) || ""));
    }
  }

  function readFlag(opts) {
    if (opts && opts.flag !== undefined) return String(opts.flag);
    const a = SD.Account;
    if (a && a.flags && a.flags.neighborhoods) return String(a.flags.neighborhoods);
    const cfg = a && a.config;
    if (cfg && cfg.flags && cfg.flags.neighborhoods) return String(cfg.flags.neighborhoods);
    if (a && a.boot && a.boot.flags && a.boot.flags.neighborhoods) return String(a.boot.flags.neighborhoods);
    if (SD.Flags && SD.Flags.neighborhoods) return String(SD.Flags.neighborhoods);
    return "off";
  }

  function derivePollUrl(wsUrl) {
    const s = String(wsUrl || "");
    if (!s) return "";
    return s.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://").replace(/\/+$/, "").replace(/\/ws$/i, "") + "/poll";
  }

  function zeroBytes(n) {
    return new Uint8Array(n);
  }

  function copyBytes(src) {
    return src instanceof Uint8Array ? src.slice() : new Uint8Array(src);
  }

  // Deterministic PRNG for loopback simulation (mulberry32).
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createLoopSim(proto, opts) {
    const seed = (opts && opts.seed) || 42;
    const rng = mulberry32(seed);
    const count = (opts && opts.count !== undefined) ? opts.count : LOOP_NEIGHBORS;
    const grades = [1, 2, 2, 3, 3, 3, 4, 4, 5, 5];
    const loopNames = ["Maple", "Pine", "Birch", "Clover", "Frosty", "Sunny", "Cedar", "Aspen", "Willow", "Pip"];
    const loopRides = ["snowmobile", "skis", "boots", "skates", "snowboard", "boots", "skis", "boots", "reindeer", "skates"];
    const loopPets = ["penguin", "fox", "bunny", "owl", "husky", "bear", "cat", "snowman", "fox", "penguin"];
    const agents = [];
    const tickMs = Math.round(1000 / LOOP_HZ);
    let tick = 0;
    let accumMs = 0;
    let emoteTick = 12;

    for (let i = 0; i < count; i++) {
      const grade = grades[i % grades.length];
      const riding = i === 0 || i === 4 || i === 8;
      const reindeer = i === 8; // exercises 21.5 u/s reindeer path
      const ride = loopRides[i % loopRides.length];
      const pet = loopPets[i % loopPets.length];
      const name = loopNames[i % loopNames.length];
      const speed = reindeer ? 21.5 : riding ? 12.0 : 5.0;
      const onLane = i === 0 || i === 1 || i === 3 || i === 4;
      const radiusX = reindeer ? 34 : onLane ? (6 + (i % 3) * 2.5) : (10 + (i % 4) * 5);
      const radiusZ = reindeer ? 22 : onLane ? (3.5 + (i % 2) * 1.5) : (8 + (i % 3) * 4);
      const cx = onLane ? ([-12, -5, -18, 4][i === 0 ? 0 : i === 1 ? 1 : i === 3 ? 2 : 3]) : (((i % 5) - 2) * 14);
      const cz = onLane ? -50.5 : (i < 5 ? -18 : 14);
      const phase = rng() * TAU;
      const omega = clamp(speed / Math.max(radiusX, radiusZ), 0.12, 0.9);
      const x = clamp(cx + Math.cos(phase) * radiusX, proto.X_MIN + 2, proto.X_MAX - 2);
      const z = clamp(cz + Math.sin(phase) * radiusZ, proto.Z_MIN + 2, proto.Z_MAX - 2);
      const vx = -Math.sin(phase) * radiusX * omega;
      const vz = Math.cos(phase) * radiusZ * omega;
      agents.push({
        slot: i + 1,
        uid: "loopn" + String(i + 1).padStart(2, "0"),
        name,
        ride,
        pet,
        role: proto.ROLE.STUDENT,
        st: proto.STATE.TOWN,
        d: 0,
        home: i % 10,
        grade,
        seated: i === 2,
        capsule: getCapsuleSpec(grade),
        cx, cz, radiusX, radiusZ, phase, omega,
        speed,
        riding,
        reindeer,
        x, z,
        yaw: Math.atan2(vx, vz),
        flags: proto.MOVE_FLAGS.MOVE | (riding ? proto.MOVE_FLAGS.RIDE : 0) | (i === 2 ? proto.MOVE_FLAGS.SIT : 0)
      });
    }

    function welcomeFrame(nowMs, selfVis) {
      return proto.encode("WELCOME", {
        v: proto.PROTO_VERSION,
        you: 0,
        room: 1,
        tick,
        now: Math.floor(nowMs) >>> 0,
        hz: LOOP_HZ,
        cap: Math.max(1, Math.min(proto.MAX_ROOM, count)),
        flags: selfVis ? proto.WELCOME_FLAGS.VIS : 0,
        key: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
        people: agents.map((a) => ({
          slot: a.slot, uid: a.uid, role: a.role, st: a.st, d: a.d,
          x: a.x, z: a.z, yaw: a.yaw, f: a.flags, home: a.home
        }))
      });
    }

    function metaFor(slot) {
      const a = agents.find((it) => it.slot === slot);
      if (!a) return null;
      return {
        name: a.name,
        ride: a.ride,
        pet: a.pet,
        grade: a.grade,
        capsule: a.capsule,
        seated: a.seated,
        reindeer: a.reindeer,
        riding: a.riding
      };
    }

    function step(dtMs) {
      if (!agents.length) return [];
      accumMs += dtMs;
      const frames = [];
      while (accumMs >= tickMs) {
        accumMs -= tickMs;
        tick = (tick + 1) & 0xffff;
        const dtS = tickMs / 1000;
        const ents = [];
        for (let i = 0; i < agents.length; i++) {
          const a = agents[i];
          if (a.seated) {
            a.yaw = (a.yaw + dtS * 0.4) % TAU;
            a.speed = 0;
            a.flags = proto.MOVE_FLAGS.SIT;
          } else {
            a.phase += a.omega * dtS;
            const nx = clamp(a.cx + Math.cos(a.phase) * a.radiusX, proto.X_MIN + 2, proto.X_MAX - 2);
            const nz = clamp(a.cz + Math.sin(a.phase) * a.radiusZ, proto.Z_MIN + 2, proto.Z_MAX - 2);
            const vx = (nx - a.x) / dtS;
            const vz = (nz - a.z) / dtS;
            a.x = nx;
            a.z = nz;
            a.yaw = Math.atan2(vx, vz);
            a.speed = clamp(Math.hypot(vx, vz), 0, proto.SPEED_MAX);
            a.flags = proto.MOVE_FLAGS.MOVE | (a.riding ? proto.MOVE_FLAGS.RIDE : 0);
          }
          ents.push({ slot: a.slot, x: a.x, z: a.z, yaw: a.yaw, flags: a.flags, speed: a.speed });
        }
        frames.push(proto.encode("SNAP", { tick, ents }));
        if (tick >= emoteTick) {
          const who = agents[tick % agents.length];
          const emote = tick % 13; // 0..12 only (no oops/sad)
          frames.push(proto.encode("S_EMOTE", { slot: who.slot, emote, tick }));
          emoteTick = tick + 25;
        }
      }
      return frames;
    }

    return { agents, welcomeFrame, step, metaFor };
  }

  function createLive(opts) {
    const o = opts || {};
    const proto = o.proto || P;
    const win = o.window || (typeof window !== "undefined" ? window : null);
    const doc = o.document || (typeof document !== "undefined" ? document : null);
    const loc = o.location || (win && win.location) || null;
    const nowFn = o.now || (() => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()));
    const wallFn = o.wallNow || (() => Date.now());
    const rngFn = o.random || (() => Math.random());
    const fetchFn = o.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    const WS = o.WebSocket || (win && win.WebSocket) || (typeof WebSocket === "function" ? WebSocket : null);
    const setT = o.setTimeout || ((fn, ms) => (win && win.setTimeout ? win.setTimeout(fn, ms) : setTimeout(fn, ms)));
    const clrT = o.clearTimeout || ((id) => (win && win.clearTimeout ? win.clearTimeout(id) : clearTimeout(id)));

    const listeners = {
      state: [], join: [], leave: [], emote: [], remoteState: [],
      act: [], changed: [], throw: [], event: [], lobby: [], matchPhase: [], chip: []
    };

    const emit = (kind, a, b) => {
      const list = listeners[kind];
      for (let i = 0; i < list.length; i++) {
        try { list[i](a, b); } catch (e) { /* listener errors must not break live loop */ }
      }
    };

    let state = "off"; // off | ticket | connecting | live | waiting
    let mode = "off"; // off | saved | solo | ws | poll | loop
    let transport = "none"; // none | ws | poll | loop
    let nid = o.nid || 1;
    let vis = o.vis ? 1 : 0;
    let selfSlot = -1;
    let selfVis = 0;
    let frozen = false;
    let roomId = 0;
    let roomHz = 10;
    let roomCap = 10;
    let refTick = 0;
    let refServerMs = 0;
    let clockOffsetMs = 0;
    let rttSamples = [];
    let attempt = 0;
    let resumeKey = null;
    let resumeUntil = 0;
    let resumeRoom = 0;
    let relayUrl = "";
    let pollUrl = "";
    let pollSession = "";
    let ws = null;
    let pollAbort = null;
    let pollQueue = [];
    let pollFlushTimer = 0;
    let pollHoldActive = false;
    let pollSinceMs = 0;
    let pollNextTimer = 0;
    let retryTimer = 0;
    let pingTimer = 0;
    let refreshTimer = 0;
    let connectingSince = 0;
    let liveSince = 0;
    let wsFailTimes = [];
    let gotWelcome = false;
    let lastMoveSentMs = -1e9;
    let lastMoveKey = "";
    let lastInputMs = 0;
    let away = false;
    let awaySince = 0;
    let subOn = true;
    let localState = 0;
    let localDetail = 0;
    let pendingPing = new Map();
    let interpBaseMs = INTERP_WS_MS;
    let jitterMs = 0;
    let lastSnapArrivalMs = -1;
    let loopSim = null;
    let chipEl = null;
    let lastChipText = "";
    let lastChipVisible = false;
    let lastChipTone = "";
    let intentionalStop = false;
    let activeFlag = "off";
    let loopEnabled = false;
    let gradeLookup = o.getAppearanceGrade || null;
    let visHandler = null;

    const roster = new Map(); // slot -> remote state

    function setState(next) {
      if (state === next) return;
      const prev = state;
      state = next;
      if (next === "ticket" || next === "connecting" || next === "waiting") {
        if (!connectingSince) connectingSince = nowFn();
      } else {
        connectingSince = 0;
      }
      if (next === "live") {
        liveSince = nowFn();
      } else {
        liveSince = 0;
      }
      emit("state", next, prev);
      syncChip();
    }

    function clearTimer(id) {
      if (id) clrT(id);
      return 0;
    }

    function visibleCount() {
      let n = 0;
      roster.forEach((r) => { if (!r.invisible) n++; });
      return n;
    }

    function chipState() {
      if (mode === "off" || mode === "saved" || mode === "solo" || state === "off") {
        return { visible: false, tone: "", text: "" };
      }
      if (state === "live") {
        const n = visibleCount();
        return {
          visible: true,
          tone: "live",
          text: n + " " + (n === 1 ? "neighbor" : "neighbors") + " here"
        };
      }
      if (connectingSince && (nowFn() - connectingSince) >= CHIP_DELAY_MS) {
        return { visible: true, tone: "finding", text: "Finding your neighbors…" };
      }
      return { visible: false, tone: "", text: "" };
    }

    function syncChip() {
      const c = chipState();
      if (c.visible === lastChipVisible && c.text === lastChipText && c.tone === lastChipTone) return;
      lastChipVisible = c.visible;
      lastChipText = c.text;
      lastChipTone = c.tone;
      emit("chip", c);
      if (!doc || typeof doc.createElement !== "function" || o.noDom === true) return;
      if (!c.visible) {
        if (chipEl) chipEl.hidden = true;
        return;
      }
      if (!chipEl) {
        chipEl = doc.createElement("div");
        chipEl.className = "sd-live-chip";
        chipEl.setAttribute("role", "status");
        chipEl.setAttribute("aria-live", "polite");
        if (doc.body && typeof doc.body.appendChild === "function") doc.body.appendChild(chipEl);
      }
      chipEl.hidden = false;
      chipEl.dataset.tone = c.tone;
      chipEl.textContent = (c.tone === "live" ? "🟢 " : "⚪ ") + c.text;
    }

    function clearResume() {
      resumeKey = null;
      resumeUntil = 0;
      resumeRoom = 0;
    }

    function activeResumeBytes() {
      if (resumeKey && resumeRoom === nid && nowFn() < resumeUntil) return resumeKey;
      return zeroBytes(16);
    }

    function estServerNow(tNow) {
      return (tNow !== undefined ? tNow : nowFn()) + clockOffsetMs;
    }

    function serverMsFromTick(tick) {
      return refServerMs + tickDeltaU16(tick, refTick) * (1000 / Math.max(1, roomHz));
    }

    function addSample(r, serverMs, x, z, yaw, flags, speed) {
      if (r.samples.length && serverMs <= r.samples[r.samples.length - 1].t) {
        if (serverMs === r.samples[r.samples.length - 1].t) {
          r.samples[r.samples.length - 1] = { t: serverMs, x, z, yaw, flags, speed };
        }
        return;
      }
      r.samples.push({ t: serverMs, x, z, yaw, flags, speed });
      if (r.samples.length > MAX_SAMPLES) r.samples.shift();
    }

    function isHiddenPerson(p) {
      return !!(p && (p.vis === 1 || p.invisible === true));
    }

    function upsertPerson(p, serverMs, fromJoin) {
      // Defense in depth: invisible staff (vis=1) are never placed into visible roster or announced.
      if (isHiddenPerson(p)) return null;
      if (p.slot === selfSlot) return null;
      const loopMeta = loopSim ? loopSim.metaFor(p.slot) : null;
      const grade = (loopMeta && loopMeta.grade) || (gradeLookup ? gradeLookup(p.uid, p) : (p.appearanceGrade || 3));
      const capsule = getCapsuleSpec(grade);
      const existing = roster.get(p.slot);
      const rec = existing || {
        slot: p.slot,
        uid: p.uid,
        name: (loopMeta && loopMeta.name) || p.name || "",
        ride: (loopMeta && loopMeta.ride) || p.ride || "boots",
        pet: (loopMeta && loopMeta.pet) || p.pet || "none",
        role: p.role,
        state: p.st,
        detail: p.d,
        home: p.home,
        grade,
        capsule,
        seated: !!(loopMeta && loopMeta.seated) || !!(p.f & (P ? P.MOVE_FLAGS.SIT : 16)),
        invisible: false,
        samples: [],
        renderX: p.x,
        renderZ: p.z,
        renderYaw: p.yaw,
        renderSpeed: 0,
        renderFlags: p.f,
        corrX: 0,
        corrZ: 0,
        lastPacketMs: nowFn(),
        snapped: false,
        hasRendered: false
      };
      rec.uid = p.uid;
      if (loopMeta && loopMeta.name) rec.name = loopMeta.name;
      else if (p.name) rec.name = p.name;
      if (loopMeta && loopMeta.ride) rec.ride = loopMeta.ride;
      else if (p.ride) rec.ride = p.ride;
      if (loopMeta && loopMeta.pet) rec.pet = loopMeta.pet;
      else if (p.pet) rec.pet = p.pet;
      rec.role = p.role;
      rec.state = p.st;
      rec.detail = p.d;
      rec.home = p.home;
      rec.grade = grade;
      rec.capsule = capsule;
      rec.lastPacketMs = nowFn();
      addSample(rec, serverMs, p.x, p.z, p.yaw, p.f, 0);
      roster.set(p.slot, rec);
      if (fromJoin && !existing) {
        emit("join", Object.assign({
          slot: rec.slot, uid: rec.uid, role: rec.role,
          chime: rec.role === (proto ? proto.ROLE.STAFF : 1)
        }, rec));
      }
      syncChip();
      return rec;
    }

    function sendRaw(frame) {
      if (!frame || !(frame instanceof Uint8Array)) return false;
      if (transport === "loop") return true;
      if (transport === "ws" && ws && ws.readyState === 1) {
        try { ws.send(frame); return true; } catch (e) { return false; }
      }
      if (transport === "poll" && state === "live") {
        pollQueue.push(frame);
        if (!pollFlushTimer) {
          pollFlushTimer = setT(flushPollQueue, POLL_COALESCE_MS);
        }
        return true;
      }
      return false;
    }

    function handleMessage(rawData) {
      if (!proto) return;
      if (typeof rawData === "string") {
        // Spec: any text WS frame closes 4006.
        if (ws && typeof ws.close === "function") {
          try { ws.close(proto.CLOSE.PROTO_ERROR, "binary_only"); } catch (e) {}
        }
        return;
      }
      const res = proto.safeDecode(rawData);
      if (!res.ok) {
        if (ws && typeof ws.close === "function") {
          try { ws.close(proto.CLOSE.PROTO_ERROR, "bad_frame"); } catch (e) {}
        }
        return;
      }
      const msg = res.msg;
      const tNow = nowFn();

      switch (msg.op) {
        case proto.OP.WELCOME: {
          gotWelcome = true;
          selfSlot = msg.you;
          roomId = msg.room;
          roomHz = msg.hz;
          roomCap = msg.cap;
          refTick = msg.tick;
          refServerMs = msg.now;
          clockOffsetMs = msg.now - tNow;
          rttSamples = [];
          frozen = (msg.flags & proto.WELCOME_FLAGS.FROZEN) !== 0;
          selfVis = (msg.flags & proto.WELCOME_FLAGS.VIS) !== 0 ? 1 : 0;
          resumeKey = copyBytes(msg.key);
          resumeUntil = tNow + RESUME_TTL_MS;
          resumeRoom = nid;
          roster.clear();
          for (let i = 0; i < msg.people.length; i++) {
            upsertPerson(msg.people[i], msg.now, false);
          }
          interpBaseMs = transport === "poll" ? INTERP_POLL_MS : INTERP_WS_MS;
          lastSnapArrivalMs = -1;
          jitterMs = 0;
          setState("live");
          if (transport !== "loop") {
            schedulePing();
            scheduleTicketRefresh();
          }
          syncChip();
          break;
        }
        case proto.OP.SNAP: {
          const arrival = tNow;
          const expectedMs = 1000 / Math.max(1, roomHz);
          if (lastSnapArrivalMs >= 0) {
            const delta = arrival - lastSnapArrivalMs;
            const err = Math.abs(delta - expectedMs);
            jitterMs = clamp(jitterMs * 0.8 + err * 0.2, 0, Math.max(0, JITTER_MAX_MS - interpBaseMs));
          }
          lastSnapArrivalMs = arrival;
          const sMs = serverMsFromTick(msg.tick);
          for (let i = 0; i < msg.ents.length; i++) {
            const e = msg.ents[i];
            if (e.slot === selfSlot) continue;
            const r = roster.get(e.slot);
            if (!r || r.invisible) continue;
            const prev = r.samples.length ? r.samples[r.samples.length - 1] : null;
            if (prev) {
              const jump = Math.hypot(e.x - prev.x, e.z - prev.z);
              if (jump > SNAP_JUMP_DIST || (e.flags & proto.MOVE_FLAGS.HOP)) {
                r.samples.length = 0;
                r.renderX = e.x;
                r.renderZ = e.z;
                r.renderYaw = e.yaw;
                r.renderSpeed = e.speed;
                r.renderFlags = e.flags;
                r.corrX = 0;
                r.corrZ = 0;
                r.snapped = true;
                r.hasRendered = true;
                addSample(r, sMs, e.x, e.z, e.yaw, e.flags, e.speed);
                r.seated = (e.flags & proto.MOVE_FLAGS.SIT) !== 0;
                r.lastPacketMs = arrival;
                continue;
              }
            }
            const prevDisplayedX = r.renderX;
            const prevDisplayedZ = r.renderZ;
            const wasRendered = r.hasRendered;
            addSample(r, sMs, e.x, e.z, e.yaw, e.flags, e.speed);
            if (wasRendered) {
              // Blend any residual difference from the previously displayed pose over 150 ms.
              const nextPose = evalSamples(r, estServerNow(tNow) - currentInterpMs(), tNow);
              const ex = prevDisplayedX - nextPose.x;
              const ez = prevDisplayedZ - nextPose.z;
              if (Math.hypot(ex, ez) > SNAP_JUMP_DIST) {
                r.corrX = 0;
                r.corrZ = 0;
                r.snapped = true;
              } else {
                r.corrX = ex;
                r.corrZ = ez;
              }
            }
            r.seated = (e.flags & proto.MOVE_FLAGS.SIT) !== 0;
            r.lastPacketMs = arrival;
          }
          break;
        }
        case proto.OP.S_EMOTE:
          if (msg.slot !== selfSlot && roster.has(msg.slot)) {
            emit("emote", { slot: msg.slot, emote: msg.emote, tick: msg.tick });
          }
          break;
        case proto.OP.S_STATE: {
          const r = roster.get(msg.slot);
          if (r) {
            r.state = msg.state;
            r.detail = msg.detail;
            r.lastPacketMs = tNow;
            emit("remoteState", { slot: msg.slot, state: msg.state, detail: msg.detail });
          }
          break;
        }
        case proto.OP.PONG: {
          const sentAt = pendingPing.get(msg.tClient);
          if (sentAt !== undefined) {
            pendingPing.delete(msg.tClient);
            const rtt = Math.max(0, tNow - sentAt);
            const offset = msg.serverMs - (sentAt + rtt * 0.5);
            rttSamples.push(offset);
            if (rttSamples.length > 5) rttSamples.shift();
            clockOffsetMs = median(rttSamples);
          }
          break;
        }
        case proto.OP.S_ACT:
          emit("act", msg);
          break;
        case proto.OP.S_CHANGED:
          emit("changed", msg);
          break;
        case proto.OP.S_THROW:
          emit("throw", msg);
          break;
        case proto.OP.JOIN:
          upsertPerson(msg, estServerNow(tNow), true);
          break;
        case proto.OP.LEAVE: {
          const r = roster.get(msg.slot);
          if (r && !r.invisible) {
            roster.delete(msg.slot);
            emit("leave", { slot: msg.slot, why: msg.why, uid: r.uid });
            syncChip();
          }
          break;
        }
        case proto.OP.EVENT:
          if (msg.k === proto.EVENT_KIND.EYES_UP) frozen = true;
          else if (msg.k === proto.EVENT_KIND.RELEASE) frozen = false;
          emit("event", msg);
          break;
        case proto.OP.S_LOBBY:
          emit("lobby", msg);
          break;
        case proto.OP.BYE:
          handleBye(msg.code, msg.retryIn);
          break;
        case proto.OP.M_PHASE:
          emit("matchPhase", msg);
          break;
      }
    }

    function currentInterpMs() {
      return clamp(interpBaseMs + jitterMs, interpBaseMs, JITTER_MAX_MS);
    }

    function evalSamples(r, renderT, tNow) {
      const samples = r.samples;
      if (!samples.length) {
        return { x: r.renderX, z: r.renderZ, yaw: r.renderYaw, flags: r.renderFlags, speed: 0, drMs: 0 };
      }
      const first = samples[0];
      const last = samples[samples.length - 1];
      if (renderT <= first.t) {
        return { x: first.x, z: first.z, yaw: first.yaw, flags: first.flags, speed: first.speed, drMs: 0 };
      }
      if (renderT <= last.t) {
        let hi = samples.length - 1;
        while (hi > 1 && samples[hi - 1].t > renderT) hi--;
        const a = samples[hi - 1];
        const b = samples[hi];
        if (b.flags & proto.MOVE_FLAGS.HOP || Math.hypot(b.x - a.x, b.z - a.z) > SNAP_JUMP_DIST) {
          return { x: b.x, z: b.z, yaw: b.yaw, flags: b.flags, speed: b.speed, drMs: 0 };
        }
        const span = Math.max(1, b.t - a.t);
        const u = clamp((renderT - a.t) / span, 0, 1);
        return {
          x: a.x + (b.x - a.x) * u,
          z: a.z + (b.z - a.z) * u,
          yaw: a.yaw + angDiff(b.yaw, a.yaw) * u,
          flags: u >= 0.5 ? b.flags : a.flags,
          speed: a.speed + (b.speed - a.speed) * u,
          drMs: 0
        };
      }
      // Late packet: dead-reckon along last heading/speed up to 400 ms, then ease speed to stop.
      const lateMs = renderT - last.t;
      const drMs = Math.min(lateMs, DR_CAP_MS);
      const moving = last.speed > 0 && ((last.flags & (proto.MOVE_FLAGS.MOVE | proto.MOVE_FLAGS.RIDE)) !== 0 || last.speed > 0.05);
      let x = last.x;
      let z = last.z;
      let speed = 0;
      if (moving) {
        const dist = last.speed * (drMs / 1000);
        // Town convention: yaw 0 faces +Z (dx = sin(yaw), dz = cos(yaw)).
        x = clamp(last.x + Math.sin(last.yaw) * dist, proto.X_MIN, proto.X_MAX);
        z = clamp(last.z + Math.cos(last.yaw) * dist, proto.Z_MIN, proto.Z_MAX);
        if (lateMs <= DR_CAP_MS) {
          speed = last.speed;
        } else {
          const ease = clamp(1 - (lateMs - DR_CAP_MS) / DR_STOP_MS, 0, 1);
          speed = last.speed * ease;
        }
      }
      return { x, z, yaw: last.yaw, flags: last.flags, speed, drMs };
    }

    function step(dtSec, nowOverride) {
      if (mode === "off" || mode === "saved" || mode === "solo") return;
      const tNow = nowOverride !== undefined ? nowOverride : nowFn();
      const dtMs = Math.max(0, (dtSec || 0) * 1000);

      if (state === "live" && liveSince && (tNow - liveSince) >= HEALTHY_RESET_MS) {
        attempt = 0;
      }

      if (state === "live" && away && awaySince && (tNow - awaySince) >= AWAY_CLOSE_MS && transport !== "loop") {
        closeTransport();
        setState("off");
        return;
      }

      if (state === "live" && !away && (tNow - lastInputMs) >= IDLE_AWAY_MS && transport !== "loop") {
        setAway(true, tNow);
      }

      if (transport === "loop" && loopSim && state === "live") {
        const frames = loopSim.step(dtMs);
        for (let i = 0; i < frames.length; i++) handleMessage(frames[i]);
      }

      const renderT = estServerNow(tNow) - currentInterpMs();
      const blendDecay = dtMs > 0 ? Math.max(0, 1 - dtMs / CORR_BLEND_MS) : 1;

      roster.forEach((r) => {
        if (r.invisible) return;
        if (r.snapped) {
          // One-shot snap flag consumed on next getRemotes() read if desired, keep position crisp.
          r.corrX = 0;
          r.corrZ = 0;
        } else {
          r.corrX *= blendDecay;
          r.corrZ *= blendDecay;
          if (Math.abs(r.corrX) < 0.002) r.corrX = 0;
          if (Math.abs(r.corrZ) < 0.002) r.corrZ = 0;
        }
        const p = evalSamples(r, renderT, tNow);
        r.renderX = p.x + r.corrX;
        r.renderZ = p.z + r.corrZ;
        r.renderYaw = p.yaw;
        r.renderSpeed = p.speed;
        r.renderFlags = p.flags;
        r.drMs = p.drMs;
        r.stale = (tNow - r.lastPacketMs) >= STALE_DOT_MS;
        r.hasRendered = true;
      });

      syncChip();
    }

    function getRemotes() {
      const out = [];
      roster.forEach((r) => {
        if (r.invisible) return;
        out.push({
          slot: r.slot,
          uid: r.uid,
          name: r.name || "",
          ride: r.ride || "boots",
          pet: r.pet || "none",
          role: r.role,
          state: r.state,
          detail: r.detail,
          home: r.home,
          grade: r.grade,
          capsule: r.capsule,
          seated: r.seated,
          x: r.renderX,
          z: r.renderZ,
          yaw: r.renderYaw,
          flags: r.renderFlags,
          speed: r.renderSpeed,
          drMs: r.drMs || 0,
          stale: !!r.stale,
          dotIndicator: !!r.stale,
          snapped: !!r.snapped
        });
        r.snapped = false;
      });
      return out;
    }

    function stopTimers() {
      retryTimer = clearTimer(retryTimer);
      pingTimer = clearTimer(pingTimer);
      refreshTimer = clearTimer(refreshTimer);
      pollFlushTimer = clearTimer(pollFlushTimer);
      pollNextTimer = clearTimer(pollNextTimer);
    }

    function closeTransport() {
      stopTimers();
      pollHoldActive = false;
      if (pollAbort) { try { pollAbort.abort(); } catch (e) {} pollAbort = null; }
      if (ws) {
        const cur = ws;
        ws = null;
        try { cur.onopen = cur.onmessage = cur.onclose = cur.onerror = null; cur.close(1000, "bye"); } catch (e) {}
      }
      pollQueue.length = 0;
    }

    function schedulePing() {
      pingTimer = clearTimer(pingTimer);
      if (state !== "live" || transport === "loop") return;
      pingTimer = setT(() => {
        if (state !== "live") return;
        sendPing();
        schedulePing();
      }, PING_EVERY_MS);
    }

    function sendPing() {
      if (!proto || state !== "live" || transport === "loop") return false;
      const tNow = nowFn();
      const tClient = Math.floor(tNow) & 0xffff;
      pendingPing.set(tClient, tNow);
      if (pendingPing.size > 12) {
        const firstKey = pendingPing.keys().next().value;
        pendingPing.delete(firstKey);
      }
      return sendRaw(proto.encode("PING", { tClient }));
    }

    function scheduleTicketRefresh() {
      refreshTimer = clearTimer(refreshTimer);
      if (state !== "live" || transport === "loop") return;
      refreshTimer = setT(async () => {
        if (state !== "live") return;
        try {
          const tk = await fetchTicket();
          if (state === "live" && tk && tk.ticketBytes) {
            sendRaw(proto.encode("TICKET", { vis, ticket: tk.ticketBytes }));
          }
        } catch (e) { /* next cycle or close code 4007 handles refresh */ }
        scheduleTicketRefresh();
      }, TICKET_REFRESH_MS);
    }

    function handleBye(code, retryInS) {
      closeTransport();
      const C = proto.CLOSE;
      if (code === C.SUPERSEDED || code === C.KICKED || code === C.OLD_PROTO) {
        clearResume();
        mode = code === C.OLD_PROTO ? "saved" : "off";
        setState("off");
        return;
      }
      if (code === C.BAD_TICKET) {
        clearResume();
      }
      const delayMs = retryInS > 0 ? retryInS * 1000 : calcBackoffMs(attempt++, rngFn);
      scheduleReconnect(delayMs);
    }

    function scheduleReconnect(delayMs) {
      if (intentionalStop || mode === "off" || mode === "saved" || mode === "solo") return;
      stopTimers();
      setState("waiting");
      const ms = delayMs !== undefined ? delayMs : calcBackoffMs(attempt++, rngFn);
      retryTimer = setT(() => {
        retryTimer = 0;
        if (!intentionalStop && state === "waiting") requestTicketAndConnect();
      }, ms);
    }

    function recordWsFailure() {
      const tNow = nowFn();
      wsFailTimes.push(tNow);
      wsFailTimes = wsFailTimes.filter((t) => (tNow - t) <= WS_FAIL_WINDOW_MS);
      if (wsFailTimes.length >= 2 || !gotWelcome) {
        return true; // fall back to long-poll
      }
      return false;
    }

    function decodeTicketBytes(tk) {
      if (tk instanceof Uint8Array) return tk;
      if (tk && typeof tk === "object" && typeof tk.byteLength === "number" && tk.BYTES_PER_ELEMENT === 1 && typeof ArrayBuffer === "function" && ArrayBuffer.isView(tk)) {
        return new Uint8Array(tk.buffer, tk.byteOffset, tk.byteLength);
      }
      if (typeof tk === "string") {
        // Opaque token string from PHP ticket endpoint converted to raw bytes solely inside auth-only HELLO/TICKET.
        if (typeof atob === "function") {
          try {
            const norm = tk.replace(/-/g, "+").replace(/_/g, "/");
            const bin = atob(norm);
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
            return out;
          } catch (e) { /* fall through to UTF-8 bytes */ }
        }
        if (typeof TextEncoder === "function") return new TextEncoder().encode(tk);
        const out = new Uint8Array(tk.length);
        for (let i = 0; i < tk.length; i++) out[i] = tk.charCodeAt(i) & 0xff;
        return out;
      }
      return new Uint8Array(0);
    }

    async function fetchTicket() {
      if (typeof o.fetchTicket === "function") {
        const res = await o.fetchTicket({ neighborhood_id: nid, vis });
        return { url: res.url, ticketBytes: decodeTicketBytes(res.ticket) };
      }
      if (!fetchFn) throw new Error("no_fetch");
      const headers = { "Content-Type": "application/json" };
      if (SD.Net && SD.Net.csrf) headers["X-SD-CSRF"] = SD.Net.csrf;
      const res = await fetchFn("/api/v1/rt/ticket", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers,
        body: JSON.stringify({ neighborhood_id: nid, vis })
      });
      if (!res || !res.ok) throw new Error("ticket_http");
      const data = await res.json();
      if (!data || !data.url || !data.ticket) throw new Error("ticket_shape");
      return { url: data.url, ticketBytes: decodeTicketBytes(data.ticket) };
    }

    function fallbackToPoll() {
      // Never reuse WS ticketBytes after a WS attempt: relay single-use jti cache rejects replays.
      transport = "poll";
      mode = "poll";
      requestTicketAndConnect(false, true);
    }

    function openWs(url, ticketBytes) {
      if (!WS) {
        fallbackToPoll();
        return;
      }
      transport = "ws";
      mode = "ws";
      gotWelcome = false;
      interpBaseMs = INTERP_WS_MS;
      setState("connecting");
      let sock;
      try { sock = new WS(url); } catch (e) {
        if (recordWsFailure()) fallbackToPoll();
        else scheduleReconnect();
        return;
      }
      ws = sock;
      sock.binaryType = "arraybuffer";
      sock.onopen = () => {
        if (ws !== sock) return;
        const hello = proto.encode("HELLO", {
          v: proto.PROTO_VERSION,
          sub: subOn && !away ? 1 : 0,
          vis,
          resume: activeResumeBytes(),
          ticket: ticketBytes
        });
        try { sock.send(hello); } catch (e) {}
      };
      sock.onmessage = (ev) => {
        if (ws !== sock) return;
        handleMessage(ev && ev.data);
      };
      sock.onerror = () => { /* handled on close */ };
      sock.onclose = (ev) => {
        if (ws !== sock) return;
        ws = null;
        stopTimers();
        const code = (ev && ev.code) || 1006;
        if (intentionalStop) return;
        if (code === proto.CLOSE.SUPERSEDED || code === proto.CLOSE.KICKED || code === proto.CLOSE.OLD_PROTO) {
          handleBye(code, 0);
          return;
        }
        if (code === proto.CLOSE.BAD_TICKET) clearResume();
        if (recordWsFailure() && fetchFn && pollUrl) {
          fallbackToPoll();
          return;
        }
        scheduleReconnect();
      };
    }

    async function flushPollQueue() {
      pollFlushTimer = 0;
      if (transport !== "poll" || !pollQueue.length || !fetchFn || !pollUrl) return;
      const batch = pollQueue.splice(0, pollQueue.length);
      try {
        const body = proto.encodeBatch(batch);
        const headers = { "Content-Type": "application/octet-stream" };
        if (pollSession) headers["X-SD-Session"] = pollSession;
        const res = await fetchFn(pollUrl, { method: "POST", headers, body, cache: "no-store" });
        if (res && res.ok) {
          const sid = res.headers && typeof res.headers.get === "function" ? res.headers.get("X-SD-Session") : "";
          if (sid) pollSession = sid;
          const ab = await res.arrayBuffer();
          if (ab && ab.byteLength) {
            const frames = proto.decodeBatch(ab);
            for (let i = 0; i < frames.length; i++) handleMessage(frames[i]);
          }
        }
      } catch (e) { /* pollLoop handles reconnect */ }
    }

    async function openPoll(url, ticketBytes) {
      if (!fetchFn || !url) {
        scheduleReconnect();
        return;
      }
      closeTransport();
      transport = "poll";
      mode = "poll";
      pollUrl = url;
      pollSinceMs = nowFn();
      interpBaseMs = INTERP_POLL_MS;
      gotWelcome = false;
      setState("connecting");
      const hello = proto.encode("HELLO", {
        v: proto.PROTO_VERSION,
        sub: subOn && !away ? 1 : 0,
        vis,
        resume: activeResumeBytes(),
        ticket: ticketBytes
      });
      pollQueue.push(hello);
      await flushPollQueue();
      if (!gotWelcome) {
        scheduleReconnect();
        return;
      }
      pollHoldActive = true;
      runPollLoop();
    }

    function scheduleNextPoll(startedAt) {
      if (!pollHoldActive || transport !== "poll" || intentionalStop) return;
      const elapsed = nowFn() - startedAt;
      const gap = elapsed < POLL_COALESCE_MS ? POLL_COALESCE_MS : 0;
      pollNextTimer = clearTimer(pollNextTimer);
      pollNextTimer = setT(() => {
        pollNextTimer = 0;
        runPollOnce();
      }, gap);
    }

    async function runPollOnce() {
      if (!pollHoldActive || transport !== "poll" || intentionalStop) return;
      if (pollSinceMs && (nowFn() - pollSinceMs) >= WS_RETRY_MS && WS && relayUrl) {
        pollHoldActive = false;
        requestTicketAndConnect(true);
        return;
      }
      const startedAt = nowFn();
      try {
        const abort = typeof AbortController === "function" ? new AbortController() : null;
        pollAbort = abort;
        const headers = { "Content-Type": "application/octet-stream" };
        if (pollSession) headers["X-SD-Session"] = pollSession;
        const stopT = abort ? setT(() => abort.abort(), POLL_HOLD_MS + 1000) : 0;
        const res = await fetchFn(pollUrl, {
          method: "POST",
          headers,
          body: new Uint8Array(0),
          cache: "no-store",
          signal: abort ? abort.signal : undefined
        });
        if (stopT) clrT(stopT);
        pollAbort = null;
        if (!pollHoldActive || intentionalStop) return;
        if (!res || !res.ok) {
          pollHoldActive = false;
          scheduleReconnect();
          return;
        }
        const ab = await res.arrayBuffer();
        if (ab && ab.byteLength) {
          const frames = proto.decodeBatch(ab);
          for (let i = 0; i < frames.length; i++) handleMessage(frames[i]);
        }
        scheduleNextPoll(startedAt);
      } catch (e) {
        pollAbort = null;
        if (!pollHoldActive || intentionalStop) return;
        pollHoldActive = false;
        scheduleReconnect();
      }
    }

    function runPollLoop() {
      runPollOnce();
    }

    async function requestTicketAndConnect(forceWs, forcePoll) {
      if (intentionalStop || !proto) return;
      setState("ticket");
      try {
        const tk = await fetchTicket();
        if (intentionalStop) return;
        relayUrl = tk.url;
        pollUrl = derivePollUrl(tk.url);
        if (forcePoll || !WS || (!forceWs && transport === "poll")) openPoll(pollUrl, tk.ticketBytes);
        else openWs(relayUrl, tk.ticketBytes);
      } catch (e) {
        if (intentionalStop) return;
        scheduleReconnect();
      }
    }

    function startLoop(so) {
      intentionalStop = false;
      closeTransport();
      transport = "loop";
      mode = "loop";
      const cnt = (so && so.loopCount !== undefined) ? so.loopCount : (o.loopCount !== undefined ? o.loopCount : LOOP_NEIGHBORS);
      const sd = (so && so.loopSeed !== undefined) ? so.loopSeed : (o.loopSeed || 42);
      loopSim = createLoopSim(proto, { count: cnt, seed: sd });
      setState("connecting");
      handleMessage(loopSim.welcomeFrame(nowFn(), vis));
      lastInputMs = nowFn();
    }

    function attachVisibility() {
      if (visHandler || !doc || typeof doc.addEventListener !== "function" || o.noVisibilityListener === true) return;
      visHandler = () => {
        if (state === "off") return;
        setAway(!!doc.hidden);
      };
      doc.addEventListener("visibilitychange", visHandler);
    }

    function detachVisibility() {
      if (!visHandler || !doc || typeof doc.removeEventListener !== "function") return;
      doc.removeEventListener("visibilitychange", visHandler);
      visHandler = null;
    }

    function start(startOpts) {
      const so = startOpts || {};
      if (so.nid !== undefined) nid = so.nid;
      if (so.vis !== undefined) vis = so.vis ? 1 : 0;
      if (so.flag !== undefined) activeFlag = String(so.flag);
      else activeFlag = readFlag(o);
      loopEnabled = so.mode === "loop" || o.mode === "loop" || (hasLoopParam(loc) && isLoopHostAllowed(loc, o));

      if (!proto) {
        mode = "off";
        setState("off");
        return false;
      }

      if (loopEnabled) {
        attachVisibility();
        startLoop(so);
        return true;
      }

      if (activeFlag === "saved") {
        intentionalStop = true;
        detachVisibility();
        closeTransport();
        mode = "saved";
        setState("off");
        return false;
      }

      if (activeFlag !== "live") {
        intentionalStop = true;
        detachVisibility();
        closeTransport();
        mode = "off";
        setState("off");
        return false;
      }

      intentionalStop = false;
      attachVisibility();
      lastInputMs = nowFn();
      requestTicketAndConnect(true);
      return true;
    }

    function stop() {
      intentionalStop = true;
      detachVisibility();
      closeTransport();
      clearResume();
      roster.clear();
      loopSim = null;
      transport = "none";
      mode = "off";
      selfSlot = -1;
      selfVis = 0;
      frozen = false;
      setState("off");
      syncChip();
    }

    function setAway(nextAway, tNow) {
      const a = !!nextAway;
      if (a === away) return;
      away = a;
      awaySince = a ? (tNow !== undefined ? tNow : nowFn()) : 0;
      if (state === "live" && transport !== "loop") {
        sendRaw(proto.encode("STATE", { state: a ? proto.STATE.AWAY : localState, detail: a ? 0 : localDetail }));
        sendRaw(proto.encode("SUB", { on: a ? 0 : (subOn ? 1 : 0) }));
      }
      if (!a) lastInputMs = tNow !== undefined ? tNow : nowFn();
    }

    function markActivity() {
      const tNow = nowFn();
      lastInputMs = tNow;
      if (away) setAway(false, tNow);
    }

    function sendMove(x, z, yaw, flags, speed) {
      if (state !== "live" || !proto || frozen) return false;
      const tNow = nowFn();
      if ((tNow - lastMoveSentMs) < MOVE_MIN_MS) return false;
      const qx = Math.round(x * 100);
      const qz = Math.round(z * 100);
      const qy = proto.encodeYaw(yaw);
      const qs = Math.round(clamp(speed || 0, 0, proto.SPEED_MAX) * 10);
      const fl = (flags || 0) & proto.MOVE_FLAGS_MASK;
      const key = qx + "," + qz + "," + qy + "," + fl + "," + qs;
      if (key === lastMoveKey) return false;
      lastMoveKey = key;
      lastMoveSentMs = tNow;
      markActivity();
      if (transport === "loop") return true;
      return sendRaw(proto.encode("MOVE", { x, z, yaw, flags: fl, speed: clamp(speed || 0, 0, proto.SPEED_MAX) }));
    }

    function sendEmote(emote) {
      if (state !== "live" || !proto) return false;
      markActivity();
      if (transport === "loop") return true;
      return sendRaw(proto.encode("EMOTE", { emote }));
    }

    function sendState(st, detail) {
      // Privacy invariant: never emit a paused/question state (clamp/ignore non-0..7).
      if (!proto) return false;
      if (typeof st !== "number" || !Number.isInteger(st) || st < 0 || st > 7) return false;
      localState = st;
      localDetail = detail || 0;
      if (state !== "live" || transport === "loop") return false;
      return sendRaw(proto.encode("STATE", { state: st, detail: localDetail }));
    }

    function sendSub(on) {
      subOn = !!on;
      if (state !== "live" || transport === "loop" || !proto) return false;
      return sendRaw(proto.encode("SUB", { on: subOn ? 1 : 0 }));
    }

    function sendAct(action, target, arg) {
      if (state !== "live" || !proto) return false;
      markActivity();
      if (transport === "loop") {
        // Gentle loopback reciprocity for Wave / High-Five so ?rt=loop exercises mutual bursts.
        const actCode = Number(action) || 0;
        const tgt = Number(target) || 0;
        if ((actCode === proto.ACT.WAVE || actCode === proto.ACT.HIGH_FIVE) && roster.has(tgt)) {
          setT(() => {
            if (state !== "live" || transport !== "loop" || !roster.has(tgt)) return;
            const emoteIdx = actCode === proto.ACT.HIGH_FIVE ? 1 : 0;
            emit("emote", { slot: tgt, emote: emoteIdx, tick: 0 });
            emit("act", { slot: tgt, action: actCode, target: selfSlot >= 0 ? selfSlot : 0, arg: 0 });
          }, 360);
        }
        return true;
      }
      return sendRaw(proto.encode("ACT", { action, target: target || 0, arg: arg || 0 }));
    }

    function sendChanged(what, rev) {
      if (state !== "live" || !proto || transport === "loop") return false;
      return sendRaw(proto.encode("CHANGED", { what, rev: rev || 0 }));
    }

    function sendThrow(x, z) {
      if (state !== "live" || !proto || transport === "loop") return false;
      markActivity();
      return sendRaw(proto.encode("THROW", { x, z }));
    }

    function sendLobby(action) {
      if (state !== "live" || !proto || transport === "loop") return false;
      markActivity();
      return sendRaw(proto.encode("LOBBY", { action }));
    }

    async function setTeacherVis(nextVis) {
      const v = nextVis ? 1 : 0;
      vis = v;
      if (transport === "loop") {
        selfVis = v;
        return true;
      }
      if (state !== "live" || !proto) return false;
      try {
        const tk = await fetchTicket();
        if (state === "live" && tk && tk.ticketBytes) {
          selfVis = v;
          return sendRaw(proto.encode("TICKET", { vis: v, ticket: tk.ticketBytes }));
        }
      } catch (e) { /* keep prior vis */ }
      return false;
    }

    // Read initial configuration without side effects: remain 100% inert when flag is off and no ?rt=loop.
    activeFlag = readFlag(o);
    loopEnabled = hasLoopParam(loc) && isLoopHostAllowed(loc, o);
    if (o.autoStart === true && (activeFlag === "live" || loopEnabled)) {
      start();
    }

    const api = {
      CAPSULE_SPECS,
      BACKOFF_S,
      INTERP_WS_MS,
      INTERP_POLL_MS,
      DR_CAP_MS,
      RESUME_TTL_MS,
      CHIP_DELAY_MS,
      STALE_DOT_MS,
      IDLE_AWAY_MS,
      AWAY_CLOSE_MS,
      getCapsuleSpec,
      calcBackoffMs,
      shortestArcYaw: angDiff,
      isLoopHostAllowed,
      start,
      stop,
      step,
      update: step,
      getRemotes,
      chipState,
      neighborCount: visibleCount,
      handleMessage,
      sendMove,
      sendEmote,
      sendState,
      sendSub,
      sendAct,
      sendChanged,
      sendThrow,
      sendLobby,
      sendPing,
      setTeacherVis,
      setAway,
      markActivity,
      getState: () => state,
      getMode: () => mode,
      getTransport: () => transport,
      getSelfSlot: () => selfSlot,
      getSelfVis: () => selfVis,
      isFrozen: () => frozen,
      isActive: () => state !== "off",
      isInert: () => state === "off" && mode === "off" && transport === "none" && !ws && !retryTimer && !pingTimer && !refreshTimer && !chipEl && !visHandler,
      getClockOffsetMs: () => clockOffsetMs,
      getInterpMs: () => currentInterpMs(),
      getAttempt: () => attempt,
      getResumeKey: () => (resumeKey && nowFn() < resumeUntil ? resumeKey.slice() : null),
      on(kind, fn) { if (listeners[kind] && typeof fn === "function") listeners[kind].push(fn); return api; },
      off(kind, fn) {
        const list = listeners[kind];
        if (!list) return api;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
        return api;
      },
      // Internal helper exported strictly for deterministic test inspection.
      _debug: {
        flushPollQueue,
        recordWsFailure,
        getWallNow: wallFn
      }
    };
    return api;
  }

  const Live = createLive({ noVisibilityListener: false });
  Live.create = createLive;

  if (typeof window !== "undefined" && window) {
    window.SD = window.SD || {};
    window.SD.Live = Live;
  } else if (root && root.window === root) {
    root.SD = root.SD || {};
    root.SD.Live = Live;
  }
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = Live;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
