<?php
/* P-25: the rules of server/REPORTS.md against numbers worked out by hand, and the numbers of real answers that went through the
   sync. Needs "python3 server/dev.py up" and "seed". */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Core\{Call, Caller, Request};
use SnowDay\Reports\{ClassReports, Counts, ExportCall, Filters, Progress, StudentReports};
use SnowDay\Sync\Clock;

echo "- mastery\n";
$after = function (array $days): array {
    $m = Progress::start();
    foreach ($days as $day => [$n, $r]) {
        Progress::day($m, $day, $n, $r);
    }
    return Progress::show($m);
};
$brief = fn (array $m): array => [$m['band'], $m['score'], $m['answers'], $m['days']];
same(['none', null, 0, 0], $brief($after([])), 'no answers');
same(['not_enough', null, 4, 1], $brief($after(['2027-01-04' => [4, 4]])), 'four answers, all right: not enough yet, and no number');
// 0.93^5 = 0.69569, so the weights add up to (1 - 0.69569) / 0.07 = 4.3473. All right: (4.3473 + 1.5) / (4.3473 + 2) = 92.1%.
same(['ontrack', 92, 5, 1], $brief($after(['2027-01-04' => [5, 5]])), 'five right: 92, on track; mastered needs 15 answers on 2 days');
same(['help', 24, 5, 1], $brief($after(['2027-01-04' => [5, 0]])), 'five wrong: 1.5 / 6.3473 = 24');
// Then ten right: the old weights shrink by 0.93^10 = 0.48398 to 2.1040, the new ones are 7.3717: (7.3717 + 1.5) / (9.4757 + 2) = 77.3%.
same(['ontrack', 77, 15, 2], $brief($after(['2027-01-04' => [5, 0], '2027-01-05' => [10, 10]])), 'five wrong, then ten right the next day: 77');
same(['mastered', 'ontrack'], [$after(['2027-01-04' => [8, 8], '2027-01-05' => [7, 7]])['band'], $after(['2027-01-04' => [15, 15]])['band']], '15 right on two days: mastered; on one day: not yet');
same($after(['2027-01-04' => [5, 0], '2027-01-05' => [10, 10]]), (function () {
    $m = Progress::start();
    foreach ([['2027-01-04', 5, 0], ['2027-01-05', 4, 4], ['2027-01-05', 6, 6], ['2027-01-06', 0, 0]] as $d) {
        Progress::day($m, ...$d);
    }
    return Progress::show($m);
})(), 'a day that comes in two parts is one day, and a day without questions changes nothing');
// The rule the sync keeps answer by answer (Sync\Mastery) and this one by day agree when a day has one kind of answer.
$one = ['ew_right' => 0, 'ew_total' => 0, 'counted_total' => 0, 'band' => 'none', 'days_seen' => 1];
for ($i = 0; $i < 12; $i++) {
    $one = SnowDay\Sync\Mastery::add($one, $i >= 4);
}
same((int) round(SnowDay\Sync\Mastery::score($one)), $after(['2027-01-04' => [4, 0], '2027-01-05' => [8, 8]])['score'], 'the same score as the sync\'s own counters');

echo "- trend\n";
$trend = fn (array ...$days): array => array_values(Progress::trend($days));
same(['not_enough', null, null], $trend(), 'nothing');
same(['not_enough', null, null], $trend([40, 20]), '40 answers on one day: nothing to compare with');
same(['not_enough', null, null], $trend([9, 2], [11, 11]), 'nine in the older half');
same(['steady', 50, 60], $trend([10, 5], [10, 6]), '5 of 10, then 6 of 10: ten points, but well within luck (28 points)');
same(['improving', 30, 70], $trend([10, 3], [10, 7]), '3 of 10, then 7 of 10');
same(['slipping', 70, 30], $trend([10, 7], [10, 3]), 'and the other way');
same(['steady', 70, 79], $trend([100, 70], [100, 79]), '70 to 79 of a hundred: more than luck, less than ten points');
same(['improving', 70, 80], $trend([100, 70], [100, 80]), '70 to 80 of a hundred');
same(['improving', 25, 100], $trend([5, 1], [5, 1], [2, 1], [12, 12]), 'cut where the halves come out most even: 12 and 12');

