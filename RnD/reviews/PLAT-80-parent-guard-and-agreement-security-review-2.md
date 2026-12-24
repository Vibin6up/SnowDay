# PLAT-80 security and data-safety review 2 (narrow): the fix round for the family-class guard and the parent agreement

Reviewed: branch `worktree-agent-a0d173383c75f655a`, head `64fda77` (guard: `9fac7ab` + `e60ca2a`; agreement: `b054419`; the rest merges and tests). One fresh clone, two dev instances, nothing of the product edited or committed. Date: 2026-12-23. Review 1: `PLAT-80-parent-guard-and-agreement-security-review-1.md`.
Scope: my own findings and the new code only.

## Verdicts

**THE GUARD: may the owner switch `parent_approval` on for hand-approved pilot parents once this is merged: YES.** No must-fix is left. One thing to do by hand first, on the day the migration runs on the live site: new finding N1 (one query, two minutes).

**THE AGREEMENT STEP, merged closed: YES.** It is closed on the server now, not only on the screen; nothing recorded while closed can count; a take-back survives a restore. Before it is opened, the reports must leave out a child without an agreement (N2) and the lawyer's list of review 1 still stands.

New findings: **0 must fix, 2 should fix, 5 small.**

## How to reproduce

```
export SNOWDAY_DEV_NAME=<short name>; python3 server/dev.py up && python3 server/dev.py seed
cd RnD/harness/phase2/parent-consent/review2
SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<short name> php guard_doors.php        # review 1's script, adapted: exit 0
SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<short name> php agreement_attacks.php  # review 1's script, adapted: exit 0
SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<short name> php restore_sim.php        # exit 0 now (it failed in review 1)
SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<short name> php recheck.php            # new: the new rules attacked; exit 0, 51 checks
```
`ok` lines are what holds, `note` lines print what the server answered. Made-up accounts only (`seed-tc-…`), removed at the end.

## The findings of review 1

| # | Review 1 | Now | How I know |
|---|---|---|---|
| 1 | Role change with a class; a non-parent deletes school children (must fix) | **Closed** | Kind is stored (`family_classes`, migration 0011) and read nowhere from the role. Owner's change teacher↔parent: `409 role_needs_no_classes` with an active class, with an archived one, and again after the change (`recheck.php` 3). Roles forced at the database change nothing for the children: session `200`, the ex-teacher's page `needed: false`, agreeing `409 not_a_home_class`, taking back `409 no_agreement`, the child's account stays (`guard_doors.php` 5, `agreement_attacks.php` C6, C7). A take-back deletes a player only when that agreement made it and it never entered another class (`recheck.php` 4). See N1 for classes older than the migration. |
| 2 | Closed on the screen only (must fix) | **Closed** | With the config of a real site and `parent_approval` on: agreements page `open: false, can_add: false`; agreement (versions 1, 2, 3), letting in and a pasted name: `409 home_closed`; a class code: `403 joining_locked`, no row. A version 1 or version 2 row put into the table by hand lets nobody in while closed; a version 1 row counts for nothing when open (`recheck.php` 1). `"home_classes"` in a config opens only a developer's copy (`Agreement.php:47`: `env === 'local'`; read, not run). `check_legal.py` ties the page, `IN_POLICY`, the version and the retention line: six ways of changing only some of them fail, the complete change passes (tried on a copy). A part written as `id='home-class'` is not seen by the check; the server then simply stays closed. |
| 3 | A restore undoes a "class only" take-back (must fix) | **Closed** | `restore_sim.php`: take-backs made between backup and restore, both kinds, are done again (`2 agreements of parents taken back before, and counting again`); the child is out, the class's rows gone, the proof keeps its time. Full `restore_check.py`: see exit codes. |
| 4 | Google link takes over a school pupil's account (should fix) | **Closed** | In a family class: the child is told `can_ask: false`; the child's request, the parent's start, the parent's yes to a request that waits already and the site owner's yes: all `403 family_class` (`guard_doors.php` 6, `recheck.php` 6). A request cannot follow a child into a family class: the kind of a class is fixed, a school child cannot enter one, and a picture child without a class cannot sign in. |
| 5 | Agreement for a child who only asked: unseen, cannot be taken back (should fix) | **Closed** | It ends when the request ends (`Agreement::endLoose`; `agreement_attacks.php` C3: `back: 1`). |
| 6 | "Only this class's data" not exact (should fix) | **Closed as decided**, one part to the lawyer | The window now says the name, character, grade and coins stay (`teach/js/consent.js:170-172`), `INTERFACE.md` too. Still true: a child with a Google account signs in again and plays in no class (`agreement_attacks.php` C4). That is question 4 of review 1's list. |
| 7 | Child without an agreement still readable and changeable (should fix) | **Closed** | Not in the live view, cards, Google list or settings list; every call about that child `409 agreement_needed` except agree, let in, take out. The class list shows name and status only (`recheck.php` 7). |
| 8 | Agreement outlives its parent (should fix) | **Closed** | Counts only while the account is a parent's and not deleted; ended on a role change and nightly (`agreement_attacks.php` E, `recheck.php` 3). |
| 9-11 | Class name on look; the count; removed or archived children | **Documented** | `INTERFACE.md`, including the note for teachers. |
| 12 | The guard is as good as the role | **Left open**, as said | Somebody approved as "teacher" has a school class. A teacher code does not change a role (`Owner/Approval.php:97-128`). |
| 13 | Take-back reaches back to a player from before | **Closed** | Such a player now stays: `deleted: "class"` (`agreement_attacks.php` C1). |
| 14 | Retention page silent on the two years | **Closed for now** | `check_legal.py` refuses the `home-class` part without the line `id="agreement-record"`. |
| 15 | Take-back against a join at the same moment | **Closed** | `JoinCalls.php:106-108` refuses a deleted account after the lock. |
| 16 | No restore or gate case for a take-back | **Closed** | `restore_check.py` has both kinds. |

