# Multiplayer Relay Deploy Kit & Wire Reconciliation

Scope: deployment templates, M-02 school-network probe, and exact wire/export reconciliation across the Wave 3 multiplayer worktrees so **Milestone 3A** integration lands in one clean pass. All hostnames, keys, and secrets use `*.example` placeholders only.

## 1. Files in the Deploy Kit
- [`server/rt/deploy/Caddyfile.example`](../server/rt/deploy/Caddyfile.example) — Caddy 2 TLS reverse proxy on port **443 only** (`rt.school.example` placeholder, access logs discarded, `/internal/*` and `/stats` blocked at the public edge, `reverse_proxy 127.0.0.1:8080` with `flush_interval -1`).
- [`server/rt/deploy/snowrt.service.example`](../server/rt/deploy/snowrt.service.example) — hardened `systemd` unit (`snowrt` system user, `Restart=always`, `NoNewPrivileges=yes`, `ProtectSystem=strict`, `MemoryMax=512M`, `LimitNOFILE=65536`, `EnvironmentFile=/etc/snowrt/env`). Omits `MemoryDenyWriteExecute` for V8 JIT compatibility.
- [`server/rt/deploy/deploy.sh`](../server/rt/deploy/deploy.sh) — idempotent VPS deploy template (`bash -euo pipefail`, supports `--check-only` and `--dry-run`, enforces Node >= 22, verifies `/etc/snowrt/env` is mode `600`/`400`, rejects placeholder values and embedded private keys, syncs `server/rt/`, validates Caddyfile, restarts service, checks loopback `/healthz`).
- [`server/rt/deploy/probe_school.mjs`](../server/rt/deploy/probe_school.mjs) — M-02 school-network probe (zero external deps): checks `GET /healthz`, WSS 443 RFC 6455 upgrade + Ping/Pong RTT p50/p95, `POST /poll` HTTPS binary fallback, and 60 s idle hold (optional `--ticket-file` for authenticated `0x00 HELLO` hold).
- [`tests/mp_wire_e2e.test.mjs`](../tests/mp_wire_e2e.test.mjs) — canonical wire reconciliation (**0 deltas**) + loopback HTTP/WS E2E tests (ephemeral port `0`) running directly inside this unified tree.

## 2. VPS Ops Checklist (Ubuntu 24.04)
1. Create non-sudo user `snowrt` and directory `/etc/snowrt` (`chmod 700`).
2. Generate an Ed25519 signing keypair **off-repo** (private key stays on PHP host only). Put only the **public** SPKI key (keyed by `kid`, e.g. `k1`) into `RT_PUBLIC_KEYS_JSON` in `/etc/snowrt/env`.
3. Generate a 64-hex-char shared `RT_HMAC_SECRET` for `/internal/*` and `/stats`, shared strictly between PHP and the relay.
4. Set `RT_ALLOWED_ORIGINS=https://play.school.example` (explicit `https://` origin(s), no wildcard `*`), `RT_HOST=127.0.0.1`, `RT_PORT=8080`, `RT_ALLOW_NO_ORIGIN=0`. Run `chmod 600 /etc/snowrt/env`.
5. Firewall: expose TCP `443` publicly (and SSH `22` key-only). Keep port `8080` bound to `127.0.0.1`. If port `80` stays closed, use TLS-ALPN-01 or DNS-01 in Caddy.
6. Set `journald` `MaxRetentionSec=14day`. Confirm zero IPs, names, emails, or DB ints appear in `journalctl -u snowrt`.
7. Copy `Caddyfile.example` → `/etc/caddy/Caddyfile` (replace `rt.school.example`) and `snowrt.service.example` → `/etc/systemd/system/snowrt.service`.
8. Validate and deploy:
   ```bash
   ./server/rt/deploy/deploy.sh --check-only
   sudo ./server/rt/deploy/deploy.sh --dry-run
   sudo ./server/rt/deploy/deploy.sh
   ```
9. Verify loopback health & M-02 school-network probe from a school Chromebook / guest Wi-Fi:
   ```bash
   curl -fsS http://127.0.0.1:8080/healthz
   node server/rt/deploy/probe_school.mjs --url https://rt.school.example
   ```
   Pass criteria: `healthz PASS`, `wss 443 PASS` (101 upgrade, p95 RTT reasonable, 60 s idle hold not dropped by proxy/firewall — note unauthenticated runs expect clean relay `BYE 4001` at `helloTimeoutMs`), `/poll PASS` (`200`, `application/octet-stream`, `X-SD-Session`).
