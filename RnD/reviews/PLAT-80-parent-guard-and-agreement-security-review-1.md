# PLAT-80 security and data-safety review 1: the family-class guard and the per-child parent agreement

Reviewed: branch `worktree-agent-a0d173383c75f655a`, commits `9fac7ab` (the guard) and `b1bd7ff` (the agreement step), against `origin/main` (`4a307c9`). 51 files, +1310/−58. One fresh clone, one dev instance, nothing of the product edited or committed. Date: 2026-12-23.

## Verdicts

**THE GUARD — may the owner switch `parent_approval` on for hand-approved pilot parents once this is merged: YES AFTER MUST-FIX 1.**
For a child who is in a school teacher's class, every door I tried is shut, and a parent reads nothing about that child. The one thing that breaks it is the owner's own "Change the role" on an account that already has a class (finding 1), and since `b1bd7ff` that same click locks a whole school class out and lets a non-parent delete school children's accounts. If `9fac7ab` were merged alone, the answer is a plain yes. If finding 1 cannot be fixed before January 4, the stop-gap is a written rule for the owner: never change the role of an account that has a class.

**THE AGREEMENT STEP — may it be opened (the privacy page gets its `home-class` part): YES AFTER MUST-FIXES 1, 2 AND 3.** It may be merged closed once 1 is fixed; 2 and 3 must be done before anybody is told it is closed or open. The flow itself (notice, name, a tick per child, then the card; refusals without an agreement; whose agreement counts) held against everything I threw at it.

Counts: **3 must fix before merge, 5 should fix, 8 small.**

## How to reproduce

```
export SNOWDAY_DEV_NAME=<short name>; python3 server/dev.py up && python3 server/dev.py seed
SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<short name> php RnD/harness/phase2/parent-consent/review1/guard_doors.php       # exit 0; findings are the "note" lines
SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<short name> php RnD/harness/phase2/parent-consent/review1/agreement_attacks.php # exit 0; findings are the "note" lines
SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<short name> php RnD/harness/phase2/parent-consent/review1/restore_sim.php       # exit 1: the FAIL line is finding 3
```
The scripts make their own made-up accounts (`seed-tc-…`) and remove them. `ok` lines are what holds; `note` lines print what the server answered.

## Findings

### Must fix before merge

**1. The owner's role change is accepted while the account has a class with children in it; "school class" then means the wrong thing, and a non-parent can delete school children.**
`server/src/Owner/AccountCalls.php:145-212` (only "→ student" refuses `has_classes`); `teach/js/owner-people.js:81-93` (the window says only "They are signed out, and sign in again"); `server/src/Classes/Agreement.php:31-33` (`BLOCKED`, asked whether or not the switch is on); `server/src/Classes/AgreementCalls.php:89-144` (`withdraw` asks neither whether the class is a family class nor how the child came in).
Reproduction: `guard_doors.php` part 5, `agreement_attacks.php` C6 and C7. Observed:
- Teacher with a class of five → owner `PATCH /owner/users/{id}` `{"role":"parent"}` → `200`. Every child of that class answers `401` at once and cannot sign in (`grown_up_first`), with `parent_approval` on or off. A slip on the owner page shuts a school class.
- The ex-teacher's page then shows `needed: true, can_agree: true` and five children "waiting". `POST …/agreement {"version":1,"guardian":true}` → `200`; `DELETE …/agreement` with the name → `{"withdrawn":true,"deleted":"player","finished":true}`. **The school child's whole account is gone.** The builder's comment says of this case "Nothing about them is changed by that"; that is not true once the take-back exists.
- Parent with a family class → owner makes them a teacher → `200`. The class is a "school class" now; a child of a real school class moves in with the code (`200 joined`). Role put back: the child sits in a family class with a dead session.
- A parent who was made a teacher afterwards can still take back and delete (`C7`).

A fix must achieve: (a) the role of an account cannot change between teacher and parent, in either direction, while it has a class that holds any child or request (the owner reads why, as for "→ student"); (b) independent of (a), taking back never deletes an account, or a class's rows, for a child whose place in that class was not made under that agreement (for example: the place began before the agreement); (c) a test for each of the four observations, and a gate row for (a).

