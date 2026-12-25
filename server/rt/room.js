/**
 * Neighborhood room state machine (step3-multiplayer-spec.md §2, §4, §5, §6).
 * - Single shared batched 10 Hz SNAP buffer per room (5 Hz for poll sessions).
 * - Invisible staff observer set (`obs`): zero JOIN/LEAVE, excluded from cap and roster.
 * - Bounds, speed (27 u/s max w/ 1 hop / 3 s exception), token buckets, 20 strikes/min -> 5 min silent quiet.
 * - 30 s resume hold key preserves slot with zero LEAVE/JOIN churn.
 */
import crypto from "node:crypto";
import {
  BOUNDS_X_CM,
  BOUNDS_Z_CM,
  CLOSE,
  EMPTY_SLOT,
  EVENT_KIND,
  HOP_COOLDOWN_MS,
  KEY_LEN,
  LEAVE_WHY,
  MAX_ROOM_HARD,
  MAX_SPEED_UNITS_PER_SEC,
  MOVE_FLAGS,
  OP_C2S,
  POS_SCALE,
  ROLE,
  STATE,
  WELCOME_FLAGS,
  buildEventSigPayload,
  encodeActRelay,
  encodeBye,
  encodeChangedRelay,
  encodeEmoteRelay,
  encodeEvent,
  encodeJoin,
  encodeLeave,
  encodePong,
  encodeSnap,
  encodeStateRelay,
  encodeThrowRelay,
  encodeWelcome,
} from "./proto.js";
import { makeEventSignature } from "./ticket.js";
import { createMatchController } from "./match.js";

const KEYFRAME_INTERVAL_MS = 5_000;
const STRIKE_WINDOW_MS = 60_000;
const STRIKES_FOR_QUIET = 20;
const QUIET_DURATION_MS = 5 * 60 * 1000;
const FLOOD_CLOSE_MS = 5_000;
const EMOTE_REPEAT_LIMIT = 3;
const EMOTE_REST_MS = 5_000;
const DEFAULT_RESUME_HOLD_MS = 30_000;
const POLL_SNAP_INTERVAL_MS = 200; // 5 Hz

const BUCKET_SPEC = Object.freeze({
  [OP_C2S.MOVE]: { rate: 12, cap: 12 },
  [OP_C2S.EMOTE]: { rate: 1 / 1.5, cap: 2 },
  [OP_C2S.STATE]: { rate: 4, cap: 4 },
  [OP_C2S.PING]: { rate: 1, cap: 2 },
  [OP_C2S.ACT]: { rate: 2, cap: 2 },
  [OP_C2S.CHANGED]: { rate: 0.2, cap: 1 },
  [OP_C2S.SUB]: { rate: 2, cap: 2 },
  [OP_C2S.THROW]: { rate: 1 / 1.2, cap: 1 },
  [OP_C2S.TICKET]: { rate: 6 / 60, cap: 2 },
  [OP_C2S.LOBBY]: { rate: 2, cap: 2 },
  [OP_C2S.M_STATE]: { rate: 12, cap: 12 },
  [OP_C2S.M_THROW]: { rate: 12, cap: 12 },
  [OP_C2S.M_HIT]: { rate: 12, cap: 12 },
  [OP_C2S.M_BLOCK]: { rate: 12, cap: 12 },
  [OP_C2S.M_BOT]: { rate: 12, cap: 12 },
  [OP_C2S.M_READY]: { rate: 4, cap: 4 },
  [OP_C2S.M_QPROG]: { rate: 4, cap: 4 },
});

function createBuckets(nowMs) {
  const map = new Map();
  for (const [opStr, spec] of Object.entries(BUCKET_SPEC)) {
    map.set(Number(opStr), { tokens: spec.cap, cap: spec.cap, rate: spec.rate, lastMs: nowMs });
  }
  return map;
}

