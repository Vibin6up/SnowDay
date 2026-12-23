<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Classes\Work;
use SnowDay\Core\{ApiError, Call, Response};

/** The same numbers as a file for a spreadsheet. No address, no account number: a child is the name the teacher sees (D32). */
final class ExportCall
{
    private const COUNTS = ['Questions' => 'questions', 'Right first try' => 'right_first', 'Right second try' => 'right_second', 'Wrong' => 'wrong', 'Rushed' => 'rushed',
        'No answer' => 'no_answer', 'First try %' => 'first_try', 'Answer time (minutes)' => 'answer_s'];
    private const BANDS = ['none' => '', 'not_enough' => 'Not enough answers yet', 'help' => 'Needs help', 'getting' => 'Getting there', 'ontrack' => 'On track', 'mastered' => 'Mastered'];
    private const TRENDS = ['not_enough' => 'Not enough answers yet', 'improving' => 'Improving', 'steady' => 'Steady', 'slipping' => 'Slipping'];

    /** kind => is there a form for the big screen? */
    private const KINDS = ['students' => false, 'student_skills' => false, 'student_days' => false, 'class_skills' => true, 'class_days' => true];

    public static function csv(Call $call): Response
    {
        $kind = $call->request->query['kind'] ?? '';
        if (!is_string($kind) || !isset(self::KINDS[$kind])) {
            throw ApiError::of('invalid', null, ['kind' => 'Pick one of: ' . implode(', ', array_keys(self::KINDS)) . '.']);
        }
        $f = Filters::read($call, ['kind'], false, self::KINDS[$kind]);
        $call->app->limits->hit('export', $call->app->limits->user($call->caller->userId));
        $db = $call->app->db;
        // The mark in front tells Excel that the file is UTF-8, or it breaks the accents in names.
        // On disk from 1 MB on, and finished before the first byte is sent: a failure is still an honest error, not half a file.
        $file = fopen('php://temp/maxmemory:1048576', 'w+b');
        fwrite($file, "\u{FEFF}");
        $lines = 0;
        [$head, $rows] = match ($kind) {
            'students' => self::students(new Cells($db, $f)),
            'student_skills' => self::studentSkills(new Cells($db, $f)),
            'student_days' => self::studentDays($call, $f),
            'class_skills' => self::classSkills(new Cells($db, $f, ClassReports::perDay($perDay)), $perDay),
            'class_days' => self::classDays($call, $f),
        };
        fwrite($file, self::line($head));
        foreach ($rows as $row) {
            $line = self::line($row);
            // A full disk must not make a short file that looks whole.
            fwrite($file, $line) === strlen($line) || throw new \RuntimeException('The file could not be written to the temp folder.');
            $lines++;
        }
        Work::audit($call, 'report.exported', $f->classId, 'class', $f->classId, ['kind' => $kind, 'from' => $f->from, 'to' => $f->to, 'rows' => $lines]);
        return new Response(200, '', ['Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="snow-day-' . str_replace('_', '-', $kind) . "-{$f->from}-to-{$f->to}.csv\""], $file);
    }

    /** One line of the file. Numbers stand as they are; every text is quoted. */
    public static function line(array $cells): string
    {
        return implode(',', array_map(fn ($c) => match (true) {
            $c === null => '',
            is_int($c), is_float($c) => (string) $c,
            default => '"' . str_replace('"', '""', self::harmless((string) $c)) . '"',
        }, $cells)) . "\r\n";
    }

    /**
     * A spreadsheet runs a cell that begins with = + - or @ as a formula, also after a space, a tab or a line break, and in some
     * countries' full-width signs. Such a text gets an apostrophe in front, which makes it plain text.
     */
    public static function harmless(string $text): string
    {
        $text = (string) preg_replace('/[\x00-\x1F\x7F]+/', ' ', $text);
        return preg_match('/^[\s\p{Z}\p{C}"\']*[=+\-@＝＋－＠]/u', $text) ? "'$text" : $text;
    }

    // ---------- the five files ----------

    private static function students(Cells $cells): array
    {
        $rows = [];
        foreach (ClassReports::studentsData($cells) as $s) {
            $line = [$cells->f->from, $cells->f->to, $s['name'], ...self::counts($s), $s['active_days'], $s['last_day']];
            foreach (['math', 'ela'] as $subject) {
                $p = $s[$subject];
                array_push($line, ...($p === null ? [null, null, null, null, null]
                    : [$p['questions'], $p['right_first'], $p['first_try'], $p['level_name'] === null ? null : self::level($p['level_name']), $cells->f->game === null ? self::TRENDS[$p['trend']] : null]));
            }
            foreach (Progress::NO_BANDS as $band => $_) {
                $line[] = $s['bands'][$band] ?? null;
            }
            $rows[] = $line;
        }
        $part = fn (string $s): array => ["$s questions", "$s right first try", "$s first try %", "$s question level", "$s trend"];
        return [['From', 'To', 'Student', ...array_keys(self::COUNTS), 'Active days', 'Last day', ...$part('Math'), ...$part('ELA'),
            'Skills with not enough answers', 'Skills needing help', 'Skills getting there', 'Skills on track', 'Skills mastered'], $rows];
    }

