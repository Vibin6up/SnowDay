/* Snow Day shared street events (M-23, M-24, M-33): deterministic clock evaluators, HMAC claim tokens,
   teacher class events, Santa / mail-plane fly-by scheduler (D70, D77, D78), snow squalls, and Neighborhood Tree.
   Classic script on window.SD.StreetEvents with CommonJS module.exports for Node/server/unit tests.
   SECURITY BOUNDARY: HMAC signing keys belong ONLY on the server (Node relay / PHP). Client runtimes
   must never receive or pass an hmacKey, and flyby/squall claim payouts remain inert client-side
   (no coins credited from local claims) until a server-authoritative claim endpoint exists. */
(function (root) {
  "use strict";

  var SD = root && root.SD ? root.SD : (root ? (root.SD = {}) : {});

  /* ---------------- Constants (aligned with town.js, M-23, M-24, M-33, D70, D77, D78) ---------------- */
  var EVENT_OP = 0x8B;
  var EVENT_PAYLOAD_BYTES = 32;
  var EVENT_FRAME_BYTES = 33; // 1-byte op + 32-byte payload (k, id, seed, t0, dur, arg, sig16)
  var SIG_BYTES = 16;

  var BOUND = { x0: -112, x1: 112, z0: -78, z1: 78 };

  var FLYBY_GAP_MIN_S = 600;       // 10 min minimum between street fly-bys
  var FLYBY_GAP_MAX_S = 840;       // + 0..4 min random spread from seed
  var FLYBY_COOLDOWN_S = 600;      // 10 min per-child cooldown across ALL streets
  var FLYBY_LIFE_S = 180;          // max event lifespan
  var FLYBY_PAY_CATCH = 5;         // base coins for catching a drop
  var FLYBY_PAY_BONUS = 20;        // bonus question coins (wrong answer keeps base 5)
  var FLYBY_MAX_PAID_PER_DAY = 4;  // D78 cap per child per day
  var FLYBY_CLAIM_MAX_AGE_S = 180; // 3 min claim token window
  var GIFT_FALL_S = 4.2;           // parachute fall duration
  var PRESENT_WAIT_S = 120;        // D77: drops wait 2 min after landing
  var FLYBY_ALT_ENTRY = 19.0;
  var FLYBY_ALT_CRUISE = 13.5;
  var FLYBY_SPEED = 19.0;
  var FLYBY_DUR_MIN_S = 14;
  var FLYBY_DUR_MAX_S = 24;
  var ARC_DIVS = 200;

  // D74 + D77: three fixed well-spaced clearings per town layout (0, 1, 2).
  // Kept clear of home lot, lodge, pond, sled hill, and game doors.
  var LAYOUT_CLEARINGS = [
    [[-36, 16], [4, 18], [46, -12]],
    [[-42, -16], [12, 22], [54, 12]],
    [[-26, 26], [24, -18], [62, 26]]
  ];

  // Snow squall constants (aligned with town.js)
  var SQUALL_INTERVAL_S = 480;
  var SQUALLS_PAID_PER_DAY = 2;
  var SQUALL_WARM_PAY = 3;
  var SQUALL_FLAKE_PAY = 2;
  var SQUALL_DUR_S = 50;
  var SQUALL_CALM_DUR_S = 36;
  var SQUALL_CENTERS = [
    [4, 16], [2, -16], [-38, -28], [38, -28], [-50, 22],
    [74, 4], [-22, 34], [50, -6], [-72, -18], [72, -18]
  ];

  var GAME_IDS = [
    "snowball", "snowman", "sled", "fishing", "cocoa",
    "skating", "studio", "delivery", "bakery"
  ];

  var EVENT_SIG_PREFIX = "SD-EVT1";
  var EVENT_SIG_PAYLOAD_BYTES = 27; // "SD-EVT1"(7) + nid(4) + k(1) + id(4) + seed(4) + t0(4) + dur(2) + arg(1) LE

  // Canonical shared EVENT_KIND table (1..14) matching js/net/proto.js, server/rt/proto.js, and teacher_mod.js.
  var EVENT_KINDS = {
    flyby: 1,
    squall: 2,
    eyes_up: 3,
    release: 4,
    gather: 5,
    go_home: 6,
    tree_lighting: 7,
    quiet: 8,
    unquiet: 9,
    aurora: 10,
    lantern_walk: 11,
    group_snowman: 12,
    game_arrow: 13,
    goal_fireworks: 14,
    class_blizzard: 16
  };
  var EVENT_KIND = Object.freeze({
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
    CLASS_BLIZZARD: 16
  });
  var KIND_NAMES = {};
  (function () {
    var keys = Object.keys(EVENT_KINDS);
    for (var i = 0; i < keys.length; i++) KIND_NAMES[EVENT_KINDS[keys[i]]] = keys[i];
  })();

  var CLASS_EVENT_DEFAULTS = {
    aurora: 180,
    lantern_walk: 240,
    group_snowman: 300,
    game_arrow: 60,
    goal_fireworks: 120,
    tree_lighting: 90,
    class_blizzard: 90
  };

  // M-39 Class Blizzard co-op snow-star catching flurry constants (strictly shared total, zero per-child rank).
  var CLASS_BLIZZARD_DUR_S = 90;
  var CLASS_BLIZZARD_CALM_DUR_S = 60;
  var CLASS_BLIZZARD_STAR_COUNT = 18;
  var CLASS_BLIZZARD_GOAL_BASE = 12;
  var CLASS_BLIZZARD_STARS_PER_RESIDENT = 3;
  var CLASS_BLIZZARD_FALL_S = 3.6;
  var CLASS_BLIZZARD_WAIT_S = 28;
  var CLASS_BLIZZARD_TREE_POS = Object.freeze({ x: 10, z: -15 });

  var TREE_LIGHTS_PER_RESIDENT = 20; // MP-86 tier scale: 3->60 .. 10->200
  var TREE_MIN_RESIDENTS = 1;
  var TREE_MAX_RESIDENTS = 30;
  var TREE_GIFT_COINS = 5;
  var TREE_LIGHTING_DUR_S = 90;

  var HOLIDAY_THEME = {
    skyIcon: "🎅",
    skyCue: "Santa's sleigh overhead!",
    icon: "🎁",
    flying: "🎅 Santa is dropping 3 presents! Pick one!",
    look: "Look up! Santa's sleigh is flying overhead!",
    pick: "Santa dropped three presents. Pick one!",
    map: "A present",
    door: "A present by your door",
    waits: "A present is waiting by your door!",
    got: "A present from Santa!",
    extraIcon: "🎄",
    extra: "A shiny ornament from Santa!",
    ask: "Santa has a question for you!",
    chutePalette: "holiday",
    itemWord: "present",
    extraWord: "ornament"
  };

  // D78: Strictly zero holiday words, pictures, or colors when Santa is switched off.
  var MAIL_PLANE_THEME = {
    skyIcon: "✈️",
    skyCue: "Mail plane overhead!",
    icon: "📦",
    flying: "✈️ Mail plane! 3 supply packages. Pick one!",
    look: "Look up! The mail plane is flying overhead!",
    pick: "The mail plane dropped three supply packages. Pick one!",
    map: "A supply package",
    door: "A supply package by your door",
    waits: "A supply package is waiting by your door!",
    got: "A supply package from the mail plane!",
    extraIcon: "💌",
    extra: "A letter with a pretty stamp from the mail plane!",
    ask: "The mail plane has a question for you!",
    chutePalette: "plain",
    itemWord: "supply package",
    extraWord: "letter"
  };

  /* ---------------- Small deterministic helpers ---------------- */
  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function toUint32(v) {
    return (Number(v) || 0) >>> 0;
  }

  function normalizeSeed(seed) {
    var s = toUint32(seed);
    return s === 0 ? 1 : s;
  }

  // Exact Mulberry32 matching town.js:2017
  function seededRng(seed) {
    var a = toUint32(seed);
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function kindToCode(k) {
    if (typeof k === "number") return KIND_NAMES[k] ? k : 0;
    if (typeof k === "string" && EVENT_KINDS[k]) return EVENT_KINDS[k];
    return 0;
  }

  function codeToKind(k) {
    if (typeof k === "string") return EVENT_KINDS[k] ? k : "";
    return KIND_NAMES[k] || "";
  }

  /* ---------------- Pure-JS SHA-256 & HMAC-SHA256 (sync, browser + Node + node:vm) ---------------- */
  var SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function utf8Bytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    var s = String(input == null ? "" : input);
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        var c2 = s.charCodeAt(++i);
        var cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256(input) {
    var msg = utf8Bytes(input);
    var len = msg.length;
    var bitLenHi = Math.floor((len * 8) / 0x100000000);
    var bitLenLo = (len * 8) >>> 0;
    var total = Math.ceil((len + 9) / 64) * 64;
    var buf = new Uint8Array(total);
    buf.set(msg);
    buf[len] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, bitLenHi, false);
    dv.setUint32(total - 4, bitLenLo, false);

    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = new Uint32Array(64);

    for (var offset = 0; offset < total; offset += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(offset + i * 4, false);
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    var out = new Uint8Array(32);
    var odv = new DataView(out.buffer);
    odv.setUint32(0, h0, false); odv.setUint32(4, h1, false);
    odv.setUint32(8, h2, false); odv.setUint32(12, h3, false);
    odv.setUint32(16, h4, false); odv.setUint32(20, h5, false);
    odv.setUint32(24, h6, false); odv.setUint32(28, h7, false);
    return out;
  }

  function hmacSha256(key, message) {
    var kb = utf8Bytes(key);
    var mb = utf8Bytes(message);
    if (kb.length > 64) kb = sha256(kb);
    var kPad = new Uint8Array(64);
    kPad.set(kb);
    var ipad = new Uint8Array(64 + mb.length);
    var opad = new Uint8Array(64 + 32);
    for (var i = 0; i < 64; i++) {
      ipad[i] = kPad[i] ^ 0x36;
      opad[i] = kPad[i] ^ 0x5c;
    }
    ipad.set(mb, 64);
    opad.set(sha256(ipad), 64);
    return sha256(opad);
  }

  function bytesToHex(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) {
      out += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    }
    return out;
  }

  function hexToBytes(hex) {
    var s = String(hex || "");
    if (!/^[0-9a-fA-F]*$/.test(s) || (s.length & 1)) return null;
    var out = new Uint8Array(s.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  function constantTimeEqual(a, b) {
    if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }

  // Canonical 27-byte HMAC-SHA256 input for 0x8B EVENT (matches proto.js, relay, teacher_mod.js, PHP TicketSigner).
  function buildEventSigPayload(ev) {
    var code = kindToCode(ev.k);
    var out = new Uint8Array(EVENT_SIG_PAYLOAD_BYTES);
    var dv = new DataView(out.buffer);
    for (var i = 0; i < 7; i++) out[i] = EVENT_SIG_PREFIX.charCodeAt(i);
    dv.setUint32(7, toUint32(ev.nid), true);
    dv.setUint8(11, code & 0xff);
    dv.setUint32(12, toUint32(ev.id), true);
    dv.setUint32(16, toUint32(ev.seed), true);
    dv.setUint32(20, toUint32(ev.t0), true);
    dv.setUint16(24, clamp(Math.round(Number(ev.dur) || 0), 0, 65535), true);
    dv.setUint8(26, clamp(Math.round(Number(ev.arg) || 0), 0, 255));
    return out;
  }

  function signEventSig(ev, key) {
    return hmacSha256(key, buildEventSigPayload(ev)).slice(0, SIG_BYTES);
  }

  function signClaimToken(ev, key) {
    return bytesToHex(signEventSig(ev, key));
  }

  function verifyClaimToken(ev, token, key) {
    if (!ev || !key || token == null) return false;
    var got = token instanceof Uint8Array ? token : hexToBytes(token);
    if (!got || got.length !== SIG_BYTES) return false;
    var expected = signEventSig(ev, key);
    return constantTimeEqual(got, expected);
  }

  /* ---------------- Wire frame codec for 0x8B EVENT (zero text/strings) ---------------- */
  function encodeEventFrame(ev) {
    var k = kindToCode(ev && ev.k);
    if (!k) throw new RangeError("Unknown event kind");
    var sig = ev.sig instanceof Uint8Array ? ev.sig : (typeof ev.sig === "string" ? hexToBytes(ev.sig) : new Uint8Array(SIG_BYTES));
    if (!sig || sig.length !== SIG_BYTES) throw new RangeError("Event sig must be 16 bytes");
    var buf = new ArrayBuffer(EVENT_FRAME_BYTES);
    var dv = new DataView(buf);
    var out = new Uint8Array(buf);
    dv.setUint8(0, EVENT_OP);
    dv.setUint8(1, k);
    dv.setUint32(2, toUint32(ev.id), true);
    dv.setUint32(6, normalizeSeed(ev.seed), true);
    dv.setUint32(10, toUint32(ev.t0), true);
    dv.setUint16(14, clamp(Math.round(Number(ev.dur) || 0), 0, 65535), true);
    dv.setUint8(16, clamp(Math.round(Number(ev.arg) || 0), 0, 255));
    out.set(sig, 17);
    return out;
  }

  function decodeEventFrame(bytes) {
    var arr = bytes instanceof Uint8Array ? bytes : (bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null);
    if (!arr || arr.byteLength !== EVENT_FRAME_BYTES) return null;
    var dv = new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
    if (dv.getUint8(0) !== EVENT_OP) return null;
    var kCode = dv.getUint8(1);
    var k = KIND_NAMES[kCode];
    if (!k) return null;
    return {
      op: EVENT_OP,
      kCode: kCode,
      k: k,
      id: dv.getUint32(2, true),
      seed: dv.getUint32(6, true),
      t0: dv.getUint32(10, true),
      dur: dv.getUint16(14, true),
      arg: dv.getUint8(16),
      sig: arr.slice(17, 17 + SIG_BYTES)
    };
  }

  /* ---------------- Centripetal Catmull-Rom 3D curve (pure JS, arc-length parameterized) ---------------- */
  function vSub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function vAdd(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
  function vScale(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
  function vDistSq(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz;
  }
  function vDist(a, b) { return Math.sqrt(vDistSq(a, b)); }

  function evalCubicNonUniform(x0, x1, x2, x3, dt0, dt1, dt2, t) {
    var t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1;
    var t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2;
    t1 *= dt1;
    t2 *= dt1;
    var c0 = x1;
    var c1 = t1;
    var c2 = -3 * x1 + 3 * x2 - 2 * t1 - t2;
    var c3 = 2 * x1 - 2 * x2 + t1 + t2;
    var tSq = t * t;
    return c0 + c1 * t + c2 * tSq + c3 * tSq * t;
  }

  function buildSpline(points, divisions) {
    var n = points.length;
    var divs = divisions || ARC_DIVS;

    function getPoint(t) {
      var tt = clamp(t, 0, 1);
      var p = (n - 1) * tt;
      var intPt = Math.floor(p);
      var w = p - intPt;
      if (intPt >= n - 1) { intPt = n - 2; w = 1; }
      var p0 = intPt === 0 ? vSub(vScale(points[0], 2), points[1]) : points[intPt - 1];
      var p1 = points[intPt];
      var p2 = points[intPt + 1];
      var p3 = intPt + 2 >= n ? vSub(vScale(points[n - 1], 2), points[n - 2]) : points[intPt + 2];

      var dt0 = Math.pow(vDistSq(p0, p1), 0.25);
      var dt1 = Math.pow(vDistSq(p1, p2), 0.25);
      var dt2 = Math.pow(vDistSq(p2, p3), 0.25);
      if (dt1 < 1e-4) dt1 = 1.0;
      if (dt0 < 1e-4) dt0 = dt1;
      if (dt2 < 1e-4) dt2 = dt1;

      return {
        x: evalCubicNonUniform(p0.x, p1.x, p2.x, p3.x, dt0, dt1, dt2, w),
        y: evalCubicNonUniform(p0.y, p1.y, p2.y, p3.y, dt0, dt1, dt2, w),
        z: evalCubicNonUniform(p0.z, p1.z, p2.z, p3.z, dt0, dt1, dt2, w)
      };
    }

    var lengths = new Float64Array(divs + 1);
    var prev = getPoint(0);
    var total = 0;
    lengths[0] = 0;
    for (var i = 1; i <= divs; i++) {
      var cur = getPoint(i / divs);
      total += vDist(cur, prev);
      lengths[i] = total;
      prev = cur;
    }

    function uToT(u) {
      var uu = clamp(u, 0, 1);
      if (uu === 0) return 0;
      if (uu === 1) return 1;
      var target = uu * total;
      var lo = 0, hi = divs;
      while (lo <= hi) {
        var mid = lo + ((hi - lo) >> 1);
        var d = lengths[mid] - target;
        if (d < 0) lo = mid + 1;
        else if (d > 0) hi = mid - 1;
        else return mid / divs;
      }
      var idx = Math.max(0, Math.min(divs - 1, hi));
      var l0 = lengths[idx];
      var l1 = lengths[idx + 1];
      var frac = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
      return (idx + frac) / divs;
    }

    function getPointAt(u) {
      return getPoint(uToT(u));
    }

    function getTangentAt(u) {
      var eps = 0.0005;
      var a = getPointAt(Math.max(0, u - eps));
      var b = getPointAt(Math.min(1, u + eps));
      var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      var m = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      return { x: dx / m, y: dy / m, z: dz / m };
    }

    return {
      lengths: lengths,
      length: total,
      getPointAt: getPointAt,
      getTangentAt: getTangentAt
    };
  }

  /* ---------------- Synchronized Santa / Mail-Plane Fly-By (M-23, D70, D77, D78) ---------------- */
  function getLayoutClearings(layoutIdx) {
    var idx = ((Math.floor(Number(layoutIdx) || 0) % LAYOUT_CLEARINGS.length) + LAYOUT_CLEARINGS.length) % LAYOUT_CLEARINGS.length;
    return LAYOUT_CLEARINGS[idx].map(function (pt) { return [pt[0], pt[1]]; });
  }

  function getFlybyTheme(showHoliday) {
    var src = showHoliday === false ? MAIL_PLANE_THEME : HOLIDAY_THEME;
    var copy = {};
    var keys = Object.keys(src);
    for (var i = 0; i < keys.length; i++) copy[keys[i]] = src[keys[i]];
    return copy;
  }

  var planCache = Object.create(null);

  function buildFlybyPlan(seed, layoutIdx) {
    var s = normalizeSeed(seed);
    var li = ((Math.floor(Number(layoutIdx) || 0) % LAYOUT_CLEARINGS.length) + LAYOUT_CLEARINGS.length) % LAYOUT_CLEARINGS.length;
    var cacheKey = s + ":" + li;
    if (planCache[cacheKey]) return planCache[cacheKey];

    var base = getLayoutClearings(li);
    var rand = seededRng(s ^ 0x5eed);
    var dist2 = function (a, b) { return Math.hypot(base[a][0] - base[b][0], base[a][1] - base[b][1]); };
    var orders = [[0, 1, 2], [1, 0, 2], [0, 2, 1]];
    orders.sort(function (a, b) {
      return (dist2(a[0], a[1]) + dist2(a[1], a[2])) - (dist2(b[0], b[1]) + dist2(b[1], b[2]));
    });
    var order = orders[0].slice();
    if (rand() < 0.5) order.reverse();

    // Small deterministic offset inside each clearing (±1.5 u) so repeat flights feel lively while staying on the clearing
    var spotRand = seededRng(s);
    var spots = order.map(function (idx) {
      var ox = (spotRand() - 0.5) * 3.0;
      var oz = (spotRand() - 0.5) * 3.0;
      return [
        clamp(base[idx][0] + ox, BOUND.x0 + 12, BOUND.x1 - 12),
        clamp(base[idx][1] + oz, BOUND.z0 + 12, BOUND.z1 - 12)
      ];
    });

    function past(a, b) {
      var d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      return {
        x: a[0] + ((a[0] - b[0]) / d) * 70,
        y: FLYBY_ALT_ENTRY,
        z: a[1] + ((a[1] - b[1]) / d) * 70
      };
    }

    var ctrl = [
      past(spots[0], spots[1]),
      { x: spots[0][0], y: FLYBY_ALT_CRUISE, z: spots[0][1] },
      { x: spots[1][0], y: FLYBY_ALT_CRUISE, z: spots[1][1] },
      { x: spots[2][0], y: FLYBY_ALT_CRUISE, z: spots[2][1] },
      past(spots[2], spots[1])
    ];
    var spline = buildSpline(ctrl, ARC_DIVS);
    var dur = clamp(spline.length / FLYBY_SPEED, FLYBY_DUR_MIN_S, FLYBY_DUR_MAX_S);
    var drops = [50, 100, 150].map(function (q) {
      return (spline.lengths[q] / spline.length) * dur;
    });

    var plan = {
      seed: s,
      layoutIdx: li,
      spots: spots,
      dur: dur,
      length: spline.length,
      drops: drops,
      spline: spline
    };

    // Keep cache bounded
    var cacheKeys = Object.keys(planCache);
    if (cacheKeys.length > 32) delete planCache[cacheKeys[0]];
    planCache[cacheKey] = plan;
    return plan;
  }

  function flybyGapSeconds(seed) {
    return FLYBY_GAP_MIN_S + (FLYBY_GAP_MAX_S - FLYBY_GAP_MIN_S) * seededRng(toUint32(seed) ^ 0x6a9)();
  }

  function evaluateFlyby(ev, serverNowS, opts) {
    opts = opts || {};
    var showHoliday = opts.santaOn !== false;
    var layoutIdx = opts.layoutIdx != null ? opts.layoutIdx : (ev.arg & 0x03);
    var taken = !!opts.takenByChild;
    var plan = buildFlybyPlan(ev.seed, layoutIdx);
    var t0 = Number(ev.t0) || 0;
    var now = Number(serverNowS) || 0;
    var elapsed = now - t0;

    var drops = [];
    var anyVisible = false;
    var latestExpiry = plan.dur;
    for (var i = 0; i < plan.spots.length; i++) {
      var dropAt = plan.drops[i];
      var landedAt = dropAt + GIFT_FALL_S;
      var expiresAt = landedAt + PRESENT_WAIT_S;
      if (expiresAt > latestExpiry) latestExpiry = expiresAt;
      var falling = elapsed >= dropAt && elapsed < landedAt;
      var landed = elapsed >= landedAt && elapsed < expiresAt;
      var expired = elapsed >= expiresAt;
      var visible = !taken && (falling || landed);
      if (visible) anyVisible = true;
      var fallFrac = clamp((elapsed - dropAt) / GIFT_FALL_S, 0, 1);
      drops.push({
        index: i,
        x: plan.spots[i][0],
        y: falling ? 11.5 * (1 - fallFrac) : (landed ? 0.16 : 0),
        z: plan.spots[i][1],
        dropAt: dropAt,
        landedAt: landedAt,
        expiresAt: expiresAt,
        falling: falling,
        landed: landed,
        expired: expired,
        visible: visible
      });
    }

    var totalLife = Math.min(FLYBY_LIFE_S, latestExpiry);
    var pos = null, tangent = null, yaw = 0, pitch = 0, u = 0, phase = "ended";
    if (elapsed < 0) {
      phase = "pending";
    } else if (elapsed < plan.dur) {
      phase = "flying";
      u = clamp(elapsed / plan.dur, 0, 1);
      pos = plan.spline.getPointAt(u);
      tangent = plan.spline.getTangentAt(u);
      yaw = Math.atan2(tangent.x, tangent.z);
      pitch = -Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z));
    } else if (elapsed < totalLife && (anyVisible || !taken)) {
      phase = "drops";
      u = 1;
    }

    return {
      kind: "flyby",
      id: toUint32(ev.id),
      seed: plan.seed,
      layoutIdx: plan.layoutIdx,
      t0: t0,
      dur: plan.dur,
      lifeS: totalLife,
      elapsed: elapsed,
      remainingS: Math.max(0, totalLife - Math.max(0, elapsed)),
      startsIn: elapsed < 0 ? -elapsed : 0,
      progress: clamp(elapsed / plan.dur, 0, 1),
      lateJoin: elapsed > 0,
      active: phase === "flying" || phase === "drops",
      phase: phase,
      skin: showHoliday ? "holiday" : "mail_plane",
      vehicle: showHoliday ? "sleigh" : "mail_plane",
      u: u,
      pos: pos,
      tangent: tangent,
      yaw: yaw,
      pitch: pitch,
      drops: drops,
      theme: getFlybyTheme(showHoliday)
    };
  }

  /* ---------------- Synchronized Snow Squall (M-23, MP-84) ---------------- */
  function evaluateSquall(ev, serverNowS, opts) {
    opts = opts || {};
    var dur = Number(ev.dur) > 0 ? Number(ev.dur) : (opts.calmMode ? SQUALL_CALM_DUR_S : SQUALL_DUR_S);
    var t0 = Number(ev.t0) || 0;
    var now = Number(serverNowS) || 0;
    var elapsed = now - t0;
    var rng = seededRng(normalizeSeed(ev.seed) ^ 0x51a11);
    var center = SQUALL_CENTERS[Math.floor(rng() * SQUALL_CENTERS.length)];
    var windAngle = rng() * Math.PI * 2;
    var baseGust = 0.65 + rng() * 0.35;

    var phase = elapsed < 0 ? "pending" : (elapsed < dur ? "active" : "ended");
    var intensity = 0;
    if (phase === "active") {
      var rampIn = clamp(elapsed / 3.0, 0, 1);
      var rampOut = clamp((dur - elapsed) / 4.0, 0, 1);
      var pulse = 0.85 + 0.15 * Math.sin(elapsed * 1.4 + windAngle);
      intensity = Math.min(rampIn, rampOut) * baseGust * pulse;
    }

    return {
      kind: "squall",
      id: toUint32(ev.id),
      seed: normalizeSeed(ev.seed),
      t0: t0,
      dur: dur,
      elapsed: elapsed,
      remainingS: Math.max(0, dur - Math.max(0, elapsed)),
      startsIn: elapsed < 0 ? -elapsed : 0,
      progress: clamp(elapsed / dur, 0, 1),
      lateJoin: elapsed > 0,
      active: phase === "active",
      phase: phase,
      center: [center[0], center[1]],
      windAngle: windAngle,
      windDir: [Math.cos(windAngle), Math.sin(windAngle)],
      intensity: intensity,
      goldenFlakesPersonal: true
    };
  }

  /* ---------------- Teacher Class Events (M-24, MP-87) ---------------- */
  function fireworkBursts(seed, elapsed, dur) {
    var rng = seededRng(normalizeSeed(seed) ^ 0xf17e);
    var bursts = [];
    var t = 1.2;
    var idx = 0;
    while (t < dur - 1.0 && idx < 80) {
      var x = (rng() - 0.5) * 64;
      var z = (rng() - 0.5) * 44;
      var y = 16 + rng() * 14;
      var colorIdx = Math.floor(rng() * 5);
      var age = elapsed - t;
      var burstDur = 1.8;
      if (age >= 0 && age <= burstDur) {
        bursts.push({
          index: idx,
          x: x,
          y: y,
          z: z,
          colorIdx: colorIdx,
          age: age,
          progress: clamp(age / burstDur, 0, 1)
        });
      }
      t += 0.9 + rng() * 1.3;
      idx++;
    }
    return bursts;
  }

  function evaluateClassEvent(ev, serverNowS, opts) {
    opts = opts || {};
    var kind = codeToKind(ev.k);
    var dur = Number(ev.dur) > 0 ? Number(ev.dur) : (CLASS_EVENT_DEFAULTS[kind] || 120);
    var t0 = Number(ev.t0) || 0;
    var now = Number(serverNowS) || 0;
    var elapsed = now - t0;
    var seed = normalizeSeed(ev.seed);
    var rng = seededRng(seed);
    var phase = elapsed < 0 ? "pending" : (elapsed < dur ? "active" : "ended");
    var progress = clamp(elapsed / dur, 0, 1);

    var base = {
      kind: kind,
      id: toUint32(ev.id),
      seed: seed,
      t0: t0,
      dur: dur,
      elapsed: elapsed,
      remainingS: Math.max(0, dur - Math.max(0, elapsed)),
      startsIn: elapsed < 0 ? -elapsed : 0,
      progress: progress,
      lateJoin: elapsed > 0,
      active: phase === "active",
      phase: phase
    };

    if (kind === "aurora") {
      base.paletteIdx = Math.floor(rng() * 3);
      base.curtainPhase = (rng() * Math.PI * 2) + Math.max(0, elapsed) * 0.25;
      base.intensity = phase === "active"
        ? Math.min(clamp(elapsed / 6, 0, 1), clamp((dur - elapsed) / 8, 0, 1))
        : 0;
      return base;
    }

    if (kind === "lantern_walk") {
      var loopOffset = Math.floor(rng() * LAYOUT_CLEARINGS.length);
      base.routeIdx = loopOffset;
      base.pulsePhase = Math.max(0, elapsed) * 1.6 + rng() * Math.PI * 2;
      base.walkProgress = progress;
      return base;
    }

    if (kind === "group_snowman") {
      var stages = ["base", "torso", "head", "scarf_and_hat"];
      var stageIdx = phase === "pending" ? 0 : Math.min(3, Math.floor(progress * 4));
      base.spot = [4 + (rng() - 0.5) * 6, 8 + (rng() - 0.5) * 6];
      base.stageIdx = stageIdx;
      base.stage = stages[stageIdx];
      base.buildFraction = progress;
      base.sharedOnly = true;
      return base;
    }

    if (kind === "game_arrow") {
      var gameIdx = clamp(Math.floor(Number(ev.arg) || 0), 0, GAME_IDS.length - 1);
      base.gameIdx = gameIdx;
      base.gameId = GAME_IDS[gameIdx];
      base.forced = false;
      base.bobPhase = Math.max(0, elapsed) * 3.0;
      return base;
    }

    if (kind === "goal_fireworks") {
      var target = Number(opts.goalTarget) > 0 ? Math.floor(Number(opts.goalTarget)) : Math.max(10, (Number(ev.arg) || 10) * 10);
      var total = Number(opts.sharedTotal) >= 0 ? Math.floor(Number(opts.sharedTotal)) : target;
      base.sharedTotal = total;
      base.goalTarget = target;
      base.goalRatio = clamp(total / target, 0, 1);
      base.bursts = phase === "active" ? fireworkBursts(seed, elapsed, dur) : [];
      base.sharedOnly = true;
      return base;
    }

    if (kind === "tree_lighting") {
      var countdownDur = Math.min(10, dur * 0.2);
      var lightingDur = Math.min(15, dur * 0.25);
      var subPhase = "ended";
      var countdownS = 0;
      var litRatio = 0;
      var bursts = [];
      if (elapsed < 0) {
        subPhase = "pending";
        countdownS = Math.ceil(countdownDur);
      } else if (elapsed < countdownDur) {
        subPhase = "countdown";
        countdownS = Math.ceil(countdownDur - elapsed);
        litRatio = 0;
      } else if (elapsed < countdownDur + lightingDur) {
        subPhase = "lighting";
        litRatio = clamp((elapsed - countdownDur) / lightingDur, 0, 1);
      } else if (elapsed < dur) {
        subPhase = "celebration";
        litRatio = 1;
        bursts = fireworkBursts(seed, elapsed - (countdownDur + lightingDur), dur - (countdownDur + lightingDur));
      } else {
        litRatio = 1;
      }
      base.subPhase = subPhase;
      base.countdownS = countdownS;
      base.litRatio = litRatio;
      base.bursts = bursts;
      base.sharedOnly = true;
      return base;
    }

    if (kind === "class_blizzard") {
      return evaluateClassBlizzard(ev, serverNowS, opts);
    }

    return base;
  }

  /* ---------------- M-39 Class Blizzard Co-op Street Event ----------------
     Cooperative snow-star catching flurry that fills a shared street progress meter
     and celebrates at the Neighborhood Tree. Strictly shared total: zero per-child rankings or IDs. */
  function blizzardGoalForResidents(residentCount, argOverride) {
    var argVal = Math.floor(Number(argOverride) || 0);
    if (argVal >= 4 && argVal <= 60) return argVal;
    var n = clamp(Math.floor(Number(residentCount) || 4), 1, 12);
    return clamp(n * CLASS_BLIZZARD_STARS_PER_RESIDENT, CLASS_BLIZZARD_GOAL_BASE, 36);
  }

  function evaluateClassBlizzard(ev, serverNowS, opts) {
    opts = opts || {};
    var calm = !!opts.calmMode;
    var dur = Number(ev.dur) > 0 ? Number(ev.dur) : (calm ? CLASS_BLIZZARD_CALM_DUR_S : CLASS_BLIZZARD_DUR_S);
    var t0 = Number(ev.t0) || 0;
    var now = Number(serverNowS) || 0;
    var elapsed = now - t0;
    var seed = normalizeSeed(ev.seed);
    var rng = seededRng(seed ^ 0xb1122);
    var phase = elapsed < 0 ? "pending" : (elapsed < dur ? "active" : "ended");
    var progress = clamp(elapsed / dur, 0, 1);

    var layoutIdx = opts.layoutIdx != null ? opts.layoutIdx : 0;
    var clearings = getLayoutClearings(layoutIdx);
    var anchors = [
      [4, 4],
      [CLASS_BLIZZARD_TREE_POS.x, CLASS_BLIZZARD_TREE_POS.z],
      [0, -24],
      [-14, -12],
      [18, -8]
    ].concat(clearings);

    var starCount = clamp(Math.floor(Number(opts.starCount) || CLASS_BLIZZARD_STAR_COUNT), 8, 30);
    var goal = blizzardGoalForResidents(opts.residentCount, ev.arg);
    var sharedCaught = Math.max(0, Math.floor(Number(opts.sharedCaught) || 0));
    var stars = [];
    var activeCount = 0;

    for (var i = 0; i < starCount; i++) {
      var anc = anchors[i % anchors.length];
      var ang = rng() * Math.PI * 2;
      var rad = 2.4 + rng() * 9.5;
      var sx = clamp(anc[0] + Math.cos(ang) * rad, BOUND.x0 + 14, BOUND.x1 - 14);
      var sz = clamp(anc[1] + Math.sin(ang) * rad, BOUND.z0 + 14, BOUND.z1 - 14);
      var waveFrac = (i / starCount) * 0.72;
      var spawnAt = waveFrac * Math.max(12, dur - 14) + rng() * 2.0;
      var landedAt = spawnAt + CLASS_BLIZZARD_FALL_S;
      var expiresAt = Math.min(dur, landedAt + CLASS_BLIZZARD_WAIT_S);
      var falling = elapsed >= spawnAt && elapsed < landedAt;
      var landed = elapsed >= landedAt && elapsed < expiresAt;
      var active = phase === "active" && (falling || landed);
      var fallFrac = clamp((elapsed - spawnAt) / CLASS_BLIZZARD_FALL_S, 0, 1);
      var sy = falling ? 11.0 * (1 - fallFrac) + 1.15 : 1.15;
      if (active) activeCount++;
      stars.push({
        index: i,
        x: Math.round(sx * 100) / 100,
        y: Math.round(sy * 100) / 100,
        z: Math.round(sz * 100) / 100,
        spawnAt: Math.round(spawnAt * 100) / 100,
        landedAt: Math.round(landedAt * 100) / 100,
        expiresAt: Math.round(expiresAt * 100) / 100,
        falling: falling,
        landed: landed,
        active: active
      });
    }

    var intensity = 0;
    if (phase === "active") {
      var rampIn = clamp(elapsed / 2.5, 0, 1);
      var rampOut = clamp((dur - elapsed) / 3.5, 0, 1);
      intensity = Math.min(rampIn, rampOut) * (calm ? 0.55 : 0.9);
    }

    return {
      kind: "class_blizzard",
      id: toUint32(ev.id),
      seed: seed,
      t0: t0,
      dur: dur,
      elapsed: elapsed,
      remainingS: Math.max(0, dur - Math.max(0, elapsed)),
      startsIn: elapsed < 0 ? -elapsed : 0,
      progress: progress,
      lateJoin: elapsed > 0,
      active: phase === "active",
      phase: phase,
      intensity: intensity,
      goal: goal,
      sharedCaught: Math.min(goal, sharedCaught),
      goalRatio: clamp(sharedCaught / goal, 0, 1),
      goalReached: sharedCaught >= goal,
      activeStarCount: activeCount,
      stars: stars,
      celebrationTarget: { x: CLASS_BLIZZARD_TREE_POS.x, z: CLASS_BLIZZARD_TREE_POS.z },
      sharedOnly: true
    };
  }

  function createClassBlizzardState(ev, opts) {
    opts = opts || {};
    var goal = blizzardGoalForResidents(opts.residentCount, ev && ev.arg);
    return {
      id: toUint32(ev && ev.id || 1),
      seed: normalizeSeed(ev && ev.seed || 1),
      t0: Number(ev && ev.t0) || 0,
      dur: Number(ev && ev.dur) > 0 ? Number(ev.dur) : (opts.calmMode ? CLASS_BLIZZARD_CALM_DUR_S : CLASS_BLIZZARD_DUR_S),
      goal: goal,
      caught: 0,
      caughtIndices: Object.create(null),
      celebrated: false,
      sharedOnly: true
    };
  }

  function catchBlizzardStar(state, starIndex, opts) {
    if (!state) return { ok: false, added: 0, caught: 0, goal: 0, ratio: 0, reachedGoal: false, celebrated: false, treeEvent: null };
    var idx = Math.floor(Number(starIndex));
    if (!isFinite(idx) || idx < 0) {
      return { ok: false, added: 0, caught: state.caught, goal: state.goal, ratio: clamp(state.caught / state.goal, 0, 1), reachedGoal: state.caught >= state.goal, celebrated: false, treeEvent: null };
    }
    var key = String(idx);
    if (state.caughtIndices[key]) {
      return { ok: false, added: 0, caught: state.caught, goal: state.goal, ratio: clamp(state.caught / state.goal, 0, 1), reachedGoal: state.caught >= state.goal, celebrated: false, treeEvent: null };
    }
    // Explicitly ignore any identity fields: strictly shared street total.
    state.caughtIndices[key] = true;
    state.caught = Math.min(state.goal, state.caught + 1);
    var reachedGoal = state.caught >= state.goal;
    var celebratedNow = false;
    var treeEvent = null;
    if (reachedGoal && !state.celebrated) {
      state.celebrated = true;
      celebratedNow = true;
      treeEvent = {
        k: "tree_lighting",
        kind: "tree_lighting",
        id: state.id,
        seed: state.seed,
        t0: Math.floor(Number(opts && opts.serverNowS) || 0),
        dur: TREE_LIGHTING_DUR_S,
        arg: state.goal & 0xff
      };
    }
    return {
      ok: true,
      added: 1,
      caught: state.caught,
      goal: state.goal,
      ratio: clamp(state.caught / state.goal, 0, 1),
      reachedGoal: reachedGoal,
      celebrated: celebratedNow,
      treeEvent: treeEvent,
      sharedOnly: true
    };
  }

  function evaluateEvent(ev, serverNowS, opts) {
    if (!ev) return null;
    var kind = codeToKind(ev.k);
    if (kind === "flyby") return evaluateFlyby(ev, serverNowS, opts);
    if (kind === "squall") return evaluateSquall(ev, serverNowS, opts);
    if (CLASS_EVENT_DEFAULTS[kind]) return evaluateClassEvent(ev, serverNowS, opts);
    var t0 = Number(ev.t0) || 0;
    var dur = Number(ev.dur) || 0;
    var elapsed = (Number(serverNowS) || 0) - t0;
    return {
      kind: kind,
      id: toUint32(ev.id),
      seed: normalizeSeed(ev.seed),
      t0: t0,
      dur: dur,
      elapsed: elapsed,
      remainingS: Math.max(0, dur - Math.max(0, elapsed)),
      lateJoin: elapsed > 0,
      active: elapsed >= 0 && (dur <= 0 || elapsed < dur)
    };
  }

  function hydrateLateJoin(events, serverNowS, opts) {
    var list = Array.isArray(events) ? events : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var st = evaluateEvent(list[i], serverNowS, opts);
      if (st && st.phase !== "ended" && (st.active || st.phase === "pending")) out.push(st);
    }
    return out;
  }

  /* ---------------- Shared-clock Street Scheduler + Claim Ledger (M-23, D78) ----------------
     Server-only signing & payout contract: in browser/client runtimes (window defined or no Node process),
     hmacKey is ignored and createClaimLedger() stays inert (paid: false, coins: 0) so clients cannot
     self-mint coins or hold relay/PHP HMAC secrets. */
  var IS_SERVER_RUNTIME = (
    typeof window === "undefined" &&
    typeof process !== "undefined" &&
    !!(process && process.versions && process.versions.node)
  );

  function createStreetScheduler(cfg) {
    cfg = cfg || {};
    var nextId = toUint32(cfg.startId || 1);
    var nid = toUint32(cfg.nid || 1);
    var layoutIdx = ((Math.floor(Number(cfg.layoutIdx) || 0) % 3) + 3) % 3;
    var flybyEnabled = cfg.flybyEnabled !== false;
    var santaOn = cfg.santaOn !== false;
    var squallEnabled = cfg.squallEnabled !== false;
    var lastFlybyAt = cfg.lastFlybyAt != null ? Number(cfg.lastFlybyAt) : -1e9;
    var nextFlybyAt = cfg.nextFlybyAt != null ? Number(cfg.nextFlybyAt) : null;
    var nextSquallAt = cfg.nextSquallAt != null ? Number(cfg.nextSquallAt) : SQUALL_INTERVAL_S;
    var hmacKey = IS_SERVER_RUNTIME ? (cfg.hmacKey || "") : "";
    var active = [];

    function nextSeed(t0, salt) {
      var s = Math.imul(toUint32(Math.floor(t0 * 1000)), 2654435761) ^ Math.imul(toUint32(nextId + salt), 2246822519) ^ nid;
      return normalizeSeed(s);
    }

    function issueEvent(k, t0, dur, arg, seedOverride) {
      var id = nextId++;
      var seed = seedOverride != null ? normalizeSeed(seedOverride) : nextSeed(t0, kindToCode(k));
      var ev = {
        k: k,
        id: id,
        nid: nid,
        seed: seed,
        t0: t0,
        dur: dur,
        arg: arg || 0
      };
      if (hmacKey) ev.sig = signEventSig(ev, hmacKey);
      active.push(ev);
      return ev;
    }

    function scheduleNextFlyby(fromTimeS, seed) {
      nextFlybyAt = fromTimeS + flybyGapSeconds(seed);
      return nextFlybyAt;
    }

    function tick(serverNowS) {
      var now = Number(serverNowS) || 0;
      var emitted = [];

      if (flybyEnabled) {
        if (nextFlybyAt == null) scheduleNextFlyby(now, nextSeed(now, 11));
        if (now >= nextFlybyAt && now - lastFlybyAt >= FLYBY_GAP_MIN_S) {
          var fev = issueEvent("flyby", now, FLYBY_LIFE_S, layoutIdx & 0x03);
          lastFlybyAt = now;
          scheduleNextFlyby(now, fev.seed);
          emitted.push(fev);
        }
      }

      if (squallEnabled && now >= nextSquallAt) {
        var sev = issueEvent("squall", now, SQUALL_DUR_S, 0);
        nextSquallAt = now + SQUALL_INTERVAL_S;
        emitted.push(sev);
      }

      // Prune expired events
      active = active.filter(function (ev) {
        var limit = ev.k === "flyby" ? FLYBY_LIFE_S : (ev.dur || 120);
        return now < ev.t0 + limit;
      });
      return emitted;
    }

    function triggerFlyby(serverNowS, opts) {
      opts = opts || {};
      if (!flybyEnabled) return { ok: false, reason: "disabled" };
      var now = Number(serverNowS) || 0;
      if (now - lastFlybyAt < FLYBY_GAP_MIN_S) {
        return { ok: false, reason: "cooldown", retryInS: Math.ceil(FLYBY_GAP_MIN_S - (now - lastFlybyAt)) };
      }
      var lead = Math.max(0, Number(opts.leadS) || 0);
      var ev = issueEvent("flyby", now + lead, FLYBY_LIFE_S, layoutIdx & 0x03, opts.seed);
      lastFlybyAt = ev.t0;
      scheduleNextFlyby(ev.t0, ev.seed);
      return { ok: true, event: ev };
    }

    function triggerClassEvent(kind, serverNowS, opts) {
      opts = opts || {};
      var code = codeToKind(kind);
      if (!CLASS_EVENT_DEFAULTS[code]) return { ok: false, reason: "unknown_kind" };
      var now = Number(serverNowS) || 0;
      var lead = Math.max(0, Number(opts.leadS) || 0);
      var dur = Number(opts.dur) > 0 ? Number(opts.dur) : CLASS_EVENT_DEFAULTS[code];
      var arg = opts.arg != null ? Number(opts.arg) : 0;
      if (code === "game_arrow" && typeof opts.gameId === "string") {
        var gi = GAME_IDS.indexOf(opts.gameId);
        arg = gi >= 0 ? gi : 0;
      }
      var ev = issueEvent(code, now + lead, dur, arg, opts.seed);
      return { ok: true, event: ev };
    }

    return {
      tick: tick,
      triggerFlyby: triggerFlyby,
      triggerClassEvent: triggerClassEvent,
      setFlybyEnabled: function (on) { flybyEnabled = !!on; },
      setSantaOn: function (on) { santaOn = !!on; },
      isSantaOn: function () { return santaOn; },
      setLayoutIdx: function (li) { layoutIdx = ((Math.floor(Number(li) || 0) % 3) + 3) % 3; },
      getActive: function (serverNowS, opts) {
        var merged = Object.assign({ santaOn: santaOn, layoutIdx: layoutIdx }, opts || {});
        return hydrateLateJoin(active, serverNowS, merged);
      },
      getActiveRaw: function (serverNowS) {
        var now = Number(serverNowS) || 0;
        return active.filter(function (ev) {
          var limit = ev.k === "flyby" ? FLYBY_LIFE_S : (ev.dur || 120);
          return now < ev.t0 + limit;
        }).slice();
      },
      getNextFlybyAt: function () { return nextFlybyAt; },
      getLastFlybyAt: function () { return lastFlybyAt; }
    };
  }

  function createClaimLedger() {
    if (!IS_SERVER_RUNTIME) {
      // Client-side guard: flyby/squall claims are server-authoritative only; never pay coins locally.
      return {
        claimFlyby: function () {
          return { ok: false, paid: false, reason: "server_only", coins: 0, bonusCoinsEligible: 0 };
        },
        claimSquall: function () {
          return { ok: false, paid: false, reason: "server_only", coins: 0 };
        },
        getPaidToday: function () {
          return { flyby: 0, squall: 0 };
        }
      };
    }
    var byChild = Object.create(null);

    function childRec(childId, dayKey) {
      var k = String(childId);
      var r = byChild[k];
      if (!r) {
        r = {
          day: String(dayKey || ""),
          flybyPaidToday: 0,
          squallPaidToday: 0,
          lastFlybyAt: -1e9,
          claimedEvents: Object.create(null)
        };
        byChild[k] = r;
      } else if (dayKey && String(dayKey) > r.day) {
        r.day = String(dayKey);
        r.flybyPaidToday = 0;
        r.squallPaidToday = 0;
      }
      return r;
    }

    function claimFlyby(req) {
      var childId = req.childId;
      var ev = req.event;
      var token = req.token;
      var key = req.hmacKey;
      var now = Number(req.serverNowS) || 0;
      var dayKey = String(req.dayKey || "");
      var showHoliday = req.santaOn !== false;

      if (!ev || codeToKind(ev.k) !== "flyby") return { ok: false, reason: "bad_event", coins: 0 };
      if (!verifyClaimToken(ev, token, key)) return { ok: false, reason: "bad_token", coins: 0 };
      if (now < Number(ev.t0) || now - Number(ev.t0) > FLYBY_CLAIM_MAX_AGE_S) {
        return { ok: false, reason: "expired", coins: 0 };
      }

      var r = childRec(childId, dayKey);
      var claimKey = "flyby:" + toUint32(ev.id);
      if (r.claimedEvents[claimKey]) return { ok: false, reason: "already_claimed", coins: 0 };

      // 10-minute per-child cooldown enforced across ALL streets (nid-independent)
      if (now - r.lastFlybyAt < FLYBY_COOLDOWN_S) {
        return {
          ok: false,
          reason: "cooldown",
          retryInS: Math.ceil(FLYBY_COOLDOWN_S - (now - r.lastFlybyAt)),
          coins: 0
        };
      }

      r.claimedEvents[claimKey] = true;
      r.lastFlybyAt = now;

      if (r.flybyPaidToday >= FLYBY_MAX_PAID_PER_DAY) {
        return {
          ok: true,
          paid: false,
          reason: "daily_cap_reached",
          coins: 0,
          bonusCoinsEligible: 0,
          paidToday: r.flybyPaidToday,
          rewardKind: showHoliday ? "ornament" : "letter"
        };
      }

      r.flybyPaidToday++;
      return {
        ok: true,
        paid: true,
        coins: FLYBY_PAY_CATCH,
        bonusCoinsEligible: FLYBY_PAY_BONUS,
        paidToday: r.flybyPaidToday,
        rewardKind: showHoliday ? "present" : "supply_package"
      };
    }

    function claimSquall(req) {
      var ev = req.event;
      var now = Number(req.serverNowS) || 0;
      if (!ev || codeToKind(ev.k) !== "squall") return { ok: false, reason: "bad_event", coins: 0 };
      if (!verifyClaimToken(ev, req.token, req.hmacKey)) return { ok: false, reason: "bad_token", coins: 0 };
      if (now < Number(ev.t0) || now - Number(ev.t0) > (Number(ev.dur) || SQUALL_DUR_S) + 60) {
        return { ok: false, reason: "expired", coins: 0 };
      }
      var r = childRec(req.childId, req.dayKey);
      var claimKey = "squall:" + toUint32(ev.id);
      if (r.claimedEvents[claimKey]) return { ok: false, reason: "already_claimed", coins: 0 };
      r.claimedEvents[claimKey] = true;
      if (r.squallPaidToday >= SQUALLS_PAID_PER_DAY) {
        return { ok: true, paid: false, reason: "daily_cap_reached", coins: 0, paidToday: r.squallPaidToday };
      }
      r.squallPaidToday++;
      return { ok: true, paid: true, coins: SQUALL_WARM_PAY, paidToday: r.squallPaidToday };
    }

    return {
      claimFlyby: claimFlyby,
      claimSquall: claimSquall,
      getPaidToday: function (childId, dayKey) {
        var r = childRec(childId, dayKey);
        return { flyby: r.flybyPaidToday, squall: r.squallPaidToday };
      }
    };
  }

  /* ---------------- Neighborhood Tree (M-33, MP-86, D48) ----------------
     Shared total ONLY. Never stores, accepts, or exposes any per-student list, name, ID, or ranking. */
  function treeTargetForResidents(residentCount) {
    var n = clamp(Math.floor(Number(residentCount) || 0), TREE_MIN_RESIDENTS, TREE_MAX_RESIDENTS);
    return n * TREE_LIGHTS_PER_RESIDENT;
  }

  function treeTierForRatio(ratio) {
    if (ratio >= 1) return 4;
    if (ratio >= 0.75) return 3;
    if (ratio >= 0.5) return 2;
    if (ratio >= 0.25) return 1;
    return 0;
  }

  function createNeighborhoodTree(cfg) {
    cfg = cfg || {};
    var residentCount = clamp(Math.floor(Number(cfg.residentCount) || TREE_MIN_RESIDENTS), TREE_MIN_RESIDENTS, TREE_MAX_RESIDENTS);
    var lights = Math.max(0, Math.floor(Number(cfg.lights) || 0));
    var cycle = Math.max(1, Math.floor(Number(cfg.cycle) || 1));
    var giftCoins = cfg.giftCoins != null ? Math.max(0, Math.floor(Number(cfg.giftCoins))) : TREE_GIFT_COINS;
    return {
      neighborhoodId: toUint32(cfg.neighborhoodId || 1),
      residentCount: residentCount,
      lights: lights,
      target: treeTargetForResidents(residentCount),
      cycle: cycle,
      giftCoins: giftCoins,
      celebrationPending: lights >= treeTargetForResidents(residentCount),
      lastCelebratedCycle: 0
    };
  }

  function getTreePublicState(tree) {
    var target = treeTargetForResidents(tree.residentCount);
    var lights = Math.max(0, Math.floor(Number(tree.lights) || 0));
    var ratio = clamp(lights / target, 0, 1);
    return {
      neighborhoodId: toUint32(tree.neighborhoodId),
      residentCount: tree.residentCount,
      lights: lights,
      target: target,
      remaining: Math.max(0, target - lights),
      ratio: ratio,
      tier: treeTierForRatio(ratio),
      full: lights >= target,
      cycle: tree.cycle,
      celebrationPending: !!tree.celebrationPending
    };
  }

  function recordTreeAnswer(tree, input) {
    input = input || {};
    // Explicitly ignore any identity fields (zero per-student attribution or ranking)
    var isResident = !!input.isResident;
    var isCorrect = !!input.isCorrect;
    var count = Math.max(1, Math.floor(Number(input.count) || 1));
    if (!isResident || !isCorrect) {
      return {
        tree: getTreePublicState(tree),
        added: 0,
        celebrated: false,
        event: null,
        residentGift: null
      };
    }

    tree.target = treeTargetForResidents(tree.residentCount);
    tree.lights = Math.max(0, Math.floor(Number(tree.lights) || 0)) + count;

    var celebrated = false;
    var event = null;
    var residentGift = null;
    if (tree.lights >= tree.target && tree.lastCelebratedCycle < tree.cycle) {
      tree.celebrationPending = true;
      tree.lastCelebratedCycle = tree.cycle;
      celebrated = true;
      var t0 = Math.floor(Number(input.serverNowS) || 0);
      event = {
        k: "tree_lighting",
        id: toUint32(input.eventId || tree.cycle),
        nid: toUint32(tree.neighborhoodId),
        seed: normalizeSeed(input.seed || (tree.neighborhoodId * 7919 + tree.cycle)),
        t0: t0,
        dur: TREE_LIGHTING_DUR_S,
        arg: tree.cycle & 0xff
      };
      residentGift = {
        cycle: tree.cycle,
        coins: tree.giftCoins,
        scope: "all_residents"
      };
    }

    return {
      tree: getTreePublicState(tree),
      added: count,
      celebrated: celebrated,
      event: event,
      residentGift: residentGift
    };
  }

  function rollTreeCycle(tree) {
    if (!tree.celebrationPending && tree.lights < tree.target) return getTreePublicState(tree);
    var overflow = Math.max(0, tree.lights - tree.target);
    tree.cycle += 1;
    tree.lights = overflow;
    tree.target = treeTargetForResidents(tree.residentCount);
    tree.celebrationPending = tree.lights >= tree.target;
    return getTreePublicState(tree);
  }

  function updateTreeResidents(tree, residentCount) {
    tree.residentCount = clamp(Math.floor(Number(residentCount) || TREE_MIN_RESIDENTS), TREE_MIN_RESIDENTS, TREE_MAX_RESIDENTS);
    tree.target = treeTargetForResidents(tree.residentCount);
    if (tree.lights >= tree.target && tree.lastCelebratedCycle < tree.cycle) {
      tree.celebrationPending = true;
    }
    return getTreePublicState(tree);
  }

  /* ---------------- Export surface ---------------- */
  var StreetEvents = {
    // Wire & crypto
    EVENT_OP: EVENT_OP,
    EVENT_PAYLOAD_BYTES: EVENT_PAYLOAD_BYTES,
    EVENT_FRAME_BYTES: EVENT_FRAME_BYTES,
    EVENT_SIG_PREFIX: EVENT_SIG_PREFIX,
    EVENT_SIG_PAYLOAD_BYTES: EVENT_SIG_PAYLOAD_BYTES,
    SIG_BYTES: SIG_BYTES,
    EVENT_KIND: EVENT_KIND,
    EVENT_KINDS: EVENT_KINDS,
    KIND_NAMES: KIND_NAMES,
    GAME_IDS: GAME_IDS,
    CLASS_EVENT_DEFAULTS: CLASS_EVENT_DEFAULTS,
    LAYOUT_CLEARINGS: LAYOUT_CLEARINGS,
    SQUALL_CENTERS: SQUALL_CENTERS,
    // Constants
    FLYBY_GAP_MIN_S: FLYBY_GAP_MIN_S,
    FLYBY_GAP_MAX_S: FLYBY_GAP_MAX_S,
    FLYBY_COOLDOWN_S: FLYBY_COOLDOWN_S,
    FLYBY_LIFE_S: FLYBY_LIFE_S,
    FLYBY_PAY_CATCH: FLYBY_PAY_CATCH,
    FLYBY_PAY_BONUS: FLYBY_PAY_BONUS,
    FLYBY_MAX_PAID_PER_DAY: FLYBY_MAX_PAID_PER_DAY,
    FLYBY_CLAIM_MAX_AGE_S: FLYBY_CLAIM_MAX_AGE_S,
    PRESENT_WAIT_S: PRESENT_WAIT_S,
    GIFT_FALL_S: GIFT_FALL_S,
    SQUALL_INTERVAL_S: SQUALL_INTERVAL_S,
    SQUALLS_PAID_PER_DAY: SQUALLS_PAID_PER_DAY,
    SQUALL_WARM_PAY: SQUALL_WARM_PAY,
    SQUALL_FLAKE_PAY: SQUALL_FLAKE_PAY,
    SQUALL_DUR_S: SQUALL_DUR_S,
    SQUALL_CALM_DUR_S: SQUALL_CALM_DUR_S,
    TREE_LIGHTS_PER_RESIDENT: TREE_LIGHTS_PER_RESIDENT,
    TREE_GIFT_COINS: TREE_GIFT_COINS,
    CLASS_BLIZZARD_DUR_S: CLASS_BLIZZARD_DUR_S,
    CLASS_BLIZZARD_CALM_DUR_S: CLASS_BLIZZARD_CALM_DUR_S,
    CLASS_BLIZZARD_STAR_COUNT: CLASS_BLIZZARD_STAR_COUNT,
    CLASS_BLIZZARD_GOAL_BASE: CLASS_BLIZZARD_GOAL_BASE,
    // Pure helpers
    seededRng: seededRng,
    sha256: sha256,
    hmacSha256: hmacSha256,
    bytesToHex: bytesToHex,
    hexToBytes: hexToBytes,
    constantTimeEqual: constantTimeEqual,
    buildEventSigPayload: buildEventSigPayload,
    signEventSig: signEventSig,
    signClaimToken: signClaimToken,
    verifyClaimToken: verifyClaimToken,
    encodeEventFrame: encodeEventFrame,
    decodeEventFrame: decodeEventFrame,
    // Fly-by & squall & class events
    getLayoutClearings: getLayoutClearings,
    getFlybyTheme: getFlybyTheme,
    buildFlybyPlan: buildFlybyPlan,
    flybyGapSeconds: flybyGapSeconds,
    evaluateFlyby: evaluateFlyby,
    evaluateSquall: evaluateSquall,
    evaluateClassEvent: evaluateClassEvent,
    evaluateClassBlizzard: evaluateClassBlizzard,
    blizzardGoalForResidents: blizzardGoalForResidents,
    createClassBlizzardState: createClassBlizzardState,
    catchBlizzardStar: catchBlizzardStar,
    evaluateEvent: evaluateEvent,
    hydrateLateJoin: hydrateLateJoin,
    createStreetScheduler: createStreetScheduler,
    createClaimLedger: createClaimLedger,
    // Neighborhood Tree (M-33)
    treeTargetForResidents: treeTargetForResidents,
    treeTierForRatio: treeTierForRatio,
    createNeighborhoodTree: createNeighborhoodTree,
    getTreePublicState: getTreePublicState,
    recordTreeAnswer: recordTreeAnswer,
    rollTreeCycle: rollTreeCycle,
    updateTreeResidents: updateTreeResidents
  };

  SD.StreetEvents = StreetEvents;
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = StreetEvents;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
