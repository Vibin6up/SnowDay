/**
 * Snow Day realtime relay server entrypoint (step3-multiplayer-spec.md §1, §3, §5, §6).
 * Endpoints:
 *   GET  /healthz          public { ok, v, uptime }
 *   GET  /stats            HMAC-signed aggregate counts
 *   POST /internal/kick    HMAC-signed immediate kick
 *   POST /internal/mod     HMAC-signed moderation (eyes_up/release/quiet/unquiet/send_home/gather/kick)
 *   POST /internal/event   HMAC-signed room/class broadcast event
 *   POST /poll             HTTPS binary long-poll fallback (5 Hz, 200 ms coalesce)
 *   WS   /*                RFC 6455 binary WebSocket (10 Hz shared batched SNAP)
 */
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  CLOSE,
  LEAVE_WHY,
  OP_C2S,
  PROTO_VERSION,
  assertNoTextSchema,
  decodeClientFrame,
  encodeBye,
} from "./proto.js";
import { createTicketVerifier } from "./ticket.js";
import { createRoom } from "./room.js";
import { createWsHttpServer, resolveClientIp } from "./ws_server.js";
import { createPollManager } from "./poll.js";

const DEFAULT_HELLO_TIMEOUT_MS = 5_000;
const DEFAULT_REFRESH_REQUIRED_MS = 15 * 60 * 1000;
const HMAC_SKEW_SEC = 60;
const INTERNAL_REPLAY_MAX = 4096;
const TICK_SAMPLE_CAP = 1024;

function readJsonBody(req, maxBytes = 16_384) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error("body_too_large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks, total).toString("utf8");
      if (!raw) {
        resolve({ raw, json: {} });
        return;
      }
      try {
        const json = JSON.parse(raw);
        if (!json || typeof json !== "object" || Array.isArray(json)) {
          reject(new Error("bad_json"));
          return;
        }
        resolve({ raw, json });
      } catch {
        reject(new Error("bad_json"));
      }
    });
    req.on("error", reject);
  });
}

function writeJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Content-Length": String(body.length),
  });
  res.end(body);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Number(sorted[idx].toFixed(3));
}

export function createDailyHasher() {
  let day = new Date().toISOString().slice(0, 10);
  let salt = crypto.randomBytes(32);

  return function hashValue(val, nowDate = new Date()) {
    const curDay = nowDate.toISOString().slice(0, 10);
    if (curDay !== day) {
      day = curDay;
      salt = crypto.randomBytes(32);
    }
    return crypto.createHash("sha256").update(salt).update(":").update(String(val || "")).digest("hex").slice(0, 12);
  };
}

export function signInternalRequest(hmacSecret, method, path, bodyStr, tsSec = Math.floor(Date.now() / 1000)) {
  const canonical = `${tsSec}\n${method.toUpperCase()}\n${path}\n${bodyStr}`;
  const sig = crypto.createHmac("sha256", hmacSecret).update(canonical).digest("hex");
  return { "X-SD-Timestamp": String(tsSec), "X-SD-Signature": sig };
}

export function createInternalReplayCache({ maxEntries = INTERNAL_REPLAY_MAX } = {}) {
  const seen = new Map(); // sigLowerHex -> expiresAtSec

  function prune(nowSec) {
    for (const [k, exp] of seen) {
      if (exp <= nowSec) seen.delete(k);
    }
  }

  return {
    checkAndRecord(sigHex, expiresAtSec, nowSec = Math.floor(Date.now() / 1000)) {
      prune(nowSec);
      const key = String(sigHex || "").toLowerCase();
      if (!key || seen.has(key)) return false;
      while (seen.size >= maxEntries) {
        const oldest = seen.keys().next().value;
        if (oldest === undefined) break;
        seen.delete(oldest);
      }
      seen.set(key, expiresAtSec);
      return true;
    },
    size() {
      return seen.size;
    },
  };
}

