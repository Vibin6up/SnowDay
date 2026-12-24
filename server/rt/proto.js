/**
 * Binary wire protocol for Snow Day realtime relay (step3-multiplayer-spec.md §2).
 * Strictly binary, little-endian, op byte 0. Zero strings, text, or chat fields
 * exist in any gameplay schema.
 */

export const PROTO_VERSION = 1;
export const MAX_AUTH_FRAME_BYTES = 512;
export const MAX_GAME_FRAME_BYTES = 64;
export const MAX_ROOM_HARD = 40;
export const POS_SCALE = 100; // int16 cm -> 100 cm per world unit
export const SPEED_SCALE = 10; // uint8 tenths -> 0.1 u/s per step
export const BOUNDS_X_UNITS = 112;
export const BOUNDS_Z_UNITS = 78;
export const BOUNDS_X_CM = BOUNDS_X_UNITS * POS_SCALE;
export const BOUNDS_Z_CM = BOUNDS_Z_UNITS * POS_SCALE;
export const MAX_SPEED_UNITS_PER_SEC = 27; // 21.5 u/s reindeer + 25%
export const HOP_COOLDOWN_MS = 3000;
export const UID_LEN = 12;
export const KEY_LEN = 16;
export const SIG_LEN = 16;
export const PERSON_BYTES = 23;
export const SNAP_ENT_BYTES = 8;
export const EMPTY_SLOT = 0xff;

export const CLOSE = Object.freeze({
  BAD_TICKET: 4001,
  ROOM_FULL: 4002,
  SUPERSEDED: 4003,
  STAFF_KICK: 4004,
  FLOOD: 4005,
  PROTO_ERR: 4006,
  STALE_TICKET: 4007,
  RESTART: 4008,
  OLD_PROTO: 4009,
});

export const MOVE_FLAGS = Object.freeze({
  MOVE: 1 << 0,
  AIR: 1 << 1,
  HOP: 1 << 2,
  RIDE: 1 << 3,
  SIT: 1 << 4,
  MASK: 0x1f,
});

export const WELCOME_FLAGS = Object.freeze({
  FROZEN: 1 << 0,
  VIS_GHOST: 1 << 1,
  QUIET: 1 << 2,
});

export const ROLE = Object.freeze({
  STUDENT: 0,
  STAFF: 1,
});

export const STATE = Object.freeze({
  TOWN: 0,
  GAME: 1,
  LODGE: 2,
  CLOSET: 3,
  AWAY: 4,
  LOBBY: 5,
  MATCH: 6,
  DECO: 7,
});

export const LEAVE_WHY = Object.freeze({
  LEFT: 0,
  TIMEOUT: 1,
  MOVED: 2,
  REMOVED: 3,
});

export const LOBBY_ACT = Object.freeze({
  JOIN: 1,
  READY: 2,
  LEAVE: 3,
  SOLO: 4,
  COOP: 5,
});

export const MATCH_MODE = Object.freeze({
  TOSS: 0,
  COOP: 1,
});

export const MATCH_PHASE = Object.freeze({
  IDLE: 0,
  BUILD: 1,
  ROUND1: 2,
  QBREAK: 3,
  BONUS: 4,
  TOGETHER: 5,
  DONE: 6,
});

export const EVENT_KIND = Object.freeze({
  SANTA: 1,
  SQUALL: 2,
  EYES_UP: 3,
  RELEASE: 4,
  QUIET: 5,
  UNQUIET: 6,
  GATHER: 7,
  GO_HOME: 8,
});

export const OP_C2S = Object.freeze({
  HELLO: 0x00,
  MOVE: 0x01,
  EMOTE: 0x02,
  STATE: 0x03,
  PING: 0x04,
  ACT: 0x05,
  CHANGED: 0x06,
  SUB: 0x07,
  THROW: 0x08,
  TICKET: 0x09,
  LOBBY: 0x10,
  M_STATE: 0x20,
  M_THROW: 0x21,
  M_HIT: 0x22,
  M_BLOCK: 0x23,
  M_BOT: 0x24,
  M_READY: 0x25,
  M_QPROG: 0x26,
});

