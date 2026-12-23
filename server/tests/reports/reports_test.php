<?php
/* P-25: the report calls over the made-up classes of server/seed/reports.php: the numbers agree with a recount and with each
   other, nobody sees a child who is not theirs, the form for the big screen gives nothing away, and the queries use their keys.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/reports/reports_test.php [--plans]. Needs "dev.py up" and "seed". */
declare(strict_types=1);
require __DIR__ . '/helpers.php';
require __DIR__ . '/../migrations/helpers.php';

use SnowDay\Core\{Call, Caller, Request, Router};
use SnowDay\Reports\{ClassReports, Filters, Source};

$s = new School();
$hasK = report_school($s);
$r = new ReportSchool($s);
$db = $s->admin;
$from = (new DateTimeImmutable('now', new DateTimeZone(SEED_TZ)))->modify('-60 days')->format('Y-m-d');
$all = ['from' => $from];
$json = fn (string $room, string $what, array $q = []) => $r->get($room, $what, $q + $all)['json'];
$idOf = fn (string $room): int => $s->idOf(['id' => $r->rooms[$room]]);
$sum = fn (array $rows, string ...$k): array => array_map(fn ($c) => array_sum(array_column($rows, $c)), $k);
$parts = ['questions', 'right_first', 'right_second', 'wrong', 'rushed', 'no_answer'];

