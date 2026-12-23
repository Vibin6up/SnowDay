# D89 / D94 picture login for every child + Google link: security review 1

- Reviewer: Fable security reviewer. Builder branch `worktree-agent-ae71cae0b8b6706a2`.
- Reviewer's attack scripts: `harness/phase2/D89-link/review1/` (`common.php` needs `SNOWDAY_DEV_NAME` and `SD_REPO`).
- **Verdict: PASS WITH FIXES.** All ten fixed in one fix round (commits d262066, 85a2b94, c8f92ae, e663e64), merged to `main` as `412acd8` on 12-23.

## Findings and what was done

1. **Undo race (must fix).** A teacher's "undo" could leave a live session made by the Google account, still signed in as the child (33 of 150 rounds). Fixed: 0 of 150 with one sign-in at a time and 0 of 150 with seven at once, on the orchestrator's own run of the reviewer's `d_undo_race.php` against the merged tree.
2. **Legal column check failed in CI** for the new table. Fixed: `legal/check_legal.py` exits 0 (494 stored columns mapped).
3. **Schools matched by a pattern rule could never link.** Fixed.
4. **Untruthful "student" label** on an account that was not yet one. Fixed.
5. **Stuck link requests** were never cleaned up. Fixed in the waiting clean-up job.
6. **Trap wording** on the approve step. Fixed; approve now answers `409 google_has_empty_player` and needs `confirm:true` before an empty account is removed.
7. to 10. Four small items (messages and test gaps). Fixed.

## Left open on purpose

- Printing new picture cards alone does not put a wrongly approved Google account out; only "undo" does. By design. **The teacher page must say so** (goes to the Google-link screens package).

## Orchestrator's check of the merged tree (12-23)

`php server/tests/run.php` exit 0 twice; `server/dev.py check` exit 0; both race runs clean; takeover script exit 0 with the one by-design note above; legal check exit 0; secret scan 0 findings.
