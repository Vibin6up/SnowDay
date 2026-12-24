# Multiplayer Relay Deploy Kit & Wire Reconciliation

Scope: deployment templates, M-02 school-network probe, and exact wire/export reconciliation across the Wave 3 multiplayer worktrees so **Milestone 3A** integration lands in one clean pass. All hostnames, keys, and secrets use `*.example` placeholders only.

## 1. Files in the Deploy Kit
- [`server/rt/deploy/Caddyfile.example`](../server/rt/deploy/Caddyfile.example) — Caddy 2 TLS reverse proxy on port **443 only** (`rt.school.example` placeholder, access logs discarded, `/internal/*` and `/stats` blocked at the public edge, `reverse_proxy 127.0.0.1:8080` with `flush_interval -1`).
- [`server/rt/deploy/snowrt.service.example`](../server/rt/deploy/snowrt.service.example) — hardened `systemd` unit (`snowrt` system user, `Restart=always`, `NoNewPrivileges=yes`, `ProtectSystem=strict`, `MemoryMax=512M`, `LimitNOFILE=65536`, `EnvironmentFile=/etc/snowrt/env`). Omits `MemoryDenyWriteExecute` for V8 JIT compatibility.
- [`server/rt/deploy/deploy.sh`](../server/rt/deploy/deploy.sh) — idempotent VPS deploy template (`bash -euo pipefail`, supports `--check-only` and `--dry-run`, enforces Node >= 22, verifies `/etc/snowrt/env` is mode `600`/`400`, rejects placeholder values and embedded private keys, syncs `server/rt/`, validates Caddyfile, restarts service, checks loopback `/healthz`).
- [`server/rt/deploy/probe_school.mjs`](../server/rt/deploy/probe_school.mjs) — M-02 school-network probe (zero external deps): checks `GET /healthz`, WSS 443 RFC 6455 upgrade + Ping/Pong RTT p50/p95, `POST /poll` HTTPS binary fallback, and 60 s idle hold (optional `--ticket-file` for authenticated `0x00 HELLO` hold).
- [`tests/mp_wire_e2e.test.mjs`](../tests/mp_wire_e2e.test.mjs) — read-only cross-worktree wire/reconciliation + loopback HTTP/WS E2E tests (ephemeral port `0`).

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

## 3. Reverse-Proxy & Runtime Gotchas Found During Review
- **Loopback IP bucketing (`server/rt/ws_server.js`):** behind Caddy on `127.0.0.1:8080`, `req.socket.remoteAddress` is always `127.0.0.1`, so `RT_PER_IP_MAX=300` acts as a *global* cap and `RT_NEW_CONN_PER_SEC_IP=20` acts as a global rate limit. Fix in Milestone 3A by reading `X-Forwarded-For` only when `remoteAddress` is loopback (still hashed in memory with daily salt, never logged), or setting proxy limits appropriately.
- **Unauthenticated probe close:** `server/rt/index.js` closes any socket that has not sent `0x00 HELLO` within `helloTimeoutMs` (5 s) using `BYE 4001`. `probe_school.mjs` handles both authenticated (`--ticket-file`, full 60 s idle hold) and unauthenticated runs (`relay_hello_timeout_4001` confirms clean end-to-end framing without a proxy drop).

## 4. Wire & Export Reconciliation Table (Milestone 3A Single-Pass Guide)
Compared read-only across:
- **Client:** `wt-mp-proto-live/js/net/proto.js` (classic script `window.SD.NetProto` + CJS)
- **Relay:** `wt-mp-relay/server/rt/proto.js` (Node ESM)
- **Events:** `wt-mp-shared-events/js/net/street_events.js` (classic script `window.SD.StreetEvents` + CJS)

