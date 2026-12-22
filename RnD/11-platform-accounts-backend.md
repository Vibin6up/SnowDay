# Server platform (accounts, roles, data, API, security, privacy, hosting): design and build plan

Design agent 11, ID prefix `PLAT-`. Look-only: nothing in the game was changed. This file answers requirement C1 in
full and gives C2 (dashboard), C3 (neighborhoods) and C4 (multiplayer snowball) the schema and API they stand on.
It follows the owner decisions in `00-DECISIONS.md` (D1 to D17, as of 12-22). Realtime transport belongs to file 12
and dashboard screens to file 13; this file fixes the boundary to both.

**Not legal advice.** Section 8 lists what the law and districts usually expect. A lawyer or the district's own
privacy officer has the final word.

Words used here: *staff* = a teacher or parent account. *Class-less* = a student account that has not joined a class.
*Guest* = play with no account, saved on the device only (today's behaviour).

## Summary
- **Today there is no server.** Saves, coins, settings and scores sit in one `localStorage` key; the teacher PIN is a
  constant in public source; any child with DevTools can set their coins.
- **Stack:** PHP 8.2+ and MySQL on the existing Hostinger Premium plan, one front controller under `/api/v1/`, PDO,
  numbered SQL migrations, one small library. Same origin as the game: first-party cookies, no CORS.
- **Load:** 50 children at once uses a few percent of the plan's 40 PHP workers, because answers are batched and
  nothing polls. The 3 GB database cap is reached near 4,800 students.
- **Realtime cannot run on shared hosting** (no inbound WebSockets). It goes on a small VPS (D1, D2) that trusts a
  60-second ticket signed by PHP and holds only the public key.
- **Sign-in:** Google's button, ID token checked on the server, opaque HttpOnly session cookie, only
  `openid email profile`. Plus a class-code + picture-password login (D3) for districts that block it, and guest play.
- **Roles:** student by domain, or a "No" player account that waits for a class code (D10); teacher or parent
  pending until a teacher code or owner approval; one owner from private server config.
- **Data:** tables for what teachers query or the server must guard (answers, daily roll-ups, coins, enrollments,
  settings, home lots); small JSON sections for cosmetics. Full `CREATE TABLE` statements are in section 5.
- **Coins become server-authoritative:** append-only ledger, idempotent grant ids, per-source caps, server prices.
- **Sync:** one batched, idempotent `POST /sync` with a device outbox, so weak Wi-Fi never loses or doubles work.
- **Before the first real student:** privacy policy, terms, written retention policy and security program (2025
  COPPA rule), data sheet, and a Google-admin set-up sheet. Open items: 11 questions for Michael at the end.

## How it works today
| Thing | Where | What it does now |
|---|---|---|
| Save store | `js/core/save.js:5,338-348` | One key `snowDay.v1` = `{players[], settings}`. `normPlayer` (270-300) is the full player shape |
| Player shape | `save.js:274-299` | `id, name(≤14), v:2, googleSub, email, classId` (placeholders, always null), `grade, subject, lockedByTeacher, look, coins, owned[], equip{}, porch{spots, jingle}, access{}, skillStreaks, pendingRemediation, mathScaffold, achievements[], unseenGoals[], stats{plays, best, skills, daily}, pendingSync[], townFound, townSeen, created, updatedAt` |
| Settings | `save.js:8-31` | One device-wide object for every player: `skills{}` on/off, `qCount, fightRound, calmMode, cocoaBuild, readAloud, readChoices, voiceName, speechRate, sound, music, volumes, quality, currencyMode, unlockAllGames, roamLimit, timeOfDay, notifyRemediation, teacherWebhookUrl, teacherAlerts[≤100]` |
| Answers | `questions.js:197-219`, `save.js:644-652` | `Q.record(q, firstTryCorrect, ms)` keeps only `stats.skills[id]=[right,total]` and per day `[right,total,ms]`. No item, choice, grade, level, game or time is kept |
| Game sessions | `save.js:657-665` | `pendingSync` gets `{type:"session", game, score, day, t, secs, right, total, coins}`, capped at the last 200. Nothing ever sends it |
| Coins | `save.js:451-459` | `addCoins(n)` adds to `p.coins`, floor 0. Callers: `games.js:342,387` (game results), `town.js:2021` (+25), `2252` (+20), `2267` and `2289` (+15), `4610` (+1 per snowflake). No ledger |
| Shop | `save.js:465-471` | `buy(itemId, price)`: the **caller passes the price** (`ui.js:1020`, `town.js:4369`). 141 `price:` entries in the code, highest 900 |
| Teacher gate | `ui.js:115-157` | `TEACHER_PIN = "1225"`, 5-minute grace. Guards teacher settings (`ui.js:2370`) and the grade picker (`ui.js:1974`) |
| Title and boot | `main.js:7,190-204`, `ui.js:399-436` | `save.load()`, a grid of local players, "New player" opens the creator (name typed with on-screen letters, `ui.js:1916-1922`, 12 characters) |
| Backup | `ui.js:2873-2882`, `save.js:349-354` | Export and import of the whole save as a JSON file, behind the PIN |
| Alerts | `remediation.js:49-60, 62-100` | A refresher alert is saved on the device and optionally POSTed, with the student's name, to any HTTPS URL typed into teacher settings |
| Second key | `town.js:1637-1639` | `snowDay.town.v1` mirrors daily finds and visited places per player |
| Town | `town.js:81-92, 4650-4660, 1652` | 9 house lots. `addRemote / updateRemote / removeRemote` exist with no networking. Remote budget 3 full + 10 light |
| Build | `tools/make_web.py:27-58, 93-101` | Copies the game to `dist/snowday-web` (11 MB), turns the cheat off, writes `.htaccess` (types, compression, caching, noindex). No security headers. No server code |
| Earlier design | `DESIGN_v2.txt:308-337` | PHP + SQLite, five tables, `api/auth.php`, `api/sync.php`. Never built (`STATE.md:7`) |
| This machine | checked 12-22 | `php`, `mysql`, `sqlite3` are not installed. Phase 2 must install PHP and MariaDB for local work |

## Findings in today's code (all are removed or fenced by the design below)
### PLAT-01 Teacher PIN is a constant in a public repository
- Type: bug (security) | Priority: P1 | Effort: S | Depends on: PLAT-30 for the real fix
- Evidence: `js/core/ui.js:115`. The repo is public on GitHub and the same file ships to every browser.
- Problem: any student can read the PIN in DevTools or on GitHub, then change grades, timers and skills.
- Proposal: signed-in play has no PIN at all (roles decide). Guest play keeps a device PIN that the adult sets on
  first use, stored as a salted hash in `localStorage`. Remove the constant from source.

### PLAT-02 Coins, items and prices are trusted from the browser
- Type: architecture | Priority: P1 | Effort: L | Depends on: PLAT-56, PLAT-62
- Evidence: `save.js:451-471`; price passed by the caller at `ui.js:1020`; cheat word at `main.js:575` (the web build
  turns it off, `make_web.py:93-94`).
- Problem: `SD.save.player.coins = 99999; SD.save.persist()` in the console works. Fine alone on one device; not fine
  once classmates see each other's porches and teachers gift coins.
- Proposal: server ledger and server price list (PLAT-56). The local number becomes a display copy.

### PLAT-03 The alert webhook sends a student's name to any URL
- Type: bug (privacy) | Priority: P1 | Effort: S | Depends on: PLAT-58 (server alerts)
- Evidence: `remediation.js:49-60` posts `playerName`, grade and skill with `mode:"no-cors"`; URL typed at
  `ui.js:2775-2782`, saved in `settings.teacherWebhookUrl` (`save.js:29`).
- Problem: student data leaves the site to an unvetted third party. A district agreement forbids this.
- Proposal: delete the webhook. Alerts go to the server (`teacher_alerts`) and show on the dashboard.

### PLAT-04 Free-text names will be seen by other children
- Type: UX (safety) | Priority: P1 | Effort: M | Depends on: PLAT-51
- Evidence: player name typed freely (`ui.js:1916-1922`, kept to 14 characters at `save.js:275`); pet name free text,
  16 characters (`save.js:566-580`); names are drawn on town labels (`town.js:427`). HTML output is escaped with
  `U.esc` (`util.js:13`; seen at `ui.js:161, 429`; not checked at every use).
- Problem: with neighborhoods, a typed name or pet name is a message to nine other children.
- Proposal: name policy in PLAT-51. No child-typed text is ever shown to another child.

### PLAT-05 Settings are per device, not per student or class
- Type: architecture | Priority: P1 | Effort: M | Depends on: PLAT-55
- Evidence: one `settings` object (`save.js:8-31`); `skills{}` switches apply to every player on the device.
- Problem: requirement C2 needs class defaults, per-student overrides and separate question grades per subject.
- Proposal: server-resolved settings (PLAT-55). The device keeps only device things (volume, quality, voice).

### PLAT-06 Backup import can overwrite anything
- Type: bug (integrity) | Priority: P2 | Effort: S | Depends on: PLAT-67
- Evidence: `save.js:350-354`, `ui.js:2878-2882`.
- Problem: an edited backup file sets any coins and items. Harmless for guests; must not reach an account.
- Proposal: import and export stay for guest play only. Accounts use the one-time migration (PLAT-67) and the
  server export (PLAT-82).

### PLAT-07 The local player carries `email` and `googleSub` fields
- Type: architecture (privacy) | Priority: P2 | Effort: S | Depends on: PLAT-65
- Evidence: `save.js:276`.
- Problem: if these were filled, a shared Chromebook would hold a child's email in plain `localStorage`.
- Proposal: never store email or the Google id in the browser. The cached profile holds `public_id`, display name
  and cosmetics only, and is wiped at sign-out.

### PLAT-08 The site sends no security headers
- Type: bug (security) | Priority: P2 | Effort: S | Depends on: none
- Evidence: `tools/make_web.py:27-58` (the only headers are caching and `X-Robots-Tag`). `index.html:374` has an
  inline script, and `index.html:373` loads three.js from cdnjs in the source copy (the web build swaps in the local
  file).
- Proposal: header set in PLAT-74. Move the inline script to a file so a strict policy is possible.

## 1. Hosting reality check
### PLAT-10 What Hostinger shared hosting can and cannot do
- Type: architecture | Priority: P0 (decides everything else) | Effort: S (checks) | Depends on: Michael's panel

The site is on **Hostinger Premium Web Hosting** (decision D2; Michael read the panel: 20 GB disk, 2 GB RAM, 1 CPU
core, 40 PHP workers, 80 max processes, 10 MySQL databases, unmetered bandwidth, server in the USA). Those match
the "Web Premium" column of Hostinger's own limits page (plan version "v6", read 12-22; see Sources). The MySQL
and time limits in that column come from the page and are **unverified for this exact account**.

| Limit | **Web Premium (this site)** | Business / "Unlimited" | Cloud Pro (was Startup) | Meaning for Snow Day |
|---|---|---|---|---|
| PHP workers (requests served at once) | 40 | 60 | 100 | Each API call must finish in well under 1 s. Long-polling or server-sent events would hold one worker per child, so 30 children would use most of a plan |
| CPU cores / RAM | 1 / 2 GB | 2 / 3 GB | 4 / 4 GB | Light JSON API is fine; heavy report queries must hit roll-up tables |
| MySQL connections per user | 50 | 75 | 100 | One short connection per request; never persistent connections |
| MySQL max query time | 60 s | 120 s | 1,800 s | Purge and roll-up jobs work in small chunks |
| Max database size | 3 GB | 3 GB | 6 GB | The real ceiling: about 4,800 students with 90-day raw answers (PLAT-59) |
| PHP max execution | 360 s | 360 s | 480 s | Enough for cron jobs in chunks |
| Max processes / entry processes | 80 / 40 | 120 / 60 | 200 / 100 | A Node.js app on the plan shares these with PHP |
| Node.js web apps (the panel lists Express, Fastify, Hono, Node 18-24) | see below | see below | see below | Hostinger's Node.js limits page says of Web and Cloud plans: a request is stopped after **120 s**, apps **cannot accept incoming WebSocket connections**, background workers stop on restart, no custom ports. Whether the feature is switched on for this account is unverified, but by that page it would not help realtime play even if it is |

Can do: HTTPS with a free certificate (unverified which issuer; Hostinger includes SSL on these plans), PHP 8.x with
PDO MySQL and OpenSSL, MySQL or MariaDB with phpMyAdmin, cron jobs from the panel (smallest interval unverified),
`.htaccess` rewrites on LiteSpeed, Git deployment from the panel, SSH on Premium and above (one third-party source;
unverified).

Cannot do: a WebSocket server, any process that stays alive, Redis or other services, raising the database cap,
guaranteed CPU (noisy neighbours), server-side cron more often than the panel allows.

What that means:
1. **Accounts, saves, class codes, reports, coins, neighborhood lots and decorations all fit shared hosting.** These
   are short request-and-reply calls.
2. **Live positions and the multiplayer snowball fight do not.** They need a server that holds connections open.
3. Seeing a classmate's house, porch decorations and jingle needs no live connection: it is saved data served by
   the API. So a first version of neighborhoods ("visit while they are away") can ship on shared hosting alone.

### PLAT-11 Recommended stack
- Type: architecture | Priority: P0 | Effort: M (skeleton) | Depends on: PLAT-10

| Layer | Choice | Why |
|---|---|---|
| Language | PHP 8.2 or newer (8.3 preferred) | Already on the host, no daemon to manage |
| Structure | One front controller `api/index.php`, a 150-line router, plain classes under `server/src/` (`Auth`, `Sync`, `Wallet`, `Classes`, `Reports`, `Owner`). No framework | A framework adds update work and attack surface for about 70 endpoints. Slim 4 is the fallback if the team wants one |
| Database | MySQL 8 or MariaDB 10.6+ (Hostinger's engine and version: unverified), InnoDB, `utf8mb4`, PDO with real prepared statements (`ATTR_EMULATE_PREPARES=false`), `ERRMODE_EXCEPTION`, session `time_zone='+00:00'` | Requirement C1 names MySQL. SQLite (the earlier design) struggles with 30 children writing at once and has no panel tooling |
| Libraries | `firebase/php-jwt` only (Google token check), version pinned, installed by Composer in CI | Small and widely used. The big Google API client is not needed |
| Paths | Public: `…/snowday/api/index.php` and `.htaccess` only. Code, vendor and migrations in `~/snowday-app/` above the web root. Secrets in `~/snowday-private/config.php` | A misconfigured server can never serve source or secrets |
| API style | JSON over HTTPS, versioned `/api/v1/…`, same origin as the game, `Cache-Control: no-store` | No CORS, first-party cookies |
| Realtime | Not here. Signed ticket out, signed results in (PLAT-12) | Lets file 12 choose the host freely |

`.htaccess` for the API folder (LiteSpeed reads Apache rules):
```
RewriteEngine On
RewriteCond %{REQUEST_FILENAME} !-f
RewriteRule ^ index.php [QSA,L]
Header always set Cache-Control "no-store"
Header always set X-Content-Type-Options "nosniff"
```

### PLAT-12 The boundary to the realtime server (for file 12)
- Type: architecture | Priority: P1 | Effort: M | Depends on: PLAT-11, PLAT-57

The realtime server never reads the database and never sees a cookie.
1. The game calls `POST /api/v1/rt/ticket {neighborhood_id}` (or `{match_id}`). The platform checks the session, the
   enrollment and the neighborhood, then returns `{url, ticket, expires_in: 60}`.
2. `ticket = base64url(json) + "." + base64url(signature)` with
   `json = {v:1, kid, aud:"rt", jti, iat, exp (iat + 60 s), uid (public id), cid (class public id), nid,
   role: "student"|"staff", name, grade (appearance grade), home: {nid, lot} | null, cap}`. `nid` is the room
   being entered (any neighborhood of the child's class: visiting is free, D16); `home` is where the child's
   house stands; `cap` is the room's visitor limit (PLAT-57). No email, no numeric ids, nothing from the session
   cookie.
   **Signature: Ed25519** (`sodium_crypto_sign_detached` in PHP, built in since 7.2; `crypto.verify` in Node).
   The private key lives only in the PHP config. The VPS holds only the **public** key, so a break-in on the VPS
   cannot mint tickets or impersonate anyone. `kid` allows key rotation (the VPS accepts two public keys during a
   change).
3. The game opens the socket and sends the ticket as its first message (never in the URL, which gets logged). The
   realtime server checks signature, `aud`, `exp` and that the `nid` matches the room asked for, and rejects a
   reused `jti` (kept in memory for 2 minutes). A newer ticket for the same `uid` closes the older connection (one
   presence per child).
   - **Staying trusted:** a connection is good for 15 minutes. Every 10 minutes the game fetches a fresh ticket
     and sends it over the open socket; if none arrives, the server closes the connection. So a suspended,
     removed or signed-out child drops out within 15 minutes with no call between the servers.
   - **Immediate removal:** when a teacher removes a student or the owner suspends an account, PHP calls
     `POST https://<rt host>/internal/kick {uid}` signed as in step 5. Best effort; the 15-minute rule is the
     backstop.
   - A ticket request is one cheap call at connect, at each 10-minute refresh and after a drop (with backoff).
     It is not a polling loop.
4. Looks, porches and jingles are fetched over HTTPS from `GET /api/v1/neighborhoods/{id}` (cached with ETag). The
   socket carries only small live messages (position, emote, "my porch changed, refetch").
5. Results come back by `POST /api/v1/internal/rt/match-result` with header
   `X-SD-Signature: t=<unix>,v1=<HMAC-SHA256(t + "." + body, RT_RESULT_SECRET)>`, rejected if `t` is more than 5
   minutes old. This shared secret is the only secret on the VPS; the kick call in step 3 is signed the same way
   in the other direction. If it leaked, the worst case is fake match results, which the platform caps (4
   players, a coin limit each). The platform, not the realtime server, grants coins (idempotent id
   `match:<id>:<uid>`).
6. If the realtime server is down, the game still works alone; `rt/ticket` returns `503 realtime_unavailable`.

Options for where it runs (file 12 decides):
| Option | Adds | Monthly cost | Notes for privacy and operations |
|---|---|---|---|
| Hostinger VPS "KVM 1" (1 vCPU, 4 GB) | WebSockets, any process, could later host the database too | about $6.50 promo, about $12 on renewal (third-party price pages; unverified) | Same vendor, so no new subprocessor. Someone must patch and monitor a Linux box (automatic security updates on, firewall open on 443 and SSH only) |
| Cloudflare Workers + Durable Objects | WebSockets at the edge, no server to patch | from $5 | New subprocessor to list; live positions pass through it but nothing is stored |
| Hosted pub/sub (Ably, Pusher and similar) | Channels and presence | free tiers, then about $30+ | New subprocessor; less control over what is logged |
| HTTP polling on shared hosting | Nothing new | $0 | 10 children at 2 requests a second is 20 requests a second per neighborhood. Not workable past one class |
| WebRTC peer to peer | No relay cost | $0 | School networks often block it, and children's IP addresses are exposed to each other. Not recommended |

Decided (D1, D2): Michael will launch a small VPS for realtime, at up to about $10 a month. Accounts, saves,
reports and MySQL stay on the Premium plan (panel backups, no server to patch); the VPS runs only the stateless
relay on its own subdomain over `wss` on port 443. For the planning load (50 children at once in 5 to 6
neighborhoods) the smallest tier (1 vCPU, 1 to 4 GB RAM) has room for several hundred children (orchestrator's
estimate in `00-DECISIONS.md`; file 12 confirms). Price check: Hostinger's own smallest VPS is inside the budget
at its promotional price but may renew slightly above it (unverified); a Cloudflare Workers plan or another
provider's 1 GB VPS fits under $10 at list price. Moving the API and database to that VPS later is a config
change, because nothing in this design depends on shared hosting.

How to settle the Node.js question in ten minutes, if anyone still wants to: deploy a 15-line Node app that
upgrades `/ws` to a WebSocket and echoes, open it from a browser console, and see whether the upgrade succeeds and
survives two minutes. Expected result from Hostinger's page: it fails.

### PLAT-13 Cost picture
- Type: architecture | Priority: P2 | Effort: S | Depends on: PLAT-10

| Item | Cost | When |
|---|---|---|
| Current Hostinger plan | already paid | now |
| Google sign-in (OAuth client, Google Identity Services) | $0 | M1 |
| Subdomain and certificate (PLAT-14) | $0 on the same plan (unverified) | M0 |
| Realtime VPS or service | up to about $10 a month (decision D1) | when file 12 ships |
| Off-site backup storage (about 5 GB) | under $1 a month, or $0 with a monthly manual download | M2 |
| Uptime check (one health URL, no student data) | $0 on a free tier | M1 |
| Email for teacher codes | $0 (the owner sends them by hand, as required) | M1 |
| Lawyer review of the privacy policy and district agreement | one-time, a rough guess of $500 to $2,000 | before the first district signs |
| Bigger hosting at about 5,000 students | Cloud plan or a larger VPS, roughly $10 to $30 a month (unverified) | only on growth |

### PLAT-14 Put the game on its own subdomain
- Type: architecture (security) | Priority: P1 | Effort: S | Depends on: Michael (DNS in the panel)
- Problem: browsers isolate by origin (scheme + host), not by folder. At `6uplabs.com/snowday/` every other page,
  plugin or app on `6uplabs.com` shares the game's origin. One script-injection bug anywhere on the main site could
  act as a signed-in teacher. Cookies set for the host are also sent to every other app on it.
- Proposal: serve the game and API at `snowday.6uplabs.com` (name is Michael's choice) with `6uplabs.com/snowday/`
  redirecting there. The session cookie then uses the strict `__Host-` prefix. If Michael prefers the folder, the
  design still works with `Path=/snowday/`, but the risk above stays and must be accepted in writing.
- Do this **before** creating the Google OAuth client, so the authorized origin is right the first time.

### PLAT-15 What Michael must check in the hosting panel (hPanel)
- Type: architecture | Priority: P0 | Effort: S | Depends on: none
1. (Known: Premium Web Hosting, decision D2.) Renewal date, and whether the Node.js web-app feature is on for this
   plan (only matters if file 12 wants to test it; see PLAT-10).
2. PHP version offered (need 8.2+), and that `pdo_mysql`, `openssl`, `json`, `mbstring`, `curl`, `sodium` are on.
3. Database engine and version (MySQL 8 or MariaDB 10.6+?), databases allowed, size cap, remote access setting
   (keep remote MySQL off).
4. SSH access: is it there, can a public key be added, is `git`, `php` CLI and `composer` on the shell?
5. Cron jobs: smallest interval, and whether a cron line can run `php` from the home folder.
6. Folder layout: can files live above `public_html` (expected `~/domains/<site>/public_html/`; unverified)?
7. Subdomains and free certificates; is "Force HTTPS" on?
8. Backups: daily or weekly, how many days kept, do they include databases, how is a restore requested?
9. What else runs on `6uplabs.com` (WordPress, other apps, staging copies)?
10. Is LiteSpeed cache applied to PHP responses by default (the API must never be cached)?
11. Bandwidth or "resource usage" warnings to date (the game is an 11 MB download; 500 students on a Monday
    morning is 5.5 GB before browser caching helps).
12. Is a Hostinger mailbox available for a `privacy@` address (needed on the policy pages)?

### PLAT-16 Load budget: the API must fit inside 40 PHP workers and one CPU core
- Type: perf (architecture) | Priority: P0 | Effort: S (rules) + M (load test) | Depends on: PLAT-11, PLAT-65

Planning load (D2): 50 children at once. Design load: ten times that, so growth is not a rebuild.

| Traffic | At 50 children | At 500 children | Notes |
|---|---|---|---|
| `POST /sync` (one every 30 s per child, plus one at each game end) | about 2 a second | about 20 a second | The only steady call. Everything a child's game needs comes back in its reply |
| Sign-in burst at the start of a lesson | 50 in a minute | 500 in two minutes (about 4 a second) | One token check (about 1 ms of CPU) and 3 to 5 queries each |
| Shop, class join, house claim, ticket | a few a minute | under 1 a second | On demand only |
| Teacher dashboard | 1 to 3 teachers, a call per click; the "today" view refreshes every 60 s while open | 20 teachers | Reads roll-up tables only |
| Workers busy on average (at 60 ms a call) | about 0.15 of 40 | about 1.5 of 40 | CPU, not workers, is the first limit: one core gives roughly 25 to 40 API calls a second (estimate) |
| Game files (11 MB build, more with the voice) | 550 MB in the first minutes of a first visit | 5.5 GB | Served by LiteSpeed, not PHP workers; cached for 30 days by `.htaccess` |

Rules that keep it there:
1. **No polling loops and no held-open requests.** No long polling, no server-sent events, no "is there anything
   new?" timers. A teacher's change reaches a child inside the next sync reply (`config.rev`, PLAT-65).
2. **Batch everything.** Answers, sessions, coins and cosmetic changes share one request (PLAT-65). An answer is
   never its own request.
3. **Server-controlled pacing.** Every sync reply carries `next_sync_s` (default 30). Under load the server raises
   it (60, 120) and every client slows down with no deploy. Clients add random jitter of ±20%.
4. **Budgets:** median under 60 ms, 95th percentile under 250 ms, at most 8 queries for a typical sync, every
   query on an index, no report query on raw `answer_events` except the paged drill-down.
5. **One database connection per request, opened lazily** (`/bootstrap` and `/health` without the database check
   open none), closed at the end. 50 connections per user on this plan is then ample.
6. **Nothing slow inside a request:** no outbound HTTP except the rare refetch of Google's keys (cached for
   hours), no email sending, no report building over raw rows. Slow work goes to cron in chunks.
7. **Fail soft:** if PHP or MySQL is saturated the game keeps playing from its snapshot and outbox (PLAT-65) and
   backs off.
8. **Load test before M3 goes live:** a script (k6 or a small Node script) replays 500 fake students for 10
   minutes against staging from the seed data (PLAT-90); pass = budgets in rule 4 with no 5xx.
At 50 children this plan runs at a few percent of its capacity. The database size cap (PLAT-59), not request
load, is what eventually forces a move.

## 2. Google sign-in
### PLAT-20 Google Cloud set-up (one time, by Michael)
- Type: new feature | Priority: P0 | Effort: S (plus days of waiting for Google) | Depends on: PLAT-14, PLAT-85 pages
1. Create two Google Cloud projects: `snowday-prod` and `snowday-dev` (Google recommends separate projects for test
   and production, and admins see every client id tied to a brand). Own them with an account that will not be lost
   (two owners if possible).
2. Google Auth Platform → Branding (the "OAuth consent screen"): app name "Snow Day", support email, logo, home
   page, **privacy policy URL** and terms URL on the same domain, authorized domain `6uplabs.com`. Prove ownership
   of the domain in Google Search Console.
3. Audience: user type **External**, publishing status **In production** (an app left in "Testing" only admits
   listed test users).
4. Data access (scopes): `openid`, `email`, `profile` and nothing else. These are non-sensitive, so the long
   verification is not mandatory. **Brand verification** (the lighter check) is still needed for the name and logo
   to show; allow one to two weeks (unverified).
5. Clients → Web application. Authorized JavaScript origins: the exact production origin
   (`https://snowday.6uplabs.com`, or `https://6uplabs.com` and `https://www.6uplabs.com` if the folder stays). An
   origin is scheme + host, so the `/snowday/` path is not part of it. Authorized redirect URI (only used by the
   fallback mode in PLAT-22): `https://<origin>/api/v1/auth/google/redirect`.
6. The dev project's client lists `http://localhost:8080` and the staging origin.
7. The client id is public (it ships in the page). There is **no client secret** in this flow, so nothing secret
   goes to the browser or the repo.

### PLAT-21 The sign-in handshake, end to end
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-20, PLAT-52 (tables)
1. Game loads and calls `GET /api/v1/bootstrap`. Reply holds `accounts_mode`, `google_client_id`, flags. If the call
   fails or the mode is `off`, the title screen is exactly today's.
2. The sign-in screen (not the game) loads `https://accounts.google.com/gsi/client`. This is the only third-party
   script in the product and it is loaded only on that screen.
3. Game calls `POST /auth/nonce`. Server returns a random `nonce` and remembers its hash in a 5-minute, HttpOnly
   cookie.
4. `google.accounts.id.initialize({client_id, nonce, callback, ux_mode: "popup", auto_select: false,
   use_fedcm_for_button: true})`, then `renderButton(…, {type: "standard", size: "large", shape: "pill",
   text: "signin_with"})`. Google draws the button; its look must not be altered beyond those options.
5. Child or adult clicks. Google's popup shows the account (or the account list). Google returns `credential`, an
   ID token (a signed JWT), to the callback.
6. Game posts `{credential}` to `POST /auth/google` with header `X-SD-Client: 1` (JSON only).
7. Server checks, in this order, and refuses on the first failure:
   - JWT header `alg` is `RS256` and `kid` matches a key from `https://www.googleapis.com/oauth2/v3/certs` (keys
     cached in `app_kv` for the time Google's `Cache-Control` allows; one refetch if the `kid` is unknown).
   - Signature is valid.
   - `aud` equals our client id exactly. `iss` is `accounts.google.com` or `https://accounts.google.com`.
   - `exp` is in the future and `iat` is not more than 60 s ahead of the server clock.
   - `nonce` matches the cookie from step 3; the cookie is then deleted (a token cannot be replayed).
   - `email_verified` is `true`, and `sub` is present.
   - `hd` (the Workspace domain) is recorded. The email's domain is trusted for role and school rules **only when
     `hd` is present or the domain is `gmail.com` / `googlemail.com`**. Otherwise (a consumer Google account made
     with some other address) the account is treated as unaffiliated: it gets the role question and cannot pass a
     school domain lock.
8. Identity is the `sub` claim, never the email (emails get renamed and reused).
9. Server finds or creates the user by the rules in section 3, creates a session row and sets the cookie
   (PLAT-24). Reply: `{state: "signed_in", me:{…}}` or `{state: "needs_role"}`.
10. The ID token is thrown away. Nothing from Google is stored except `sub`, the email or its keyed hash, the
    domain, `hd`, and a first name with last initial (PLAT-51). No profile picture, no access token, no refresh
    token, no calls to other Google APIs.

Failure replies: `400 bad_token`, `401 token_expired`, `409 nonce_mismatch`, `403 email_unverified`,
`403 account_suspended`, `403 domain_blocked`, `429 slow_down`, `503 accounts_off`.

### PLAT-22 Button, One Tap, popups and cookies
- Type: UX | Priority: P1 | Effort: S | Depends on: PLAT-21

| Topic | Decision | Why |
|---|---|---|
| Button or One Tap | **Button only** for launch | One Tap appears by itself, has cool-down periods after being closed, and can be switched off by Chrome's "third-party sign-in" setting or a school policy. A large button a teacher can point at is clearer for a six-year-old |
| Returning users | The session cookie covers the school day. Later (P3): `auto_select` so a returning child is signed in with no click | Auto sign-in runs through the browser's FedCM dialog; test on managed Chromebooks first |
| Popup blocked or closed | The click is a user gesture, so Chrome normally allows the popup. If no credential arrives in 60 s, or the popup is closed, show "Try again" and a second link "Sign in a different way" that uses `ux_mode: "redirect"` | Redirect mode posts the token to `/auth/google/redirect` as a form. The server must then check Google's `g_csrf_token` (cookie value equals form value) because the custom header is not available |
| FedCM | Pass `use_fedcm_for_button: true`. Google's guide says FedCM is optional for the button and needed for One Tap and auto sign-in | Keeps working if Chrome tightens popups |
| Third-party cookies | Not needed. Chrome kept third-party cookies as a user choice (announced July 2024), and the button's popup never depended on them. Our session cookie is first-party. The realtime server uses tickets, not cookies | No part of the design breaks if a school blocks third-party cookies |
| Content Security Policy | Allow `https://accounts.google.com/gsi/client` (script), `https://accounts.google.com/gsi/` (frame, connect) and `https://accounts.google.com/gsi/style` (style). Send `Cross-Origin-Opener-Policy: same-origin-allow-popups` | Google's documented requirements; a stricter opener policy breaks the popup |
| iPad / Safari | Button flow works; One Tap is limited there | Another reason for button only |
| In-app or embedded browsers | The game must be opened in a real browser tab, not inside an LMS iframe | Google blocks sign-in in embedded web views |

### PLAT-23 School reality: Google Workspace for Education and users under 18
- Type: new feature (docs + UX) | Priority: P0 | Effort: S (sheet) + S (in-game help) | Depends on: PLAT-20

Checked against Google's admin help and developer pages on 12-22 (see Sources). Menu paths are from memory and
marked where unverified.

What Google does: in Workspace for Education, users marked **under 18** cannot use a third-party app that the
district has not configured. K-12 districts normally have every student marked under 18 (unverified default).

What the student sees when the district has done nothing: Google's own page inside the popup, **"Access blocked:
Your institution's administrator needs to review Snow Day"** (Error 400 `access_not_configured`), with a
"request access" option that sends a request to the admin. If the admin has blocked the app the error is
`admin_policy_enforced`. Our page receives no token and no error code; it only sees that the popup closed.

What the district's Google admin must do, one of:
1. **Allow sign-in-only apps for everyone (fastest).** In the Admin console, in the settings for unconfigured
   third-party apps for users designated under 18, choose *"Allow users to access third-party apps that only
   request basic info needed for Sign in with Google."* Snow Day asks only for name, email and profile picture
   permission (and stores less), so it qualifies with no per-app work. (Exact wording from Google's help page; the
   path Security → Access and data control → API controls → Settings is unverified.)
2. **Approve Snow Day by name (what careful districts do).** Security → Access and data control → API controls →
   Manage third-party app access → Configure new app → search by our **OAuth client id** → choose the student
   organizational units → access **Limited** (enough, since only sign-in scopes are used) → read and tick the
   **parental consent confirmation** → save. Or approve it from "Apps pending review" after a student's request.
3. Bulk upload a CSV row `Snow Day, web application, <client id>, /, limited`.

Note for the privacy file: in option 2 the admin confirms that the school has parental consent where the law
needs it. That confirmation is the school acting for parents, which is the model section 8 relies on.

Work items:
- A one-page "IT admin set-up" sheet (PDF and web page): app name, client id, scopes, what is stored, the steps
  above, links to the privacy policy and data sheet, contact address.
- In the game: if the popup closes with no credential, show a card: "Your school may need to allow Snow Day. Show
  this to your teacher." with a short link and QR code to the sheet, plus the two ways to keep playing (below).

### PLAT-24 Sessions, cookies, CSRF, sign-out, shared Chromebooks
- Type: architecture (security) | Priority: P0 | Effort: M | Depends on: PLAT-21

- **Token:** 32 random bytes from `random_bytes`, sent as the cookie, stored only as SHA-256 in `sessions`.
  Opaque server sessions (not JWTs) so a session can be revoked at once (suspend, sign-out everywhere).
- **Cookie:** `__Host-sd=<token>; Secure; HttpOnly; SameSite=Lax; Path=/` on the subdomain. In the folder set-up:
  `__Secure-sd=…; Path=/snowday/`. No `Domain` attribute. PHP's own session system is not used.
- **CSRF, three layers:** (1) `SameSite=Lax`; (2) every state-changing call must be `POST/PUT/PATCH/DELETE` with
  `Content-Type: application/json` and header `X-SD-CSRF: <token>`, where the token is
  `HMAC(csrf_secret, session id)` handed out by `GET /me`; (3) the server rejects any such call whose `Origin`
  header is not the site's own origin (and checks `Sec-Fetch-Site: same-origin` when the browser sends it).
  Sign-in itself is protected by the nonce (PLAT-21) and the same Origin check.
- **Page-unload sends** use `fetch(url, {keepalive: true, headers})`, not `sendBeacon`, because `sendBeacon` cannot
  carry the CSRF header. Body limit 64 KB, which fits one batch.
- **Lifetimes:**

| Session kind | Idle limit | Hard limit | Notes |
|---|---|---|---|
| Student | none | 12 hours from sign-in | One school day. The next morning is one click. A class can be switched to 30 days for 1:1 devices or home use (`classes.student_session_days`) |
| Staff (teacher, parent) | 2 hours | 12 hours, or 14 days with "Keep me signed in on this computer" | Dashboard shows student data, so idle time matters |
| Owner | 30 minutes | 12 hours | Role changes, deletes and code issuing also need a sign-in within the last 10 minutes (`elevated_until`); otherwise the console asks for a fresh Google sign-in |
| Pre-signup (role question pending) | 15 minutes | 15 minutes | Holds the checked token claims; no `users` row yet |

- **Sign-out:** `POST /auth/logout` marks the session revoked, clears the cookie, and the page calls
  `google.accounts.id.disableAutoSelect()`. The device cache for that user (profile snapshot, outbox) is deleted
  after one last sync attempt. `POST /auth/logout-all` revokes every session of the user.
- **Switching accounts on a shared device:** the title screen always shows who is signed in (avatar + name) with a
  large "Not you? Switch player" button. It signs out, then shows the Google button, whose popup lists the Google
  accounts in that browser. Snow Day cannot sign a child out of Google itself; on a shared computer the real fix is
  the school's per-student ChromeOS sign-in, which also gives each child a separate cookie jar. The sheet for
  teachers says this in one line.
- **Two devices at once:** allowed. Sync is safe (section 6). A realtime ticket for a newer connection closes the
  older one.
- **Session table hygiene:** cron deletes rows past their hard limit; a user keeps at most 10 live sessions.

### PLAT-25 The fallback for schools where Google sign-in is blocked (decided: build it, D3)
- Type: new feature | Priority: P1 | Effort: L | Depends on: PLAT-40, PLAT-52

Three ways to play, so a blocked district is never a dead end:
1. **Guest play (keep, P0):** today's local players on the device. Nothing reaches the server. Always available
   unless a class turns it off. It is also the offline mode for a smartboard.
2. **Class code + picture password, no Google (decided D3; P1, the milestone after Google):** the teacher (who
   does sign in with Google) adds students to a roster on the dashboard, typing each name. Each student gets
   - a **picture password**: three pictures picked in order from twelve (1,728 combinations). The teacher can
     see and reset it; it prints on a small card per student; and
   - optionally a printable **badge**: a QR code and link holding a 128-bit token (`…/?b=<token>`), scanned with
     the Chromebook camera or clicked from Google Classroom, which skips both the code and the pictures.
   Flow: open the class link or type the class code → tap your name and avatar in the class list → tap your three
   pictures → play. Five wrong tries lock that student until the teacher taps "reset".
3. **Wait for the admin** with the set-up sheet (PLAT-23).

Why this was the right call, and worth building well: (a) it is the only route into districts that will not change the
Google setting; (b) grade 1 children cannot type an email address or a class code reliably, and a badge is the
norm in K-2 products; (c) it stores **less** personal data than Google sign-in (no email, no Google id), which
privacy officers prefer; (d) it gives homeschool parents child profiles without making Google accounts for young
children. Cost: weaker authentication, handled by rate limits, teacher reset, and the fact that the account holds
nothing but game progress. The schema carries it from the start (`users.auth_type`, `roster_credentials`), so
adding it later changes no tables.

## 3. Roles and first-run flows
### PLAT-30 Roles and what each can do
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-21, PLAT-52

| Role | How it is given | Lands on | Can | Cannot |
|---|---|---|---|---|
| `student` | Trusted email domain contains "student" (any dot-separated part, any letter case); or a domain rule; or answering "No" to the teacher-or-parent question (D10); or a roster entry; or the owner | The game | Play, save, join a class, own a house | Open any dashboard URL or dashboard API (all return 403); change grade after the first sign-in; type text other children see |
| `teacher` / `parent`, approval `pending` | Answered "teacher" or "parent" | The dashboard, with the banner **"Enter teacher code or await approval to unlock class code generation."** and a "Test play" button | See the (empty) dashboard, test-play the game, enter a teacher code, accept a co-teacher invite | Create classes or class codes; see any student |
| `teacher` / `parent`, approval `approved` | Teacher code or owner approval | The dashboard | Create up to 10 active classes (`users.class_limit`), everything in section 4, reports, gifts, co-teachers | See classes they are not staff of |
| `owner` | The sign-in email equals `OWNER_EMAIL` in the private server config. After the first sign-in the owner is pinned to that Google `sub` (`app_kv.owner_sub`), so a renamed or recycled address cannot take over | The master dashboard | Set any account's role, approve, revoke, suspend, delete; issue and revoke teacher codes; domain rules; pre-assign a role to an email that has not signed in yet; see system health and the audit log | Be created or changed through any API (the role is never accepted from a request) |

Rules that hold everywhere:
- The role is read from the database on every request; nothing about role or class is trusted from the browser.
- Teacher and parent differ only in wording and defaults (a parent's class defaults to "anyone with the code" and a
  parent is offered child profiles from PLAT-25). One `staff` permission set keeps the code small.
- Staff "test play" uses a staff player profile: no house, a sandbox wallet, and its answers are **not** logged to
  any class.

### PLAT-31 Flow A: first sign-in (every branch)
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-21, PLAT-30
1. Token checked (PLAT-21). Look up `users` by `google_sub`.
2. **Known user.** `suspended` → 403 and a calm screen "This account is paused. Please ask your teacher."
   `deleted` → treated as new only after the 30-day deletion window has passed. Otherwise sign in and land by role.
3. **New, email is the owner's** → create `owner`, pin `sub`, land on the master dashboard.
4. **New, the owner pre-assigned this email** (`role_preassignments` by keyed hash) → create with that role and
   approval; delete the pre-assignment.
5. **New, a domain rule matches** (`domain_rules`, most specific first): `student` → step 7; `staff` → step 8 with
   the "No" answer removed; `blocked` → 403 `domain_blocked` ("Snow Day is not set up for this school yet").
6. **New, trusted domain contains "student"** → step 7. **Anything else** → step 8.
7. **Create a student.** `role_source = "domain"`. Display name by PLAT-51. Then Flow B (first run as a student).
8. **Ask: "Are you a teacher or a parent?"** Three large buttons: "I'm a teacher", "I'm a parent", "No, I'm here to
   play". Until one is chosen there is no `users` row; the checked claims sit in a 15-minute pre-signup session.
   - Teacher or parent → one screen with the terms, the privacy policy and "I am an adult" to tick → create the
     user with `approval = "pending"` → dashboard with the banner from PLAT-30. A pending account that is never
     approved and never used for a class is deleted after 30 days (cron), with one warning on the dashboard.
   - **"No"** (decision D10) → create a **player account**: role `student`, `role_source = "question"`,
     `needs_code = 1`. Then "Type your class code" with the letter pad (PLAT-40).
     - Valid code → enroll, clear `needs_code`, Flow B.
     - No code yet → "Ask your teacher or grown-up for a class code." and one button, **"Play on this computer"**
       (guest play, saved on the device only). The account stays signed in, and the title screen shows the class
       code door every time. The owner can find the account on the master dashboard and change its role (for a
       teacher who tapped "No" by mistake).
     - While `needs_code = 1` the server stores **identity only** (Google id, keyed email hash, domain, display
       name): no save, no answers, no coins, and `/sync` answers `403 needs_class_code`. If no code is entered
       within 30 days the account is deleted by the nightly job.
9. Every branch writes an `audit_log` row (`user.created`, role, source; no email in the log).

Why a player account waits for a class code: a child at home with a personal Google account, and no school or
parent standing behind them, is the case COPPA is about. A class code proves an approved adult exists before any
play data is collected. Until then guest play gives that child the whole game with nothing sent to the server.
The 30-day, identity-only holding state should be confirmed by the lawyer who reviews the privacy policy.

A wrong answer is fixable: a child who tapped "teacher" has a pending account that can do nothing and see no one;
entering a class code on the pending dashboard ("I'm a student, I have a class code") converts it to a student.
The owner can also change any role.

### PLAT-32 Flow B: a student's first run, and the grade rule
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-31, PLAT-67
1. If this device holds guest players and the account's save is empty, offer "Is one of these you?" (PLAT-67).
2. Otherwise the character creator, **without the name tab** (PLAT-51).
3. **Grade:**
   - In a class → no grade question at all. Appearance grade and question grades come from the class (or the
     teacher's override for that student).
   - Class-less (student domain, no code yet) → the creator asks the grade **once**. The server stores
     `users.self_grade` and `grade_locked_at`. From then on the grade picker (`ui.js:1953-1976`) is hidden for
     this account on every device, and `PATCH /me` refuses a grade.
4. The title screen of a class-less student shows a door sign, "Enter class code", every time.
5. **Joining a class** (Flow C) replaces the self-chosen grade with the class's appearance grade, question grades
   and defaults. The student is told only "You joined Ms. R's class!" Question levels are never shown.
6. Leaving or losing a class freezes the last resolved grades onto the account (so nothing jumps) and the door sign
   returns.

Two kinds of class-less student, on purpose:
- **Student-domain accounts** may play and sync before they have a class, because requirement C1 says such an
  email defaults to a student account and enters a class code later. Flag `allow_classless_students` can turn
  that off, which puts them in the same waiting state as the next kind.
- **"No" accounts** (D10) wait for a class code before anything is stored or synced (PLAT-31 step 8).
Class-less accounts idle for 90 days are deleted (PLAT-83).

### PLAT-33 Flow C: joining, leaving, and the hard cases
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-40, PLAT-53

Join, step by step:
1. Student taps the door sign, or opens the teacher's link `…/?join=KTM-4R7`, or scans the class QR code.
2. Letter pad shows only the 20 allowed characters; the code fills as `XXX-XXX`. `POST /me/class/join {code}`.
3. Server, inside one transaction: rate limit → find an `active` class by code → checks below → insert or revive
   the enrollment → resolve settings → return `{class:{name, teacher_label}, needs_house: true}`.
4. Game says "You joined <class name>!" and, when neighborhoods are on, offers the lot picker (PLAT-57).

| Case | Server reply | What the child sees | What the teacher sees |
|---|---|---|---|
| Code not found, or class archived or deleted | `404 code_not_found` (the same reply for all three, so codes cannot be probed) | "That code didn't work. Check it with your teacher." | nothing |
| Too many wrong tries (5 in 15 minutes, 20 in a day) | `429 slow_down` with `retry_after` | "Let's wait a minute, then try again." | An alert after 20 in a day |
| **Wrong domain** (class is locked to its school and the student's `hd` differs) | `403 wrong_school` | "This code is for a different school. Ask your teacher." | A count of blocked attempts; the lock can be opened per class |
| **Class full** (`max_students`, default 40) | `409 class_full` | "This class is full. Please tell your teacher." | A notice with a "raise limit" control (owner sets the ceiling, default 60) |
| Joining locked | `403 joining_locked` | "Your teacher has closed this class for now." | The lock switch |
| Join mode "approve" | `202 pending` | "Waiting for your teacher to let you in." Play continues class-less | A pending list with Allow / Deny |
| Already in this class | `200` (no change) | Straight in | nothing |
| **Already in another class** (decision D11: the new code moves the student) | First call: `409 confirm_move` with both class names. Second call with `confirm_move: true`: `200` | "Move to Ms. K's class? Your house and your class settings will change." Two big buttons: "Yes, move me" and "No, stay" | Old teacher: the student shows as "moved out" with the date. New teacher: a new student in the list |
| Teacher removed this student earlier | `403 removed` | "Please ask your teacher." | Teacher can re-admit from the roster |
| Account is staff | `403 not_a_student` (pending staff get the convert offer from PLAT-31) | n/a | n/a |

**A student in two classes: not allowed; one class at a time, and a new code moves the student (decision D11).**
A child has one house on one lot, one source of settings and question grades, and one teacher's reports at a
time. The move is one transaction: the old enrollment ends (`end_reason = "moved"`), the house row is deleted,
the new enrollment starts, settings resolve from the new class. Guards so a six-year-old does not move by
accident: the confirm step above names both classes; the new class's own checks still apply (school lock, full,
locked, approve mode: in approve mode the child stays in the old class until admitted); at most 3 moves a day
per account. The schema allows several enrollment rows and enforces "one live" with a single unique index, so the
rule could be relaxed later by dropping that index. A parent who wants to watch a child who is in a school class
is a different feature (a read-only guardian link, P3, not designed here).

**A student who leaves.** Students have no "leave class" button. A class ends for a student when the teacher
removes them, the class is archived, or the student enters another class's code (a move). On leaving: the enrollment gets `left` or
`removed` and an end date; the house row is deleted so the lot opens; coins, items, look and porch decorations stay
with the student; per-student overrides for that class stay in the table until the class is purged but stop
applying; the old teacher keeps reports up to the leave date; the new teacher sees data from the join date only.

**A deleted or archived class.** Archive is the normal end (end of year). The code stops working at once,
enrollments end with reason `class_archived`, lots are released, students become class-less with frozen grades.
Restore is possible for 30 days and revives enrollments of students who have not joined another class. After 30
days the class is `deleted`: its student-level data is purged by the retention job (PLAT-83).

**A teacher who changes schools.** The Google account belongs to the old district and will be closed by it, so the
teacher's Snow Day account simply stops being reachable. Policy: **classes and student data stay with the old
school; they do not follow the teacher.** Before leaving, the teacher transfers each class to a co-teacher
(`POST …/transfer`, the new owner must accept) or archives it. At the new school the teacher signs in with the new
account, is `pending` again, and needs a new teacher code or approval. The owner can copy the teacher's own avatar
on request, nothing else. A class whose owner has not signed in for 60 days and that has no co-teacher is listed
for the owner as "orphaned" and is archived at the end of the school year.

**Wrong role by domain.** Many districts use one domain for staff and students, often with numbers as student
addresses. Those students get the role question and should tap "No" and enter the class code, which is the same
effort as any other join. For a district that signs up, the owner adds a domain rule (for example: domain X, local
part all digits → student) so the question never appears.

### PLAT-34 Flow D: unlocking class codes (teacher code or owner approval)
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-30, PLAT-52
1. Pending staff see one input, "Teacher code", and the line "or wait for approval".
2. `POST /teacher/redeem-code {code}`. Limits: 5 tries per account per hour, 20 per day; every failure is audited.
3. Server normalizes the code (upper case, strips spaces and hyphens), hashes it, finds a row that is not revoked,
   not expired, has uses left, and whose optional email or domain binding matches this account. In one transaction
   it increments `uses`, inserts the redemption, and sets `approval = "approved"`, `approved_via = "code"`,
   `class_limit` from the code.
4. Wrong, expired, used up or bound to someone else → the same reply `404 code_invalid`.
5. Owner approval path: the master dashboard lists pending staff (email, domain, Workspace or consumer account,
   teacher or parent, date). Approve / Deny / Suspend. Approve sets `approved_via = "owner"`.
6. **Revoke** sets `approval = "revoked"`: the teacher keeps read access to existing classes for 30 days (export
   window) but cannot create classes, codes or gifts. **Suspend** (`status = "suspended"`) blocks sign-in at once
   and kills all sessions; their class codes stop accepting joins.

Teacher code format: `T-XXXX-XXXX`, eight characters from a 31-character set (no `0 O 1 I L`), about 8.5 × 10^11
values, stored as SHA-256. Options the owner picks when issuing:

| Option | Values | Use |
|---|---|---|
| Uses | single-use (default) or multi-use with a maximum (2 to 500) | One teacher, or one code for a whole school's staff meeting |
| Expiry | 7, 30 (default) or 90 days, or a date | Codes sent by email should die |
| Bound to | nothing, one email, or one Workspace domain | A multi-use code bound to the district's domain is safe to print |
| Grants | teacher, parent or either; class limit 1 to 10 (default 10) | Homeschool parents might get 3 |

The code is shown **once** when issued (only the hash and the last four characters are kept), with a "copy email
text" button so the owner can paste it into their own mail program, as the requirement describes.

### PLAT-35 Flow E: the owner's master dashboard (server side)
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-30, PLAT-34
1. Find an account by email (the server hashes what the owner types and looks up the hash; staff emails are also
   searchable as text), by public id, by class or by domain.
2. For any account: set role (student, teacher, parent), set approval, suspend or unsuspend, sign out everywhere,
   delete (30-day soft delete, then purge), move a student out of a class.
3. Pre-assign: "when this email first signs in, make it a teacher (approved)". Stored as a keyed hash plus a masked
   hint (`ma…@district.org`), deleted when used or after 90 days.
4. Teacher codes: issue, list (label, hint, uses, expiry), revoke.
5. Domain rules: `domain → student | staff | blocked`, with an optional local-part pattern.
6. Classes: search, see counts (never student work by default; opening a class's reports as owner is an audited
   "support access" action), archive, transfer.
7. System: flags (PLAT-93), health, cron heartbeat, database size, error counts, audit log viewer.
Screens for this are small and can be plain HTML; file 13 need not design them in depth.

## 4. Class codes
### PLAT-40 Code format
- Type: new feature | Priority: P0 | Effort: S | Depends on: none
- **Six characters shown as `XXX-XXX`**, from this 20-character set: `C D F H J K M N P R T V W X` and
  `2 3 4 6 7 9`.
- Left out and why: every vowel and `Y` (so no real words, and no rude words, can form); `0` and `Q` (look like
  `O`); `1` and `L` (look like `I` and each other); `5` and `S`; `8` and `B`; `Z` (looks like `2`, which stays);
  `G` (looks like `6`, which stays).
- 20^6 = 64 million codes. With 5,000 live codes a blind guess hits one in 12,800; guessing needs a signed-in
  account and is limited to 5 tries per 15 minutes (PLAT-33), so it is not practical.
- A short blocklist still removes ugly consonant runs (for example `KKK`, `FCK`, `FKN`, `DMN`, `CNT`, `PRN`,
  `666`); a generated code containing any is thrown away and redrawn.
- Entry: an on-screen pad showing only those 20 keys in large type; lower case is accepted from a keyboard; the
  hyphen is typed for the child; each key is spoken ("K", "seven") by the read-aloud voice.
- Better than typing: the class **link** and **QR code** (`…/?join=XXX-XXX`), which a teacher posts in Google
  Classroom or shows on the board. The dashboard offers both, plus a printable poster.
- Uniqueness: a unique index on `classes.join_code`; on a collision the server redraws (up to 5 times).

### PLAT-41 Class lifecycle and teacher actions
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-40, PLAT-53

| Action | Rule |
|---|---|
| Create | Approved staff only. Needs a name (40 characters, letters, digits, spaces and `. ' - &`; shown to that class's students), a grade 1-5, and a time zone (default Indiana Eastern). Counted inside a transaction: `active` classes owned < `class_limit` (10), else `409 class_limit_reached`. Creates the settings row and neighborhood 1 |
| Rename, change grade or defaults | Any time. Changing the class grade changes defaults only; student overrides stay |
| Lock joining | `join_mode = locked`. The code stays valid for display but nobody new gets in. Recommended once the roster is complete |
| Approve mode | `join_mode = approve`: joins wait in a list |
| Regenerate code | New code at once; the old one stops working at once; enrolled students are untouched. Use when a code leaks |
| School lock | `domain_lock = org` (default when the teacher's account has a Workspace `hd`): only accounts with the same `hd` can join. `any` for parents and mixed groups |
| Archive / restore | See PLAT-33. An archived class does not count toward the 10 |
| Delete | Archive first; then "delete now" skips the 30 days after a typed confirmation. Student-level data of that class is purged |
| Remove a student | Enrollment → `removed`, lot released, alert removed; the student cannot rejoin with the code until re-admitted. Audited |
| Move a student between own classes | One call; keeps overrides if the teacher ticks "keep settings". (A student can also move by entering the other class's code, D11) |
| Co-teachers | The class owner invites by email. The invite is stored as a keyed hash with a 14-day token; the invitee signs in and accepts. Roles: `coteacher` (everything except delete, transfer and managing staff) and `viewer` (reports only). A co-teacher does **not** need their own teacher code to work in that class, but cannot create classes until approved. Up to 5 staff per class |
| Transfer ownership | Owner → an existing co-teacher who is approved and under their own limit; they must accept |
| End of year | In June the dashboard prompts: archive, or "keep for next year" (keeps the class and roll-ups, clears nothing). Unanswered by July 31 → archived (PLAT-83) |

## 5. Data model
### PLAT-50 Shape decision: hybrid
- Type: architecture | Priority: P0 | Effort: S (decision) | Depends on: none

| Option | Good | Bad | Verdict |
|---|---|---|---|
| One JSON save blob per player (what `localStorage` has now) | Trivial sync; the client code barely changes | The dashboard cannot filter or sum it; coins inside it stay client-trusted; two devices overwrite each other | No |
| Everything normalized | Every field queryable and validated | 30+ tables for hair colours and porch slots that no report ever reads; every new cosmetic needs a migration | No |
| **Hybrid** | Tables for what teachers query or the server must guard (identity, classes, settings, answers, roll-ups, coins, items, lots). Small JSON sections, each with its own revision, for cosmetic state the server only validates and stores (look, equip, porch + jingle, device-independent prefs, small progress flags) | Two styles to learn | **Yes** |

Conventions: InnoDB; `utf8mb4` / `utf8mb4_unicode_ci` (named explicitly because MySQL 8 and MariaDB differ in
their defaults); every `DATETIME` is UTC; numeric ids never leave the server (browsers see `public_id`); money-like
values are whole coins. The DDL below was written for MySQL 8 and MariaDB 10.6+ and **has not been executed**
(no database on the audit machine): run it once in M0 and fix any dialect slip.

### PLAT-51 Name policy (decided, D4): what other children can see
- Type: UX (safety) | Priority: P0 | Effort: M | Depends on: none

| Text | Who sets it | Who sees it | Rule |
|---|---|---|---|
| Student `display_name` (label over the kid, house sign, dashboard roster) | The server, from the Google account: **first name + first letter of the last name**, shape "Michael R." Filter: letters, spaces, `'` and `-` only; title case; first name cut at 14 characters; checked against a blocklist. For class-code + picture-password students the teacher types it | Classmates in the same class, and class staff | **A student can never type or change it.** The teacher can edit it to anything that passes the same filter (a nickname, a full first name, anything else), up to 24 characters |
| When Google gives nothing usable (empty, an id number, fails the filter) | The server assigns a two-word snow name from curated lists ("Frosty Fox") | As above | The teacher gets a "name needs a look" alert and can type the real one |
| Pet names (`equip.petMeta.name`, free text today) | The student | The student only | Stored, **never sent to other children**. They see the pet, not its name. A pick-from-a-list pet name that others can see is a possible later addition |
| Class name | Teacher | That class's students and staff | 40 characters, filtered |
| Jingles | Student | Classmates | Numbers only (notes, tempo, instrument id). Safe by construction; validated to the limits in `save.js:152-164` |
| Guest players | The child, as today | That device only | Unchanged |

No free text from a child ever reaches another child. No chat (already decided, `STATE.md:72`). A last initial is
shown to classmates only, never outside the class, and never in any public page or URL.

### PLAT-52 Tables: identity, sessions, roles, codes
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-50
```sql
CREATE TABLE users (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id       CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- random; the only id browsers see
  auth_type       ENUM('google','roster') NOT NULL DEFAULT 'google',
  google_sub      VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,  -- Google's stable account id = identity
  email           VARCHAR(254) NULL,          -- STAFF ONLY. Always NULL for students (data minimization)
  email_hmac      BINARY(32) NULL,            -- HMAC-SHA256(lower(email), EMAIL_PEPPER): lookup, pre-assign, invites
  email_domain    VARCHAR(190) NULL,          -- e.g. student.district.org
  hd              VARCHAR(190) NULL,          -- Workspace tenant; NULL for consumer accounts and roster students
  role            ENUM('student','teacher','parent','owner') NOT NULL,
  role_source     ENUM('domain','rule','question','code','owner','preassigned','roster') NOT NULL,
  approval        ENUM('none','pending','approved','revoked') NOT NULL DEFAULT 'none',  -- staff only
  approved_via    ENUM('code','owner') NULL,
  approved_at     DATETIME NULL,
  approved_by     INT UNSIGNED NULL,
  class_limit     TINYINT UNSIGNED NOT NULL DEFAULT 10,
  status          ENUM('active','suspended','deleted') NOT NULL DEFAULT 'active',
  display_name    VARCHAR(24) NOT NULL,       -- "Michael R." (PLAT-51); the only name stored
  name_source     ENUM('google','teacher','auto') NOT NULL DEFAULT 'google',
  needs_code      TINYINT(1) NOT NULL DEFAULT 0,  -- 1 = "No" player account waiting for a class code (D10): identity only
  self_grade      TINYINT UNSIGNED NULL,      -- class-less student's one-time pick, or frozen grade after leaving
  frozen_q_math   TINYINT UNSIGNED NULL,      -- question grades kept when a class ends (never shown to the child)
  frozen_q_ela    TINYINT UNSIGNED NULL,
  grade_locked_at DATETIME NULL,
  consent_version SMALLINT UNSIGNED NULL,     -- staff: version of terms + privacy accepted
  consent_at      DATETIME NULL,
  created_at      DATETIME NOT NULL,
  last_login_at   DATETIME NULL,
  last_active_day DATE NULL,                  -- drives the inactivity purge
  deleted_at      DATETIME NULL,              -- soft delete; hard purge 30 days later
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_public (public_id),
  UNIQUE KEY uq_users_sub (google_sub),
  KEY ix_users_hmac (email_hmac),
  KEY ix_users_role (role, approval, status),
  KEY ix_users_domain (email_domain),
  KEY ix_users_idle (status, last_active_day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sessions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash      BINARY(32) NOT NULL,        -- SHA-256 of the cookie value; the value itself is never stored
  user_id         INT UNSIGNED NULL,          -- NULL only for kind='pre'
  kind            ENUM('pre','student','staff','owner') NOT NULL,
  csrf_secret     BINARY(16) NOT NULL,
  pre_claims      JSON NULL,                  -- kind='pre': checked sub, email, domain, hd, given name; 15 minutes
  device_id       CHAR(16) CHARACTER SET ascii NULL,   -- random per browser profile, made by the game; not a fingerprint
  ip_hmac         BINARY(8) NULL,             -- truncated keyed hash, for abuse checks only; never the raw address
  created_at      DATETIME NOT NULL,
  last_seen_at    DATETIME NOT NULL,
  idle_expires_at DATETIME NOT NULL,
  abs_expires_at  DATETIME NOT NULL,
  elevated_until  DATETIME NULL,              -- owner: recent sign-in window for dangerous actions
  revoked_at      DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_token (token_hash),
  KEY ix_sessions_user (user_id, revoked_at),
  KEY ix_sessions_expiry (abs_expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_preassignments (             -- owner: "when this email first signs in, give it this role"
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email_hmac  BINARY(32) NOT NULL,
  email_hint  VARCHAR(40) NOT NULL,           -- masked, e.g. "ma…@district.org"
  role        ENUM('student','teacher','parent') NOT NULL,
  approval    ENUM('none','pending','approved') NOT NULL DEFAULT 'none',
  created_by  INT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL,
  expires_at  DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_preassign_email (email_hmac)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE domain_rules (                    -- owner: per-district sign-in rules
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  domain        VARCHAR(190) NOT NULL,        -- exact email domain or Workspace hd
  local_pattern VARCHAR(80) NULL,             -- optional anchored pattern on the part before @, e.g. ^[0-9]+$
  outcome       ENUM('student','staff','blocked') NOT NULL,
  priority      SMALLINT NOT NULL DEFAULT 0,  -- higher wins; rules with a pattern should get a higher number
  note          VARCHAR(120) NULL,
  created_by    INT UNSIGNED NOT NULL,
  created_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_domain_rules (domain, priority)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE teacher_codes (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code_hash        BINARY(32) NOT NULL,       -- SHA-256(normalized code); the code has ~40 bits, shown once
  code_hint        CHAR(4) CHARACTER SET ascii NOT NULL,   -- last four characters, to tell codes apart
  label            VARCHAR(80) NULL,          -- owner's note, e.g. a school name. No personal emails here
  grants_kind      ENUM('teacher','parent','any') NOT NULL DEFAULT 'any',
  class_limit      TINYINT UNSIGNED NOT NULL DEFAULT 10,
  max_uses         SMALLINT UNSIGNED NOT NULL DEFAULT 1,   -- 1 = single-use
  uses             SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  bound_email_hmac BINARY(32) NULL,
  bound_domain     VARCHAR(190) NULL,
  expires_at       DATETIME NULL,
  revoked_at       DATETIME NULL,
  created_by       INT UNSIGNED NOT NULL,
  created_at       DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_teacher_codes_hash (code_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE teacher_code_redemptions (
  code_id     INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  redeemed_at DATETIME NOT NULL,
  PRIMARY KEY (code_id, user_id),
  KEY ix_tcr_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE roster_credentials (              -- PLAT-25: class login without Google
  user_id          INT UNSIGNED NOT NULL,
  class_id         INT UNSIGNED NOT NULL,
  badge_hash       BINARY(32) NULL,           -- SHA-256 of the 128-bit badge token
  pin_pictures     VARCHAR(12) CHARACTER SET ascii NULL,   -- the picture password as picture ids, e.g. "3-11-7". Kept
                                                           -- readable on purpose: the teacher must be able to show a
                                                           -- 6-year-old their pictures. It guards game progress only
  failed_count     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until     DATETIME NULL,
  rotated_at       DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_roster_badge (badge_hash),
  KEY ix_roster_class (class_id)
) ENGINE=InnoDB;
```
Notes:
- `email_hmac` uses a secret key from the private config. A plain hash of an email can be reversed with a word list;
  a keyed hash cannot without the key.
- Student emails are not stored (`email` stays NULL). The owner and teachers find students by class and
  display name; the owner can still look one up by typing the email, which is hashed and matched. If Michael wants teachers
  to see student emails, set `STORE_STUDENT_EMAIL=true`; the column is ready, and the data sheet must then list it.
- Foreign keys are left out of the listing for space. Add them for `user_id` and `class_id` columns in the tables
  of PLAT-52 to PLAT-57 with `ON DELETE CASCADE` only where a purge should cascade (profiles, inventory, wallet,
  enrollments, settings). The event and roll-up tables carry no foreign keys, so bulk inserts and purges stay cheap.

### PLAT-53 Tables: classes, staff, enrollments
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-52
```sql
CREATE TABLE classes (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id            CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  owner_user_id        INT UNSIGNED NOT NULL,
  name                 VARCHAR(40) NOT NULL,
  grade                TINYINT UNSIGNED NOT NULL,                -- 1-5; the default for new members
  join_code            CHAR(6) CHARACTER SET ascii NULL,         -- NULL once archived (frees the code)
  join_mode            ENUM('open','approve','locked') NOT NULL DEFAULT 'open',
  domain_lock          ENUM('org','any') NOT NULL DEFAULT 'org',
  org_hd               VARCHAR(190) NULL,                        -- copied from the owner's hd when the class is made
  login_mode           ENUM('google','roster','both') NOT NULL DEFAULT 'google',
  allow_guest          TINYINT(1) NOT NULL DEFAULT 1,
  max_students         TINYINT UNSIGNED NOT NULL DEFAULT 40,
  student_session_days TINYINT UNSIGNED NOT NULL DEFAULT 0,      -- 0 = 12 hours (school day)
  lots_per_neighborhood TINYINT UNSIGNED NOT NULL DEFAULT 10,    -- D15: a setting, not a constant (may become 15 or 30)
  presence_cap         TINYINT UNSIGNED NOT NULL DEFAULT 12,     -- D16: most children present in one neighborhood at once
  move_cooldown_min    SMALLINT UNSIGNED NOT NULL DEFAULT 60,    -- house moves only; 0 = moving locked. Visiting is free
  tz                   VARCHAR(40) NOT NULL DEFAULT 'America/Indiana/Indianapolis',
  school_year          SMALLINT UNSIGNED NOT NULL,               -- 2026 means 2026-27
  flags_json           JSON NULL,                                -- per-class pilot flags (PLAT-93)
  status               ENUM('active','archived','deleted') NOT NULL DEFAULT 'active',
  code_rotated_at      DATETIME NULL,
  archived_at          DATETIME NULL,
  purge_after          DATE NULL,
  created_at           DATETIME NOT NULL,
  updated_at           DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_classes_public (public_id),
  UNIQUE KEY uq_classes_code (join_code),
  KEY ix_classes_owner (owner_user_id, status),
  KEY ix_classes_purge (status, purge_after)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE class_staff (
  class_id   INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  staff_role ENUM('owner','coteacher','viewer') NOT NULL,
  added_by   INT UNSIGNED NOT NULL,
  added_at   DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id),
  KEY ix_class_staff_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE class_invites (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  email_hmac  BINARY(32) NOT NULL,
  staff_role  ENUM('coteacher','viewer') NOT NULL,
  token_hash  BINARY(32) NOT NULL,
  invited_by  INT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL,
  expires_at  DATETIME NOT NULL,
  accepted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invite_token (token_hash),
  KEY ix_invite_email (email_hmac),
  KEY ix_invite_class (class_id)
) ENGINE=InnoDB;

CREATE TABLE enrollments (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  status      ENUM('pending','active','left','removed') NOT NULL,
  live_user   INT UNSIGNED GENERATED ALWAYS AS (IF(status IN ('pending','active'), user_id, NULL)) STORED,
  joined_at   DATETIME NOT NULL,
  ended_at    DATETIME NULL,
  ended_by    INT UNSIGNED NULL,
  end_reason  ENUM('teacher_removed','moved','class_archived','account_deleted','owner') NULL,  -- 'moved' = D11
  PRIMARY KEY (id),
  UNIQUE KEY uq_enr_class_user (class_id, user_id),   -- rejoining revives the same row
  UNIQUE KEY uq_enr_one_live (live_user),             -- ONE live class per student. Drop this index to allow several
  KEY ix_enr_class (class_id, status)
) ENGINE=InnoDB;
```
`uq_enr_one_live` works because a unique index allows many NULLs: ended rows have `live_user = NULL`. The "10
active classes" and "40 students" limits are counted inside a transaction that first locks the owner's `users` row
(or the `classes` row) with `SELECT … FOR UPDATE`, so two fast clicks cannot pass the limit.

### PLAT-54 Tables: player save (profile, items, achievements, per-game stats, skill state)
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-50
```sql
CREATE TABLE player_profiles (
  user_id            INT UNSIGNED NOT NULL,
  save_schema        SMALLINT UNSIGNED NOT NULL DEFAULT 1,  -- shape version of the JSON sections
  rev                INT UNSIGNED NOT NULL DEFAULT 0,       -- +1 on every accepted change; 0 = empty (import allowed)
  look_json          JSON NOT NULL,                         -- SD.Kid.normLook shape, validated against the catalog
  look_rev           INT UNSIGNED NOT NULL DEFAULT 0,
  equip_json         JSON NOT NULL,                         -- ride, pet, trail, sledPaint, petColors, suitColors, petMeta
  equip_rev          INT UNSIGNED NOT NULL DEFAULT 0,
  porch_json         JSON NOT NULL,                         -- door, wreath, lights..., spots{}, jingle{bpm,inst,root,steps[<=64]}
  porch_rev          INT UNSIGNED NOT NULL DEFAULT 0,
  prefs_json         JSON NOT NULL,                         -- the child's own cross-device prefs (music on/off, voice choice)
  prefs_rev          INT UNSIGNED NOT NULL DEFAULT 0,
  progress_json      JSON NOT NULL,                         -- townSeen, townFound, unseenGoals, mathScaffold, tutorial flags
  progress_rev       INT UNSIGNED NOT NULL DEFAULT 0,
  imported_at        DATETIME NULL,                         -- one-time migration of a device save (PLAT-67)
  import_fingerprint BINARY(32) NULL,                       -- hash of the local player's id + created time
  created_at         DATETIME NOT NULL,
  updated_at         DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_profile_import (import_fingerprint)         -- one device save can be claimed by one account only
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE inventory (
  user_id     INT UNSIGNED NOT NULL,
  item_id     VARCHAR(48) CHARACTER SET ascii NOT NULL,     -- same ids as today: "ride:skis", "pet:fox", "game:bakery"
  source      ENUM('purchase','achievement','gift','import','grant') NOT NULL,
  ledger_id   BIGINT UNSIGNED NULL,                         -- the spend row, for purchases
  acquired_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, item_id)
) ENGINE=InnoDB;

CREATE TABLE achievements_unlocked (
  user_id     INT UNSIGNED NOT NULL,
  ach_id      VARCHAR(48) CHARACTER SET ascii NOT NULL,
  unlocked_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, ach_id)
) ENGINE=InnoDB;

CREATE TABLE game_stats (
  user_id        INT UNSIGNED NOT NULL,
  game_id        VARCHAR(16) CHARACTER SET ascii NOT NULL,  -- "sled", "snowball", ...
  plays          INT UNSIGNED NOT NULL DEFAULT 0,
  best_score     INT NOT NULL DEFAULT 0,
  total_secs     INT UNSIGNED NOT NULL DEFAULT 0,
  last_played_at DATETIME NULL,
  PRIMARY KEY (user_id, game_id)
) ENGINE=InnoDB;

CREATE TABLE skill_state (                                  -- the learner model of file 08, one row per student and skill
  user_id        INT UNSIGNED NOT NULL,
  skill_key      SMALLINT UNSIGNED NOT NULL,                -- -> skills.skill_key
  level          TINYINT UNSIGNED NOT NULL DEFAULT 1,       -- 1-5
  state          ENUM('new','learning','practising','mastered','review') NOT NULL DEFAULT 'new',
  theta_milli    SMALLINT NOT NULL DEFAULT 0,               -- ability estimate x 1000
  right_at_level SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  total_at_level SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  recent_bits    SMALLINT UNSIGNED NOT NULL DEFAULT 0,      -- last 10 first-try results as bits (the 8-of-10 gate)
  miss_streak    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  right_total    INT UNSIGNED NOT NULL DEFAULT 0,
  total_total    INT UNSIGNED NOT NULL DEFAULT 0,
  interval_days  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  due_on         DATE NULL,
  last_seen_day  DATE NULL,
  days_seen      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at     DATETIME NOT NULL,
  PRIMARY KEY (user_id, skill_key),
  KEY ix_skill_state_due (user_id, due_on)
) ENGINE=InnoDB;
```
`skill_state` is **recomputed by the server from accepted answer events** with the same small function the client
runs (file 08 says "runs on the client, re-checked on the server"). The client's copy is a prediction so that play
never waits; the server's copy is what the dashboard shows and what the next device loads. It follows the student
across classes. Section limits enforced by the API: look 2 KB, equip 4 KB, porch 8 KB, prefs 2 KB, progress 16 KB.

### PLAT-55 Tables: settings and teacher overrides
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-53
```sql
CREATE TABLE class_settings (
  class_id         INT UNSIGNED NOT NULL,
  appearance_grade TINYINT UNSIGNED NOT NULL,              -- grade chip and character size for members
  q_grade_math     TINYINT UNSIGNED NOT NULL,              -- question grade per subject
  q_grade_ela      TINYINT UNSIGNED NOT NULL,
  subject_mode     ENUM('both','math','ela') NOT NULL DEFAULT 'both',
  standards_version VARCHAR(16) CHARACTER SET ascii NOT NULL DEFAULT 'IN-2023',  -- D5: which code set reports show
  game_json        JSON NOT NULL,   -- qCount, fightRound, calmMode, cocoaBuild, roamLimit, unlockAllGames, currencyMode,
                                    -- timeOfDay, readAloud, readChoices, speechRate, placementOn
  rev              INT UNSIGNED NOT NULL DEFAULT 1,
  updated_by       INT UNSIGNED NOT NULL,
  updated_at       DATETIME NOT NULL,
  PRIMARY KEY (class_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE class_skill_rules (                           -- only skills that differ from 'auto' have a row
  class_id   INT UNSIGNED NOT NULL,
  skill_key  SMALLINT UNSIGNED NOT NULL,
  rule       ENUM('auto','focus','review','off') NOT NULL,
  updated_by INT UNSIGNED NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (class_id, skill_key)
) ENGINE=InnoDB;

CREATE TABLE student_settings (                            -- NULL = "use the class value"
  class_id         INT UNSIGNED NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  appearance_grade TINYINT UNSIGNED NULL,
  q_grade_math     TINYINT UNSIGNED NULL,
  q_grade_ela      TINYINT UNSIGNED NULL,
  subject_mode     ENUM('both','math','ela') NULL,
  game_json        JSON NULL,                              -- sparse: only the keys this student overrides
  access_json      JSON NULL,                              -- accessibility profile (save.js ACCESS_DEFAULT keys), set by staff
  rev              INT UNSIGNED NOT NULL DEFAULT 1,
  updated_by       INT UNSIGNED NOT NULL,
  updated_at       DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id),
  KEY ix_student_settings_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_skill_rules (                         -- a row here always beats the class rule
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  skill_key   SMALLINT UNSIGNED NOT NULL,
  rule        ENUM('auto','focus','review','off') NOT NULL,
  level_floor TINYINT UNSIGNED NULL,
  level_cap   TINYINT UNSIGNED NULL,
  updated_by  INT UNSIGNED NOT NULL,
  updated_at  DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id, skill_key)
) ENGINE=InnoDB;
```
Resolution (the same order file 08 uses): **student override → class value → product default.** The server does
the resolving and sends each student one flat result (`GET /me/config`, PLAT-63): appearance grade, question grade
per subject, subject mode, game settings, accessibility, and a list of allowed skills with rule and level bounds.
The student's browser never receives the class's settings or anyone else's. The question grade has to reach the
browser because questions are generated there; it is simply never drawn on screen (a rule for the UI and the
refresher lesson, which shows grade bands today, see file 08).

Overrides belong to the (class, student) pair, not to the student, so one teacher's accommodations do not travel
to the next teacher without a decision. "Set all" is one call that writes the class value and clears the listed
override columns for every student in the class (PLAT-63); the reply says how many overrides were cleared.

Device things stay on the device and are not in these tables: sound and music volume, graphics quality, voice
engine choice.

### PLAT-56 Tables: coins (server-authoritative ledger) and gifts
- Type: architecture | Priority: P0 | Effort: L | Depends on: PLAT-54
```sql
CREATE TABLE wallets (
  user_id         INT UNSIGNED NOT NULL,
  balance         INT UNSIGNED NOT NULL DEFAULT 0,
  lifetime_earned INT UNSIGNED NOT NULL DEFAULT 0,
  lifetime_spent  INT UNSIGNED NOT NULL DEFAULT 0,
  sandbox         TINYINT(1) NOT NULL DEFAULT 0,           -- staff test play: never mixes with student economies
  rev             INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at      DATETIME NOT NULL,
  PRIMARY KEY (user_id)
) ENGINE=InnoDB;

CREATE TABLE wallet_ledger (                               -- append-only; the balance is the sum of this table
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  grant_id      VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,  -- idempotency key
  kind          ENUM('earn','spend','gift','import','adjust','refund') NOT NULL,
  source        VARCHAR(24) CHARACTER SET ascii NOT NULL,  -- game_result, town_find, santa, squall, flake, mp_snowball,
                                                           -- achievement, shop, teacher_gift, owner_adjust, import
  amount        INT NOT NULL,                              -- signed: spends are negative
  requested     INT NULL,                                  -- what the client asked for, when a cap reduced it
  balance_after INT UNSIGNED NOT NULL,
  flags         TINYINT UNSIGNED NOT NULL DEFAULT 0,       -- bit 1 capped, bit 2 suspect, bit 4 late (older than 14 days)
  class_id      INT UNSIGNED NULL,
  ref_id        VARCHAR(48) CHARACTER SET ascii NULL,      -- item id, client session id, gift id, match id
  occurred_at   DATETIME NOT NULL,
  created_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ledger_grant (user_id, grant_id),
  KEY ix_ledger_user (user_id, id),
  KEY ix_ledger_class (class_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE gifts (                                       -- one row per teacher gift action
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id       INT UNSIGNED NOT NULL,
  from_user_id   INT UNSIGNED NOT NULL,
  target         ENUM('class','student') NOT NULL,
  target_user_id INT UNSIGNED NULL,
  amount         SMALLINT UNSIGNED NOT NULL,               -- per student
  reason_code    VARCHAR(24) CHARACTER SET ascii NOT NULL, -- preset: great_effort, kindness, goal_met, welcome, other
  recipients     SMALLINT UNSIGNED NOT NULL,
  created_at     DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_gifts_class (class_id, created_at)
) ENGINE=InnoDB;
```
How a grant is applied (one transaction): `SELECT … FROM wallets WHERE user_id=? FOR UPDATE` → validate against the
rules below → `INSERT` the ledger row (a duplicate `grant_id` hits the unique key: return the earlier result, change
nothing) → `UPDATE wallets`. A purchase does the same with a negative amount plus an `inventory` insert, and fails
with `402` if the balance is short.

Grant rules live in one server file, `server/config/rewards.php`, generated at build time from the game's reward
table. **The numbers are placeholders until the balance audit sets them** (requirements A3-A5):

| Source | Per event | Per day | Extra check |
|---|---|---|---|
| `game_result` | at most the game's maximum (placeholder 80) | 40 results | Must name a `session` event in the same or an earlier batch with at least 30 s of play; one result per session |
| `town_find`, `santa`, `squall` | 25 / 25 / 15 (today's values at `town.js:2021-2289`) | 8 / 3 / 2 | none |
| `flake` | the client sends one summed event per flush; at most 30 | 60 coins | none |
| `achievement` | the amount in the server's achievement table | once per achievement | The achievement must be unlocked |
| `mp_snowball` | set by the server from the match result | n/a | Only through the internal call (PLAT-12) |
| `teacher_gift` | 1 to 500 per student | 2,000 per student and 20 gift actions per class | Staff of the class only; audited |
| All earning | n/a | placeholder 300 an hour, 800 a day | Over the cap: the event is accepted with a reduced amount, flag "capped"; three capped days in a week raise a teacher alert |

Stage 2 (recommended once the balance work gives one reward table): the client stops sending amounts for game
results. It sends facts (game, score, right, total, seconds) and **the server computes the coins** with the same
table. A cheater can then only claim plausible play, at a capped rate.

Gifts: `POST /teacher/classes/{cid}/gifts` writes one `gifts` row and one ledger row per student with
`grant_id = "gift:<gift id>"`. The child's next sync returns a notice, and the game shows "Your teacher sent you 25
coins for great effort!" Reasons are a preset list, so a gift carries no free text.

### PLAT-57 Tables: neighborhoods, houses, multiplayer matches (for file 12)
- Type: architecture | Priority: P1 | Effort: M | Depends on: PLAT-53, PLAT-54
```sql
CREATE TABLE neighborhoods (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id   INT UNSIGNED NOT NULL,
  seq        SMALLINT UNSIGNED NOT NULL,                   -- 1, 2, 3... within the class
  name_key   VARCHAR(24) CHARACTER SET ascii NOT NULL,     -- from a curated list: "maple_crescent", "pine_hollow"...
  lots       TINYINT UNSIGNED NOT NULL DEFAULT 10,        -- copied from classes.lots_per_neighborhood (D15)
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_nbhd_class_seq (class_id, seq)
) ENGINE=InnoDB;

CREATE TABLE houses (                                      -- the HOME LOT: one row per student who has claimed one
  user_id         INT UNSIGNED NOT NULL,
  class_id        INT UNSIGNED NOT NULL,
  neighborhood_id INT UNSIGNED NOT NULL,
  lot_no          TINYINT UNSIGNED NOT NULL,               -- 0 to neighborhoods.lots - 1
  claimed_at      DATETIME NOT NULL,
  moved_at        DATETIME NULL,                           -- last move; the once-an-hour rule reads this
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_house_lot (neighborhood_id, lot_no),       -- two children can never win the same lot
  KEY ix_house_class (class_id)
) ENGINE=InnoDB;

CREATE TABLE matches (                                     -- multiplayer snowball (C4)
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id       CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  class_id        INT UNSIGNED NOT NULL,
  neighborhood_id INT UNSIGNED NULL,
  game_id         VARCHAR(16) CHARACTER SET ascii NOT NULL DEFAULT 'snowball',
  started_at      DATETIME NOT NULL,
  ended_at        DATETIME NULL,
  round1_s        SMALLINT UNSIGNED NOT NULL,              -- 60
  avg_correct_pct TINYINT UNSIGNED NULL,                   -- average share correct across players
  bonus_s         SMALLINT UNSIGNED NULL,                  -- avg_correct_pct / 100 x 120
  PRIMARY KEY (id),
  UNIQUE KEY uq_match_public (public_id),
  KEY ix_match_class (class_id, started_at)
) ENGINE=InnoDB;

CREATE TABLE match_players (
  match_id    BIGINT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  side        TINYINT UNSIGNED NOT NULL,
  hits        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  right_first TINYINT UNSIGNED NOT NULL DEFAULT 0,
  total_q     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  coins       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, user_id),
  KEY ix_match_players_user (user_id)
) ENGINE=InnoDB;
```
**Home lot and current presence are two different things (decisions D15 to D17).**
- **Home lot** = the `houses` row: where the child's house stands. It is saved data, changes rarely, and is the
  only thing the once-an-hour rule limits.
- **Presence** = which neighborhood of their class the child is walking around in right now. It lives only in
  the realtime server's memory and is never written to MySQL (no table, no request per step). A child may visit
  any neighborhood of their own class at any time; the platform's part is to issue a ticket for it.

Rules the platform enforces (the screens and live behaviour are file 12's):
1. **Lots per neighborhood is a class setting** (`classes.lots_per_neighborhood`, default 10, allowed 5 to 30;
   the default comes from `app_kv` so the owner can change it site-wide after Chromebook measurements). Each
   neighborhood row copies it into `neighborhoods.lots` when created. Raising the class setting raises `lots` on
   that class's existing neighborhoods; lowering it never evicts anyone: it applies to a neighborhood only once
   its houses fit, and to all new ones.
2. A class always has at least one neighborhood with a free lot. When a claim takes the last free lot in the
   class, the same transaction inserts the next neighborhood (`seq + 1`). So 30 children with 10 lots each end up
   in three, and the 31st opens a fourth.
3. Claim: `INSERT INTO houses`. The unique key on `(neighborhood_id, lot_no)` settles a race; the loser gets
   `409 lot_taken` with the fresh list.
4. **Moving a house:** allowed when `moved_at` is NULL or older than `classes.move_cooldown_min` (default 60),
   checked on the server clock. Otherwise `429 move_cooldown` with `retry_after` seconds. A move is one `UPDATE`
   of the row, so the old lot frees in the same statement.
5. **Visiting:** `POST /rt/ticket {neighborhood_id}` is granted for **any** neighborhood of the child's own
   class, with no cooldown. The ticket carries the room (`nid`), the child's home (`home: {nid, lot}`, or null)
   and the room's `cap` (`classes.presence_cap`). The realtime server, which is the only place that knows who is
   present, refuses entry with "this street is full right now" when the room is at its cap; residents of that
   neighborhood and staff are always let in (so the cap is on visitors, and a child can always go home).
   `presence_cap` is a setting for the same reason as the lot count: it follows what a Chromebook can draw.
6. Staff have no house, may fetch and enter any neighborhood of their classes, and do not count toward the cap.
7. **Teacher placement (D17):** `POST …/neighborhoods/assign` places or moves any student to any free lot in the
   class, ignores the cooldown, and can open a new neighborhood on demand. `move_cooldown_min = 0` stops students
   moving themselves. Every placement is audited.
8. Leaving the class deletes the house row. Decorations are in `player_profiles.porch_json` and go with the child.
9. `lot_no` maps to an entry of `HOUSES` in `town.js:82-92`. That array has **9** lots today; the default is 10
   and the setting may go to 30 (see "Affects other areas").
10. `GET /neighborhoods/{id}` returns each lot's resident: `public_id`, display name, appearance grade, look, the
    equipped pet and ride ids, porch and jingle, and each section's revision, with an ETag. That is all a client
    needs to draw the street, including the houses of children who are offline or visiting elsewhere.
11. If the dashboard should show "who is where right now", it asks the realtime server (file 12), not MySQL.
12. Match results arrive through the internal call (PLAT-12); the platform writes `matches`, `match_players` and
    the coin grants. Children's answers inside a match are ordinary answer events with `ctx = mp` and the match id.

### PLAT-58 Tables: answer log, daily roll-ups, sessions, alerts, audit, housekeeping
- Type: architecture | Priority: P0 | Effort: L | Depends on: PLAT-53, file 08 (CUR learner model)
```sql
CREATE TABLE skills (                                      -- dimension table, upserted on deploy from the game's catalog
  skill_key     SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  skill_id      VARCHAR(32) CHARACTER SET ascii NOT NULL,  -- the game's id, e.g. "m3_mult". Never reused, never renamed
  subject       ENUM('math','ela') NOT NULL,
  name          VARCHAR(96) NOT NULL,
  standards_version VARCHAR(16) CHARACTER SET ascii NOT NULL DEFAULT 'IN-2023',  -- D5: the set this row's code is from
  standard_code VARCHAR(24) CHARACTER SET ascii NOT NULL,  -- e.g. "3.CA.5" in the current set
  strand        VARCHAR(24) CHARACTER SET ascii NULL,
  grade_lo      TINYINT UNSIGNED NOT NULL,
  grade_hi      TINYINT UNSIGNED NOT NULL,
  retired       TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (skill_key),
  UNIQUE KEY uq_skills_id (skill_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE skill_standards (                             -- D5: one row per skill and standards version. Adding the
  skill_key         SMALLINT UNSIGNED NOT NULL,            -- 2026 math codes in 2027 is INSERTs here, not a rewrite
  standards_version VARCHAR(16) CHARACTER SET ascii NOT NULL,   -- 'IN-2023', later 'IN-2026'
  standard_code     VARCHAR(24) CHARACTER SET ascii NOT NULL,
  PRIMARY KEY (skill_key, standards_version),
  KEY ix_skill_standards_code (standards_version, standard_code)
) ENGINE=InnoDB;

CREATE TABLE game_sessions (                               -- one row per finished mini-game
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  class_id    INT UNSIGNED NOT NULL DEFAULT 0,             -- 0 = class-less at the time
  client_sid  BINARY(16) NOT NULL,                         -- made by the client when the game starts
  game_id     VARCHAR(16) CHARACTER SET ascii NOT NULL,
  match_id    BIGINT UNSIGNED NULL,
  started_at  DATETIME NOT NULL,
  local_day   DATE NOT NULL,
  duration_s  SMALLINT UNSIGNED NOT NULL,
  score       INT NULL,
  right_first SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  total_q     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coins       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_gs_client (user_id, client_sid),
  KEY ix_gs_class_day (class_id, local_day),
  KEY ix_gs_user_day (user_id, local_day)
) ENGINE=InnoDB;

CREATE TABLE answer_events (                               -- one row per question answered. Append-only
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED NOT NULL,
  eid            BINARY(16) NOT NULL,                      -- client event id (UUID v7): the idempotency key
  class_id       INT UNSIGNED NOT NULL DEFAULT 0,          -- class at the time of the answer; 0 = none
  occurred_at    DATETIME NOT NULL,                        -- UTC, client time corrected by the batch clock offset
  local_day      DATE NOT NULL,                            -- the school day in the class's time zone
  skill_key      SMALLINT UNSIGNED NOT NULL,
  standard_code  VARCHAR(24) CHARACTER SET ascii NOT NULL, -- IN-2023 code copied at answer time; reports in another
                                                           -- version join skill_standards on skill_key
  subject        ENUM('math','ela') NOT NULL,
  question_grade TINYINT UNSIGNED NOT NULL,                -- the grade the item was generated at
  level          TINYINT UNSIGNED NOT NULL DEFAULT 0,      -- 1-5 once the learner model ships; 0 before
  item_id        VARCHAR(40) CHARACTER SET ascii NULL,     -- fixed-bank item id or generator id + seed
  correct_first  TINYINT(1) NOT NULL,                      -- right on the first try
  attempts       TINYINT UNSIGNED NOT NULL DEFAULT 1,      -- tries until right or given up
  response_ms    MEDIUMINT UNSIGNED NULL,                  -- shown-to-first-answer, read-aloud time removed; capped 600000
  hints_used     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  whiteboard     TINYINT(1) NOT NULL DEFAULT 0,
  read_aloud     TINYINT(1) NOT NULL DEFAULT 0,
  response_type  ENUM('choice','typed','built','inworld') NOT NULL DEFAULT 'choice',
  picked         VARCHAR(24) NULL,                         -- the first answer given (a number or a short choice text)
  error_tag      VARCHAR(24) CHARACTER SET ascii NULL,     -- e.g. "no_regroup" (file 08 distractor tags)
  game_id        VARCHAR(16) CHARACTER SET ascii NOT NULL, -- "sled", "cocoa", "lesson", "placement"...
  ctx            ENUM('break','inworld','lesson','placement','review','mp') NOT NULL DEFAULT 'break',
  client_sid     BINARY(16) NULL,                          -- joins to game_sessions
  p_pred         TINYINT UNSIGNED NULL,                    -- model's predicted chance right, 0-100
  flags          TINYINT UNSIGNED NOT NULL DEFAULT 0,      -- bit 1 suspect (implausible speed), bit 2 late, bit 4 imported
  received_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ans_eid (user_id, eid),
  KEY ix_ans_user_time (user_id, occurred_at),
  KEY ix_ans_class_day (class_id, local_day, skill_key),
  KEY ix_ans_purge (local_day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE daily_skill_stats (                           -- student x day x skill x level: drives almost every report
  user_id        INT UNSIGNED NOT NULL,
  local_day      DATE NOT NULL,
  class_id       INT UNSIGNED NOT NULL DEFAULT 0,
  skill_key      SMALLINT UNSIGNED NOT NULL,
  level          TINYINT UNSIGNED NOT NULL DEFAULT 0,
  question_grade TINYINT UNSIGNED NOT NULL,
  right_first    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  total          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  attempts_sum   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ms_sum         INT UNSIGNED NOT NULL DEFAULT 0,          -- sum of response_ms where known
  ms_count       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  hints_sum      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  wb_count       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, local_day, class_id, skill_key, level),
  KEY ix_dss_class (class_id, local_day, skill_key)
) ENGINE=InnoDB;

CREATE TABLE daily_student_stats (                         -- student x day: the "who played today" strip
  user_id       INT UNSIGNED NOT NULL,
  local_day     DATE NOT NULL,
  class_id      INT UNSIGNED NOT NULL DEFAULT 0,
  answers       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  right_first   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  math_total    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  math_right    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ela_total     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ela_right     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  games         SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  play_secs     MEDIUMINT UNSIGNED NOT NULL DEFAULT 0,     -- sum of game durations
  coins_earned  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coins_spent   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coins_gifted  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  first_seen_at DATETIME NULL,
  last_seen_at  DATETIME NULL,
  PRIMARY KEY (user_id, local_day, class_id),
  KEY ix_dst_class (class_id, local_day)
) ENGINE=InnoDB;

CREATE TABLE teacher_alerts (                              -- replaces settings.teacherAlerts and the webhook
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NULL,                           -- the student, when the alert is about one
  type        ENUM('remediation','coin_cap','join_blocked','pin_lock','name_review','moved_out','orphan') NOT NULL,
  skill_key   SMALLINT UNSIGNED NULL,
  payload     JSON NULL,                                   -- ids and numbers only
  created_at  DATETIME NOT NULL,
  read_at     DATETIME NULL,
  resolved_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_alerts_class (class_id, resolved_at, created_at)
) ENGINE=InnoDB;

CREATE TABLE level_suggestions (                           -- D7: the system suggests, the teacher approves
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  subject     ENUM('math','ela') NOT NULL,
  direction   ENUM('up','down') NOT NULL,                  -- "ready to move up" / "needs support"
  from_grade  TINYINT UNSIGNED NOT NULL,
  to_grade    TINYINT UNSIGNED NOT NULL,
  evidence    JSON NOT NULL,                               -- numbers only: answers, right, days, skills behind the flag
  status      ENUM('open','accepted','dismissed','expired') NOT NULL DEFAULT 'open',
  created_at  DATETIME NOT NULL,
  decided_by  INT UNSIGNED NULL,
  decided_at  DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_sugg_class (class_id, status, created_at),
  KEY ix_sugg_user (user_id, subject, status)
) ENGINE=InnoDB;

CREATE TABLE audit_log (                                   -- every staff and owner action that changes or exports data
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id    INT UNSIGNED NULL,                           -- NULL = system (cron)
  actor_role  ENUM('student','teacher','parent','owner','system') NOT NULL,
  action      VARCHAR(48) CHARACTER SET ascii NOT NULL,    -- e.g. class.create, student.override, gift.send, user.role_set
  class_id    INT UNSIGNED NULL,
  target_type VARCHAR(16) CHARACTER SET ascii NULL,        -- user, class, code, rule, flag
  target_id   INT UNSIGNED NULL,
  details     JSON NULL,                                   -- before/after values; ids only, never names or emails
  ip_hmac     BINARY(8) NULL,
  created_at  DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_audit_class (class_id, created_at),
  KEY ix_audit_actor (actor_id, created_at),
  KEY ix_audit_target (target_type, target_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE data_requests (                               -- deletion and export requests, with their outcome
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kind         ENUM('export','delete_student','delete_class','delete_account','delete_school') NOT NULL,
  requested_by INT UNSIGNED NOT NULL,
  target_type  VARCHAR(16) CHARACTER SET ascii NOT NULL,
  target_id    INT UNSIGNED NULL,
  target_note  VARCHAR(190) NULL,                          -- e.g. a domain, for delete_school
  status       ENUM('open','running','done','refused') NOT NULL DEFAULT 'open',
  created_at   DATETIME NOT NULL,
  done_at      DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_requests_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE rate_limits (                                 -- fixed-window counters; rows older than a day are purged
  bucket       VARBINARY(40) NOT NULL,                     -- e.g. "join:u:<user id>" or "auth:ip:<hmac>"
  window_start INT UNSIGNED NOT NULL,                      -- unix time of the window start
  hits         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, window_start)
) ENGINE=InnoDB;

CREATE TABLE app_kv (                                      -- small server state: flags, Google key cache, owner pin, heartbeats
  k          VARCHAR(48) CHARACTER SET ascii NOT NULL,
  v          MEDIUMTEXT NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (k)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE schema_migrations (
  version    VARCHAR(32) CHARACTER SET ascii NOT NULL,     -- "0001_init"
  applied_at DATETIME NOT NULL,
  PRIMARY KEY (version)
) ENGINE=InnoDB;

CREATE TABLE client_errors (                               -- optional: JavaScript errors from the game, no personal data
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  build      VARCHAR(16) CHARACTER SET ascii NOT NULL,
  sig        BINARY(8) NOT NULL,                           -- hash of message + top stack frame, for grouping
  message    VARCHAR(300) NOT NULL,
  stack      VARCHAR(1500) NULL,
  ua_family  VARCHAR(40) NULL,                             -- "ChromeOS Chrome 142", not the full user-agent string
  seen       INT UNSIGNED NOT NULL DEFAULT 1,
  first_at   DATETIME NOT NULL,
  last_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_client_errors (build, sig)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```
How the answer log maps to the requirement and to file 08:

| Required field | Column | Source in the client |
|---|---|---|
| student | `user_id` | the session, never the request body |
| skill, standard | `skill_key`, `standard_code` | `q.skill`; the server looks up the standard |
| question grade | `question_grade` | the grade passed to `make(grade)` |
| correct, first try | `correct_first` | already the meaning of `Q.record`'s second argument |
| attempts | `attempts` | new: the question card counts taps until right (`questions.js:424, 452` know this) |
| response time | `response_ms` | `q.shownAt` exists (`questions.js:208`); subtract read-aloud length (file 08's note) |
| hints, whiteboard used | `hints_used`, `whiteboard`, `read_aloud` | new flags from the question card and `SD.Whiteboard` |
| game context | `game_id`, `ctx`, `client_sid` | `SD.Games` knows the current game |
| timestamp | `occurred_at`, `local_day` | client clock + offset (PLAT-65) |
| (file 08) item, level, picked value, error tag, predicted P | `item_id`, `level`, `picked`, `error_tag`, `p_pred` | from the structured question model |

Adaptivity (decision D7): the server may write a `level_suggestions` row when a student's results say the
question grade is too easy or too hard (the thresholds are file 08's). **Nothing changes for the student until a
teacher accepts it**; accepting writes the override in `student_settings` and is audited. One open suggestion per
student and subject; a dismissed one is not raised again for 14 days. The student never sees any of it.

Roll-ups are written **in the same transaction as the event** with
`INSERT … ON DUPLICATE KEY UPDATE total = total + 1, …`. Reports are therefore live to the second and do not wait
for cron. A duplicate event (same `eid`) fails the unique key first and touches no roll-up. A nightly job rebuilds
yesterday's roll-ups from the raw rows and logs any difference (a self-check, expected to be zero).

Queries the dashboard will run, and the index that serves each:
| Report | Query shape | Index |
|---|---|---|
| Class today: who played, how many right | `daily_student_stats WHERE class_id=? AND local_day=?` | `ix_dst_class` |
| Class by skill over a date range | `daily_skill_stats WHERE class_id=? AND local_day BETWEEN ? AND ? GROUP BY skill_key` | `ix_dss_class` |
| One student, skill by day | `daily_skill_stats WHERE user_id=? AND local_day BETWEEN ? AND ?` | primary key |
| Right by skill each day vs. totals | the same rows, summed two ways | primary key |
| Grade-level report (how the class does on grade 3 standards) | join `daily_skill_stats` to `skills` on `skill_key`, group by `standard_code` | `ix_dss_class` |
| Current level and mastery per skill | `skill_state WHERE user_id IN (class roster)` | primary key |
| Drill-down: the actual answers (last 90 days) | `answer_events WHERE user_id=? AND occurred_at BETWEEN …` | `ix_ans_user_time` |
| Coins per student, gifts | `wallets` joined to the roster; `gifts WHERE class_id=?` | primary keys, `ix_gifts_class` |
A class has at most 40 students, so even a year of `daily_skill_stats` for one class is about 40,000 rows: every
report above is a single indexed range scan, a few milliseconds.

### PLAT-59 Row counts, storage, and what to archive
- Type: architecture | Priority: P1 | Effort: S (jobs are in PLAT-83) | Depends on: PLAT-58

Assumptions (estimates, to be replaced by real numbers after the first month): 165 active days a year per
student; 30 answers a day (file 08's assumption) → about 5,000 answers a student a year; 6 skill-and-level rows a
day; 6 coin rows a day; 4 games a day. Bytes per row include indexes and are rough.

| Table | Rows per student-year | Bytes per row | 1 class (25) | 1 school (500) | 50 schools (25,000) |
|---|---|---|---|---|---|
| `answer_events`, kept a whole year | 5,000 | 190 | 125,000 rows, 24 MB | 2.5 M rows, 475 MB | 125 M rows, 24 GB |
| `answer_events`, **kept 90 days** (about one third) | 1,670 at any time | 190 | 8 MB | 160 MB | 8 GB |
| `daily_skill_stats` | 1,000 | 100 | 2.5 MB | 50 MB | 2.5 GB |
| `daily_student_stats` | 165 | 80 | 0.3 MB | 7 MB | 330 MB |
| `wallet_ledger` (before compaction) | 1,000 | 120 | 3 MB | 60 MB | 3 GB |
| `game_sessions` | 660 | 90 | 1.5 MB | 30 MB | 1.5 GB |
| profile, items, skill state, settings | n/a | about 6 KB a student | 0.2 MB | 3 MB | 150 MB |
| audit, alerts, sessions, limits | n/a | n/a | under 1 MB | 5 MB | 100 MB |
| **Total with 90-day raw answers** | | about 0.62 MB a student-year | **about 16 MB** | **about 310 MB** | **about 15.5 GB** |

What this means:
- One class or one school is small. The current plan is enough.
- The shared-hosting database cap of 3 GB is reached near **4,800 students**. Past about 3,000 students, plan the
  move to a VPS or a managed database (the code does not change).
- At 50 schools the raw log is the cost. Shorter raw retention (30 days = 2.7 GB) or a bigger database are the two
  levers.

Archive and purge schedule (jobs in PLAT-83):
| Data | Kept | Then |
|---|---|---|
| Raw `answer_events` | 90 days | Deleted in chunks of 5,000 by `local_day`. The roll-ups already hold the totals. Optional: before deleting, write one gzip CSV per class and month to private storage, kept until the end of the school year |
| `wallet_ledger` earn rows | 90 days | Folded into one "summary" row per student, month and source. Gifts, purchases and adjustments are kept as they are |
| `game_sessions` | 180 days | Deleted |
| `daily_*` roll-ups, `skill_state`, settings | The school year, until the class is archived + 30 days | Deleted with the class's student-level data (PLAT-83) |
| `audit_log` | 2 years | Deleted |
| `sessions`, `rate_limits`, `client_errors` | hours to 30 days | Deleted nightly |
| At more than about 50 M answer rows | n/a | Partition `answer_events` by month so a purge is `DROP PARTITION`. MySQL then needs `local_day` inside every unique key, so the idempotency key becomes `(user_id, eid, local_day)` with `local_day` taken from the client's own event time. Not needed at launch |

## 6. API and sync
### PLAT-60 Conventions
- Type: architecture | Priority: P0 | Effort: S | Depends on: PLAT-11
- Base `/api/v1`. JSON in and out, UTF-8. Times are unix milliseconds in JSON. Ids in JSON are `public_id` strings.
- Auth column below: `none`, `pre` (pre-signup session), `any` (any signed-in user), `student`, `staff` (approved
  or pending teacher or parent), `staff+` (approved), `class` (staff of that class; `class:owner` where only the
  class owner may), `owner`, `owner!` (owner with a sign-in in the last 10 minutes), `hmac` (server to server).
- Every non-GET call needs the CSRF header and passes the Origin check (PLAT-24).
- **Authorization is checked per object on every call**: "is this session's user staff of the class in the URL?"
  and "is this student enrolled in that class?". Knowing an id never grants anything. A failed check returns `404`
  for objects the caller has no relation to (so ids cannot be probed) and `403` for a known object with too little
  permission.
- Errors: `{"error": {"code": "class_full", "message": "This class is full.", "retry_after": 30}}`. `message` is
  plain, child-safe English the game may show as is. Codes used across the API: `400 bad_request`,
  `401 not_signed_in`, `403 forbidden`, `404 not_found`, `409 conflict` (with a specific code), `413 too_large`,
  `422 invalid` (with `fields`), `429 slow_down`, `500 server_error`, `503 maintenance` or `accounts_off`.
- Lists use `?limit=` (max 200) and `?cursor=`. Report endpoints accept `from`, `to` (dates in the class time
  zone), `subject`, `skill`, `student`.
- `GET` replies that are safe to revalidate send an `ETag`; the game sends `If-None-Match` and usually gets `304`.

### PLAT-61 Endpoints: bootstrap, auth, session
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-21, PLAT-24

| Method and path | Auth | Request | Reply (200 unless noted) | Errors |
|---|---|---|---|---|
| `GET /bootstrap` | none | n/a | `{accounts_mode: "off" / "optional" / "required", google_client_id, guest_play, picture_login, min_build, server_time, flags{}}` | n/a (a failure means "play as guest") |
| `GET /health` | none | n/a | `{ok, db, migration, cron_age_s}` | 503 |
| `POST /auth/nonce` | none | `{}` | `{nonce}` + cookie | 429 |
| `POST /auth/google` | none | `{credential}` | `{state: "signed_in", me}` or `{state: "needs_role", given_name}` | PLAT-21 list |
| `POST /auth/google/redirect` | none (form post from Google) | `credential`, `g_csrf_token` | `303` to the game | 400 |
| `POST /auth/role` | pre | `{answer: "teacher" / "parent" / "no", adult?, consent_version?}` | `{state: "signed_in", me}`. For "no" the new player account has `needs_code: true` (D10) and the game shows the class-code pad | 409 `no_pre_session` |
| `POST /auth/cancel` | pre | `{}` | `204`. The pre-signup session is destroyed and nothing is stored (the person closed the role question) | n/a |
| `POST /auth/roster/class` | none | `{code}` | `{class: {name}, students: [{id, display_name, look}]}` (only for classes with roster login on) | 404, 429 |
| `POST /auth/roster/login` | none | `{code, student, pin: [3, 11, 7]}` or `{badge}` | `{state: "signed_in", me}` | 401 `wrong_pin` (with tries left), 423 `locked`, 429 |
| `POST /auth/logout` | any | `{}` | `204` | n/a |
| `POST /auth/logout-all` | any | `{}` | `204` | n/a |
| `GET /me` | any | n/a | `{user: {id, role, approval, display_name, needs_code}, class: {id, name} or null, house: {nid, lot} or null, csrf, save_rev, config_rev, wallet: {balance, rev}, session: {expires_at}, flags{}}` | 401 |

`me` never contains the email for students, and for staff only their own.

### PLAT-62 Endpoints: player save, config, shop, class, house
- Type: new feature | Priority: P0 | Effort: L | Depends on: PLAT-54 to PLAT-57

| Method and path | Auth | Request | Reply | Errors |
|---|---|---|---|---|
| `GET /me/save` | any | n/a | Full snapshot: `{rev, schema, look, equip, porch, prefs, progress, section_revs{}, inventory: [ids], achievements: [ids], game_stats{}, skill_state: [...], wallet{balance, rev}, house}` | 401 |
| `POST /sync` | any | PLAT-65 | PLAT-65 | 401, 413, 429 |
| `POST /me/import` | student | `{fingerprint, player: {…one local player object…}}` | `{rev, accepted: {coins, items, achievements, days}, dropped: [...]}` | 409 `already_has_save`, 409 `already_claimed`, 422 |
| `GET /me/config` | any | n/a | Resolved settings (PLAT-55): `{rev, appearance_grade, q_grade: {math, ela}, subject_mode, game{}, access{}, skills: [{id, rule, floor, cap}], names: {snow_only}}` with ETag | 401 |
| `PATCH /me` | student | class-less, once: `{grade}`. Nothing else (a student cannot change the name) | `{user}` | 409 `grade_locked` |
| `POST /shop/purchase` | any | `{purchase_id, item_id, price_seen}` | `{wallet: {balance, rev}, item_id}` | 402 `not_enough_coins`, 409 `already_owned`, 409 `price_changed` (with the real price), 404 `unknown_item`, 403 `locked_item` |
| `POST /me/class/join` | student | `{code, confirm_move?}` | `{class: {id, name}, config_rev, needs_house}` | PLAT-33 table; `409 confirm_move` with `{from, to}` class names when the student is already in a class (D11) |
| `GET /me/neighborhoods` | student | n/a | `[{id, name_key, free_lots, residents: [{lot, display_name}]}]` | 409 `no_class` |
| `POST /me/house/claim` | student | `{neighborhood_id, lot}` (`lot` optional = first free) | `{house: {nid, lot}}` | 409 `lot_taken`, 409 `already_has_house` |
| `POST /me/house/move` | student | `{neighborhood_id, lot}` | `{house, next_move_at}` | 429 `move_cooldown`, 409 `lot_taken`, 403 `moving_locked` |
| `GET /neighborhoods/{nid}` | student of that class, or class staff | n/a | `{id, name_key, lots: [{lot, resident: {id, display_name, appearance_grade, look, pet, ride, porch, revs{}} or null}]}` with ETag | 404 |
| `POST /rt/ticket` | student or class staff | `{neighborhood_id}` (any neighborhood of the caller's own class: visiting is free, D16) or `{match_id}` | `{url, ticket, expires_in}` | 503 `realtime_unavailable`, 404 |
| `POST /client-errors` | none | `{build, message, stack}` | `204` | 429 (60 a day per device) |
| `GET /me/export` | staff | n/a | JSON of the caller's own account data | n/a |
| `DELETE /me` | staff | `{confirm: "DELETE"}` | `202`; 30-day soft delete. Blocked while the caller owns active classes | 409 `owns_classes` |

Students have no self-delete: a student's data is removed by their teacher, the school or the owner (section 8).

### PLAT-63 Endpoints: teacher (classes, students, settings, gifts, reports)
- Type: new feature | Priority: P0 (classes) / P1 (reports) | Effort: L | Depends on: PLAT-53 to PLAT-58

All paths start `/teacher`. `{cid}` and `{sid}` are public ids.

| Method and path | Auth | Request | Reply | Errors |
|---|---|---|---|---|
| `POST /redeem-code` | staff (pending) | `{code}` | `{approval: "approved", class_limit}` | 404 `code_invalid`, 429 |
| `GET /classes` | staff | n/a | `[{id, name, grade, code, join_mode, students, status, my_role}]` + `{limit, used}` | n/a |
| `POST /classes` | staff+ | `{name, grade, tz?, domain_lock?, import_device_settings?}` | the class, with its code | 409 `class_limit_reached`, 422 |
| `GET /classes/{cid}` | class | n/a | class + settings + counts + join link | 404 |
| `PATCH /classes/{cid}` | class | any of `{name, grade, join_mode, domain_lock, max_students, login_mode, allow_guest, lots_per_neighborhood, presence_cap, move_cooldown_min, student_session_days, tz}` | the class | 422 |
| `POST /classes/{cid}/regenerate-code` | class | `{}` | `{code}` | n/a |
| `POST /classes/{cid}/archive`, `/restore` | class:owner | `{}` | the class | 409 `restore_window_passed`, 409 `class_limit_reached` |
| `DELETE /classes/{cid}` | class:owner | `{confirm: "<class name>"}` | `202` | 409 `archive_first` |
| `POST /classes/{cid}/transfer` | class:owner | `{to: staff_id}` | `{pending: true}` | 409 |
| `GET /classes/{cid}/staff`, `POST …/staff/invite`, `DELETE …/staff/{uid}` | class (owner for changes) | `{email, staff_role}` | staff list; the invite link is shown once for the owner to send | 409 `staff_limit` |
| `POST /invites/accept` | staff | `{token}` | the class | 404, 403 `wrong_account` |
| `GET /classes/{cid}/students` | class | `?status=active / pending / removed` | `[{id, display_name, status, joined_at, last_active_day, coins, appearance_grade, q_grade{math, ela}, overrides: [...field names], house, alerts}]` | n/a |
| `PATCH /classes/{cid}/students/{sid}` | class | any of `{display_name, appearance_grade, q_grade_math, q_grade_ela, subject_mode, game{}, access{}}`; `null` clears an override | the student row | 422 |
| `POST /classes/{cid}/students/{sid}/admit`, `/remove`, `/move` | class | `move: {to_class}` | the roster entry | 409 |
| `GET /classes/{cid}/settings`, `PUT …/settings` | class | `{appearance_grade, q_grade_math, q_grade_ela, subject_mode, game{}, clear_student_overrides: ["q_grade_math", "game.qCount", …]}` | `{settings, rev, overrides_cleared: n}` (this is "set all") | 422 `all_skills_off` |
| `PUT /classes/{cid}/skill-rules` | class | `{rules: {skill_id: "auto" / "focus" / "review" / "off"}, clear_student_rules?: true}` | `{rev}` | 422 `all_skills_off` (file 08 asks for this block) |
| `PUT /classes/{cid}/students/{sid}/skill-rules` | class | `{rules: {skill_id: {rule, floor?, cap?} or null}}` | `{rev}` | 422 |
| `POST /classes/{cid}/gifts` | class (not viewer) | `{target: "class" / "student", student?, amount, reason_code, gift_id}` | `{recipients, total}` | 422 `gift_limit`, 409 duplicate `gift_id` returns the first result |
| `GET /classes/{cid}/gifts` | class | paging | history | n/a |
| `GET /classes/{cid}/neighborhoods`, `POST …/neighborhoods/assign`, `POST …/neighborhoods` | class | `{student, neighborhood_id, lot?}`; the last one opens a new neighborhood | lots with residents (D17: teacher places or moves anyone, no cooldown) | 409 `lot_taken` |
| `POST /classes/{cid}/roster` (roster login) | class | `{students: [{display_name}]}` | created students, each with a picture password and an optional badge link | 409 `class_full` |
| `POST /classes/{cid}/students/{sid}/reset-pin`, `GET …/login-cards` | class | n/a | a new picture password; printable cards (name, class code, three pictures, optional QR badge) | n/a |
| `GET /classes/{cid}/suggestions`, `POST …/suggestions/{id}/accept`, `/dismiss` | class (not viewer) | n/a | open "ready to move up" and "needs support" flags (D7); accept writes the student's question-grade override | 409 `already_decided` |
| `GET /classes/{cid}/reports/today` | class | `?day=` | per student: answers, right, minutes, games, coins, last seen | n/a |
| `GET /classes/{cid}/reports/skills` | class | `from, to, subject?, student?, group=skill / standard / strand` | rows `{key, name, standard, right, total, students, avg_ms, level_mix}` | n/a |
| `GET /classes/{cid}/reports/daily` | class | `from, to, by=day / skill / student, student?, skill?` | time series `{day, right, total, …}` | n/a |
| `GET /classes/{cid}/reports/students/{sid}` | class | `from, to` | one student: per-skill state (level, mastery, due), daily series, totals, coins, play time | n/a |
| `GET /classes/{cid}/reports/answers` | class | `student, skill?, from, to, cursor` | raw answers (last 90 days) | n/a |
| `GET /classes/{cid}/reports/export.csv` | class | `kind=daily / skills / answers, from, to` | CSV download; audited | n/a |
| `GET /classes/{cid}/alerts`, `POST …/alerts/{id}/resolve` | class | n/a | alerts | n/a |
| `POST /classes/{cid}/students/{sid}/export`, `/delete-data` | class:owner | `{confirm}` | `202` + a `data_requests` row | n/a |
| `GET /classes/{cid}/audit` | class:owner | paging | actions on this class | n/a |
| `POST /classes/{cid}/rt-ticket` | class | `{neighborhood_id}` | realtime ticket with `role: "staff"` (teacher drops in, no house) | 503 |

Report replies carry numbers and ids; names come from the roster call the dashboard already made. That keeps
report payloads cacheable and free of personal data.

### PLAT-64 Endpoints: owner
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-35

| Method and path | Auth | Request | Reply |
|---|---|---|---|
| `GET /owner/users` | owner | `?q=` (email typed in full is hashed and matched; staff emails also match by prefix), `role, approval, status, domain, cursor` | accounts: id, role, approval, status, domain, Workspace or consumer, created, last active; staff email; student display name and class |
| `PATCH /owner/users/{uid}` | owner! | any of `{role: "student" / "teacher" / "parent", approval, status, class_limit}` | the account. Changing role to student clears approval; to staff sets `pending` unless `approval` is given |
| `POST /owner/users/{uid}/logout-all`, `/delete`, `/restore` | owner! | `{confirm}` | `202` |
| `GET/POST/DELETE /owner/preassignments` | owner! | `{email, role, approval}` | masked list |
| `GET /owner/pending` | owner | n/a | staff waiting for approval |
| `POST /owner/pending/{uid}/approve`, `/deny` | owner! | `{class_limit?}` | the account |
| `GET /owner/teacher-codes`, `POST …` | owner! | `{label, max_uses, expires_in_days, bound_email?, bound_domain?, grants_kind, class_limit}` | on create: `{code}` shown once, plus ready-to-paste email text |
| `POST /owner/teacher-codes/{id}/revoke` | owner! | `{}` | the code row |
| `GET/POST/DELETE /owner/domain-rules` | owner! | `{domain, local_pattern?, outcome, priority, note}` | rules |
| `GET /owner/classes`, `POST /owner/classes/{cid}/archive`, `/transfer` | owner (changes: owner!) | filters | classes with counts, orphan flag |
| `POST /owner/classes/{cid}/support-access` | owner! | `{reason}` | a 60-minute, audited, read-only view of that class's dashboard |
| `GET/PUT /owner/flags` | owner! | `{accounts_mode, guest_play, picture_login, wallet_authority, …}` | flags |
| `GET /owner/system` | owner | n/a | row counts, database size, cron heartbeats, error groups, sign-ins today |
| `GET /owner/audit` | owner | filters | audit rows |
| `GET /owner/data-requests`, `POST …` | owner! | `{kind, target}` | requests and status (delete a school by domain, export an account) |
| `POST /internal/rt/match-result` | hmac | `{match, class, neighborhood, started_at, ended_at, round1_s, avg_correct_pct, bonus_s, players: [{uid, side, hits, right, total}]}` | `{granted: [{uid, coins}]}` |

### PLAT-65 The sync protocol (offline-tolerant, idempotent)
- Type: architecture | Priority: P0 | Effort: L | Depends on: PLAT-54, PLAT-56, PLAT-58

Principle: **things that happened are events; things that are chosen are sections.** Events (an answer, a finished
game, coins earned, an achievement) are appended, each with a client-made id, and can be sent twice without harm.
Sections (look, equip, porch, prefs, progress) are small documents where the last accepted write wins. Coins and
items are never a section, so two devices can never "overwrite" a balance.

**Client outbox**
- New module `js/core/net.js` (`SD.Net`). The outbox lives in IndexedDB (`sd_outbox`, keyed by user `public_id`),
  with `localStorage` as a fallback if IndexedDB is blocked. Each entry:
  `{id: <UUID v7>, t: <client ms>, type, d: {...}}`.
- Written **before** the game shows the result, so closing the tab loses nothing.
- Flushed: every `next_sync_s` seconds (30 by default, set by the server) while there is something to send, at the
  end of each game, when the tab is hidden (`fetch` with `keepalive`), when the browser fires `online`, and at
  sign-out. With nothing to send, the game still syncs every 2 minutes so teacher changes and gifts arrive.
- One request at a time. Batch size up to 100 events or 48 KB, whichever comes first.
- On network failure or `5xx`: retry after 2 s, 4 s, 8 s… up to 5 minutes, with random jitter (so a class coming
  back online together does not hit the server in one instant). On `429`: wait `retry_after`.
- On `401`: stop, keep the outbox, show the sign-in button. Events are sent only under the account that made them;
  the outbox of another child on the same device is never sent in this session.
- Size limit: 5,000 events or 2 MB per user. Past that, the oldest answer events are folded into per-day, per-skill
  summary events (`type: "answers_rollup"`), so totals survive even a week offline.
- Guest players do not use the outbox at all.

**Request**
```json
POST /api/v1/sync
{
  "device_id": "k3v9x2m4p7q1w8zt",
  "client_time": 1798012345678,
  "build": "2027.01.3",
  "save_rev": 41,
  "config_rev": 7,
  "wallet_rev": 88,
  "events": [
    {"id": "0193f1e2-7c1a-7b2e-9d44-0a1b2c3d4e5f", "t": 1798012300000, "type": "answer",
     "d": {"skill": "m3_mult", "item": "m3_mult#7x8", "qg": 3, "lvl": 2, "ok": 1, "tries": 1, "ms": 4210,
           "hints": 0, "wb": 0, "ra": 1, "rt": "choice", "pick": "54", "err": "near_fact",
           "game": "sled", "ctx": "inworld", "sid": "0193f1e2-6000-7000-8000-aaaaaaaaaaaa", "p": 82}},
    {"id": "0193f1e2-7c1b-…", "t": 1798012339000, "type": "session",
     "d": {"sid": "0193f1e2-6000-7000-8000-aaaaaaaaaaaa", "game": "sled", "secs": 92, "score": 14,
           "right": 4, "total": 5}},
    {"id": "0193f1e2-7c1c-…", "t": 1798012339500, "type": "grant",
     "d": {"src": "game_result", "sid": "0193f1e2-6000-7000-8000-aaaaaaaaaaaa", "amount": 12}},
    {"id": "0193f1e2-7c1d-…", "t": 1798012340000, "type": "unlock", "d": {"ach": "first_sled_run"}},
    {"id": "0193f1e2-7c1e-…", "t": 1798012341000, "type": "save",
     "d": {"section": "porch", "base": 5, "value": {"door": "classic", "spots": {"porchLeft": "mini_pine"}}}}
  ]
}
```
**Reply**
```json
{
  "server_time": 1798012346101,
  "next_sync_s": 30,
  "results": [
    {"id": "0193f1e2-7c1a-…", "r": "ok"},
    {"id": "0193f1e2-7c1b-…", "r": "ok"},
    {"id": "0193f1e2-7c1c-…", "r": "ok", "applied": 10, "code": "capped"},
    {"id": "0193f1e2-7c1d-…", "r": "dup"},
    {"id": "0193f1e2-7c1e-…", "r": "conflict", "code": "section_newer"}
  ],
  "wallet": {"balance": 512, "rev": 89},
  "save": {"rev": 43, "sections": {"porch": {"rev": 6, "value": {"door": "red", "spots": {}}}}},
  "config": {"rev": 8},
  "notices": [{"id": "g_771", "type": "gift", "amount": 25, "reason": "great_effort"}]
}
```
**Server rules**
1. Each event is applied or skipped on its own, inside one database transaction per request, and the reply lists
   every id. The client deletes an event from the outbox for `ok`, `dup` and `rejected`. A `conflict` on a section
   means "take the server's copy in this reply". Anything missing from `results` stays queued.
2. **Idempotency:** answers by `(user_id, eid)`; sessions by `(user_id, client_sid)`; grants and purchases by
   `(user_id, grant_id)`; unlocks by primary key; section writes by revision. Sending the same batch ten times
   changes nothing after the first.
3. **Clock:** `offset = server_now − client_time`. Each event's time is `t + offset`. Times in the future, or more
   than 30 days old, are clamped and flagged "late". `local_day` is computed in the class's time zone (not the
   device's and not UTC), so "today" on the dashboard matches the school day.
4. **Order inside a batch:** sessions, then answers, then unlocks, then grants, then section writes; a grant that
   names a session in the same batch therefore finds it.
5. **Sections (last accepted write wins, per section):** the event carries `base` = the section revision the
   device last saw. If `base` equals the server's revision, the write is validated, stored, and the revision goes
   up. If the server's revision is higher (another device changed that section), the write is refused with
   `conflict` and the server's value comes back. No merging inside a section. Because sections are small and
   separate, a porch change on one Chromebook and a new hat on another both survive.
6. **Validation of sections:** unknown keys dropped; every item id must exist in the catalog; equipped and placed
   items must be in `inventory` (free and default items are in the catalog as price 0), otherwise that slot falls
   back to its default; jingle limits as in `save.js:152-164`; sizes as in PLAT-54.
7. **`config.rev` or `wallet.rev` higher than the client's** tells the game to refetch `GET /me/config` or to show
   the new balance. That is how a teacher's change reaches a playing child within about 30 seconds, with no
   polling.
8. **`next_sync_s`** is the server's pacing knob (PLAT-16): raised under load, obeyed by every client.
9. **Skill state** is recomputed server-side as answers are accepted; a fresh device loads it with `GET /me/save`.
   A device keeps its own running copy between syncs; on load, the server's copy replaces it.
10. Limits: 200 events and 256 KB per request, 12 requests a minute per session. A "No" player account that has
    not entered a class code gets `403 needs_class_code` (PLAT-31).

**Two devices, one child:** both can play. Answers, sessions and coins add up (events). Sections go to whoever
saved last, per section. The balance shown is the server's after each sync. A house move or purchase on device A
shows on device B at its next sync.

**Start-up when offline:** the game keeps a per-user snapshot of the last `GET /me/save` and `GET /me/config` in
IndexedDB. If the session cookie is still valid but the network is down, the child plays from the snapshot and the
outbox fills. If there is no snapshot for the signed-in user, the game offers guest play. (The game files
themselves come from the HTTP cache; a service worker for true offline start is the architecture file's call.)

### PLAT-66 What is trusted from the browser, and what is checked
- Type: architecture (security) | Priority: P0 | Effort: M | Depends on: PLAT-65

| Data | Trusted? | Server check |
|---|---|---|
| Who the user is, their role, class and student id | Never from the request | Session only |
| Grade, question grades, settings, skill rules | Never | Server to client only. A student account has no endpoint that writes them (except the one-time class-less grade) |
| Display name | Never | Built by the server from Google, or typed by the teacher (PLAT-51) |
| Whether an answer was right | **Trusted** (the browser makes and marks the question). Practice data, not a test | Plausibility flags: under 300 ms, more than 1 answer a second, more than 600 a day, or a skill the student's config does not allow → stored with the "suspect" flag and left out of roll-ups. Later, for generated math items, the server can re-mark from `item_id` (file 08's structured model) |
| Coins earned | Amount is a claim | Caps and cross-checks (PLAT-56); stage 2 computes on the server |
| Prices, ownership | Never | Server catalog and `inventory` |
| Look, equip, porch | Shape trusted after validation | Catalog and ownership checks (PLAT-65 rule 6) |
| Game scores, best scores | Trusted, capped per game | Never shown to other children as a ranking (no leaderboards; requirement C4 says no winners or losers) |
| House lot | Never | Unique key, cooldown on the server clock |
| Which neighborhood a child is visiting | Not stored | The ticket limits it to the child's own class; the realtime server enforces the cap |
| Timestamps | Claim | Offset-corrected and clamped |

### PLAT-67 Moving an existing device save into a new account
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-62, PLAT-65

Classrooms already have `snowDay.v1` saves, often several players on one Chromebook.
1. After a **student** signs in (and has a class, or is a student-domain account), the game checks: is the
   account's save empty (`rev = 0`), and does this device have guest players that are not marked claimed?
2. If yes: "Is one of these you?" with the players' avatars and names, plus "None of these, start new". A hint
   line for the adult: "Pick your own player."
3. On a pick the game sends that one local player object to `POST /me/import` with a fingerprint
   (`SHA-256(local id + created time)`).
4. The server accepts, once per account and once per fingerprint:
   - **look, equip, porch, jingle:** through the normal section validation;
   - **owned items:** every id found in the catalog → `inventory` with source `import`; unknown ids dropped and
     listed in the reply;
   - **coins:** `min(local coins, IMPORT_COIN_CAP)` (placeholder 3,000) as one ledger row, kind `import`;
   - **achievements:** union;
   - **stats:** `stats.daily` rows become `daily_skill_stats` and `daily_student_stats` rows with level 0 and the
     player's old grade, and `stats.skills` seeds `skill_state` totals. They are marked as imported, and reports
     can show or hide them ("before sign-in");
   - **grade:** in a class it is ignored (the class decides); class-less, it becomes the locked `self_grade`;
   - **name:** not imported (the account's name comes from Google or the teacher, PLAT-51);
   - `townFound` / `townSeen`, also from the mirror key `snowDay.town.v1`.
5. The local player is then marked `claimedBy: <public id>` and hidden from the guest grid. It is kept for 30 days
   as a safety copy and then removed by the game.
6. If the account **already has a save** (the child played on another device first), nothing is imported and no
   prompt appears; the server copy wins. The guest players stay as guests.
7. **Several local players on one device:** each child signs in with their own account and claims their own
   player. A player claimed once cannot be claimed again (device flag and the server's unique fingerprint). The
   risk that a child claims a richer classmate's player is limited by the coin cap, shows in the class audit list
   ("imported a device save"), and the teacher can undo it from the dashboard (`delete-data`, then a fresh
   import).
8. **Teachers and parents:** on creating the first class from a device that has local teacher settings, offer
   "Start this class with the settings from this computer" (`import_device_settings`: `skills{}`, `qCount`,
   `fightRound`, `calmMode`, `cocoaBuild`, `roamLimit`, `unlockAllGames`, `currencyMode`, `timeOfDay`).
9. Guest export and import files (`ui.js:2873-2882`) stay as they are for guests and are never accepted into an
   account.

### PLAT-68 Client changes this design needs (for the gameplay and UI teams)
- Type: architecture | Priority: P0 | Effort: L | Depends on: PLAT-61 to PLAT-65
1. `js/core/net.js` (`SD.Net`): bootstrap, sign-in, `me`, outbox, sync loop, snapshot cache, online state.
2. `SD.save` gains a storage adapter. Guest: `localStorage` as now. Account: memory + snapshot + outbox. The public
   functions (`addCoins`, `buy`, `equipItem`, `setPorch`, `recordAnswer`, `recordGame`) keep their names; inside,
   account mode writes events or sections. `buy` becomes asynchronous in account mode (it awaits the server) and
   the shop shows "The shop needs the internet. Try again in a moment." when offline. `ui.js:1020` and
   `town.js:4369` must await it.
3. `Q.record` (`questions.js:197`) passes the full event (PLAT-58 table). Each question object needs a stable
   `item` id, the question grade, and later `level`.
4. Title screen (`ui.js:399-436`, `main.js:190-204`): sign-in button, "I have a class code" (picture-password
   login), signed-in card with "Not you?", guest grid only when guest play is on; creator without the name tab
   for accounts; grade tab only for a class-less first run.
5. Remove for signed-in users: the PIN gate, in-game teacher settings, the grade picker, backup import, the
   webhook field. All settings come from `SD.Net.config`.
6. A build step `tools/export_catalog.mjs` writes `catalog.json` (every item id and price, achievements, games,
   skills with their standards version and code, the reward table) from the game's own tables, so the server
   never drifts from the client. `tools/make_web.py` runs it and puts the file with the API.

## 7. Security
### PLAT-70 Threat model and controls
- Type: architecture (security) | Priority: P0 | Effort: L (spread across the build) | Depends on: all of 5 and 6

Who attacks a classroom game: mostly curious students (DevTools, sharing tricks), sometimes an outsider scanning
public sites, rarely someone after student data. The stakes: children's names and learning records, a fair coin
economy, and the school's trust.

| Threat | Control |
|---|---|
| Student edits coins in DevTools | The balance lives in `wallets`; the local number is repainted from every sync reply. Edits change nothing on the server |
| Student calls the grant endpoint by hand, or replays a captured request | Idempotent `grant_id` (replay = no effect); per-event, hourly and daily caps; game results need a matching session with real play time; capped or suspect activity is flagged to the teacher; stage 2 moves the arithmetic to the server (PLAT-56) |
| Student buys with a fake price, or equips an item they do not own | Price from the server catalog; `price_seen` only detects a stale client. Equip and porch writes are checked against `inventory` |
| Guessing class codes | 64 million codes; a signed-in account is needed to try; 5 tries per 15 minutes and 20 a day per account; the same reply for "wrong" and "archived"; school lock (`hd` must match); the teacher sees join and blocked counts; lock joining once the roster is full; regenerate on a leak |
| Brute force on teacher codes | About 8.5 × 10^11 values; 5 tries an hour and 20 a day per account, 50 an hour per IP hash; codes expire; single-use by default; optional email or domain binding; every failure audited; the owner sees an alert after 20 failures a day site-wide |
| Pretending to be a teacher | "I'm a teacher" only makes a **pending** account that can see no student and create nothing. Unlock needs the owner's code or approval. The owner's list shows the domain and whether it is a Workspace account. Approval can be revoked |
| Pretending to be the owner | The owner's email is only in the private config; the role cannot be set by any API; after first sign-in the owner is pinned to one Google `sub`; dangerous actions need a sign-in in the last 10 minutes |
| Reading or changing another student or class by id (IDOR) | Random 12-character public ids, **and** an ownership check in one shared function (`Guard::classStaff($cid)`, `Guard::studentInClass($sid, $cid)`) called by every teacher endpoint; student endpoints take no user id at all (always "me"). Automated tests call every endpoint as the wrong user and expect 404 |
| Script injection through names | Children cannot type shared text (PLAT-51). Names from Google and from teachers are filtered to a small character set on input **and** escaped on output (`U.esc` for HTML, `textContent` where possible; canvas labels are not HTML). A strict Content Security Policy is the second wall (PLAT-74) |
| SQL injection | PDO prepared statements everywhere, emulation off; no string-built SQL; column and sort names come from fixed lists; the database user has only `SELECT, INSERT, UPDATE, DELETE` (migrations run as a second user with DDL rights) |
| Cross-site request forgery | SameSite cookie + CSRF header + Origin check + JSON-only bodies (PLAT-24) |
| Session theft on a shared device | 12-hour student sessions; HttpOnly cookie (scripts cannot read it); visible "Not you? Switch player"; sign-out wipes the device snapshot; no email or Google id is ever stored in the browser; staff sessions idle out after 2 hours; "sign out everywhere" for staff; the owner can kill any account's sessions |
| Session fixation or token leak | A new random token at every sign-in and at every privilege change; tokens only in the cookie, never in URLs or logs; stored hashed |
| Forged or replayed Google token | Signature, `aud`, `iss`, `exp`, `nonce` (single use), `email_verified` (PLAT-21) |
| Guessing a classmate's picture password (PLAT-25) | A picture password is weak by design (1,728 combinations, and a neighbour can watch). It only opens game progress: no email, no payment, no messages. Limits: 5 wrong tries lock that student until the teacher resets; 30 wrong tries in a class in 10 minutes pause picture login for that class for 10 minutes and alert the teacher; the class list appears only after a valid class code; a teacher can switch a student to badge-only. Badge tokens are 128-bit and stored hashed |
| Forged realtime ticket, or a hacked realtime server | Tickets are signed with a private key that only PHP holds (PLAT-12); they last 60 s, are single-use and name one room. The realtime server has no database access and no session secrets. Its shared secret only lets it post match results, which are capped per match (4 players, a coin limit per player) |
| A whole school shares one public IP address | Rate limits are keyed by account or session first. Per-IP limits exist only on unauthenticated endpoints and are set high (for example 600 sign-in attempts per 10 minutes) so one school is never locked out |
| Flooding the API | Per-session request limits, body size limits (256 KB), `413` early; `next_sync_s` slows every client; LiteSpeed and Hostinger's own protection sit in front (what that covers: unverified); the game backs off with jitter |
| Leaked database dump | No passwords exist. Session, badge, invite and teacher-code values are stored as hashes. Student emails are not stored; staff emails are (accepted risk). `email_hmac` needs the key from the config file, which is not in the database. Picture passwords are readable, and worth nothing outside the game |
| Malicious or mistaken staff | Staff see only their classes; every change, gift and export is in `audit_log`; gift caps; class deletion needs a typed confirmation and has a 30-day undo |
| Clickjacking | `frame-ancestors 'none'` and `X-Frame-Options: DENY` |

### PLAT-71 Rate limits (first values, tune after a pilot)
- Type: architecture (security) | Priority: P1 | Effort: S | Depends on: PLAT-58 (`rate_limits`)

| Bucket | Limit |
|---|---|
| `POST /auth/google` per IP hash | 600 per 10 minutes |
| `POST /auth/google` failures per IP hash | 60 per 10 minutes |
| Class-code join per account | 5 wrong per 15 minutes, 20 per day; 3 class moves per day |
| Teacher code per account / per IP hash | 5 per hour, 20 per day / 50 per hour |
| `POST /sync` per session | 12 per minute |
| `POST /shop/purchase` per account | 30 per minute |
| House move per account | the cooldown, plus 6 per day |
| `POST /rt/ticket` per account | 30 per 10 minutes |
| Gifts per class | 20 actions per day; 2,000 coins per student per day |
| CSV exports per staff user | 30 per hour |
| Picture password | PLAT-70 row |
A table-based counter (`INSERT … ON DUPLICATE KEY UPDATE hits = hits + 1`) is enough at this size. If APCu is
available on the host (unverified), it can replace the table for the hot buckets.

### PLAT-72 Secrets on shared hosting, with a public repository
- Type: architecture (security) | Priority: P0 | Effort: S | Depends on: PLAT-15
- The repo is public (D14), so **assume attackers read all server code**. Nothing secret, and nothing that names a
  real person or account, goes in it: no owner email, no database name or password, no FTP or SSH user, no server
  address, no keys, no real school names in tests.
- `~/snowday-private/config.php` (above the web root, file mode 600) returns an array: database DSN, user,
  password; `OWNER_EMAIL`; `EMAIL_PEPPER`; `IP_PEPPER`; `CSRF_KEY`; `RT_TICKET_PRIVATE_KEY` (Ed25519, with a key
  id); `RT_RESULT_SECRETS` (list with key ids, for rotation); `GOOGLE_CLIENT_ID`; environment name; cookie
  settings. The repo holds `server/config.example.php` with fake values.
- The API refuses to start (a plain 503, no detail) if the config file is missing or is inside the web root.
- `.gitignore` adds `config.php`, `*.sql`, `*.sql.gz`, `.env*`, `server/vendor/`. A CI step (gitleaks, or a grep
  for key patterns) fails the build if a secret-looking string is committed. GitHub's secret scanning and push
  protection are switched on for the repo.
- Deploy credentials live only in GitHub Actions secrets, scoped to a `production` environment that needs
  Michael's approval to run. The existing repo-only deploy key pushes code; it does not reach the host.
- Two database users: `snowday_app` (data rights only) and `snowday_migrate` (schema rights), with different
  passwords. Remote MySQL access stays off. One of the plan's 10 databases each for production and staging.
- Rotation: each secret can be replaced without downtime (the ticket key and `CSRF_KEY` accept old and new for a
  day). `EMAIL_PEPPER` is the exception: changing it orphans the stored hashes, so it is generated once and also
  kept in the owner's password manager.
- PHP settings for the API: `display_errors=Off`, `log_errors=On` with the log file above the web root,
  `expose_php=Off`.

### PLAT-73 Backups and restore
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-15, PLAT-91
- Nightly cron: `mysqldump --single-transaction` → gzip → `~/snowday-private/backups/`, keeping 14 daily and 8
  weekly files. If `mysqldump` is not on the shared host's shell (unverified), a PHP dump script does the same in
  chunks. The plan's 20 GB disk holds this easily at one-school size.
- Hostinger's own backups (frequency and retention: unverified, PLAT-15 item 8) are the second copy.
- Off-site: once a week the newest dump is encrypted (`age` or `openssl`, with the key kept off the server) and
  copied off the host. On shared hosting this is a manual download by Michael, or a pull by a scheduled GitHub
  Action into a **private** store; never into the public repo or its artifacts.
- Backups hold student data, so they follow the same retention: a deleted student disappears from backups within
  60 days (the longest backup age). The privacy policy says so.
- Restore drill once a term: load the latest dump into the staging database and run the health check and five
  spot queries. Write the steps in `server/RUNBOOK.md`.
- Recovery targets for a classroom game: lose at most 24 hours of server data (clients re-send whatever is still
  in their outboxes); back in service within one working day.

### PLAT-74 Headers, logging and dependencies
- Type: architecture (security) | Priority: P1 | Effort: M | Depends on: PLAT-08
- Headers for the whole site (written by `make_web.py` into `.htaccess`):
  `Strict-Transport-Security: max-age=31536000` (add `includeSubDomains` only if every 6uplabs subdomain is HTTPS);
  `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`;
  `Permissions-Policy: camera=(self), microphone=(self), geolocation=()` (camera for badge scanning, microphone
  for the existing voice commands); `X-Frame-Options: DENY`;
  `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
- Content Security Policy, first in `Report-Only` for two weeks, then enforced:
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client;
  style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: blob:;
  media-src 'self' blob:; font-src 'self'; connect-src 'self' https://accounts.google.com/gsi/ wss://<realtime host>;
  frame-src https://accounts.google.com/gsi/; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self';
  form-action 'self'`. The exact list must be confirmed by running the game with the policy in report mode
  (unverified: inline styles, blob workers for the voice engine, data URLs for portraits). The inline script at
  `index.html:374` moves to a file.
- Logging without personal data: the request log holds time, route pattern (not the full URL), status,
  milliseconds, numeric user id, class id, build. Never emails, names, tokens, codes, request bodies or raw IP
  addresses. Errors log the exception class, file, line and a request id. Logs rotate at 14 days.
- Dependencies: PHP has one runtime library, pinned by `composer.lock`, checked with `composer audit` in CI and by
  Dependabot. The game has one remote script (Google's sign-in script, which cannot be self-hosted or pinned) and
  it loads only on the sign-in screen. No analytics, no tag manager, no fonts or scripts from third parties
  (three.js is already local in the web build).
- Before each milestone goes live: run the wrong-user test suite (PLAT-70), an OWASP ZAP baseline scan against
  staging, and read the audit log for anything odd.

## 8. Privacy and compliance
**Not legal advice.** This section lists what applies and what a district will ask for, so the build collects the
right things from the start.

### PLAT-80 The laws and policies in play
- Type: new feature (compliance) | Priority: P0 | Effort: M (documents) | Depends on: none

| Rule | What it asks | How this design answers |
|---|---|---|
| **COPPA** (children under 13). The amended rule took effect June 23, 2025 with compliance due April 22, 2026, so it is in force now | Notice and verifiable parental consent before collecting personal information from a child; a **written information security program**; a **written retention policy** with no indefinite retention; separate consent before sharing with third parties for non-integral purposes; data minimization | **School-consent model:** the school authorizes use for an educational purpose in place of parents. The FTC did not write this into the 2025 rule but said it keeps enforcing by its existing guidance, which allows it when data is used only for the school's educational purpose and not commercially. So: play data is collected only once a child is in a class run by an approved adult, or signs in with a school student domain (PLAT-31, PLAT-32); data is used only for the game and the teacher's reports; nothing is sold, shared or used for ads; written policies in PLAT-85 |
| COPPA at home (a parent's class) | The parent's own verifiable consent | The parent signs in with an adult Google account, reads the notice, ticks consent, and creates the class and child logins. A confirming email with a "withdraw" link follows (the "email plus" method, allowed when data is not disclosed to others). **Needs a lawyer's check** |
| **FERPA** | Schools may share education records with a vendor acting as a "school official" under the school's direct control, for a legitimate educational interest, with no re-disclosure and no other use | The agreement (PLAT-85) says the school owns the data; Snow Day uses it only to provide the service; the school can inspect, correct, export and delete it; no re-disclosure except to listed subprocessors |
| **Indiana** | No single comprehensive student-privacy statute was found (secondary sources; unverified). Indiana districts commonly ask vendors for the national SDPC agreement; an Indiana Student Privacy Alliance exists, and Indiana's education service centers have bought districts access to it (conference listings; details unverified). Indiana's consumer privacy law (in force January 1, 2026) exempts FERPA-covered data and targets much larger businesses (unverified reading). Indiana's breach-notice law applies to a breach of personal information (citation unverified) | Sign the NDPA (below). Keep a breach plan with notice to the school within 72 hours |
| **SDPC National Data Privacy Agreement (NDPA)** | A standard contract many districts require: purpose limits, no ads or profiling, a security program, breach notice, deletion on request and at contract end, a subprocessor list, a schedule of data elements | Sign the standard form unchanged when a district asks; register with the SDPC so other districts can adopt the first signed copy (process and any fee: unverified). The data sheet in PLAT-81 is its schedule of data |
| **Google API Services User Data Policy** | An honest privacy policy, the least scopes, use of Google data only for the features shown, no selling, no ads use. "Limited Use" rules formally attach to sensitive and restricted scopes | Only `openid email profile`. Adopt Limited Use anyway as our own rule and say so on the privacy page: Google account data is used only to sign the user in and name their account |
| **Google Workspace for Education (school side)** | The admin confirms parental consent when allowing a third-party app for under-18 users | The IT sheet (PLAT-23) gives the admin what they need to decide |
| Accessibility (often asked for with privacy) | A statement of conformance (VPAT) | The accessibility audit owns this; the dashboard and sign-in screens must be usable by keyboard and screen reader |

### PLAT-81 Data minimization: exactly what is stored
- Type: architecture (privacy) | Priority: P0 | Effort: S | Depends on: PLAT-52

| Data element | Students | Staff | Why |
|---|---|---|---|
| Google account id (`sub`) | yes (none for picture-password students) | yes | Identity |
| Email address | **no** (keyed hash + domain only) | yes | Staff: contact, approval, invites. Students: not needed |
| Name | First name + last initial (decision D4), or whatever the teacher types | First name + last initial, or as typed | Teachers must recognize students; classmates see it inside their class only. The full last name is never stored |
| Profile picture, birth date, gender, address, phone, device ids, precise location | **no** | no | Not needed. The character's boy or girl style is a cosmetic choice, not a record of gender |
| School or district | Domain and Workspace tenant only | same | Domain rules and the class school lock |
| Class membership, grade, teacher-set question grades and accommodations | yes | n/a | The product's purpose. Accommodations (for example "untimed", large print) can hint at a disability: staff-only, never sent to other students, deleted with the class |
| Learning records (answers, times, levels) | yes | not logged | Reports |
| Game state (look, items, coins, house) | yes | sandbox | Play |
| Picture password | yes, for picture-password students | n/a | Sign-in without Google |
| IP address | Truncated keyed hash for abuse checks, 30 days | same | Never stored raw |
| Free text written by a child | none shared; a pet name is stored for the child's own screen | n/a | PLAT-51 |
| Cookies | One session cookie, strictly necessary. No analytics or advertising cookies | same | |

Never: advertising, third-party trackers or analytics, selling or renting data, building profiles for anything
but teaching, contact with students (no emails or notifications to children), public profiles, chat.

Subprocessors to list: Hostinger (hosting, database, backups; the server is in the USA, D2); Google (sign-in only;
we send Google no student data); the realtime host (live positions and display names pass through it; it stores
nothing); the off-site backup store.

### PLAT-82 Rights: access, correction, export, deletion
- Type: new feature (compliance) | Priority: P0 | Effort: M | Depends on: PLAT-63, PLAT-64

| Who asks | What happens | Time |
|---|---|---|
| A teacher, for one student | Dashboard: "Export" (JSON + CSV of that student's records in that class) or "Delete data" (removes the enrollment, overrides, roll-ups, answers and alerts for that class; if the student has no other class, the whole account goes into the 30-day delete) | Export at once; delete starts at once, gone from backups within 60 days |
| A parent | Through the school (FERPA puts the school in charge of the record). The privacy page says so and gives a contact address. For a parent-run class the parent is the "school" and uses the dashboard | Reply within 10 business days; done within 30 |
| A school or district | The owner runs "delete school" by Workspace domain or by class list; a written confirmation of deletion is sent | Within 30 days of the request or of contract end (the NDPA's usual term is 60 days; unverified) |
| A staff member, for their own account | `GET /me/export`, `DELETE /me` (must hand over or archive classes first) | 30-day soft delete |
| The owner | Any of the above for any account, all audited | n/a |

Deletion is real: rows are removed, not hidden. What remains after a purge is the audit entry ("student record
deleted", with numeric ids only) and de-identified totals (PLAT-83).

### PLAT-83 Retention schedule and the jobs that enforce it
- Type: architecture (compliance) | Priority: P0 | Effort: M | Depends on: PLAT-58, PLAT-91

| Data | Kept | Trigger |
|---|---|---|
| Raw answers | 90 days | Nightly job |
| Coin ledger detail, game sessions | 90 / 180 days | Nightly job |
| A class and its student-level data (enrollments, overrides, roll-ups, alerts, suggestions) | While the class is active | Archived by the teacher, or automatically on **July 31** unless the teacher chose "keep for next year"; purged 30 days after archive |
| A "No" player account that never entered a class code (D10) | 30 days | Nightly job |
| A student account with no active class | 90 days after its last activity | Nightly job deletes the account and everything under it. A student who joins a new class in that time keeps look, items, coins and skill levels |
| A student account in an active class but idle | Until the class ends | n/a |
| Pending staff never approved and with no class | 30 days | Nightly job, one warning |
| Staff accounts | Until deleted; flagged after 13 months idle, deleted at 24 months | Notice first |
| Pre-signup sessions | 15 minutes | Expiry |
| Sessions | Their lifetime, then 7 days | Nightly job |
| IP hashes | 30 days | Nightly job |
| Audit log | 2 years | Nightly job |
| Backups | 14 daily, 8 weekly | Rotation |
| De-identified totals (answers right and total by skill, level, question grade and month, with **no** student, class, school or domain) | Kept, to tune question difficulty (file 08 needs real success rates) | Built by the nightly job before raw rows are deleted. Any cell with fewer than 10 students is dropped. Confirm that each district agreement allows de-identified use (the NDPA does; unverified) |

Cron entry points (`php ~/snowday-app/bin/cron.php <job>`), each working in chunks and writing a heartbeat to
`app_kv`: `sessions` (hourly), `rollup-verify`, `purge-raw`, `compact-ledger`, `purge-classes`, `purge-idle`,
`deident`, `backup` (nightly, after 02:00 Indiana time), `year-end` (daily in July).

### PLAT-84 Privacy features in the product
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-61
- A "Privacy" link on the title screen and in the dashboard footer; a child-readable summary ("Snow Day remembers
  your character, your coins and how you did on questions, so your teacher can help you. It never shows ads.").
- The staff consent screen at first sign-in stores the policy version; a changed policy asks again.
- The sign-in screen says, before the button, what will be stored.
- The dashboard shows each class's data lifetime ("This class's data is deleted 30 days after you archive it").
- No emails to students, ever. Emails to staff only for account matters, sent by the owner by hand at first.

### PLAT-85 Documents and pages Michael needs
- Type: content (compliance) | Priority: P0 for items 1-6, P1 for the rest | Effort: M | Depends on: PLAT-80 to PLAT-83
1. **Privacy Policy** page (public, on the game's domain; Google needs its URL for the consent screen). It covers
   the children's section, the school-consent explanation, what is collected (PLAT-81), retention (PLAT-83), rights
   (PLAT-82), subprocessors, a contact address, the Google Limited Use statement, date and version.
2. **Terms of Use** page (adults agree; schools agree on behalf of students).
3. **Written data retention and deletion policy** (the 2025 COPPA rule wants it written and stated in the notice).
4. **Written information security program** (the 2025 COPPA rule): who is responsible, a yearly risk review, the
   controls in section 7, vendor checks, how it is tested. Two to four pages is normal for a one-person company.
5. **Data elements sheet** (the NDPA's schedule of data): the table in PLAT-81, per role.
6. **IT admin set-up sheet** (PLAT-23): client id, scopes, steps, links.
7. **Signed NDPA** (standard version) ready to countersign, and registration with the SDPC resource registry.
8. **Incident response and breach notice plan**: who decides, the 72-hour notice to affected schools, what the
   notice contains, how accounts are locked down.
9. **Subprocessor list** page with a change log.
10. **Notice for parents** that a school can send home (one page, plain language), and the direct notice and
    consent text for parent-run classes.
11. **Security and privacy overview for districts** (one page answering the usual questionnaire: where data is
    hosted, encryption in transit and at rest, who has access, backups, deletion, no ads).
12. **Accessibility statement** (from the accessibility audit).
13. A monitored `privacy@` mailbox and a simple request log (`data_requests`).
Encryption at rest on Hostinger shared MySQL is unverified; item 11 must state the truth once checked.

## 9. Operations
### PLAT-90 Environments
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-11

| Environment | Where | Database | Google client | Notes |
|---|---|---|---|---|
| Local | `php -S localhost:8080 -t . server/dev-router.php` (serves the game folder and routes `/api/*`) | MariaDB on the developer machine (the same engine family as production). **Not SQLite**: the schema uses `ON DUPLICATE KEY UPDATE`, generated columns and `ENUM`, and two dialects would double the testing | dev project, origin `http://localhost:8080` | `php` and `mariadb` must be installed first (neither is on the audit machine). A dev-only sign-in route, refused unless the environment is `local`, lets automated tests (`tools/shot.py`) sign in as seeded fake users without Google |
| Staging | A second subdomain on the same Hostinger plan, `noindex`, behind HTTP basic auth | a separate database and database user (the plan allows 10) | dev project, staging origin | Fake data only. Every migration runs here first |
| Production | `snowday.6uplabs.com` (PLAT-14) | production database | prod project | Deploys need approval |

Seed script `server/bin/seed.php` builds a fake school (3 teachers, 6 classes, 150 students, 30 days of answers)
so the dashboard team (file 13) has data from day one, and so report queries and the load test can be timed.

### PLAT-91 Deployment from GitHub to Hostinger
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-15, PLAT-72

The repo cannot be served as it is: `tools/make_web.py` builds the web copy (cheat off, local three.js,
`.htaccess`), and the API needs Composer's vendor folder. So a plain "pull the repo into `public_html`" is not
enough.

| Option | How | Verdict |
|---|---|---|
| **A. GitHub Actions builds, then rsync over SSH** | Workflow: checkout → `python tools/make_web.py --browser-voice` → `node tools/export_catalog.mjs` → `composer install --no-dev` → tests → rsync `dist/snowday-web/` to the web root and `server/` to `~/snowday-app/` → run `php bin/migrate.php` over SSH → call `/health` | **Recommended** if the Premium plan has SSH with key login (PLAT-15 item 4; unverified) |
| B. Actions builds, then FTPS upload | The same build; upload with an FTP deploy action; migrations run through a protected endpoint `POST /internal/migrate` signed with a deploy key and enabled only for the minutes of a deploy | Fallback when there is no SSH |
| C. Actions pushes the built files to a `deploy` branch; hPanel's Git feature pulls that branch on a webhook | No host credentials in GitHub at all | Good second choice; the public `deploy` branch then holds built code only (no secrets) |
| D. Manual zip upload (today's way) | `dist/snowday-web.zip` by hand | Keep as the emergency path |

Rules: `main` is always deployable; a tag such as `v2027.01.3` triggers production; staging deploys on every push
to `main`; the build id is stamped into the game and the API (`/bootstrap` returns `min_build`, so an old cached
game can be told "please reload"). A deploy never touches `~/snowday-private/`. Rollback = redeploy the previous
tag (migrations are forward-only and backward-compatible, below). Deploy credentials for the host are separate
from the repo-only deploy key used to push code.

### PLAT-92 Database migrations
- Type: architecture | Priority: P0 | Effort: S | Depends on: PLAT-91
- `server/migrations/0001_init.sql`, `0002_….sql`: plain SQL, numbered, never edited after merge.
- `bin/migrate.php` takes a MySQL advisory lock (`GET_LOCK`), applies files not in `schema_migrations` in order,
  and records each. It runs as `snowday_migrate`.
- **Expand, then contract:** a release only adds (tables, nullable columns, indexes). Code that stops using an old
  column ships first; the column is dropped a release later. So the previous build always works against the new
  schema, and rolling back code needs no rollback of data.
- Large changes to `answer_events` are done online in small steps, or on a copy that is swapped in during a
  holiday.
- Every migration runs on staging first, and CI runs all migrations from zero on both MySQL 8 and MariaDB to
  catch dialect slips.

### PLAT-93 Feature flags: the no-login game keeps working throughout
- Type: architecture | Priority: P0 | Effort: S | Depends on: PLAT-61

Flags live in `app_kv` (site-wide), can be overridden per class in `classes.flags_json` (pilot classes), and reach
the game through `/bootstrap` and `/me`.

| Flag | Values | Meaning |
|---|---|---|
| `accounts_mode` | `off` → `optional` → `required` | `off`: today's game exactly; the API can be absent. `optional`: sign-in button plus guest play. `required`: sign-in or class login only (a class can still allow guests) |
| `guest_play` | on / off | The local player grid |
| `allow_classless_students` | on / off | PLAT-32 |
| `picture_login` | off / on | PLAT-25 |
| `answers_upload` | off / on | Send answer events |
| `wallet_authority` | `client` → `shadow` → `server` | `shadow`: the server keeps a ledger from the events and logs every difference from the client's number, but the client's number is still shown. Run for two weeks to tune the caps before `server` |
| `neighborhoods` | off / saved / live | Lots and visits without, then with, the realtime server |
| `default_lots`, `default_presence_cap` | numbers | Site defaults for new classes (D15) |
| `mp_snowball` | off / on | C4 |
| `maintenance` | off / on | The API answers 503; the game drops to snapshot or guest play |

Hard rule for the client: if `/bootstrap` fails, times out after 4 s, or says `off`, the game behaves as it does
today. A server problem must never stop a child from playing.

### PLAT-94 Monitoring and error reporting inside hosting limits
- Type: architecture | Priority: P1 | Effort: M | Depends on: PLAT-58
- `/health` checked every 5 minutes by a free outside uptime service (it sees one URL and no student data).
- Cron heartbeats in `app_kv`; `/health` goes red if a nightly job is more than 26 hours old.
- PHP errors to a log above the web root, plus a daily summary row; the owner console shows the last 50.
- Game-side errors: `window.onerror` and `unhandledrejection` post to `/client-errors` (grouped, capped, no
  personal data). This gives every team real crash data from school Chromebooks for the first time.
- A slow-request log (over 500 ms) with route and row counts, and a per-minute count of busy time, so the
  40-worker budget (PLAT-16) is watched, not guessed.
- Owner console "System" card: sign-ins today, active students, sync error rate, 95th-percentile sync time,
  database size against the cap, outbox lag (the oldest event age seen in today's batches), cap hits, failed code
  attempts.
- No third-party error service at launch (it would be another subprocessor receiving stack traces from children's
  browsers). Revisit if debugging proves hard.

### PLAT-95 Staged rollout (each milestone ships and is useful alone; no fixed date, decision D9)
- Type: architecture | Priority: P0 | Effort: see table | Depends on: listed per row

| # | Milestone | Contains | Ships as | Effort | Needs |
|---|---|---|---|---|---|
| M0 | Groundwork | Panel checks (PLAT-15), subdomain, Google projects, repo layout `server/`, config and secrets, migrations runner, CI build and deploy to staging, `/bootstrap` and `/health`, security headers, client error log, `accounts_mode = off`. Documents 1-6 of PLAT-85 drafted | Invisible to players; safer headers | L | Michael's answers |
| M1 | Sign-in and roles | PLAT-20 to PLAT-24, PLAT-30, PLAT-31, PLAT-34, minimal owner console (pending list, codes, role set), sessions, audit log | `optional` on staging, then for staff only in production: teachers sign in, get approved, see an empty dashboard | L | M0, privacy pages live |
| M2 | Cloud save | `SD.Net`, outbox, `/sync`, profile sections, inventory, ledger in `shadow`, `/me/import`, snapshot cache, name policy | Pilot students play from any device | L | M1 |
| M3 | Classes | Class codes, join and move flows, class and student settings, resolved config, co-teachers, archive; the PIN and in-game teacher settings switched off for signed-in users; load test | A teacher runs a real class: codes, grades per subject, skill switches, per-student overrides | L | M2, file 13's first dashboard screens |
| M4 | Picture-password login (D3) | Teacher-typed roster, picture passwords, login cards, optional QR badge, parent-made child logins | Classes whose district blocks Google sign-in, and K-1 classes, can use accounts | L | M3 |
| M5 | Answers and reports | Full answer events from `Q.record`, roll-ups, `skill_state`, level suggestions (D7), report endpoints, alerts, CSV, seed data | Dashboard reports (file 13) | L | M3, file 08's question model |
| M6 | Server coins | `wallet_authority = server`, shop purchase endpoint, gifts, cap tuning, coin alerts | Teachers see and gift coins; DevTools edits stop working | M | M2 in shadow for 2 weeks, the balance numbers |
| M7 | Neighborhood data | Lots, claim, move, lot and cap settings, neighborhood snapshot API, teacher placement; `neighborhoods = saved` | Children pick a lot and walk classmates' streets, seeing saved houses and hearing jingles | M | M3, town changes (file 12) |
| M8 | Realtime hand-off | The VPS, signed tickets, kick call, match-result call, match tables; `neighborhoods = live`, `mp_snowball` | File 12's live play | M | M7, file 12's server |
| M9 | Compliance hardening | All retention jobs live, export and delete tooling, de-identified totals, restore drill, ZAP scan, NDPA pack, district overview | Ready for a district contract | M | M5; **must be complete before any district-wide use** |

Compliance note on order: no real student signs in before the privacy policy, terms, retention policy and security
program exist (M0 and M1), and before deletion on request works, at least by an owner-run script (M2). M9 turns
those into self-service tools.

---

## Bigger proposals: options, trade-offs, recommendation
| Choice | Options | Recommendation |
|---|---|---|
| Server stack | (a) PHP 8 + MySQL on the current plan, no framework; (b) the same with Slim or Laravel; (c) Node + a database on a VPS for everything; (d) a hosted backend (Firebase, Supabase) | **(a).** It is already paid for, needs no server care, and fits the load 10 times over (PLAT-16). (b) adds upkeep for little gain at 70 endpoints. (c) makes Michael the administrator of the box that holds student records. (d) adds a large subprocessor and monthly cost, and Firebase's own sign-in for children brings its own consent questions |
| Where realtime runs | Shared hosting (cannot), a small VPS, an edge service | **A small VPS for the relay only** (decided D1, D2). The platform trusts it with nothing: it gets signed tickets and holds a public key (PLAT-12) |
| Session | (a) opaque server session in an HttpOnly cookie; (b) JWT in the browser | **(a).** Instant revocation, nothing readable by scripts, and same-origin makes it simple |
| Save shape | One blob, fully normalized, hybrid | **Hybrid** (PLAT-50) |
| Coin authority | (a) trust the client forever; (b) server ledger with caps; (c) server computes rewards from reported facts | **(b) now, (c) once the balance work gives one reward table.** Run (b) in shadow mode first |
| Where questions are chosen | Client or server | **Client** (file 08 agrees), with rules from the server and answers batched back. Weak Wi-Fi then never stops play |
| Student email | Store, or keyed hash only | **Hash only** (open question 3) |
| Class-less play for school-domain students | Allow, or wait for a class code like "No" accounts | **Allow**, as requirement C1 describes; a flag can tighten it (open question 4) |
| Origin | Folder on the main site, or its own subdomain | **Subdomain** (PLAT-14) |
| Deployment | Manual zip, panel Git pull, Actions + rsync | **Actions + rsync over SSH**, zip as the emergency path (PLAT-91) |
| Database later | Stay shared, VPS MySQL, managed MySQL | Stay shared until about 3,000 students, then move (a config change) |

### What the earlier design (`DESIGN_v2.txt:308-337`) got right, and what this file changes
| Earlier design | Verdict |
|---|---|
| Google Identity Services, ID token posted to the server, checked there, HttpOnly Secure SameSite=Lax cookie | **Keep.** Added: nonce, `hd` rule, CSRF header and Origin check, hashed tokens, lifetimes |
| PHP API on 6uplabs.com | **Keep**, as one versioned front controller, not one `.php` file per endpoint |
| SQLite "or MySQL" | **MySQL** (the requirement names it; 30 writers at once; panel tools and backups) |
| `daily_stats (user_id, day, skill_id, first_try_right, total, sum_ms)` | **Keep the idea** (it mirrors `save.js`). Added: level, class, attempts, hints, whiteboard, and a raw answer log beneath it |
| `sync.php` merges offline deltas idempotently | **Keep the idea.** Defined properly as events with ids (PLAT-65); increments without ids cannot be made safe |
| `users` holds `class_id`, `coins`, `owned_json`, `look_json` | **Change.** Enrollment table (history, one live class), server ledger, inventory table, profile sections |
| `classes.teacher_email`, role `student / teacher`, a teacher allowlist | **Change.** Staff by user id, co-teachers, parent and owner roles, pending and approved states, teacher codes |
| `assignments` (per-student grade, subject, skills JSON) | **Change.** Appearance grade and per-subject question grades are separate; skill rules are rows; overrides belong to a class |
| `sessions` meant game sessions | Renamed `game_sessions`; `sessions` now means sign-in sessions |
| No audit log, rate limits, retention, deletion or privacy pages | **Added** (sections 7 and 8) |

## Things that are good and should be kept
- **First-try-only scoring and per-day roll-ups** (`save.js:644-652`): the server tables are the same idea, so old
  saves import cleanly.
- **`normPlayer` and its helpers** (`save.js:71-300`): careful, defensive validation of every field. Port the same
  rules to the server's section validator rather than inventing new ones.
- **Stable item ids** (`"ride:skis"`, `"pet:…"`, `"game:…"`, `save.js:282, 486-497`): they become `inventory.item_id`
  unchanged. Treat them as permanent.
- **`pendingSync` and `updatedAt`** (`save.js:295, 365, 662`): the author already planned for a queue; the outbox is
  its grown-up form.
- **`U.esc` on names in HTML** (`util.js:13`, `ui.js:161, 429`): keep the habit for every server-supplied string.
- **The web build** (`tools/make_web.py`): cheat off, three.js local, fonts local, `noindex`, long caching for big
  files. The game makes no third-party requests in play, which is exactly what a district wants. Extend this
  script; do not replace it.
- **The town's remote-player API** (`town.js:4650-4660`) takes `(id, look, name)`: it maps directly onto the
  neighborhood snapshot and the realtime ticket.
- **The classroom-day key in local time** (`save.js:357-360`): right instinct; the server does it per class.
- **Guest play, backup and restore** for devices with no accounts: keep them working forever. A smartboard with no
  sign-in is a real classroom case.
- **No chat, emotes only** (`STATE.md:72`): the single best safety decision already made.

## What this design needs from, or changes for, other areas
| Area (file) | Effect |
|---|---|
| Multiplayer netcode (12) | The trust boundary is PLAT-12: Ed25519 ticket (60 s, one room), 10-minute refresh, kick call, match-result call. Presence is yours and never touches MySQL; home lots are mine (`houses`). Visiting is free inside a class; you enforce `cap` from the ticket. `HOUSES` in `town.js:82-92` has **9** lots; the default is 10 and the setting may reach 30 (D15), so lots must come from data, not a fixed array. Draw offline neighbours' houses from `GET /neighborhoods/{id}`. Pet names are never broadcast. Match coins are granted by the platform, not by clients |
| Teacher dashboard (13) | Endpoints in PLAT-63 and PLAT-64; report shapes and their indexes in PLAT-58; seed data in PLAT-90. "Set all" is `PUT …/settings` with `clear_student_overrides`. Suggestions (D7) have accept and dismiss calls. Alerts replace the device list and the webhook. Reports return ids; names come from the roster call. The owner console can be plain |
| Curriculum and questions (08) | `Q.record` must pass item id, question grade, level, tries, hints, whiteboard and read-aloud flags, picked value, error tag, and time without the read-aloud. Skill ids are permanent keys. Skills carry `standardsVersion` (D5) and a row per version in `skill_standards`. Level and suggestion thresholds are yours; storage is mine. The refresher lesson must stop showing grade bands to the child |
| Balance and economy | One reward table, exported to the server, sets the grant caps (PLAT-56); the placeholder numbers there need your values. Santa, squall, find and snowflake grants become named sources with daily limits |
| UI, title and boot flow | PLAT-68: sign-in screen, class-code pad with 20 keys, picture-password pad, "Not you?" card, creator without the name tab, no grade picker for accounts, no PIN for accounts, shop needs the network |
| Save and architecture | A storage adapter under `SD.save`; `buy` becomes asynchronous; an IndexedDB outbox; a build step exporting `catalog.json`; the inline script in `index.html` moves to a file for the security policy. A service worker would make offline start real |
| Whiteboard | Sets a "whiteboard used" flag on the current question |
| Accessibility | The access profile moves to teacher-set `student_settings.access_json`. The sign-in, code pad and picture pad must work with keyboard, switch scanning and read-aloud; the picture password needs spoken picture names |
| Audio and voice | The security policy needs `'wasm-unsafe-eval'` and blob workers for the voice engine (to confirm in report mode). Big voice files are static and do not touch PHP workers |
| Performance | `presence_cap` and `lots_per_neighborhood` are settings waiting for your Chromebook numbers. `/client-errors` gives you field crash data |

## Open questions for Michael (only ones that change the plan)
Settled already and not asked again: realtime budget (D1), hosting plan (D2), fallback login (D3), names (D4),
standards (D5), adaptivity (D7), the "No" answer (D10), one class at a time (D11), lots, visiting and placement
(D15 to D17).
1. **Subdomain:** may the game move to its own subdomain such as `snowday.6uplabs.com`, with the old address
   redirecting? And what else runs on `6uplabs.com`? (PLAT-14. Recommended: yes.)
2. **Panel facts still needed** (PLAT-15): PHP version; MySQL or MariaDB and its version; is SSH with a key
   available on Premium; smallest cron interval; how backups work and whether they include databases.
3. **Student emails:** store none, only a keyed hash (recommended), or should teachers and you be able to see a
   student's email address?
4. **School-domain students with no class yet:** may they play and save before entering a class code (as the
   requirement reads; recommended), or should they wait like the "No" accounts?
5. **Retention:** are these right? Raw answers 90 days; a class auto-archives on July 31 unless the teacher keeps
   it; class data deleted 30 days after archive; a student with no class deleted after 90 idle days.
6. **Parents:** do homeschool parents use the same teacher-code approval as teachers (recommended), and is the
   budget there for a lawyer to check the parent-consent wording and the privacy policy before a district signs?
7. **Google Cloud ownership:** which Google account owns the sign-in project, and who is the second owner?
8. **Owner access to class data:** may the owner open any class's reports for support, with every such visit
   written to the audit log (recommended), or never without the teacher's invitation?
9. **Gift limits:** 500 coins per student per gift and 2,000 per student per day: sensible?
10. **Picture passwords:** fine that the teacher can see each student's three pictures (recommended for young
    children)?
11. **First pilot school:** is there one whose IT admin we can ask about the Google under-18 setting? That answer
    decides whether the picture-password login (M4) should ship before or after reports (M5).

## What I could not check
- **Hostinger panel details:** PHP version and extensions, database engine and version, SSH, cron interval,
  backup scheme, folder layout above the web root, encryption at rest, default LiteSpeed caching of PHP. The plan's
  size (40 workers, 1 core, 2 GB, 10 databases) is from Michael; the MySQL limits are from Hostinger's public page.
- **The SQL was not executed.** No PHP, MySQL, MariaDB or SQLite is installed on the audit machine and the brief
  forbade installing. Expect small dialect fixes in M0, most likely around the generated column in `enrollments`.
- **Load numbers are estimates.** Milliseconds per call, calls per second per core and bytes per row were reasoned,
  not measured. PLAT-16 rule 8 and the seed data exist to replace them.
- **Google admin console menu paths** and the K-12 "under 18 by default" behaviour were not seen first-hand (no
  Workspace for Education admin account). The setting's wording and the error text are from Google's pages.
- **Brand verification time**, whether Google's consent screen shows before it completes, and how Family Link
  child accounts behave with Sign in with Google: unverified.
- **Law:** the Indiana reading, the NDPA's exact terms and fees, and "email plus" for parent-run classes are a
  layperson's summary of public sources.
- **VPS prices** come from third-party listings and change often.
- **The Content Security Policy** was not run against the game; inline styles, blob workers and data URLs may need
  entries.
- **The game was not run for this file.** Everything in "How it works today" is from reading the code at the
  lines cited.
- Files 12 and 13 did not exist when this was written, so the hand-offs to them are one-sided.

## Sources (read 2026-12-22)
- Hostinger, "Parameters and limits of hosting plans": https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/
- Hostinger, "Node.js limits for Web and Cloud plans": https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/
- Hostinger VPS pricing page: https://www.hostinger.com/pricing/vps-hosting
- Google Workspace Admin Help, "Manage access to unconfigured third-party apps for users designated as under 18": https://support.google.com/a/answer/13288950
- Google for Developers, "Developer best practices following enhancements to Google Workspace for Education third-party app access controls": https://developers.google.com/classroom/best-practices/access-control-enhancements
- Google Identity, "Migrate to FedCM": https://developers.google.com/identity/gsi/web/guides/fedcm-migration
- Google Developers Blog, "FedCM migration for Google Identity Services": https://developers.googleblog.com/en/federated-credential-management-fedcm-migration-for-google-identity-services/
- Google Cloud Help, OAuth app verification: https://support.google.com/cloud/answer/13463073 and https://support.google.com/cloud/answer/13464321
- Google API Services User Data Policy: https://developers.google.com/terms/api-services-user-data-policy
- Federal Register, Children's Online Privacy Protection Rule (final rule, April 22, 2025): https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule
- Loeb & Loeb, "Children's Online Privacy in 2025: the Amended COPPA Rule": https://www.loeb.com/en/insights/publications/2025/05/childrens-online-privacy-in-2025-the-amended-coppa-rule
- Student Data Privacy Consortium: https://privacy.a4l.org/ and https://sdpc.a4l.org/
- CoSN, Indiana TLE case study (Indiana student-privacy context): https://www.cosn.org/wp-content/uploads/2025/08/Indiana-TLE-Case-Study.pdf
- Hunton, "Indiana privacy law to take effect January 1, 2026": https://www.hunton.com/privacy-and-cybersecurity-law-blog/indiana-privacy-law-to-take-effect-january-1-2026
