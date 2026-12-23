# P-11 in-game sign-in screens: review 1 (Opus, 2026-12-23): PASS WITH FIXES

Branch `worktree-agent-a172d254c3c0d7cd1` (`69632f5`). Safe to merge with accounts OFF after fix 1; do NOT switch
accounts on until fixes 2-5 are in (and until F-19 account saves merge).

Must fix: (1) `tools/test_account.py:285` has an `@gmail.com` address → secret scan exits 1. (2) "Not you?" → "Yes, sign
out" wipes a device-only profile in two taps (`account.js:263`, wording `account_ui.js:486`): park it instead. (3)
`account_ui.js:527` claims progress is "saved to your school account": untrue today. (4) After a session ends, a reload
with the server unreachable lets the next child play as the previous one (`account.js:199`). (5) A waiting parent who
opens a `?join=` link and taps Go becomes a student and loses their address (`account.js:278` always sends
`i_am_student`).

Should fix: spoken prompt for "Go"; fourth class move message; failed Google reply after the teacher card; test leaves
audit rows; screenshots do not match the commit; two planted faults missed (taps left in the DOM; old profile visible
when only the title filter is removed); first load +68.8 KB raw (22.7 KB gzipped) even with accounts off.

Held up: accounts off = `main`; 30 names incl. duplicates/long/non-Latin; wrong pictures, lockout, archived/full/closed
classes, replayed token, double sign-in, suspended account, lost network; no student email, class code or taps left
after sign-in; child cannot reset grade; adults get no enrollment; the 13 picture files identical.

Not checked: real Google by hand (popup closed/blocked/slow, wrong account, school-blocked, managed Chromebook); Back
after sign-out; audio hub for account players; a real Chromebook.

Fix round sent 12-23 (15 items, including D94 "Join …'s class?" and lazy-loading the account screens).