### Matching wire frames (verified byte-identical round-trip)
| Dir | Op | Name | Bytes | Notes |
|---|---|---|---:|---|
| C→S | `0x00` | `HELLO` | ≤512 | `v, sub, vis, resume[16], len(u16), ticket` (22 B hdr). Client enforces `v >= 1`; relay closes `4009` if `v !== 1`. |
| C→S | `0x01` | `MOVE` | 8 | Exact match (`x:i16, z:i16, yaw:u8, flags:u8, speed:u8`). Bounds enforced in client proto & relay `room.js`. |
| C→S | `0x02` | `EMOTE` | 2 | Exact match. |
| C→S | `0x03` | `STATE` | 3 | Exact match. |
| C→S | `0x04` | `PING` | 3 | Exact match. |
| C→S | `0x05` | `ACT` | 4 | Exact match. |
| C→S | `0x06` | `CHANGED` | 4 | Exact match. |
| C→S | `0x07` | `SUB` | 2 | Exact match. |
| C→S | `0x08` | `THROW` | 5 | Exact match. |
| C→S | `0x09` | `TICKET` | ≤512 | Exact match (`vis, len(u16), ticket`, 4 B hdr). |
| C→S | `0x10` | `LOBBY` | 2 | Exact match. |
| S→C | `0x80` | `WELCOME` | 33+23n | Both match (spec table wrote `37+23n`). See `QUIET` flag delta below. |
| S→C | `0x81` | `SNAP` | 4+8n | Both match (spec table wrote `3+8n`, omitting op byte). |
| S→C | `0x82` | `S_EMOTE`/`EMOTE` | 5 | Exact match. |
| S→C | `0x84` | `PONG` | 7 | Exact match. |
| S→C | `0x86` | `S_CHANGED`/`CHANGED` | 5 | Exact match. |
| S→C | `0x88` | `S_THROW`/`THROW` | 8 | Exact match. |
| S→C | `0x89` | `JOIN` | 24 | Exact match. |
| S→C | `0x8A` | `LEAVE` | 3 | Exact match. |
| S→C | `0x8B` | `EVENT` | 33 | **All 3 modules match byte layout** (`op, k, id, seed, t0, dur, arg, sig[16]`; spec table wrote `32`). See `EVENT_KIND` & `sig` deltas below. |
| S→C | `0x8C` | `S_LOBBY`/`LOBBY` | 11 | Exact match. |
| S→C | `0x8D` | `BYE`/`FULL` | 5 | Exact match. |
| S→C | `0x8E` | `M_PHASE` | 19 | Both match byte layout (spec table wrote `18`). See `MATCH_PHASE` delta below. |