export const OP_S2C = Object.freeze({
  WELCOME: 0x80,
  SNAP: 0x81,
  EMOTE: 0x82,
  STATE: 0x83,
  PONG: 0x84,
  ACT: 0x85,
  CHANGED: 0x86,
  THROW: 0x88,
  JOIN: 0x89,
  LEAVE: 0x8a,
  EVENT: 0x8b,
  LOBBY: 0x8c,
  BYE: 0x8d,
  M_PHASE: 0x8e,
  M_STATE: 0xa0,
  M_THROW: 0xa1,
  M_HIT: 0xa2,
  M_BLOCK: 0xa3,
  M_BOT: 0xa4,
  M_READY: 0xa5,
  M_QPROG: 0xa6,
});

/**
 * Authoritative C->S schema table. Gameplay ops contain strictly fixed integer
 * fields and total <= 8 bytes including op byte. Only auth ops (HELLO, TICKET)
 * carry opaque Ed25519 ticket bytes.
 */
export const C2S_SCHEMA = Object.freeze({
  [OP_C2S.HELLO]: {
    name: "HELLO",
    auth: true,
    maxBytes: MAX_AUTH_FRAME_BYTES,
    fields: [
      { name: "v", type: "u8" },
      { name: "sub", type: "u8", min: 0, max: 1 },
      { name: "vis", type: "u8", min: 0, max: 1 },
      { name: "resume", type: "bytes16" },
      { name: "ticket", type: "opaque_u16" },
    ],
  },
  [OP_C2S.TICKET]: {
    name: "TICKET",
    auth: true,
    maxBytes: MAX_AUTH_FRAME_BYTES,
    fields: [
      { name: "vis", type: "u8", min: 0, max: 1 },
      { name: "ticket", type: "opaque_u16" },
    ],
  },
  [OP_C2S.MOVE]: {
    name: "MOVE",
    bytes: 8,
    fields: [
      { name: "x", type: "i16" },
      { name: "z", type: "i16" },
      { name: "yaw", type: "u8" },
      { name: "flags", type: "u8", min: 0, max: MOVE_FLAGS.MASK },
      { name: "speed", type: "u8" },
    ],
  },
  [OP_C2S.EMOTE]: {
    name: "EMOTE",
    bytes: 2,
    fields: [{ name: "emote", type: "u8", min: 0, max: 12 }],
  },
  [OP_C2S.STATE]: {
    name: "STATE",
    bytes: 3,
    fields: [
      { name: "state", type: "u8", min: 0, max: 7 },
      { name: "detail", type: "u8" },
    ],
  },
  [OP_C2S.PING]: {
    name: "PING",
    bytes: 3,
    fields: [{ name: "tClient", type: "u16" }],
  },
  [OP_C2S.ACT]: {
    name: "ACT",
    bytes: 4,
    fields: [
      { name: "action", type: "u8", min: 1, max: 9 },
      { name: "target", type: "u8" },
      { name: "arg", type: "u8" },
    ],
  },
  [OP_C2S.CHANGED]: {
    name: "CHANGED",
    bytes: 4,
    fields: [
      { name: "what", type: "u8", min: 1, max: 5 },
      { name: "rev", type: "u16" },
    ],
  },
  [OP_C2S.SUB]: {
    name: "SUB",
    bytes: 2,
    fields: [{ name: "on", type: "u8", min: 0, max: 1 }],
  },
  [OP_C2S.THROW]: {
    name: "THROW",
    bytes: 5,
    fields: [
      { name: "x", type: "i16" },
      { name: "z", type: "i16" },
    ],
  },
  [OP_C2S.LOBBY]: {
    name: "LOBBY",
    bytes: 2,
    fields: [{ name: "action", type: "u8", min: 1, max: 5 }],
  },
  [OP_C2S.M_STATE]: {
    name: "M_STATE",
    bytes: 3,
    match: true,
    fields: [
      { name: "flags", type: "u8" },
      { name: "fort", type: "u8", min: 0, max: 3 },
    ],
  },
  [OP_C2S.M_THROW]: {
    name: "M_THROW",
    bytes: 8,
    match: true,
    fields: [
      { name: "x", type: "i16" },
      { name: "z", type: "i16" },
      { name: "yaw", type: "u8" },
      { name: "power", type: "u8" },
      { name: "arc", type: "u8" },
    ],
  },
  [OP_C2S.M_HIT]: {
    name: "M_HIT",
    bytes: 5,
    match: true,
    fields: [
      { name: "attacker", type: "u8" },
      { name: "seq", type: "u8" },
      { name: "hp", type: "u8", min: 0, max: 10 },
      { name: "shield", type: "u8", min: 0, max: 10 },
    ],
  },
  [OP_C2S.M_BLOCK]: {
    name: "M_BLOCK",
    bytes: 4,
    match: true,
    fields: [
      { name: "attacker", type: "u8" },
      { name: "seq", type: "u8" },
      { name: "kind", type: "u8", min: 0, max: 3 },
    ],
  },
  [OP_C2S.M_BOT]: {
    name: "M_BOT",
    bytes: 4,
    match: true,
    fields: [
      { name: "botId", type: "u8" },
      { name: "action", type: "u8", min: 0, max: 15 },
      { name: "arg", type: "u8" },
    ],
  },
  [OP_C2S.M_READY]: {
    name: "M_READY",
    bytes: 4,
    match: true,
    fields: [
      { name: "ready", type: "u8", min: 0, max: 1 },
      { name: "calm", type: "u8", min: 0, max: 1 },
      { name: "modePref", type: "u8", min: 0, max: 1 },
    ],
  },
  [OP_C2S.M_QPROG]: {
    name: "M_QPROG",
    bytes: 3,
    match: true,
    fields: [
      { name: "done", type: "u8", min: 0, max: 1 },
      { name: "total", type: "u8", min: 0, max: 50 },
    ],
  },
});

