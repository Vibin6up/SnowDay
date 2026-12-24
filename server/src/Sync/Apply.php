<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Classes\Work;
use SnowDay\Core\{App, Db};
use SnowDay\Settings\SkillList;

/**
 * Applies the good events of one batch, in ONE transaction, with a number of statements that does not grow with the
 * batch: every table gets one statement of many rows.
 *
 * Exactly once: the transaction first locks the account's wallet row, so two devices of one child take turns. Then it
 * reads which of the ids are in sync_events already; those change nothing. Every other event gets its sync_events row in
 * the same transaction as all it changes, so either both are there or neither.
 *
 * Coins: the balance is read under that lock, each change is added up here in the order the device made them, and the
 * rows go to the ledger with the balance after each. The wallet is then set in one statement that names the balance
 * read at the start, so it cannot write over anything it did not see. The ledger only ever gets INSERTs.
 */
final class Apply
{
    // What one account may make the server keep on one school day (counted in sync_days by the day it ARRIVED): the rest
    // waits on the device and is told when to come back. A busy child sends about 400 events and 100 KB a day.
    public const DAY_EVENTS = 2000;
    public const DAY_BYTES = 1_572_864;             // 1.5 MB of event data, as sent
    public const DAY_FLAGS = 200;                   // rows of sync_flags; later ones are still flagged in the reply and in sync_events
    public const WALLET_MAX = 1_000_000;            // the dearest thing in the shop costs under a thousand
    public const HELD_S = 600;                      // "try again later", in seconds
    /** Notes about the device's clock or the server's catalogue. They are reported and never a reason to refuse. */
    public const NOTES = ['late', 'future', 'clock', 'unknown_skill'];
    private const SMALL = 65535;                    // the most a small counter column holds
    private const RANGES = 12;                      // stretches of the ledger one batch reads for its ceilings
    private const LEDGER_ROWS = 5000;               // and rows, at most
    /** How coins that a device reports are named in the ledger (wallet_ledger.source), by the reason it gives. */
    public const SOURCE = ['answer' => 'learn', 'play' => 'play', 'finish' => 'finish', 'found' => 'found', 'bonus' => 'bonus'];
    private const EARN_SOURCES = ['learn', 'play', 'finish', 'found', 'bonus', 'santa_catch', 'santa_question'];
    private const LEDGER_KINDS = ['coins', 'purchase', 'collect', 'santa'];
    // The columns of the three daily totals that a batch adds to, each with the most its column holds.
    private const SKILL_COLUMNS = ['total' => self::SMALL, 'right_first' => self::SMALL, 'got_there' => self::SMALL, 'rapid_count' => self::SMALL,
        'attempts_sum' => self::SMALL, 'ms_sum' => 4_000_000_000, 'ms_count' => self::SMALL, 'hints_sum' => self::SMALL, 'help_count' => self::SMALL, 'wb_count' => self::SMALL];
    private const DAY_COLUMNS = ['answers' => self::SMALL, 'right_first' => self::SMALL, 'math_total' => self::SMALL, 'math_right' => self::SMALL, 'ela_total' => self::SMALL,
        'ela_right' => self::SMALL, 'rapid_count' => self::SMALL, 'games' => self::SMALL, 'play_secs' => 16_000_000, 'active_secs' => 16_000_000,
        'question_secs' => 16_000_000, 'coins_earned' => self::SMALL, 'coins_spent' => self::SMALL];
    private const GAME_COLUMNS = ['plays' => self::SMALL, 'quits' => self::SMALL, 'secs' => 16_000_000, 'answers' => self::SMALL, 'right_first' => self::SMALL, 'coins' => self::SMALL];

    private readonly Db $db;
    private readonly Rules $rules;
    private readonly int $user;
    private readonly string $now;

    /** What the last session event said, for "here now": null = none in this batch. @var array<string,mixed>|null */
    public ?array $live = null;

    // Filled while walking the events, written at the end.
    private int $balance = 0;
    private int $earned = 0;
    private int $spent = 0;
    private array $results = [];
    private array $rows = [];                       // table => list of rows
    private array $owned = [];                      // item id => true
    private array $claims = [];                     // claim key => the coins it paid
    private array $gifts = [];                      // token => gift number
    private array $sids = [];                       // game session id (bytes) => true
    private array $minutes = [];                    // unix minute => coins earned in it
    private array $days = [];                       // local day => coins earned on it
    private string $today = '';                     // the school day now: the day these events arrive
    private array $got = [];                        // what had arrived on it before this batch (the sync_days row)
    private array $add = [];                        // and what this batch adds to it
    private array $santa = [];                      // local day => the Santa claims of that day: [bonus, paid, at]
    private int $santaLeft = 0;                     // how many paid visits may still arrive
    private ?int $soon = null;                      // the newest "t" among the events whose time came out ahead of now
    private ?int $old = null;                       // and among those that came out over 60 days back
    private int $waits = 0;                         // coin events of this batch that must wait: their coins are not here yet
    private array $skillKeys = [];                  // skill id => number
    private array $skills = [];                     // "key:grade" => the skill_state row, as it will be
    private array $touched = [];                    // "key:grade" => true
    private array $perSkill = [];
    private array $perDay = [];
    private array $perGame = [];
    private array $gameStats = [];
    private array $buys = [];                       // grant id of each purchase that got its item

    /** @param array{id:int, role:string, class_id:int, tz:string, answers:bool, enforce:bool, earn_rate:int} $who */
    public function __construct(private readonly App $app, private readonly array $who, private readonly int $nowMs, private readonly int $offsetMs)
    {
        $this->db = $app->db;
        $this->rules = new Rules($who['earn_rate']);
        $this->user = $who['id'];
        $this->now = Clock::sql($nowMs);
    }

    /**
     * @param list<array<string,mixed>> $events from Events::read()
     * @return array<int,array<string,mixed>> the result of each, by its place in the batch
     */
    public function events(array $events): array
    {
        if (!$events) {
            return [];
        }
        // Work::run starts again from the top when the database breaks a tie between two transactions.
        return Work::run($this->db, function () use ($events): array {
            $this->start($events);
            foreach ($events as $e) {
                $this->one($e);
            }
            $this->write();
            return $this->results;
        });
    }