### Deltas to reconcile in Milestone 3A
| Area | Item | Client (`proto.js`) | Relay (`server/rt/proto.js`) | Events (`street_events.js`) | Action |
|---|---|---|---|---|---|
| S→C len | `0x83 S_STATE` | 4 B (no `tick`) | 6 B (`+tick:u16`) | — | Pick one (recommend 6 B w/ `tick` or drop `tick` to 4 B). |
| S→C len | `0x85 S_ACT` | 5 B (no `tick`) | 7 B (`+tick:u16`) | — | Pick one (recommend matching `0x83` decision). |
| S→C ops | `0xA0–0xA6` match relay | Missing (throws) | `4, 9, 6, 5, 5, 5, 4` B | — | Add `0xA0–0xA6` to client decoder once `0x20–0x26` fields align. |
| C→S match | `0x20 M_STATE` (3 B) | `x:i8, flags:u8` | `flags:u8, fort:u8` | — | Unify field layout before wiring `match.js`. |
| C→S match | `0x21 M_THROW` (8 B) | `id:u8, t:u16, fromX:i8, toX:i8, toY:u8, toZFlags:u8` | `x:i16, z:i16, yaw:u8, power:u8, arc:u8` | — | Unify field layout. |
| C→S match | `0x22 M_HIT` (5 B) | `throwId:u8, thrower:u8, what:u8, cell:u8` | `attacker:u8, seq:u8, hp:u8, shield:u8` | — | Unify field layout. |
| C→S match | `0x23 M_BLOCK` (4 B) | `col:u8, row:u8, hp:u8` | `attacker:u8, seq:u8, kind:u8` | — | Unify field layout. |
| C→S match | `0x24 M_BOT` (4 B) | `buddy:u8, x:i8, flags:u8` | `botId:u8, action:u8, arg:u8` | — | Unify field layout. |
| C→S match | `0x25 M_READY` (4 B) | `phase:u8, a:u8, b:u8` | `ready:u8, calm:u8, modePref:u8` | — | Unify field layout. |
| C→S match | `0x26 M_QPROG` (3 B) | `answered:u8, of:u8` | `done:u8, total:u8` | — | Unify field layout. |
| Flags | `WELCOME.flags` | mask `0x03` (`FROZEN`, `VIS`) | emits `0x04` (`QUIET`) | — | Add `QUIET: 1<<2`, bump `WELCOME_FLAGS_MASK = 0x07` on client. |
| Enum | `MATCH_PHASE` | `0..5` (`LOBBY..END`) | `0..6` (`IDLE..DONE`) | — | Align names and upper bound (`0..6`). |
| Enum | `EVENT_KIND` | `1=SANTA, 2=SQUALL, 3=EYES_UP, 4=RELEASE, 5=GATHER, 6=GO_HOME, 7=TREE, 8=QUIET, 9=UNQUIET, 10=CLASS_EVENT` | `1=SANTA, 2=SQUALL, 3=EYES_UP, 4=RELEASE, 5=QUIET, 6=UNQUIET, 7=GATHER, 8=GO_HOME` | `1=flyby, 2=squall, 3=aurora, 4=lantern_walk, 5=group_snowman, 6=game_arrow, 7=goal_fireworks, 8=tree_lighting, 9=eyes_up, 10=gather, 11=go_home` (no `release`/`quiet`/`unquiet`) | Publish **one** canonical `EVENT_KIND` table (`1..14`) shared by all 3 modules. |
| Crypto | `0x8B` `sig` (16 B) | opaque `bytes16` | HMAC-SHA256 over raw 16 B LE struct `(k,id,seed,t0,dur,arg)` | HMAC-SHA256 over UTF-8 `"sd-evt:k:id:nid:seed:t0"` (omits `dur`,`arg`; adds `nid`) | Unify canonical HMAC input (include `nid`, `k`, `id`, `seed`, `t0`, `dur`, `arg`) in relay, `street_events.js`, and PHP. |
| Validation | `uid12` charset | `/^[A-Za-z0-9_-]{1,12}$/` | Printable ASCII `0x21..0x7e` | — | Restrict relay `encodeUid12`/`decodeUid12` to `[A-Za-z0-9_-]`. |
| Exports | Symbol names | `OP`, `MAX_ROOM`, `LOBBY_MODE`, `CLOSE.KICKED`, `CLOSE.PROTO_ERROR`, `WELCOME_FLAGS.VIS`, `encode`/`decode`, `encodeBatch`/`decodeBatch`, `MOVE_FLAGS_MASK` | `OP_C2S`/`OP_S2C`, `MAX_ROOM_HARD`, `MATCH_MODE`, `CLOSE.STAFF_KICK`, `CLOSE.PROTO_ERR`, `WELCOME_FLAGS.VIS_GHOST`, `encodeClientFrame`/`decodeServerFrame`, `encodeBatch` in `poll.js`, `MOVE_FLAGS.MASK` | `EVENT_OP`, `EVENT_FRAME_BYTES`, `EVENT_KINDS`, `encodeEventFrame`/`decodeEventFrame` | Keep thin alias exports or import one shared `js/net/proto.js` directly in `server/rt/`. |

## 5. Verification Commands
```bash
bash -n server/rt/deploy/deploy.sh
node --check server/rt/deploy/probe_school.mjs
node --test tests/mp_wire_e2e.test.mjs
python3 tools/ci/secret_scan.py
```
