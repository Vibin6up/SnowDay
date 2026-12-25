/**
 * Snowball Arena dual-door lobby and match phase relay (step3-multiplayer-spec.md §8).
 * - Snow Pals Co-op (mode 1): 2..4 players share one wide fort vs snow buddies.
 * - Friendly Fort Toss (mode 0): 2..4 players split randomly onto 2 opposing forts.
 * - ANY Calm Mode member neutrally steers the lobby to Co-op without revealing who.
 * - Defender owns hit; 3 hits in 6 s grants a 4 s shield.
 * - Bonus phase: max(20, round(avg_share * 120)) rounded to nearest 5 s; zero per-child scores.
 */
import {
  EMPTY_SLOT,
  LOBBY_ACT,
  MATCH_MODE,
  MATCH_PHASE,
  OP_C2S,
  encodeLobby,
  encodeMPhase,
  encodeMatchRelay,
} from "./proto.js";

export const HIT_WINDOW_MS = 6000;
export const SHIELD_AFTER_HITS = 3;
export const SHIELD_DURATION_SEC = 4;
export const MAX_LOBBY_SLOTS = 4;
export const BUDDY_ID_MIN = 0xf0;

/**
 * Spec §8 bonus duration formula:
 *   max(20, round(avg_share * 120)) rounded to nearest 5 s.
 */
export function calculateBonusSeconds(avgShare) {
  const num = Number.isFinite(avgShare) ? avgShare : 0;
  const clamped = Math.max(0, Math.min(1, num));
  const raw = Math.max(20, Math.round(clamped * 120));
  return Math.max(20, Math.round(raw / 5) * 5);
}

/**
 * Compute mean share omitting untimed entries. Defaults to 0 if no timed entries exist.
 */