    // ------------------------------------------------------------------ before: lock, and read what the events need

    private function start(array $events): void
    {
        $this->live = null;
        $this->earned = $this->spent = 0;
        $this->results = $this->rows = $this->owned = $this->claims = $this->gifts = $this->sids = $this->minutes = $this->days = $this->santa = [];
        $this->add = ['events' => 0, 'bytes' => 0, 'coins' => 0, 'santa' => 0, 'flags' => 0];
        $this->waits = 0;
        $this->soon = $this->old = null;
        foreach ($events as $e) {
            $at = $e['t'] + $this->offsetMs;
            if ($at > $this->nowMs + Rules::FUTURE_MS) {
                $this->soon = max($this->soon ?? $e['t'], $e['t']);
            } elseif ($at < $this->nowMs - Rules::CLOCK_MS) {
                $this->old = max($this->old ?? $e['t'], $e['t']);
            }
        }
        $this->skillKeys = $this->skills = $this->touched = $this->perSkill = $this->perDay = $this->perGame = $this->gameStats = $this->buys = [];
        $db = $this->db;
        $u = $this->user;

        $wallet = $db->one('SELECT balance FROM wallets WHERE user_id = ? FOR UPDATE', [$u]);
        if ($wallet === null) {
            // Adults who play to try the game get a wallet that is marked as test play (SCHEMA.md, "Coins").
            $db->run('INSERT INTO wallets (user_id, sandbox, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE user_id = user_id',
                [$u, (int) ($this->who['role'] !== 'student'), $this->now]);
            $wallet = $db->one('SELECT balance FROM wallets WHERE user_id = ? FOR UPDATE', [$u]);
        }
        $this->balance = (int) $wallet['balance'];

        $seen = [];
        foreach ($db->all('SELECT eid, result, reason FROM sync_events WHERE user_id = ? AND eid IN (' . self::marks(count($events)) . ')',
            [$u, ...array_column($events, 'bin')]) as $row) {
            $seen[$row['eid']] = $row;
        }
        $this->rows['seen'] = $seen;
        $this->today = Clock::day($this->nowMs, $this->who['tz']);
        $this->got = array_map('intval', $db->one('SELECT events, bytes, coins, santa, flags FROM sync_days WHERE user_id = ? AND day = ?', [$u, $this->today])
            ?? ['events' => 0, 'bytes' => 0, 'coins' => 0, 'santa' => 0, 'flags' => 0]);

        $new = array_filter($events, fn ($e) => !isset($seen[$e['bin']]));
        $types = array_count_values(array_column($new, 'type'));
        if (isset($types['purchase']) || isset($types['collect'])) {
            $this->owned = array_fill_keys(array_column($db->all('SELECT item_id FROM inventory WHERE user_id = ?', [$u]), 'item_id'), true);
        }
        $this->readClaims($new, isset($types['gift_received']));
        if (isset($types['santa'])) {
            $first = (new \DateTimeImmutable($this->today))->modify('-' . (Rules::SANTA_BANK_DAYS - 1) . ' days')->format('Y-m-d');
            $born = Clock::day((int) strtotime($db->one('SELECT created_at FROM users WHERE id = ?', [$u])['created_at'] . ' UTC') * 1000, $this->who['tz']);
            $days = (int) (new \DateTimeImmutable(max($first, min($born, $this->today))))->diff(new \DateTimeImmutable($this->today))->days + 1;
            $this->santaLeft = Rules::SANTA_PAID_A_DAY * $days - (int) $db->one('SELECT COALESCE(SUM(santa), 0) AS n FROM sync_days WHERE user_id = ? AND day >= ?', [$u, $first])['n'];
        }
        if (array_intersect_key($types, array_flip(self::LEDGER_KINDS))) {
            $this->readEarned($new);
        }
        if (isset($types['game_end'])) {
            $sids = array_values(array_unique(array_map(fn ($e) => $e['d']['sid'], array_filter($new, fn ($e) => $e['type'] === 'game_end'))));
            $this->sids = array_fill_keys(array_column($db->all('SELECT client_sid FROM game_sessions WHERE user_id = ? AND client_sid IN (' . self::marks(count($sids)) . ')',
                [$u, ...$sids]), 'client_sid'), true);
        }
        if (isset($types['answer']) && $this->who['answers']) {
            $ids = [];
            foreach ($new as $e) {
                $pair = $e['type'] === 'answer' ? SkillList::fromToken($e['d']['token']) : null;
                $pair === null || $ids[$pair['id']] = true;
            }
            if ($ids) {
                $this->skillKeys = SkillList::keys($db, array_keys($ids));
                foreach ($db->all('SELECT skill_key, question_grade, right_total, total_total, ew_right, ew_total, counted_total, band, last_seen_day, days_seen
                    FROM skill_state WHERE user_id = ?', [$u]) as $row) {
                    $this->skills["{$row['skill_key']}:{$row['question_grade']}"] = ['band' => $row['band'], 'last_seen_day' => $row['last_seen_day']]
                        + array_map('intval', $row);
                }
            }
        }
    }

    /** The once-only keys these events ask for, and the gifts that wait, with which of them the child has seen. */
    private function readClaims(array $events, bool $gifts): void
    {
        $keys = $days = [];
        foreach ($events as $e) {
            $d = $e['d'];
            if ($e['type'] === 'collect') {
                $keys[] = self::collectKey($d, $this->dayOf($e));
            } elseif ($e['type'] === 'santa') {
                array_push($keys, "s:{$d['flyby']}", "s:{$d['flyby']}:q");
                $days[$this->dayOf($e)] = true;
            }
        }
        if ($days) {
            // Every Santa claim of those days (twenty-four a day at most): how many were paid, and when.
            $days = array_keys($days);
            foreach ($this->db->all("SELECT claim_key, local_day, coins, claimed_at FROM once_claims WHERE user_id = ? AND claim_key LIKE 's:%' AND local_day IN (" . self::marks(count($days)) . ')',
                [$this->user, ...$days]) as $row) {
                $this->claims[$row['claim_key']] = (int) $row['coins'];
                $this->santa[$row['local_day']][] = [str_ends_with($row['claim_key'], ':q'), (int) $row['coins'] > 0, (int) strtotime($row['claimed_at'] . ' UTC') * 1000];
            }
        }
        if ($gifts) {
            foreach (State::gifts($this->app, $this->user, $this->nowMs) as $g) {
                $this->gifts[$g['token']] = $g['id'];
                $keys[] = "g:{$g['id']}";
            }
        }
        $keys = array_values(array_unique($keys));
        if ($keys) {
            foreach ($this->db->all('SELECT claim_key, coins FROM once_claims WHERE user_id = ? AND claim_key IN (' . self::marks(count($keys)) . ')', [$this->user, ...$keys]) as $row) {
                $this->claims[$row['claim_key']] = (int) $row['coins'];
            }
        }
    }

    /**
     * What the ledger already holds for the minutes and school days these events fall in: the ceilings count both.
     * Only the stretches of time the events are in are read, never the weeks between them: at most RANGES stretches
     * and LEDGER_ROWS rows, whatever the batch names.
     */
    private function readEarned(array $events): void
    {
        $minutes = $days = [];
        foreach ($events as $e) {
            if (in_array($e['type'], self::LEDGER_KINDS, true)) {
                $minutes[intdiv($this->at($e)[0], 60000)] = true;
                $days[$this->dayOf($e)] = true;
            }
        }
        ksort($minutes);
        $minutes = array_keys($minutes);
        for ($gap = 5; ; $gap *= 4) {
            $ranges = [];
            foreach ($minutes as $m) {
                $last = count($ranges) - 1;
                if ($last >= 0 && $m - $ranges[$last][1] <= $gap) {
                    $ranges[$last][1] = $m;
                } else {
                    $ranges[] = [$m, $m];
                }
            }
            if (count($ranges) <= self::RANGES) {
                break;
            }
        }
        $between = $values = [];
        foreach ($ranges as [$from, $to]) {
            $between[] = '(occurred_at >= ? AND occurred_at < ?)';
            array_push($values, Clock::sql($from * 60000), Clock::sql(($to + 1) * 60000));
        }
        // ix_ledger_user_source: a short range for each source and stretch.
        foreach ($this->db->all('SELECT occurred_at, amount FROM wallet_ledger WHERE user_id = ? AND source IN (' . self::marks(count(self::EARN_SOURCES)) . ")
            AND (" . implode(' OR ', $between) . ") AND kind = 'earn' LIMIT " . self::LEDGER_ROWS, [$this->user, ...self::EARN_SOURCES, ...$values]) as $row) {
            $minute = intdiv((int) strtotime($row['occurred_at'] . ' UTC'), 60);
            $this->minutes[$minute] = ($this->minutes[$minute] ?? 0) + (int) $row['amount'];
        }
        $days = array_keys($days);
        foreach ($this->db->all('SELECT local_day, SUM(coins_earned) AS coins FROM daily_student_stats WHERE user_id = ? AND local_day IN (' . self::marks(count($days)) . ')
            GROUP BY local_day', [$this->user, ...$days]) as $row) {
            $this->days[$row['local_day']] = (int) $row['coins'];
        }
    }

    // ------------------------------------------------------------------ one event

    private function one(array $e): void
    {
        $i = $e['i'];
        $was = $this->rows['seen'][$e['bin']] ?? null;
        if ($was !== null) {
            $this->results[$i] = ['id' => $e['id'], 'r' => 'dup', 'was' => $was['result']] + ($was['reason'] === null ? [] : ['code' => $was['reason']]);
            return;
        }
        if ($e['type'] === 'answer' && !$this->who['answers']) {
            $this->results[$i] = ['id' => $e['id'], 'r' => 'held', 'code' => 'answers_off', 'retry_after' => 3600];
            return;
        }
        // The day's budget: so many events and so many bytes from one account. Over it nothing is dropped: the event
        // waits on the device until the next school day begins.
        if ($this->got['events'] + $this->add['events'] >= self::DAY_EVENTS || $this->got['bytes'] + $this->add['bytes'] + $e['bytes'] > self::DAY_BYTES) {
            $this->results[$i] = ['id' => $e['id'], 'r' => 'held', 'code' => 'daily_limit', 'retry_after' => Clock::untilNextDay($this->nowMs, $this->who['tz'])];
            return;
        }
        [$at, $timeFlags] = $this->at($e);
        $e += ['at' => $at, 'day' => $this->dayOf($e), 'late' => $timeFlags !== []];
        [$refused, $flags] = match ($e['type']) {
            'answer' => $this->answer($e),
            'game_end' => $this->gameEnd($e),
            'coins' => $this->coins($e, $timeFlags),
            'purchase' => $this->purchase($e, $timeFlags),
            'gift_received' => $this->giftSeen($e),
            'collect' => $this->collect($e, $timeFlags),
            'santa' => $this->santa($e, $timeFlags),
            'session' => $this->session($e),
        };
        if ($refused !== null && $refused[0] === self::WAIT) {
            // ledger_enforce on, and this cannot be judged yet: today's coins are full (day_full), the coins that pay for
            // it wait themselves (coins_held), or its time is a guess (clock_wait). Nothing was changed, nothing is lost.
            $code = substr($refused, 1);
            $this->waits += (int) ($e['type'] !== 'purchase');
            $this->results[$i] = ['id' => $e['id'], 'r' => 'held', 'code' => $code,
                'retry_after' => $code === 'clock_wait' ? self::HELD_S : Clock::untilNextDay($this->nowMs, $this->who['tz']), 'flags' => $flags];
            return;
        }
        $this->rows['seen'][$e['bin']] = ['result' => $refused === null ? 'ok' : 'refused', 'reason' => $refused];
        $this->add['events']++;
        $this->add['bytes'] += $e['bytes'];
        $this->rows['sync_events'][] = [$this->user, $e['bin'], $refused === null ? 'ok' : 'refused', $refused ?? ($flags[0] ?? null), $this->now];
        // For the owner: what was unlikely, with the event as the format knows it (Events::kept). A note about a clock alone is no row.
        if (($flags === ['unknown_skill'] || array_diff($flags, self::NOTES)) && $this->got['flags'] + $this->add['flags'] < self::DAY_FLAGS) {
            $this->add['flags']++;
            $this->rows['sync_flags'][] = [$this->user, $e['bin'], $e['type'], substr(implode(',', $flags), 0, 96), (int) ($refused !== null && in_array($refused, $flags, true)),
                $e['d']['amount'] ?? $e['d']['price'] ?? $e['d']['coins'] ?? null, Events::kept($e), Clock::sql($at), $this->now];
        }
        $this->results[$i] = ['id' => $e['id'], 'r' => $refused === null ? 'ok' : 'refused'] + ($refused === null ? [] : ['code' => $refused]) + ($flags ? ['flags' => $flags] : []);
    }

    /**
     * When it happened. The device's clock is never believed by itself: the server takes how long before sending the
     * device says it was (the batch's client_time less the event's t, which is right whatever the clock shows) and
     * counts that back from its own clock. A Chromebook that is three days ahead or a year behind gives the right
     * moment this way. Only when its clock was set between the event and the sending does the sum come out wrong:
     * ahead of now, or over 60 days back. Then the time is a guess: the newest such event of the batch is taken to
     * have happened now, and the others as long before it as the device's own clock says they were apart (that
     * distance is right, whatever the clock showed). So twenty minutes of play stay twenty minutes, and no ceiling
     * sees them as one moment. No event is refused for its time, and none in any mode for a note made here.
     * @return array{0:int, 1:list<string>} unix milliseconds, and the notes
     */
    private function at(array $e): array
    {
        $at = $e['t'] + $this->offsetMs;
        return match (true) {
            $at > $this->nowMs + Rules::FUTURE_MS => [$this->guess($e['t'], $this->soon), ['future']],
            $at < $this->nowMs - Rules::CLOCK_MS => [$this->guess($e['t'], $this->old), ['clock']],
            $at < $this->nowMs - Rules::LATE_MS => [$at, ['late']],
            default => [min($at, $this->nowMs), []],
        };
    }

    /** Now, less how long before the newest of its kind this event was. Over a week apart is no play session: then it is now. */
    private function guess(int $t, ?int $newest): int
    {
        $before = max(0, ($newest ?? $t) - $t);
        return $before > Rules::LATE_MS ? $this->nowMs : $this->nowMs - $before;
    }

    private function dayOf(array $e): string
    {
        $at = $this->at($e)[0];
        $day = Clock::day($at, $this->who['tz']);
        // A fly-by and a once-a-day find name their day. Around midnight that one counts, so nothing is paid twice, or refused, for a second between two clocks.
        $named = $e['d']['day'] ?? (preg_match('/^d(\d{4})(\d\d)(\d\d)-/', (string) ($e['d']['flyby'] ?? ''), $m) ? "$m[1]-$m[2]-$m[3]" : null);
        foreach ($named === null || $named === $day ? [] : [-Rules::DAY_EDGE_MS, Rules::DAY_EDGE_MS] as $edge) {
            if (Clock::day($at + $edge, $this->who['tz']) === $named) {
                return $named;
            }
        }
        return $day;
    }

    private const WAIT = '~';

    /**
     * @return array{0:?string, 1:list<string>} the code it is refused with (null: it counts; WAIT and a code: it must
     *         wait), and what was unlikely about it. Only with ledger_enforce on is anything refused or made to wait here.
     */
    private function verdict(array $flags): array
    {
        $unlikely = array_values(array_diff($flags, self::NOTES));
        if (!$unlikely || !$this->who['enforce']) {
            return [null, $flags];
        }
        // "Too much has ARRIVED today" says nothing against the event: a child who played a week without a network
        // brings a week of coins at once. They are let in a day's worth a day, and none is lost.
        $wrong = array_values(array_diff($unlikely, ['over_today']));
        if (!$wrong) {
            return [self::WAIT . 'day_full', $flags];
        }
        // Its time is a guess (the clock was set between play and sending), and all that is wrong is how much was earned
        // in that guessed minute or day: honest play must not lose coins to a clock. It waits and is looked at again.
        if (array_intersect($flags, ['future', 'clock']) && !array_diff($wrong, ['over_minute', 'over_day'])) {
            return [self::WAIT . 'clock_wait', $flags];
        }
        return [$wrong[0], $flags];
    }

    /** The marks of a ledger row: 2 = unlikely, 4 = its time is a guess (SCHEMA.md). */
    private static function marks2(array $flags, array $e): int
    {
        return (array_diff($flags, self::NOTES) ? 2 : 0) | ($e['late'] ? 4 : 0);
    }

    private function coins(array $e, array $flags): array
    {
        $d = $e['d'];
        $max = $this->rules->eventMax($d['place'], $d['reason']);
        if ($max === null) {
            $flags[] = 'unknown_place';
        }
        $flags = [...$flags, ...$this->earnFlags($d['amount'], $max ?? PHP_INT_MAX, $e)];
        $v = $this->verdict($flags);
        if ($v[0] !== null) {
            return $v;
        }
        // A place the server does not know is "other" in the ledger (Events::read made it so): a child's own words reach no table.
        return $this->earn($e, $d['amount'], self::SOURCE[$d['reason']], $max === null ? Catalog::OTHER : $d['place'], 'ev:' . $e['id'], $flags, $d['place']) ? $v : ['wallet_full', $flags];
    }

    private function collect(array $e, array $flags): array
    {
        $d = $e['d'];
        $find = Catalog::once()[$d['key']];         // Events::read let only a key of that list through
        $key = self::collectKey($d, $e['day']);
        $first = !isset($this->claims[$key]);
        $first || $flags[] = 'once_taken';
        // The prize is what the server's list gives for this key. A device that names another is reported, and gets the list's.
        if ($d['item'] !== null && (Catalog::items()[$d['item']]['id'] ?? $d['item']) !== $find['item']) {
            $flags[] = 'not_a_prize';
        }
        if ($d['coins'] > 0) {
            $flags = [...$flags, ...$this->earnFlags($d['coins'], $this->rules->up($find['coins']), $e)];
        }
        $v = $this->verdict($flags);
        if ($v[0] !== null) {
            return $v;
        }
        if ($d['coins'] > 0 && !$this->earn($e, $d['coins'], 'found', $d['key'], 'ev:' . $e['id'], $flags)) {
            return ['wallet_full', $flags];
        }
        if ($first) {
            $this->claim($key, $e, $d['scope'] === 'ever', $d['coins']);
        }
        if ($find['item'] !== null && !isset($this->owned[$find['item']])) {
            $this->owned[$find['item']] = true;
            $this->rows['inventory'][] = [$this->user, $find['item'], 'achievement', Clock::sql($e['at'])];
        }
        return $v;
    }

    private function santa(array $e, array $flags): array
    {
        $d = $e['d'];
        $bonus = $d['part'] === 'bonus';
        $key = "s:{$d['flyby']}" . ($bonus ? ':q' : '');
        $first = !isset($this->claims[$key]);
        $first || $flags[] = 'once_taken';
        $ofDay = array_values(array_filter($this->santa[$e['day']] ?? [], fn ($c) => $c[0] === $bonus));
        if ($first && count($ofDay) >= Rules::SANTA_CLAIMS_A_DAY) {
            return ['claim_limit', []];         // in every mode: the list of a day's fly-bys cannot grow without end
        }
        if ($bonus) {
            // The bonus question comes only with a present that was caught, and it pays only when that present paid:
            // after the four paid visits of a day Santa leaves an ornament, and an ornament's question pays nothing (D78).
            $catch = $this->claims["s:{$d['flyby']}"] ?? null;
            if ($catch === null) {
                $flags[] = 'no_catch';
            } elseif ($catch === 0 && $d['coins'] > 0) {
                $flags[] = 'unpaid_visit';
            }
        }
        $paid = !$bonus && $d['coins'] > 0;
        if ($paid) {
            // D78: Santa pays on four visits a day. Counted on the day the event is from, and by when they arrive: four for
            // each of the last days there was an account, so a week without a network loses nothing and a made-up date finds no fifth. D51: and the paid ones are minutes apart.
            $before = array_values(array_filter($ofDay, fn ($c) => $c[1]));
            if (count($before) >= Rules::SANTA_PAID_A_DAY || $this->santaLeft - $this->add['santa'] <= 0) {
                $flags[] = 'santa_limit';
            }
            if (self::crowded(array_column($before, 2), $e['at'])) {
                $flags[] = 'santa_soon';
            }
        }
        if ($d['coins'] > 0) {
            $flags = [...$flags, ...$this->earnFlags($d['coins'], $this->rules->up($bonus ? Rules::SANTA_BONUS : Rules::SANTA_CATCH), $e)];
        }
        $v = $this->verdict($flags);
        if ($v[0] !== null) {
            return $v;
        }
        // The first one carries the fly-by in its ledger key as well (SCHEMA.md): a second lock on "once".
        $grant = $first ? "santa:{$d['flyby']}:" . ($bonus ? 'q' : 'catch') : 'ev:' . $e['id'];
        if ($d['coins'] > 0 && !$this->earn($e, $d['coins'], $bonus ? 'santa_question' : 'santa_catch', (string) $d['present'], $grant, $flags)) {
            return ['wallet_full', $flags];
        }
        $this->add['santa'] += (int) $paid;
        if ($first) {
            $this->claim($key, $e, false, $d['coins']);
            $this->santa[$e['day']][] = [$bonus, $d['coins'] > 0, intdiv($e['at'], 1000) * 1000];
        }
        return $v;
    }

    /**
     * Fly-bys are ten minutes apart, but presents may be opened close together: one waits at the child's door, never two (D100), and the
     * next one can be taken from the ground beside it, in either order. So two paid ones within six minutes are honest, a third is not.
     * @param list<int> $others when the other paid presents of that day were taken
     */
    private static function crowded(array $others, int $at): bool
    {
        $all = [...array_filter($others, fn (int $t): bool => abs($t - $at) < Rules::SANTA_GAP_MS), $at];
        sort($all);
        for ($i = Rules::SANTA_TOGETHER; $i < count($all); $i++) {
            if ($all[$i] - $all[$i - Rules::SANTA_TOGETHER] < Rules::SANTA_GAP_MS && $all[$i - Rules::SANTA_TOGETHER] <= $at && $at <= $all[$i]) {
                return true;
            }
        }
        return false;
    }

    private function purchase(array $e, array $flags): array
    {
        $d = $e['d'];
        $item = Catalog::items()[$d['item']];       // Events::read let only an item of the catalogue through
        $id = $item['id'];
        if (isset($this->owned[$id])) {
            return ['already_owned', []];      // another device bought it first: never paid for twice, whatever the flag says
        }
        $item['get'] === 'buy' || $flags[] = 'not_for_sale';
        $item['price'] === $d['price'] || $flags[] = 'wrong_price';
        $item['needs'] === null || $item['needs'] === $id || isset($this->owned[$item['needs']]) || $flags[] = 'locked_item';
        $d['price'] <= $this->balance || $flags[] = 'cannot_afford';
        $v = $this->verdict($flags);
        if ($v[0] === 'cannot_afford' && ($this->waits > 0 || $this->got['coins'] + $this->add['coins'] >= $this->rules->dayMax())) {
            // The device had the coins. Here they are not in yet: earlier events of this account wait for tomorrow
            // (the day's coins are full). The purchase waits with them and is paid when they are in.
            return [self::WAIT . 'coins_held', $flags];
        }
        if ($v[0] !== null) {
            return $v;
        }
        // Reported only (shadow): the device has the item already, so it is kept, and what coins there are go.
        $pay = min($d['price'], $this->balance);
        $this->balance -= $pay;
        $this->spent += $pay;
        $grant = 'buy:' . $e['id'];
        $this->rows['wallet_ledger'][] = [$this->user, $grant, 'spend', 'shop', -$pay, $pay === $d['price'] ? null : $d['price'], $this->balance,
            ($pay === $d['price'] ? 0 : 1) | self::marks2($flags, $e), $id, Clock::sql($e['at']), $this->now];
        $this->buys[] = $grant;
        $this->owned[$id] = true;
        $this->day($e['day'], 'coins_spent', $pay);
        return $v;
    }

    private function giftSeen(array $e): array
    {
        $gift = $this->gifts[$e['d']['gift']] ?? null;
        if ($gift === null) {
            return ['unknown_gift', []];
        }
        if (!isset($this->claims["g:$gift"])) {
            $this->claim("g:$gift", $e, false);
        }
        return [null, []];
    }

    private function session(array $e): array
    {
        $d = $e['d'];
        $this->day($e['day'], 'active_secs', $d['secs']);
        $this->seenOn($e);
        if ($this->live === null || $e['t'] >= $this->live['t']) {
            $this->live = ['t' => $e['t'], 'here' => $d['kind'] !== 'end', 'place' => $d['place'], 'game' => $d['game'], 'tier' => $d['tier'], 'fps' => $d['fps']];
        }
        return [null, []];
    }

    private function gameEnd(array $e): array
    {
        $d = $e['d'];
        if (isset($this->sids[$d['sid']])) {
            return ['session_seen', []];       // one play is one row, whatever id its report carries
        }
        $this->sids[$d['sid']] = true;
        $this->rows['game_sessions'][] = [$this->user, $this->who['class_id'], $d['sid'], $d['game'], Clock::sql($e['at'] - $d['secs'] * 1000), $e['day'],
            $d['secs'], (int) $d['quit'], $d['score'], $d['right'], $d['total'], $d['coins']];
        $this->day($e['day'], 'games', 1);
        $this->day($e['day'], 'play_secs', $d['secs']);
        $this->game($e['day'], $d['game'], 'plays', 1);
        $this->game($e['day'], $d['game'], 'quits', (int) $d['quit']);
        $this->game($e['day'], $d['game'], 'secs', $d['secs']);
        $g = &$this->gameStats[$d['game']];
        $g ??= ['plays' => 0, 'best' => 0, 'secs' => 0, 'last' => '1970-01-01 00:00:00'];
        $g['plays']++;
        $g['best'] = max($g['best'], $d['score'] ?? 0);
        $g['secs'] += $d['secs'];
        $g['last'] = max($g['last'], Clock::sql($e['at']));
        $this->seenOn($e);
        return [null, []];
    }

    private function answer(array $e): array
    {
        $d = $e['d'];
        $pair = SkillList::fromToken($d['token']);
        if ($pair === null) {
            // A skill this server's catalogue does not have (a newer game): kept whole in sync_flags, in no total.
            return [null, ['unknown_skill']];
        }
        $skill = SkillList::all()[$pair['id']];
        $key = $this->skillKeys[$pair['id']];
        $grade = $pair['grade'];
        $final = $d['final'] ?? $d['ok'];
        $this->rows['answer_events'][] = [$this->user, $e['bin'], $this->who['class_id'], Clock::sql($e['at']), $e['day'], $key, $skill['codes'][$grade] ?? null,
            $skill['subject'], $grade, $d['item'], (int) $d['ok'], $d['final'] === null ? null : (int) $d['final'], $d['tries'], (int) $d['timed_out'], (int) $d['rushed'],
            (int) $d['no_answer'], $d['ms'], $d['wms'], $d['hints'], (int) $d['wb'], (int) $d['ra'], $d['how'], $d['picked'], $d['picked2'], $d['err'], $d['err2'],
            $d['game'], $d['ctx'], $d['sid'], $e['late'] ? 2 : 0, $this->now];
        if ($d['q'] !== '' || $d['choices'] !== null || $d['right'] !== null) {
            $this->rows['answer_details'][$e['bin']] = [$d['q'], $d['choices'] === null ? null : json_encode($d['choices'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $d['right']];
        }
        $this->seenOn($e);
        // SCHEMA.md, "Totals": not "no answer", not refresher practice, not placement. A rushed one is counted apart.
        if ($d['no_answer'] || in_array($d['ctx'], ['lesson', 'placement'], true)) {
            return [null, []];
        }
        $s = &$this->perSkill["{$e['day']}|$key|$grade"];
        $s ??= array_fill_keys(array_keys(self::SKILL_COLUMNS), 0);
        if ($d['rushed']) {
            $s['rapid_count']++;
            $this->day($e['day'], 'rapid_count', 1);
            return [null, []];
        }
        $s['total']++;
        $s['right_first'] += (int) $d['ok'];
        $s['got_there'] += (int) $final;
        $s['attempts_sum'] += $d['tries'];
        $s['ms_sum'] += $d['ms'] ?? 0;
        $s['ms_count'] += (int) ($d['ms'] !== null);
        $s['hints_sum'] += $d['hints'];
        $s['help_count'] += (int) ($d['hints'] > 0);
        $s['wb_count'] += (int) $d['wb'];
        $this->day($e['day'], 'answers', 1);
        $this->day($e['day'], 'right_first', (int) $d['ok']);
        $this->day($e['day'], $skill['subject'] . '_total', 1);
        $this->day($e['day'], $skill['subject'] . '_right', (int) $d['ok']);
        $this->day($e['day'], 'question_secs', intdiv(($d['ms'] ?? 0) + 500, 1000));
        $this->game($e['day'], $d['game'], 'answers', 1);
        $this->game($e['day'], $d['game'], 'right_first', (int) $d['ok']);

        $state = &$this->skills["$key:$grade"];
        $state ??= ['skill_key' => $key, 'question_grade' => $grade, 'right_total' => 0, 'total_total' => 0, 'ew_right' => 0, 'ew_total' => 0, 'counted_total' => 0,
            'band' => 'none', 'last_seen_day' => null, 'days_seen' => 0];
        if ($state['last_seen_day'] === null || $e['day'] > $state['last_seen_day']) {
            $state['last_seen_day'] = $e['day'];
            $state['days_seen']++;
        }
        $state['right_total'] += (int) $d['ok'];
        $state['total_total']++;
        $state = Mastery::add($state, $d['ok']);
        $this->touched["$key:$grade"] = true;
        return [null, []];
    }

    // ------------------------------------------------------------------ helpers of the walk

    /** @return list<string> what is unlikely about earning $amount now */
    private function earnFlags(int $amount, int $max, array $e): array
    {
        $at = $this->at($e)[0];
        $flags = [];
        $amount <= $max || $flags[] = 'over_event_max';
        ($this->minutes[intdiv($at, 60000)] ?? 0) + $amount <= $this->rules->minuteMax() || $flags[] = 'over_minute';
        ($this->days[$this->dayOf($e)] ?? 0) + $amount <= $this->rules->dayMax() || $flags[] = 'over_day';
        // The same ceiling for the day the coins ARRIVE, whatever day the events name: a made-up date gets around the line above, not this one.
        $this->got['coins'] + $this->add['coins'] + $amount <= $this->rules->dayMax() || $flags[] = 'over_today';
        return $flags;
    }

    /** Adds coins. False: the wallet is as full as a wallet gets, and nothing was added. */
    private function earn(array $e, int $amount, string $source, string $ref, string $grant, array $flags, string $game = ''): bool
    {
        if ($this->balance + $amount > self::WALLET_MAX) {
            return false;
        }
        $this->balance += $amount;
        $this->earned += $amount;
        $this->add['coins'] += $amount;
        $minute = intdiv($e['at'], 60000);
        $this->minutes[$minute] = ($this->minutes[$minute] ?? 0) + $amount;
        $this->days[$e['day']] = ($this->days[$e['day']] ?? 0) + $amount;
        $this->rows['wallet_ledger'][] = [$this->user, $grant, 'earn', $source, $amount, null, $this->balance, self::marks2($flags, $e), $ref,
            Clock::sql($e['at']), $this->now];
        $this->day($e['day'], 'coins_earned', $amount);
        if (isset(Catalog::payouts()[$game])) {
            $this->game($e['day'], $game, 'coins', $amount);
        }
        $this->seenOn($e);
        return true;
    }

    private function claim(string $key, array $e, bool $forever, int $coins = 0): void
    {
        $this->claims[$key] = $coins;
        $this->rows['once_claims'][] = [$this->user, $key, $e['day'], (int) $forever, $coins, $e['bin'], Clock::sql($e['at'])];
    }

    public static function collectKey(array $d, string $day): string
    {
        return 'c:' . ($d['scope'] === 'ever' ? '*' : $day) . ':' . $d['key'];
    }

    /** Adds to one of the child's totals of a school day (daily_student_stats). */
    private function day(string $day, string $column, int $n): void
    {
        $this->perDay[$day] ??= array_fill_keys(array_keys(self::DAY_COLUMNS), 0) + ['first' => null, 'last' => null];
        $this->perDay[$day][$column] += $n;
    }

    /** The same for one game on that day (daily_game_stats). */
    private function game(string $day, string $game, string $column, int $n): void
    {
        $this->perGame["$day|$game"] ??= array_fill_keys(array_keys(self::GAME_COLUMNS), 0);
        $this->perGame["$day|$game"][$column] += $n;
    }

    /** The first and last moment the child was seen doing something on a school day. */
    private function seenOn(array $e): void
    {
        $this->day($e['day'], 'answers', 0);
        $day = &$this->perDay[$e['day']];
        $at = Clock::sql($e['at']);
        $day['first'] = $day['first'] === null ? $at : min($day['first'], $at);
        $day['last'] = $day['last'] === null ? $at : max($day['last'], $at);
    }

    private static function marks(int $n): string
    {
        return implode(', ', array_fill(0, max(1, $n), '?'));
    }

    // ------------------------------------------------------------------ after: one statement of many rows for each table

    private function write(): void
    {
        $db = $this->db;
        $u = $this->user;
        $r = $this->rows + array_fill_keys(['sync_events', 'sync_flags', 'wallet_ledger', 'inventory', 'once_claims', 'game_sessions', 'answer_events', 'answer_details'], []);
        if (!$r['sync_events']) {
            return;
        }
        $this->insert('sync_events', 'user_id, eid, result, reason, received_at', $r['sync_events']);
        $this->insert('sync_flags', 'user_id, eid, kind, reasons, enforced, amount, payload, occurred_at, received_at', $r['sync_flags']);
        $db->run('INSERT INTO sync_days (user_id, day, events, bytes, coins, santa, flags) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE
            events = LEAST(events + VALUES(events), 65535), bytes = LEAST(bytes + VALUES(bytes), 4000000000), coins = LEAST(coins + VALUES(coins), 4000000000),
            santa = LEAST(santa + VALUES(santa), 65535), flags = LEAST(flags + VALUES(flags), 65535)', [$u, $this->today, ...array_values($this->add)]);

        if ($r['wallet_ledger']) {
            $before = $this->balance - $this->earned + $this->spent;
            $this->insert('wallet_ledger', 'user_id, grant_id, kind, source, amount, requested, balance_after, flags, ref_id, occurred_at, created_at', $r['wallet_ledger']);
            // Names the balance that was read under the lock: were it ever another, nothing is written and the batch fails whole.
            $done = $db->run('UPDATE wallets SET balance = ?, lifetime_earned = LEAST(lifetime_earned + ?, 4000000000), lifetime_spent = LEAST(lifetime_spent + ?, 4000000000),
                rev = rev + 1, updated_at = ? WHERE user_id = ? AND balance = ?', [$this->balance, $this->earned, $this->spent, $this->now, $u, $before]);
            if ($done !== 1) {
                throw new \RuntimeException('The wallet changed under its own lock.');
            }
        }
        if ($this->buys) {
            // The item and the row that paid for it, in one statement (inventory.ledger_id).
            $db->run("INSERT INTO inventory (user_id, item_id, source, ledger_id, acquired_at) SELECT user_id, ref_id, 'purchase', id, occurred_at FROM wallet_ledger
                WHERE user_id = ? AND grant_id IN (" . self::marks(count($this->buys)) . ')', [$u, ...$this->buys]);
        }
        $this->insert('inventory', 'user_id, item_id, source, acquired_at', $r['inventory']);
        $this->insert('once_claims', 'user_id, claim_key, local_day, forever, coins, eid, claimed_at', $r['once_claims']);
        $this->insert('game_sessions', 'user_id, class_id, client_sid, game_id, started_at, local_day, duration_s, quit, score, right_first, total_q, coins', $r['game_sessions']);
        $this->writeAnswers($r['answer_events'], $r['answer_details']);
        $this->writeTotals();
    }

    private function writeAnswers(array $answers, array $details): void
    {
        if (!$answers) {
            return;
        }
        $this->insert('answer_events', 'user_id, eid, class_id, occurred_at, local_day, skill_key, standard_code, subject, question_grade, item_id, correct_first,
            final_correct, attempts, timed_out, rushed, no_answer, response_ms, workspace_ms, hints_used, whiteboard, read_aloud, response_type, picked, second_picked,
            error_tag, error_tag2, game_id, ctx, client_sid, flags, received_at', $answers);
        if ($details) {
            // The rows' own numbers are needed for the question texts. Asked for, not guessed from the last one.
            $rows = [];
            foreach ($this->db->all('SELECT id, eid FROM answer_events WHERE user_id = ? AND eid IN (' . self::marks(count($details)) . ')', [$this->user, ...array_keys($details)]) as $row) {
                $rows[] = [$row['id'], ...$details[$row['eid']]];
            }
            $this->insert('answer_details', 'answer_id, question_text, choices, right_answer', $rows);
        }
        $rows = [];
        foreach (array_keys($this->touched) as $at) {
            $s = $this->skills[$at];
            $rows[] = [$this->user, $s['skill_key'], $s['question_grade'], $s['right_total'], $s['total_total'], $s['ew_right'], $s['ew_total'], $s['counted_total'], $s['band'],
                $s['last_seen_day'], $s['days_seen'], $this->now];
        }
        $this->insert('skill_state', 'user_id, skill_key, question_grade, right_total, total_total, ew_right, ew_total, counted_total, band, last_seen_day, days_seen, updated_at',
            $rows, 'right_total = VALUES(right_total), total_total = VALUES(total_total), ew_right = VALUES(ew_right), ew_total = VALUES(ew_total),
            counted_total = VALUES(counted_total), band = VALUES(band), last_seen_day = VALUES(last_seen_day), days_seen = VALUES(days_seen), updated_at = VALUES(updated_at)');
    }

    /** The daily totals: one upsert per table, each row the sum of this batch for its key. A counter stops at the top of its column. */
    private function writeTotals(): void
    {
        $class = $this->who['class_id'];
        $add = fn (array $caps): string => implode(', ', array_map(fn ($c, $cap) => "$c = LEAST($c + VALUES($c), $cap)", array_keys($caps), $caps));
        $capped = fn (array $sums, array $caps): array => array_map(fn ($c, $cap) => min($sums[$c], $cap), array_keys($caps), $caps);

        $rows = [];
        foreach ($this->perSkill as $at => $s) {
            [$day, $key, $grade] = explode('|', $at);
            $rows[] = [$this->user, $day, $class, (int) $key, (int) $grade, ...$capped($s, self::SKILL_COLUMNS)];
        }
        $this->insert('daily_skill_stats', 'user_id, local_day, class_id, skill_key, question_grade, ' . implode(', ', array_keys(self::SKILL_COLUMNS)), $rows, $add(self::SKILL_COLUMNS));

        $rows = [];
        foreach ($this->perDay as $day => $s) {
            $rows[] = [$this->user, $day, $class, ...$capped($s, self::DAY_COLUMNS), $s['first'], $s['last']];
        }
        $this->insert('daily_student_stats', 'user_id, local_day, class_id, ' . implode(', ', array_keys(self::DAY_COLUMNS)) . ', first_seen_at, last_seen_at', $rows,
            $add(self::DAY_COLUMNS) . ', first_seen_at = LEAST(COALESCE(first_seen_at, VALUES(first_seen_at)), COALESCE(VALUES(first_seen_at), first_seen_at)),
            last_seen_at = GREATEST(COALESCE(last_seen_at, VALUES(last_seen_at)), COALESCE(VALUES(last_seen_at), last_seen_at))');

        $rows = [];
        foreach ($this->perGame as $at => $s) {
            [$day, $game] = explode('|', $at);
            $rows[] = [$this->user, $day, $class, $game, ...$capped($s, self::GAME_COLUMNS)];
        }
        $this->insert('daily_game_stats', 'user_id, local_day, class_id, game_id, ' . implode(', ', array_keys(self::GAME_COLUMNS)), $rows, $add(self::GAME_COLUMNS));

        $rows = [];
        foreach ($this->gameStats as $game => $g) {
            $rows[] = [$this->user, $game, $g['plays'], $g['best'], $g['secs'], $g['last']];
        }
        $this->insert('game_stats', 'user_id, game_id, plays, best_score, total_secs, last_played_at', $rows, 'plays = LEAST(plays + VALUES(plays), 4000000000),
            best_score = GREATEST(best_score, VALUES(best_score)), total_secs = LEAST(total_secs + VALUES(total_secs), 4000000000),
            last_played_at = GREATEST(COALESCE(last_played_at, VALUES(last_played_at)), VALUES(last_played_at))');
    }

    /** One INSERT for all the rows. @param list<list<mixed>> $rows @param string $onTwice what to do when the key is there already */
    private function insert(string $table, string $columns, array $rows, string $onTwice = ''): void
    {
        if (!$rows) {
            return;
        }
        $one = '(' . self::marks(count($rows[0])) . ')';
        $this->db->run("INSERT INTO $table ($columns) VALUES " . implode(', ', array_fill(0, count($rows), $one)) . ($onTwice === '' ? '' : " ON DUPLICATE KEY UPDATE $onTwice"),
            array_merge(...array_map('array_values', $rows)));
    }
}