const INT_TYPES = Object.freeze({ u8: 1, i16: 2, u16: 2, u32: 4 });

/**
 * Self-check enforcing the spec's zero-text / fixed-integer gameplay invariant.
 */
export function assertNoTextSchema() {
  for (const [opStr, def] of Object.entries(C2S_SCHEMA)) {
    const op = Number(opStr);
    if (def.auth) continue;
    if (!Number.isInteger(def.bytes) || def.bytes > 8) {
      throw new Error(`C2S op 0x${op.toString(16)} (${def.name}) exceeds 8 bytes`);
    }
    let sum = 1;
    for (const f of def.fields) {
      const sz = INT_TYPES[f.type];
      if (!sz) {
        throw new Error(`C2S op ${def.name}.${f.name} uses non-integer type ${f.type}`);
      }
      sum += sz;
    }
    if (sum !== def.bytes) {
      throw new Error(`C2S op ${def.name} byte sum ${sum} !== ${def.bytes}`);
    }
  }
  return true;
}

export function encodeUid12(uid) {
  const out = Buffer.alloc(UID_LEN, 0);
  if (typeof uid !== "string" || uid.length === 0 || uid.length > UID_LEN) {
    throw new Error("uid must be 1..12 ASCII chars");
  }
  for (let i = 0; i < uid.length; i++) {
    const code = uid.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) {
      throw new Error("uid contains non-printable ASCII");
    }
    out[i] = code;
  }
  return out;
}

export function decodeUid12(buf, offset = 0) {
  let end = offset + UID_LEN;
  while (end > offset && buf[end - 1] === 0) end--;
  return buf.toString("ascii", offset, end);
}

function readInt(buf, offset, type) {
  if (type === "u8") return buf.readUInt8(offset);
  if (type === "i16") return buf.readInt16LE(offset);
  if (type === "u16") return buf.readUInt16LE(offset);
  if (type === "u32") return buf.readUInt32LE(offset);
  throw new Error(`Unsupported type: ${type}`);
}

function writeInt(buf, offset, type, val) {
  if (type === "u8") {
    buf.writeUInt8(val & 0xff, offset);
    return 1;
  }
  if (type === "i16") {
    buf.writeInt16LE(val, offset);
    return 2;
  }
  if (type === "u16") {
    buf.writeUInt16LE(val & 0xffff, offset);
    return 2;
  }
  if (type === "u32") {
    buf.writeUInt32LE(val >>> 0, offset);
    return 4;
  }
  throw new Error(`Unsupported type: ${type}`);
}

/**
 * Decode a raw binary C->S frame. Never throws; returns { ok: false, reason }
 * on any protocol violation so callers can close with CLOSE.PROTO_ERR (4006).
 */