export function verifyInternalRequest(
  hmacSecret,
  req,
  path,
  bodyStr,
  nowSec = Math.floor(Date.now() / 1000),
  replayCache = null
) {
  const tsRaw = String(req.headers["x-sd-timestamp"] || "");
  const sigRaw = String(req.headers["x-sd-signature"] || "");
  if (!/^\d+$/.test(tsRaw) || !/^[0-9a-f]{64}$/i.test(sigRaw)) return false;
  const ts = Number(tsRaw);
  if (Math.abs(nowSec - ts) > HMAC_SKEW_SEC) return false;
  const canonical = `${ts}\n${(req.method || "GET").toUpperCase()}\n${path}\n${bodyStr}`;
  const expected = crypto.createHmac("sha256", hmacSecret).update(canonical).digest();
  const actual = Buffer.from(sigRaw, "hex");
  if (expected.length !== actual.length) return false;
  if (!crypto.timingSafeEqual(expected, actual)) return false;
  if (replayCache) {
    const expiresAtSec = ts + HMAC_SKEW_SEC + 1;
    if (!replayCache.checkAndRecord(sigRaw, expiresAtSec, nowSec)) return false;
  }
  return true;
}

export function createRelayServer({
  host = "127.0.0.1",
  port = 8080,
  publicKeys = {},
  hmacSecret = "",
  allowedOrigins = [],
  allowNoOrigin = false,
  devAnyOrigin = false,
  perIpMax = 300,
  newConnPerSecPerIp = 20,
  maxTotal = 2000,
  tickMs = 100,
  helloTimeoutMs = DEFAULT_HELLO_TIMEOUT_MS,
  refreshRequiredMs = DEFAULT_REFRESH_REQUIRED_MS,
  resumeHoldMs = 30_000,
  pollHoldMs = 25_000,
  pollCoalesceMs = 200,
  pollDeadTimeoutMs = 45_000,
  pingIntervalMs = 20_000,
  pongTimeoutMs = 45_000,
  quietLogs = false,
  onMatchResult = null,
  matchOptions = {},
  nowFn = () => Date.now(),
} = {}) {
  assertNoTextSchema();

  const effectiveHmac = hmacSecret || crypto.randomBytes(32).toString("hex");
  const internalReplay = createInternalReplayCache();
  const verifier = createTicketVerifier({ publicKeys, nowFn });
  const hashDaily = createDailyHasher();
  const startedAt = Date.now();
  const rooms = new Map(); // nid -> room
  const transportState = new WeakMap(); // transport -> { helloDone, helloTimer, session, room }
  const tickSamples = [];
  let shuttingDown = false;

  function logEvent(evt, meta = {}) {
    if (quietLogs) return;
    const safe = { t: new Date().toISOString(), evt };
    if (meta.nid !== undefined) safe.n = hashDaily(`nid:${meta.nid}`);
    if (meta.why !== undefined) safe.why = meta.why;
    if (meta.code !== undefined) safe.code = meta.code;
    if (meta.uid) safe.u = hashDaily(meta.uid);
    // Zero IPs, names, DB ints, emails, tickets, or question data.
    process.stdout.write(JSON.stringify(safe) + "\n");
  }

  function getOrCreateRoom(nid, cid, cap) {
    let room = rooms.get(nid);
    if (!room) {
      room = createRoom({
        nid,
        cid,
        cap,
        hmacSecret: effectiveHmac,
        resumeHoldMs,
        onLog: logEvent,
        onMatchResult,
        matchOptions,
        nowFn,
      });
      rooms.set(nid, room);
    }
    return room;
  }

  function sendByeAndClose(transport, code, retryIn = 0) {
    try {
      transport.send(encodeBye(code, retryIn));
    } catch {
      // ignore
    }
    transport.close(code, String(code));
  }

  function onTransportOpen(transport) {
    const st = {
      helloDone: false,
      session: null,
      room: null,
      helloTimer: setTimeout(() => {
        if (!st.helloDone) {
          sendByeAndClose(transport, CLOSE.BAD_TICKET);
        }
      }, helloTimeoutMs),
    };
    st.helloTimer.unref();
    transportState.set(transport, st);
  }

  function onTransportMessage(transport, rawBuf) {
    const st = transportState.get(transport);
    if (!st) return;

    const decoded = decodeClientFrame(rawBuf);
    if (!decoded.ok) {
      logEvent("proto_err", { code: CLOSE.PROTO_ERR });
      sendByeAndClose(transport, CLOSE.PROTO_ERR);
      return;
    }
    const frame = decoded.frame;

    if (!st.helloDone) {
      if (frame.op !== OP_C2S.HELLO) {
        sendByeAndClose(transport, CLOSE.PROTO_ERR);
        return;
      }
      clearTimeout(st.helloTimer);
      st.helloTimer = null;
      if (frame.v !== PROTO_VERSION) {
        sendByeAndClose(transport, CLOSE.OLD_PROTO);
        return;
      }
      const checked = verifier.verify(frame.ticket, frame.vis);
      if (!checked.ok) {
        logEvent("bad_ticket", { code: CLOSE.BAD_TICKET });
        sendByeAndClose(transport, CLOSE.BAD_TICKET);
        return;
      }
      const room = getOrCreateRoom(checked.claims.nid, checked.claims.cid, checked.claims.cap);
      const joined = room.join({
        claims: checked.claims,
        transport,
        sub: frame.sub,
        resumeKey: frame.resume,
        isPoll: Boolean(transport.isPoll),
      });
      if (!joined.ok) {
        if (room.isEmpty()) rooms.delete(room.nid);
        sendByeAndClose(transport, joined.closeCode || CLOSE.ROOM_FULL, 5);
        return;
      }
      st.helloDone = true;
      st.session = joined.session;
      st.room = room;
      return;
    }

    if (frame.op === OP_C2S.HELLO) {
      sendByeAndClose(transport, CLOSE.PROTO_ERR);
      return;
    }

    if (frame.op === OP_C2S.TICKET) {
      const checked = verifier.verify(frame.ticket, frame.vis);
      if (!checked.ok || checked.claims.uid !== st.session.claims.uid) {
        sendByeAndClose(transport, CLOSE.BAD_TICKET);
        return;
      }
      if (checked.claims.nid !== st.room.nid) {
        // Room switch requested via fresh ticket: move cleanly to target room.
        const oldRoom = st.room;
        oldRoom.disconnect(st.session, { allowHold: false, why: LEAVE_WHY.MOVED });
        if (oldRoom.isEmpty()) rooms.delete(oldRoom.nid);
        const nextRoom = getOrCreateRoom(checked.claims.nid, checked.claims.cid, checked.claims.cap);
        const joined = nextRoom.join({
          claims: checked.claims,
          transport,
          sub: st.session.sub,
          isPoll: Boolean(transport.isPoll),
        });
        if (!joined.ok) {
          if (nextRoom.isEmpty()) rooms.delete(nextRoom.nid);
          st.room = null;
          st.session = null;
          sendByeAndClose(transport, joined.closeCode || CLOSE.ROOM_FULL, 5);
          return;
        }
        st.room = nextRoom;
        st.session = joined.session;
        return;
      }
      st.room.swapVisibility(st.session, checked.claims);
      return;
    }

    st.room.handleFrame(st.session, frame, nowFn());
  }

  function onTransportClose(transport, code) {
    const st = transportState.get(transport);
    if (!st) return;
    if (st.helloTimer) {
      clearTimeout(st.helloTimer);
      st.helloTimer = null;
    }
    if (st.room && st.session) {
      const allowHold =
        !shuttingDown &&
        code !== CLOSE.STAFF_KICK &&
        code !== CLOSE.SUPERSEDED &&
        code !== CLOSE.FLOOD &&
        code !== CLOSE.PROTO_ERR &&
        code !== CLOSE.STALE_TICKET;
      st.room.disconnect(st.session, { allowHold, why: LEAVE_WHY.TIMEOUT });
      if (st.room.isEmpty()) rooms.delete(st.room.nid);
    }
    transportState.delete(transport);
  }

  const poll = createPollManager({
    holdMs: pollHoldMs,
    coalesceMs: pollCoalesceMs,
    deadTimeoutMs: pollDeadTimeoutMs,
    perIpMax,
    maxTotal,
    getIpKey: (req) => hashDaily(resolveClientIp(req)),
    onConnection: onTransportOpen,
    onMessage: onTransportMessage,
    onClose: onTransportClose,
  });

  function collectStats() {
    let visible = 0;
    let observers = 0;
    let reconnects = 0;
    for (const r of rooms.values()) {
      const rs = r.stats();
      visible += rs.visible;
      observers += rs.observers;
      reconnects += rs.reconnects;
    }
    const sorted = tickSamples.slice().sort((a, b) => a - b);
    return {
      ok: true,
      v: PROTO_VERSION,
      uptime: Math.floor((Date.now() - startedAt) / 1000),
      rooms: rooms.size,
      visible,
      observers,
      reconnects,
      pollSessions: poll.stats().pollSessions,
      totalConns: wsServer.stats().totalConns,
      tickP50Ms: percentile(sorted, 0.5),
      tickP99Ms: percentile(sorted, 0.99),
      memRssBytes: process.memoryUsage().rss,
    };
  }

  async function handleHttp(req, res) {
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = parsedUrl.pathname;

    if (req.method === "GET" && pathname === "/healthz") {
      return writeJson(res, 200, {
        ok: !shuttingDown,
        v: PROTO_VERSION,
        uptime: Math.floor((Date.now() - startedAt) / 1000),
      });
    }

    if (req.method === "POST" && pathname === "/poll") {
      if (!wsServer.isOriginAllowed(req.headers.origin)) {
        res.writeHead(403, { "Content-Type": "text/plain" });
        res.end("Forbidden");
        return;
      }
      if (shuttingDown) {
        res.writeHead(503, { "Content-Type": "text/plain" });
        res.end("Restarting");
        return;
      }
      return poll.handleRequest(req, res);
    }

    if (pathname === "/stats" && req.method === "GET") {
      if (!verifyInternalRequest(effectiveHmac, req, pathname, "", Math.floor(nowFn() / 1000), internalReplay)) {
        return writeJson(res, 401, { ok: false, error: "unauthorized" });
      }
      return writeJson(res, 200, collectStats());
    }

    if (
      req.method === "POST" &&
      (pathname === "/internal/kick" || pathname === "/internal/mod" || pathname === "/internal/event")
    ) {
      let raw = "";
      let body = {};
      try {
        ({ raw, json: body } = await readJsonBody(req));
      } catch {
        return writeJson(res, 400, { ok: false, error: "bad_json" });
      }
      if (!verifyInternalRequest(effectiveHmac, req, pathname, raw, Math.floor(nowFn() / 1000), internalReplay)) {
        return writeJson(res, 401, { ok: false, error: "unauthorized" });
      }

      if (pathname === "/internal/kick") {
        let kicked = 0;
        for (const r of rooms.values()) {
          if (body.nid !== undefined && r.nid !== body.nid) continue;
          if (body.cid !== undefined && r.cid !== String(body.cid)) continue;
          if (body.uid && r.kickUid(String(body.uid))) kicked += 1;
        }
        return writeJson(res, 200, { ok: true, kicked });
      }

      if (pathname === "/internal/mod") {
        const results = [];
        const matchCid = body.cid !== undefined ? String(body.cid) : null;
        for (const r of rooms.values()) {
          if (body.nid !== undefined && r.nid !== body.nid) continue;
          if (matchCid !== null && r.cid !== matchCid) continue;
          results.push(
            r.applyMod({
              target: body.target || "all",
              act: body.act,
              ttl: Number(body.ttl) || 0,
              arg: Number(body.arg) || 0,
              nowMs: nowFn(),
            })
          );
        }
        return writeJson(res, 200, { ok: true, applied: results.filter((x) => x.ok).length });
      }

      if (pathname === "/internal/event") {
        const emitted = [];
        const matchCid = body.cid !== undefined ? String(body.cid) : null;
        for (const r of rooms.values()) {
          if (body.nid !== undefined && r.nid !== body.nid) continue;
          if (matchCid !== null && r.cid !== matchCid) continue;
          emitted.push(
            r.emitSignedEvent({
              k: Number(body.k) || 1,
              seed: Number(body.seed) >>> 0,
              dur: Number(body.dur) || 0,
              arg: Number(body.arg) || 0,
              nowMs: nowFn(),
            })
          );
        }
        return writeJson(res, 200, { ok: true, emitted: emitted.length });
      }
    }

    return writeJson(res, 404, { ok: false, error: "not_found" });
  }

  const wsServer = createWsHttpServer({
    maxPayload: 512,
    pingIntervalMs,
    pongTimeoutMs,
    perIpMax,
    newConnPerSecPerIp,
    maxTotal,
    allowedOrigins,
    allowNoOrigin,
    devAnyOrigin,
    hashIp: (ip) => hashDaily(ip),
    onHttp: handleHttp,
    onConnection: onTransportOpen,
    onMessage: onTransportMessage,
    onClose: onTransportClose,
  });

  // Shared 10 Hz tick loop across all rooms.
  const tickTimer = setInterval(() => {
    const t0 = process.hrtime.bigint();
    const nowMs = nowFn();
    for (const [nid, room] of rooms) {
      room.tickOnce(nowMs);
      if (room.isEmpty()) rooms.delete(nid);
    }
    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
    tickSamples.push(elapsedMs);
    if (tickSamples.length > TICK_SAMPLE_CAP) tickSamples.shift();
  }, tickMs);
  tickTimer.unref();

  // Periodic stale-ticket enforcement (15 min without 0x09 TICKET -> 4007).
  const ticketCheckMs = Math.min(30_000, Math.max(500, Math.floor(refreshRequiredMs / 4)));
  const ticketTimer = setInterval(() => {
    const nowMs = nowFn();
    for (const ws of wsServer.conns) {
      const st = transportState.get(ws);
      if (!st || !st.helloDone || !st.session) continue;
      if (nowMs - st.session.lastTicketAt >= refreshRequiredMs) {
        sendByeAndClose(ws, CLOSE.STALE_TICKET, 0);
      }
    }
  }, ticketCheckMs);
  ticketTimer.unref();

  let actualPort = port;

  async function start() {
    await new Promise((resolve, reject) => {
      wsServer.httpServer.once("error", reject);
      wsServer.httpServer.listen(port, host, () => {
        const addr = wsServer.httpServer.address();
        actualPort = typeof addr === "object" && addr ? addr.port : port;
        resolve();
      });
    });
    logEvent("started");
    return { host, port: actualPort };
  }

  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(tickTimer);
    clearInterval(ticketTimer);

    const n = wsServer.conns.size;
    const maxRetrySec = Math.max(2, Math.ceil(n / 20));
    for (const ws of wsServer.conns) {
      const retryIn = 2 + Math.floor(Math.random() * Math.max(1, maxRetrySec - 1));
      try {
        ws.send(encodeBye(CLOSE.RESTART, retryIn));
      } catch {
        // ignore
      }
      ws.close(CLOSE.RESTART, "restart");
    }

    poll.stop();
    for (const r of rooms.values()) r.destroy();
    rooms.clear();
    await wsServer.stop();
    logEvent("stopped");
  }

  return {
    start,
    shutdown,
    stats: collectStats,
    rooms,
    verifier,
    hmacSecret: effectiveHmac,
    get port() {
      return actualPort;
    },
    get url() {
      return `ws://${host}:${actualPort}/ws`;
    },
    get httpUrl() {
      return `http://${host}:${actualPort}`;
    },
  };
}

