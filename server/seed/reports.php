<?php
/* Two more made-up classes with eight weeks of play, so the report pages have something real to draw (P-25). They are added to
   what is there and touch nothing else: python3 server/dev.py seed-reports, or the report tests.
     Aurora Room, grade 3 and Blizzard Room, grade 5, both of seed-report-teacher; 25 children each, seed-report-001 to -050.
     Beside them seed-report-051, who was in Aurora Room for four weeks and is in no class now.
   The children to look at:
     -001 Acorn     Aurora    ELA on the level K, math on 1
     -002 Badger    Aurora    has barely played: six questions on two days
     -003 Birch     Aurora    has two answers at the edge of a day, ten minutes before and ten after midnight in the class
     -026 Acorn     Blizzard  a fifth grader on grade 2 ELA, far below and clearly improving
     -027 Badger    Blizzard  slipping in math since four weeks ago
     -028 Birch     Blizzard  came from Aurora Room four weeks ago: Blizzard's teacher page must not know what was before
     -029 Bramble   Blizzard  moved up from grade 4 to grade 5 math two weeks ago
   The totals are added up here from the answers by the rule of SCHEMA.md ("Totals"); tests/reports checks that they agree with
   the server's own rollup_build_class_day. The same date and seed always give the same rows. */
declare(strict_types=1);

require_once __DIR__ . '/school.php';
require_once __DIR__ . '/../src/autoload.php';

use SnowDay\Settings\SkillList;
use SnowDay\Sync\{Clock, Mastery};

const SEED_REPORT_LIKE = 'seed-report-%';
const SEED_REPORT_WEEKS = 8;

/** Takes the two classes out again, in the order the class guard asks for. */
function seed_reports_remove(PDO $pdo): void
{
    $of = "SELECT c.id FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE '" . SEED_REPORT_LIKE . "'";
    $ids = $pdo->query($of)->fetchAll(PDO::FETCH_COLUMN);
    // The children first: their answers and totals go with them.
    $pdo->exec("DELETE FROM users WHERE google_sub LIKE '" . SEED_REPORT_LIKE . "' AND role = 'student'");
    foreach ($ids as $id) {
        foreach (['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats', 'classes'] as $table) {
            $pdo->exec("DELETE FROM $table WHERE " . ($table === 'classes' ? 'id' : 'class_id') . ' = ' . (int) $id);
        }
    }
    $pdo->exec("DELETE FROM users WHERE google_sub LIKE '" . SEED_REPORT_LIKE . "'");
}

