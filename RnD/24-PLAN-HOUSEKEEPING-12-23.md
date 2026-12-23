# Plan housekeeping, 12-23: where decisions D74-D96 live in the plan

`00-DECISIONS.md` is the source of truth. No decision was changed. Changes in the plan files are marked "(D##)".
File letters: A, F, G, L, M, P, Q, W = the workstream file in `plan/`.

| Decision | New package | Amended packages |
|---|---|---|
| D74 town layouts | W-38 (W) | W-13, W-27; A-34, A-37; M-03, M-10; P-41, P-42 |
| D75 moving house | - | M-10; P-41, P-42 |
| D76 teacher wording | - | P-12, P-17, P-35 |
| D77 town size, flying, presents | W-38, W-39 (W) | W-05; G-02; M-07, M-23 |
| D78 cocoa, pause, Santa | W-38 (cocoa) | W-05; A-34; G-02; L-05, L-12; M-23 |
| D79 pictures 3/4, parents, subdomain | - | F-05; P-07, P-14, P-15, P-16; Q-22 |
| D80 reset, owner help, privacy, licence | P-51 (P) | F-01; P-11, P-14, P-15, P-16, P-30; Q-22 |
| D81 auto level, weekly, Today | - | W-10; G-08, G-14; L-17, L-29, L-30; P-08, P-17, P-32 |
| D82 sound, notes, creations, second owner | - | G-54, G-55; M-11; A-37; P-05, P-08 (creations: G-26 and P-42 already match) |
| D83 headphones, builds, collars, timer | - | A-05, A-14, A-22, A-32; G-46 |
| D84 first-time sequence | - | W-12 (already widened) |
| D85 K level | L-37 (L) | L-17, L-29; P-08, P-17 |
| D86 letter sounds | L-38 (L) | L-37 carries the questions |
| D87 who is a student | - | P-05, P-16 (and the P-16 contract already) |
| D88 automatic teachers | - | P-16 (contract already) |
| D89 picture login and Google | P-49 (P), pilot | P-07, P-11 |
| D90 dashboard tour | P-50 (P), pilot | Q-22 |
| D91 shared snowball | - | M-28; L-36 |
| D92 badges, bigger rewards | W-41 (W), A-57 (A) | W-21, W-30; A-38; G-13, G-14; M-03; P-41 |
| D93, D95 gifts | - | P-08, P-47; M-34; G-11; P-16 contract; reward table in G |
| D94 four choices | - | P-06, P-11, P-16, P-35; F-01; P-16 contract |
| D96 house themes | W-41 (W), A-57 (A) | W-21; G-13 |
| D69-D72 (needed by D77; their rows name W numbers already taken) | W-39, W-40 (W) | W-05, M-23 (D70) |

Also updated: `20-DEVELOPMENT-PLAN.md` (new section 5.6; section 10 marked), `21-REVIEW-BULLETS.md`
(section 22 answered; "Added 12-23" bullets). Plan-wide hour and package totals were not recounted.

## Contradictions and unclear points (for the orchestrator; not resolved)

1. **School approval (D62).** The development plan (sections 1, 6, 9) and the platform plan's owner actions still treat written approval as a blocker.
2. **Package numbers in decision rows.** D68, D69 and D72 name W-30, W-31, W-32, which are other packages. The new ones are W-38, W-39, W-40.
3. **Old link (D31, F-05) against D79.** D31 says the old link redirects; D79 says today's public game stays untouched until the new one is proven. When the forward is switched on needs a date or a test.
4. **Google link approval (D89).** The decision says the teacher stays in the loop (logged, shown, can undo). The server job as built has approve / refuse steps. Must a link wait for approval? P-49 is worded as the decision is.
5. **Star Roof and Snow Castle (D49, D92).** D49: Star Roof is a 5-badge step; Snow Castle Trim is 1,500 coins plus 10 badges. D92 speaks of the "Snow Castle badge" unlocking the fence walls. Do the walls come with the purchase or with the badges alone? Roof family size and prices are unset.
6. **Theme count and overlap (D92, D96).** D92 says 5-10 themes; D96 names 10 and allows 1-2 more. "Snow fort castle" (theme) sits close to the snow-fort fence.
7. **Missed presents (D77).** Presents wait 2 minutes, but G-02 says a missed sack waits by the child's door until picked up (the built Santa has a "waiting by your door" line). Which wins in the new town?
8. **Ten lots against bigger streets (D68/D74, D15, M-40).** The three layouts are designed for 10 lots; streets of 15 or more are not covered.
9. **Weekly bonus 150 (D81).** The 6-12 week pacing has not been re-run; the pacing tables in G still use 100.
10. **Coin gifts and limits (D93, D95).** Not said whether received gift coins count toward the server's hourly and daily earning safety net, or show in reports as learning coins (they should not).
11. **Pilot or later.** D84 and D85/D86 do not say. Planned after the pilot (the orchestrator's current default).
12. **Audit D-numbers.** D62-D73 were outside this pass except where D74-D96 depend on them; D66, D67 and D73 were not checked against package text.