echo "- the seed's totals are what the server's own roll-up makes of its answers\n";
$both = [];
foreach (['before', 'after'] as $when) {
    $both[$when] = array_map(fn ($room) => $db->query('SELECT user_id, local_day, skill_key, question_grade, total, right_first, got_there, rapid_count, attempts_sum, ms_sum, ms_count, hints_sum, help_count, wb_count
        FROM daily_skill_stats WHERE class_id = ' . $idOf($room) . ' ORDER BY 1, 2, 3, 4')->fetchAll(PDO::FETCH_ASSOC), ['aurora', 'blizzard']);
    if ($when === 'before') {
        $db->beginTransaction();
        foreach (['aurora', 'blizzard'] as $room) {
            foreach ($db->query('SELECT DISTINCT local_day FROM answer_events WHERE class_id = ' . $idOf($room))->fetchAll(PDO::FETCH_COLUMN) as $day) {
                foreach (['rollup_clear_class_day', 'rollup_build_class_day'] as $q) {
                    preg_match_all('/:(\w+)/', mt_queries()[$q]['sql'], $m);
                    $v = [];
                    foreach ($m[1] as $k) {
                        $v[$k] = match (true) { str_starts_with($k, 'class_id') => $idOf($room), str_starts_with($k, 'raw_kept') => '2000-01-01', default => $day };
                    }
                    mt_run($db, $q, $v);
                }
            }
        }
    }
}
$db->rollBack();
ok(count($both['before'][0]) > 1000 && $both['before'] == $both['after'], count($both['before'][0]) + count($both['before'][1]) . ' rows, the same before and after');

echo "- one number is the same wherever it stands\n";
foreach (['aurora', 'blizzard'] as $room) {
    $total = $json($room, 'summary')['totals'];
    $want = array_map(fn ($p) => $total[$p], $parts);
    $raw = $s->row("SELECT SUM(x) q, SUM(x * correct_first) f, SUM(x * (final_correct - correct_first)) s, SUM(x * (1 - final_correct)) w, SUM(rushed * c) r, SUM(no_answer * c) n FROM
        (SELECT a.*, (a.ctx <> 'lesson') AS c, (a.ctx <> 'lesson' AND a.rushed = 0 AND a.no_answer = 0) AS x FROM answer_events a
         JOIN enrollments e ON e.user_id = a.user_id AND e.class_id = a.class_id AND e.status = 'active' WHERE a.class_id = ?) t", [$idOf($room)]);
    same(array_map('intval', array_values($raw)), $want, "$room: summary = a recount of the single answers");
    same($total['questions'], $total['right_first'] + $total['right_second'] + $total['wrong'], 'questions = right first + right second + wrong');
    $list = ['skills' => $json($room, 'skills')['rows'], 'students' => $json($room, 'students')['rows'], 'by level' => $json($room, 'summary')['by_level'], 'by subject' => $json($room, 'summary')['by_subject']];
    foreach (['all', 'student', 'subject', 'skill', 'level'] as $by) {
        $daily = $json($room, 'daily', ['by' => $by]);
        $list["daily by $by"] = array_column($daily['rows'], 'total');
        $list["daily by $by, the days"] = array_map(fn ($c) => array_combine($daily['columns'], $c), array_merge(...array_column($daily['rows'], 'cells')));
    }
    same([], array_keys(array_filter($list, fn ($rows) => $sum($rows, ...$parts) !== $want)), count($list) . ' other ways to the same six numbers');
    same($want[0], $sum($json($room, 'summary')['by_game'], 'questions')[0], 'and the questions by game');
    $one = $json($room, 'students')['rows'][3];
    $child = $json($room, "students/{$one['id']}");
    $map = array_values(array_filter($json($room, 'matrix')['rows'], fn ($x) => $x['id'] === $one['id']))[0]['cells'];
    same([$one['questions'], $one['active_days'], $one['math']['trend'], $one['ela']['level']], [$child['totals']['questions'], $child['active_days'], $child['subjects'][0]['trend'], $child['subjects'][1]['level']], 'a child: list = profile');
    $key = fn (array $c, array $m): string => "{$c['skill']}:{$c['level']}:{$c['questions']}:{$m['band']}:{$m['score']}";
    $a = array_map(fn ($c) => $key($c, $c), $map);
    $b = array_map(fn ($c) => $key($c, $c['mastery']), $child['skills']);
    sort($a);
    sort($b);
    ok($a === $b && count($a) > 3, 'a child: every cell of the map = the profile, with band and score');
    same($child['totals']['questions'], array_sum(array_column($child['days'], 'questions')), 'and its days add up');
    same(array_column($child['skills'], 'questions'), array_map(fn ($c) => array_sum(array_column($c['days'], 1)), $child['skills']), 'each skill by day adds up to its total');
}
$csv = function (array $q, string $room = 'blizzard') use ($r, $all): array {
    $got = $r->get($room, 'export.csv', $q + $all);
    $lines = array_map(fn ($l) => str_getcsv($l, ',', '"', ''), explode("\r\n", rtrim(substr($got['text'], 3))));
    $head = array_shift($lines);
    return ['r' => $got, 'head' => $head, 'rows' => array_map(fn ($l) => array_combine($head, $l), $lines)];
};
foreach ([[], ['subject' => 'math']] as $q) {
    $b = $json('blizzard', 'summary', $q + ['from' => $s->row('SELECT DATE_SUB(MAX(local_day), INTERVAL 6 DAY) d FROM daily_student_stats')['d']])['before'];
    $then = $json('blizzard', 'summary', $q + ['from' => $b['from'], 'to' => $b['to']]);
    same([$then['students_active'], $then['totals']['questions']], [$b['students_active'], $b['questions']], 'the time before = the same days asked for by themselves, students too');
}
report_forget_limits($s);
$total = $json('blizzard', 'summary')['totals'];
foreach (['students', 'student_skills', 'student_days', 'class_skills', 'class_days'] as $kind) {
    $file = $csv(['kind' => $kind]);
    same([$total['questions'], $total['right_first'], $total['right_second'], $total['wrong'], $total['no_answer']], $sum($file['rows'], 'Questions', 'Right first try', 'Right second try', 'Wrong', 'No answer'),
        "the file \"$kind\" (" . count($file['rows']) . ' lines) adds up to the same');
}
same(['text/csv; charset=utf-8', "\u{FEFF}"], [$file['r']['headers']['content-type'], substr($file['r']['text'], 0, 3)], 'it is a CSV file in UTF-8, marked for Excel');
ok(preg_match('/^attachment; filename="snow-day-class-days-[\d-]+-to-[\d-]+\.csv"$/', $file['r']['headers']['content-disposition']) === 1, 'its name holds no class and no child');
same('report.exported', $s->row("SELECT action FROM audit_log WHERE class_id = ? ORDER BY id DESC LIMIT 1", [$idOf('blizzard')])['action'], 'and the log says that it was taken');

echo "- every reply has the shape of its example in contract.json\n";
/** Where the two differ: a key more or less, another kind of value. null fits everything. */
$differ = function (mixed $want, mixed $got, string $at = '') use (&$differ): array {
    if ($want === null || $got === null) {
        return [];
    }
    if (is_array($want) && is_array($got)) {
        if ($want === [] || $got === []) {
            return [];
        }
        if (array_is_list($want)) {
            // A list of one kind of thing is compared with its first; a day's cell place by place.
            return is_scalar($want[0]) || !array_is_list($got) ? (array_is_list($got) ? [] : ["$at: a list"]) : $differ($want[0], $got[0], "$at.0");
        }
        $keys = array_merge(array_diff(array_keys($want), array_keys($got)), array_diff(array_keys($got), array_keys($want)));
        return array_merge(array_map(fn ($k) => "$at.$k", $keys), ...array_values(array_map(fn ($k) => $differ($want[$k], $got[$k] ?? null, "$at.$k"), array_keys($want))));
    }
    $kind = fn (mixed $v): string => is_int($v) || is_float($v) ? 'number' : gettype($v);
    return $kind($want) === $kind($got) ? [] : [$at];
};
foreach (json_decode((string) file_get_contents(__DIR__ . '/../contract.json'), true, 64, JSON_THROW_ON_ERROR)['reports'] as $example) {
    $got = $r->teacher->call('GET', str_replace(['{cid}', '{sid}'], [$r->rooms['blizzard'], $r->kid(26)['public_id']], $example['path']));
    same([200, []], [$got['status'], $differ($example['reply'], $got['json'])], $example['name']);
}

echo "- the filters\n";
$bands = function (array $q) use ($r): array {
    $out = [];
    foreach ($r->get('blizzard', 'matrix', $q)['json']['rows'] as $x) {
        foreach (array_filter($x['cells'], fn ($c) => $c['band'] !== 'none') as $c) {      // none: only rushed or skipped in the range
            $out["{$x['id']}:{$c['skill']}:{$c['level']}"] = [$c['band'], $c['score'], $c['answers'], $c['last_day']];
        }
    }
    ksort($out);
    return $out;
};
$year = $bands(['from' => (new DateTimeImmutable('now', new DateTimeZone(SEED_TZ)))->modify('-360 days')->format('Y-m-d')]);
ok(count($year) > 300 && $year === $bands([]) && $year === $bands($all), 'mastery stands on the last day: the same for two weeks, two months and a year');
$math = $json('blizzard', 'summary', ['subject' => 'math'])['totals']['questions'];
$ela = $json('blizzard', 'summary', ['subject' => 'ela'])['totals']['questions'];
same($total['questions'], $math + $ela, 'math + ELA = all');
$fifth = $json('blizzard', 'summary', ['levels' => '5'])['totals']['questions'];
same($total['questions'], $fifth + $json('blizzard', 'summary', ['levels' => '0,1,2,3,4'])['totals']['questions'], 'level 5 + the others = all');
$games = array_column($json('blizzard', 'options')['games'], 'game');
same($total['questions'], array_sum(array_map(fn ($g) => $json('blizzard', 'summary', ['game' => $g])['totals']['questions'], $games)), 'all games, one after the other = all');
$two = array_slice(array_column($json('blizzard', 'students')['rows'], 'id'), 0, 2);
same($two, array_column($json('blizzard', 'students', ['students' => implode(',', $two)])['rows'], 'id'), 'two children');
same(['m5_mult'], array_values(array_unique(array_column($json('blizzard', 'skills', ['skills' => 'm5_mult'])['rows'], 'skill'))), 'one skill');
same([null, null], [($g = $json('blizzard', 'skills', ['game' => 'sled'])['rows'][0])['bands'], $g['trend']], 'one game: no mastery and no trend');
same([422, 'invalid'], brief($r->get('blizzard', 'matrix', ['game' => 'sled'])), 'and no map');
$pages = [];
for ($at = 0; $at !== null;) {
    $page = $json('blizzard', 'matrix', ['limit' => 10, 'offset' => $at]);
    array_push($pages, ...array_column($page['rows'], 'id'));
    $at = $page['next'];
}
same(array_column($json('blizzard', 'matrix')['rows'], 'id'), $pages, 'three pages of the map = the map');
$kid = $r->kid(26);
$seen = [];
for ($next = ''; $next !== null;) {
    $page = $json('blizzard', "students/{$kid['public_id']}/answers", ['limit' => 100, 'after' => $next]);
    array_push($seen, ...array_column($page['answers'], 'at'));
    $next = $page['next'];
}
$sorted = $seen;
rsort($sorted);
same([(int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ?', [$kid['id']])['n'], true], [count($seen), $sorted === $seen], 'every single answer once, newest first, page by page');

echo "- the children to look at\n";
$row = fn (string $room, int $n): array => array_values(array_filter($json($room, 'students')['rows'], fn ($x) => $x['id'] === $r->kid($n)['public_id']))[0];
same([5, 2, 'improving'], [$row('blizzard', 26)['math']['level'], $row('blizzard', 26)['ela']['level'], $row('blizzard', 26)['ela']['trend']], 'a fifth grader on grade 2 ELA, improving');
same(['slipping', 'steady'], [$row('blizzard', 27)['math']['trend'], $row('blizzard', 27)['ela']['trend']], 'one who is slipping in math only');
$barely = $row('aurora', 2);
ok($barely['questions'] <= 6 && $barely['math']['trend'] === 'not_enough' && array_sum(array_slice($barely['bands'], 1)) === 0, 'one who has barely played: no band, no trend');
$moved = array_values(array_filter($json('blizzard', 'students/' . $r->kid(29)['public_id'])['subjects'], fn ($x) => $x['subject'] === 'math'))[0];
same([[4, 5], 5], [array_column($moved['levels'], 'level'), $moved['level']], 'one who moved up a level: both, in order');
ok($moved['trend'] !== 'slipping', 'and is not called slipping for it');
$small = $row('aurora', 1);
same($hasK ? [0, 'K'] : [1, '1'], [$small['ela']['level'], $small['ela']['level_name']], $hasK ? 'one on the level K' : 'the child for the level K is on 1: this database has no K yet');
if ($hasK) {
    same('K', $csv(['kind' => 'student_skills', 'levels' => 'K'], 'aurora')['rows'][0]['Question level'], 'K in the file too');
    same([0], array_values(array_unique(array_column($json('aurora', 'skills', ['levels' => 'K'])['rows'], 'level'))), 'and as a filter');
}

echo "- the class at that moment\n";
$birch = $r->kid(28);
$here = (int) $s->row('SELECT SUM(total) AS n FROM daily_skill_stats WHERE user_id = ? AND class_id = ?', [$birch['id'], $idOf('blizzard')])['n'];
$there = (int) $s->row('SELECT SUM(total) AS n FROM daily_skill_stats WHERE user_id = ? AND class_id = ?', [$birch['id'], $idOf('aurora')])['n'];
$new = $json('blizzard', "students/{$birch['public_id']}");
ok($here > 50 && $there > 50, "the child who moved has $there questions there and $here here");
same([$here, $here], [$new['totals']['questions'], array_sum(array_map(fn ($c) => $c['mastery']['answers'], $new['skills']))], 'the new class sees only its own, mastery included');
$since = substr($s->row('SELECT joined_at FROM enrollments WHERE user_id = ? AND class_id = ?', [$birch['id'], $idOf('blizzard')])['joined_at'], 0, 10);
$answers = $json('blizzard', "students/{$birch['public_id']}/answers", ['limit' => 100]);
ok(min(array_column($answers['answers'], 'day')) >= $since && $answers['next'] === null || count($answers['answers']) === 100, 'and of the single questions too');
$last = (int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ? AND class_id = ?', [$birch['id'], $idOf('aurora')])['n'];
for ($n = 0, $next = ''; $next !== null; $next = $page['next']) {
    $page = $json('blizzard', "students/{$birch['public_id']}/answers", ['limit' => 100, 'after' => $next]);
    $n += count($page['answers']);
}
same((int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ?', [$birch['id']])['n'] - $last, $n, 'to the last page');
same([409, 'not_in_class'], brief($r->get('aurora', "students/{$birch['public_id']}")), 'the old class: not in it now');
same([409, 'not_in_class'], brief($r->get('aurora', "students/{$birch['public_id']}/answers")), 'nor the single questions');
$names = '';
foreach (['options', 'summary', 'daily?by=student', 'students', 'matrix', 'export.csv?kind=students', 'export.csv?kind=student_days', 'export.csv?kind=student_skills'] as $what) {
    $names .= $r->teacher->call('GET', "/teacher/classes/{$r->rooms['aurora']}/reports/$what" . (str_contains($what, '?') ? '&' : '?') . "from=$from")['text'];
}
same([0, 0, 0], [substr_count($names, $birch['public_id']), substr_count($names, 'Zinnia'), substr_count($names, $r->kid(51)['public_id'])], 'and in no list or file of the old class, like the one who left altogether');

echo "- attacks\n";
report_forget_limits($s);
$calls = ['options', 'summary', 'daily', 'daily?by=student', 'skills', 'students', 'matrix', "students/{$kid['public_id']}", "students/{$kid['public_id']}/answers", 'export.csv?kind=students'];
$try = fn (Browser $b, string $class, ?array $what = null): array => array_values(array_unique(array_map(fn ($c) => implode(' ', brief($b->call('GET', "/teacher/classes/$class/reports/$c"))), $what ?? $calls)));
$stranger = $s->person('rx', 'teacher');
$parent = $s->person('rpar', 'parent');
$waiting = $s->person('rwait', 'teacher', ['approval' => 'pending']);
$owner = $s->person('rown', 'owner');
$pupil = $s->signIn('seed-report-026');
$b = $r->rooms['blizzard'];
same(['404 not_found'], $try($stranger, $b), 'another teacher: ' . count($calls) . ' calls, all "not found"');
same(['404 not_found'], $try($parent, $b), 'a parent');
same(['404 not_found'], $try($owner, $b), 'the owner, who is not on its staff');
same(['403 forbidden'], $try($waiting, $b), 'a teacher who waits for approval');
same(['403 forbidden'], $try($pupil, $b), 'a student of the class, about the own class');
same(['401 not_signed_in'], $try(new Browser($s->sites[0] . '/api/v1'), $b), 'nobody');
same(['404 not_found'], $try($r->teacher, 'nosuchclass1'), 'a class that never was: the same words');
$mine = $stranger->call('POST', '/teacher/classes', ['name' => 'Other Room', 'grade' => 5])['json'];
$sid = $kid['public_id'];
same(['404 not_found'], $try($stranger, $mine['id'], ["students/$sid", "students/$sid/answers", 'students/nosuchperson']), 'the own class with a child of another: as if there were no such child');
$say = fn (string $id) => $stranger->call('GET', "/teacher/classes/{$mine['id']}/reports/summary?students=$id");
same([[422, 'invalid'], $say('nosuchperson')['json']], [brief($say($sid)), $say($sid)['json']], 'the filter "students" with that child: the same answer as for one who never was');
same([422, 'invalid'], brief($r->get('blizzard', 'summary', ['students' => "$sid," . $r->kid(2)['public_id']])), 'nor one of the same teacher\'s other class');
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'viewer', UTC_TIMESTAMP())", [$idOf('blizzard'), $s->user('rx')['id']]);
same(['200 '], $try($stranger, $b), 'on its staff as a viewer: may look');
same(['404 not_found'], $try($stranger, $r->rooms['aurora']), 'at this class only');
$home = $parent->call('POST', '/teacher/classes', ['name' => 'Home Room', 'grade' => 2])['json'];
same([200, 0], [($h = $parent->call('GET', "/teacher/classes/{$home['id']}/reports/summary"))['status'], $h['json']['totals']['questions']], 'a parent with a class of their own: a report with nothing in it');
$stranger->call('POST', "/teacher/classes/{$mine['id']}/archive", []);
same(['409 class_archived'], $try($stranger, $mine['id'], array_diff($calls, ["students/$sid", "students/$sid/answers"])), 'an archived class: restore it first');
$path = "/teacher/classes/$b/reports/students/";
same([[404, 'not_found'], [404, 'not_found'], [422, 'invalid'], [422, 'invalid']], array_map(fn ($p) => brief($r->teacher->call('GET', $path . $p)), ["$sid'%20OR%201=1", '%C3%84', "$sid/answers?after=x'", "$sid?students=$sid"]), 'odd ids and pages');
same([422, 'invalid'], brief($r->teacher->call('GET', "/teacher/classes/$b/reports/daily?by[]=x")), 'a list where a word belongs');
$text = $r->get('blizzard', 'students', $all)['text'] . $r->get('blizzard', 'export.csv', ['kind' => 'students'] + $all)['text'] . $r->get('blizzard', "students/$sid", $all)['text'];
same([0, 0], [substr_count($text, '@'), substr_count($text, 'seed-report')], 'no address and no Google number in any of it (D32)');
$s->run("UPDATE users SET display_name = '=HYPERLINK(1)' WHERE id = ?", [$kid['id']]);
same("'=HYPERLINK(1)", array_values(array_filter(array_column($csv(['kind' => 'students'])['rows'], 'Student'), fn ($n) => str_contains($n, 'HYPER')))[0] ?? '', 'a name that is a formula is plain text in the file');
$s->run("UPDATE users SET display_name = 'Acorn S.' WHERE id = ?", [$kid['id']]);
report_forget_limits($s);
$teacherId = $s->row("SELECT id FROM users WHERE google_sub = 'seed-report-teacher'")['id'];
$minute = intdiv(time(), 60) * 60;
foreach ([$minute, $minute + 60] as $start) {            // this minute and the next, in case it ends right here
    $s->run('INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 89)', ["report:60:u$teacherId", $start]);
}
same([200, 429], [$r->get('blizzard', 'options')['status'], $r->get('blizzard', 'options')['status']], 'the 90th report in a minute is given, the next is "slow down"');
report_forget_limits($s);

echo "- the form for the big screen\n";
foreach (['summary', 'daily?by=all', 'daily?by=skill', 'daily?by=subject', 'daily?by=game', 'skills', 'export.csv?kind=class_skills', 'export.csv?kind=class_days'] as $what) {
    $got = $r->teacher->call('GET', "/teacher/classes/$b/reports/$what" . (str_contains($what, '?') ? '&' : '?') . "safe=1&from=$from");
    $found = array_filter(array_merge(array_column($r->teacher->call('GET', "/teacher/classes/$b/students")['json']['students'], 'display_name'), array_column($s->admin->query(
        "SELECT public_id FROM users WHERE google_sub LIKE 'seed-report-%'")->fetchAll(PDO::FETCH_ASSOC), 'public_id')), fn ($x) => str_contains($got['text'], $x));
    // "levels" is the empty filter that every reply repeats.
    $level = preg_match('/"level"|level_name|standard_code|Question level|Standard|\d\.(NS|CA|RF|RC|G|M|W|DA)\.\d/', $got['text']);
    ok($got['status'] === 200 && !$found && !$level, "$what: no child, no question level, no standard", [$got['status'], $found, $level]);
}
$safe = $json('blizzard', 'skills', ['safe' => '1']);
ok($safe['withheld'] > 0 && min(array_column($safe['rows'], 'students')) >= 5, "skills of fewer than five children are left out ({$safe['withheld']}), and the reply says how many");
same([null, true], [($x = $json('blizzard', 'summary', ['safe' => '1']))['by_level'], $x['filters']['safe']], 'no line by level');
same(array_fill(0, 8, 422), array_map(fn ($what) => $r->teacher->call('GET', "/teacher/classes/$b/reports/$what" . (str_contains($what, '?') ? '&' : '?') . 'safe=1')['status'],
    ['students', 'matrix', "students/$sid", 'daily?by=student', 'daily?by=level', 'skills?levels=2', "summary?students=$sid", 'export.csv?kind=students']), 'whatever is about one child or a level has no such form');

echo "- the queries use their keys\n";
$app = sync_app($s);
$make = fn (array $q): Filters => Filters::read(new Call($app, new Request('GET', '/x', [], $q + ['from' => (new DateTimeImmutable('now', new DateTimeZone(SEED_TZ)))->modify('-89 days')->format('Y-m-d')]), [], [],
    new Caller('staff', 1, 1, 'teacher', 'approved'), ['id' => $idOf('blizzard'), 'tz' => SEED_TZ], null));
$f = $make([]);
$sled = $make(['game' => 'sled']);
$kids = array_keys($f->students);
$db->query('ANALYZE TABLE answer_events, daily_skill_stats, daily_student_stats, daily_game_stats')->fetchAll();
$heavy = [
    'every total of 90 days (map, skills, students, daily, summary)' => [Source::totalsSql($f), [...$kids, $f->from, $f->to, $f->classId], 'daily_skill_stats', ['PRIMARY']],
    'days of the children' => [Source::studentDaysSql($f), [...$kids, $f->from, $f->to, $f->classId], 'daily_student_stats', ['PRIMARY', 'ix_dst_class']],
    'games of the children' => [Source::gameTotalsSql($f), [...$kids, $f->from, $f->to, $f->classId], 'daily_game_stats', ['PRIMARY', 'ix_dgs_class']],
    'questions without an answer' => [Source::missedSql($f), [$f->classId, $f->from, $f->to, ...$kids], 'a', ['ix_ans_missed']],
    'one game' => [Source::gameSql($sled), [$f->classId, 'sled', $sled->from, $sled->to, ...$kids], 'a', ['ix_ans_class_game']],
    'single answers of a child' => [Source::answersSql($f, false), [(int) $kid['id'], $f->classId, $f->from, $f->to, 51], 'a', ['uq_ans_eid']],
];
foreach ($heavy as $name => [$sql, $values, $table, $keys]) {
    $st = $db->prepare("EXPLAIN $sql");
    $st->execute($values);
    $plan = $st->fetchAll(PDO::FETCH_ASSOC);
    $first = array_values(array_filter($plan, fn ($p) => $p['table'] === $table))[0];
    ok(in_array($first['key'], $keys, true) && !in_array($first['type'], ['ALL', 'index'], true), "$name: {$first['key']}, {$first['type']}, about {$first['rows']} rows", $first);
    if (in_array('--plans', $argv, true)) {
        foreach ($plan as $p) {
            printf("        %-20s %-7s key=%-18s rows=%-6s %s\n", $p['table'], $p['type'], $p['key'] ?? '-', $p['rows'] ?? '-', $p['Extra'] ?? '');
        }
    }
}
$slow = [];
foreach (['summary', 'daily?by=skill', 'daily?by=student', 'skills', 'students', 'matrix', "students/$sid"] as $what) {
    $t = hrtime(true);
    $r->teacher->call('GET', "/teacher/classes/$b/reports/$what" . (str_contains($what, '?') ? '&' : '?') . "from={$f->from}");
    $slow[$what] = intdiv(hrtime(true) - $t, 1_000_000);
}
// Far above what they take (30 to 60 ms), because the computer of a test may be busy.
ok(max($slow) < 1500, 'the reports of 25 children over 90 days, in ms: ' . json_encode($slow), $slow);
finish();