export function decodeClientFrame(raw) {
  if (!(raw instanceof Uint8Array) || raw.length < 1) {
    return { ok: false, reason: "empty_frame" };
  }
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  const op = buf.readUInt8(0);
  const def = C2S_SCHEMA[op];
  if (!def) {
    return { ok: false, reason: "unknown_op" };
  }
  const maxBytes = def.auth ? def.maxBytes : MAX_GAME_FRAME_BYTES;
  if (buf.length > maxBytes) {
    return { ok: false, reason: "frame_too_large" };
  }
  if (!def.auth && buf.length !== def.bytes) {
    return { ok: false, reason: "bad_length" };
  }

  const out = { op, name: def.name };
  let off = 1;
  for (const f of def.fields) {
    if (f.type === "bytes16") {
      if (off + KEY_LEN > buf.length) return { ok: false, reason: "bad_length" };
      out[f.name] = Buffer.from(buf.subarray(off, off + KEY_LEN));
      off += KEY_LEN;
    } else if (f.type === "opaque_u16") {
      if (off + 2 > buf.length) return { ok: false, reason: "bad_length" };
      const len = buf.readUInt16LE(off);
      off += 2;
      if (off + len !== buf.length) return { ok: false, reason: "bad_length" };
      out[f.name] = Buffer.from(buf.subarray(off, off + len));
      off += len;
    } else {
      const sz = INT_TYPES[f.type];
      if (off + sz > buf.length) return { ok: false, reason: "bad_length" };
      const val = readInt(buf, off, f.type);
      off += sz;
      if (f.min !== undefined && val < f.min) return { ok: false, reason: `range_${f.name}` };
      if (f.max !== undefined && val > f.max) return { ok: false, reason: `range_${f.name}` };
      out[f.name] = val;
    }
  }
  if (off !== buf.length) {
    return { ok: false, reason: "trailing_bytes" };
  }
  return { ok: true, frame: out };
}

/**
 * Encode a C->S frame (used by tests and swarm bot runner).
 */
export function encodeClientFrame(op, msg = {}) {
  const def = C2S_SCHEMA[op];
  if (!def) throw new Error(`Unknown C2S op: 0x${op.toString(16)}`);
  if (!def.auth) {
    const buf = Buffer.allocUnsafe(def.bytes);
    buf.writeUInt8(op, 0);
    let off = 1;
    for (const f of def.fields) {
      off += writeInt(buf, off, f.type, msg[f.name] ?? 0);
    }
    return buf;
  }
  const ticketBuf = msg.ticket ? Buffer.from(msg.ticket) : Buffer.alloc(0);
  if (op === OP_C2S.HELLO) {
    const resume = msg.resume ? Buffer.from(msg.resume) : Buffer.alloc(KEY_LEN);
    if (resume.length !== KEY_LEN) throw new Error("resume must be 16 bytes");
    const total = 1 + 1 + 1 + 1 + KEY_LEN + 2 + ticketBuf.length;
    if (total > MAX_AUTH_FRAME_BYTES) throw new Error("HELLO exceeds 512 bytes");
    const buf = Buffer.allocUnsafe(total);
    buf.writeUInt8(op, 0);
    buf.writeUInt8(msg.v ?? PROTO_VERSION, 1);
    buf.writeUInt8(msg.sub ?? 1, 2);
    buf.writeUInt8(msg.vis ?? 0, 3);
    resume.copy(buf, 4);
    buf.writeUInt16LE(ticketBuf.length, 20);
    ticketBuf.copy(buf, 22);
    return buf;
  }
  if (op === OP_C2S.TICKET) {
    const total = 1 + 1 + 2 + ticketBuf.length;
    if (total > MAX_AUTH_FRAME_BYTES) throw new Error("TICKET exceeds 512 bytes");
    const buf = Buffer.allocUnsafe(total);
    buf.writeUInt8(op, 0);
    buf.writeUInt8(msg.vis ?? 0, 1);
    buf.writeUInt16LE(ticketBuf.length, 2);
    ticketBuf.copy(buf, 4);
    return buf;
  }
  throw new Error(`Unsupported auth op: ${op}`);
}

function writePerson(buf, off, p) {
  buf.writeUInt8(p.slot & 0xff, off);
  const uidBuf = encodeUid12(p.uid);
  uidBuf.copy(buf, off + 1);
  buf.writeUInt8(p.role & 0xff, off + 13);
  buf.writeUInt8(p.st & 0xff, off + 14);
  buf.writeUInt8(p.d & 0xff, off + 15);
  buf.writeInt16LE(p.x | 0, off + 16);
  buf.writeInt16LE(p.z | 0, off + 18);
  buf.writeUInt8(p.yaw & 0xff, off + 20);
  buf.writeUInt8(p.f & 0xff, off + 21);
  buf.writeUInt8(p.home & 0xff, off + 22);
  return off + PERSON_BYTES;
}

