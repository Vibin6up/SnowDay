/**
 * Ed25519 single-use ticket verifier (60 s TTL, 2-min jti replay cache, zero-PII boundary).
 * Format: base64url(JSON(claims)) + "." + base64url(ed25519_sig) carried as opaque bytes
 * inside binary 0x00 HELLO / 0x09 TICKET frames.
 */
import crypto from "node:crypto";
import { MAX_ROOM_HARD, SIG_LEN, buildEventSigPayload } from "./proto.js";

const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const ID_RE = /^[A-Za-z0-9_-]{1,24}$/;
const UID_RE = /^[A-Za-z0-9_-]{1,12}$/;
const JTI_RE = /^[A-Za-z0-9_-]{8,64}$/;
const FORBIDDEN_PII_KEYS = new Set([
  "display_name",
  "displayName",
  "name",
  "first_name",
  "last_name",
  "email",
  "ip",
  "db_id",
  "user_id",
  "question_level",
  "grade_level",
]);
const ALLOWED_SOCIAL = new Set(["on", "quiet", "solo"]);

export const DEFAULT_MAX_TTL_SEC = 60;
export const DEFAULT_REPLAY_TTL_MS = 120_000;
export const DEFAULT_MAX_SKEW_SEC = 5;

function toPublicKeyObject(keyInput) {
  if (keyInput && typeof keyInput === "object" && keyInput.type === "public") {
    return keyInput;
  }
  if (typeof keyInput !== "string" || !keyInput.trim()) {
    throw new Error("Invalid Ed25519 public key");
  }
  const trimmed = keyInput.trim();
  if (trimmed.includes("BEGIN PUBLIC KEY")) {
    return crypto.createPublicKey(trimmed);
  }
  // Support raw base64 SPKI DER or base64url SPKI DER
  const der = Buffer.from(trimmed.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  return crypto.createPublicKey({ key: der, format: "der", type: "spki" });
}

export function loadPublicKeys(keyMap = {}) {
  const out = new Map();
  for (const [kid, val] of Object.entries(keyMap)) {
    const pub = toPublicKeyObject(val);
    if (pub.asymmetricKeyType !== "ed25519") {
      throw new Error(`Key ${kid} must be Ed25519`);
    }
    out.set(kid, pub);
  }
  return out;
}

export function signTicket(claims, privateKey, kid = "k1") {
  const payloadObj = { ...claims, kid };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto.sign(null, Buffer.from(payloadB64, "ascii"), privateKey);
  return Buffer.from(`${payloadB64}.${sig.toString("base64url")}`, "ascii");
}

export function makeEventSignature(hmacSecret, bufOrEvent) {
  const payload =
    bufOrEvent instanceof Uint8Array || Buffer.isBuffer(bufOrEvent)
      ? bufOrEvent
      : buildEventSigPayload(bufOrEvent);
  return crypto.createHmac("sha256", hmacSecret).update(payload).digest().subarray(0, SIG_LEN);
}

export function createTicketVerifier({
  publicKeys = {},
  maxTtlSec = DEFAULT_MAX_TTL_SEC,
  replayTtlMs = DEFAULT_REPLAY_TTL_MS,
  maxSkewSec = DEFAULT_MAX_SKEW_SEC,
  maxReplayEntries = 200_000,
  nowFn = () => Date.now(),
} = {}) {
  const keys = publicKeys instanceof Map ? publicKeys : loadPublicKeys(publicKeys);
  const usedJti = new Map(); // jti -> expiresAtMs
  let lastPruneMs = 0;

  function prune(nowMs) {
    if (nowMs - lastPruneMs < 15_000 && usedJti.size < maxReplayEntries) return;
    lastPruneMs = nowMs;
    for (const [jti, exp] of usedJti) {
      if (exp <= nowMs) usedJti.delete(jti);
    }
    if (usedJti.size > maxReplayEntries) {
      // Evict oldest insertion-order entries if under flood.
      const excess = usedJti.size - maxReplayEntries;
      let i = 0;
      for (const jti of usedJti.keys()) {
        usedJti.delete(jti);
        if (++i >= excess) break;
      }
    }
  }

  function normalizeVis(rawVis) {
    if (rawVis === 1 || rawVis === "1" || rawVis === "invisible" || rawVis === true) return 1;
    if (rawVis === 0 || rawVis === "0" || rawVis === "visible" || rawVis === false || rawVis === undefined) {
      return 0;
    }
    return -1;
  }

  function verify(ticketBytes, requestedVis = 0) {
    const nowMs = nowFn();
    const nowSec = Math.floor(nowMs / 1000);
    prune(nowMs);

    if (!(ticketBytes instanceof Uint8Array) || ticketBytes.length < 32 || ticketBytes.length > 500) {
      return { ok: false, reason: "bad_ticket_size" };
    }
    const rawStr = Buffer.from(ticketBytes).toString("ascii");
    const parts = rawStr.split(".");
    if (parts.length !== 2 || !B64URL_RE.test(parts[0]) || !B64URL_RE.test(parts[1])) {
      return { ok: false, reason: "malformed_ticket" };
    }
    const [payloadB64, sigB64] = parts;

    let claims;
    try {
      const jsonText = Buffer.from(payloadB64, "base64url").toString("utf8");
      claims = JSON.parse(jsonText);
    } catch {
      return { ok: false, reason: "bad_ticket_json" };
    }
    if (!claims || typeof claims !== "object" || Array.isArray(claims)) {
      return { ok: false, reason: "bad_ticket_claims" };
    }
    for (const k of Object.keys(claims)) {
      if (FORBIDDEN_PII_KEYS.has(k)) {
        return { ok: false, reason: "pii_forbidden" };
      }
    }

    if (typeof claims.kid !== "string" || !keys.has(claims.kid)) {
      return { ok: false, reason: "unknown_kid" };
    }
    const sigBuf = Buffer.from(sigB64, "base64url");
    if (sigBuf.length !== 64) {
      return { ok: false, reason: "bad_sig_len" };
    }
    let sigOk = false;
    try {
      sigOk = crypto.verify(null, Buffer.from(payloadB64, "ascii"), keys.get(claims.kid), sigBuf);
    } catch {
      sigOk = false;
    }
    if (!sigOk) {
      return { ok: false, reason: "bad_sig" };
    }

    // Validate required zero-PII claims
    if (typeof claims.jti !== "string" || !JTI_RE.test(claims.jti)) {
      return { ok: false, reason: "bad_jti" };
    }
    if (!Number.isInteger(claims.iat) || !Number.isInteger(claims.exp)) {
      return { ok: false, reason: "bad_times" };
    }
    if (claims.exp <= claims.iat || claims.exp - claims.iat > maxTtlSec) {
      return { ok: false, reason: "ttl_exceeded" };
    }
    if (nowSec < claims.iat - maxSkewSec || nowSec >= claims.exp) {
      return { ok: false, reason: "expired" };
    }
    if (typeof claims.uid !== "string" || !UID_RE.test(claims.uid)) {
      return { ok: false, reason: "bad_uid" };
    }
    const cidStr = typeof claims.cid === "number" ? String(claims.cid) : claims.cid;
    if (typeof cidStr !== "string" || !ID_RE.test(cidStr)) {
      return { ok: false, reason: "bad_cid" };
    }
    if (!Number.isInteger(claims.nid) || claims.nid < 0 || claims.nid > 0xffffffff) {
      return { ok: false, reason: "bad_nid" };
    }
    const homeLot = claims.home_lot ?? 0;
    if (!Number.isInteger(homeLot) || homeLot < 0 || homeLot > 255) {
      return { ok: false, reason: "bad_home_lot" };
    }
    const cap = claims.cap ?? 10;
    if (!Number.isInteger(cap) || cap < 1 || cap > MAX_ROOM_HARD) {
      return { ok: false, reason: "bad_cap" };
    }
    if (claims.role !== "student" && claims.role !== "staff") {
      return { ok: false, reason: "bad_role" };
    }
    const claimVis = normalizeVis(claims.vis);
    if (claimVis === -1) {
      return { ok: false, reason: "bad_vis" };
    }
    const social = claims.social ?? "on";
    if (!ALLOWED_SOCIAL.has(social)) {
      return { ok: false, reason: "bad_social" };
    }

    // Single-use replay check (2-min cache)
    if (usedJti.has(claims.jti)) {
      return { ok: false, reason: "replayed_jti" };
    }
    usedJti.set(claims.jti, nowMs + replayTtlMs);

    // Enforce invisible mode strictly for staff with a vis=1 ticket
    const reqVis = requestedVis === 1 ? 1 : 0;
    const isStaff = claims.role === "staff";
    const vis = isStaff && claimVis === 1 && reqVis === 1 ? 1 : 0;
    const visForced = (!isStaff && (claimVis === 1 || reqVis === 1)) || (isStaff && reqVis === 1 && claimVis === 0);

    return {
      ok: true,
      visForced,
      claims: {
        kid: claims.kid,
        jti: claims.jti,
        iat: claims.iat,
        exp: claims.exp,
        uid: claims.uid,
        cid: cidStr,
        nid: claims.nid,
        home_lot: homeLot,
        cap,
        role: claims.role,
        vis,
        social,
        watch: Boolean(claims.watch && isStaff),
        resident: Boolean(claims.resident),
        calm: Boolean(claims.calm),
      },
    };
  }

  return {
    verify,
    addKey(kid, keyInput) {
      const pub = toPublicKeyObject(keyInput);
      if (pub.asymmetricKeyType !== "ed25519") {
        throw new Error(`Key ${kid} must be Ed25519`);
      }
      keys.set(kid, pub);
    },
    cacheSize() {
      return usedJti.size;
    },
  };
}
