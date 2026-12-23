# P-16 owner server calls: security review 1 (Fable, 2026-12-23): PASS WITH FIXES

Branch `worktree-agent-aaa30762138d64a95`. Safe to merge; for real children on January 4 only once finding 1 is fixed
(or staff endings are left unused). Attack scripts: `harness/phase2/P-16/server-review1/`.

1. **Before pilot.** The "students use this ending" warning counts existing Google student accounts only (none before
   the pilot; picture-login children never count): `DomainRules.php:173-178`. `student` rule with pattern `\d+` on
   `mix.example`, then `staff_approved` on `mix.example` → 201; a child with a non-digit address taps "teacher" → approved.
2. **Before pilot.** A student rule beats every staff ending, including an exact one on a sub-domain, silently
   (`Accounts.php:176-181`); on `main` the exact `staff` rule won.
3. Later: audit line lacks `confirm`, counts, old/new pattern (`DomainRules.php:76`).
4. Later: notes accept NUL, line breaks, direction overrides, HTML (page must escape).
5. Later: three whole-table reads (`Summary.php:40`, `TeacherCodes.php:50`, `DomainRules.php:190`).
6. Later: a blocked or "wait" pattern does not beat a staff ending of higher priority.

Held up: sign-in (look-alike domains, sub-domains, missing/malformed `hd`, replays), access checks on all ten routes,
CSRF/origin/content-type/oversize, no student address in any reply, atomic switches, logging of automatic approvals,
migration on fresh and used databases and alongside `0002`, nothing private in the web build.
Not checked: real Google tokens, MariaDB 12.3 (local 11.8.6), production Apache, the owner page.

Fix round sent 12-23 (all six + D94 approve-waiting list + D93/D95 gift switches + new precedence: exact own-domain
rule beats a parent/Workspace-name rule; ties → student; blocked/wait never beaten by staff; built-in "contains
student" is least specific; shadowing answers 409 unless confirmed).