function readPerson(buf, off) {
  return {
    slot: buf.readUInt8(off),
    uid: decodeUid12(buf, off + 1),
    role: buf.readUInt8(off + 13),
    st: buf.readUInt8(off + 14),
    d: buf.readUInt8(off + 15),
    x: buf.readInt16LE(off + 16),
    z: buf.readInt16LE(off + 18),
    yaw: buf.readUInt8(off + 20),
    f: buf.readUInt8(off + 21),
    home: buf.readUInt8(off + 22),
  };
}

export function encodeWelcome({
  v = PROTO_VERSION,
  you,
  room,
  tick,
  now,
  hz = 10,
  cap = 10,
  flags = 0,
  key,
  people = [],
}) {
  if (!(key instanceof Uint8Array) || key.length !== KEY_LEN) {
    throw new Error("WELCOME key must be 16 bytes");
  }
  const n = people.length;
  const buf = Buffer.allocUnsafe(33 + n * PERSON_BYTES);
  buf.writeUInt8(OP_S2C.WELCOME, 0);
  buf.writeUInt8(v & 0xff, 1);
  buf.writeUInt8(you & 0xff, 2);
  buf.writeUInt32LE(room >>> 0, 3);
  buf.writeUInt16LE(tick & 0xffff, 7);
  buf.writeUInt32LE(now >>> 0, 9);
  buf.writeUInt8(hz & 0xff, 13);
  buf.writeUInt8(cap & 0xff, 14);
  buf.writeUInt8(flags & 0xff, 15);
  Buffer.from(key).copy(buf, 16);
  buf.writeUInt8(n & 0xff, 32);
  let off = 33;
  for (let i = 0; i < n; i++) off = writePerson(buf, off, people[i]);
  return buf;
}

export function encodeSnap(tick, ents) {
  const n = ents.length;
  const buf = Buffer.allocUnsafe(4 + n * SNAP_ENT_BYTES);
  buf.writeUInt8(OP_S2C.SNAP, 0);
  buf.writeUInt16LE(tick & 0xffff, 1);
  buf.writeUInt8(n & 0xff, 3);
  let off = 4;
  for (let i = 0; i < n; i++) {
    const e = ents[i];
    buf.writeUInt8(e.slot & 0xff, off);
    buf.writeInt16LE(e.x | 0, off + 1);
    buf.writeInt16LE(e.z | 0, off + 3);
    buf.writeUInt8(e.yaw & 0xff, off + 5);
    buf.writeUInt8(e.flags & 0xff, off + 6);
    buf.writeUInt8(e.speed & 0xff, off + 7);
    off += SNAP_ENT_BYTES;
  }
  return buf;
}

export function encodeEmoteRelay(slot, emote, tick) {
  const buf = Buffer.allocUnsafe(5);
  buf.writeUInt8(OP_S2C.EMOTE, 0);
  buf.writeUInt8(slot & 0xff, 1);
  buf.writeUInt8(emote & 0xff, 2);
  buf.writeUInt16LE(tick & 0xffff, 3);
  return buf;
}

export function encodeStateRelay(slot, state, detail, tick) {
  const buf = Buffer.allocUnsafe(6);
  buf.writeUInt8(OP_S2C.STATE, 0);
  buf.writeUInt8(slot & 0xff, 1);
  buf.writeUInt8(state & 0xff, 2);
  buf.writeUInt8(detail & 0xff, 3);
  buf.writeUInt16LE(tick & 0xffff, 4);
  return buf;
}

export function encodePong(tClient, serverMs) {
  const buf = Buffer.allocUnsafe(7);
  buf.writeUInt8(OP_S2C.PONG, 0);
  buf.writeUInt16LE(tClient & 0xffff, 1);
  buf.writeUInt32LE(serverMs >>> 0, 3);
  return buf;
}

export function encodeActRelay(slot, action, target, arg, tick) {
  const buf = Buffer.allocUnsafe(7);
  buf.writeUInt8(OP_S2C.ACT, 0);
  buf.writeUInt8(slot & 0xff, 1);
  buf.writeUInt8(action & 0xff, 2);
  buf.writeUInt8(target & 0xff, 3);
  buf.writeUInt8(arg & 0xff, 4);
  buf.writeUInt16LE(tick & 0xffff, 5);
  return buf;
}

