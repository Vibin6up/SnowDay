/* Snow Day net: Snowball Arena multiplayer session driver (SD.Session).
   Classic script on window.SD (IIFE, "use strict", no bundler/modules); also module.exports for Node.
   Drives Snowball Arena over an injected SD.Live transport:
     - Outbound: 0x10 LOBBY, 0x20..0x26 M_*
     - Inbound:  0x8C S_LOBBY, 0x8E M_PHASE, relayed 0x20..0x26 M_*
   Invariants:
     - Server clock skew sync: phaseEndsAtMs = serverEndMs + localSkewMs (median-smoothed offset)
     - Thrower owns ballistic arc (g=14); defender owns hit detection (3 hits in 6s -> 4s shield)
     - Silent lifecycle: 1.5s duck grace, 5s snow-buddy fill, 60s seat hold, solo fallback on drop
     - Optional SD.WaitGame mounted during lobby wait / early question-break finish (closes <=100 ms)
     - Zero coins awarded (PHP is sole authority), zero win/lose strings, zero chat or free text */
(function (root) {
  "use strict";

  var OP = Object.freeze({
    LOBBY: 0x10,
    M_STATE: 0x20,
    M_THROW: 0x21,
    M_HIT: 0x22,
    M_BLOCK: 0x23,
    M_BOT: 0x24,
    M_READY: 0x25,
    M_QPROG: 0x26,
    S_LOBBY: 0x8c,
    M_PHASE: 0x8e,
    S_M_STATE: 0xa0,
    S_M_THROW: 0xa1,
    S_M_HIT: 0xa2,
    S_M_BLOCK: 0xa3,
    S_M_BOT: 0xa4,
    S_M_READY: 0xa5,
    S_M_QPROG: 0xa6
  });

  var LOBBY_ACT = Object.freeze({
    JOIN: 1,
    READY: 2,
    LEAVE: 3,
    SOLO: 4,
    COOP: 5
  });

  var LOBBY_MODE = Object.freeze({ TOSS: 0, COOP: 1 });

  var MATCH_PHASE = Object.freeze({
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

  var PHASE_NAMES = Object.freeze([
    "lobby",
    "build",
    "round1",
    "break",
    "bonus",
    "end",
    "done"
  ]);

  var MATCH_HIT_WHAT = Object.freeze({
    KID: 0,
    WALL: 1,
    DECOY: 2,
    BUDDY: 3
  });

  var STATE_FLAGS = Object.freeze({
    DUCK: 1 << 0,
    SHIELD: 1 << 1,
    PACK: 1 << 2,
    SNOWY: 1 << 3,
    READY: 1 << 4,
    BUDDY: 1 << 5
  });

  var CONST = Object.freeze({
    GRAV: 14,
    CLOCK_SAMPLES: 5,
    HIT_WINDOW_MS: 6000,
    HITS_FOR_SHIELD: 3,
    SHIELD_DUR_MS: 4000,
    DUCK_GRACE_MS: 1500,
    BUDDY_FILL_MS: 5000,
    SEAT_HOLD_MS: 60000,
    MAX_WAIT_CLOSE_MS: 100,
    SLOT_EMPTY: 0xff,
    ROSTER_SLOT_EMPTY: 0x3f,
    MAX_SEATS: 6,
    X_SCALE: 10,
    Y_SCALE: 20,
    Z_SCALE: 10,
    ARC_TTL_MS: 3000
  });

  var FRIENDLY_FALLBACK_NOTICE = "Playing with Snow Buddies!";

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function clampInt(v, lo, hi) {
    var n = Math.round(Number(v) || 0);
    return n < lo ? lo : n > hi ? hi : n;
  }

  function median(list) {
    if (!list || !list.length) return 0;
    var s = list.slice().sort(function (a, b) { return a - b; });
    var mid = s.length >> 1;
    return (s.length & 1) ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;
  }

  function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    return null;
  }

  function packToZFlags(toZ, mega) {
    var z = clampInt(toZ, -64, 63);
    return (z & 0x7f) | (mega ? 0x80 : 0);
  }

  function unpackToZFlags(byte) {
    var raw = byte & 0x7f;
    return {
      toZ: raw >= 64 ? raw - 128 : raw,
      mega: (byte & 0x80) !== 0 ? 1 : 0
    };
  }

  function packRosterSlot(slot, side) {
    return (clampInt(slot, 0, 63) & 0x3f) | ((clampInt(side, 0, 3) & 0x03) << 6);
  }

  function unpackRosterSlot(byte) {
    return {
      slot: byte & 0x3f,
      side: (byte >> 6) & 0x03
    };
  }

  function checkU8(v) {
    return clampInt(v, 0, 255);
  }

  function checkI8(v) {
    return clampInt(v, -128, 127);
  }

  function checkU16(v) {
    return clampInt(v, 0, 65535);
  }

  function checkU32(v) {
    var n = Math.floor(Number(v) || 0);
    return n < 0 ? 0 : n > 0xffffffff ? 0xffffffff : n;
  }

  // Exact binary codec matching js/net/proto.js for the 10 Arena opcodes.
  // Used automatically when SD.NetProto is not loaded; delegates to SD.NetProto when present.
  function createFallbackCodec() {
    function encode(opOrName, msg) {
      var m = msg || {};
      var op = typeof opOrName === "number" ? opOrName : OP[opOrName];
      var buf, view, i;
      switch (op) {
        case OP.LOBBY:
          buf = new Uint8Array(2);
          buf[0] = OP.LOBBY;
          buf[1] = clampInt(m.action, 1, 5);
          return buf;
        case OP.M_STATE:
          buf = new Uint8Array(3);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.M_STATE);
          view.setInt8(1, checkI8(m.x));
          view.setUint8(2, checkU8(m.flags));
          return buf;
        case OP.M_THROW:
          buf = new Uint8Array(8);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.M_THROW);
          view.setUint8(1, checkU8(m.id));
          view.setUint16(2, checkU16(m.t), true);
          view.setInt8(4, checkI8(m.fromX));
          view.setInt8(5, checkI8(m.toX));
          view.setUint8(6, checkU8(m.toY));
          view.setUint8(7, m.toZFlags !== undefined ? checkU8(m.toZFlags) : packToZFlags(m.toZ, m.mega));
          return buf;
        case OP.M_HIT:
          buf = new Uint8Array(5);
          buf[0] = OP.M_HIT;
          buf[1] = checkU8(m.throwId);
          buf[2] = checkU8(m.thrower);
          buf[3] = clampInt(m.what, 0, 3);
          buf[4] = checkU8(m.cell);
          return buf;
        case OP.M_BLOCK:
          buf = new Uint8Array(4);
          buf[0] = OP.M_BLOCK;
          buf[1] = checkU8(m.col);
          buf[2] = checkU8(m.row);
          buf[3] = checkU8(m.hp);
          return buf;
        case OP.M_BOT:
          buf = new Uint8Array(4);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.M_BOT);
          view.setUint8(1, checkU8(m.buddy));
          view.setInt8(2, checkI8(m.x));
          view.setUint8(3, checkU8(m.flags));
          return buf;
        case OP.M_READY:
          buf = new Uint8Array(4);
          buf[0] = OP.M_READY;
          buf[1] = clampInt(m.phase, 0, 6);
          buf[2] = checkU8(m.a);
          buf[3] = checkU8(m.b);
          return buf;
        case OP.M_QPROG:
          buf = new Uint8Array(3);
          buf[0] = OP.M_QPROG;
          buf[1] = checkU8(m.answered);
          buf[2] = checkU8(m.of);
          return buf;
        case OP.S_LOBBY:
          buf = new Uint8Array(11);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.S_LOBBY);
          view.setUint8(1, m.open ? 1 : 0);
          view.setUint8(2, m.mode ? 1 : 0);
          view.setUint32(3, checkU32(m.startsAt), true);
          for (i = 0; i < 4; i++) {
            view.setUint8(7 + i, Array.isArray(m.slots) ? checkU8(m.slots[i]) : CONST.SLOT_EMPTY);
          }
          return buf;
        case OP.M_PHASE:
          buf = new Uint8Array(19);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.M_PHASE);
          view.setUint8(1, clampInt(m.phase, 0, 6));
          view.setUint32(2, checkU32(m.startsAt), true);
          view.setUint32(6, checkU32(m.endsAt), true);
          view.setUint16(10, checkU16(m.bonusS), true);
          view.setUint8(12, m.mode ? 1 : 0);
          for (i = 0; i < 6; i++) {
            var item = Array.isArray(m.roster) ? m.roster[i] : CONST.ROSTER_SLOT_EMPTY;
            var byte = (item && typeof item === "object")
              ? packRosterSlot(item.slot != null ? item.slot : CONST.ROSTER_SLOT_EMPTY, item.side || 0)
              : checkU8(item);
            view.setUint8(13 + i, byte);
          }
          return buf;
        case OP.S_M_STATE:
          buf = new Uint8Array(4);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.S_M_STATE);
          view.setUint8(1, checkU8(m.slot));
          view.setInt8(2, checkI8(m.x));
          view.setUint8(3, checkU8(m.flags));
          return buf;
        case OP.S_M_THROW:
          buf = new Uint8Array(9);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.S_M_THROW);
          view.setUint8(1, checkU8(m.slot));
          view.setUint8(2, checkU8(m.id));
          view.setUint16(3, checkU16(m.t), true);
          view.setInt8(5, checkI8(m.fromX));
          view.setInt8(6, checkI8(m.toX));
          view.setUint8(7, checkU8(m.toY));
          view.setUint8(8, m.toZFlags !== undefined ? checkU8(m.toZFlags) : packToZFlags(m.toZ, m.mega));
          return buf;
        case OP.S_M_HIT:
          buf = new Uint8Array(6);
          buf[0] = OP.S_M_HIT;
          buf[1] = checkU8(m.slot);
          buf[2] = checkU8(m.throwId);
          buf[3] = checkU8(m.thrower);
          buf[4] = clampInt(m.what, 0, 3);
          buf[5] = checkU8(m.cell);
          return buf;
        case OP.S_M_BLOCK:
          buf = new Uint8Array(5);
          buf[0] = OP.S_M_BLOCK;
          buf[1] = checkU8(m.slot);
          buf[2] = checkU8(m.col);
          buf[3] = checkU8(m.row);
          buf[4] = checkU8(m.hp);
          return buf;
        case OP.S_M_BOT:
          buf = new Uint8Array(5);
          view = new DataView(buf.buffer);
          view.setUint8(0, OP.S_M_BOT);
          view.setUint8(1, checkU8(m.slot));
          view.setUint8(2, checkU8(m.buddy));
          view.setInt8(3, checkI8(m.x));
          view.setUint8(4, checkU8(m.flags));
          return buf;
        case OP.S_M_READY:
          buf = new Uint8Array(5);
          buf[0] = OP.S_M_READY;
          buf[1] = checkU8(m.slot);
          buf[2] = clampInt(m.phase, 0, 6);
          buf[3] = checkU8(m.a);
          buf[4] = checkU8(m.b);
          return buf;
        case OP.S_M_QPROG:
          buf = new Uint8Array(4);
          buf[0] = OP.S_M_QPROG;
          buf[1] = checkU8(m.slot);
          buf[2] = checkU8(m.answered);
          buf[3] = checkU8(m.of);
          return buf;
        default:
          return null;
      }
    }

    function decode(input) {
      if (typeof input === "string") return null;
      var bytes = toBytes(input);
      if (!bytes || bytes.byteLength < 1) return null;
      var len = bytes.byteLength;
      var op = bytes[0];
      var view = new DataView(bytes.buffer, bytes.byteOffset, len);
      var i;
      switch (op) {
        case OP.LOBBY:
          if (len !== 2 || bytes[1] < 1 || bytes[1] > 5) return null;
          return { op: op, name: "LOBBY", action: bytes[1] };
        case OP.M_STATE:
          if (len !== 3) return null;
          return { op: op, name: "M_STATE", x: view.getInt8(1), flags: view.getUint8(2) };
        case OP.M_THROW:
          if (len !== 8) return null;
          var tzf = view.getUint8(7);
          var tz = unpackToZFlags(tzf);
          return {
            op: op, name: "M_THROW",
            id: view.getUint8(1), t: view.getUint16(2, true),
            fromX: view.getInt8(4), toX: view.getInt8(5), toY: view.getUint8(6),
            toZFlags: tzf, toZ: tz.toZ, mega: tz.mega
          };
        case OP.M_HIT:
          if (len !== 5 || bytes[3] > 3) return null;
          return { op: op, name: "M_HIT", throwId: bytes[1], thrower: bytes[2], what: bytes[3], cell: bytes[4] };
        case OP.M_BLOCK:
          if (len !== 4) return null;
          return { op: op, name: "M_BLOCK", col: bytes[1], row: bytes[2], hp: bytes[3] };
        case OP.M_BOT:
          if (len !== 4) return null;
          return { op: op, name: "M_BOT", buddy: bytes[1], x: view.getInt8(2), flags: bytes[3] };
        case OP.M_READY:
          if (len !== 4 || bytes[1] > 6) return null;
          return { op: op, name: "M_READY", phase: bytes[1], a: bytes[2], b: bytes[3] };
        case OP.M_QPROG:
          if (len !== 3) return null;
          return { op: op, name: "M_QPROG", answered: bytes[1], of: bytes[2] };
        case OP.S_LOBBY:
          if (len !== 11 || bytes[1] > 1 || bytes[2] > 1) return null;
          return {
            op: op, name: "S_LOBBY",
            open: bytes[1], mode: bytes[2], startsAt: view.getUint32(3, true),
            slots: [bytes[7], bytes[8], bytes[9], bytes[10]]
          };
        case OP.M_PHASE:
          if (len !== 19 || bytes[1] > 6 || bytes[12] > 1) return null;
          var roster = new Array(6);
          for (i = 0; i < 6; i++) roster[i] = unpackRosterSlot(bytes[13 + i]);
          return {
            op: op, name: "M_PHASE",
            phase: bytes[1],
            startsAt: view.getUint32(2, true),
            endsAt: view.getUint32(6, true),
            bonusS: view.getUint16(10, true),
            mode: bytes[12],
            roster: roster
          };
        case OP.S_M_STATE:
          if (len !== 4) return null;
          return { op: op, name: "S_M_STATE", slot: bytes[1], x: view.getInt8(2), flags: bytes[3] };
        case OP.S_M_THROW:
          if (len !== 9) return null;
          var stzf = view.getUint8(8);
          var stz = unpackToZFlags(stzf);
          return {
            op: op, name: "S_M_THROW",
            slot: bytes[1], id: bytes[2], t: view.getUint16(3, true),
            fromX: view.getInt8(5), toX: view.getInt8(6), toY: bytes[7],
            toZFlags: stzf, toZ: stz.toZ, mega: stz.mega
          };
        case OP.S_M_HIT:
          if (len !== 6 || bytes[4] > 3) return null;
          return { op: op, name: "S_M_HIT", slot: bytes[1], throwId: bytes[2], thrower: bytes[3], what: bytes[4], cell: bytes[5] };
        case OP.S_M_BLOCK:
          if (len !== 5) return null;
          return { op: op, name: "S_M_BLOCK", slot: bytes[1], col: bytes[2], row: bytes[3], hp: bytes[4] };
        case OP.S_M_BOT:
          if (len !== 5) return null;
          return { op: op, name: "S_M_BOT", slot: bytes[1], buddy: bytes[2], x: view.getInt8(3), flags: bytes[4] };
        case OP.S_M_READY:
          if (len !== 5 || bytes[2] > 6) return null;
          return { op: op, name: "S_M_READY", slot: bytes[1], phase: bytes[2], a: bytes[3], b: bytes[4] };
        case OP.S_M_QPROG:
          if (len !== 4) return null;
          return { op: op, name: "S_M_QPROG", slot: bytes[1], answered: bytes[2], of: bytes[3] };
        default:
          return null;
      }
    }

    return Object.freeze({ encode: encode, decode: decode });
  }

  var fallbackCodec = createFallbackCodec();

  function resolveCodec(opts) {
    var p = (opts && opts.proto) || (root && root.SD && root.SD.NetProto) || null;
    if (p && typeof p.encode === "function" && typeof p.decode === "function") {
      return {
        encode: function (opOrName, msg) {
          try {
            var name = typeof opOrName === "string" ? opOrName : opNameFromCode(opOrName);
            return p.encode(name, msg);
          } catch (e) {
            return null;
          }
        },
        decode: function (bytes) {
          try {
            return p.decode(bytes);
          } catch (e) {
            return null;
          }
        }
      };
    }
    return fallbackCodec;
  }

  function opNameFromCode(op) {
    switch (op) {
      case OP.LOBBY: return "LOBBY";
      case OP.M_STATE: return "M_STATE";
      case OP.M_THROW: return "M_THROW";
      case OP.M_HIT: return "M_HIT";
      case OP.M_BLOCK: return "M_BLOCK";
      case OP.M_BOT: return "M_BOT";
      case OP.M_READY: return "M_READY";
      case OP.M_QPROG: return "M_QPROG";
      case OP.S_LOBBY: return "S_LOBBY";
      case OP.M_PHASE: return "M_PHASE";
      case OP.S_M_STATE: return "S_M_STATE";
      case OP.S_M_THROW: return "S_M_THROW";
      case OP.S_M_HIT: return "S_M_HIT";
      case OP.S_M_BLOCK: return "S_M_BLOCK";
      case OP.S_M_BOT: return "S_M_BOT";
      case OP.S_M_READY: return "S_M_READY";
      case OP.S_M_QPROG: return "S_M_QPROG";
      default: return "";
    }
  }

  function defaultNow() {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }
    return Date.now();
  }

  function defaultReduceMotion(opts) {
    if (opts && opts.reduceMotion != null) return !!opts.reduceMotion;
    if (root && root.SD && root.SD.Engine && root.SD.Engine.reduceMotion) return true;
    try {
      if (typeof window !== "undefined" && window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function getPhaseName(phase) {
    return PHASE_NAMES[phase] || "lobby";
  }

  function makeBallisticArc(spec, startMs) {
    var x0 = Number(spec.x0 != null ? spec.x0 : spec.fromX) || 0;
    var y0 = Number(spec.y0 != null ? spec.y0 : 1.5) || 0;
    var z0 = Number(spec.z0 != null ? spec.z0 : 4.6) || 0;
    var tx = Number(spec.tx != null ? spec.tx : spec.toX) || 0;
    var ty = Number(spec.ty != null ? spec.ty : spec.toY) || 0;
    var tz = Number(spec.tz != null ? spec.tz : spec.toZ) || 0;
    var dist = Math.hypot(tx - x0, tz - z0);
    var flightT = spec.flightT > 0 ? Number(spec.flightT) : clamp(0.36 + dist * 0.03, 0.42, 0.75);
    return {
      id: checkU8(spec.id),
      owner: checkU8(spec.owner),
      mega: !!spec.mega,
      x0: x0, y0: y0, z0: z0,
      tx: tx, ty: ty, tz: tz,
      flightT: flightT,
      vx: (tx - x0) / flightT,
      vy: (ty - y0 + 0.5 * CONST.GRAV * flightT * flightT) / flightT,
      vz: (tz - z0) / flightT,
      startMs: startMs,
      expiresAtMs: startMs + CONST.ARC_TTL_MS,
      resolved: false
    };
  }

  function sampleArc(arc, nowMs) {
    if (!arc) return null;
    var t = Math.max(0, (nowMs - arc.startMs) / 1000);
    return {
      t: t,
      x: arc.x0 + arc.vx * t,
      y: arc.y0 + arc.vy * t - 0.5 * CONST.GRAV * t * t,
      z: arc.z0 + arc.vz * t,
      done: t >= arc.flightT
    };
  }

  function encodeThrowPayload(input, id, tMs) {
    var raw = !!input.raw;
    var fromX = raw ? checkI8(input.fromX) : checkI8((input.fromX != null ? input.fromX : input.x0 || 0) * CONST.X_SCALE);
    var toX = raw ? checkI8(input.toX) : checkI8((input.toX != null ? input.toX : input.tx || 0) * CONST.X_SCALE);
    var toY = raw ? checkU8(input.toY) : checkU8((input.toY != null ? input.toY : input.ty || 0) * CONST.Y_SCALE);
    var toZ = raw ? clampInt(input.toZ, -64, 63) : clampInt((input.toZ != null ? input.toZ : input.tz || 0) * CONST.Z_SCALE, -64, 63);
    var mega = input.mega ? 1 : 0;
    return {
      id: checkU8(id),
      t: checkU16(tMs & 0xffff),
      fromX: fromX,
      toX: toX,
      toY: toY,
      toZ: toZ,
      mega: mega,
      toZFlags: packToZFlags(toZ, mega)
    };
  }

  function decodeThrowWorld(msg) {
    return {
      id: msg.id,
      t: msg.t,
      fromX: msg.fromX / CONST.X_SCALE,
      toX: msg.toX / CONST.X_SCALE,
      toY: msg.toY / CONST.Y_SCALE,
      toZ: msg.toZ / CONST.Z_SCALE,
      mega: !!msg.mega
    };
  }

  /** Create a Snowball Arena multiplayer session bound to an injected SD.Live transport. */
  function createSession(opts) {
    var o = opts || {};
    var live = o.live || o.transport || null;
    var codec = resolveCodec(o);
    var nowFn = typeof o.now === "function" ? o.now : defaultNow;
    var maxClockSamples = Math.max(1, clampInt(o.clockSamples || CONST.CLOCK_SAMPLES, 1, 15));
    var waitGameRef = o.waitGame !== undefined ? o.waitGame : (root && root.SD && root.SD.WaitGame) || null;
    var waitContainer = o.waitContainer || null;
    var calmMode = !!o.calmMode;
    var seed = (o.seed != null ? o.seed : 4646) >>> 0;
    var reduceMotion = defaultReduceMotion(o);

    var selfSlot = o.selfSlot != null
      ? clampInt(o.selfSlot, 0, 254)
      : (live && typeof live.getSelfSlot === "function" && live.getSelfSlot() != null ? clampInt(live.getSelfSlot(), 0, 254) : 0);

    var localSkewMs = 0;
    var skewSamples = [];
    var pendingPings = new Map();

    var lobby = { open: 0, mode: LOBBY_MODE.COOP, startsAt: 0, startsAtMs: 0, slots: [CONST.SLOT_EMPTY, CONST.SLOT_EMPTY, CONST.SLOT_EMPTY, CONST.SLOT_EMPTY] };
    var phase = MATCH_PHASE.LOBBY;
    var mode = calmMode ? "coop" : (o.mode === "versus" ? "versus" : "coop");
    var serverStartsAt = 0;
    var serverEndsAt = 0;
    var phaseStartsAtMs = 0;
    var phaseEndsAtMs = 0;
    var bonusS = 0;
    var roster = [];
    var seats = new Map(); // slot -> seat lifecycle record

    var soloFallback = false;
    var fallbackNotice = "";
    var destroyed = false;

    var localX = 0;
    var localFlags = 0;
    var nextThrowId = 0;
    var hitTimesMs = [];
    var shieldUntilMs = 0;
    var shieldWasActive = false;
    var seenHits = new Set();
    var activeArcs = new Map(); // `${owner}:${id}` -> arc

    var waitHandle = null;
    var waitReason = "";
    var lastWaitCloseMs = -1;
    var waitMountCount = 0;
    var waitUnmountCount = 0;
    var qBreakDone = false;

    var listeners = {
      lobby: [],
      phase: [],
      clock: [],
      throw: [],
      hit: [],
      block: [],
      bot: [],
      ready: [],
      qprog: [],
      state: [],
      shield: [],
      shieldBlock: [],
      seatUpdate: [],
      fallback: [],
      waitGame: []
    };

    var unsubs = [];

    function emit(kind, payload) {
      var list = listeners[kind];
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        try { list[i](payload); } catch (e) { /* isolate listener */ }
      }
    }

    function sendBinary(opName, msg) {
      if (destroyed || !live) return false;
      // Typed SD.Live shortcut for LOBBY (0x10).
      if (opName === "LOBBY" && typeof live.sendLobby === "function") {
        try { return live.sendLobby(msg.action) !== false; } catch (e) { return false; }
      }
      // Optional typed match helper if transport exposes one.
      if (typeof live.sendMatch === "function") {
        try { return live.sendMatch(opName, msg) !== false; } catch (e) { return false; }
      }
      var frame = codec.encode(opName, msg);
      if (!frame) return false;
      if (typeof live.sendFrame === "function") {
        try { return live.sendFrame(frame) !== false; } catch (e) { return false; }
      }
      if (typeof live.sendRaw === "function") {
        try { return live.sendRaw(frame) !== false; } catch (e) { return false; }
      }
      if (typeof live.send === "function") {
        try { return live.send(frame) !== false; } catch (e) { return false; }
      }
      return false;
    }

    function recomputePhaseClocks() {
      phaseStartsAtMs = serverStartsAt > 0 ? serverStartsAt + localSkewMs : 0;
      phaseEndsAtMs = serverEndsAt > 0 ? serverEndsAt + localSkewMs : 0;
      lobby.startsAtMs = lobby.startsAt > 0 ? lobby.startsAt + localSkewMs : 0;
    }

    function pushSkewSample(sampleSkewMs) {
      if (typeof sampleSkewMs !== "number" || !isFinite(sampleSkewMs)) return localSkewMs;
      skewSamples.push(sampleSkewMs);
      while (skewSamples.length > maxClockSamples) skewSamples.shift();
      localSkewMs = median(skewSamples);
      recomputePhaseClocks();
      emit("clock", {
        localSkewMs: localSkewMs,
        samples: skewSamples.length,
        phaseStartsAtMs: phaseStartsAtMs,
        phaseEndsAtMs: phaseEndsAtMs
      });
      return localSkewMs;
    }

    /** Record a server clock sample: localSkew = (sent + rtt/2) - serverMs. */
    function recordClockSample(serverMs, sentLocalMs, recvLocalMs) {
      var sMs = Number(serverMs);
      var sent = Number(sentLocalMs);
      var recv = recvLocalMs != null ? Number(recvLocalMs) : nowFn();
      if (!isFinite(sMs) || !isFinite(sent) || !isFinite(recv)) return localSkewMs;
      var rtt = Math.max(0, recv - sent);
      var skew = (sent + rtt * 0.5) - sMs;
      return pushSkewSample(skew);
    }

    /** Seed skew from SD.Live.getClockOffsetMs() (which stores serverMs - localMs). */
    function seedFromTransportClock() {
      if (!live || typeof live.getClockOffsetMs !== "function") return localSkewMs;
      var offset = Number(live.getClockOffsetMs());
      if (isFinite(offset) && offset !== 0) {
        return pushSkewSample(-offset);
      }
      return localSkewMs;
    }

    function registerPing(tClient, sentLocalMs) {
      pendingPings.set(checkU16(tClient), sentLocalMs != null ? Number(sentLocalMs) : nowFn());
    }

    function syncFromPong(tClient, serverMs, recvLocalMs) {
      var key = checkU16(tClient);
      var sent = pendingPings.get(key);
      if (sent !== undefined) {
        pendingPings.delete(key);
        return recordClockSample(serverMs, sent, recvLocalMs != null ? recvLocalMs : nowFn());
      }
      var recv = recvLocalMs != null ? Number(recvLocalMs) : nowFn();
      return pushSkewSample(recv - Number(serverMs));
    }

    function toLocalMs(serverMs) {
      var n = Number(serverMs) || 0;
      return n > 0 ? n + localSkewMs : 0;
    }

    function remainingSec(atMs) {
      if (phaseEndsAtMs <= 0) return 0;
      var t = atMs != null ? Number(atMs) : nowFn();
      return Math.max(0, (phaseEndsAtMs - t) / 1000);
    }

    function isTransportSoloOnly() {
      if (!live) return false;
      var tr = typeof live.getTransport === "function" ? String(live.getTransport() || "") : "";
      var md = typeof live.getMode === "function" ? String(live.getMode() || "") : "";
      return tr === "poll" || tr === "ghost" || md === "saved" || md === "solo";
    }

    function ensureSeat(slot, seatIndex, side, nowMs) {
      var key = checkU8(slot);
      var rec = seats.get(key);
      if (!rec) {
        rec = {
          slot: key,
          seatIndex: seatIndex != null ? seatIndex : seats.size,
          side: side != null ? side : 0,
          isSelf: key === selfSlot,
          present: true,
          status: "active", // active | duck_grace | ducking | buddy | buddy_open
          disconnectedAtMs: 0,
          heldUntilMs: 0,
          duckGraceActive: false,
          ducking: false,
          buddyActive: false,
          seatHeld: true,
          lastSeenMs: nowMs,
          x: 0,
          flags: 0
        };
        seats.set(key, rec);
      } else {
        if (seatIndex != null) rec.seatIndex = seatIndex;
        if (side != null) rec.side = side;
        rec.isSelf = key === selfSlot;
      }
      return rec;
    }

    function applySeatRoster(nextRoster, nowMs) {
      var seen = new Set();
      for (var i = 0; i < nextRoster.length; i++) {
        var r = nextRoster[i];
        if (!r || r.slot === CONST.ROSTER_SLOT_EMPTY || r.slot === CONST.SLOT_EMPTY) continue;
        seen.add(r.slot);
        ensureSeat(r.slot, i, r.side, nowMs);
      }
      return seen;
    }

    function markSeatAbsent(slot, atMs) {
      var now = atMs != null ? Number(atMs) : nowFn();
      var key = checkU8(slot);
      if (key === selfSlot) return null;
      var rec = ensureSeat(key, undefined, undefined, now);
      if (!rec.present && rec.disconnectedAtMs > 0) return rec;
      rec.present = false;
      rec.disconnectedAtMs = now;
      rec.heldUntilMs = now + CONST.SEAT_HOLD_MS;
      rec.duckGraceActive = true;
      rec.ducking = true;
      rec.buddyActive = false;
      rec.seatHeld = true;
      rec.status = "duck_grace";
      emit("seatUpdate", {
        slot: rec.slot,
        seatIndex: rec.seatIndex,
        status: rec.status,
        heldUntilMs: rec.heldUntilMs,
        buddyActive: false,
        duckGraceActive: true
      });
      return rec;
    }

    function markSeatPresent(slot, atMs) {
      var now = atMs != null ? Number(atMs) : nowFn();
      var key = checkU8(slot);
      var rec = ensureSeat(key, undefined, undefined, now);
      var wasAway = !rec.present || rec.buddyActive || rec.duckGraceActive;
      var withinHold = rec.heldUntilMs === 0 || now <= rec.heldUntilMs;
      if (wasAway && !withinHold && !rec.isSelf) {
        // Hold expired; buddy remains ready for the seat unless caller explicitly reseats.
        return rec;
      }
      rec.present = true;
      rec.disconnectedAtMs = 0;
      rec.heldUntilMs = 0;
      rec.duckGraceActive = false;
      rec.ducking = false;
      rec.buddyActive = false;
      rec.seatHeld = true;
      rec.status = "active";
      rec.lastSeenMs = now;
      if (wasAway) {
        emit("seatUpdate", {
          slot: rec.slot,
          seatIndex: rec.seatIndex,
          status: "rejoined",
          heldUntilMs: 0,
          buddyActive: false,
          duckGraceActive: false
        });
      }
      return rec;
    }

    function triggerSoloFallback(reason, atMs) {
      var now = atMs != null ? Number(atMs) : nowFn();
      var changed = !soloFallback;
      soloFallback = true;
      fallbackNotice = FRIENDLY_FALLBACK_NOTICE;
      var buddyCount = 0;
      seats.forEach(function (rec) {
        if (rec.isSelf) return;
        if (!rec.buddyActive) {
          rec.present = false;
          rec.duckGraceActive = false;
          rec.ducking = false;
          rec.buddyActive = true;
          rec.status = "buddy";
          if (!rec.disconnectedAtMs) rec.disconnectedAtMs = now;
          if (!rec.heldUntilMs) rec.heldUntilMs = now + CONST.SEAT_HOLD_MS;
          emit("seatUpdate", {
            slot: rec.slot,
            seatIndex: rec.seatIndex,
            status: "buddy",
            heldUntilMs: rec.heldUntilMs,
            buddyActive: true,
            duckGraceActive: false
          });
        }
        buddyCount++;
      });
      if (changed) {
        emit("fallback", {
          solo: true,
          reason: reason || "buddies",
          buddyCount: buddyCount,
          notice: fallbackNotice
        });
      }
      return { solo: true, buddyCount: buddyCount, notice: fallbackNotice };
    }

    function isDesignatedBotHost() {
      var minActive = selfSlot;
      seats.forEach(function (rec) {
        if (rec.present && rec.slot < minActive) minActive = rec.slot;
      });
      return selfSlot <= minActive;
    }

    function sendBot(buddy, x, flags) {
      var payload = {
        buddy: checkU8(buddy),
        x: checkI8(x),
        flags: checkU8(flags)
      };
      emit("bot", payload);
      return sendBinary("M_BOT", payload);
    }

    function mountWaitGame(mountOpts) {
      var mo = mountOpts || {};
      var wg = mo.waitGame || waitGameRef;
      var el = mo.container || waitContainer;
      if (waitHandle || !wg || typeof wg.mount !== "function" || !el) return false;
      waitReason = mo.reason || "lobby";
      waitMountCount++;
      waitHandle = wg.mount(el, {
        seed: mo.seed != null ? mo.seed : seed,
        mode: mo.mode === "dodge" ? "dodge" : "catch",
        calm: calmMode || !!mo.calm,
        reduceMotion: mo.reduceMotion != null ? !!mo.reduceMotion : reduceMotion
      });
      emit("waitGame", { mounted: true, reason: waitReason });
      return true;
    }

    function unmountWaitGame(reason) {
      if (!waitHandle) return false;
      var t0 = nowFn();
      var handle = waitHandle;
      waitHandle = null;
      var prevReason = waitReason;
      waitReason = "";
      waitUnmountCount++;
      try {
        if (typeof handle.stop === "function") handle.stop();
      } catch (e) { /* keep teardown non-fatal */ }
      lastWaitCloseMs = Math.max(0, nowFn() - t0);
      emit("waitGame", {
        mounted: false,
        reason: reason || prevReason,
        closeMs: lastWaitCloseMs
      });
      return true;
    }

    function isShielded(atMs) {
      var now = atMs != null ? Number(atMs) : nowFn();
      return now < shieldUntilMs;
    }

    function computeSelfFlags(extraFlags, atMs) {
      var fl = checkU8(extraFlags != null ? extraFlags : localFlags);
      if (isShielded(atMs)) fl |= STATE_FLAGS.SHIELD;
      else fl &= ~STATE_FLAGS.SHIELD;
      return fl;
    }

    function sendState(x, flags, raw) {
      var now = nowFn();
      localX = Number(x) || 0;
      localFlags = checkU8(flags != null ? flags : localFlags);
      var wireX = raw ? checkI8(localX) : checkI8(localX * CONST.X_SCALE);
      var wireFlags = computeSelfFlags(localFlags, now);
      return sendBinary("M_STATE", { x: wireX, flags: wireFlags });
    }

    function sendLobby(action) {
      var code = typeof action === "number" ? clampInt(action, 1, 5) : LOBBY_ACT[String(action || "").toUpperCase()];
      if (!code) return false;
      return sendBinary("LOBBY", { action: code });
    }

    function sendThrow(throwOpts) {
      var to = throwOpts || {};
      var now = nowFn();
      var id = to.id != null ? checkU8(to.id) : (nextThrowId = (nextThrowId + 1) & 0xff);
      var wire = encodeThrowPayload(to, id, Math.floor(now));
      var world = decodeThrowWorld(wire);
      var arc = makeBallisticArc({
        id: id,
        owner: selfSlot,
        x0: to.x0 != null ? to.x0 : world.fromX,
        y0: to.y0 != null ? to.y0 : 1.5,
        z0: to.z0 != null ? to.z0 : 4.6,
        tx: to.tx != null ? to.tx : world.toX,
        ty: to.ty != null ? to.ty : world.toY,
        tz: to.tz != null ? to.tz : world.toZ,
        flightT: to.flightT,
        mega: !!wire.mega
      }, now);
      activeArcs.set(selfSlot + ":" + id, arc);
      emit("throw", { own: true, owner: selfSlot, arc: arc, wire: wire });
      sendBinary("M_THROW", wire);
      return arc;
    }

    /** Defender-owns-hit: only the defender decides if a hit lands on self.
        3 accepted hits within 6 s triggers a 4 s invulnerability shield. */
    function registerSelfHit(hitOpts) {
      var ho = hitOpts || {};
      var now = ho.nowMs != null ? Number(ho.nowMs) : nowFn();
      var throwId = checkU8(ho.throwId);
      var thrower = checkU8(ho.thrower);
      var what = clampInt(ho.what != null ? ho.what : MATCH_HIT_WHAT.KID, 0, 3);
      var cell = checkU8(ho.cell);
      var dedupKey = thrower + ":" + throwId;

      if (seenHits.has(dedupKey)) {
        return { accepted: false, duplicate: true, shielded: isShielded(now), shieldActivated: false, shieldUntilMs: shieldUntilMs, recentHits: hitTimesMs.length };
      }

      // Prune timestamps outside the rolling 6s window.
      while (hitTimesMs.length && (now - hitTimesMs[0]) > CONST.HIT_WINDOW_MS) {
        hitTimesMs.shift();
      }

      if (isShielded(now)) {
        seenHits.add(dedupKey);
        emit("shieldBlock", { throwId: throwId, thrower: thrower, shieldUntilMs: shieldUntilMs });
        return {
          accepted: false,
          duplicate: false,
          shielded: true,
          shieldActivated: false,
          shieldUntilMs: shieldUntilMs,
          recentHits: hitTimesMs.length
        };
      }

      seenHits.add(dedupKey);
      hitTimesMs.push(now);
      sendBinary("M_HIT", { throwId: throwId, thrower: thrower, what: what, cell: cell });

      var shieldActivated = false;
      if (hitTimesMs.length >= CONST.HITS_FOR_SHIELD) {
        shieldUntilMs = now + CONST.SHIELD_DUR_MS;
        shieldWasActive = true;
        shieldActivated = true;
        hitTimesMs.length = 0;
        emit("shield", { active: true, untilMs: shieldUntilMs, durationMs: CONST.SHIELD_DUR_MS });
        sendState(localX, localFlags | STATE_FLAGS.SHIELD, false);
      }

      var result = {
        accepted: true,
        duplicate: false,
        shielded: false,
        shieldActivated: shieldActivated,
        shieldUntilMs: shieldUntilMs,
        recentHits: shieldActivated ? CONST.HITS_FOR_SHIELD : hitTimesMs.length,
        throwId: throwId,
        thrower: thrower,
        what: what,
        cell: cell
      };
      emit("hit", Object.assign({ own: true }, result));
      return result;
    }

    function sendBlock(col, row, hp) {
      var payload = { col: checkU8(col), row: checkU8(row), hp: checkU8(hp) };
      emit("block", Object.assign({ own: true }, payload));
      return sendBinary("M_BLOCK", payload);
    }

    function sendReady(phaseId, a, b) {
      var payload = {
        phase: clampInt(phaseId != null ? phaseId : phase, 0, 6),
        a: checkU8(a),
        b: checkU8(b)
      };
      emit("ready", Object.assign({ own: true }, payload));
      return sendBinary("M_READY", payload);
    }

    function sendQProg(answered, of) {
      var payload = { answered: checkU8(answered), of: checkU8(of) };
      emit("qprog", Object.assign({ own: true }, payload));
      return sendBinary("M_QPROG", payload);
    }

    function markQuestionBreakDone(answered, of) {
      qBreakDone = true;
      var total = of != null ? of : answered;
      sendQProg(answered != null ? answered : total, total);
      if (phase === MATCH_PHASE.BREAK) {
        mountWaitGame({ reason: "break_wait", mode: "catch" });
      }
      return true;
    }

    function handleLobby(msg, atMs) {
      if (!msg || typeof msg !== "object") return false;
      var now = atMs != null ? Number(atMs) : nowFn();
      lobby.open = msg.open ? 1 : 0;
      lobby.mode = msg.mode ? LOBBY_MODE.COOP : LOBBY_MODE.TOSS;
      lobby.startsAt = checkU32(msg.startsAt);
      lobby.startsAtMs = lobby.startsAt > 0 ? lobby.startsAt + localSkewMs : 0;
      if (Array.isArray(msg.slots)) {
        lobby.slots = [
          checkU8(msg.slots[0]),
          checkU8(msg.slots[1]),
          checkU8(msg.slots[2]),
          checkU8(msg.slots[3])
        ];
        for (var i = 0; i < 4; i++) {
          if (lobby.slots[i] !== CONST.SLOT_EMPTY) {
            ensureSeat(lobby.slots[i], i, 0, now);
          }
        }
      }
      mode = calmMode || lobby.mode === LOBBY_MODE.COOP ? "coop" : "versus";
      if (lobby.open && phase === MATCH_PHASE.LOBBY) {
        mountWaitGame({ reason: "lobby", mode: "catch" });
      } else if (!lobby.open && phase === MATCH_PHASE.LOBBY && waitReason === "lobby") {
        unmountWaitGame("lobby_closed");
      }
      emit("lobby", Object.assign({}, lobby, { slots: lobby.slots.slice(), resolvedMode: mode }));
      return true;
    }

    function handlePhase(msg, atMs) {
      if (!msg || typeof msg !== "object") return false;
      var now = atMs != null ? Number(atMs) : nowFn();
      var nextPhase = clampInt(msg.phase, 0, 6);
      var prevPhase = phase;
      phase = nextPhase;
      serverStartsAt = checkU32(msg.startsAt);
      serverEndsAt = checkU32(msg.endsAt);
      bonusS = checkU16(msg.bonusS);
      recomputePhaseClocks();

      var requestedMode = msg.mode ? "coop" : "versus";
      mode = calmMode ? "coop" : requestedMode;

      if (Array.isArray(msg.roster)) {
        roster = msg.roster.map(function (item) {
          if (item && typeof item === "object") {
            return { slot: clampInt(item.slot, 0, 63), side: clampInt(item.side, 0, 3) };
          }
          return unpackRosterSlot(checkU8(item));
        });
        applySeatRoster(roster, now);
      }

      if (nextPhase !== MATCH_PHASE.BREAK) {
        qBreakDone = false;
      }

      // Close WaitGame synchronously (<< 100 ms) on any transition out of lobby/break wait.
      if (nextPhase === MATCH_PHASE.LOBBY) {
        mountWaitGame({ reason: "lobby", mode: "catch" });
      } else if (nextPhase === MATCH_PHASE.BREAK) {
        if (qBreakDone) mountWaitGame({ reason: "break_wait", mode: "catch" });
        else unmountWaitGame("break_start");
      } else {
        unmountWaitGame("phase_" + getPhaseName(nextPhase));
      }

      if (nextPhase === MATCH_PHASE.BUILD || nextPhase === MATCH_PHASE.ROUND1 || nextPhase === MATCH_PHASE.END || nextPhase === MATCH_PHASE.DONE) {
        seenHits.clear();
        activeArcs.clear();
      }

      emit("phase", {
        prevPhase: prevPhase,
        phase: phase,
        phaseName: getPhaseName(phase),
        mode: mode,
        startsAt: serverStartsAt,
        endsAt: serverEndsAt,
        phaseStartsAtMs: phaseStartsAtMs,
        phaseEndsAtMs: phaseEndsAtMs,
        bonusS: bonusS,
        roster: roster.slice(),
        lastWaitCloseMs: lastWaitCloseMs
      });
      return true;
    }

    function handlePeerMessage(msg, fromSlot, atMs) {
      if (!msg || typeof msg !== "object") return false;
      var now = atMs != null ? Number(atMs) : nowFn();
      var sender = fromSlot != null ? checkU8(fromSlot) : (msg.slot != null ? checkU8(msg.slot) : CONST.SLOT_EMPTY);

      switch (msg.op) {
        case OP.S_LOBBY:
          return handleLobby(msg, now);
        case OP.M_PHASE:
          return handlePhase(msg, now);
        case OP.M_STATE:
        case OP.S_M_STATE:
          if (sender !== CONST.SLOT_EMPTY && sender !== selfSlot) {
            var seat = ensureSeat(sender, undefined, undefined, now);
            seat.x = msg.x / CONST.X_SCALE;
            seat.flags = msg.flags;
            seat.lastSeenMs = now;
            if (!seat.present) markSeatPresent(sender, now);
          }
          emit("state", { slot: sender, x: msg.x / CONST.X_SCALE, flags: msg.flags });
          return true;
        case OP.M_THROW:
        case OP.S_M_THROW: {
          // Thrower owns arc; never apply a self-hit directly from an incoming throw packet.
          if (sender === selfSlot) return false;
          var w = decodeThrowWorld(msg);
          var arc = makeBallisticArc({
            id: w.id,
            owner: sender,
            x0: w.fromX,
            y0: 1.5,
            z0: -4.6,
            tx: w.toX,
            ty: w.toY,
            tz: w.toZ,
            mega: w.mega
          }, now);
          activeArcs.set(sender + ":" + w.id, arc);
          emit("throw", { own: false, owner: sender, arc: arc, wire: msg });
          return true;
        }
        case OP.M_HIT:
        case OP.S_M_HIT:
          // Defender owns hit: peer-claimed hits on self are strictly informational/ignored for self damage.
          emit("hit", {
            own: false,
            defender: sender,
            throwId: msg.throwId,
            thrower: msg.thrower,
            what: msg.what,
            cell: msg.cell
          });
          return true;
        case OP.M_BLOCK:
        case OP.S_M_BLOCK:
          emit("block", { own: false, slot: sender, col: msg.col, row: msg.row, hp: msg.hp });
          return true;
        case OP.M_BOT:
        case OP.S_M_BOT:
          emit("bot", { own: false, slot: sender, buddy: msg.buddy, x: msg.x / CONST.X_SCALE, flags: msg.flags });
          return true;
        case OP.M_READY:
        case OP.S_M_READY:
          emit("ready", { own: false, slot: sender, phase: msg.phase, a: msg.a, b: msg.b });
          return true;
        case OP.M_QPROG:
        case OP.S_M_QPROG:
          emit("qprog", { own: false, slot: sender, answered: msg.answered, of: msg.of });
          return true;
        default:
          return false;
      }
    }

    function handleFrame(input, fromSlot, atMs) {
      if (typeof input === "string") return false;
      if (input && typeof input === "object" && !(input instanceof Uint8Array) && !(input instanceof ArrayBuffer) && !ArrayBuffer.isView(input)) {
        return handlePeerMessage(input, fromSlot, atMs);
      }
      var decoded = codec.decode(input);
      if (!decoded) return false;
      return handlePeerMessage(decoded, fromSlot, atMs);
    }

    /** Advance silent lifecycle timers, shield expiry, and active arc cleanup. */
    function tick(atMs) {
      var now = atMs != null ? Number(atMs) : nowFn();
      var changes = [];

      if (shieldWasActive && !isShielded(now)) {
        shieldWasActive = false;
        emit("shield", { active: false, untilMs: 0, durationMs: 0 });
        sendState(localX, localFlags & ~STATE_FLAGS.SHIELD, false);
        changes.push({ t: "shieldOff" });
      }

      seats.forEach(function (rec) {
        if (rec.isSelf || rec.present || !rec.disconnectedAtMs) return;
        var elapsed = Math.max(0, now - rec.disconnectedAtMs);

        if (elapsed >= CONST.BUDDY_FILL_MS && !rec.buddyActive) {
          rec.duckGraceActive = false;
          rec.ducking = false;
          rec.buddyActive = true;
          rec.status = "buddy";
          var ev = {
            slot: rec.slot,
            seatIndex: rec.seatIndex,
            status: "buddy",
            heldUntilMs: rec.heldUntilMs,
            buddyActive: true,
            duckGraceActive: false
          };
          emit("seatUpdate", ev);
          if (isDesignatedBotHost()) {
            sendBot(rec.seatIndex, checkI8(rec.x * CONST.X_SCALE), STATE_FLAGS.BUDDY);
          }
          changes.push({ t: "buddyFill", slot: rec.slot });
        } else if (elapsed >= CONST.DUCK_GRACE_MS && elapsed < CONST.BUDDY_FILL_MS && rec.duckGraceActive) {
          rec.duckGraceActive = false;
          rec.ducking = true;
          rec.status = "ducking";
          emit("seatUpdate", {
            slot: rec.slot,
            seatIndex: rec.seatIndex,
            status: "ducking",
            heldUntilMs: rec.heldUntilMs,
            buddyActive: false,
            duckGraceActive: false
          });
          changes.push({ t: "duckGraceDone", slot: rec.slot });
        }

        if (elapsed >= CONST.SEAT_HOLD_MS && rec.seatHeld) {
          rec.seatHeld = false;
          rec.status = "buddy_open";
          emit("seatUpdate", {
            slot: rec.slot,
            seatIndex: rec.seatIndex,
            status: "buddy_open",
            heldUntilMs: rec.heldUntilMs,
            buddyActive: true,
            duckGraceActive: false
          });
          changes.push({ t: "seatHoldExpired", slot: rec.slot });
        }
      });

      activeArcs.forEach(function (arc, key) {
        if (now >= arc.expiresAtMs) activeArcs.delete(key);
      });

      return changes;
    }

    function bindTransport() {
      if (!live || typeof live.on !== "function") return;
      function attach(evName, fn) {
        live.on(evName, fn);
        unsubs.push(function () {
          if (typeof live.off === "function") {
            try { live.off(evName, fn); } catch (e) { /* ignore */ }
          }
        });
      }

      attach("lobby", function (msg) { handleLobby(msg); });
      attach("matchPhase", function (msg) { handlePhase(msg); });
      attach("frame", function (buf, fromSlot) { handleFrame(buf, fromSlot); });
      attach("match", function (msg, fromSlot) { handleFrame(msg, fromSlot); });
      attach("pong", function (msg) {
        if (msg && msg.serverMs != null) {
          syncFromPong(msg.tClient != null ? msg.tClient : 0, msg.serverMs);
        }
      });
      attach("leave", function (ev) {
        if (ev && ev.slot != null) markSeatAbsent(ev.slot);
      });
      attach("join", function (ev) {
        if (ev && ev.slot != null) markSeatPresent(ev.slot);
      });
      attach("close", function () {
        triggerSoloFallback("relay_closed");
      });
      attach("disconnect", function () {
        triggerSoloFallback("relay_closed");
      });
      attach("state", function (st) {
        var name = typeof st === "string" ? st : (st && st.state);
        if (name === "off" || name === "saved" || name === "waiting" || name === "solo") {
          triggerSoloFallback("buddies");
        } else if (name === "live" && isTransportSoloOnly()) {
          triggerSoloFallback("buddies");
        }
      });
    }

    function getState(atMs) {
      var now = atMs != null ? Number(atMs) : nowFn();
      var seatList = [];
      seats.forEach(function (rec) {
        seatList.push(Object.assign({}, rec));
      });
      return {
        selfSlot: selfSlot,
        calmMode: calmMode,
        mode: mode,
        phase: phase,
        phaseName: getPhaseName(phase),
        lobby: Object.assign({}, lobby, { slots: lobby.slots.slice() }),
        serverStartsAt: serverStartsAt,
        serverEndsAt: serverEndsAt,
        localSkewMs: localSkewMs,
        skewSamples: skewSamples.length,
        phaseStartsAtMs: phaseStartsAtMs,
        phaseEndsAtMs: phaseEndsAtMs,
        remainingSec: remainingSec(now),
        bonusS: bonusS,
        roster: roster.slice(),
        seats: seatList,
        soloFallback: soloFallback,
        fallbackNotice: fallbackNotice,
        shieldActive: isShielded(now),
        shieldUntilMs: shieldUntilMs,
        recentHits: hitTimesMs.length,
        waitGameMounted: !!waitHandle,
        waitReason: waitReason,
        lastWaitCloseMs: lastWaitCloseMs,
        waitMountCount: waitMountCount,
        waitUnmountCount: waitUnmountCount,
        activeArcCount: activeArcs.size
      };
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      unmountWaitGame("destroy");
      for (var i = 0; i < unsubs.length; i++) unsubs[i]();
      unsubs.length = 0;
      pendingPings.clear();
      activeArcs.clear();
      seenHits.clear();
    }

    bindTransport();
    if (isTransportSoloOnly()) {
      triggerSoloFallback("buddies");
    } else {
      seedFromTransportClock();
    }

    return {
      CONST: CONST,
      OP: OP,
      LOBBY_ACT: LOBBY_ACT,
      LOBBY_MODE: LOBBY_MODE,
      MATCH_PHASE: MATCH_PHASE,
      MATCH_HIT_WHAT: MATCH_HIT_WHAT,
      STATE_FLAGS: STATE_FLAGS,
      // Outbound commands
      sendLobby: sendLobby,
      sendState: sendState,
      sendThrow: sendThrow,
      sendBlock: sendBlock,
      sendBot: sendBot,
      sendReady: sendReady,
      sendQProg: sendQProg,
      registerSelfHit: registerSelfHit,
      markQuestionBreakDone: markQuestionBreakDone,
      // Inbound handlers
      handleFrame: handleFrame,
      handleLobby: handleLobby,
      handlePhase: handlePhase,
      // Clock skew sync
      registerPing: registerPing,
      recordClockSample: recordClockSample,
      syncFromPong: syncFromPong,
      seedFromTransportClock: seedFromTransportClock,
      toLocalMs: toLocalMs,
      remainingSec: remainingSec,
      // Lifecycle / fallback
      markSeatAbsent: markSeatAbsent,
      markSeatPresent: markSeatPresent,
      triggerSoloFallback: triggerSoloFallback,
      tick: tick,
      // WaitGame hooks
      setWaitContainer: function (el) { waitContainer = el || null; },
      mountWaitGame: mountWaitGame,
      unmountWaitGame: unmountWaitGame,
      isWaitGameMounted: function () { return !!waitHandle; },
      getLastWaitCloseMs: function () { return lastWaitCloseMs; },
      // Read-only queries
      isShielded: isShielded,
      sampleArc: sampleArc,
      getArc: function (owner, id) { return activeArcs.get(checkU8(owner) + ":" + checkU8(id)) || null; },
      getState: getState,
      // Events & teardown
      on: function (kind, fn) {
        if (listeners[kind] && typeof fn === "function") listeners[kind].push(fn);
        return this;
      },
      off: function (kind, fn) {
        var list = listeners[kind];
        if (!list) return this;
        var idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
        return this;
      },
      destroy: destroy
    };
  }

  var api = {
    OP: OP,
    LOBBY_ACT: LOBBY_ACT,
    LOBBY_MODE: LOBBY_MODE,
    MATCH_PHASE: MATCH_PHASE,
    MATCH_HIT_WHAT: MATCH_HIT_WHAT,
    STATE_FLAGS: STATE_FLAGS,
    CONST: CONST,
    create: createSession,
    getPhaseName: getPhaseName,
    median: median,
    sampleArc: sampleArc,
    packToZFlags: packToZFlags,
    unpackToZFlags: unpackToZFlags,
    packRosterSlot: packRosterSlot,
    unpackRosterSlot: unpackRosterSlot,
    codec: fallbackCodec
  };

  if (typeof window !== "undefined" && window) {
    window.SD = window.SD || {};
    window.SD.Session = api;
  } else if (root && root.window === root) {
    root.SD = root.SD || {};
    root.SD.Session = api;
  }
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