echo "- a trend never mixes levels, and 0 is the level K\n";
$week = fn (int $n, int $r): array => array_combine(['2027-01-04', '2027-01-05', '2027-01-06'], array_fill(0, 3, [$n, $r]));
$up = Progress::subject([4 => $week(10, 10), 5 => ['2027-01-07' => [10, 3], '2027-01-08' => [10, 3]]]);
same([5, 'steady', 30], [$up['level'], $up['trend'], $up['now']], 'moved from level 4, all right, to level 5 with 3 of 10: not slipping');
$k = Progress::subject([0 => $week(10, 8), 1 => ['2027-01-04' => [2, 2]]]);
same([0, 'K', 'steady'], [$k['level'], $k['level_name'], $k['trend']], 'level 0 is a level like any other and is called K');
same([null, null, 'not_enough'], array_slice(array_values(Progress::subject([])), 0, 3), 'no answers, no level');

echo "- a file for a spreadsheet\n";
$cells = ['=1+1', '+1', '-1', '@SUM(A1)', "\t=1", ' =1', '"=1', "\r\n=1", '＝1', "\u{200B}=1", 'Maya R.', "D'Arcy", 'He said "hi"', 'a,b', 'Compare numbers < > ='];
$got = str_getcsv(rtrim(ExportCall::line($cells)), ',', '"', '');
same([], array_values(array_filter(array_slice($got, 0, 10), fn ($c) => $c[0] !== "'")), 'ten ways to begin a formula: each gets an apostrophe');
same(array_slice($cells, 10), array_slice($got, 10), 'ordinary names and texts come back as they were');
same("12,,3.5,\"x\"\r\n", ExportCall::line([12, null, 3.5, 'x']), 'numbers stay numbers, nothing is an empty cell');

echo "- days are the class's own\n";
$s = new School();
$s->flag('answers_upload', 'on');
$app = sync_app($s);
$teacher = $s->person('rt', 'teacher');
$class = $teacher->call('POST', '/teacher/classes', ['name' => 'Rules Room', 'grade' => 3])['json'];
$classId = $s->idOf($class);
$kid = $s->person('rkid');
move($kid, $class['code']);
$user = $s->user('rkid');
$ask = function (array $q, string $tz = 'America/Indiana/Indianapolis') use ($app, $classId): Filters {
    return Filters::read(new Call($app, new Request('GET', '/x', [], $q), [], [], new Caller('staff', 1, 1, 'teacher', 'approved'), ['id' => $classId, 'tz' => $tz], null), [], false, true);
};
$at = fn (string $utc): int => strtotime("$utc UTC") * 1000;
$days = fn (Filters $f): array => [$f->from, $f->to, $f->days()];
Clock::$fixedMs = $at('2027-01-16 04:59:59');
same(['2027-01-02', '2027-01-15', 14], $days($ask([])), 'one second before midnight in Indiana: still Friday; two weeks when nothing is asked');
same('2027-01-15', $ask([], 'America/Chicago')->today, 'and in Chicago');
Clock::$fixedMs = $at('2027-01-16 05:00:00');
same(['2027-01-16', '2027-01-15'], [$ask([])->today, $ask([], 'America/Chicago')->today], 'a second later it is Saturday in Indiana, not yet in Chicago');
Clock::$fixedMs = $at('2027-03-15 16:00:00');
same(['2027-03-08', '2027-03-14', 7], $days($ask(['from' => '2027-03-08', 'to' => '2027-03-14'])), 'the week in which the clocks go forward has seven days');
same(['2027-03-01', '2027-03-07'], $ask(['from' => '2027-03-08', 'to' => '2027-03-14'])->before(), 'and so has the one before');
same(['2027-03-15', '2027-03-15', 1], $days($ask(['from' => '2027-03-15', 'to' => '2028-01-01'])), 'a day to come is today');
same(['2026-12-16', '2026-09-01'], [($g = $ask(['game' => 'sled', 'from' => '2026-09-01']))->from, $g->asked], 'one game: as far back as single answers are kept, and the reply says what was asked');
$no = fn (array $q): string => refusal(fn () => $ask($q));
same(array_fill(0, 14, 'invalid'), array_map($no, [['from' => '2027-02-30'], ['from' => 'yesterday'], ['from' => '2027-03-16', 'to' => '2027-03-15'], ['from' => '2026-03-01'], ['subject' => 'art'],
    ['skills' => 'm9_none'], ['skills' => 'ä'], ['levels' => 'x'], ['levels' => '-1'], ['game' => 'chess'], ['students' => 'nosuchperson'], ['from' => ['x']], ['wat' => '1'],
    ['safe' => '1', 'levels' => '3']]), 'fourteen filters that are none');
