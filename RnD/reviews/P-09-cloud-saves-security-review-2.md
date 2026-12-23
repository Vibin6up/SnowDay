# P-09 cloud saves: security re-review (Fable, 2026-12-23): PASS WITH FIXES

Branch `worktree-agent-ab158743d5e416ec2` (`994b0f9`). Safe to merge for the pilot (ledger in shadow mode) once
finding 1 is fixed; 2 and 3 before children use it. Scripts: `harness/phase2/P-09/review2/` (README.txt).

1. Must fix before merge: `SyncCall.php:51` accepts `build` up to 26 chars, column holds 16 → 500 every time, after the
   events are stored.
2. Before pilot: `Sections.php:31` answers every unknown section name → 989 KB reply from a 209 KB body.
3. Before pilot: `Core/Request.php:111`: half an emoji in one answer makes the whole batch 400; device queue would stick.
4. Before the owner page shows flags: `sync_flags.payload` keeps a child's typed text when the skill is unknown
   (`Events.php:145`) and child-chosen words.
5. Before `ledger_enforce`: Santa bonus not tied to a paid catch (380 coins/day vs 100) `Apply.php:393`; clock
   correction costs honest coins `Apply.php:571`; offline purchase refused while its coins are held `Apply.php:436`.
6. Later: purge hold after a 36-hour gap is silent; no rate limit on `GET /me/save` and `/live`; day total stops at
   65,535; 60 days of ledger read per batch.

Held: exactly-once coins (replays, 12 processes, reused ids, 102 kill points), a week offline delivered next day,
isolation, hidden levels, no child text in logs, 10 MB refused before parsing, retention under load, migration, indexes
at 600,000 events. 400-day point acceptable (only a session beat and a no-coin find could count twice).
Not checked: PHP 8.3 / MariaDB 12.3 (ran 8.5.4 / 11.8.6), MySQL 8.4, slow bodies, production web-server limits, the
device half of sync.

Fix round 2 sent 12-23 (items 1-6). On report: orchestrator reruns the review2 scripts + fresh-clone tests, then merges.
