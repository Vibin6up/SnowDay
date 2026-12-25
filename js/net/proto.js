/* Snow Day net: binary wire protocol shared by browser (window.SD.NetProto) and Node (module.exports).
   Strictly binary, little-endian, op byte at offset 0. Zero strings, text, or chat fields exist in gameplay frames.
   Auth-only frames (0x00 HELLO, 0x09 TICKET) carry opaque Ed25519 ticket bytes (<= 512 B total).
   Roster-only frames (0x80 WELCOME, 0x89 JOIN) carry a fixed 12-byte ASCII public_id (resolved locally via PHP cache).
   Note on byte totals vs spec table:
     - 0x80 WELCOME header is 33 B (op + v + you + room + tick + now + hz + cap + flags + key16 + count) + 23*n.
     - 0x81 SNAP is 4 + 8*n (1 B op + 3 B payload header + 8*n).
     - 0x8B EVENT is 33 B (1 B op + 32 B payload).
     - 0x8E M_PHASE is 19 B (1 B op + 18 B payload; roster[6] packs slot 0..63 in bits 0..5, side 0..3 in bits 6..7). */
(function (root) {
  "use strict";

  const PROTO_VERSION = 1;
  const MAX_ROOM = 40;
  const MAX_AUTH_BYTES = 512;
  const MAX_GAMEPLAY_CS_BYTES = 8;
  const MAX_GAMEPLAY_FRAME_BYTES = 64;
  const TICKET_MAX_HELLO = MAX_AUTH_BYTES - 22; // 490
  const TICKET_MAX_REFRESH = MAX_AUTH_BYTES - 4; // 508

  // Town bounds (town.js BOUND) and unit scales.
  const X_MIN = -112;
  const X_MAX = 112;
  const Z_MIN = -78;
  const Z_MAX = 78;
  const X_CM_MIN = -11200;
  const X_CM_MAX = 11200;
  const Z_CM_MIN = -7800;
  const Z_CM_MAX = 7800;
  const SPEED_MAX = 21.5;
  const SPEED_U8_MAX = 215;
  const TAU = Math.PI * 2;
  const HOME_NONE = 0xff;
  const SLOT_EMPTY = 0xff;
  const ROSTER_SLOT_EMPTY = 0x3f;

  const MOVE_FLAGS = Object.freeze({
    MOVE: 1 << 0,
    AIR: 1 << 1,
    HOP: 1 << 2,
    RIDE: 1 << 3,
    SIT: 1 << 4,
    MASK: 0x1f
  });
  const MOVE_FLAGS_MASK = 0x1f;

  const WELCOME_FLAGS = Object.freeze({
    FROZEN: 1 << 0,
    VIS: 1 << 1,       // 0 = visible, 1 = invisible/ghost (staff only; enforced server-side)
    VIS_GHOST: 1 << 1, // alias matching relay
    QUIET: 1 << 2      // silent quiet active (staff/anti-abuse; enforced server-side)
  });
  const WELCOME_FLAGS_MASK = 0x07;

  const VIS = Object.freeze({ VISIBLE: 0, GHOST: 1 });
  const ROLE = Object.freeze({ STUDENT: 0, STAFF: 1 });

  const STATE = Object.freeze({
    TOWN: 0,
    GAME: 1,
    LODGE: 2,
    CLOSET: 3,
    AWAY: 4,
    LOBBY: 5,
    MATCH: 6,
    DECO: 7
  });

  const ACT = Object.freeze({
    WAVE: 1,
    HIGH_FIVE: 2,
    FOLLOW: 3,
    STOP_FOLLOW: 4,
    DECLINE_FOLLOW: 5,
    RING_BELL: 6,
    STICKER: 7,
    JOIN_EVENT: 8,
    RAISE_HAND: 9
  });

  const CHANGED = Object.freeze({
    LOOK: 1,
    PORCH: 2,
    EQUIP: 3,
    HOUSE: 4,
    TREE: 5
  });

  const LOBBY_ACT = Object.freeze({
    JOIN: 1,
    READY: 2,
    LEAVE: 3,
    SOLO: 4,
    COOP: 5
  });

  const LOBBY_MODE = Object.freeze({ TOSS: 0, COOP: 1 });
  const MATCH_MODE = LOBBY_MODE;
  const LEAVE_WHY = Object.freeze({ LEFT: 0, TIMEOUT: 1, MOVED: 2, REMOVED: 3 });
  const MATCH_HIT_WHAT = Object.freeze({ KID: 0, WALL: 1, DECOY: 2, BUDDY: 3 });
  const MATCH_PHASE = Object.freeze({
    LOBBY: 0,
    IDLE: 0,
    BUILD: 1,
    ROUND1: 2,
    BREAK: 3,
    QBREAK: 3,
    BONUS: 4,
    END: 5,
    TOGETHER: 5,
    DONE: 6
  });

  // Canonical shared EVENT_KIND table (1..14) matching relay, street_events.js, and teacher_mod.js.
  // Slot 15 (KICK) is reserved within 0x8B's 1..15 range for teacher_mod.js compatibility (relay kicks via BYE 4004).
  const EVENT_KIND = Object.freeze({
    SANTA: 1,
    SQUALL: 2,
    EYES_UP: 3,
    RELEASE: 4,
    GATHER: 5,
    GO_HOME: 6,
    TREE: 7,
    QUIET: 8,
    UNQUIET: 9,
    AURORA: 10,
    LANTERN_WALK: 11,
    GROUP_SNOWMAN: 12,
    GAME_ARROW: 13,
    GOAL_FIREWORKS: 14,
    KICK: 15
  });

  const EVENT_OP = 0x8b;
  const EVENT_FRAME_BYTES = 33;
  const EVENT_SIG_PREFIX = "SD-EVT1";
  const EVENT_SIG_PAYLOAD_BYTES = 27; // "SD-EVT1"(7) + nid(4) + k(1) + id(4) + seed(4) + t0(4) + dur(2) + arg(1) LE

  const CLOSE = Object.freeze({
    BAD_TICKET: 4001,
    ROOM_FULL: 4002,
    SUPERSEDED: 4003,
    KICKED: 4004,
    STAFF_KICK: 4004,
    FLOOD: 4005,
    PROTO_ERROR: 4006,
    PROTO_ERR: 4006,
    STALE_TICKET: 4007,
    RESTART: 4008,
    OLD_PROTO: 4009
  });

  const OP_C2S = Object.freeze({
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
    M_QPROG: 0x26
  });

  const OP_S2C = Object.freeze({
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
    M_QPROG: 0xa6
  });

  const OP = Object.freeze({
    // Client -> Server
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
    // Server -> Client
    WELCOME: 0x80,
    SNAP: 0x81,
    S_EMOTE: 0x82,
    S_STATE: 0x83,
    PONG: 0x84,
    S_ACT: 0x85,
    S_CHANGED: 0x86,
    S_THROW: 0x88,
    JOIN: 0x89,
    LEAVE: 0x8a,
    EVENT: 0x8b,
    S_LOBBY: 0x8c,
    BYE: 0x8d,
    FULL: 0x8d,
    M_PHASE: 0x8e,
    S_M_STATE: 0xa0,
    S_M_THROW: 0xa1,
    S_M_HIT: 0xa2,
    S_M_BLOCK: 0xa3,
    S_M_BOT: 0xa4,
    S_M_READY: 0xa5,
    S_M_QPROG: 0xa6
  });

  const PERSON_BYTES = 23;
  const SNAP_ENT_BYTES = 8;
  const WELCOME_HDR_BYTES = 33;
  const SNAP_HDR_BYTES = 4;
  const UID_RE = /^[A-Za-z0-9_-]{1,12}$/;

  const f = (name, type, opts) => Object.freeze(Object.assign({ name, type }, opts || {}));

  const PERSON_FIELDS = Object.freeze([
    f("slot", "u8", { min: 0, max: 254 }),
    f("uid", "uid12", { rosterOnly: true }),
    f("role", "u8", { min: 0, max: 1 }),
    f("st", "u8", { min: 0, max: 7 }),
    f("d", "u8", { min: 0, max: 255 }),
    f("x", "i16", { min: X_CM_MIN, max: X_CM_MAX, unit: "x" }),
    f("z", "i16", { min: Z_CM_MIN, max: Z_CM_MAX, unit: "z" }),
    f("yaw", "u8", { min: 0, max: 255, unit: "yaw" }),
    f("f", "u8", { mask: MOVE_FLAGS_MASK }),
    f("home", "u8", { min: 0, max: 30, allow: HOME_NONE })
  ]);

  const SNAP_ENT_FIELDS = Object.freeze([
    f("slot", "u8", { min: 0, max: 254 }),
    f("x", "i16", { min: X_CM_MIN, max: X_CM_MAX, unit: "x" }),
    f("z", "i16", { min: Z_CM_MIN, max: Z_CM_MAX, unit: "z" }),
    f("yaw", "u8", { min: 0, max: 255, unit: "yaw" }),
    f("flags", "u8", { mask: MOVE_FLAGS_MASK }),
    f("speed", "u8", { min: 0, max: SPEED_U8_MAX, unit: "speed" })
  ]);

  const SCHEMA_LIST = [
    { op: 0x00, dir: "cs", name: "HELLO", kind: "auth", authOnly: true, fixed: false, maxBytes: MAX_AUTH_BYTES, fields: [
      f("v", "u8", { min: 1, max: 255 }),
      f("sub", "u8", { min: 0, max: 1 }),
      f("vis", "u8", { min: 0, max: 1 }),
      f("resume", "bytes16"),
      f("ticket", "bytes", { lenType: "u16", maxLen: TICKET_MAX_HELLO })
    ]},
    { op: 0x01, dir: "cs", name: "MOVE", kind: "gameplay", authOnly: false, fixed: true, bytes: 8, maxBytes: 8, fields: [
      f("x", "i16", { min: X_CM_MIN, max: X_CM_MAX, unit: "x" }),
      f("z", "i16", { min: Z_CM_MIN, max: Z_CM_MAX, unit: "z" }),
      f("yaw", "u8", { min: 0, max: 255, unit: "yaw" }),
      f("flags", "u8", { mask: MOVE_FLAGS_MASK }),
      f("speed", "u8", { min: 0, max: SPEED_U8_MAX, unit: "speed" })
    ]},
    { op: 0x02, dir: "cs", name: "EMOTE", kind: "gameplay", authOnly: false, fixed: true, bytes: 2, maxBytes: 2, fields: [
      f("emote", "u8", { min: 0, max: 12 })
    ]},
    { op: 0x03, dir: "cs", name: "STATE", kind: "gameplay", authOnly: false, fixed: true, bytes: 3, maxBytes: 3, fields: [
      f("state", "u8", { min: 0, max: 7 }),
      f("detail", "u8", { min: 0, max: 255 })
    ]},
    { op: 0x04, dir: "cs", name: "PING", kind: "gameplay", authOnly: false, fixed: true, bytes: 3, maxBytes: 3, fields: [
      f("tClient", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x05, dir: "cs", name: "ACT", kind: "gameplay", authOnly: false, fixed: true, bytes: 4, maxBytes: 4, fields: [
      f("action", "u8", { min: 1, max: 9 }),
      f("target", "u8", { min: 0, max: 255 }),
      f("arg", "u8", { min: 0, max: 255 })
    ]},
    { op: 0x06, dir: "cs", name: "CHANGED", kind: "gameplay", authOnly: false, fixed: true, bytes: 4, maxBytes: 4, fields: [
      f("what", "u8", { min: 1, max: 5 }),
      f("rev", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x07, dir: "cs", name: "SUB", kind: "gameplay", authOnly: false, fixed: true, bytes: 2, maxBytes: 2, fields: [
      f("on", "u8", { min: 0, max: 1 })
    ]},
    { op: 0x08, dir: "cs", name: "THROW", kind: "gameplay", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("x", "i16", { min: X_CM_MIN, max: X_CM_MAX, unit: "x" }),
      f("z", "i16", { min: Z_CM_MIN, max: Z_CM_MAX, unit: "z" })
    ]},
    { op: 0x09, dir: "cs", name: "TICKET", kind: "auth", authOnly: true, fixed: false, maxBytes: MAX_AUTH_BYTES, fields: [
      f("vis", "u8", { min: 0, max: 1 }),
      f("ticket", "bytes", { lenType: "u16", maxLen: TICKET_MAX_REFRESH })
    ]},
    { op: 0x10, dir: "cs", name: "LOBBY", kind: "gameplay", authOnly: false, fixed: true, bytes: 2, maxBytes: 2, fields: [
      f("action", "u8", { min: 1, max: 5 })
    ]},
    { op: 0x20, dir: "cs", name: "M_STATE", kind: "gameplay", authOnly: false, fixed: true, bytes: 3, maxBytes: 3, fields: [
      f("x", "i8", { min: -128, max: 127 }),
      f("flags", "u8", { min: 0, max: 255 })
    ]},
    { op: 0x21, dir: "cs", name: "M_THROW", kind: "gameplay", authOnly: false, fixed: true, bytes: 8, maxBytes: 8, fields: [
      f("id", "u8", { min: 0, max: 255 }),
      f("t", "u16", { min: 0, max: 65535 }),
      f("fromX", "i8", { min: -128, max: 127 }),
      f("toX", "i8", { min: -128, max: 127 }),
      f("toY", "u8", { min: 0, max: 255 }),
      f("toZFlags", "u8", { min: 0, max: 255 }) // bits 0..6: signed 7-bit toZ (-64..63), bit 7: mega (0/1)
    ]},
    { op: 0x22, dir: "cs", name: "M_HIT", kind: "gameplay", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("throwId", "u8", { min: 0, max: 255 }),
      f("thrower", "u8", { min: 0, max: 255 }),
      f("what", "u8", { min: 0, max: 3 }),
      f("cell", "u8", { min: 0, max: 255 })
    ]},
    { op: 0x23, dir: "cs", name: "M_BLOCK", kind: "gameplay", authOnly: false, fixed: true, bytes: 4, maxBytes: 4, fields: [
      f("col", "u8", { min: 0, max: 255 }),
      f("row", "u8", { min: 0, max: 255 }),
      f("hp", "u8", { min: 0, max: 255 })
    ]},
    { op: 0x24, dir: "cs", name: "M_BOT", kind: "gameplay", authOnly: false, fixed: true, bytes: 4, maxBytes: 4, fields: [
      f("buddy", "u8", { min: 0, max: 255 }),
      f("x", "i8", { min: -128, max: 127 }),
      f("flags", "u8", { min: 0, max: 255 })
    ]},
    { op: 0x25, dir: "cs", name: "M_READY", kind: "gameplay", authOnly: false, fixed: true, bytes: 4, maxBytes: 4, fields: [
      f("phase", "u8", { min: 0, max: 6 }),
      f("a", "u8", { min: 0, max: 255 }),
      f("b", "u8", { min: 0, max: 255 })
    ]},
    { op: 0x26, dir: "cs", name: "M_QPROG", kind: "gameplay", authOnly: false, fixed: true, bytes: 3, maxBytes: 3, fields: [
      f("answered", "u8", { min: 0, max: 255 }),
      f("of", "u8", { min: 0, max: 255 })
    ]},
    // Server -> Client
    { op: 0x80, dir: "sc", name: "WELCOME", kind: "roster", authOnly: false, fixed: false, maxCount: MAX_ROOM, hdrBytes: WELCOME_HDR_BYTES, itemBytes: PERSON_BYTES, maxBytes: WELCOME_HDR_BYTES + MAX_ROOM * PERSON_BYTES, fields: [
      f("v", "u8", { min: 1, max: 255 }),
      f("you", "u8", { min: 0, max: 255 }),
      f("room", "u32", { min: 0, max: 0xffffffff }),
      f("tick", "u16", { min: 0, max: 65535 }),
      f("now", "u32", { min: 0, max: 0xffffffff }),
      f("hz", "u8", { min: 1, max: 60 }),
      f("cap", "u8", { min: 1, max: MAX_ROOM }),
      f("flags", "u8", { mask: WELCOME_FLAGS_MASK }),
      f("key", "bytes16"),
      f("people", "array", { maxCount: MAX_ROOM, itemBytes: PERSON_BYTES, itemFields: PERSON_FIELDS })
    ]},
    { op: 0x81, dir: "sc", name: "SNAP", kind: "gameplay", authOnly: false, fixed: false, maxCount: MAX_ROOM, hdrBytes: SNAP_HDR_BYTES, itemBytes: SNAP_ENT_BYTES, maxBytes: SNAP_HDR_BYTES + MAX_ROOM * SNAP_ENT_BYTES, fields: [
      f("tick", "u16", { min: 0, max: 65535 }),
      f("ents", "array", { maxCount: MAX_ROOM, itemBytes: SNAP_ENT_BYTES, itemFields: SNAP_ENT_FIELDS })
    ]},
    { op: 0x82, dir: "sc", name: "S_EMOTE", alias: "EMOTE", kind: "gameplay", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("emote", "u8", { min: 0, max: 12 }),
      f("tick", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x83, dir: "sc", name: "S_STATE", alias: "STATE", kind: "gameplay", authOnly: false, fixed: true, bytes: 6, maxBytes: 6, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("state", "u8", { min: 0, max: 7 }),
      f("detail", "u8", { min: 0, max: 255 }),
      f("tick", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x84, dir: "sc", name: "PONG", kind: "gameplay", authOnly: false, fixed: true, bytes: 7, maxBytes: 7, fields: [
      f("tClient", "u16", { min: 0, max: 65535 }),
      f("serverMs", "u32", { min: 0, max: 0xffffffff })
    ]},
    { op: 0x85, dir: "sc", name: "S_ACT", alias: "ACT", kind: "gameplay", authOnly: false, fixed: true, bytes: 7, maxBytes: 7, fields: [
      f("from", "u8", { min: 0, max: 254 }),
      f("action", "u8", { min: 1, max: 9 }),
      f("target", "u8", { min: 0, max: 255 }),
      f("arg", "u8", { min: 0, max: 255 }),
      f("tick", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x86, dir: "sc", name: "S_CHANGED", alias: "CHANGED", kind: "gameplay", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("what", "u8", { min: 1, max: 5 }),
      f("rev", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x88, dir: "sc", name: "S_THROW", alias: "THROW", kind: "gameplay", authOnly: false, fixed: true, bytes: 8, maxBytes: 8, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("x", "i16", { min: X_CM_MIN, max: X_CM_MAX, unit: "x" }),
      f("z", "i16", { min: Z_CM_MIN, max: Z_CM_MAX, unit: "z" }),
      f("tick", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x89, dir: "sc", name: "JOIN", kind: "roster", authOnly: false, fixed: true, bytes: 24, maxBytes: 24, fields: PERSON_FIELDS },
    { op: 0x8a, dir: "sc", name: "LEAVE", kind: "roster", authOnly: false, fixed: true, bytes: 3, maxBytes: 3, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("why", "u8", { min: 0, max: 3 })
    ]},
    { op: 0x8b, dir: "sc", name: "EVENT", kind: "control", authOnly: false, fixed: true, bytes: 33, maxBytes: 33, fields: [
      f("k", "u8", { min: 1, max: 15 }),
      f("id", "u32", { min: 0, max: 0xffffffff }),
      f("seed", "u32", { min: 0, max: 0xffffffff }),
      f("t0", "u32", { min: 0, max: 0xffffffff }),
      f("dur", "u16", { min: 0, max: 65535 }),
      f("arg", "u8", { min: 0, max: 255 }),
      f("sig", "bytes16")
    ]},
    { op: 0x8c, dir: "sc", name: "S_LOBBY", alias: "LOBBY", kind: "control", authOnly: false, fixed: true, bytes: 11, maxBytes: 11, fields: [
      f("open", "u8", { min: 0, max: 1 }),
      f("mode", "u8", { min: 0, max: 1 }),
      f("startsAt", "u32", { min: 0, max: 0xffffffff }),
      f("slots", "u8[4]")
    ]},
    { op: 0x8d, dir: "sc", name: "BYE", alias: "FULL", kind: "control", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("code", "u16", { min: 0, max: 65535 }),
      f("retryIn", "u16", { min: 0, max: 65535 })
    ]},
    { op: 0x8e, dir: "sc", name: "M_PHASE", kind: "control", authOnly: false, fixed: true, bytes: 19, maxBytes: 19, fields: [
      f("phase", "u8", { min: 0, max: 6 }),
      f("startsAt", "u32", { min: 0, max: 0xffffffff }),
      f("endsAt", "u32", { min: 0, max: 0xffffffff }),
      f("bonusS", "u16", { min: 0, max: 65535 }),
      f("mode", "u8", { min: 0, max: 1 }),
      f("roster", "u8[6]") // each byte: bits 0..5 = slot (0x3f empty), bits 6..7 = side (0..3)
    ]},
    // Match relay S->C (0xA0..0xA6): sender slot prepended to 0x20..0x26 payloads.
    { op: 0xa0, dir: "sc", name: "S_M_STATE", kind: "gameplay", authOnly: false, fixed: true, bytes: 4, maxBytes: 4, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("x", "i8", { min: -128, max: 127 }),
      f("flags", "u8", { min: 0, max: 255 })
    ]},
    { op: 0xa1, dir: "sc", name: "S_M_THROW", kind: "gameplay", authOnly: false, fixed: true, bytes: 9, maxBytes: 9, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("id", "u8", { min: 0, max: 255 }),
      f("t", "u16", { min: 0, max: 65535 }),
      f("fromX", "i8", { min: -128, max: 127 }),
      f("toX", "i8", { min: -128, max: 127 }),
      f("toY", "u8", { min: 0, max: 255 }),
      f("toZFlags", "u8", { min: 0, max: 255 })
    ]},
    { op: 0xa2, dir: "sc", name: "S_M_HIT", kind: "gameplay", authOnly: false, fixed: true, bytes: 6, maxBytes: 6, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("throwId", "u8", { min: 0, max: 255 }),
      f("thrower", "u8", { min: 0, max: 255 }),
      f("what", "u8", { min: 0, max: 3 }),
      f("cell", "u8", { min: 0, max: 255 })
    ]},
    { op: 0xa3, dir: "sc", name: "S_M_BLOCK", kind: "gameplay", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("col", "u8", { min: 0, max: 255 }),
      f("row", "u8", { min: 0, max: 255 }),
      f("hp", "u8", { min: 0, max: 255 })
    ]},
    { op: 0xa4, dir: "sc", name: "S_M_BOT", kind: "gameplay", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("buddy", "u8", { min: 0, max: 255 }),
      f("x", "i8", { min: -128, max: 127 }),
      f("flags", "u8", { min: 0, max: 255 })
    ]},
    { op: 0xa5, dir: "sc", name: "S_M_READY", kind: "gameplay", authOnly: false, fixed: true, bytes: 5, maxBytes: 5, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("phase", "u8", { min: 0, max: 6 }),
      f("a", "u8", { min: 0, max: 255 }),
      f("b", "u8", { min: 0, max: 255 })
    ]},
    { op: 0xa6, dir: "sc", name: "S_M_QPROG", kind: "gameplay", authOnly: false, fixed: true, bytes: 4, maxBytes: 4, fields: [
      f("slot", "u8", { min: 0, max: 254 }),
      f("answered", "u8", { min: 0, max: 255 }),
      f("of", "u8", { min: 0, max: 255 })
    ]}
  ];

  const SCHEMA_BY_OP = Object.create(null);
  const SCHEMA_BY_NAME = Object.create(null);
  SCHEMA_LIST.forEach((s) => {
    const frozen = Object.freeze(Object.assign({}, s, { fields: Object.freeze(s.fields) }));
    SCHEMA_BY_OP[s.op] = frozen;
    SCHEMA_BY_NAME[s.name] = frozen;
  });
  const SCHEMA = Object.freeze(SCHEMA_BY_OP);

  class ProtoError extends Error {
    constructor(message, code) {
      super(message);
      this.name = "ProtoError";
      this.code = code || CLOSE.PROTO_ERROR;
    }
  }

  function fail(msg) {
    throw new ProtoError(msg, CLOSE.PROTO_ERROR);
  }

  function checkInt(name, val, min, max) {
    if (typeof val !== "number" || !Number.isInteger(val) || val < min || val > max) {
      fail("invalid int " + name + ": " + String(val));
    }
    return val;
  }

  function checkMask(name, val, mask) {
    if (typeof val !== "number" || !Number.isInteger(val) || val < 0 || val > 255 || (val & ~mask) !== 0) {
      fail("invalid flags " + name + ": " + String(val));
    }
    return val;
  }

  function checkRangeAllow(name, val, min, max, allow) {
    if (typeof val !== "number" || !Number.isInteger(val)) fail("invalid int " + name);
    if (val === allow) return val;
    if (val < min || val > max) fail("out-of-range " + name + ": " + val);
    return val;
  }

  function toBytes(input, label) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    fail(label + " must be binary");
  }

  function checkFixedBytes(val, len, name) {
    if (val === undefined && name === "resume") return new Uint8Array(len);
    const b = toBytes(val, name);
    if (b.byteLength !== len) fail(name + " must be " + len + " bytes");
    return b;
  }

  function encodeUid12(val) {
    const out = new Uint8Array(12);
    if (typeof val === "string") {
      if (!UID_RE.test(val)) fail("invalid uid");
      for (let i = 0; i < val.length; i++) out[i] = val.charCodeAt(i);
      return out;
    }
    const b = toBytes(val, "uid");
    if (b.byteLength !== 12) fail("uid must be 12 bytes");
    let ended = false;
    for (let i = 0; i < 12; i++) {
      const c = b[i];
      if (c === 0) { ended = true; continue; }
      const ok = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95;
      if (ended || !ok) fail("invalid uid byte");
      out[i] = c;
    }
    if (out[0] === 0) fail("empty uid");
    return out;
  }

  function decodeUid12(view, off) {
    let s = "";
    let ended = false;
    for (let i = 0; i < 12; i++) {
      const c = view.getUint8(off + i);
      if (c === 0) { ended = true; continue; }
      const ok = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95;
      if (ended || !ok) fail("invalid uid byte");
      s += String.fromCharCode(c);
    }
    if (!s.length) fail("empty uid");
    return s;
  }

  // World-unit <-> wire-integer helpers.
  function encodeX(x) {
    if (typeof x !== "number" || !Number.isFinite(x)) fail("invalid x");
    const cm = Math.round(x * 100);
    if (cm < X_CM_MIN || cm > X_CM_MAX) fail("x out of bounds");
    return cm;
  }
  function decodeX(cm) {
    checkInt("x", cm, X_CM_MIN, X_CM_MAX);
    return cm / 100;
  }
  function encodeZ(z) {
    if (typeof z !== "number" || !Number.isFinite(z)) fail("invalid z");
    const cm = Math.round(z * 100);
    if (cm < Z_CM_MIN || cm > Z_CM_MAX) fail("z out of bounds");
    return cm;
  }
  function decodeZ(cm) {
    checkInt("z", cm, Z_CM_MIN, Z_CM_MAX);
    return cm / 100;
  }
  function encodeYaw(rad) {
    if (typeof rad !== "number" || !Number.isFinite(rad)) fail("invalid yaw");
    return (((Math.round(rad * 256 / TAU)) % 256) + 256) % 256;
  }
  function decodeYaw(u8) {
    checkInt("yaw", u8, 0, 255);
    return (u8 / 256) * TAU;
  }
  function encodeSpeed(sp) {
    if (typeof sp !== "number" || !Number.isFinite(sp)) fail("invalid speed");
    const q = Math.round(sp * 10);
    if (q < 0 || q > SPEED_U8_MAX) fail("speed out of bounds");
    return q;
  }
  function decodeSpeed(u8) {
    checkInt("speed", u8, 0, SPEED_U8_MAX);
    return u8 / 10;
  }
  function packToZFlags(toZ, mega) {
    checkInt("toZ", toZ, -64, 63);
    checkInt("mega", mega ? 1 : 0, 0, 1);
    if (typeof mega !== "boolean" && mega !== 0 && mega !== 1) fail("invalid mega flag");
    return (toZ & 0x7f) | (mega ? 0x80 : 0);
  }
  function unpackToZFlags(byte) {
    checkInt("toZFlags", byte, 0, 255);
    const raw = byte & 0x7f;
    return { toZ: raw >= 64 ? raw - 128 : raw, mega: (byte & 0x80) !== 0 ? 1 : 0 };
  }
  function packRosterSlot(slot, side) {
    checkInt("slot", slot, 0, 63);
    checkInt("side", side, 0, 3);
    return (slot & 0x3f) | ((side & 0x03) << 6);
  }
  function unpackRosterSlot(byte) {
    checkInt("rosterByte", byte, 0, 255);
    return { slot: byte & 0x3f, side: (byte >> 6) & 0x03 };
  }

  function resolveOp(opOrName) {
    if (typeof opOrName === "number") {
      if (!Number.isInteger(opOrName) || !SCHEMA_BY_OP[opOrName]) fail("unknown opcode: " + String(opOrName));
      return SCHEMA_BY_OP[opOrName];
    }
    if (typeof opOrName === "string") {
      if (SCHEMA_BY_NAME[opOrName]) return SCHEMA_BY_NAME[opOrName];
      if (opOrName === "FULL") return SCHEMA_BY_OP[0x8d];
    }
    fail("unknown opcode: " + String(opOrName));
  }

  function writePerson(view, off, p, raw) {
    if (!p || typeof p !== "object") fail("person must be object");
    view.setUint8(off, checkInt("slot", p.slot, 0, 254));
    const uid = encodeUid12(p.uid);
    new Uint8Array(view.buffer, view.byteOffset + off + 1, 12).set(uid);
    view.setUint8(off + 13, checkInt("role", p.role ?? 0, 0, 1));
    view.setUint8(off + 14, checkInt("st", p.st ?? 0, 0, 7));
    view.setUint8(off + 15, checkInt("d", p.d ?? 0, 0, 255));
    view.setInt16(off + 16, raw ? checkInt("x", p.x, X_CM_MIN, X_CM_MAX) : encodeX(p.x ?? 0), true);
    view.setInt16(off + 18, raw ? checkInt("z", p.z, Z_CM_MIN, Z_CM_MAX) : encodeZ(p.z ?? 0), true);
    view.setUint8(off + 20, raw ? checkInt("yaw", p.yaw, 0, 255) : encodeYaw(p.yaw ?? 0));
    view.setUint8(off + 21, checkMask("f", p.f ?? 0, MOVE_FLAGS_MASK));
    view.setUint8(off + 22, checkRangeAllow("home", p.home ?? HOME_NONE, 0, 30, HOME_NONE));
  }

  function readPerson(view, off, raw) {
    const slot = checkInt("slot", view.getUint8(off), 0, 254);
    const uid = decodeUid12(view, off + 1);
    const role = checkInt("role", view.getUint8(off + 13), 0, 1);
    const st = checkInt("st", view.getUint8(off + 14), 0, 7);
    const d = view.getUint8(off + 15);
    const xRaw = checkInt("x", view.getInt16(off + 16, true), X_CM_MIN, X_CM_MAX);
    const zRaw = checkInt("z", view.getInt16(off + 18, true), Z_CM_MIN, Z_CM_MAX);
    const yawRaw = view.getUint8(off + 20);
    const fl = checkMask("f", view.getUint8(off + 21), MOVE_FLAGS_MASK);
    const home = checkRangeAllow("home", view.getUint8(off + 22), 0, 30, HOME_NONE);
    return {
      slot, uid, role, st, d,
      x: raw ? xRaw : decodeX(xRaw),
      z: raw ? zRaw : decodeZ(zRaw),
      yaw: raw ? yawRaw : decodeYaw(yawRaw),
      f: fl,
      home
    };
  }

  function encodeImpl(opOrName, msg, raw) {
    const spec = resolveOp(opOrName);
    const m = msg && typeof msg === "object" ? msg : {};
    let buf, view, off;

    switch (spec.op) {
      case 0x00: { // HELLO
        const v = checkInt("v", m.v ?? PROTO_VERSION, 1, 255);
        const sub = checkInt("sub", m.sub ?? 1, 0, 1);
        const vis = checkInt("vis", m.vis ?? 0, 0, 1);
        const resume = checkFixedBytes(m.resume, 16, "resume");
        const ticket = toBytes(m.ticket, "ticket");
        if (ticket.byteLength > TICKET_MAX_HELLO) fail("HELLO ticket too large");
        buf = new Uint8Array(22 + ticket.byteLength);
        view = new DataView(buf.buffer);
        view.setUint8(0, 0x00);
        view.setUint8(1, v);
        view.setUint8(2, sub);
        view.setUint8(3, vis);
        buf.set(resume, 4);
        view.setUint16(20, ticket.byteLength, true);
        buf.set(ticket, 22);
        return buf;
      }
      case 0x09: { // TICKET
        const vis = checkInt("vis", m.vis ?? 0, 0, 1);
        const ticket = toBytes(m.ticket, "ticket");
        if (ticket.byteLength > TICKET_MAX_REFRESH) fail("TICKET too large");
        buf = new Uint8Array(4 + ticket.byteLength);
        view = new DataView(buf.buffer);
        view.setUint8(0, 0x09);
        view.setUint8(1, vis);
        view.setUint16(2, ticket.byteLength, true);
        buf.set(ticket, 4);
        return buf;
      }
      case 0x01: { // MOVE
        buf = new Uint8Array(8); view = new DataView(buf.buffer);
        view.setUint8(0, 0x01);
        view.setInt16(1, raw ? checkInt("x", m.x, X_CM_MIN, X_CM_MAX) : encodeX(m.x), true);
        view.setInt16(3, raw ? checkInt("z", m.z, Z_CM_MIN, Z_CM_MAX) : encodeZ(m.z), true);
        view.setUint8(5, raw ? checkInt("yaw", m.yaw, 0, 255) : encodeYaw(m.yaw));
        view.setUint8(6, checkMask("flags", m.flags ?? 0, MOVE_FLAGS_MASK));
        view.setUint8(7, raw ? checkInt("speed", m.speed, 0, SPEED_U8_MAX) : encodeSpeed(m.speed ?? 0));
        return buf;
      }
      case 0x02: { // EMOTE
        buf = new Uint8Array(2);
        buf[0] = 0x02;
        buf[1] = checkInt("emote", m.emote, 0, 12);
        return buf;
      }
      case 0x03: { // STATE
        buf = new Uint8Array(3);
        buf[0] = 0x03;
        buf[1] = checkInt("state", m.state, 0, 7);
        buf[2] = checkInt("detail", m.detail ?? 0, 0, 255);
        return buf;
      }
      case 0x04: { // PING
        buf = new Uint8Array(3); view = new DataView(buf.buffer);
        view.setUint8(0, 0x04);
        view.setUint16(1, checkInt("tClient", m.tClient, 0, 65535), true);
        return buf;
      }
      case 0x05: { // ACT
        buf = new Uint8Array(4);
        buf[0] = 0x05;
        buf[1] = checkInt("action", m.action, 1, 9);
        buf[2] = checkInt("target", m.target ?? 0, 0, 255);
        buf[3] = checkInt("arg", m.arg ?? 0, 0, 255);
        return buf;
      }
      case 0x06: { // CHANGED
        buf = new Uint8Array(4); view = new DataView(buf.buffer);
        view.setUint8(0, 0x06);
        view.setUint8(1, checkInt("what", m.what, 1, 5));
        view.setUint16(2, checkInt("rev", m.rev ?? 0, 0, 65535), true);
        return buf;
      }
      case 0x07: { // SUB
        buf = new Uint8Array(2);
        buf[0] = 0x07;
        buf[1] = checkInt("on", m.on, 0, 1);
        return buf;
      }
      case 0x08: { // THROW
        buf = new Uint8Array(5); view = new DataView(buf.buffer);
        view.setUint8(0, 0x08);
        view.setInt16(1, raw ? checkInt("x", m.x, X_CM_MIN, X_CM_MAX) : encodeX(m.x), true);
        view.setInt16(3, raw ? checkInt("z", m.z, Z_CM_MIN, Z_CM_MAX) : encodeZ(m.z), true);
        return buf;
      }
      case 0x10: { // LOBBY
        buf = new Uint8Array(2);
        buf[0] = 0x10;
        buf[1] = checkInt("action", m.action, 1, 5);
        return buf;
      }
      case 0x20: { // M_STATE
        buf = new Uint8Array(3); view = new DataView(buf.buffer);
        view.setUint8(0, 0x20);
        view.setInt8(1, checkInt("x", m.x, -128, 127));
        view.setUint8(2, checkInt("flags", m.flags ?? 0, 0, 255));
        return buf;
      }
      case 0x21: { // M_THROW
        buf = new Uint8Array(8); view = new DataView(buf.buffer);
        const packed = m.toZFlags !== undefined
          ? checkInt("toZFlags", m.toZFlags, 0, 255)
          : packToZFlags(m.toZ ?? 0, m.mega ?? 0);
        view.setUint8(0, 0x21);
        view.setUint8(1, checkInt("id", m.id, 0, 255));
        view.setUint16(2, checkInt("t", m.t, 0, 65535), true);
        view.setInt8(4, checkInt("fromX", m.fromX, -128, 127));
        view.setInt8(5, checkInt("toX", m.toX, -128, 127));
        view.setUint8(6, checkInt("toY", m.toY, 0, 255));
        view.setUint8(7, packed);
        return buf;
      }
      case 0x22: { // M_HIT
        buf = new Uint8Array(5);
        buf[0] = 0x22;
        buf[1] = checkInt("throwId", m.throwId, 0, 255);
        buf[2] = checkInt("thrower", m.thrower, 0, 255);
        buf[3] = checkInt("what", m.what, 0, 3);
        buf[4] = checkInt("cell", m.cell ?? 0, 0, 255);
        return buf;
      }
      case 0x23: { // M_BLOCK
        buf = new Uint8Array(4);
        buf[0] = 0x23;
        buf[1] = checkInt("col", m.col, 0, 255);
        buf[2] = checkInt("row", m.row, 0, 255);
        buf[3] = checkInt("hp", m.hp, 0, 255);
        return buf;
      }
      case 0x24: { // M_BOT
        buf = new Uint8Array(4); view = new DataView(buf.buffer);
        view.setUint8(0, 0x24);
        view.setUint8(1, checkInt("buddy", m.buddy, 0, 255));
        view.setInt8(2, checkInt("x", m.x, -128, 127));
        view.setUint8(3, checkInt("flags", m.flags ?? 0, 0, 255));
        return buf;
      }
      case 0x25: { // M_READY
        buf = new Uint8Array(4);
        buf[0] = 0x25;
        buf[1] = checkInt("phase", m.phase, 0, 6);
        buf[2] = checkInt("a", m.a ?? 0, 0, 255);
        buf[3] = checkInt("b", m.b ?? 0, 0, 255);
        return buf;
      }
      case 0x26: { // M_QPROG
        buf = new Uint8Array(3);
        buf[0] = 0x26;
        buf[1] = checkInt("answered", m.answered, 0, 255);
        buf[2] = checkInt("of", m.of, 0, 255);
        return buf;
      }
      case 0x80: { // WELCOME
        const people = Array.isArray(m.people) ? m.people : [];
        if (people.length > MAX_ROOM) fail("WELCOME too many people");
        const key = checkFixedBytes(m.key, 16, "key");
        buf = new Uint8Array(WELCOME_HDR_BYTES + people.length * PERSON_BYTES);
        view = new DataView(buf.buffer);
        view.setUint8(0, 0x80);
        view.setUint8(1, checkInt("v", m.v ?? PROTO_VERSION, 1, 255));
        view.setUint8(2, checkInt("you", m.you, 0, 255));
        view.setUint32(3, checkInt("room", m.room, 0, 0xffffffff), true);
        view.setUint16(7, checkInt("tick", m.tick ?? 0, 0, 65535), true);
        view.setUint32(9, checkInt("now", m.now ?? 0, 0, 0xffffffff), true);
        view.setUint8(13, checkInt("hz", m.hz ?? 10, 1, 60));
        view.setUint8(14, checkInt("cap", m.cap ?? 10, 1, MAX_ROOM));
        view.setUint8(15, checkMask("flags", m.flags ?? 0, WELCOME_FLAGS_MASK));
        buf.set(key, 16);
        view.setUint8(32, people.length);
        off = WELCOME_HDR_BYTES;
        for (let i = 0; i < people.length; i++) {
          writePerson(view, off, people[i], raw);
          off += PERSON_BYTES;
        }
        return buf;
      }
      case 0x81: { // SNAP
        const ents = Array.isArray(m.ents) ? m.ents : [];
        if (ents.length > MAX_ROOM) fail("SNAP too many ents");
        buf = new Uint8Array(SNAP_HDR_BYTES + ents.length * SNAP_ENT_BYTES);
        view = new DataView(buf.buffer);
        view.setUint8(0, 0x81);
        view.setUint16(1, checkInt("tick", m.tick ?? 0, 0, 65535), true);
        view.setUint8(3, ents.length);
        off = SNAP_HDR_BYTES;
        for (let i = 0; i < ents.length; i++) {
          const e = ents[i];
          if (!e || typeof e !== "object") fail("snap ent must be object");
          view.setUint8(off, checkInt("slot", e.slot, 0, 254));
          view.setInt16(off + 1, raw ? checkInt("x", e.x, X_CM_MIN, X_CM_MAX) : encodeX(e.x), true);
          view.setInt16(off + 3, raw ? checkInt("z", e.z, Z_CM_MIN, Z_CM_MAX) : encodeZ(e.z), true);
          view.setUint8(off + 5, raw ? checkInt("yaw", e.yaw, 0, 255) : encodeYaw(e.yaw));
          view.setUint8(off + 6, checkMask("flags", e.flags ?? 0, MOVE_FLAGS_MASK));
          view.setUint8(off + 7, raw ? checkInt("speed", e.speed, 0, SPEED_U8_MAX) : encodeSpeed(e.speed ?? 0));
          off += SNAP_ENT_BYTES;
        }
        return buf;
      }
      case 0x82: { // S_EMOTE
        buf = new Uint8Array(5); view = new DataView(buf.buffer);
        view.setUint8(0, 0x82);
        view.setUint8(1, checkInt("slot", m.slot, 0, 254));
        view.setUint8(2, checkInt("emote", m.emote, 0, 12));
        view.setUint16(3, checkInt("tick", m.tick ?? 0, 0, 65535), true);
        return buf;
      }
      case 0x83: { // S_STATE
        buf = new Uint8Array(6); view = new DataView(buf.buffer);
        view.setUint8(0, 0x83);
        view.setUint8(1, checkInt("slot", m.slot, 0, 254));
        view.setUint8(2, checkInt("state", m.state, 0, 7));
        view.setUint8(3, checkInt("detail", m.detail ?? 0, 0, 255));
        view.setUint16(4, checkInt("tick", m.tick ?? 0, 0, 65535), true);
        return buf;
      }
      case 0x84: { // PONG
        buf = new Uint8Array(7); view = new DataView(buf.buffer);
        view.setUint8(0, 0x84);
        view.setUint16(1, checkInt("tClient", m.tClient, 0, 65535), true);
        view.setUint32(3, checkInt("serverMs", m.serverMs, 0, 0xffffffff), true);
        return buf;
      }
      case 0x85: { // S_ACT
        buf = new Uint8Array(7); view = new DataView(buf.buffer);
        const fromSlot = m.from !== undefined ? m.from : m.slot;
        view.setUint8(0, 0x85);
        view.setUint8(1, checkInt("from", fromSlot, 0, 254));
        view.setUint8(2, checkInt("action", m.action, 1, 9));
        view.setUint8(3, checkInt("target", m.target ?? 0, 0, 255));
        view.setUint8(4, checkInt("arg", m.arg ?? 0, 0, 255));
        view.setUint16(5, checkInt("tick", m.tick ?? 0, 0, 65535), true);
        return buf;
      }
      case 0x86: { // S_CHANGED
        buf = new Uint8Array(5); view = new DataView(buf.buffer);
        view.setUint8(0, 0x86);
        view.setUint8(1, checkInt("slot", m.slot, 0, 254));
        view.setUint8(2, checkInt("what", m.what, 1, 5));
        view.setUint16(3, checkInt("rev", m.rev ?? 0, 0, 65535), true);
        return buf;
      }
      case 0x88: { // S_THROW
        buf = new Uint8Array(8); view = new DataView(buf.buffer);
        view.setUint8(0, 0x88);
        view.setUint8(1, checkInt("slot", m.slot, 0, 254));
        view.setInt16(2, raw ? checkInt("x", m.x, X_CM_MIN, X_CM_MAX) : encodeX(m.x), true);
        view.setInt16(4, raw ? checkInt("z", m.z, Z_CM_MIN, Z_CM_MAX) : encodeZ(m.z), true);
        view.setUint16(6, checkInt("tick", m.tick ?? 0, 0, 65535), true);
        return buf;
      }
      case 0x89: { // JOIN
        buf = new Uint8Array(24); view = new DataView(buf.buffer);
        view.setUint8(0, 0x89);
        writePerson(view, 1, m, raw);
        return buf;
      }
      case 0x8a: { // LEAVE
        buf = new Uint8Array(3);
        buf[0] = 0x8a;
        buf[1] = checkInt("slot", m.slot, 0, 254);
        buf[2] = checkInt("why", m.why, 0, 3);
        return buf;
      }
      case 0x8b: { // EVENT
        const sig = checkFixedBytes(m.sig, 16, "sig");
        buf = new Uint8Array(33); view = new DataView(buf.buffer);
        view.setUint8(0, 0x8b);
        view.setUint8(1, checkInt("k", m.k, 1, 15));
        view.setUint32(2, checkInt("id", m.id, 0, 0xffffffff), true);
        view.setUint32(6, checkInt("seed", m.seed ?? 0, 0, 0xffffffff), true);
        view.setUint32(10, checkInt("t0", m.t0 ?? 0, 0, 0xffffffff), true);
        view.setUint16(14, checkInt("dur", m.dur ?? 0, 0, 65535), true);
        view.setUint8(16, checkInt("arg", m.arg ?? 0, 0, 255));
        buf.set(sig, 17);
        return buf;
      }
      case 0x8c: { // S_LOBBY
        const slots = m.slots;
        if (!Array.isArray(slots) || slots.length !== 4) fail("LOBBY slots must be length 4");
        buf = new Uint8Array(11); view = new DataView(buf.buffer);
        view.setUint8(0, 0x8c);
        view.setUint8(1, checkInt("open", m.open, 0, 1));
        view.setUint8(2, checkInt("mode", m.mode, 0, 1));
        view.setUint32(3, checkInt("startsAt", m.startsAt ?? 0, 0, 0xffffffff), true);
        for (let i = 0; i < 4; i++) view.setUint8(7 + i, checkInt("slots[" + i + "]", slots[i], 0, 255));
        return buf;
      }
      case 0x8d: { // FULL / BYE
        buf = new Uint8Array(5); view = new DataView(buf.buffer);
        view.setUint8(0, 0x8d);
        view.setUint16(1, checkInt("code", m.code, 0, 65535), true);
        view.setUint16(3, checkInt("retryIn", m.retryIn ?? 0, 0, 65535), true);
        return buf;
      }
      case 0x8e: { // M_PHASE
        const roster = m.roster;
        if (!Array.isArray(roster) || roster.length !== 6) fail("M_PHASE roster must be length 6");
        buf = new Uint8Array(19); view = new DataView(buf.buffer);
        view.setUint8(0, 0x8e);
        view.setUint8(1, checkInt("phase", m.phase, 0, 6));
        view.setUint32(2, checkInt("startsAt", m.startsAt ?? 0, 0, 0xffffffff), true);
        view.setUint32(6, checkInt("endsAt", m.endsAt ?? 0, 0, 0xffffffff), true);
        view.setUint16(10, checkInt("bonusS", m.bonusS ?? 0, 0, 65535), true);
        view.setUint8(12, checkInt("mode", m.mode, 0, 1));
        for (let i = 0; i < 6; i++) {
          const item = roster[i];
          const byte = (item && typeof item === "object")
            ? packRosterSlot(item.slot ?? ROSTER_SLOT_EMPTY, item.side ?? 0)
            : checkInt("roster[" + i + "]", item, 0, 255);
          view.setUint8(13 + i, byte);
        }
        return buf;
      }
      case 0xa0: { // S_M_STATE
        buf = new Uint8Array(4); view = new DataView(buf.buffer);
        view.setUint8(0, 0xa0);
        view.setUint8(1, checkInt("slot", m.slot, 0, 254));
        view.setInt8(2, checkInt("x", m.x, -128, 127));
        view.setUint8(3, checkInt("flags", m.flags ?? 0, 0, 255));
        return buf;
      }
      case 0xa1: { // S_M_THROW
        buf = new Uint8Array(9); view = new DataView(buf.buffer);
        const packed = m.toZFlags !== undefined
          ? checkInt("toZFlags", m.toZFlags, 0, 255)
          : packToZFlags(m.toZ ?? 0, m.mega ?? 0);
        view.setUint8(0, 0xa1);
        view.setUint8(1, checkInt("slot", m.slot, 0, 254));
        view.setUint8(2, checkInt("id", m.id, 0, 255));
        view.setUint16(3, checkInt("t", m.t, 0, 65535), true);
        view.setInt8(5, checkInt("fromX", m.fromX, -128, 127));
        view.setInt8(6, checkInt("toX", m.toX, -128, 127));
        view.setUint8(7, checkInt("toY", m.toY, 0, 255));
        view.setUint8(8, packed);
        return buf;
      }
      case 0xa2: { // S_M_HIT
        buf = new Uint8Array(6);
        buf[0] = 0xa2;
        buf[1] = checkInt("slot", m.slot, 0, 254);
        buf[2] = checkInt("throwId", m.throwId, 0, 255);
        buf[3] = checkInt("thrower", m.thrower, 0, 255);
        buf[4] = checkInt("what", m.what, 0, 3);
        buf[5] = checkInt("cell", m.cell ?? 0, 0, 255);
        return buf;
      }
      case 0xa3: { // S_M_BLOCK
        buf = new Uint8Array(5);
        buf[0] = 0xa3;
        buf[1] = checkInt("slot", m.slot, 0, 254);
        buf[2] = checkInt("col", m.col, 0, 255);
        buf[3] = checkInt("row", m.row, 0, 255);
        buf[4] = checkInt("hp", m.hp, 0, 255);
        return buf;
      }
      case 0xa4: { // S_M_BOT
        buf = new Uint8Array(5); view = new DataView(buf.buffer);
        view.setUint8(0, 0xa4);
        view.setUint8(1, checkInt("slot", m.slot, 0, 254));
        view.setUint8(2, checkInt("buddy", m.buddy, 0, 255));
        view.setInt8(3, checkInt("x", m.x, -128, 127));
        view.setUint8(4, checkInt("flags", m.flags ?? 0, 0, 255));
        return buf;
      }
      case 0xa5: { // S_M_READY
        buf = new Uint8Array(5);
        buf[0] = 0xa5;
        buf[1] = checkInt("slot", m.slot, 0, 254);
        buf[2] = checkInt("phase", m.phase, 0, 6);
        buf[3] = checkInt("a", m.a ?? 0, 0, 255);
        buf[4] = checkInt("b", m.b ?? 0, 0, 255);
        return buf;
      }
      case 0xa6: { // S_M_QPROG
        buf = new Uint8Array(4);
        buf[0] = 0xa6;
        buf[1] = checkInt("slot", m.slot, 0, 254);
        buf[2] = checkInt("answered", m.answered, 0, 255);
        buf[3] = checkInt("of", m.of, 0, 255);
        return buf;
      }
      default:
        fail("unhandled opcode: " + spec.op);
    }
  }

  function decodeImpl(input, raw) {
    if (typeof input === "string") fail("text frames forbidden");
    const bytes = toBytes(input, "frame");
    const len = bytes.byteLength;
    if (len < 1) fail("empty frame");
    const op = bytes[0];
    const spec = SCHEMA_BY_OP[op];
    if (!spec) fail("unknown opcode: 0x" + op.toString(16));
    if (spec.fixed && len !== spec.bytes) fail(spec.name + " bad length: " + len);
    if (!spec.fixed && len > spec.maxBytes) fail(spec.name + " exceeds maxBytes: " + len);
    const view = new DataView(bytes.buffer, bytes.byteOffset, len);

    switch (op) {
      case 0x00: { // HELLO
        if (len < 22) fail("HELLO too short");
        const v = checkInt("v", view.getUint8(1), 1, 255);
        const sub = checkInt("sub", view.getUint8(2), 0, 1);
        const vis = checkInt("vis", view.getUint8(3), 0, 1);
        const resume = bytes.slice(4, 20);
        const ticketLen = view.getUint16(20, true);
        if (ticketLen > TICKET_MAX_HELLO || 22 + ticketLen !== len) fail("HELLO bad ticket length");
        const ticket = bytes.slice(22, 22 + ticketLen);
        return { op, name: "HELLO", dir: "cs", v, sub, vis, resume, ticket };
      }
      case 0x09: { // TICKET
        if (len < 4) fail("TICKET too short");
        const vis = checkInt("vis", view.getUint8(1), 0, 1);
        const ticketLen = view.getUint16(2, true);
        if (ticketLen > TICKET_MAX_REFRESH || 4 + ticketLen !== len) fail("TICKET bad ticket length");
        const ticket = bytes.slice(4, 4 + ticketLen);
        return { op, name: "TICKET", dir: "cs", vis, ticket };
      }
      case 0x01: { // MOVE
        const xRaw = checkInt("x", view.getInt16(1, true), X_CM_MIN, X_CM_MAX);
        const zRaw = checkInt("z", view.getInt16(3, true), Z_CM_MIN, Z_CM_MAX);
        const yawRaw = view.getUint8(5);
        const flags = checkMask("flags", view.getUint8(6), MOVE_FLAGS_MASK);
        const spRaw = checkInt("speed", view.getUint8(7), 0, SPEED_U8_MAX);
        return {
          op, name: "MOVE", dir: "cs",
          x: raw ? xRaw : decodeX(xRaw),
          z: raw ? zRaw : decodeZ(zRaw),
          yaw: raw ? yawRaw : decodeYaw(yawRaw),
          flags,
          speed: raw ? spRaw : decodeSpeed(spRaw)
        };
      }
      case 0x02:
        return { op, name: "EMOTE", dir: "cs", emote: checkInt("emote", view.getUint8(1), 0, 12) };
      case 0x03:
        return { op, name: "STATE", dir: "cs", state: checkInt("state", view.getUint8(1), 0, 7), detail: view.getUint8(2) };
      case 0x04:
        return { op, name: "PING", dir: "cs", tClient: view.getUint16(1, true) };
      case 0x05:
        return { op, name: "ACT", dir: "cs", action: checkInt("action", view.getUint8(1), 1, 9), target: view.getUint8(2), arg: view.getUint8(3) };
      case 0x06:
        return { op, name: "CHANGED", dir: "cs", what: checkInt("what", view.getUint8(1), 1, 5), rev: view.getUint16(2, true) };
      case 0x07:
        return { op, name: "SUB", dir: "cs", on: checkInt("on", view.getUint8(1), 0, 1) };
      case 0x08: {
        const xRaw = checkInt("x", view.getInt16(1, true), X_CM_MIN, X_CM_MAX);
        const zRaw = checkInt("z", view.getInt16(3, true), Z_CM_MIN, Z_CM_MAX);
        return { op, name: "THROW", dir: "cs", x: raw ? xRaw : decodeX(xRaw), z: raw ? zRaw : decodeZ(zRaw) };
      }
      case 0x10:
        return { op, name: "LOBBY", dir: "cs", action: checkInt("action", view.getUint8(1), 1, 5) };
      case 0x20:
        return { op, name: "M_STATE", dir: "cs", x: view.getInt8(1), flags: view.getUint8(2) };
      case 0x21: {
        const toZFlags = view.getUint8(7);
        const tz = unpackToZFlags(toZFlags);
        return {
          op, name: "M_THROW", dir: "cs",
          id: view.getUint8(1), t: view.getUint16(2, true),
          fromX: view.getInt8(4), toX: view.getInt8(5), toY: view.getUint8(6),
          toZFlags, toZ: tz.toZ, mega: tz.mega
        };
      }
      case 0x22:
        return {
          op, name: "M_HIT", dir: "cs",
          throwId: view.getUint8(1), thrower: view.getUint8(2),
          what: checkInt("what", view.getUint8(3), 0, 3), cell: view.getUint8(4)
        };
      case 0x23:
        return { op, name: "M_BLOCK", dir: "cs", col: view.getUint8(1), row: view.getUint8(2), hp: view.getUint8(3) };
      case 0x24:
        return { op, name: "M_BOT", dir: "cs", buddy: view.getUint8(1), x: view.getInt8(2), flags: view.getUint8(3) };
      case 0x25:
        return { op, name: "M_READY", dir: "cs", phase: checkInt("phase", view.getUint8(1), 0, 6), a: view.getUint8(2), b: view.getUint8(3) };
      case 0x26:
        return { op, name: "M_QPROG", dir: "cs", answered: view.getUint8(1), of: view.getUint8(2) };
      case 0x80: { // WELCOME
        if (len < WELCOME_HDR_BYTES) fail("WELCOME too short");
        const v = checkInt("v", view.getUint8(1), 1, 255);
        const you = view.getUint8(2);
        const room = view.getUint32(3, true);
        const tick = view.getUint16(7, true);
        const now = view.getUint32(9, true);
        const hz = checkInt("hz", view.getUint8(13), 1, 60);
        const cap = checkInt("cap", view.getUint8(14), 1, MAX_ROOM);
        const flags = checkMask("flags", view.getUint8(15), WELCOME_FLAGS_MASK);
        const key = bytes.slice(16, 32);
        const count = checkInt("count", view.getUint8(32), 0, MAX_ROOM);
        if (WELCOME_HDR_BYTES + count * PERSON_BYTES !== len) fail("WELCOME bad people length");
        const people = new Array(count);
        let off = WELCOME_HDR_BYTES;
        for (let i = 0; i < count; i++) {
          people[i] = readPerson(view, off, raw);
          off += PERSON_BYTES;
        }
        return { op, name: "WELCOME", dir: "sc", v, you, room, tick, now, hz, cap, flags, key, people };
      }
      case 0x81: { // SNAP
        if (len < SNAP_HDR_BYTES) fail("SNAP too short");
        const tick = view.getUint16(1, true);
        const count = checkInt("count", view.getUint8(3), 0, MAX_ROOM);
        if (SNAP_HDR_BYTES + count * SNAP_ENT_BYTES !== len) fail("SNAP bad ent length");
        const ents = new Array(count);
        let off = SNAP_HDR_BYTES;
        for (let i = 0; i < count; i++) {
          const slot = checkInt("slot", view.getUint8(off), 0, 254);
          const xRaw = checkInt("x", view.getInt16(off + 1, true), X_CM_MIN, X_CM_MAX);
          const zRaw = checkInt("z", view.getInt16(off + 3, true), Z_CM_MIN, Z_CM_MAX);
          const yawRaw = view.getUint8(off + 5);
          const flags = checkMask("flags", view.getUint8(off + 6), MOVE_FLAGS_MASK);
          const spRaw = checkInt("speed", view.getUint8(off + 7), 0, SPEED_U8_MAX);
          ents[i] = {
            slot,
            x: raw ? xRaw : decodeX(xRaw),
            z: raw ? zRaw : decodeZ(zRaw),
            yaw: raw ? yawRaw : decodeYaw(yawRaw),
            flags,
            speed: raw ? spRaw : decodeSpeed(spRaw)
          };
          off += SNAP_ENT_BYTES;
        }
        return { op, name: "SNAP", dir: "sc", tick, ents };
      }
      case 0x82:
        return { op, name: "S_EMOTE", dir: "sc", slot: checkInt("slot", view.getUint8(1), 0, 254), emote: checkInt("emote", view.getUint8(2), 0, 12), tick: view.getUint16(3, true) };
      case 0x83:
        return { op, name: "S_STATE", dir: "sc", slot: checkInt("slot", view.getUint8(1), 0, 254), state: checkInt("state", view.getUint8(2), 0, 7), detail: view.getUint8(3), tick: view.getUint16(4, true) };
      case 0x84:
        return { op, name: "PONG", dir: "sc", tClient: view.getUint16(1, true), serverMs: view.getUint32(3, true) };
      case 0x85:
        return { op, name: "S_ACT", dir: "sc", from: checkInt("from", view.getUint8(1), 0, 254), action: checkInt("action", view.getUint8(2), 1, 9), target: view.getUint8(3), arg: view.getUint8(4), tick: view.getUint16(5, true) };
      case 0x86:
        return { op, name: "S_CHANGED", dir: "sc", slot: checkInt("slot", view.getUint8(1), 0, 254), what: checkInt("what", view.getUint8(2), 1, 5), rev: view.getUint16(3, true) };
      case 0x88: {
        const slot = checkInt("slot", view.getUint8(1), 0, 254);
        const xRaw = checkInt("x", view.getInt16(2, true), X_CM_MIN, X_CM_MAX);
        const zRaw = checkInt("z", view.getInt16(4, true), Z_CM_MIN, Z_CM_MAX);
        return { op, name: "S_THROW", dir: "sc", slot, x: raw ? xRaw : decodeX(xRaw), z: raw ? zRaw : decodeZ(zRaw), tick: view.getUint16(6, true) };
      }
      case 0x89: {
        const p = readPerson(view, 1, raw);
        return Object.assign({ op, name: "JOIN", dir: "sc" }, p);
      }
      case 0x8a:
        return { op, name: "LEAVE", dir: "sc", slot: checkInt("slot", view.getUint8(1), 0, 254), why: checkInt("why", view.getUint8(2), 0, 3) };
      case 0x8b:
        return {
          op, name: "EVENT", dir: "sc",
          k: checkInt("k", view.getUint8(1), 1, 15),
          id: view.getUint32(2, true),
          seed: view.getUint32(6, true),
          t0: view.getUint32(10, true),
          dur: view.getUint16(14, true),
          arg: view.getUint8(16),
          sig: bytes.slice(17, 33)
        };
      case 0x8c:
        return {
          op, name: "S_LOBBY", dir: "sc",
          open: checkInt("open", view.getUint8(1), 0, 1),
          mode: checkInt("mode", view.getUint8(2), 0, 1),
          startsAt: view.getUint32(3, true),
          slots: [view.getUint8(7), view.getUint8(8), view.getUint8(9), view.getUint8(10)]
        };
      case 0x8d:
        return { op, name: "BYE", dir: "sc", code: view.getUint16(1, true), retryIn: view.getUint16(3, true) };
      case 0x8e: {
        const roster = new Array(6);
        for (let i = 0; i < 6; i++) roster[i] = unpackRosterSlot(view.getUint8(13 + i));
        return {
          op, name: "M_PHASE", dir: "sc",
          phase: checkInt("phase", view.getUint8(1), 0, 6),
          startsAt: view.getUint32(2, true),
          endsAt: view.getUint32(6, true),
          bonusS: view.getUint16(10, true),
          mode: checkInt("mode", view.getUint8(12), 0, 1),
          roster
        };
      }
      case 0xa0:
        return { op, name: "S_M_STATE", dir: "sc", slot: checkInt("slot", view.getUint8(1), 0, 254), x: view.getInt8(2), flags: view.getUint8(3) };
      case 0xa1: {
        const toZFlags = view.getUint8(8);
        const tz = unpackToZFlags(toZFlags);
        return {
          op, name: "S_M_THROW", dir: "sc",
          slot: checkInt("slot", view.getUint8(1), 0, 254),
          id: view.getUint8(2), t: view.getUint16(3, true),
          fromX: view.getInt8(5), toX: view.getInt8(6), toY: view.getUint8(7),
          toZFlags, toZ: tz.toZ, mega: tz.mega
        };
      }
      case 0xa2:
        return {
          op, name: "S_M_HIT", dir: "sc",
          slot: checkInt("slot", view.getUint8(1), 0, 254),
          throwId: view.getUint8(2), thrower: view.getUint8(3),
          what: checkInt("what", view.getUint8(4), 0, 3), cell: view.getUint8(5)
        };
      case 0xa3:
        return {
          op, name: "S_M_BLOCK", dir: "sc",
          slot: checkInt("slot", view.getUint8(1), 0, 254),
          col: view.getUint8(2), row: view.getUint8(3), hp: view.getUint8(4)
        };
      case 0xa4:
        return {
          op, name: "S_M_BOT", dir: "sc",
          slot: checkInt("slot", view.getUint8(1), 0, 254),
          buddy: view.getUint8(2), x: view.getInt8(3), flags: view.getUint8(4)
        };
      case 0xa5:
        return {
          op, name: "S_M_READY", dir: "sc",
          slot: checkInt("slot", view.getUint8(1), 0, 254),
          phase: checkInt("phase", view.getUint8(2), 0, 6), a: view.getUint8(3), b: view.getUint8(4)
        };
      case 0xa6:
        return {
          op, name: "S_M_QPROG", dir: "sc",
          slot: checkInt("slot", view.getUint8(1), 0, 254),
          answered: view.getUint8(2), of: view.getUint8(3)
        };
      default:
        fail("unhandled opcode: 0x" + op.toString(16));
    }
  }

  function encode(opOrName, msg) { return encodeImpl(opOrName, msg, false); }
  function decode(buf) { return decodeImpl(buf, false); }
  function encodeRaw(opOrName, msg) { return encodeImpl(opOrName, msg, true); }
  function decodeRaw(buf) { return decodeImpl(buf, true); }

  function safeDecode(buf, raw) {
    try { return { ok: true, msg: decodeImpl(buf, !!raw) }; }
    catch (e) { return { ok: false, error: e && e.message ? e.message : "proto_error", code: (e && e.code) || CLOSE.PROTO_ERROR }; }
  }

  // Length-prefixed binary batching for POST /poll (zero JSON/text overhead).
  function encodeBatch(frames) {
    if (!Array.isArray(frames)) fail("frames must be array");
    let total = 0;
    const norm = new Array(frames.length);
    for (let i = 0; i < frames.length; i++) {
      const b = toBytes(frames[i], "batch frame");
      if (b.byteLength < 1 || b.byteLength > MAX_AUTH_BYTES) fail("batch frame size out of bounds");
      norm[i] = b;
      total += 2 + b.byteLength;
    }
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    let off = 0;
    for (let i = 0; i < norm.length; i++) {
      view.setUint16(off, norm[i].byteLength, true);
      out.set(norm[i], off + 2);
      off += 2 + norm[i].byteLength;
    }
    return out;
  }

  function decodeBatch(input) {
    if (typeof input === "string") fail("text batch forbidden");
    const bytes = toBytes(input, "batch");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = [];
    let off = 0;
    while (off < bytes.byteLength) {
      if (off + 2 > bytes.byteLength) fail("truncated batch header");
      const n = view.getUint16(off, true);
      off += 2;
      if (n < 1 || n > MAX_ROOM * PERSON_BYTES + WELCOME_HDR_BYTES || off + n > bytes.byteLength) fail("invalid batch frame len");
      out.push(bytes.slice(off, off + n));
      off += n;
    }
    return out;
  }

  const INT_TYPES = new Set(["u8", "i8", "u16", "i16", "u32"]);
  const FIXED_BYTE_TYPES = new Set(["bytes16", "u8[4]", "u8[6]"]);
  const FORBIDDEN_TYPE_RE = /string|text|utf|json|char|chat|msg/i;

  function fieldSize(fld) {
    if (fld.type === "u8" || fld.type === "i8") return 1;
    if (fld.type === "u16" || fld.type === "i16") return 2;
    if (fld.type === "u32") return 4;
    if (fld.type === "uid12") return 12;
    if (fld.type === "bytes16") return 16;
    if (fld.type === "u8[4]") return 4;
    if (fld.type === "u8[6]") return 6;
    return -1;
  }

  /** Walk SCHEMA and assert zero text/string/chat fields, <=8B gameplay C->S, and fixed-size non-auth frames. */
  function selfCheckSchema() {
    const errors = [];
    const seenOps = new Set();
    for (let i = 0; i < SCHEMA_LIST.length; i++) {
      const s = SCHEMA_LIST[i];
      if (seenOps.has(s.op)) errors.push("duplicate op 0x" + s.op.toString(16));
      seenOps.add(s.op);

      if (s.dir === "cs" && !s.authOnly) {
        if (s.kind !== "gameplay") errors.push(s.name + " unexpected non-auth C->S kind");
        if (!s.fixed) errors.push(s.name + " gameplay C->S must be fixed length");
        if (s.maxBytes > MAX_GAMEPLAY_CS_BYTES || s.bytes > MAX_GAMEPLAY_CS_BYTES) {
          errors.push(s.name + " exceeds " + MAX_GAMEPLAY_CS_BYTES + "B gameplay C->S limit");
        }
      }
      if (s.dir === "cs" && s.authOnly && s.maxBytes > MAX_AUTH_BYTES) {
        errors.push(s.name + " exceeds " + MAX_AUTH_BYTES + "B auth limit");
      }

      let sum = 1;
      for (let j = 0; j < s.fields.length; j++) {
        const fld = s.fields[j];
        if (FORBIDDEN_TYPE_RE.test(fld.type) || FORBIDDEN_TYPE_RE.test(fld.name)) {
          errors.push(s.name + "." + fld.name + " forbidden text-like field");
        }
        if (fld.type === "uid12" && s.kind !== "roster") {
          errors.push(s.name + "." + fld.name + " uid12 allowed only in roster frames");
        }
        if (fld.type === "bytes" && !s.authOnly) {
          errors.push(s.name + "." + fld.name + " variable bytes allowed only in auth frames");
        }
        if (s.kind === "gameplay" && fld.type !== "array" && !INT_TYPES.has(fld.type)) {
          errors.push(s.name + "." + fld.name + " gameplay field must be integer");
        }
        if (fld.type === "array") {
          if (s.fixed) errors.push(s.name + "." + fld.name + " array inside fixed frame");
          let itemSum = 0;
          for (let k = 0; k < fld.itemFields.length; k++) {
            const sf = fld.itemFields[k];
            if (FORBIDDEN_TYPE_RE.test(sf.type) || FORBIDDEN_TYPE_RE.test(sf.name)) {
              errors.push(s.name + "." + fld.name + "." + sf.name + " forbidden text-like field");
            }
            if (sf.type === "uid12" && s.kind !== "roster") {
              errors.push(s.name + "." + fld.name + "." + sf.name + " uid12 allowed only in roster frames");
            }
            if (s.kind === "gameplay" && !INT_TYPES.has(sf.type)) {
              errors.push(s.name + "." + fld.name + "." + sf.name + " gameplay item must be integer");
            }
            itemSum += fieldSize(sf);
          }
          if (itemSum !== fld.itemBytes) {
            errors.push(s.name + "." + fld.name + " itemBytes mismatch: " + itemSum + " vs " + fld.itemBytes);
          }
          sum += 1; // count u8
        } else if (fld.type === "bytes") {
          sum += 2; // length u16
        } else if (INT_TYPES.has(fld.type) || fld.type === "uid12" || FIXED_BYTE_TYPES.has(fld.type)) {
          sum += fieldSize(fld);
        } else {
          errors.push(s.name + "." + fld.name + " unknown type " + fld.type);
        }
      }
      if (s.fixed && sum !== s.bytes) {
        errors.push(s.name + " byte total mismatch: " + sum + " vs " + s.bytes);
      }
      if (!s.fixed && s.hdrBytes !== undefined && sum !== s.hdrBytes) {
        errors.push(s.name + " hdrBytes mismatch: " + sum + " vs " + s.hdrBytes);
      }
    }
    return { ok: errors.length === 0, errors, count: SCHEMA_LIST.length };
  }

  function assertNoTextSchema() {
    const res = selfCheckSchema();
    if (!res.ok) fail("schema self-check failed: " + res.errors.join("; "));
    return res;
  }

  // Canonical 27-byte HMAC-SHA256 input for 0x8B EVENT (shared with relay, street_events.js, and PHP TicketSigner).
  function buildEventSigPayload(ev) {
    if (!ev || typeof ev !== "object") fail("event must be object");
    const out = new Uint8Array(EVENT_SIG_PAYLOAD_BYTES);
    const view = new DataView(out.buffer);
    for (let i = 0; i < 7; i++) out[i] = EVENT_SIG_PREFIX.charCodeAt(i);
    view.setUint32(7, (Number(ev.nid) || 0) >>> 0, true);
    view.setUint8(11, checkInt("k", ev.k, 1, 15));
    view.setUint32(12, (Number(ev.id) || 0) >>> 0, true);
    view.setUint32(16, (Number(ev.seed) || 0) >>> 0, true);
    view.setUint32(20, (Number(ev.t0) || 0) >>> 0, true);
    view.setUint16(24, checkInt("dur", ev.dur ?? 0, 0, 65535), true);
    view.setUint8(26, checkInt("arg", ev.arg ?? 0, 0, 255));
    return out;
  }

  const NetProto = Object.freeze({
    PROTO_VERSION, MAX_ROOM, MAX_ROOM_HARD: MAX_ROOM, MAX_AUTH_BYTES, MAX_GAMEPLAY_CS_BYTES, MAX_GAMEPLAY_FRAME_BYTES,
    X_MIN, X_MAX, Z_MIN, Z_MAX, X_CM_MIN, X_CM_MAX, Z_CM_MIN, Z_CM_MAX,
    SPEED_MAX, SPEED_U8_MAX, HOME_NONE, SLOT_EMPTY, ROSTER_SLOT_EMPTY,
    MOVE_FLAGS, MOVE_FLAGS_MASK, WELCOME_FLAGS, WELCOME_FLAGS_MASK,
    VIS, ROLE, STATE, ACT, CHANGED, LOBBY_ACT, LOBBY_MODE, MATCH_MODE, LEAVE_WHY,
    MATCH_HIT_WHAT, MATCH_PHASE, EVENT_KIND, EVENT_OP, EVENT_FRAME_BYTES,
    EVENT_SIG_PREFIX, EVENT_SIG_PAYLOAD_BYTES, CLOSE, OP, OP_C2S, OP_S2C,
    PERSON_BYTES, SNAP_ENT_BYTES, WELCOME_HDR_BYTES, SNAP_HDR_BYTES,
    SCHEMA, SCHEMA_LIST: Object.freeze(SCHEMA_LIST),
    ProtoError,
    encode, decode, encodeRaw, decodeRaw, safeDecode,
    encodeClientFrame: encode, decodeServerFrame: decode,
    encodeBatch, decodeBatch,
    buildEventSigPayload,
    encodeX, decodeX, encodeZ, decodeZ, encodeYaw, decodeYaw, encodeSpeed, decodeSpeed,
    encodeUid12, decodeUid12, packToZFlags, unpackToZFlags, packRosterSlot, unpackRosterSlot,
    selfCheckSchema, assertNoTextSchema
  });

  if (typeof window !== "undefined" && window) {
    window.SD = window.SD || {};
    window.SD.NetProto = NetProto;
  } else if (root && root.window === root) {
    root.SD = root.SD || {};
    root.SD.NetProto = NetProto;
  }
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = NetProto;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
