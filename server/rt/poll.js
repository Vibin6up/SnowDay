/**
 * HTTPS POST /poll fallback transport (step3-multiplayer-spec.md §5).
 * Binary length-prefixed framing ([u16 LE len][frame bytes]), 200 ms coalesce,
 * 25 s long-poll hold, 5 Hz SNAP delivery, zero JSON/text in gameplay pipe.
 */
import crypto from "node:crypto";
import { OP_S2C } from "./proto.js";

export const DEFAULT_HOLD_MS = 25_000;
export const DEFAULT_COALESCE_MS = 200;
export const DEFAULT_DEAD_TIMEOUT_MS = 45_000;
export const MAX_POLL_BODY_BYTES = 16_384;
export const MAX_QUEUE_FRAMES = 64;

export function encodeBatch(frames) {
  let total = 0;
  for (const f of frames) total += 2 + f.length;
  const out = Buffer.allocUnsafe(total);
  let off = 0;
  for (const f of frames) {
    out.writeUInt16LE(f.length, off);
    off += 2;
    Buffer.from(f).copy(out, off);
    off += f.length;
  }
  return out;
}

export function decodeBatch(buf) {
  const frames = [];
  let off = 0;
  while (off < buf.length) {
    if (off + 2 > buf.length) return { ok: false, reason: "truncated_len" };
    const len = buf.readUInt16LE(off);
    off += 2;
    if (len === 0 || off + len > buf.length) return { ok: false, reason: "bad_batch_len" };
    frames.push(Buffer.from(buf.subarray(off, off + len)));
    off += len;
  }
  return { ok: true, frames };
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("body_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks, total)));
    req.on("error", reject);
  });
}

export function createPollManager({
  holdMs = DEFAULT_HOLD_MS,
  coalesceMs = DEFAULT_COALESCE_MS,
  deadTimeoutMs = DEFAULT_DEAD_TIMEOUT_MS,
  onConnection = () => {},
  onMessage = () => {},
  onClose = () => {},
} = {}) {
  const sessions = new Map(); // id -> PollSession

  function createSession() {
    const id = crypto.randomBytes(16).toString("hex");
    const ps = {
      id,
      queue: [],
      pendingRes: null,
      holdTimer: null,
      coalesceTimer: null,
      closed: false,
      lastSeenAt: Date.now(),
      closeCode: 0,
      transport: {
        isPoll: true,
        send(buf) {
          if (ps.closed) return false;
          // Coalesce stale SNAP frames so slow links always get latest positions.
          if (buf.length > 0 && buf[0] === OP_S2C.SNAP) {
            const idx = ps.queue.findIndex((q) => q.length > 0 && q[0] === OP_S2C.SNAP);
            if (idx !== -1) ps.queue[idx] = Buffer.from(buf);
            else ps.queue.push(Buffer.from(buf));
          } else {
            if (ps.queue.length >= MAX_QUEUE_FRAMES) ps.queue.shift();
            ps.queue.push(Buffer.from(buf));
          }
          if (ps.pendingRes && !ps.coalesceTimer) {
            ps.coalesceTimer = setTimeout(() => flush(ps), coalesceMs);
            ps.coalesceTimer.unref();
          }
          return true;
        },
        close(code = 1000) {
          ps.closeCode = code;
          ps.closed = true;
          flush(ps);
          if (sessions.delete(ps.id)) {
            onClose(ps.transport, code);
          }
        },
      },
    };
    sessions.set(id, ps);
    onConnection(ps.transport);
    return ps;
  }

  function clearWaiters(ps) {
    if (ps.holdTimer) {
      clearTimeout(ps.holdTimer);
      ps.holdTimer = null;
    }
    if (ps.coalesceTimer) {
      clearTimeout(ps.coalesceTimer);
      ps.coalesceTimer = null;
    }
  }

  function flush(ps) {
    clearWaiters(ps);
    const res = ps.pendingRes;
    if (!res) return;
    ps.pendingRes = null;
    if (res.writableEnded || res.destroyed) return;
    const batch = encodeBatch(ps.queue);
    ps.queue = [];
    const headers = {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "no-store",
      "X-SD-Session": ps.id,
      "Content-Length": String(batch.length),
    };
    if (ps.closeCode) headers["X-SD-Close"] = String(ps.closeCode);
    res.writeHead(200, headers);
    res.end(batch);
  }

  async function handleRequest(req, res) {
    if (req.method !== "POST") {
      res.writeHead(405, { "Content-Type": "text/plain" });
      res.end("Method Not Allowed");
      return;
    }
    let body;
    try {
      body = await readBody(req, MAX_POLL_BODY_BYTES);
    } catch {
      res.writeHead(413, { "Content-Type": "text/plain" });
      res.end("Payload Too Large");
      return;
    }

    const decoded = decodeBatch(body);
    if (!decoded.ok) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("Bad Batch");
      return;
    }

    const sidHeader = String(req.headers["x-sd-session"] || "").trim();
    let ps = sidHeader ? sessions.get(sidHeader) : null;
    if (!ps) {
      if (sidHeader) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Unknown Session");
        return;
      }
      ps = createSession();
    }

    ps.lastSeenAt = Date.now();
    // If an earlier long-poll request is still hanging, flush it first.
    if (ps.pendingRes) flush(ps);

    for (const frame of decoded.frames) {
      if (ps.closed) break;
      onMessage(ps.transport, frame);
    }

    if (ps.closed || ps.queue.length > 0) {
      ps.pendingRes = res;
      if (ps.closed) {
        flush(ps);
      } else {
        // Brief coalesce window when inbound triggers multiple responses (e.g. WELCOME+SNAP)
        const waitMs = Math.min(coalesceMs, 25);
        ps.coalesceTimer = setTimeout(() => flush(ps), waitMs);
        ps.coalesceTimer.unref();
      }
      return;
    }

    ps.pendingRes = res;
    ps.holdTimer = setTimeout(() => flush(ps), holdMs);
    ps.holdTimer.unref();

    req.on("close", () => {
      if (ps.pendingRes === res) {
        clearWaiters(ps);
        ps.pendingRes = null;
      }
    });
  }

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const ps of sessions.values()) {
      if (!ps.pendingRes && now - ps.lastSeenAt >= deadTimeoutMs) {
        ps.closed = true;
        clearWaiters(ps);
        sessions.delete(ps.id);
        onClose(ps.transport, 1006);
      }
    }
  }, Math.max(500, Math.min(deadTimeoutMs / 2, 10_000)));
  sweepTimer.unref();

  return {
    handleRequest,
    stats() {
      return { pollSessions: sessions.size };
    },
    stop() {
      clearInterval(sweepTimer);
      for (const ps of sessions.values()) {
        ps.closed = true;
        flush(ps);
      }
      sessions.clear();
    },
  };
}
