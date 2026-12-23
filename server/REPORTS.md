# The numbers in the reports

What every number on the report pages and in the files means, in words a teacher can be told. One rule for each number, used
everywhere: a page, a chart and a file never disagree. The calls are in `INTERFACE.md` ("Reports"); the code is `src/Reports/`.

## What counts

| Name | What it means |
|---|---|
| **Questions** | Questions the student answered. Left out, and never mixed in: rushed ones, ones with no answer, the practice inside a lesson, and finding a student's level |
| **Right first try** | Right with the first choice |
| **Right second try** | Wrong first, then right after the hint |
| **Wrong** | Not right by the last try. Questions = right first try + right second try + wrong |
| **Rushed** | Answered faster than anyone could read it. Counted apart: it says something about hurry, not about the skill |
| **No answer** | Skipped, or the time ran out before a choice was made. Known for the last 90 days only |
| **First try %** | Right first try out of Questions. **Shown from 5 questions on.** With fewer, one lucky tap would move it by 20 points or more, so the reports give the counts only |
| **Answer time** | The time spent on the questions that count, without the time the game was reading aloud |
| **Time in games / active time** | How long games were played / how long the student was doing something, town included |
| **Active day** | A day with 5 or more questions |
| **Day** | The school day in the class's time zone |

## Mastery: "How well does this student know this skill right now?"

**In one sentence:** mastery is the share of right first tries, where newer answers count more than older ones.

- Each answer counts 7% less than the one after it. After about ten more answers it counts half. So a student who struggled in
  October and gets it now is shown as someone who gets it now.
- Every student starts with a mild guess of 75% worth two answers. It keeps one or two answers from deciding everything and has
  almost no effect after ten.
- It is worked out for each skill **at each question level** separately. Fractions at grade 4 and at grade 5 are two lines.
- It looks at the last 180 days up to the last day of the dates you picked, however short the dates are. Pick an earlier last day to see how things
  stood then. It never drops by itself: "last practised" says how old it is.

| Band | When |
|---|---|
| Not enough answers yet | Fewer than 5 questions. No number is shown |
| Needs help | under 50 |
| Getting there | 50 to 69 |
| On track | 70 and up |
| Mastered | 85 and up, **and** at least 15 questions, **and** on at least 2 different days |

A band changes only when the number is 3 points past the line, so a student does not flicker between two.
A guess is right one time in three or four, so a number around 30 can be plain guessing.

*For builders.* `S = 0.93 S + right`, `N = 0.93 N + 1`, `score = (S + 1.5) / (N + 2)`: version 1 of DASH-31, as in
`src/Sync/Mastery.php`. The reports work it out from the daily totals of the class (`src/Reports/Progress.php`), not from
`skill_state`: that table goes with the student from class to class, and a new teacher sees only what was done in their own class.
The totals do not say in which order a day's answers came, so they count as evenly mixed. The two can therefore differ by about two points, and near a
line that is another **band**: in about 3 of 100 student-skills the game says "Getting there" where the report says "On track", or the other way round.
Report pages show the reports' number only. A message about a badge tells what the game decided, from the game's own number.

## Trend: "Is it getting better?"

**In one sentence:** we compare the newer half of the student's answers in the dates you picked with the older half.

- **Improving**: the newer half has at least 10 points more right first tries, and the difference is more than luck would explain.
- **Slipping**: the same, downwards.
- **Steady**: anything in between.
- **Not enough answers yet**: fewer than 10 questions in either half. A longer time often helps.

A trend never mixes question levels. A student who moves up to harder questions gets fewer right for a while; that is not slipping. The trend
of a whole subject is therefore the trend at the level the student works at now (the level of most questions on the newest day).

"More than luck": the difference must be over 1.28 times what chance alone would typically give (one side, 90%). With 10 answers in each half that is
nearly 30 points; with 100 in each half the 10 points decide. About one steady student-skill in ten with few answers will still be
called improving or slipping by chance on each side, so look at the numbers beside the word before you act on it.

For a class the reports also count students: "9 improving, 12 steady, 2 slipping". That says more than one trend for all, because
different students may have answered in the two halves.

## Question level

The level of the questions, not the grade a student appears as: a fifth grader can work on grade 2 ELA. **K** is the level below grade 1;
the server keeps it as 0. Question levels are for the teacher only. Students never see them, so reports with names belong on the teacher's own screen.

## The big screen

Some reports have a form that may stand on a projector (`safe=1`). It names no student, no question level and no standard code
(a code begins with a grade; a skill's id does too, so here a skill has a code that says nothing). **No number in it is about fewer than 5 students**: not a line, not a
day, not the totals, not the time before, whatever the filter. A student counts here with at least one question that counts. When too few are left, the page says
"Too few students to show on the board". And when what is left out of a list would still be about fewer than 5, the smallest other line goes too, or the total minus
the rest would tell. The same words come when a filter
would let the class subtract: one picked skill by itself, or all that the filter leaves out, was answered by 1 to 4 students. Groups ("needs help", "improving") with 1 to 4
students say "some" and not how many, and so does another group when the number could be worked out from the rest. What stays possible, and is accepted: comparing two
date ranges that differ by a day, or two charts box by box.
The reports about single students have no such form.

## Whose answers are in a report

- Students who are in the class **now**. A student who leaves goes out of the class's reports, also for the days before.
- Only what they did **while they were in this class**. After a move the new teacher starts with an empty page.
- An archived class has no reports until it is restored. Take the files before you archive it.

## How far back

Daily totals are kept for the school year. Single questions (what was asked and chosen), "No answer" and everything filtered by **one game** come from the
single answers, which are deleted after 90 days.
"By game" together with a filter on subject, skill or level comes from them too: it then begins later than the rest of the page, and the page says on which day.
Mastery and trend are not shown for one game: a skill is practised in all of them.