    private static function studentSkills(Cells $cells): array
    {
        $rows = [];
        $mine = $cells->byStudent();
        foreach ($cells->f->students as $user => $s) {
            foreach ($mine[$user] ?? [] as $c) {
                if (Counts::any($c['sum'])) {
                    $r = $cells->show($c);
                    $rows[] = [$cells->f->from, $cells->f->to, $s['name'], ...self::skill($r), self::level($r['level_name']), $r['standard_code'], ...self::counts($r),
                        ...($r['mastery'] === null ? [null, null, null] : [self::BANDS[$r['mastery']['band']], $r['mastery']['score'], self::TRENDS[$r['trend']['trend']]])];
                }
            }
        }
        return [['From', 'To', 'Student', 'Subject', 'Skill', 'Question level', 'Standard', ...array_keys(self::COUNTS), 'Mastery', 'Mastery score', 'Trend'], $rows];
    }

    /** The long file: a line for each child, day, skill and level. Child by child, so only one child's year is in memory at a time. */
    private static function studentDays(Call $call, Filters $f): array
    {
        $rows = function () use ($call, $f): \Generator {
            foreach ($f->students as $user => $s) {
                $one = clone $f;
                $one->students = [$user => $s];
                $sums = [];
                foreach (Source::skillDays($call->app->db, $one, $f->from, $f->to) as $r) {
                    // A question without an answer is a row of its own: put beside the others of its day.
                    $key = "$r[1]:" . sprintf('%05d:%02d', $r[2], $r[3]);
                    $sums[$key] ??= Counts::NONE;
                    Counts::add($sums[$key], $r);
                }
                ksort($sums);
                foreach ($sums as $key => $sum) {
                    [$day, $skill, $level] = explode(':', $key);
                    $k = $f->skill((int) $skill, (int) $level);
                    yield [$day, $s['name'], ...self::skill($k), self::level($k['level_name']), $k['standard_code'], ...self::counts(Counts::show($sum))];
                }
            }
        };
        return [['Day', 'Student', 'Subject', 'Skill', 'Question level', 'Standard', ...array_keys(self::COUNTS)], $rows()];
    }

    private static function classSkills(Cells $cells, array $perDay): array
    {
        $f = $cells->f;
        // A group whose number is left out for the big screen (ClassReports::covered()).
        $group = fn (?array $of, string $k): int|string|null => $of === null ? null : ($of[$k] ?? 'some');
        $rows = [];
        foreach (ClassReports::skillsData($cells, $perDay)['rows'] as $r) {
            $rows[] = [$f->from, $f->to, ...self::skill($r), ...($f->safe ? [] : [self::level($r['level_name']), $r['standard_code']]), $r['students'], ...self::counts($r),
                ...array_map(fn ($b) => $group($r['bands'], $b), array_keys(Progress::NO_BANDS)), ...array_map(fn ($t) => $group($r['trends'], $t), ['improving', 'steady', 'slipping'])];
        }
        return [['From', 'To', 'Subject', 'Skill', ...($f->safe ? [] : ['Question level', 'Standard']), 'Students', ...array_keys(self::COUNTS), 'Students with not enough answers',
            'Students needing help', 'Students getting there', 'Students on track', 'Students mastered', 'Students improving', 'Students steady', 'Students slipping'], $rows];
    }

    private static function classDays(Call $call, Filters $f): array
    {
        $data = ClassReports::dailyData($call->app->db, $f, 'skill');
        $rows = [];
        foreach ($data['rows'] as $r) {
            foreach ($r['cells'] as [$day, $questions, $first, $second, $wrong, $rushed, $none]) {
                $rows[] = [$data['days'][$day], ...self::skill($r), $questions, $first, $second, $wrong, $rushed, $none, Counts::percent($first, $questions)];
            }
        }
        usort($rows, fn ($a, $b) => $a[0] <=> $b[0]);
        return [['Day', 'Subject', 'Skill', ...array_slice(array_keys(self::COUNTS), 0, 7)], $rows];
    }

    // ---------- shared ----------

    private static function skill(array $r): array
    {
        return [$r['subject'] === 'math' ? 'Math' : 'ELA', $r['name']];
    }

    /** "Grade 3" and not "3": the word tells it from a count, and K stays a word. */
    private static function level(string $name): string
    {
        return $name === 'K' ? 'K' : "Grade $name";
    }

    private static function counts(array $r): array
    {
        return array_map(fn ($k) => $k === 'answer_s' ? round($r[$k] / 60, 1) : $r[$k], array_values(self::COUNTS));
    }
}
