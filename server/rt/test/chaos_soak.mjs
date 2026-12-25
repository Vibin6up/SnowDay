/**
 * Snow Day RT relay load, chaos & soak suite (Wave 4 #18).
 * Runs entirely on loopback (127.0.0.1:0) with runtime-generated Ed25519 keys.
 *
 * Default fast CI mode:
 *   - Phase 1: 200 concurrent virtual students across 20 rooms of 10
 *   - Phase 2: 4 x 31 (124) big-room classroom burst
 *   - Mid-session abrupt TCP socket kill (socket.destroy()) + resume-key
 *     reconnect restoring exact slot with zero LEAVE/JOIN churn & no duplicates.
 *   - Asserts tick p99 latency, memory delta (<25 MB drift), zero dropped room
 *     state, and clean teardown of all sockets and rooms.
 *
 * Usage:
 *   node server/rt/test/chaos_soak.mjs
 *   node server/rt/test/chaos_soak.mjs --bots 1000 --duration 10
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { existsSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";

const LOCAL_RT_DIR = new URL("../", import.meta.url);
const SIBLING_RT_DIR = new URL("../../../../wt-mp-relay/server/rt/", import.meta.url);
const RT_DIR = existsSync(fileURLToPath(new URL("index.js", LOCAL_RT_DIR)))
  ? LOCAL_RT_DIR
  : SIBLING_RT_DIR;

const { createRelayServer } = await import(new URL("index.js", RT_DIR).href);
const {
  MOVE_FLAGS,
  OP_C2S,
  OP_S2C,
  PROTO_VERSION,
  assertNoTextSchema,
  decodeServerFrame,
  encodeClientFrame,
} = await import(new URL("proto.js", RT_DIR).href);
const { signTicket } = await import(new URL("ticket.js", RT_DIR).href);

const GOOD_ORIGIN = "https://play.snowday.example";

function parseArgs(argv) {
  const opts = {
    bots: 200,
    rooms: null,
    durationSec: 4,
    tickMs: 100,
    maxP99Ms: 50,
    maxMemDriftMb: 25,
    resumeHoldMs: 1500,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--bots" && argv[i + 1]) opts.bots = Number(argv[++i]);
    else if (a === "--rooms" && argv[i + 1]) opts.rooms = Number(argv[++i]);
    else if (a === "--duration" && argv[i + 1]) opts.durationSec = Number(argv[++i]);
    else if (a === "--tick-ms" && argv[i + 1]) opts.tickMs = Number(argv[++i]);
    else if (a === "--max-p99-ms" && argv[i + 1]) opts.maxP99Ms = Number(argv[++i]);
    else if (a === "--max-mem-drift-mb" && argv[i + 1]) opts.maxMemDriftMb = Number(argv[++i]);
  }
  if (!opts.rooms) opts.rooms = Math.max(1, Math.ceil(opts.bots / 10));
  if (!Number.isInteger(opts.bots) || opts.bots < 2) throw new Error("--bots must be >= 2");
  if (!Number.isInteger(opts.rooms) || opts.rooms < 1) throw new Error("--rooms must be >= 1");
  return opts;
}

function makeKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    publicKey,
    privateKey,
    pubPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

function makeClaims({ uid, nid, cap, homeLot = 1 }) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    jti: `jti-${crypto.randomBytes(8).toString("hex")}`,
    iat: nowSec,
    exp: nowSec + 55,
    uid,
    cid: `c${nid}`,
    nid,
    home_lot: homeLot,
    cap,
    role: "student",
    vis: 0,
    social: "on",
    watch: false,
    resident: false,
    calm: false,
  };
}

function encodeClientWsFrame(opcode, payloadBuf) {
  const body = payloadBuf ? Buffer.from(payloadBuf) : Buffer.alloc(0);
  const len = body.length;
  const mask = crypto.randomBytes(4);
  let header;
  if (len <= 125) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) masked[i] = body[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, masked]);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toMb(bytes) {
  return Number((bytes / (1024 * 1024)).toFixed(2));
}

function connectWs(wsUrl, openSockets) {
  const u = new URL(wsUrl);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: `${u.pathname}${u.search}`,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64"),
        Origin: GOOD_ORIGIN,
      },
      agent: false,
    });

    req.once("response", (res) => {
      res.resume();
      reject(new Error(`WS upgrade rejected: HTTP ${res.statusCode}`));
    });
    req.once("error", reject);
    req.once("upgrade", (_res, socket, head) => {
      openSockets.add(socket);
      let rx = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let closed = false;
      let closeCode = null;
      const msgListeners = [];
      const closeListeners = [];

      const emitClose = (code) => {
        if (closed) return;
        closed = true;
        closeCode = code;
        for (const fn of closeListeners) fn(code);
      };

      const drain = () => {
        while (!closed && rx.length >= 2) {
          const opcode = rx[0] & 0x0f;
          let len = rx[1] & 0x7f;
          let off = 2;
          if (len === 126) {
            if (rx.length < 4) return;
            len = rx.readUInt16BE(2);
            off = 4;
          } else if (len === 127) {
            if (rx.length < 10) return;
            len = Number(rx.readBigUInt64BE(2));
            off = 10;
          }
          if (rx.length < off + len) return;
          const payload = Buffer.from(rx.subarray(off, off + len));
          rx = rx.subarray(off + len);
          if (opcode === 0x08) {
            const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
            emitClose(code);
            if (!socket.destroyed) socket.destroy();
            return;
          }
          if (opcode === 0x09) {
            if (!socket.destroyed) socket.write(encodeClientWsFrame(0x0a, payload));
            continue;
          }
          if (opcode === 0x02) {
            for (const fn of msgListeners) fn(payload);
          }
        }
      };

      socket.setNoDelay(true);
      socket.on("data", (chunk) => {
        rx = rx.length ? Buffer.concat([rx, chunk]) : chunk;
        drain();
      });
      socket.on("end", () => emitClose(closeCode ?? 1006));
      socket.on("close", () => {
        openSockets.delete(socket);
        emitClose(closeCode ?? 1006);
      });
      socket.on("error", () => emitClose(closeCode ?? 1006));

      resolve({
        sendBinary(buf) {
          if (!closed && !socket.destroyed) socket.write(encodeClientWsFrame(0x02, buf));
        },
        onMessage(fn) {
          msgListeners.push(fn);
        },
        onClose(fn) {
          closeListeners.push(fn);
        },
        close(code = 1000) {
          if (closed || socket.destroyed) return;
          const p = Buffer.allocUnsafe(2);
          p.writeUInt16BE(code, 0);
          socket.write(encodeClientWsFrame(0x08, p));
          socket.end();
        },
        destroy() {
          if (!socket.destroyed) socket.destroy();
          emitClose(closeCode ?? 1006);
        },
        isClosed() {
          return closed;
        },
      });

      if (rx.length) drain();
    });
    req.end();
  });
}

function attachBotHandlers(bot) {
  bot.ws.onMessage((buf) => {
    let msg;
    try {
      msg = decodeServerFrame(buf);
    } catch {
      bot.decodeErrors += 1;
      return;
    }
    if (msg.op === OP_S2C.WELCOME) {
      bot.slot = msg.you;
      bot.resumeKey = msg.key;
      bot.welcomeCount += 1;
      bot.lastWelcome = msg;
      const slots = new Set();
      const uids = new Set();
      for (const p of msg.people) {
        if (slots.has(p.slot) || uids.has(p.uid)) bot.duplicateRoster += 1;
        slots.add(p.slot);
        uids.add(p.uid);
      }
      if (bot.onWelcome) {
        const fn = bot.onWelcome;
        bot.onWelcome = null;
        fn(msg);
      }
    } else if (msg.op === OP_S2C.SNAP) {
      bot.snapCount += 1;
      const seenInSnap = new Set();
      for (const e of msg.ents) {
        if (seenInSnap.has(e.slot)) bot.duplicateSnapSlot += 1;
        seenInSnap.add(e.slot);
        bot.seenSlots.add(e.slot);
        bot.lastPosBySlot.set(e.slot, { x: e.x, z: e.z });
      }
    } else if (msg.op === OP_S2C.JOIN) {
      bot.joinEvents.push(msg.person);
    } else if (msg.op === OP_S2C.LEAVE) {
      bot.leaveEvents.push({ slot: msg.slot, why: msg.why });
    } else if (msg.op === OP_S2C.BYE) {
      bot.byeCodes.push(msg.code);
    }
  });
  bot.ws.onClose((code) => {
    if (!bot.intentionalClose && !bot.killingForChaos) bot.unexpectedCloses.push(code);
  });
}

async function connectBot({ server, keys, uid, nid, cap, homeLot, openSockets, resumeKey = null }) {
  const ws = await connectWs(server.url, openSockets);
  const bot = {
    uid,
    nid,
    cap,
    homeLot,
    ws,
    slot: null,
    resumeKey: null,
    welcomeCount: 0,
    lastWelcome: null,
    snapCount: 0,
    seenSlots: new Set(),
    lastPosBySlot: new Map(),
    joinEvents: [],
    leaveEvents: [],
    byeCodes: [],
    unexpectedCloses: [],
    duplicateRoster: 0,
    duplicateSnapSlot: 0,
    decodeErrors: 0,
    intentionalClose: false,
    killingForChaos: false,
    angle: (homeLot * 0.7) % (Math.PI * 2),
    onWelcome: null,
  };
  const welcomePromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`WELCOME timeout for ${uid} in room ${nid}`)), 5000);
    bot.onWelcome = (msg) => {
      clearTimeout(timer);
      resolve(msg);
    };
  });
  attachBotHandlers(bot);
  const ticket = signTicket(makeClaims({ uid, nid, cap, homeLot }), keys.privateKey, "k1");
  ws.sendBinary(
    encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: 1,
      vis: 0,
      resume: resumeKey || undefined,
      ticket,
    })
  );
  await welcomePromise;
  return bot;
}

async function connectBotsBatched(specs, batchSize, server, keys, openSockets) {
  const out = [];
  for (let i = 0; i < specs.length; i += batchSize) {
    const slice = specs.slice(i, i + batchSize);
    const connected = await Promise.all(
      slice.map((s) => connectBot({ server, keys, openSockets, ...s }))
    );
    out.push(...connected);
  }
  return out;
}

async function reconnectWithResume(bot, server, keys, openSockets) {
  const savedSlot = bot.slot;
  const savedKey = Buffer.from(bot.resumeKey);
  bot.killingForChaos = true;
  bot.ws.destroy();
  await sleep(150);

  const ws2 = await connectWs(server.url, openSockets);
  bot.ws = ws2;
  bot.killingForChaos = false;
  const welcomePromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Resume WELCOME timeout for ${bot.uid}`)), 5000);
    bot.onWelcome = (msg) => {
      clearTimeout(timer);
      resolve(msg);
    };
  });
  attachBotHandlers(bot);
  const ticket = signTicket(
    makeClaims({ uid: bot.uid, nid: bot.nid, cap: bot.cap, homeLot: bot.homeLot }),
    keys.privateKey,
    "k1"
  );
  ws2.sendBinary(
    encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: 1,
      vis: 0,
      resume: savedKey,
      ticket,
    })
  );
  const w = await welcomePromise;
  assert.equal(w.you, savedSlot, `Resume for ${bot.uid} changed slot ${savedSlot} -> ${w.you}`);
  const matches = w.people.filter((p) => p.uid === bot.uid);
  assert.equal(matches.length, 1, `Duplicate avatar after resume for ${bot.uid}: ${matches.length}`);
  return savedSlot;
}

function stepBots(bots, stepIdx) {
  for (let i = 0; i < bots.length; i++) {
    const b = bots[i];
    if (b.ws.isClosed() || b.killingForChaos) continue;
    b.angle += 0.14;
    // Orbit slowly inside safe world bounds (radius <= 2000 cm, speed ~6 u/s << 27 u/s cap)
    const radius = 600 + ((i % 10) * 140);
    const x = Math.round(Math.cos(b.angle) * radius);
    const z = Math.round(Math.sin(b.angle) * radius);
    const yaw = Math.floor(((b.angle / (Math.PI * 2)) * 256) % 256);
    b.ws.sendBinary(
      encodeClientFrame(OP_C2S.MOVE, { x, z, yaw, flags: MOVE_FLAGS.MOVE, speed: 60 })
    );
    if ((stepIdx + i) % 16 === 0) {
      b.ws.sendBinary(encodeClientFrame(OP_C2S.EMOTE, { emote: (stepIdx % 12) + 1 }));
    }
    if ((stepIdx + i) % 20 === 0) {
      b.ws.sendBinary(encodeClientFrame(OP_C2S.PING, { tClient: stepIdx & 0xffff }));
    }
  }
}

async function waitForEmptyRooms(server, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const st = server.stats();
    if (st.rooms === 0 && st.visible === 0 && st.observers === 0 && st.totalConns === 0) {
      return st;
    }
    await sleep(100);
  }
  return server.stats();
}

async function runPhase({
  label,
  server,
  keys,
  openSockets,
  roomSpecs,
  durationSec,
  maxP99Ms,
  maxMemDriftMb,
  resumeHoldMs,
  batchSize = 50,
  chaosLimit = 25,
  verifyFullRoomSlots = false,
}) {
  const specs = [];
  for (const r of roomSpecs) {
    for (let k = 0; k < r.size; k++) {
      specs.push({
        uid: `${label[0]}${r.nid}_${k}`,
        nid: r.nid,
        cap: r.cap,
        homeLot: (k % 12) + 1,
      });
    }
  }
  const totalBots = specs.length;
  const beforeReconnects = server.stats().reconnects;

  const bots = await connectBotsBatched(specs, batchSize, server, keys, openSockets);

  // Verify room & visible counts right after connect
  const postJoinStats = server.stats();
  assert.equal(postJoinStats.rooms, roomSpecs.length, `${label}: room count mismatch`);
  assert.equal(postJoinStats.visible, totalBots, `${label}: visible count mismatch`);
  assert.equal(postJoinStats.totalConns, totalBots, `${label}: totalConns mismatch`);
  for (const r of roomSpecs) {
    const room = server.rooms.get(r.nid);
    assert.ok(room, `${label}: room ${r.nid} missing`);
    assert.equal(room.stats().visible, r.size, `${label}: room ${r.nid} size mismatch`);
  }

  // Warmup ticks to settle JIT/buffers before memory baseline
  for (let s = 0; s < 3; s++) {
    stepBots(bots, s);
    await sleep(200);
  }
  const baseMem = process.memoryUsage();
  const baseSnaps = bots.reduce((acc, b) => acc + b.snapCount, 0);

  // Active soak
  const stepCount = Math.max(4, Math.ceil((durationSec * 1000) / 200));
  for (let s = 0; s < stepCount; s++) {
    stepBots(bots, s + 3);
    await sleep(200);
  }

  // Chaos: pick 1 victim + 1 witness per room (up to chaosLimit victims)
  const victims = [];
  const witnessesByNid = new Map();
  for (const r of roomSpecs) {
    const members = bots.filter((b) => b.nid === r.nid);
    if (members.length < 2) continue;
    if (victims.length < chaosLimit) {
      victims.push(members[0]);
      witnessesByNid.set(r.nid, members[1]);
    }
  }

  // Record witness churn baseline right before abrupt kills
  const churnBaseline = new Map();
  for (const v of victims) {
    const w = witnessesByNid.get(v.nid);
    churnBaseline.set(v.nid, {
      joinLen: w.joinEvents.length,
      leaveLen: w.leaveEvents.length,
      slot: v.slot,
      uid: v.uid,
    });
  }

  // Kill all victims abruptly in parallel and verify hold + resume-key restore
  const killDone = victims.map(async (v) => {
    await reconnectWithResume(v, server, keys, openSockets);
  });
  await Promise.all(killDone);

  // Step briefly after resume so resumed avatars emit fresh SNAP updates
  for (let s = 0; s < 3; s++) {
    stepBots(bots, stepCount + s + 3);
    await sleep(200);
  }

  // Verify zero LEAVE/JOIN churn on witnesses during resume hold window
  for (const [nid, snap] of churnBaseline) {
    const w = witnessesByNid.get(nid);
    const newLeaves = w.leaveEvents.slice(snap.leaveLen).filter((e) => e.slot === snap.slot);
    const newJoins = w.joinEvents.slice(snap.joinLen).filter((p) => p.uid === snap.uid);
    assert.equal(newLeaves.length, 0, `${label}: witness in room ${nid} saw LEAVE during resume`);
    assert.equal(newJoins.length, 0, `${label}: witness in room ${nid} saw JOIN during resume`);
  }

  const endStats = server.stats();
  const endMem = process.memoryUsage();
  const heapDeltaMb = toMb(endMem.heapUsed - baseMem.heapUsed);
  const rssDeltaMb = toMb(endMem.rss - baseMem.rss);
  const reconnectDelta = endStats.reconnects - beforeReconnects;
  const totalSnaps = bots.reduce((acc, b) => acc + b.snapCount, 0) - baseSnaps;

  assert.equal(endStats.rooms, roomSpecs.length, `${label}: dropped room during soak`);
  assert.equal(endStats.visible, totalBots, `${label}: dropped player state during soak`);
  assert.equal(reconnectDelta, victims.length, `${label}: expected ${victims.length} reconnects, got ${reconnectDelta}`);
  assert.ok(endStats.tickP99Ms < maxP99Ms, `${label}: tick p99 ${endStats.tickP99Ms} ms >= ${maxP99Ms} ms`);
  assert.ok(heapDeltaMb < maxMemDriftMb, `${label}: heap drift ${heapDeltaMb} MB >= ${maxMemDriftMb} MB`);
  assert.ok(rssDeltaMb < maxMemDriftMb, `${label}: rss drift ${rssDeltaMb} MB >= ${maxMemDriftMb} MB`);

  let maxSeenInRoom = 0;
  for (const b of bots) {
    assert.equal(b.decodeErrors, 0, `${label}: decode errors on ${b.uid}`);
    assert.equal(b.duplicateRoster, 0, `${label}: duplicate roster entries on ${b.uid}`);
    assert.equal(b.duplicateSnapSlot, 0, `${label}: duplicate SNAP slots on ${b.uid}`);
    assert.equal(b.unexpectedCloses.length, 0, `${label}: unexpected closes on ${b.uid}: ${b.unexpectedCloses}`);
    assert.equal(b.byeCodes.length, 0, `${label}: unexpected BYE on ${b.uid}: ${b.byeCodes}`);
    assert.ok(b.snapCount > 0, `${label}: bot ${b.uid} received zero SNAP frames`);
    if (b.seenSlots.size > maxSeenInRoom) maxSeenInRoom = b.seenSlots.size;
  }

  if (verifyFullRoomSlots) {
    for (const r of roomSpecs) {
      const members = bots.filter((b) => b.nid === r.nid);
      const union = new Set();
      for (const m of members) for (const slot of m.seenSlots) union.add(slot);
      assert.equal(union.size, r.size, `${label}: room ${r.nid} SNAP slot coverage ${union.size} !== ${r.size}`);
    }
  }

  // Cleanly close all sockets and verify hold expiration + zero leaked rooms/conns
  for (const b of bots) {
    b.intentionalClose = true;
    b.ws.close(1000);
  }
  const teardownStats = await waitForEmptyRooms(server, resumeHoldMs + 2500);
  assert.equal(teardownStats.totalConns, 0, `${label}: leaked connections: ${teardownStats.totalConns}`);
  assert.equal(teardownStats.rooms, 0, `${label}: leaked rooms: ${teardownStats.rooms}`);
  assert.equal(teardownStats.visible, 0, `${label}: leaked visible slots: ${teardownStats.visible}`);

  return {
    phase: label,
    bots: totalBots,
    rooms: roomSpecs.length,
    tickP50Ms: endStats.tickP50Ms,
    tickP99Ms: endStats.tickP99Ms,
    heapDeltaMb,
    rssDeltaMb,
    baseHeapMb: toMb(baseMem.heapUsed),
    endHeapMb: toMb(endMem.heapUsed),
    baseRssMb: toMb(baseMem.rss),
    endRssMb: toMb(endMem.rss),
    snapsDuringSoak: totalSnaps,
    chaosReconnects: reconnectDelta,
    maxSeenSlotsPerBot: maxSeenInRoom,
    teardownRooms: teardownStats.rooms,
    teardownConns: teardownStats.totalConns,
  };
}

async function main() {
  assertNoTextSchema();
  const opts = parseArgs(process.argv.slice(2));
  const keys = makeKeyPair();
  const openSockets = new Set();
  const capacity = Math.max(opts.bots + 500, 1500);

  const server = createRelayServer({
    host: "127.0.0.1",
    port: 0,
    publicKeys: { k1: keys.pubPem },
    hmacSecret: crypto.randomBytes(24).toString("hex"),
    allowedOrigins: [GOOD_ORIGIN],
    allowNoOrigin: false,
    perIpMax: capacity,
    newConnPerSecPerIp: capacity,
    maxTotal: capacity + 500,
    tickMs: opts.tickMs,
    resumeHoldMs: opts.resumeHoldMs,
    quietLogs: true,
  });

  const t0 = Date.now();
  try {
    await server.start();

    // Phase 1: Main room swarm (default 200 bots across 20 rooms of 10; scalable via --bots 1000)
    const perRoomBase = Math.floor(opts.bots / opts.rooms);
    const rem = opts.bots % opts.rooms;
    const swarmRooms = Array.from({ length: opts.rooms }, (_, idx) => {
      const size = perRoomBase + (idx < rem ? 1 : 0);
      return { nid: 100 + idx, size, cap: Math.max(10, size) };
    }).filter((r) => r.size > 0);

    const swarmResult = await runPhase({
      label: `swarm_${opts.bots}`,
      server,
      keys,
      openSockets,
      roomSpecs: swarmRooms,
      durationSec: opts.durationSec,
      maxP99Ms: opts.maxP99Ms,
      maxMemDriftMb: opts.maxMemDriftMb,
      resumeHoldMs: opts.resumeHoldMs,
      batchSize: opts.bots >= 500 ? 100 : 50,
      chaosLimit: Math.min(25, swarmRooms.length),
    });

    // Phase 2: 4 x 31 big-room burst test (124 concurrent bots)
    const bigRooms = [0, 1, 2, 3].map((i) => ({ nid: 900 + i, size: 31, cap: 31 }));
    const bigRoomResult = await runPhase({
      label: "bigroom_4x31",
      server,
      keys,
      openSockets,
      roomSpecs: bigRooms,
      durationSec: Math.min(opts.durationSec, 2),
      maxP99Ms: opts.maxP99Ms,
      maxMemDriftMb: opts.maxMemDriftMb,
      resumeHoldMs: opts.resumeHoldMs,
      batchSize: 124,
      chaosLimit: 4,
      verifyFullRoomSlots: true,
    });

    console.log(
      JSON.stringify({
        ok: true,
        suite: "chaos_soak",
        elapsedMs: Date.now() - t0,
        phases: [swarmResult, bigRoomResult],
      })
    );
  } finally {
    for (const sock of openSockets) {
      if (!sock.destroyed) sock.destroy();
    }
    openSockets.clear();
    // ws_server.js does not call closeAllConnections() or destroy server-side
    // upgrade sockets on abrupt client RST, so bound shutdown wait here.
    let shutdownTimer;
    await Promise.race([
      server.shutdown().finally(() => clearTimeout(shutdownTimer)),
      new Promise((resolve) => {
        shutdownTimer = setTimeout(resolve, 500);
      }),
    ]);
  }
}

await main();
