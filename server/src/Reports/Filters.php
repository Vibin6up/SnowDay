<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Classes\{Agreement, ClassError};
use SnowDay\Core\{Call, Fields};
use SnowDay\Settings\SkillList;
use SnowDay\Sync\Clock;

/**
 * What a report is about: dates, children, subject, skills, question levels, one game. Read from the address, checked here once
 * for every report, and the only place that decides whose numbers may be read: the children who are active in this class now, in a family class
 * only those whose parent's agreement counts (PLAT-80).
 * Source adds the other half: only what they did while they were in this class.
 */
final class Filters
{
    public const RAW_DAYS = 90;              // single answers are kept so long (D34)
    private const DEFAULT_DAYS = 14;
    private const MOST_DAYS = 366;
    private const MOST_PICKED = 60;          // skills or children named in one address
    private const NAMES = ['from', 'to', 'students', 'subject', 'skills', 'levels', 'game', 'safe'];

    public string $today;
    public string $from;
    public string $to;
    /** The first day of the range as it was asked for; $from is later when single answers are needed that are gone. */
    public string $asked;
    /** The oldest day whose single answers are all still there. */
    public string $rawFrom;
    public int $classId;
    public ?string $subject = null;
    /** @var list<string> skill ids as asked for */
    public array $skills = [];
    /** @var list<int>|null numbers in the table "skills"; null = every skill */
    public ?array $skillKeys = null;
    /** @var list<int> 0 is the level K */
    public array $levels = [];
    public ?string $game = null;
    public bool $safe = false;
    /** @var array<int,array{id:string, name:string}> the children of the report by their number, in the roster's order */
    public array $students = [];
    public bool $picked = false;
    public int $offset = 0;
    public ?int $next = null;
    /** @var array<int,array{id:string, subject:string, name:string, strand:?string}> the table "skills" by its number */
    public array $skillRows = [];