Also verified again: a school child and a parent's code `403 family_code` in every join mode; an archived family class's code `404`; a child whose family class was archived and who joined a school class stays at school when the family class is restored, and neither "let in", a move nor the code brings them back (`recheck.php` 5). No call writes a co-teacher or hands a class over; an owner-made class is a school class. School classes: every new condition asks `family_classes` first; the suites pass.

## New findings

### Should fix

**N1. Classes that exist when migration 0011 runs get their kind from the owner's role on that day, and nobody is told which.** `server/migrations/0011_family_classes.sql:10`. On `main` the owner page changes a role with classes in place, so the role of that day can be wrong for the children inside. Reproduction: `recheck.php` 2, which runs the migration's own statement for classes put in by hand.
- (a) A teacher who is marked parent that day, with a class of children: the class becomes a family class. Its children answer `401`, sign-in `403 grown_up_first`. The owner of the class cannot agree (`409 home_closed`), the site owner cannot put the role right (`409 role_needs_no_classes`). The only ways out are taking each child out, or deleting the class with what it collected.
- (b) A parent who is marked teacher that day: the class is a school class for good, and a school child moves into it with the code (`200 joined`). The guard does not hold for that class.
A fix must achieve: before the migration runs on a site with real classes, the owner sees every class whose owner is a parent and every class of an account whose role was changed after the class was made (`audit_log`, `owner.account_changed`), and decides each by hand; a line in `RUNBOOK.md`, or the release step prints the list. If the live site has no parent with a class and no such role change, there is nothing to do. Query for the first half: `SELECT c.public_id, c.name, u.role, (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id) FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.role = 'parent'`.

**N2. The reports (branch `worktree-agent-aa075acca3bb31d76`) list every active child of a class, also one for whom no agreement counts.** `server/src/Reports/Filters.php:132-133` on that branch: `… FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = ? AND e.status = 'active' AND u.role = 'student' AND u.status <> 'deleted'`. Every report and the CSV take their children from this one list (`Source.php` asks `user_id IN (…)` everywhere).
What the reports code must do: add `AND NOT ' . Agreement::BLOCKED . '` to that query (the alias `u` is already the right one), in the merge of `main` into this branch, with a test in the gate. Nothing else: the two calls with `{sid}` are refused by `App.php` on their own once both are merged, and `ClassReports.php:35` gives only the class's first day.
What leaks if it does not: nothing about a school-class child, ever. In a family class, the parent and helpers would go on reading, and exporting, the name, answers and playing time of a child whose agreement no longer counts (after `OLDEST` is raised, after N1 (a), or when the parent's account stopped being a parent's). No new data comes in, because such a child cannot play. While the step is closed no such child exists except through N1.

### Small

N3. The owner page offers "Change the role" for an account with a class, says "They can make classes as a teacher", and only the server's answer says no (`teach/js/owner-people.js:83`). The answer is clear: "This account still has a class. A class stays a school class or a family class for good… They must delete their classes first, archived ones too." A real teacher wrongly marked parent is not stranded: archive, delete with the name, role change `200`, the new class is a school class (`recheck.php` 3). It costs the class's data, so say it before the first class is made.
N4. A take-back trusts `made_player` alone (`AgreementCalls.php:118`). Every call that puts a child into a class clears it (`Enrollments::enter`, the only writer of an active row), so no call reaches this. A row put into a school class at the database is not seen, and the player is deleted (`recheck.php` 4, last note). Belt and braces: also ask at that moment whether the child has a row in anybody else's class.
N5. Restoring an archived family class while the step is closed stores a waiting row for a child without an agreement (`ClassCalls.php:196`; `recheck.php` 5). "Closed stores nothing" is not exact there. The child is not in, and plays on elsewhere.
N6. `deletions.log` now also holds the parent's account number for each take-back. The legal pages do not mention that list at all (older than this branch).
N7. The configured owner address turns an account into "owner" at sign-in, also one with a family class (`Auth/Accounts.php:38-45`); its children would then wait. Only if the owner's address in the config is changed to a parent's.

## Exit codes (unchanged tree)

| Check | Exit |
|---|---|
| `php server/tests/run.php`, fresh database, twice | 0, 0 |
| `python3 server/dev.py check` | 0 |
| `python3 legal/check_legal.py server/migrations/*.sql` | 0 |
| `python3 server/tests/gate/restore_check.py` (full) | 0 |
| `tools/test_consent.py` | 0 |
| `tools/test_links.py` | 0 |
| `tools/test_account.py` | 0 |
| `tools/test_teach.py` | 0 |
| `tools/test_owner.py` | 0 |
| `npm run build` | 0 |
| `python3 tools/test_release.py --browser` | 0 |
| `tools/ci/secret_scan.py` | 0 |
| `review2/guard_doors.php`, `agreement_attacks.php`, `restore_sim.php`, `recheck.php` | 0, 0, 0, 0 |

## For the lawyer or the district

The nine questions of review 1 stand; question 4 (a child playing on in no class after a take-back) is now the stated behaviour. One more: how long may the list outside the database keep the two account numbers of a take-back (N6)?