export function encodeChangedRelay(slot, what, rev) {
  const buf = Buffer.allocUnsafe(5);
  buf.writeUInt8(OP_S2C.CHANGED, 0);
  buf.writeUInt8(slot & 0xff, 1);
  buf.writeUInt8(what & 0xff, 2);
  buf.writeUInt16LE(rev & 0xffff, 3);
  return buf;
}

export function encodeThrowRelay(slot, x, z, tick) {
  const buf = Buffer.allocUnsafe(8);
  buf.writeUInt8(OP_S2C.THROW, 0);
  buf.writeUInt8(slot & 0xff, 1);
  buf.writeInt16LE(x | 0, 2);
  buf.writeInt16LE(z | 0, 4);
  buf.writeUInt16LE(tick & 0xffff, 6);
  return buf;
}

export function encodeJoin(person) {
  const buf = Buffer.allocUnsafe(1 + PERSON_BYTES);
  buf.writeUInt8(OP_S2C.JOIN, 0);
  writePerson(buf, 1, person);
  return buf;
}

export function encodeLeave(slot, why) {
  const buf = Buffer.allocUnsafe(3);
  buf.writeUInt8(OP_S2C.LEAVE, 0);
  buf.writeUInt8(slot & 0xff, 1);
  buf.writeUInt8(why & 0xff, 2);
  return buf;
}

export function encodeEvent({ k, id, seed, t0, dur, arg = 0, sig }) {
  const buf = Buffer.allocUnsafe(33);
  buf.writeUInt8(OP_S2C.EVENT, 0);
  buf.writeUInt8(k & 0xff, 1);
  buf.writeUInt32LE(id >>> 0, 2);
  buf.writeUInt32LE(seed >>> 0, 6);
  buf.writeUInt32LE(t0 >>> 0, 10);
  buf.writeUInt16LE(dur & 0xffff, 14);
  buf.writeUInt8(arg & 0xff, 16);
  const sigBuf = sig ? Buffer.from(sig) : Buffer.alloc(SIG_LEN);
  sigBuf.copy(buf, 17, 0, SIG_LEN);
  return buf;
}

export function encodeLobby({ open, mode, startsAt, slots }) {
  const buf = Buffer.allocUnsafe(11);
  buf.writeUInt8(OP_S2C.LOBBY, 0);
  buf.writeUInt8(open ? 1 : 0, 1);
  buf.writeUInt8(mode & 0xff, 2);
  buf.writeUInt32LE(startsAt >>> 0, 3);
  for (let i = 0; i < 4; i++) {
    buf.writeUInt8(slots && slots[i] !== undefined ? slots[i] & 0xff : EMPTY_SLOT, 7 + i);
  }
  return buf;
}

export function encodeBye(code, retryIn = 0) {
  const buf = Buffer.allocUnsafe(5);
  buf.writeUInt8(OP_S2C.BYE, 0);
  buf.writeUInt16LE(code & 0xffff, 1);
  buf.writeUInt16LE(retryIn & 0xffff, 3);
  return buf;
}

export function encodeMPhase({ phase, startsAt, endsAt, bonusS = 0, mode = 0, roster = [] }) {
  const buf = Buffer.allocUnsafe(19);
  buf.writeUInt8(OP_S2C.M_PHASE, 0);
  buf.writeUInt8(phase & 0xff, 1);
  buf.writeUInt32LE(startsAt >>> 0, 2);
  buf.writeUInt32LE(endsAt >>> 0, 6);
  buf.writeUInt16LE(bonusS & 0xffff, 10);
  buf.writeUInt8(mode & 0xff, 12);
  for (let i = 0; i < 6; i++) {
    const entry = roster[i];
    if (!entry || entry.slot === EMPTY_SLOT) {
      buf.writeUInt8(EMPTY_SLOT, 13 + i);
    } else {
      const packed = ((entry.side & 0x03) << 6) | (entry.slot & 0x3f);
      buf.writeUInt8(packed, 13 + i);
    }
  }
  return buf;
}

