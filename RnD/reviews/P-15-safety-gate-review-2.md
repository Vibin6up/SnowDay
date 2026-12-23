# P-15 pilot safety gate: re-review (Opus, 2026-12-23): PASS WITH FIXES — not yet good enough for real data

Branch `worktree-agent-a8144e7951b08c5ba` (`bf715e0`). Round-1 items 1-6 closed; item 7 (clock) NOT closed.

1. High: `server/bin/nightly.php` records the wrong time as "last run", so the first-run guard protects one run only.
   `--now=2037-01-01T07:15:00` then `T07:16:00` → 26,345 answers, 4,401 games and a 5-day-old export gone.
2. High (gate): `tests/gate/World.php` class B has no picture child; a roster leak across teachers stayed green.
3. Medium (gate): `delete_test.php` does not check the class export for secrets (pictures under key `card` passed).
4. Medium: `backup.sh` saved 19 of 44 tables as a good backup after a killed restore; `restore.sh` lists files unlabelled.
5. Low: exports contain `google_sub`; class exports the live `join_code`.
Also: a name in a crash report stayed 30 days after deletion; `restore_check.py` and `runbook_check.py` are not in CI.
Gate caught 5 of the reviewer's 7 planted faults (missed: card sheet showing other classes; pictures in the export).
Runbook gaps: no first-time setup section; staging restore of an encrypted backup needs the live key (never mentioned);
closed SSH window mid-restore; which file to choose; weekly download omits `deletions.log`.
Not checked: the real host and its cron form, PHP 8.3 / MariaDB 12.3, a database clock that differs from PHP's.

Fix round 2 sent 12-23 (9 items). On report: orchestrator checks the two-wrong-clock-runs reproduction and the seven
planted faults' evidence, fresh-clone tests, then merges.
