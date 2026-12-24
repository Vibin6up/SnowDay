# Snow Day Realtime Relay (`server/rt/`)

Zero-dependency binary WebSocket + HTTPS long-poll relay for Snow Day multiplayer neighborhoods (Node 22+ built-ins only — no `npm install` required).

## Files

- `proto.js` — Strictly binary little-endian opcode tables (zero strings/text/chat in gameplay ops).
- `ws_server.js` — Minimal RFC 6455 binary WebSocket server on `node:http` + `node:crypto` (text frames -> `4006`, ping/pong 20 s, Origin check, per-IP NAT limit 300).
- `ticket.js` — Ed25519 single-use 60 s ticket verifier, 2-min `jti` replay cache, zero-PII enforcement, staff-only `vis=1`.
- `room.js` — 10 Hz shared batched `SNAP`, invisible staff `obs` set (zero `JOIN`/`LEAVE`, excluded from cap), bounds/speed (`27 u/s` w/ hop exception)/rate token buckets, 20 strikes/min -> 5 min silent `quiet`, 30 s resume hold key.
- `poll.js` — HTTPS `POST /poll` binary long-poll fallback (200 ms coalesce, 25 s hold, 5 Hz `SNAP`).
- `match.js` — Snowball Arena dual-door lobby (`coop` / `toss`), neutral Calm Mode auto-steer to `coop`, phase clock, bonus calc `max(20, round(avg_share * 120))` rounded to 5 s, defender-owns-hit relay.
- `index.js` — Entrypoint exposing `/healthz`, HMAC-signed `/stats`, `/internal/kick`, `/internal/mod`, `/internal/event`, daily-salted hash logging (zero IPs/PII), graceful `4008` shutdown.
- `tools/swarm.js` — Load-test bot runner (50 / 200 / 1000 bots).

## Environment File (`/etc/snowrt/relay.env`, mode `0600`)

```env
RT_HOST=127.0.0.1
RT_PORT=8080
RT_ALLOWED_ORIGINS=https://play.snowday.example
RT_PUBLIC_KEYS_JSON={"k1":"CHANGE_ME_BASE64_SPKI_ED25519_PUBLIC_KEY"}
RT_HMAC_SECRET=CHANGE_ME_RANDOM_HEX_SECRET
RT_PER_IP_MAX=300
RT_NEW_CONN_PER_SEC_IP=20
RT_MAX_TOTAL=2000
RT_TICK_MS=100
```

## Caddy 2 Config (TLS port 443 only, access logs off)

```caddyfile
rt.snowday.example {
  log {
    output discard
  }
  reverse_proxy 127.0.0.1:8080
}
```

## systemd Service (`/etc/systemd/system/snowrt.service`)

```ini
[Unit]
Description=Snow Day Realtime Relay
After=network.target

[Service]
User=snowrt
Group=snowrt
WorkingDirectory=/opt/snowday/rt
EnvironmentFile=/etc/snowrt/relay.env
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=2
NoNewPrivileges=yes
ProtectSystem=strict
MemoryMax=512M
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

Firewall: allow only TCP `22` (SSH keys), `80` (ACME), and `443` (`wss://` + `POST /poll`).

## Local Verification & Swarm

```sh
node --test server/rt/test/relay.test.mjs
node server/rt/tools/swarm.js --bots 50 --rooms 5 --duration 5 --url ws://127.0.0.1:8080/ws
```

For staging load tests (`50` / `200` / `1000` bots), supply `SWARM_PRIVKEY_PEM` pointing to a test Ed25519 signing key paired with the staging relay's `RT_PUBLIC_KEYS_JSON`, and target `wss://rt.snowday.example/ws`.