export function encodeMatchRelay(c2sFrame, slot) {
  const op = c2sFrame.op;
  if (op === OP_C2S.M_STATE) {
    return Buffer.from([OP_S2C.M_STATE, slot & 0xff, c2sFrame.flags & 0xff, c2sFrame.fort & 0xff]);
  }
  if (op === OP_C2S.M_THROW) {
    const buf = Buffer.allocUnsafe(9);
    buf.writeUInt8(OP_S2C.M_THROW, 0);
    buf.writeUInt8(slot & 0xff, 1);
    buf.writeInt16LE(c2sFrame.x | 0, 2);
    buf.writeInt16LE(c2sFrame.z | 0, 4);
    buf.writeUInt8(c2sFrame.yaw & 0xff, 6);
    buf.writeUInt8(c2sFrame.power & 0xff, 7);
    buf.writeUInt8(c2sFrame.arc & 0xff, 8);
    return buf;
  }
  if (op === OP_C2S.M_HIT) {
    return Buffer.from([
      OP_S2C.M_HIT,
      slot & 0xff,
      c2sFrame.attacker & 0xff,
      c2sFrame.seq & 0xff,
      c2sFrame.hp & 0xff,
      c2sFrame.shield & 0xff,
    ]);
  }
  if (op === OP_C2S.M_BLOCK) {
    return Buffer.from([
      OP_S2C.M_BLOCK,
      slot & 0xff,
      c2sFrame.attacker & 0xff,
      c2sFrame.seq & 0xff,
      c2sFrame.kind & 0xff,
    ]);
  }
  if (op === OP_C2S.M_BOT) {
    return Buffer.from([
      OP_S2C.M_BOT,
      slot & 0xff,
      c2sFrame.botId & 0xff,
      c2sFrame.action & 0xff,
      c2sFrame.arg & 0xff,
    ]);
  }
  if (op === OP_C2S.M_READY) {
    return Buffer.from([
      OP_S2C.M_READY,
      slot & 0xff,
      c2sFrame.ready & 0xff,
      c2sFrame.calm & 0xff,
      c2sFrame.modePref & 0xff,
    ]);
  }
  if (op === OP_C2S.M_QPROG) {
    return Buffer.from([OP_S2C.M_QPROG, slot & 0xff, c2sFrame.done & 0xff, c2sFrame.total & 0xff]);
  }
  throw new Error(`Unsupported match op: 0x${op.toString(16)}`);
}

/**
 * Decode an S->C frame (used by tests and swarm bot runner).
 */