function consumeBucket(session, op, nowMs) {
  const b = session.buckets.get(op);
  if (!b) return true;
  const dtSec = Math.max(0, (nowMs - b.lastMs) / 1000);
  b.lastMs = nowMs;
  b.tokens = Math.min(b.cap, b.tokens + dtSec * b.rate);
  if (b.tokens >= 1) {
    b.tokens -= 1;
    session.overflowSinceMs = 0;
    return true;
  }
  if (session.overflowSinceMs === 0) session.overflowSinceMs = nowMs;
  return false;
}

function makePerson(s) {
  return {
    slot: s.slot,
    uid: s.claims.uid,
    role: s.claims.role === "staff" ? ROLE.STAFF : ROLE.STUDENT,
    st: s.state,
    d: s.detail,
    x: s.x,
    z: s.z,
    yaw: s.yaw,
    f: s.flags,
    home: s.claims.home_lot,
  };
}

export function createRoom({
  nid,
  cid = "default",
  cap = 10,
  hmacSecret = "change_me_example_secret",
  resumeHoldMs = DEFAULT_RESUME_HOLD_MS,
  onLog = () => {},
  onMatchResult = null,
  matchOptions = {},
  nowFn = () => Date.now(),
} = {}) {
  const roomCap = Math.max(1, Math.min(MAX_ROOM_HARD, cap));
  const slots = new Array(MAX_ROOM_HARD).fill(null);
  const players = new Map(); // uid -> session (visible, active or held)
  const obs = new Set(); // invisible staff observers (never in slots/players)
  const heldByKey = new Map(); // resumeKeyHex -> session
  const dirtySlots = new Set();

  let tick = 0;
  let lastKeyframeAt = 0;
  let roomFrozen = false;
  let eventSeq = 1;
  let reconnectCount = 0;

  const match = createMatchController({
    roomBroadcast: (buf) => broadcastAll(buf),
    onMatchResult,
    nowFn,
    ...matchOptions,
  });

  function countVisibleStudents() {
    let n = 0;
    for (const s of players.values()) {
      if (s.claims.role !== "staff") n += 1;
    }
    return n;
  }

  function findFreeSlot() {
    for (let i = 0; i < MAX_ROOM_HARD; i++) {
      if (slots[i] === null) return i;
    }
    return -1;
  }

  function visiblePeopleList() {
    const out = [];
    for (let i = 0; i < MAX_ROOM_HARD; i++) {
      if (slots[i]) out.push(makePerson(slots[i]));
    }
    return out;
  }

  function buildFullSnap() {
    const ents = [];
    for (let i = 0; i < MAX_ROOM_HARD; i++) {
      const s = slots[i];
      if (!s) continue;
      ents.push({
        slot: s.slot,
        x: s.x,
        z: s.z,
        yaw: s.yaw,
        flags: s.flags,
        speed: s.speed,
      });
    }
    return encodeSnap(tick, ents);
  }

  function sendTo(session, buf) {
    if (!session || session.disconnected || !session.transport) return;
    session.transport.send(buf);
  }

  function broadcastAll(buf, exclude = null) {
    for (const s of players.values()) {
      if (s === exclude) continue;
      sendTo(s, buf);
    }
    for (const o of obs) {
      if (o === exclude) continue;
      sendTo(o, buf);
    }
  }

  function broadcastSubscribed(buf, exclude = null) {
    for (const s of players.values()) {
      if (s === exclude || !s.sub) continue;
      sendTo(s, buf);
    }
    for (const o of obs) {
      if (o === exclude || !o.sub) continue;
      sendTo(o, buf);
    }
  }

  function recordStrike(session, nowMs) {
    session.strikes = session.strikes.filter((t) => nowMs - t < STRIKE_WINDOW_MS);
    session.strikes.push(nowMs);
    if (session.strikes.length >= STRIKES_FOR_QUIET && session.quietUntil < nowMs + QUIET_DURATION_MS) {
      session.quietUntil = nowMs + QUIET_DURATION_MS;
      session.strikes = [];
      onLog("silent_quiet", { nid, uid: session.claims.uid });
    }
  }

  function isQuiet(session, nowMs) {
    return nowMs < session.quietUntil;
  }

  function isFrozen(session) {
    // Room-wide eyes_up freezes students only; visible staff are only frozen if explicitly targeted.
    if (session.claims.role === "staff") return Boolean(session.frozen);
    return roomFrozen || session.frozen;
  }

  function welcomeFlags(session, nowMs) {
    let f = 0;
    if (isFrozen(session)) f |= WELCOME_FLAGS.FROZEN;
    if (session.invisible) f |= WELCOME_FLAGS.VIS_GHOST;
    if (isQuiet(session, nowMs)) f |= WELCOME_FLAGS.QUIET;
    return f;
  }

  function sendWelcome(session, nowMs) {
    sendTo(
      session,
      encodeWelcome({
        you: session.slot,
        room: nid,
        tick,
        now: Math.floor(nowMs / 1000),
        hz: session.isPoll ? 5 : 10,
        cap: roomCap,
        flags: welcomeFlags(session, nowMs),
        key: session.resumeKey,
        people: visiblePeopleList(),
      })
    );
  }

  function clearHold(session) {
    if (session.holdTimer) {
      clearTimeout(session.holdTimer);
      session.holdTimer = null;
    }
    heldByKey.delete(session.resumeKeyHex);
  }

  function releaseVisibleSlot(session, why) {
    clearHold(session);
    match.removeSession(session, nowFn());
    if (session.slot !== EMPTY_SLOT && slots[session.slot] === session) {
      slots[session.slot] = null;
      dirtySlots.delete(session.slot);
    }
    players.delete(session.claims.uid);
    broadcastAll(encodeLeave(session.slot, why), session);
    onLog("leave", { nid, uid: session.claims.uid, why });
  }

  function join({ claims, transport, sub = 1, resumeKey = null, isPoll = false }) {
    const nowMs = nowFn();
    const invisible = claims.role === "staff" && claims.vis === 1;

    // Resume slot hold check (visible users only, matching 16 B key and uid)
    if (!invisible && resumeKey && resumeKey.length === KEY_LEN && resumeKey.some((b) => b !== 0)) {
      const hex = Buffer.from(resumeKey).toString("hex");
      const held = heldByKey.get(hex);
      if (held && held.claims.uid === claims.uid) {
        clearHold(held);
        held.transport = transport;
        held.disconnected = false;
        held.isPoll = isPoll;
        held.sub = sub ? 1 : 0;
        held.claims = claims;
        held.lastTicketAt = nowMs;
        held.lastSnapSentAt = 0;
        reconnectCount += 1;
        sendWelcome(held, nowMs);
        if (held.sub) sendTo(held, buildFullSnap());
        onLog("resume", { nid, uid: claims.uid });
        return { ok: true, session: held, resumed: true };
      }
    }

    // Supersede any existing session for this uid (1 socket/uid).
    const existingVisible = players.get(claims.uid);
    if (existingVisible) {
      if (existingVisible.transport) {
        sendTo(existingVisible, encodeBye(CLOSE.SUPERSEDED, 0));
        existingVisible.transport.close(CLOSE.SUPERSEDED, "superseded");
      }
      releaseVisibleSlot(existingVisible, LEAVE_WHY.MOVED);
    }
    for (const o of obs) {
      if (o.claims.uid === claims.uid) {
        if (o.transport) {
          sendTo(o, encodeBye(CLOSE.SUPERSEDED, 0));
          o.transport.close(CLOSE.SUPERSEDED, "superseded");
        }
        obs.delete(o);
      }
    }

    const keyBuf = crypto.randomBytes(KEY_LEN);
    const session = {
      nid,
      claims,
      transport,
      invisible,
      isPoll,
      sub: sub ? 1 : 0,
      slot: EMPTY_SLOT,
      resumeKey: keyBuf,
      resumeKeyHex: keyBuf.toString("hex"),
      state: STATE.TOWN,
      detail: 0,
      x: 0,
      z: 0,
      yaw: 0,
      flags: 0,
      speed: 0,
      hasPos: false,
      lastMoveAt: 0,
      lastHopAt: -HOP_COOLDOWN_MS,
      buckets: createBuckets(nowMs),
      strikes: [],
      overflowSinceMs: 0,
      quietUntil: claims.social === "quiet" ? Number.MAX_SAFE_INTEGER : 0,
      frozen: false,
      lastEmote: -1,
      sameEmoteCount: 0,
      emoteRestUntil: 0,
      disconnected: false,
      holdTimer: null,
      lastTicketAt: nowMs,
      lastSnapSentAt: 0,
      needsKeyframe: sub ? true : false,
    };

    if (invisible) {
      // Invisible staff go into obs set ONLY: zero slot, zero cap impact, zero JOIN.
      obs.add(session);
      sendWelcome(session, nowMs);
      if (session.sub) sendTo(session, buildFullSnap());
      sendTo(session, match.getLobbyPacket());
      onLog("obs_join", { nid, uid: claims.uid });
      return { ok: true, session, resumed: false };
    }

    // Cap check: residents and staff bypass room cap (up to hard MAX_ROOM_HARD).
    const isStaff = claims.role === "staff";
    const bypassCap = isStaff || claims.resident;
    if (!bypassCap && countVisibleStudents() >= roomCap) {
      return { ok: false, closeCode: CLOSE.ROOM_FULL, reason: "room_full" };
    }
    const slot = findFreeSlot();
    if (slot === -1) {
      return { ok: false, closeCode: CLOSE.ROOM_FULL, reason: "hard_cap" };
    }

    session.slot = slot;
    slots[slot] = session;
    players.set(claims.uid, session);
    dirtySlots.add(slot);

    sendWelcome(session, nowMs);
    if (session.sub) sendTo(session, buildFullSnap());
    sendTo(session, match.getLobbyPacket());
    broadcastAll(encodeJoin(makePerson(session)), session);
    onLog("join", { nid, uid: claims.uid });
    return { ok: true, session, resumed: false };
  }

  function disconnect(session, { allowHold = true, why = LEAVE_WHY.TIMEOUT } = {}) {
    if (!session) return;
    if (session.invisible) {
      obs.delete(session);
      onLog("obs_leave", { nid, uid: session.claims.uid });
      return;
    }
    if (!players.has(session.claims.uid)) return;
    if (!allowHold) {
      releaseVisibleSlot(session, why);
      return;
    }
    if (session.disconnected) return;
    // Start 30 s resume hold: no LEAVE/JOIN churn while held.
    session.disconnected = true;
    session.transport = null;
    heldByKey.set(session.resumeKeyHex, session);
    session.holdTimer = setTimeout(() => {
      if (session.disconnected && players.get(session.claims.uid) === session) {
        releaseVisibleSlot(session, LEAVE_WHY.TIMEOUT);
      }
    }, resumeHoldMs);
    session.holdTimer.unref();
  }

  function swapVisibility(session, newClaims) {
    const nowMs = nowFn();
    const wantInvisible = newClaims.role === "staff" && newClaims.vis === 1;
    session.claims = newClaims;
    session.lastTicketAt = nowMs;

    if (wantInvisible && !session.invisible) {
      // Visible -> invisible: remove slot and emit LEAVE, then move to obs.
      match.removeSession(session, nowMs);
      if (session.slot !== EMPTY_SLOT && slots[session.slot] === session) {
        slots[session.slot] = null;
        dirtySlots.delete(session.slot);
      }
      players.delete(session.claims.uid);
      broadcastAll(encodeLeave(session.slot, LEAVE_WHY.LEFT), session);
      session.slot = EMPTY_SLOT;
      session.invisible = true;
      obs.add(session);
      sendWelcome(session, nowMs);
      return { ok: true };
    }

    if (!wantInvisible && session.invisible) {
      // Invisible -> visible: remove from obs, acquire slot (staff bypasses cap), emit JOIN.
      const slot = findFreeSlot();
      if (slot === -1) return { ok: false, closeCode: CLOSE.ROOM_FULL };
      obs.delete(session);
      session.invisible = false;
      session.slot = slot;
      slots[slot] = session;
      players.set(session.claims.uid, session);
      dirtySlots.add(slot);
      sendWelcome(session, nowMs);
      broadcastAll(encodeJoin(makePerson(session)), session);
      return { ok: true };
    }

    return { ok: true };
  }

  function handleFrame(session, frame, nowMs = nowFn()) {
    // Invisible observers are strictly read-only except PING, SUB, TICKET.
    if (
      session.invisible &&
      frame.op !== OP_C2S.PING &&
      frame.op !== OP_C2S.SUB &&
      frame.op !== OP_C2S.TICKET
    ) {
      return;
    }

    if (!consumeBucket(session, frame.op, nowMs)) {
      recordStrike(session, nowMs);
      if (session.overflowSinceMs > 0 && nowMs - session.overflowSinceMs >= FLOOD_CLOSE_MS) {
        if (session.transport) {
          sendTo(session, encodeBye(CLOSE.FLOOD, 0));
          session.transport.close(CLOSE.FLOOD, "flood");
        }
      }
      return;
    }

    if (frame.op === OP_C2S.PING) {
      sendTo(session, encodePong(frame.tClient, nowMs >>> 0));
      return;
    }

    if (frame.op === OP_C2S.SUB) {
      const nextSub = frame.on ? 1 : 0;
      const turnedOn = nextSub === 1 && session.sub === 0;
      session.sub = nextSub;
      if (turnedOn) {
        session.needsKeyframe = true;
        sendTo(session, buildFullSnap());
      }
      return;
    }

    if (frame.op === OP_C2S.MOVE) {
      if (isFrozen(session)) return;
      if (
        frame.x < -BOUNDS_X_CM ||
        frame.x > BOUNDS_X_CM ||
        frame.z < -BOUNDS_Z_CM ||
        frame.z > BOUNDS_Z_CM
      ) {
        recordStrike(session, nowMs);
        return;
      }
      if (session.hasPos) {
        const dist = Math.hypot((frame.x - session.x) / POS_SCALE, (frame.z - session.z) / POS_SCALE);
        if (dist > 0) {
          const isHop = (frame.flags & MOVE_FLAGS.HOP) !== 0;
          const dtSec = (nowMs - session.lastMoveAt) / 1000;
          const hopAllowed = isHop && nowMs - session.lastHopAt >= HOP_COOLDOWN_MS;
          if (hopAllowed) {
            session.lastHopAt = nowMs;
          } else if (dtSec <= 0 || dist / dtSec > MAX_SPEED_UNITS_PER_SEC) {
            recordStrike(session, nowMs);
            return;
          }
        }
      }
      session.x = frame.x;
      session.z = frame.z;
      session.yaw = frame.yaw;
      session.flags = frame.flags;
      session.speed = frame.speed;
      session.hasPos = true;
      session.lastMoveAt = nowMs;
      dirtySlots.add(session.slot);
      return;
    }

    if (frame.op === OP_C2S.EMOTE) {
      if (isQuiet(session, nowMs) || nowMs < session.emoteRestUntil) return;
      if (frame.emote === session.lastEmote) {
        session.sameEmoteCount += 1;
        if (session.sameEmoteCount >= EMOTE_REPEAT_LIMIT) {
          session.emoteRestUntil = nowMs + EMOTE_REST_MS;
          session.sameEmoteCount = 0;
          return;
        }
      } else {
        session.lastEmote = frame.emote;
        session.sameEmoteCount = 1;
      }
      broadcastSubscribed(encodeEmoteRelay(session.slot, frame.emote, tick), session);
      return;
    }

    if (frame.op === OP_C2S.STATE) {
      session.state = frame.state;
      session.detail = frame.detail;
      broadcastSubscribed(encodeStateRelay(session.slot, frame.state, frame.detail, tick), session);
      return;
    }

    if (frame.op === OP_C2S.ACT) {
      if (isQuiet(session, nowMs) || isFrozen(session)) return;
      // Target must be EMPTY_SLOT (untargeted) or a live non-self visible slot.
      if (
        frame.target !== EMPTY_SLOT &&
        (frame.target === session.slot || frame.target >= MAX_ROOM_HARD || !slots[frame.target])
      ) {
        recordStrike(session, nowMs);
        return;
      }
      broadcastSubscribed(
        encodeActRelay(session.slot, frame.action, frame.target, frame.arg, tick),
        session
      );
      return;
    }

    if (frame.op === OP_C2S.CHANGED) {
      broadcastAll(encodeChangedRelay(session.slot, frame.what, frame.rev), session);
      return;
    }

    if (frame.op === OP_C2S.THROW) {
      if (isQuiet(session, nowMs) || isFrozen(session)) return;
      if (
        frame.x < -BOUNDS_X_CM ||
        frame.x > BOUNDS_X_CM ||
        frame.z < -BOUNDS_Z_CM ||
        frame.z > BOUNDS_Z_CM
      ) {
        recordStrike(session, nowMs);
        return;
      }
      broadcastSubscribed(encodeThrowRelay(session.slot, frame.x, frame.z, tick), session);
      return;
    }

    if (frame.op === OP_C2S.LOBBY) {
      match.handleLobbyAction(session, frame.action, nowMs);
      return;
    }

    if (frame.op >= OP_C2S.M_STATE && frame.op <= OP_C2S.M_QPROG) {
      match.handleMatchFrame(session, frame, nowMs);
    }
  }

  function emitSignedEvent({ k, seed = 0, dur = 0, arg = 0, targetSession = null, nowMs = nowFn() }) {
    const id = eventSeq++;
    const t0 = Math.floor(nowMs / 1000);
    const sigPayload = buildEventSigPayload({ nid, k, id, seed, t0, dur, arg });
    const sig = makeEventSignature(hmacSecret, sigPayload);
    const pkt = encodeEvent({ k, id, seed, t0, dur, arg, sig });
    if (targetSession) {
      sendTo(targetSession, pkt);
      // Invisible staff observers also see targeted mod events for awareness.
      for (const o of obs) sendTo(o, pkt);
    } else {
      broadcastAll(pkt);
    }
    return { id, k, t0, dur, arg };
  }

  function applyMod({ target = "all", act, ttl = 0, arg = 0, nowMs = nowFn() }) {
    const isAll = target === "all" || !target;
    const targets = isAll
      ? Array.from(players.values()).filter((p) => p.claims.role !== "staff")
      : players.has(target)
        ? [players.get(target)]
        : [];
    const targetSingle = isAll ? null : targets[0] || null;
    if (!isAll && !targetSingle) return { ok: false, reason: "target_not_found" };

    if (act === "eyes_up") {
      if (isAll) {
        roomFrozen = true;
        for (const t of targets) t.frozen = true;
      } else {
        targetSingle.frozen = true;
      }
      emitSignedEvent({ k: EVENT_KIND.EYES_UP, dur: ttl, arg, targetSession: targetSingle, nowMs });
      return { ok: true, act, count: targets.length };
    }
    if (act === "release") {
      if (isAll) roomFrozen = false;
      for (const t of targets) t.frozen = false;
      emitSignedEvent({ k: EVENT_KIND.RELEASE, dur: ttl, arg, targetSession: targetSingle, nowMs });
      return { ok: true, act, count: targets.length };
    }
    if (act === "quiet") {
      const until = ttl > 0 ? nowMs + ttl * 1000 : nowMs + QUIET_DURATION_MS;
      for (const t of targets) t.quietUntil = until;
      return { ok: true, act, count: targets.length };
    }
    if (act === "unquiet") {
      for (const t of targets) t.quietUntil = 0;
      return { ok: true, act, count: targets.length };
    }
    if (act === "send_home") {
      emitSignedEvent({ k: EVENT_KIND.GO_HOME, dur: ttl, arg, targetSession: targetSingle, nowMs });
      return { ok: true, act, count: targets.length };
    }
    if (act === "gather") {
      emitSignedEvent({ k: EVENT_KIND.GATHER, dur: ttl, arg, targetSession: targetSingle, nowMs });
      return { ok: true, act, count: targets.length };
    }
    if (act === "kick") {
      for (const t of targets) {
        if (t.transport) {
          sendTo(t, encodeBye(CLOSE.STAFF_KICK, 0));
          t.transport.close(CLOSE.STAFF_KICK, "staff_kick");
        }
        releaseVisibleSlot(t, LEAVE_WHY.REMOVED);
      }
      return { ok: true, act, count: targets.length };
    }
    return { ok: false, reason: "unknown_act" };
  }

  function kickUid(uid) {
    const vis = players.get(uid);
    if (vis) {
      if (vis.transport) {
        sendTo(vis, encodeBye(CLOSE.STAFF_KICK, 0));
        vis.transport.close(CLOSE.STAFF_KICK, "staff_kick");
      }
      releaseVisibleSlot(vis, LEAVE_WHY.REMOVED);
      return true;
    }
    for (const o of obs) {
      if (o.claims.uid === uid) {
        if (o.transport) {
          sendTo(o, encodeBye(CLOSE.STAFF_KICK, 0));
          o.transport.close(CLOSE.STAFF_KICK, "staff_kick");
        }
        obs.delete(o);
        return true;
      }
    }
    return false;
  }

  function tickOnce(nowMs = nowFn()) {
    tick = (tick + 1) & 0xffff;
    match.advance(nowMs);

    const doKeyframe = nowMs - lastKeyframeAt >= KEYFRAME_INTERVAL_MS;
    let deltaBuf = null;
    let fullBuf = null;

    if (doKeyframe) {
      lastKeyframeAt = nowMs;
      fullBuf = buildFullSnap();
      dirtySlots.clear();
    } else if (dirtySlots.size > 0) {
      const ents = [];
      for (const slot of dirtySlots) {
        const s = slots[slot];
        if (!s) continue;
        ents.push({
          slot: s.slot,
          x: s.x,
          z: s.z,
          yaw: s.yaw,
          flags: s.flags,
          speed: s.speed,
        });
      }
      dirtySlots.clear();
      if (ents.length > 0) deltaBuf = encodeSnap(tick, ents);
    }

    const emitTo = (s) => {
      if (!s.sub || s.disconnected || !s.transport) return;
      if (s.isPoll && nowMs - s.lastSnapSentAt < POLL_SNAP_INTERVAL_MS) {
        if (doKeyframe || deltaBuf) s.needsKeyframe = true;
        return;
      }
      const buf = doKeyframe || s.needsKeyframe ? (fullBuf || (fullBuf = buildFullSnap())) : deltaBuf;
      if (!buf) return;
      s.needsKeyframe = false;
      s.lastSnapSentAt = nowMs;
      sendTo(s, buf);
    };

    for (const s of players.values()) {
      if (doKeyframe || deltaBuf || s.needsKeyframe) emitTo(s);
    }
    for (const o of obs) {
      if (doKeyframe || deltaBuf || o.needsKeyframe) emitTo(o);
    }
  }

  function destroy() {
    for (const s of players.values()) clearHold(s);
    players.clear();
    obs.clear();
    heldByKey.clear();
    slots.fill(null);
  }

  return {
    nid,
    cid,
    cap: roomCap,
    match,
    join,
    disconnect,
    swapVisibility,
    handleFrame,
    emitSignedEvent,
    applyMod,
    kickUid,
    tickOnce,
    destroy,
    stats() {
      return {
        nid,
        cid,
        visible: players.size,
        observers: obs.size,
        held: heldByKey.size,
        frozen: roomFrozen,
        reconnects: reconnectCount,
      };
    },
    isEmpty() {
      return players.size === 0 && obs.size === 0;
    },
  };
}