**2. The step is closed on the screen only. The server takes agreements, lets children in and makes players whenever `parent_approval` is on.**
`teach/js/consent.js:36,56-58` (the page looks for `id="home-class"` and hides the buttons); `server/src/Classes/Agreement.php:36-39` (`isOpen` = the switch `parent_approval`, which D113 needs on for the pilot); `Agreement.php:20-22` (`VERSION = 1`, the number of today's page, which says classes at home are not open).
Reproduction: `agreement_attacks.php` part A, on the unchanged tree: `GET …/agreements` → `open, can_agree, can_add: true`; `POST …/agreement {"version":1,"guardian":true}` → `200`; `/admit` → `active`; a pasted name with the tick → `201`.
It is no worse than `main` for the children (there a parent's class takes them with no agreement at all). But the privacy page of this branch promises that such classes "open only when a parent can first read what we collect", the data list says "none in the pilot", and the proof table fills with "agreements" to a text that has no such part; when the part is added without a new number those rows count. Forcing the part into the page in my clone confirmed that the page alone opens everything (`tools/test_consent.py start` then fails exactly its two "closed" checks; `agree` passes) and that `legal/check_legal.py` still exits 0 with the version unchanged and the retention page silent.
A fix must achieve: closed is decided by the server (a switch of its own, off by default: no agreement, no paste, and a class code of a family class stores nothing), the screen follows the server; the page that carries the part has a new version number and `VERSION`/`OLDEST` go up with it, so nothing recorded before counts; `check_legal.py` refuses a `home-class` part while the retention page has no line for the record.

**3. A backup that is put back undoes a take-back that deleted "only this class's data".**
`server/src/Classes/AgreementCalls.php:129-139` (nothing is written to `deletions.log` on this path; only the whole-player path does, through `ChildData::delete`); `server/bin/delete_student.php --again`; `server/bin/restore.sh:129-172`; `server/tests/gate/restore_check.py` (no case for it).
Reproduction: `restore_sim.php`. After restore and "delete again": the wholly deleted child is deleted again (good), but the child whose agreement was taken back with `deleted: "class"` is `active` in the family class again, the agreement counts again, the class's answers are back, and the child signs in to that class (`GET /me` → `200`, class "Den Room"). Nobody is told. Also: for the wholly deleted child the proof row comes back without its `withdrawn_at` (it keeps `keep_until`, so it does not count, but it no longer shows that and when it was taken back).
A fix must achieve: every take-back is noted outside the database and done again after a restore (agreement withdrawn, the child out of the parent's classes, the classes' rows gone, sessions ended), and `restore_check.py` proves it.

### Should fix

**4. In a family class "Add Google" can take over a school pupil's Google account.** `server/src/Auth/GoogleLink.php:141-169`, `GoogleLinkTeacher.php:160-182`, `EmptyPlayer.php:35-66`: unchanged by the branch, no thought of family classes. Reproduction: `guard_doors.php` part 6. (a) The real child's account in use at school: refused, `409 google_has_player` (good). (b) A school Google account that signed in once and has no class: the duplicate's request is taken, the parent says yes, **the school account's own empty player is deleted**, and at school the child's Google sign-in lands in the family-class player; the teacher's code then asks an ordinary `confirm_move`. (c) A school Google account with no player yet: the parent ties it to a duplicate; the teacher's later try for the school's picture child → `409 google_has_player`. Reachable only where a parent can make a picture child (the fence: the parent's own account is from a school), plus finding 2 or the opened step. Must achieve: in a family class a school-pupil Google account is never tied, and no player is removed, at a parent's word; at the least it goes to the owner.

**5. An agreement given for a child who only asked, and who then went elsewhere, can be neither seen nor taken back.** `AgreementCalls.php:18-39`, `Core/Guard::studentInClass`, `Enrollments.php:97-101`. Reproduction: `agreement_attacks.php` C3: the row counts (`withdrawn_at` null), the list does not show it, `DELETE` → `404`. If that child types the code again later, an old tick lets them straight in. `INTERFACE.md` says it "can still be taken back": true only for a child who had been in. Must achieve: a parent sees and can take back every agreement of theirs that counts; a dropped or refused request ends the agreement made for it.

**6. "Deletes only this class's data" is not exact.** `AgreementCalls.php:13-16,129-139`. Reproduction: `agreement_attacks.php` C4. All eleven tables that carry both the child and the class are emptied for the class (good). What stays on the account from the time at home: the name the parent gave (`name_source: teacher`), the grade frozen from the family class's settings, the coins earned there (90, of which 80 at home) and the saved game; two audit lines. And a child with a Google account signs in again at once and plays on in no class, with no adult who agreed. Must achieve: either the words say so, or these go too; and decide who answers for a child without a class after a take-back (see the lawyer's list).

**7. A child without an agreement in a family class is hidden from the pad and the cards, but not from the live view and the list, and the parent can still read and change their settings and name.** `agreement_attacks.php` D (`200, 200`). It happens after a role change or when `OLDEST` is raised. Must achieve: no reading or writing about a child for whom no agreement counts, other than agreeing or removing.

**8. An agreement outlives its parent.** `server/bin/data/Nightly.php:173-188`: a row whose parent account is gone, child still there, counts for ever (`agreement_attacks.php` E), and `withdraw` trusts `parent_no` alone, whatever the account is now. Must achieve: the end of the parent account, or of its being a parent, ends its agreements.

### Small

9. `POST /me/class/look` (`JoinCalls.php:15-35`) tells a school-class child the family class's name before the join is refused. D94 allows the name; say so in `INTERFACE.md`.
10. The parent's class page counts `turned_away.in_school_class` (`ClassCalls.php:84-93`): a count only, no name or number, but a parent who knows who typed learns that child is in a school class. And `INTERFACE.md` says "Nothing is asked or stored": one audit line a day is (`JoinCalls.php:208-218`: the child's account number, the family class, a time).
11. A child the teacher took out, or whose school class was archived, may go into a family class (with an agreement), and restoring the school class does not bring them back. Teacher-removes against child-types-the-code at the same moment, 10 times: 9 ended in the family class; never in two classes. Tell teachers.
12. The guard is as good as the role. Somebody who says "teacher" at sign-up, or uses a teacher code, and is approved, has a school class. Only the owner's eye stops that.
13. Taking back deletes the whole account of a child who was never in another's class, including what a child with a Google account had before coming (`agreement_attacks.php` C1). The window says "Nobody can bring it back", not that it reaches back.
14. The proof record holds two account numbers, the version and three dates, nothing else that names a child (verified, also after deletion). `legal/retention.html` is silent on its two years, as the builder said: it needs its line before opening (covered by finding 2).
15. `withdraw` against a join at the same moment can leave a deleted account enrolled for a moment; the nightly step cleans it. No data shows.
16. `restore_check.py` and the gate's `delete_test.php` cover the map line and the nightly step, not a take-back; add with finding 3.

## Verified true

- A school-class child and a parent's code: `403 family_code` whatever the class's join mode, with or without an agreement, no row stored, no try used up. `/admit` of an older request and `/move`: `409 in_school_class`. Restoring an archived family class pulls nobody out of school. A pasted name makes a separate, empty player (no Google id, no coins); nothing of the real child attaches to it.
- The parent's calls (class, students, agreements, Google links, live view, roster, cards, settings, sync) never show the school child's name, number or class; every per-child call on that child is `404`.
- A parent as co-teacher of the school class: move → `403 owner_must_move`; look-only → `403`. No call writes co-teachers, transfers a class, makes a report or a CSV; there is nothing to attack there.
- A waiting child's row: class, child, `pending`, time. The parent sees number, name, status. No more than any class that takes children by approval.
- Whose agreement counts: only the class owner's, for that child; another parent's, a withdrawn one, version 0, a pending or revoked parent, forged or foreign ids: all refused.
- Taking back ends the sessions at once unless the child is in somebody else's class now.
- Nothing changed for school classes: every new condition needs an owner whose role is `parent`; the suites for join, classes and roster pass with three small additions and nothing loosened.
- Gate: three new rows, `turned_away.in_school_class`, the delete-map line and the nightly step are there; `data-columns.csv` has the seven columns under A10. The outside-account fence is unchanged (`school_not_open`).
- The approved parent without a class sees "Try the game" and "Take the tour" (`tools/test_consent.py`).

## Exit codes (unchanged tree)

| Check | Exit |
|---|---|
| `php server/tests/run.php`, fresh database, three runs | 0, 0, 0 |
| `python3 server/dev.py check` | 0 |
| `python3 legal/check_legal.py server/migrations/*.sql` | 0 |
| `tools/test_consent.py` | 0 |
| `tools/test_teach.py` | 0 |
| `tools/test_owner.py` | 0 |
| `npm run build` | 0 |
| `python3 tools/test_release.py --browser` | 0 |
| `tools/ci/secret_scan.py` (and `--selftest`) | 0 (0 findings in 1463 files) |

Not run: `tools/test_account.py` and `tools/test_pictures.py` (known failures on main). `restore_check.py` was read, not run.

## Questions only a lawyer or the district can settle

1. Is a tick "I am the parent or legal guardian" by a signed-in adult enough as a parent's verifiable agreement for a child under 13, when nothing ties that adult to that child (above all for a child who typed a code)?
2. May a parent agree to the use of a district-issued Google account in a class at home, outside the school's agreement? Must the school be told or asked?
3. The proof record: two years after deletion, two account numbers. Is that span right, is the number of a deleted child still personal data, and what must the retention page say?
4. After a take-back that leaves the account: may the child play on with no class and no adult who agreed? May the name, grade and coins from home stay?
5. How fast must a take-back reach backups, and is "deleted again after a restore" enough?
6. May a parent's take-back delete a whole account, including what the child had before, and what if the child is not theirs after all?
7. One parent agrees and takes back alone. What about a second guardian, or a dispute between them?
8. Which changes of the policy need every parent to agree again (`OLDEST`)?
9. Are the two small disclosures acceptable: the family class's name to a school child, and the count "could not join because they are in a teacher's class" to the parent?