function loadConfigFromEnv() {
  const rawKeys = process.env.RT_PUBLIC_KEYS_JSON || "{}";
  let publicKeys = {};
  try {
    publicKeys = JSON.parse(rawKeys);
  } catch {
    throw new Error("RT_PUBLIC_KEYS_JSON must be valid JSON");
  }
  const allowedOrigins = (process.env.RT_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    host: process.env.RT_HOST || "127.0.0.1",
    port: Number(process.env.RT_PORT || 8080),
    publicKeys,
    hmacSecret: process.env.RT_HMAC_SECRET || "",
    allowedOrigins,
    allowNoOrigin: process.env.RT_ALLOW_NO_ORIGIN === "1",
    devAnyOrigin: process.env.RT_DEV_ANY_ORIGIN === "1",
    perIpMax: Number(process.env.RT_PER_IP_MAX || 300),
    newConnPerSecPerIp: Number(process.env.RT_NEW_CONN_PER_SEC_IP || 20),
    maxTotal: Number(process.env.RT_MAX_TOTAL || 2000),
    tickMs: Number(process.env.RT_TICK_MS || 100),
    pollHoldMs: Number(process.env.RT_POLL_HOLD_MS || 25_000),
    pollCoalesceMs: Number(process.env.RT_POLL_COALESCE_MS || 200),
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const server = createRelayServer(loadConfigFromEnv());
  await server.start();
  const handleSignal = async () => {
    await server.shutdown();
    process.exit(0);
  };
  process.on("SIGINT", handleSignal);
  process.on("SIGTERM", handleSignal);
}