export function decodeServerFrame(raw) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  if (buf.length < 1) throw new Error("Empty S2C frame");
  const op = buf.readUInt8(0);
  if (op === OP_S2C.WELCOME) {
    const count = buf.readUInt8(32);
    const people = [];
    let off = 33;
    for (let i = 0; i < count; i++) {
      people.push(readPerson(buf, off));
      off += PERSON_BYTES;
    }
    return {
      op,
      v: buf.readUInt8(1),
      you: buf.readUInt8(2),
      room: buf.readUInt32LE(3),
      tick: buf.readUInt16LE(7),
      now: buf.readUInt32LE(9),
      hz: buf.readUInt8(13),
      cap: buf.readUInt8(14),
      flags: buf.readUInt8(15),
      key: Buffer.from(buf.subarray(16, 32)),
      people,
    };
  }
  if (op === OP_S2C.SNAP) {
    const tick = buf.readUInt16LE(1);
    const count = buf.readUInt8(3);
    const ents = [];
    let off = 4;
    for (let i = 0; i < count; i++) {
      ents.push({
        slot: buf.readUInt8(off),
        x: buf.readInt16LE(off + 1),
        z: buf.readInt16LE(off + 3),
        yaw: buf.readUInt8(off + 5),
        flags: buf.readUInt8(off + 6),
        speed: buf.readUInt8(off + 7),
      });
      off += SNAP_ENT_BYTES;
    }
    return { op, tick, ents };
  }
  if (op === OP_S2C.EMOTE) {
    return { op, slot: buf.readUInt8(1), emote: buf.readUInt8(2), tick: buf.readUInt16LE(3) };
  }
  if (op === OP_S2C.STATE) {
    return {
      op,
      slot: buf.readUInt8(1),
      state: buf.readUInt8(2),
      detail: buf.readUInt8(3),
      tick: buf.readUInt16LE(4),
    };
  }
  if (op === OP_S2C.PONG) {
    return { op, tClient: buf.readUInt16LE(1), serverMs: buf.readUInt32LE(3) };
  }
  if (op === OP_S2C.ACT) {
    return {
      op,
      slot: buf.readUInt8(1),
      action: buf.readUInt8(2),
      target: buf.readUInt8(3),
      arg: buf.readUInt8(4),
      tick: buf.readUInt16LE(5),
    };
  }
  if (op === OP_S2C.CHANGED) {
    return { op, slot: buf.readUInt8(1), what: buf.readUInt8(2), rev: buf.readUInt16LE(3) };
  }
  if (op === OP_S2C.THROW) {
    return {
      op,
      slot: buf.readUInt8(1),
      x: buf.readInt16LE(2),
      z: buf.readInt16LE(4),
      tick: buf.readUInt16LE(6),
    };
  }
  if (op === OP_S2C.JOIN) {
    return { op, person: readPerson(buf, 1) };
  }
  if (op === OP_S2C.LEAVE) {
    return { op, slot: buf.readUInt8(1), why: buf.readUInt8(2) };
  }
  if (op === OP_S2C.EVENT) {
    return {
      op,
      k: buf.readUInt8(1),
      id: buf.readUInt32LE(2),
      seed: buf.readUInt32LE(6),
      t0: buf.readUInt32LE(10),
      dur: buf.readUInt16LE(14),
      arg: buf.readUInt8(16),
      sig: Buffer.from(buf.subarray(17, 33)),
    };
  }
  if (op === OP_S2C.LOBBY) {
    return {
      op,
      open: buf.readUInt8(1) === 1,
      mode: buf.readUInt8(2),
      startsAt: buf.readUInt32LE(3),
      slots: [buf.readUInt8(7), buf.readUInt8(8), buf.readUInt8(9), buf.readUInt8(10)],
    };
  }
  if (op === OP_S2C.BYE) {
    return { op, code: buf.readUInt16LE(1), retryIn: buf.readUInt16LE(3) };
  }
  if (op === OP_S2C.M_PHASE) {
    const roster = [];
    for (let i = 0; i < 6; i++) {
      const b = buf.readUInt8(13 + i);
      roster.push(b === EMPTY_SLOT ? null : { slot: b & 0x3f, side: (b >> 6) & 0x03 });
    }
    return {
      op,
      phase: buf.readUInt8(1),
      startsAt: buf.readUInt32LE(2),
      endsAt: buf.readUInt32LE(6),
      bonusS: buf.readUInt16LE(10),
      mode: buf.readUInt8(12),
      roster,
    };
  }
  if (op === OP_S2C.M_HIT) {
    return {
      op,
      slot: buf.readUInt8(1),
      attacker: buf.readUInt8(2),
      seq: buf.readUInt8(3),
      hp: buf.readUInt8(4),
      shield: buf.readUInt8(5),
    };
  }
  if (op === OP_S2C.M_THROW) {
    return {
      op,
      slot: buf.readUInt8(1),
      x: buf.readInt16LE(2),
      z: buf.readInt16LE(4),
      yaw: buf.readUInt8(6),
      power: buf.readUInt8(7),
      arc: buf.readUInt8(8),
    };
  }
  if (op === OP_S2C.M_STATE) {
    return { op, slot: buf.readUInt8(1), flags: buf.readUInt8(2), fort: buf.readUInt8(3) };
  }
  if (op === OP_S2C.M_BLOCK) {
    return {
      op,
      slot: buf.readUInt8(1),
      attacker: buf.readUInt8(2),
      seq: buf.readUInt8(3),
      kind: buf.readUInt8(4),
    };
  }
  if (op === OP_S2C.M_BOT) {
    return {
      op,
      slot: buf.readUInt8(1),
      botId: buf.readUInt8(2),
      action: buf.readUInt8(3),
      arg: buf.readUInt8(4),
    };
  }
  if (op === OP_S2C.M_READY) {
    return {
      op,
      slot: buf.readUInt8(1),
      ready: buf.readUInt8(2),
      calm: buf.readUInt8(3),
      modePref: buf.readUInt8(4),
    };
  }
  if (op === OP_S2C.M_QPROG) {
    return { op, slot: buf.readUInt8(1), done: buf.readUInt8(2), total: buf.readUInt8(3) };
  }
  throw new Error(`Unknown S2C op: 0x${op.toString(16)}`);
}