/** @return array{answers:int, k:bool} k: this database has the question level K (0009_k_level.sql) and the game its questions */
function seed_reports(PDO $pdo, DateTimeImmutable $now, int $seed = 1225): array
{
    $rnd = new Random\Randomizer(new Random\Engine\Mt19937($seed + 51));          // not the numbers of school.php, or the ids would be the same
    $tz = new DateTimeZone(SEED_TZ);
    $now = $now->setTimezone($tz);
    $today = $now->setTime(0, 0);
    $sql = fn (DateTimeImmutable $t): string => $t->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    $chance = fn (float $p): bool => $rnd->getInt(1, 1000) <= $p * 1000;
    $pick = fn (array $of): mixed => $of[$rnd->getInt(0, count($of) - 1)];
    $letters = function (string $from, int $n) use ($rnd): string {
        for ($out = ''; strlen($out) < $n;) {
            $out .= $from[$rnd->getInt(0, strlen($from) - 1)];
        }
        return $out;
    };
    $uuid = function (DateTimeImmutable $t) use ($rnd): string {
        $b = substr(pack('J', (int) $t->format('Uv')), 2) . $rnd->getBytes(10);
        $b[6] = chr(ord($b[6]) & 0x0f | 0x70);
        $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
        return $b;
    };
    $insert = function (string $table, array $rows) use ($pdo): void {
        foreach (array_chunk($rows, 400) as $chunk) {
            $columns = array_keys($chunk[0]);
            $pdo->prepare("INSERT INTO $table (" . implode(', ', $columns) . ') VALUES ' . implode(', ', array_fill(0, count($chunk), '(' . implode(', ', array_fill(0, count($columns), '?')) . ')')))
                ->execute(array_merge(...array_map('array_values', $chunk)));
        }
    };

    $pdo->beginTransaction();
    try {
        seed_reports_remove($pdo);

        // The skills, as SkillList::keys() adds them on a site that has none yet.
        $have = array_flip($pdo->query('SELECT skill_id FROM skills')->fetchAll(PDO::FETCH_COLUMN));
        foreach (SkillList::all() as $id => $s) {
            isset($have[$id]) || $insert('skills', [['skill_id' => $id, 'subject' => $s['subject'], 'name' => $s['name'], 'strand' => $s['strand'],
                'grade_lo' => min(array_keys($s['codes'])), 'grade_hi' => max(array_keys($s['codes']))]]);
        }
        $keyOf = $pdo->query('SELECT skill_id, skill_key FROM skills')->fetchAll(PDO::FETCH_KEY_PAIR);
        $pool = [];
        foreach (SkillList::all() as $id => $s) {
            foreach (array_keys($s['codes']) as $level) {
                $pool[$s['subject']][$level][] = $id;
            }
        }

        $first = $today->modify('-' . (SEED_REPORT_WEEKS * 7) . ' days');
        $person = function (string $sub, string $role, string $name, ?string $email) use ($pdo, $insert, $letters, $sql, $first): int {
            $staff = $role !== 'student';
            $insert('users', [['public_id' => $letters('abcdefghijkmnpqrstuvwxyz23456789', 12), 'google_sub' => $sub, 'email' => $email, 'role' => $role,
                'role_source' => $staff ? 'owner' : 'domain', 'approval' => $staff ? 'approved' : 'none', 'display_name' => $name, 'created_at' => $sql($first)]]);
            return (int) $pdo->lastInsertId();
        };
        $teacher = $person('seed-report-teacher', 'teacher', 'Teacher R.', 'reports@school.example');
        $insert('staff_tour', [['user_id' => $teacher, 'chapter' => 'offered', 'seen_at' => $sql($first)]]);       // as in school.php: the guided tour does not open by itself
        $rooms = [];
        foreach ([['Aurora Room', 3], ['Blizzard Room', 5]] as [$name, $grade]) {
            $insert('classes', [['public_id' => $letters('abcdefghijkmnpqrstuvwxyz23456789', 12), 'owner_user_id' => $teacher, 'name' => $name, 'grade' => $grade,
                'join_code' => $letters(SEED_CODE_CHARS, 6), 'domain_lock' => 'any', 'tz' => SEED_TZ, 'school_year' => (int) $today->format('Y') - ((int) $today->format('n') < 7 ? 1 : 0),
                'created_at' => $sql($first), 'updated_at' => $sql($first)]]);
            $id = (int) $pdo->lastInsertId();
            $insert('class_staff', [['class_id' => $id, 'user_id' => $teacher, 'staff_role' => 'owner', 'added_by' => $teacher, 'added_at' => $sql($first)]]);
            $insert('class_settings', [['class_id' => $id, 'appearance_grade' => $grade, 'q_grade_math' => $grade, 'q_grade_ela' => $grade, 'game_json' => '{}',
                'updated_by' => $teacher, 'updated_at' => $sql($first)]]);
            $rooms[] = ['id' => $id, 'grade' => $grade];
        }

        // Is there a level K here? Asked of the table itself, whose check knows.
        $k = isset($pool['ela'][0]);
        if ($k) {
            $pdo->exec('SAVEPOINT k');
            try {
                $pdo->exec("INSERT INTO student_settings (class_id, user_id, q_grade_ela, updated_at) VALUES ({$rooms[0]['id']}, $teacher, 0, '{$sql($now)}')");
            } catch (PDOException) {
                $k = false;
            }
            $pdo->exec('ROLLBACK TO SAVEPOINT k');
        }

        $days = [];
        for ($d = $first; $d < $today; $d = $d->modify('+1 day')) {
            (int) $d->format('N') <= 5 && $days[] = $d;
        }
        $half = $days[intdiv(count($days), 2)];
        $lately = $days[count($days) - 10];
        $games = array_column(json_decode((string) file_get_contents(__DIR__ . '/../catalog.json'), true, 32, JSON_THROW_ON_ERROR)['games'], 'id');

        $answers = $details = $sessions = [];
        for ($n = 1; $n <= 51; $n++) {
            $room = $n <= 25 || $n === 51 ? 0 : 1;
            $grade = $rooms[$room]['grade'];
            $name = $n === 51 ? 'Zinnia Q.' : SEED_NAMES[($n - 1) % 25] . ' ' . ($room ? 'S.' : 'R.');
            $user = $person(sprintf('seed-report-%03d', $n), 'student', $name, null);
            // Level and chance of a right first try, by subject and by how far the eight weeks have gone (0 to 1).
            $good = ['math' => $rnd->getInt(50, 92) / 100, 'ela' => $rnd->getInt(50, 92) / 100];
            $drift = ['math' => $rnd->getInt(-4, 10) / 100, 'ela' => $rnd->getInt(-4, 10) / 100];
            $level = fn (string $subject, DateTimeImmutable $day): int => $grade;
            $right = fn (string $subject, float $part): float => $good[$subject] + $drift[$subject] * $part;
            $own = [];
            $comes = 0.88;
            match ($n) {
                1 => [$level = fn ($s) => $s === 'math' ? 1 : ($k ? 0 : 1), $right = fn ($s, $p) => 0.6 + 0.2 * $p, $own = ['q_grade_math' => 1, 'q_grade_ela' => $k ? 0 : 1]],
                2 => $comes = 0.0,
                26 => [$level = fn ($s) => $s === 'math' ? 5 : 2, $right = fn ($s, $p) => $s === 'math' ? 0.66 : 0.32 + 0.56 * $p, $own = ['q_grade_ela' => 2]],
                27 => $right = fn ($s, $p) => $s === 'math' ? 0.9 - 0.55 * max(0.0, 2 * $p - 0.8) : 0.8,
                29 => [$level = fn ($s, $day) => $s === 'math' && $day < $lately ? 4 : 5, $right = fn ($s, $p) => $s === 'math' && $p > 0.7 ? 0.6 : 0.88],
                default => null,
            };
            foreach ($rooms as $r => $c) {
                // Birch was in Aurora Room for the first half; number 51 left it then and is in no class.
                $here = $r === $room;
                if ($here || ($n === 28 && $r === 0)) {
                    $gone = !$here || $n === 51;
                    $insert('enrollments', [['class_id' => $c['id'], 'user_id' => $user, 'status' => $gone ? 'left' : 'active', 'joined_at' => $sql($here && $n === 28 ? $half : $first),
                        'ended_at' => $gone ? $sql($half) : null, 'end_reason' => $gone ? 'moved' : null]]);
                }
            }
            $n === 3 && $edge = $user;
            $insert('wallets', [['user_id' => $user, 'balance' => 0, 'updated_at' => $sql($now)]]);
            $own && $insert('student_settings', [['class_id' => $rooms[$room]['id'], 'user_id' => $user, ...$own, 'updated_by' => $teacher, 'updated_at' => $sql($first)]]);

            // A child practises the same few skills for some weeks, then the next few, as a class does.
            $focus = [];
            foreach ($days as $i => $day) {
                $part = $i / max(1, count($days) - 1);
                $plays = $n === 2 ? (int) in_array($i, [4, 23], true) : ($chance($comes) ? $rnd->getInt(1, 3) : 0);
                if ($n === 51 && $day >= $half) {
                    break;
                }
                $class = $n === 28 && $day < $half ? $rooms[0]['id'] : $rooms[$room]['id'];
                for ($g = 0; $g < $plays; $g++) {
                    $at = $day->setTime(9 + 2 * $g, $rnd->getInt(0, 40));
                    $sid = $uuid($at);
                    $game = $pick($games);
                    $t = $at;
                    $ok1 = 0;
                    $total = $n === 2 ? 3 : $rnd->getInt(4, 8);
                    for ($q = 0; $q < $total; $q++) {
                        $subject = $chance(0.5) ? 'math' : 'ela';
                        $l = $level($subject, $day);
                        $list = $pool[$subject][$l];
                        $skill = $list[($rnd->getInt(0, 3) + 2 * intdiv($i, 10)) % count($list)];
                        $none = $chance(0.03);
                        $rushed = !$none && $chance($n % 9 === 0 ? 0.2 : 0.02);
                        $ok = !$none && $chance($rushed ? 0.3 : $right($subject, $part));
                        $second = !$none && !$ok && $chance(0.55);
                        $ms = $none ? null : ($rushed ? $rnd->getInt(300, 700) : $rnd->getInt(2500, 24000));
                        $t = $t->modify('+' . ($rnd->getInt(15, 40) + intdiv($ms ?? 30000, 1000)) . ' seconds');
                        $eid = $uuid($t);
                        [$text, $choices, $answer] = seed_report_question(SkillList::all()[$skill]['name'], $subject, max(1, $l), $rnd);
                        $wrong = array_values(array_diff($choices, [$answer]));
                        $ok1 += (int) ($ok && !$rushed);
                        $answers[] = ['user_id' => $user, 'eid' => $eid, 'class_id' => $class, 'occurred_at' => $sql($t), 'local_day' => $day->format('Y-m-d'), 'skill_key' => $keyOf[$skill],
                            'standard_code' => SkillList::all()[$skill]['codes'][$l], 'subject' => $subject, 'question_grade' => $l, 'correct_first' => (int) $ok,
                            'final_correct' => (int) ($ok || $second), 'attempts' => $none ? 0 : ($ok ? 1 : 2), 'timed_out' => (int) $none, 'rushed' => (int) $rushed, 'no_answer' => (int) $none,
                            'response_ms' => $ms, 'hints_used' => (int) (!$none && !$ok && $chance(0.7)), 'whiteboard' => (int) ($subject === 'math' && $chance(0.25)),
                            'picked' => $none ? null : ($ok ? $answer : $wrong[0]), 'second_picked' => $none || $ok ? null : ($second ? $answer : $wrong[1]),
                            'game_id' => $game, 'ctx' => $chance(0.03) ? 'lesson' : 'break', 'client_sid' => $sid, 'received_at' => $sql($t->modify('+5 seconds'))];
                        $details[$eid] = [$text, json_encode($choices), $answer];
                    }
                    $sessions[] = ['user_id' => $user, 'class_id' => $class, 'client_sid' => $sid, 'game_id' => $game, 'started_at' => $sql($at), 'local_day' => $day->format('Y-m-d'),
                        'duration_s' => $t->getTimestamp() - $at->getTimestamp(), 'right_first' => $ok1, 'total_q' => $total, 'coins' => 10 + 2 * $ok1];
                }
            }
        }
        // Two answers at the edge of a school day: ten minutes before midnight in the class, when it is tomorrow already in UTC, and ten
        // minutes after. Their day comes from the server's own clock rule, not from here. All dice are thrown by now: nothing else moves.
        // It is the last Friday and the Saturday after it, on which nobody else plays: also a day with one child alone.
        $friday = array_values(array_filter($days, fn ($d) => $d->format('N') === '5' && $d->modify('+1 day') < $today));
        $friday = $friday[count($friday) - 1];
        foreach (['23:50' => $friday, '00:10' => $friday->modify('+1 day')] as $time => $day) {
            $at = new DateTimeImmutable($day->format('Y-m-d') . " $time", $tz);
            $id = 'm3_mult';
            $eid = $uuid($at);
            $answers[] = ['user_id' => $edge, 'eid' => $eid, 'class_id' => $rooms[0]['id'], 'occurred_at' => $sql($at), 'local_day' => Clock::day($at->getTimestamp() * 1000, SEED_TZ), 'skill_key' => $keyOf[$id],
                'standard_code' => SkillList::all()[$id]['codes'][3], 'subject' => 'math', 'question_grade' => 3, 'correct_first' => 1, 'final_correct' => 1, 'attempts' => 1, 'timed_out' => 0,
                'rushed' => 0, 'no_answer' => 0, 'response_ms' => 4000, 'hints_used' => 0, 'whiteboard' => 0, 'picked' => '12', 'second_picked' => null, 'game_id' => 'sled', 'ctx' => 'break',
                'client_sid' => $uuid($at), 'received_at' => $sql($at->modify('+5 seconds'))];
            $details[$eid] = ["Midnight $time: 3 x 4 = ?", '["7","12","34"]', '12'];
        }
        $insert('answer_events', $answers);
        $insert('game_sessions', $sessions);
        foreach (array_chunk(array_keys($details), 400) as $eids) {
            $st = $pdo->prepare('SELECT id, eid FROM answer_events WHERE eid IN (' . implode(', ', array_fill(0, count($eids), '?')) . ')');
            $st->execute($eids);
            $insert('answer_details', array_map(fn ($r) => ['answer_id' => $r['id'], 'question_text' => $details[$r['eid']][0], 'choices' => $details[$r['eid']][1],
                'right_answer' => $details[$r['eid']][2]], $st->fetchAll(PDO::FETCH_ASSOC)));
        }
        foreach (seed_report_totals($answers, $sessions, $sql($now)) as $table => $rows) {
            $insert($table, $rows);
        }
        $pdo->exec("UPDATE users u SET last_active_day = (SELECT MAX(d.local_day) FROM daily_student_stats d WHERE d.user_id = u.id) WHERE u.google_sub LIKE '" . SEED_REPORT_LIKE . "'");
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return ['answers' => count($answers), 'k' => $k];
}

/** A question that looks like one. @return array{string, list<string>, string} text, choices, the right one */
function seed_report_question(string $skill, string $subject, int $level, Random\Randomizer $rnd): array
{
    if ($subject === 'math') {
        $a = $rnd->getInt(2, 6 * $level + 3);
        $b = $rnd->getInt(2, 6 * $level + 3);
        $c = [$a + $b, $a + $b + 1, abs($a - $b)];
        return ["$skill: $a + $b = ?", array_map('strval', $rnd->shuffleArray($c)), (string) ($a + $b)];
    }
    $words = array_slice($rnd->shuffleArray(['snow', 'sled', 'mitten', 'frost', 'cocoa', 'scarf', 'icicle', 'lantern']), 0, 3);
    return ["$skill: which word fits best?", $words, $words[$rnd->getInt(0, 2)]];
}

/** The totals of these answers and games, by the rule of SCHEMA.md. @return array<string,list<array>> table => rows */
function seed_report_totals(array $answers, array $sessions, string $now): array
{
    $skill = $day = $game = $state = [];
    $dayOf = function (array $a) use (&$day): string {
        $k = "{$a['user_id']}|{$a['local_day']}|{$a['class_id']}";
        $day[$k] ??= ['user_id' => $a['user_id'], 'local_day' => $a['local_day'], 'class_id' => $a['class_id']] + array_fill_keys(['answers', 'right_first', 'math_total', 'math_right',
            'ela_total', 'ela_right', 'rapid_count', 'games', 'play_secs', 'active_secs', 'question_secs', 'coins_earned'], 0);
        return $k;
    };
    $gameOf = function (array $a) use (&$game): string {
        $k = "{$a['user_id']}|{$a['local_day']}|{$a['class_id']}|{$a['game_id']}";
        $game[$k] ??= ['user_id' => $a['user_id'], 'local_day' => $a['local_day'], 'class_id' => $a['class_id'], 'game_id' => $a['game_id'], 'plays' => 0, 'quits' => 0, 'secs' => 0,
            'answers' => 0, 'right_first' => 0, 'coins' => 0];
        return $k;
    };
    foreach ($answers as $a) {
        $d = $dayOf($a);
        if ($a['no_answer'] || in_array($a['ctx'], ['lesson', 'placement'], true)) {
            continue;
        }
        $k = "{$a['user_id']}|{$a['local_day']}|{$a['class_id']}|{$a['skill_key']}|{$a['question_grade']}";
        $skill[$k] ??= ['user_id' => $a['user_id'], 'local_day' => $a['local_day'], 'class_id' => $a['class_id'], 'skill_key' => $a['skill_key'], 'question_grade' => $a['question_grade']]
            + array_fill_keys(['total', 'right_first', 'got_there', 'rapid_count', 'attempts_sum', 'ms_sum', 'ms_count', 'hints_sum', 'help_count', 'wb_count'], 0);
        if ($a['rushed']) {
            $skill[$k]['rapid_count']++;
            $day[$d]['rapid_count']++;
            continue;
        }
        foreach (['total' => 1, 'right_first' => $a['correct_first'], 'got_there' => $a['final_correct'], 'attempts_sum' => $a['attempts'], 'ms_sum' => $a['response_ms'], 'ms_count' => 1,
            'hints_sum' => $a['hints_used'], 'help_count' => $a['hints_used'], 'wb_count' => $a['whiteboard']] as $column => $n) {
            $skill[$k][$column] += $n;
        }
        foreach (['answers' => 1, 'right_first' => $a['correct_first'], "{$a['subject']}_total" => 1, "{$a['subject']}_right" => $a['correct_first'],
            'question_secs' => intdiv($a['response_ms'] + 500, 1000)] as $column => $n) {
            $day[$d][$column] += $n;
        }
        $g = $gameOf($a);
        $game[$g]['answers']++;
        $game[$g]['right_first'] += $a['correct_first'];

        $s = &$state["{$a['user_id']}|{$a['skill_key']}|{$a['question_grade']}"];
        $s ??= ['user_id' => $a['user_id'], 'skill_key' => $a['skill_key'], 'question_grade' => $a['question_grade'], 'right_total' => 0, 'total_total' => 0, 'ew_right' => 0,
            'ew_total' => 0, 'counted_total' => 0, 'band' => 'none', 'last_seen_day' => null, 'days_seen' => 0, 'updated_at' => $now];
        if ($s['last_seen_day'] !== $a['local_day']) {
            $s['last_seen_day'] = $a['local_day'];
            $s['days_seen']++;
        }
        $s['right_total'] += $a['correct_first'];
        $s['total_total']++;
        $s = Mastery::add($s, (bool) $a['correct_first']);
        unset($s);
    }
    foreach ($sessions as $p) {
        $d = $dayOf($p);
        $g = $gameOf($p);
        $day[$d]['games']++;
        $day[$d]['play_secs'] += $p['duration_s'];
        $day[$d]['active_secs'] += $p['duration_s'] + 120;         // and some time in town
        $day[$d]['coins_earned'] += $p['coins'];
        $game[$g]['plays']++;
        $game[$g]['secs'] += $p['duration_s'];
        $game[$g]['coins'] += $p['coins'];
    }
    return ['daily_skill_stats' => array_values($skill), 'daily_student_stats' => array_values($day), 'daily_game_stats' => array_values($game), 'skill_state' => array_values($state)];
}