    /**
     * @param list<string> $more other names this call reads itself
     * @param bool $paged the reply has one row for each child: limit and offset count
     * @param bool $maySafe the call has a form for a projector
     */
    public static function read(Call $call, array $more = [], bool $paged = false, bool $maySafe = false): self
    {
        $q = $call->request->query;
        $db = $call->app->db;
        $bad = new Fields([]);
        $f = new self();
        $f->classId = (int) $call->class['id'];
        foreach (array_diff(array_keys($q), self::NAMES, $more, $paged ? ['limit', 'offset'] : []) as $name) {
            $bad->problem(mb_substr((string) $name, 0, 40), 'This report has no such filter.');
        }
        $text = function (string $name) use ($q, $bad): string {
            $v = $q[$name] ?? '';
            // ASCII only: every id is, and the database answers another letter with an error, not with "nothing" (SCHEMA.md).
            return is_string($v) && strlen($v) <= 2000 && preg_match('/^[\x20-\x7E]*$/D', $v) ? trim($v) : $bad->problem($name, 'This cannot be read.', '');
        };
        $list = function (string $name) use ($text, $bad): array {
            $v = array_values(array_unique(array_filter(array_map('trim', explode(',', $text($name))), fn ($x) => $x !== '')));
            return count($v) <= self::MOST_PICKED ? $v : $bad->problem($name, 'Pick ' . self::MOST_PICKED . ' at most.', []);
        };

        $f->safe = match ($text('safe')) {
            '', '0' => false,
            '1' => $maySafe ?: $bad->problem('safe', 'This report names children, so it has no form for the big screen.', false),
            default => $bad->problem('safe', 'This must be 0 or 1.', false),
        };

        // ---- dates, in the class's own school days
        $f->today = Clock::day(Clock::ms(), (string) $call->class['tz']);
        $date = function (string $name, string $else) use ($text, $bad): string {
            $v = $text($name);
            if ($v === '') {
                return $else;
            }
            return preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/D', $v, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? $v
                : $bad->problem($name, 'Write the day as 2027-01-15.', $else);
        };
        $f->to = min($date('to', $f->today), $f->today);
        $f->from = $f->asked = $date('from', self::plus($f->to, 1 - self::DEFAULT_DAYS));
        if ($f->from > $f->to) {
            $bad->problem('from', 'The first day must not be after the last one.');
        } elseif (self::plus($f->from, self::MOST_DAYS) <= $f->to) {
            $bad->problem('from', 'Pick a year at most.');
        }
        $f->rawFrom = self::plus($f->today, 1 - self::RAW_DAYS);

        // ---- subject, skills, levels, game
        $subject = $text('subject');
        $f->subject = $subject === '' ? null : (in_array($subject, ['math', 'ela'], true) ? $subject : $bad->problem('subject', 'This must be math or ela.'));
        foreach ($db->all('SELECT skill_key, skill_id, subject, name, strand FROM skills ORDER BY skill_key') as $s) {
            $f->skillRows[(int) $s['skill_key']] = ['id' => $s['skill_id'], 'subject' => $s['subject'], 'name' => $s['name'], 'strand' => $s['strand']];
        }
        $keyOf = array_flip(array_column(array_map(fn ($k, $s) => [$k, $s['id']], array_keys($f->skillRows), $f->skillRows), 1, 0));
        // A skill may be named by its id or by its code (code()).
        $ids = array_values(array_unique([...array_keys(SkillList::all()), ...array_column($f->skillRows, 'id')]));
        $byCode = array_combine(array_map(self::code(...), $ids), $ids);
        $f->skills = array_values(array_unique(array_map(fn ($x) => $byCode[$x] ?? $x, $list('skills'))));
        foreach ($f->skills as $id) {
            isset($keyOf[$id]) || isset(SkillList::all()[$id]) || $bad->problem('skills', 'One of these is not a skill of the game.');
        }
        if ($f->subject !== null || $f->skills) {
            $f->skillKeys = array_keys(array_filter($f->skillRows, fn ($s) => ($f->subject === null || $s['subject'] === $f->subject)
                && (!$f->skills || in_array($s['id'], $f->skills, true))));
        }
        foreach ($list('levels') as $level) {
            $n = $level === 'K' || $level === 'k' ? '0' : $level;
            preg_match('/^\d{1,2}$/D', $n) ? $f->levels[] = (int) $n : $bad->problem('levels', 'Levels are K, 1, 2 and so on.');
        }
        $game = $text('game');
        if ($game !== '') {
            isset(ClassReports::gameNames()[$game]) ? $f->game = $game : $bad->problem('game', 'This is not a game of Snow Day.');
            $f->fromAnswers($bad);
        }

        // ---- children
        $class = $db->one('SELECT status FROM classes WHERE id = ?', [$f->classId]);
        if (($class['status'] ?? '') !== 'active') {
            throw ClassError::of('class_archived');      // its children are nobody's here until it is restored
        }
        foreach ($db->all("SELECT u.id, u.public_id, u.display_name FROM enrollments e JOIN users u ON u.id = e.user_id
            WHERE e.class_id = ? AND e.status = 'active' AND u.role = 'student' AND u.status <> 'deleted' AND NOT " . Agreement::BLOCKED . ' ORDER BY u.display_name, u.id', [$f->classId]) as $u) {
            $f->students[(int) $u['id']] = ['id' => $u['public_id'], 'name' => $u['display_name']];
        }
        $ids = $list('students');
        if ($ids) {
            $f->picked = true;
            $f->students = array_filter($f->students, fn ($s) => in_array($s['id'], $ids, true));
            // The same words for "elsewhere", "left" and "never existed": ids cannot be tried out here.
            count($f->students) === count($ids) || $bad->problem('students', 'One of these students is not in this class now.');
        }
        if ($f->safe && ($ids || $f->levels)) {
            $bad->problem($ids ? 'students' : 'levels', 'The form for the big screen is about the whole class, and says nothing about question levels.');
        }
        if ($paged) {
            $number = fn (string $name, int $else, int $least, int $most): int => ($v = $text($name)) === '' ? $else
                : (preg_match('/^\d{1,4}$/D', $v) && $v >= $least && $v <= $most ? (int) $v : $bad->problem($name, "This must be a whole number from $least to $most.", $else));
            $limit = $number('limit', 60, 1, 100);
            $f->offset = $number('offset', 0, 0, 9999);
            $f->next = $f->offset + $limit < count($f->students) ? $f->offset + $limit : null;
            $f->students = array_slice($f->students, $f->offset, $limit, true);
        }
        $bad->done();
        return $f;
    }

    /** The same report for one child, whom App has found in this class. */
    public function only(int $userId): self
    {
        $this->students = array_intersect_key($this->students, [$userId => 0]) ?: throw ClassError::of('not_in_class');
        return $this;
    }

    /** Is the report about part of the questions only? Then what is kept for a whole day (time in games, coins) does not belong in it. */
    public function narrows(): bool
    {
        return $this->skillKeys !== null || $this->levels || $this->game !== null;
    }

    public function days(): int
    {
        return (int) (new \DateTimeImmutable($this->from))->diff(new \DateTimeImmutable($this->to))->days + 1;
    }

    /** The equally long time just before the range: [first day, last day]. */
    public function before(): array
    {
        return [self::plus($this->from, -$this->days()), self::plus($this->from, -1)];
    }

    public static function plus(string $day, int $days): string
    {
        return (new \DateTimeImmutable($day))->modify(sprintf('%+d days', $days))->format('Y-m-d');
    }

    /** What every reply begins with, so a page can print what it shows. */
    public function show(): array
    {
        return ['range' => ['from' => $this->from, 'to' => $this->to, 'asked_from' => $this->asked, 'today' => $this->today,
                // Before this day nobody knows how many questions were left without an answer.
                'no_answer_from' => max($this->from, $this->rawFrom)],
            'filters' => ['subject' => $this->subject, 'skills' => $this->safe ? array_map(self::code(...), $this->skills) : $this->skills, 'levels' => $this->levels, 'game' => $this->game,
                'students' => $this->picked ? array_column($this->students, 'id') : [], 'safe' => $this->safe]];
    }

    /**
     * What stands for a skill wherever a class may see it: in a reply for the big screen, and in the page's address. An id begins with
     * its subject and grade ("e0_letters"); this says nothing. Like the codes of the settings (D73), but for the skill at every level.
     */
    public static function code(string $id): string
    {
        return hash('fnv1a32', "report:$id");
    }

    /** From this day on single answers must do for this report: with $game, or "by game" of a part of the questions. */
    public function fromAnswers(Fields $bad): void
    {
        $this->from = max($this->from, $this->rawFrom);
        $this->to >= $this->from || $bad->problem('to', 'Answers by game are kept ' . self::RAW_DAYS . ' days. Pick later days.');
    }

    /** The first day the lines "by game" know, or null when the range is older than all of it. */
    public function gamesFrom(): ?string
    {
        return !$this->narrows() ? $this->from : ($this->to < $this->rawFrom ? null : max($this->from, $this->rawFrom));
    }

    public static function levelName(int $level): string
    {
        return $level === 0 ? 'K' : (string) $level;
    }

    /** What a page needs to know of a skill. With a level also the standard practised there, null when it has none. */
    public function skill(int $key, ?int $level = null): array
    {
        $s = $this->skillRows[$key] ?? ['id' => 'unknown', 'subject' => 'math', 'name' => 'Unknown skill', 'strand' => null];
        return ['skill' => $this->safe ? self::code($s['id']) : $s['id'], 'name' => $s['name'], 'subject' => $s['subject'], 'strand' => $s['strand']]
            + ($level === null ? [] : ['level' => $level, 'level_name' => self::levelName($level), 'standard_code' => SkillList::all()[$s['id']]['codes'][$level] ?? null]);
    }
}