10. Keep `Flags.php` defaults `off` until M-02 and Milestone 3A pass.

## 3. Reverse-Proxy & Runtime Gotchas (Resolved in Milestone 3A)
- **Loopback IP bucketing (`server/rt/ws_server.js`):** fixed via `resolveClientIp(req)` — reads `X-Forwarded-For` strictly when `req.socket.remoteAddress` is loopback (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`), hashed in memory with daily salt and never logged. Non-loopback peers ignore `X-Forwarded-For`.
- **`4006` (`PROTO_ERR`) slot-hold prevention (`server/rt/ws_server.js`):** fixed by storing `this.closeCode` and passing it through `_finalize(this.closeCode || code)` so protocol-error sockets are never held as 30 s reconnect slots.
- **Clean shutdown (`server/rt/ws_server.js`):** `stop()` calls `httpServer.closeAllConnections()` and destroys tracked raw sockets so shutdown never hangs Node exit.
- **Unauthenticated probe close:** `server/rt/index.js` closes any socket that has not sent `0x00 HELLO` within `helloTimeoutMs` (5 s) using `BYE 4001`. `probe_school.mjs` handles both authenticated (`--ticket-file`, full 60 s idle hold) and unauthenticated runs (`relay_hello_timeout_4001` confirms clean end-to-end framing without a proxy drop).

## 4. Wire & Export Reconciliation Status — **0 Wire Deltas**
Unified on `feat/mp-proto-canonical` across:
- **Client:** `js/net/proto.js` (classic script `window.SD.NetProto` + CJS)
- **Relay:** `server/rt/proto.js` (Node ESM)
- **Events:** `js/net/street_events.js` (classic script `window.SD.StreetEvents` + CJS)
- **Teacher Mod:** `js/net/teacher_mod.js` (classic script `window.SD.TeacherMod`)
- **Arena Session:** `js/net/session.js` (classic script `window.SD.Session` + CJS)
- **PHP Signer:** `server/src/Rt/TicketSigner.php`

### Canonical wire frames (verified byte-identical round-trip, 0 deltas)
| Dir | Op | Name | Bytes | Notes |
|---|---|---|---:|---|
| C→S | `0x00` | `HELLO` | ≤512 | `v, sub, vis, resume[16], len(u16), ticket` (22 B hdr). |
| C→S | `0x01` | `MOVE` | 8 | `x:i16, z:i16, yaw:u8, flags:u8, speed:u8`. |
| C→S | `0x02` | `EMOTE` | 2 | Exact match. |
| C→S | `0x03` | `STATE` | 3 | Exact match. |
| C→S | `0x04` | `PING` | 3 | Exact match. |
| C→S | `0x05` | `ACT` | 4 | Exact match. |
| C→S | `0x06` | `CHANGED` | 4 | Exact match. |
| C→S | `0x07` | `SUB` | 2 | Exact match. |
| C→S | `0x08` | `THROW` | 5 | Exact match. |
| C→S | `0x09` | `TICKET` | ≤512 | `vis, len(u16), ticket` (4 B hdr). |
| C→S | `0x10` | `LOBBY` | 2 | Exact match. |
| C→S | `0x20` | `M_STATE` | 3 | `x:i8, flags:u8`. |
| C→S | `0x21` | `M_THROW` | 8 | `id:u8, t:u16, fromX:i8, toX:i8, toY:u8, toZFlags:u8`. |
| C→S | `0x22` | `M_HIT` | 5 | `throwId:u8, thrower:u8, what:u8(0..3), cell:u8`. |
| C→S | `0x23` | `M_BLOCK` | 4 | `col:u8, row:u8, hp:u8`. |
| C→S | `0x24` | `M_BOT` | 4 | `buddy:u8, x:i8, flags:u8`. |
| C→S | `0x25` | `M_READY` | 4 | `phase:u8(0..6), a:u8, b:u8`. |
| C→S | `0x26` | `M_QPROG` | 3 | `answered:u8, of:u8`. |
| S→C | `0x80` | `WELCOME` | 33+23n | `WELCOME_FLAGS_MASK = 0x07` (`FROZEN`, `VIS`/`VIS_GHOST`, `QUIET`). |
| S→C | `0x81` | `SNAP` | 4+8n | Exact match. |
| S→C | `0x82` | `S_EMOTE`/`EMOTE` | 5 | Exact match. |
| S→C | `0x83` | `S_STATE`/`STATE` | 6 | `slot, state, detail, tick:u16`. |
| S→C | `0x84` | `PONG` | 7 | Exact match. |
| S→C | `0x85` | `S_ACT`/`ACT` | 7 | `from/slot, action, target, arg, tick:u16`. |
| S→C | `0x86` | `S_CHANGED`/`CHANGED` | 5 | Exact match. |
| S→C | `0x88` | `S_THROW`/`THROW` | 8 | Exact match. |
| S→C | `0x89` | `JOIN` | 24 | `uid12` restricted to `[A-Za-z0-9_-]` on both client and relay. |
| S→C | `0x8A` | `LEAVE` | 3 | Exact match. |
| S→C | `0x8B` | `EVENT` | 33 | `op, k, id, seed, t0, dur, arg, sig[16]`. Canonical `EVENT_KIND` `1..14` (`KICK: 15` reserved for `teacher_mod.js`). |
| S→C | `0x8C` | `S_LOBBY`/`LOBBY` | 11 | Exact match. |
| S→C | `0x8D` | `BYE`/`FULL` | 5 | Exact match. |
| S→C | `0x8E` | `M_PHASE` | 19 | `phase:u8(0..6)` (`LOBBY/IDLE=0..DONE=6`). |
| S→C | `0xA0–0xA6` | `S_M_*` | 4,9,6,5,5,5,4 | Sender `slot:u8` prepended to canonical `0x20–0x26` payloads. |

### Unified constants & crypto
- **`EVENT_KIND` (`1..14`):** `1=SANTA, 2=SQUALL, 3=EYES_UP, 4=RELEASE, 5=GATHER, 6=GO_HOME/SEND_HOME, 7=TREE, 8=QUIET, 9=UNQUIET, 10=AURORA, 11=LANTERN_WALK, 12=GROUP_SNOWMAN, 13=GAME_ARROW, 14=GOAL_FIREWORKS` (plus `15=KICK` reserved within `0x8B` `k: 1..15` for `teacher_mod.js`; relay kicks via `BYE 4004`).
- **`0x8B` HMAC-SHA256 input (27 B):** ASCII `"SD-EVT1"` + LE struct `nid:u32, k:u8, id:u32, seed:u32, t0:u32, dur:u16, arg:u8`, truncated to first 16 B (`TicketSigner::signEventSig`, `buildEventSigPayload`).
- **Stickers ENUM (`0014_neighborhoods.sql`, `Neighborhoods.php`, `HouseCalls.php`, `stickers.js`):** closed 8-icon whitelist (`snowflake`, `heart`, `star`, `cocoa`, `snowman`, `mitten`, `bell`, `sparkle`).
- **Aliases & batching:** `encodeBatch`/`decodeBatch` exported on both `js/net/proto.js` and `server/rt/proto.js` (`poll.js` wraps `{ ok, frames }`); alias exports aligned (`OP`, `OP_C2S`, `OP_S2C`, `MAX_ROOM`/`MAX_ROOM_HARD`, `LOBBY_MODE`/`MATCH_MODE`, `CLOSE.KICKED`/`STAFF_KICK`, `CLOSE.PROTO_ERROR`/`PROTO_ERR`, `WELCOME_FLAGS.VIS`/`VIS_GHOST`, `MOVE_FLAGS_MASK`, `WELCOME_FLAGS_MASK`).

## 5. Verification Commands
```bash
node --test tests/net_proto.test.mjs tests/net_live.test.mjs tests/net_session.test.mjs tests/net_teacher_mod.test.mjs tests/net_houses.test.mjs tests/net_layouts_capsules.test.mjs tests/porch_audio.test.mjs tests/street_events.test.mjs tests/mp_wire_e2e.test.mjs server/rt/test/relay.test.mjs
node server/rt/test/security_fuzz.mjs && node server/rt/test/chaos_soak.mjs
php server/tests/rt/rt_test.php && php server/tests/rt/houses_test.php && php server/tests/migrations/local_db_test.php
python3 tools/ci/secret_scan.py
```