export function averageTimedShares(entries = []) {
  let sum = 0;
  let count = 0;
  for (const e of entries) {
    if (!e || e.untimed) continue;
    const val = Math.max(0, Math.min(1, Number(e.share) || 0));
    sum += val;
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

function shuffleWithRng(arr, rng) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function createMatchController({
  roomBroadcast,
  onMatchResult = null,
  rng = Math.random,
  nowFn = () => Date.now(),
  durations = {},
} = {}) {
  const cfg = {
    buildMs: durations.buildMs ?? 20_000,
    round1Ms: durations.round1Ms ?? 60_000,
    qbreakPerPlayerMs: durations.qbreakPerPlayerMs ?? 30_000,
    togetherMs: durations.togetherMs ?? 10_000,
    lobbyCountdownMs: durations.lobbyCountdownMs ?? 5_000,
  };

  let open = true;
  let mode = MATCH_MODE.TOSS;
  let explicitCoop = false;
  let lobbyStartsAt = 0; // ms epoch or 0
  let phase = MATCH_PHASE.IDLE;
  let phaseStartsAt = 0;
  let phaseEndsAt = 0;
  let bonusS = 0;

  // Lobby members: slot -> { session, ready, calm }
  const lobby = new Map();
  // Active match roster: slot -> { session, side, hitTimes, shieldUntil, qDone, share, untimed, hasShare }
  const active = new Map();
  let rosterSlots = []; // [{ slot, side }]

  function anyCalmOrCoop() {
    if (explicitCoop) return true;
    for (const m of lobby.values()) {
      if (m.calm) return true;
    }
    return false;
  }

  function recomputeMode() {
    mode = anyCalmOrCoop() ? MATCH_MODE.COOP : MATCH_MODE.TOSS;
  }

  function lobbySlotsArray() {
    const out = [EMPTY_SLOT, EMPTY_SLOT, EMPTY_SLOT, EMPTY_SLOT];
    let i = 0;
    for (const slot of lobby.keys()) {
      if (i >= MAX_LOBBY_SLOTS) break;
      out[i++] = slot;
    }
    return out;
  }

  function broadcastLobby() {
    roomBroadcast(
      encodeLobby({
        open,
        mode,
        startsAt: lobbyStartsAt > 0 ? Math.floor(lobbyStartsAt / 1000) : 0,
        slots: lobbySlotsArray(),
      })
    );
  }

  function broadcastPhase() {
    roomBroadcast(
      encodeMPhase({
        phase,
        startsAt: phaseStartsAt > 0 ? Math.floor(phaseStartsAt / 1000) : 0,
        endsAt: phaseEndsAt > 0 ? Math.floor(phaseEndsAt / 1000) : 0,
        bonusS,
        mode,
        roster: rosterSlots,
      })
    );
  }

  function assignSides(members) {
    if (mode === MATCH_MODE.COOP) {
      return members.map((m) => ({ slot: m.session.slot, side: 2, session: m.session }));
    }
    const shuffled = shuffleWithRng(members, rng);
    return shuffled.map((m, idx) => ({ slot: m.session.slot, side: idx % 2, session: m.session }));
  }

  function enterPhase(nextPhase, nowMs, durMs) {
    phase = nextPhase;
    phaseStartsAt = nowMs;
    phaseEndsAt = durMs > 0 ? nowMs + durMs : 0;
    broadcastPhase();
  }

  function startMatch(nowMs = nowFn()) {
    if (phase !== MATCH_PHASE.IDLE && phase !== MATCH_PHASE.DONE) return false;
    if (lobby.size < 2) return false;

    recomputeMode();
    const assigned = assignSides(Array.from(lobby.values()));
    active.clear();
    rosterSlots = [];
    for (const a of assigned) {
      rosterSlots.push({ slot: a.slot, side: a.side });
      active.set(a.slot, {
        session: a.session,
        side: a.side,
        hitTimes: [],
        shieldUntil: 0,
        qDone: false,
        hasShare: false,
        share: 0,
        untimed: false,
      });
    }
    open = false;
    lobbyStartsAt = 0;
    bonusS = 0;
    enterPhase(MATCH_PHASE.BUILD, nowMs, cfg.buildMs);
    broadcastLobby();
    return true;
  }

  function maybeScheduleStart(nowMs) {
    if (phase !== MATCH_PHASE.IDLE && phase !== MATCH_PHASE.DONE) return;
    if (lobby.size < 2) {
      lobbyStartsAt = 0;
      return;
    }
    let readyCount = 0;
    for (const m of lobby.values()) {
      if (m.ready) readyCount += 1;
    }
    if (readyCount >= 2 && readyCount === lobby.size) {
      // Everyone ready: start immediately (or short countdown if configured)
      if (cfg.lobbyCountdownMs <= 0) {
        startMatch(nowMs);
      } else if (lobbyStartsAt === 0) {
        lobbyStartsAt = nowMs + cfg.lobbyCountdownMs;
      }
    } else if (readyCount >= 2 && lobbyStartsAt === 0) {
      lobbyStartsAt = nowMs + cfg.lobbyCountdownMs;
    } else if (readyCount < 2) {
      lobbyStartsAt = 0;
    }
  }

  function handleLobbyAction(session, action, nowMs = nowFn()) {
    if (session.isPoll || session.invisible) return false;
    if (action === LOBBY_ACT.LEAVE || action === LOBBY_ACT.SOLO) {
      removeSession(session, nowMs);
      return true;
    }
    if (phase !== MATCH_PHASE.IDLE && phase !== MATCH_PHASE.DONE) {
      return false;
    }
    if (action === LOBBY_ACT.JOIN || action === LOBBY_ACT.COOP) {
      if (!lobby.has(session.slot)) {
        if (lobby.size >= MAX_LOBBY_SLOTS) return false;
        lobby.set(session.slot, {
          session,
          ready: false,
          calm: Boolean(session.claims.calm),
        });
      }
      if (action === LOBBY_ACT.COOP) {
        explicitCoop = true;
      }
      recomputeMode();
      maybeScheduleStart(nowMs);
      broadcastLobby();
      return true;
    }
    if (action === LOBBY_ACT.READY) {
      const m = lobby.get(session.slot);
      if (!m) return false;
      m.ready = true;
      recomputeMode();
      maybeScheduleStart(nowMs);
      broadcastLobby();
      return true;
    }
    return false;
  }

  function removeSession(session, nowMs = nowFn()) {
    const hadLobby = lobby.delete(session.slot);
    if (hadLobby) {
      if (lobby.size === 0) {
        explicitCoop = false;
        lobbyStartsAt = 0;
      }
      recomputeMode();
      maybeScheduleStart(nowMs);
      broadcastLobby();
    }
    const hadActive = active.delete(session.slot);
    if (hadActive) {
      rosterSlots = rosterSlots.filter((r) => r.slot !== session.slot);
      if (active.size === 0 && phase !== MATCH_PHASE.IDLE && phase !== MATCH_PHASE.DONE) {
        finishMatch(nowMs);
      }
    }
  }

  function finishMatch(nowMs) {
    phase = MATCH_PHASE.DONE;
    phaseStartsAt = nowMs;
    phaseEndsAt = 0;
    const summary = {
      mode,
      bonusS,
      players: Array.from(active.values()).map((a) => ({
        uid: a.session.claims.uid,
        side: a.side,
      })),
    };
    broadcastPhase();
    if (onMatchResult) {
      try {
        onMatchResult(summary);
      } catch {
        // never crash relay tick on hook failure
      }
    }
    active.clear();
    lobby.clear();
    rosterSlots = [];
    explicitCoop = false;
    open = true;
    mode = MATCH_MODE.TOSS;
    lobbyStartsAt = 0;
    phase = MATCH_PHASE.IDLE;
    broadcastLobby();
  }

  function recordQuestionShare(uid, share, untimed = false) {
    for (const a of active.values()) {
      if (a.session.claims.uid === uid) {
        a.hasShare = true;
        a.share = Number(share) || 0;
        a.untimed = Boolean(untimed);
        return true;
      }
    }
    return false;
  }

  function handleMatchFrame(session, frame, nowMs = nowFn()) {
    if (session.isPoll || session.invisible) return false;

    if (frame.op === OP_C2S.M_READY) {
      if (phase !== MATCH_PHASE.IDLE && phase !== MATCH_PHASE.DONE) return false;
      let m = lobby.get(session.slot);
      if (!m) {
        if (lobby.size >= MAX_LOBBY_SLOTS) return false;
        m = { session, ready: false, calm: Boolean(session.claims.calm) };
        lobby.set(session.slot, m);
      }
      // Canonical M_READY(phase, a, b): bit 0 of a = ready, bit 0 of b = mode preference.
      // Calm mode stays strictly server-side from session.claims.calm and is never relayed.
      m.ready = (frame.a & 1) === 1;
      if (session.claims.calm) m.calm = true;
      if ((frame.b & 1) === MATCH_MODE.COOP) explicitCoop = true;
      recomputeMode();
      maybeScheduleStart(nowMs);
      const sanitized = { ...frame, a: m.ready ? 1 : 0, b: mode };
      roomBroadcast(encodeMatchRelay(sanitized, session.slot));
      broadcastLobby();
      return true;
    }

    const member = active.get(session.slot);
    if (!member) return false;

    if (frame.op === OP_C2S.M_HIT) {
      // Defender strictly owns hit; thrower must be a valid slot or buddy id.
      const validThrower = active.has(frame.thrower) || frame.thrower >= BUDDY_ID_MIN;
      if (!validThrower) return false;
      if (nowMs < member.shieldUntil) return false;

      if (frame.what === 0) {
        member.hitTimes = member.hitTimes.filter((t) => nowMs - t < HIT_WINDOW_MS);
        member.hitTimes.push(nowMs);
        if (member.hitTimes.length >= SHIELD_AFTER_HITS) {
          member.hitTimes = [];
          member.shieldUntil = nowMs + SHIELD_DURATION_SEC * 1000;
        }
      }
      roomBroadcast(encodeMatchRelay(frame, session.slot));
      return true;
    }

    if (frame.op === OP_C2S.M_QPROG) {
      member.qDone = frame.of > 0 && frame.answered >= frame.of;
      roomBroadcast(encodeMatchRelay(frame, session.slot));
      if (phase === MATCH_PHASE.QBREAK) {
        let allDone = true;
        for (const a of active.values()) {
          if (!a.qDone) {
            allDone = false;
            break;
          }
        }
        if (allDone) {
          advance(nowMs, true);
        }
      }
      return true;
    }

    if (
      frame.op === OP_C2S.M_STATE ||
      frame.op === OP_C2S.M_THROW ||
      frame.op === OP_C2S.M_BLOCK ||
      frame.op === OP_C2S.M_BOT
    ) {
      roomBroadcast(encodeMatchRelay(frame, session.slot));
      return true;
    }

    return false;
  }

  function advance(nowMs = nowFn(), forceQbreakDone = false) {
    if ((phase === MATCH_PHASE.IDLE || phase === MATCH_PHASE.DONE) && lobbyStartsAt > 0 && nowMs >= lobbyStartsAt) {
      startMatch(nowMs);
      return;
    }
    if (phase === MATCH_PHASE.IDLE || phase === MATCH_PHASE.DONE) return;

    if (phase === MATCH_PHASE.BUILD && nowMs >= phaseEndsAt) {
      enterPhase(MATCH_PHASE.ROUND1, nowMs, cfg.round1Ms);
    } else if (phase === MATCH_PHASE.ROUND1 && nowMs >= phaseEndsAt) {
      const poolMs = cfg.qbreakPerPlayerMs * Math.max(1, active.size);
      for (const a of active.values()) a.qDone = false;
      enterPhase(MATCH_PHASE.QBREAK, nowMs, poolMs);
    } else if (phase === MATCH_PHASE.QBREAK && (forceQbreakDone || nowMs >= phaseEndsAt)) {
      const shareEntries = Array.from(active.values())
        .filter((a) => a.hasShare)
        .map((a) => ({ share: a.share, untimed: a.untimed }));
      bonusS = calculateBonusSeconds(averageTimedShares(shareEntries));
      enterPhase(MATCH_PHASE.BONUS, nowMs, bonusS * 1000);
    } else if (phase === MATCH_PHASE.BONUS && nowMs >= phaseEndsAt) {
      enterPhase(MATCH_PHASE.TOGETHER, nowMs, cfg.togetherMs);
    } else if (phase === MATCH_PHASE.TOGETHER && nowMs >= phaseEndsAt) {
      finishMatch(nowMs);
    }
  }

  return {
    handleLobbyAction,
    handleMatchFrame,
    removeSession,
    startMatch,
    advance,
    recordQuestionShare,
    getState() {
      return {
        open,
        mode,
        phase,
        bonusS,
        lobbyCount: lobby.size,
        lobbySlots: lobbySlotsArray(),
        roster: rosterSlots.slice(),
      };
    },
    getLobbyPacket() {
      return encodeLobby({
        open,
        mode,
        startsAt: lobbyStartsAt > 0 ? Math.floor(lobbyStartsAt / 1000) : 0,
        slots: lobbySlotsArray(),
      });
    },
  };
}