same([[0, 3], ['m3_mult']], [($g = $ask(['levels' => 'K,3', 'skills' => 'm3_mult']))->levels, $g->skills], 'K and 3');
same([0], $ask(['levels' => '0'])->levels, 'K may be written 0');
Clock::$fixedMs = null;

echo "- answers that came through the sync, counted by hand\n";
$device = new Device($app, (int) $user['id'], $user['public_id']);
$noon = Clock::ms();
$ten = fn (int $n) => $noon - $n * 1000;
$r = $device->send([
    $device->answer(['ms' => 4000], $ten(90)),                                                                   // right first
    $device->answer(['ms' => 6000, 'wb' => true], $ten(80)),                                                     // right first
    $device->answer(['ok' => false, 'final_ok' => true, 'tries' => 2, 'picked' => '54', 'picked2' => '56', 'hints' => 1, 'ms' => 9000], $ten(70)),     // right second
    $device->answer(['ok' => false, 'final_ok' => false, 'tries' => 2, 'picked' => '54', 'picked2' => '63', 'ms' => 5000], $ten(60)),                  // wrong
    $device->answer(['ok' => false, 'picked' => '54', 'ms' => 6000], $ten(50)),                                  // wrong, from an older game that says nothing of a second try
    $device->answer(['rushed' => true, 'ms' => 300], $ten(40)),                                                  // rushed
    $device->answer(['no_answer' => true, 'timed_out' => true, 'ok' => false, 'tries' => 0, 'picked' => null, 'ms' => null], $ten(30)),              // not reached
    $device->answer(['ctx' => 'refresher'], $ten(20)),                                                              // practice: in no number
    $device->answer(['skill' => skill_token('m3_mult', 4), 'game' => 'cocoa'], $ten(10)),                        // the same skill at level 4
]);
same(array_fill(0, 9, 'ok'), array_map(fn ($x) => explode('+', $x)[0], Device::said($r)), 'nine answers are taken');
$path = "/teacher/classes/{$class['id']}/reports";
$sum = $teacher->call('GET', "$path/summary")['json'];
same(['questions' => 6, 'right_first' => 3, 'right_second' => 1, 'wrong' => 2, 'rushed' => 1, 'no_answer' => 1, 'first_try' => 50], array_slice($sum['totals'], 0, 7), 'the class: 6 questions, 3 + 1 + 2, one rushed, one without an answer');
same([[3, 5, 40], [4, 1, null]], array_map(fn ($l) => [$l['level'], $l['questions'], $l['first_try']], $sum['by_level']), 'by level: 2 of 5; 1 of 1 has no percentage');
same([['cocoa', 1, 1], ['sled', 5, 2]], array_map(fn ($g) => [$g['game'], $g['questions'], $g['right_first']], $sum['by_game']), 'by game');
$one = $teacher->call('GET', "$path/students/{$user['public_id']}")['json'];
same([[3, 5, 2, 1, 2, 1, 1, 30, 1, 1, 'not_enough'], [4, 1, 1, 0, 0, 0, 0, 4, 0, 0, 'not_enough']], array_map(fn ($c) => [$c['level'], $c['questions'], $c['right_first'], $c['right_second'], $c['wrong'], $c['rushed'],
    $c['no_answer'], $c['answer_s'], $c['helped'], $c['whiteboard'], $c['trend']['trend']], $one['skills']), 'the child, skill by level: also seconds, hint, whiteboard');
$sled = $teacher->call('GET', "$path/skills?game=sled")['json']['rows'];
same([[3, 5, 2, 1, 2, 1, 1, 30, 1, 1]], array_map(fn ($c) => [$c['level'], $c['questions'], $c['right_first'], $c['right_second'], $c['wrong'], $c['rushed'], $c['no_answer'], $c['answer_s'], $c['helped'],
    $c['whiteboard']], $sled), 'only the game sled, counted from the single answers: the same numbers');
$list = $teacher->call('GET', "$path/students/{$user['public_id']}/answers")['json'];
same(['right_first', 'right_first', 'no_answer', 'right_first', 'wrong', 'wrong', 'right_second', 'right_first', 'right_first'], array_column($list['answers'], 'result'), 'the single questions, newest first');
same([true, false, false, false, true], array_slice(array_column($list['answers'], 'counts'), 0, 5), 'practice, no answer and rushed are marked as not counted');
same(['54', '56', '56', ['54', '56', '63'], '7 x 8 = ?'], [($a = $list['answers'][6])['picked'], $a['second_picked'], $a['right_answer'], $a['choices'], $a['question']], 'both picks, the right answer and the question');
finish();
