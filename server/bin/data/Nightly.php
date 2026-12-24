<?php
declare(strict_types=1);

namespace SnowDay\Bin;

use SnowDay\Classes\{Agreement, Enrollments, Work};
use SnowDay\Core\{Db, PrivateConfig};
use SnowDay\Owner\WaitingCleanup;

/**
 * The nightly housekeeping (PLAT-83, D34). Every step stands alone: it counts what is due, removes it unless this is a dry run,
 * and gives back numbers. A second run finds nothing left to do. The days are those of legal/retention.html; change both.
 */
final class Nightly
{
    public const SESSION_DAYS = 7;            // after a session ended
    public const NETWORK_DAYS = 30;           // the scrambled network address in sessions and audit_log
    public const ERROR_DAYS = 30;
    public const ANSWER_DAYS = 90;            // D34
    public const GAME_DAYS = 180;
    public const IDLE_DAYS = 90;              // a child with no class
    public const NO_CODE_DAYS = 30;           // a "No, I'm here to play" account that never entered a code (D10)
    public const CLOSED_DAYS = 30;            // users.status = deleted
    public const AUDIT_YEARS = 2;
    public const AGREEMENT_YEARS = 2;         // a parent's agreement, after the child's account is gone. The page is silent while classes at home are closed; docs/legal-home-class.html has the words
    public const SMALL_STATE_S = 600;         // move.* and nonce.* in app_kv
    private const CHUNK = 5000;

    private float $end;

    public function __construct(private readonly PrivateConfig $config, private readonly Db $db, private readonly int $now, private readonly bool $dry, float $seconds, private readonly bool $accept = false)
    {
        $this->end = microtime(true) + $seconds;
    }

    /**
     * name => method, in this order. Idle accounts come before classes: a child whose class goes tonight is looked at tomorrow.
     * @return array<string,string>
     */
    public static function steps(): array
    {
        return ['sessions' => 'sessions', 'waiting adults' => 'waiting', 'join requests' => 'requests', 'agreements' => 'agreements', 'unused accounts' => 'accounts', 'end of the school year' => 'yearEnd',
            'classes past their 30 days' => 'classes', 'rows of nobody' => 'orphans', 'old answers' => 'answers', 'old games' => 'games', 'totals without a class' => 'classless',
            'crash reports' => 'errors', 'small state' => 'state', 'try counters' => 'counters', 'network addresses' => 'networks', 'record of changes' => 'audit',
            'files with children\'s data' => 'files', 'seen events' => 'sync', 'coin check' => 'coins'];
    }

    private function ago(int $seconds): string
    {
        return gmdate('Y-m-d H:i:s', $this->now - $seconds);
    }

    /** The school day so many days ago, in the site's time zone. */
    private function dayAgo(int $days): string
    {
        return (new \DateTimeImmutable("@$this->now"))->setTimezone(new \DateTimeZone($this->config->get('default_tz') ?? 'UTC'))->modify("-$days days")->format('Y-m-d');
    }

    private function hurry(): void
    {
        if (microtime(true) > $this->end) {
            throw new \RuntimeException('Time ran out. The next run goes on from here.');
        }
    }

    /** Remove rows, 5,000 at a time so that no statement runs long on shared hosting. */
    private function drop(string $table, string $where, array $values): int
    {
        if ($this->dry) {
            return (int) $this->db->one("SELECT COUNT(*) AS n FROM $table WHERE $where", $values)['n'];
        }
        $all = 0;
        do {
            $this->hurry();
            $n = $this->db->run("DELETE FROM $table WHERE $where LIMIT " . self::CHUNK, $values);
            $all += $n;
        } while ($n === self::CHUNK);
        return $all;
    }

    // ---------- the steps. Each gives back name => number ----------

    public function sessions(): array
    {
        $old = $this->ago(self::SESSION_DAYS * 86400);
        return ['half_signed_in' => $this->drop('sessions', "kind = 'pre' AND abs_expires_at < ?", [$this->ago(0)]),
            'ended' => $this->drop('sessions', "kind <> 'pre' AND (abs_expires_at < ? OR idle_expires_at < ? OR revoked_at < ?)", [$old, $old, $old])];
    }

    /** bin/clean_waiting.php's work. */
    public function waiting(): array
    {
        if ($this->dry) {
            $n = $this->db->one("SELECT COUNT(*) AS n FROM users u WHERE u.role IN ('teacher', 'parent') AND u.approval IN ('pending', 'revoked') AND u.status <> 'deleted'
                AND u.created_at < ? AND NOT " . WaitingCleanup::KEPT, [$this->ago(WaitingCleanup::DAYS * 86400)])['n'];
            return ['accounts' => (int) $n, 'presets' => (int) $this->db->one("SELECT COUNT(*) AS n FROM role_preassignments
                WHERE expires_at <= ? OR email_hmac IN (SELECT email_hmac FROM users WHERE role <> 'student' AND email IS NOT NULL)", [$this->ago(0)])['n']];
        }
        $done = WaitingCleanup::run($this->db, $this->now, max(1, $this->end - microtime(true)));
        if (!$done['finished']) {
            throw new \RuntimeException('Time ran out. The next run goes on from here.');
        }
        return ['accounts' => $done['accounts'], 'presets' => $done['presets'], 'left_alone' => $done['skipped']];
    }

    /** A request no teacher answered in time ends, as if it had never been made. */
    public function requests(): array
    {
        $days = $this->config->get('join_request_days');
        $since = $this->ago((is_int($days) && $days > 0 ? $days : 14) * 86400);
        $due = $this->db->all("SELECT class_id, user_id FROM enrollments WHERE status = 'pending' AND joined_at <= ? ORDER BY class_id, user_id", [$since]);
        $n = 0;
        foreach ($this->dry ? [] : $due as ['class_id' => $class, 'user_id' => $user]) {
            $this->hurry();
            $n += (int) Work::run($this->db, function (Db $db) use ($class, $user, $since): bool {
                Work::lockClass($db, $class);
                $db->one('SELECT id FROM users WHERE id = ? FOR UPDATE', [$user]);
                $row = Enrollments::find($db, $class, $user);          // asked again: the child may have asked anew, or been let in
                if (($row['status'] ?? '') !== 'pending' || $row['joined_at'] > $since) {
                    return false;
                }
                Enrollments::dropRequest($db, $class, $user);
                return true;
            });
        }
        return ['expired' => $this->dry ? count($due) : $n];
    }

    /**
     * Children without a class. Not one whose class was archived and can still come back: restore() must find them. Not one who
     * waits for a teacher's yes.
     */
    private const LOOSE = "u.role = 'student' AND u.status <> 'deleted'
        AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = u.id AND e.status IN ('active', 'pending'))
        AND NOT EXISTS (SELECT 1 FROM enrollments a JOIN classes c ON c.id = a.class_id WHERE a.user_id = u.id AND a.end_reason = 'class_archived' AND c.status = 'archived')";

    public function accounts(): array
    {
        $kinds = [
            // The student side of the role question: "No, I'm here to play", and never a code.
            'no_code' => [self::LOOSE . " AND u.needs_code = 1 AND u.role_source = 'question' AND u.created_at < ?", [$this->ago(self::NO_CODE_DAYS * 86400)]],
            // last_login_at too: a session of an older copy may not have written the day.
            'idle' => [self::LOOSE . " AND COALESCE(u.last_active_day, DATE(u.created_at)) < ? AND COALESCE(u.last_login_at, u.created_at) < ?
                AND NOT (u.needs_code = 1 AND u.role_source = 'question' AND u.created_at < ?)", [$this->dayAgo(self::IDLE_DAYS), $this->ago(self::IDLE_DAYS * 86400), $this->ago(self::NO_CODE_DAYS * 86400)]],
            'closed' => ["u.status = 'deleted' AND u.role <> 'owner' AND u.deleted_at < ? AND NOT EXISTS (SELECT 1 FROM classes c WHERE c.owner_user_id = u.id)", [$this->ago(self::CLOSED_DAYS * 86400)]],
        ];
        $done = [];
        foreach ($kinds as $kind => [$where, $values]) {
            $due = array_column($this->db->all("SELECT u.id FROM users u WHERE $where ORDER BY u.id", $values), 'id');
            $done[$kind] = $this->dry ? count($due) : 0;
            foreach ($this->dry ? [] : $due as $id) {
                $this->hurry();
                // Asked again just before: they may have signed in a moment ago.
                if ($this->db->one("SELECT u.id FROM users u WHERE u.id = ? AND $where", [$id, ...$values]) !== null) {
                    ChildData::delete($this->db, $id, $kind, $this->now, 'system');
                    $done[$kind]++;
                }
            }
        }
        return $done;
    }

    /** The last day of an agreement whose child is gone today. */
    public static function keepAgreement(int $now): string
    {
        return (new \DateTimeImmutable("@$now"))->modify('+' . self::AGREEMENT_YEARS . ' years')->format('Y-m-d');
    }

    /**
     * Agreements of parents (PLAT-80), in this order.
     * - One whose parent's account is gone or no parent's any more, or whose child is in no class of theirs, ends.
     * - One that was taken back, and is not in the list outside the database yet, is written there (TakenBack).
     * - A player whose deletion the parent's "I take it back" began and could not finish goes now, not after the 30 days of other closed accounts.
     * - One whose child is gone, whichever way, gets its last day; after that day it goes.
     */
    public function agreements(): array
    {
        $end = $this->dry ? Agreement::countEnding($this->db)
            : ['all' => Agreement::endOfParent($this->db, null, $this->ago(0)) + Agreement::endLoose($this->db, null, $this->ago(0)), 'with_child' => 0];
        $unnoted = TakenBack::unnoted($this->db);
        foreach ($this->dry ? [] : $unnoted as $a) {
            TakenBack::note($this->db, (int) $a['parent_no'], (int) $a['child_no'], $a['withdrawn_at']);
        }
        $begun = "SELECT u.id FROM users u WHERE u.role = 'student' AND u.status = 'deleted' AND EXISTS (SELECT 1 FROM parent_agreements a WHERE a.child_no = u.id AND a.withdrawn_at = u.deleted_at)";
        $due = array_column($this->db->all("$begun ORDER BY u.id"), 'id');
        foreach ($this->dry ? [] : $due as $id) {
            $this->hurry();
            if ($this->db->one("$begun AND u.id = ?", [$id]) !== null) {
                ChildData::delete($this->db, (int) $id, 'agreement_withdrawn', $this->now, 'system');
            }
        }
        $alone = 'keep_until IS NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = parent_agreements.child_no)';
        return ['ended' => $end['all'], 'noted' => count($unnoted) + $end['with_child'], 'players' => count($due),
            'without_a_child' => $this->dry ? (int) $this->db->one("SELECT COUNT(*) AS n FROM parent_agreements WHERE $alone")['n']
                : $this->db->run("UPDATE parent_agreements SET keep_until = ? WHERE $alone", [self::keepAgreement($this->now)]),
            'old' => $this->drop('parent_agreements', 'keep_until < ?', [gmdate('Y-m-d', $this->now)])];
    }

    /**
     * July 31 (D34): a class of the year that is over is archived, unless its teacher chose "keep for next year". A kept class
     * starts its next school year, and the choice is open again for the year after.
     */
    public function yearEnd(): array
    {
        $done = ['archived' => 0, 'kept' => 0];
        foreach ($this->db->all("SELECT id, tz, school_year, keep_next_year FROM classes WHERE status = 'active' ORDER BY id") as $c) {
            if (ClassData::day($c['tz'], $this->now) < ((int) $c['school_year'] + 1) . '-07-31') {
                continue;
            }
            $this->hurry();
            if ($c['keep_next_year']) {
                $done['kept'] += $this->dry ? 1 : $this->db->run("UPDATE classes SET school_year = school_year + 1, keep_next_year = 0, updated_at = ?
                    WHERE id = ? AND status = 'active' AND school_year = ? AND keep_next_year = 1", [$this->ago(0), $c['id'], $c['school_year']]);
            } else {
                $done['archived'] += (int) ($this->dry || ClassData::archive($this->db, $c['id'], $this->now, 'system'));
            }
        }
        return $done;
    }

    /** Archived for 30 days, or deleted by the teacher and not finished. */
    public function classes(): array
    {
        $done = ['deleted' => 0];
        foreach ($this->db->all("SELECT id, tz, status, purge_after FROM classes WHERE status IN ('archived', 'deleted') ORDER BY id") as $c) {
            // The same day as in ClassCalls::restore(): on the last day it can still come back.
            if ($c['status'] === 'archived' && ($c['purge_after'] === null || $c['purge_after'] >= ClassData::day($c['tz'], $this->now))) {
                continue;
            }
            $this->hurry();
            if (!$this->dry) {
                ClassData::markDeleted($this->db, $c['id'], $this->now, 'system');
                if (($this->db->one('SELECT status FROM classes WHERE id = ?', [$c['id']])['status'] ?? '') !== 'deleted') {
                    continue;                                   // restored a moment ago
                }
                if (!ClassData::purge($this->db, $c['id'], $this->end - microtime(true), $this->now, 'system')) {
                    $this->hurry();
                    throw new \RuntimeException('A class was not finished. The next run goes on from here.');
                }
            }
            $done['deleted']++;
        }
        return $done;
    }

    /**
     * What belongs to a child, a class or a grown-up who is not there any more. After "back" an older release may have deleted somebody without
     * knowing every table (docs/RELEASE.md, part 4); this job is the newer release's. "sweep.due" is set by "back" and seen by /health.
     */
    public function orphans(): array
    {
        $found = ChildData::sweep($this->db, $this->dry, $this->hurry(...));
        $this->dry || $this->db->run("DELETE FROM app_kv WHERE k = 'sweep.due'");
        return ['rows' => array_sum($found)] + $found;
    }

    public function answers(): array
    {
        return ['answers' => $this->drop('answer_events', 'local_day < ?', [$this->dayAgo(self::ANSWER_DAYS)])];
    }

    public function games(): array
    {
        return ['games' => $this->drop('game_sessions', 'local_day < ?', [$this->dayAgo(self::GAME_DAYS)])];
    }

    /** Daily totals of children with no class go on the same date as those of the classes: 30 days after July 31. */
    public function classless(): array
    {
        $day = $this->dayAgo(ClassData::RESTORE_DAYS);
        $year = (int) substr($day, 0, 4) - (substr($day, 5) > '07-31' ? 0 : 1);
        $done = [];
        foreach (['daily_skill_stats', 'daily_student_stats', 'daily_game_stats'] as $table) {
            $done[$table] = $this->drop($table, 'class_id = 0 AND local_day < ?', ["$year-08-01"]);
        }
        return $done;
    }

    public function errors(): array
    {
        return ['reports' => $this->drop('client_errors', 'last_at < ?', [$this->ago(self::ERROR_DAYS * 86400)])];
    }

    /** Open questions "move to the other class?" and the numbers for Google's button. */
    public function state(): array
    {
        return ['rows' => $this->drop('app_kv', "(k LIKE 'move.%' OR k LIKE 'nonce.%') AND updated_at < ?", [$this->ago(self::SMALL_STATE_S)])];
    }

    /** The longest window is a day, so a row that began a day ago counts nothing any more. */
    public function counters(): array
    {
        return ['rows' => $this->drop('rate_limits', 'window_start < ?', [$this->now - 86400])];
    }

    public function networks(): array
    {
        $done = [];
        foreach (['sessions', 'audit_log'] as $table) {
            $where = 'ip_hmac IS NOT NULL AND created_at < ?';
            $values = [$this->ago(self::NETWORK_DAYS * 86400)];
            $done[$table] = $this->dry ? (int) $this->db->one("SELECT COUNT(*) AS n FROM $table WHERE $where", $values)['n']
                : $this->db->run("UPDATE $table SET ip_hmac = NULL WHERE $where", $values);
        }
        return $done;
    }

    public function audit(): array
    {
        return ['lines' => $this->drop('audit_log', 'created_at < ?',
            [(new \DateTimeImmutable("@$this->now"))->modify('-' . self::AUDIT_YEARS . ' years')->format('Y-m-d H:i:s')])];
    }

    /** Exports nobody took away, and the copies a restore makes. deletions.log is never shortened. */
    public function files(): array
    {
        return Exports::prune($this->now, $this->dry);
    }

    public const CLOCK_H = 36;
    private const SLACK_S = 600;                  // two clocks never agree to the second, and a host puts its own right now and then

    /** What this computer says about the time. "boot" and "up": which start of the machine, and seconds since; null where the host hides it. */
    public static function readClocks(Db $db): array
    {
        $up = @file_get_contents('/proc/uptime');
        $boot = @file_get_contents('/proc/sys/kernel/random/boot_id');
        return ['php' => time(), 'db' => (int) $db->one('SELECT UNIX_TIMESTAMP(UTC_TIMESTAMP()) AS t')['t'],
            'boot' => is_string($up) && is_string($boot) ? substr(hash('sha256', trim($boot)), 0, 16) : null, 'up' => is_string($up) ? (int) $up : null];
    }

    /** The newest time any row carries, or null in an empty database. */
    public static function newest(Db $db): ?int
    {
        $newest = null;
        foreach (['users' => 'GREATEST(created_at, COALESCE(last_login_at, created_at))', 'classes' => 'updated_at', 'sessions' => 'last_seen_at', 'answer_events' => 'received_at',
            'audit_log' => "CASE WHEN actor_role <> 'system' THEN created_at END"] as $table => $time) {
            $at = $db->one("SELECT MAX($time) AS t FROM $table")['t'];
            $at === null || $newest = max($newest ?? 0, (int) strtotime("$at UTC"));
        }
        return $newest;
    }

    /** What a believed run leaves for the next one. "exact": it worked with the clock itself, not with an earlier moment to be safe. */
    public static function note(array $c, int $time): array
    {
        return ['at' => $time, 'boot' => $c['boot'], 'up' => $c['up'], 'exact' => $time >= min($c['php'], $c['db']) - self::SLACK_S];
    }

    /**
     * The time to work with, or why no clock here is believed. With a wrong clock everything would look old, so in doubt nothing is
     * removed, nothing is remembered, and somebody has to look. $good is what the last BELIEVED run noted; a refused one notes nothing,
     * so however many wrong runs follow each other, the next is measured against the same good time.
     * - The computer and its database must agree.
     * - Not before the last good run, nor more than 36 hours after it.
     * - Not more time gone by than the machine has been running since, where it says so: wrong clocks that creep are seen too.
     * - Not before the newest row. The very first run has no good time to go by, so it works as if it were the moment of the newest
     *   row: that moment has surely been. More than 36 hours after that row it stops as well.
     * @param array{php:int, db:int, boot:?string, up:?int} $c @param ?array{at:int, boot:?string, up:?int, exact:bool} $good from note()
     * @return array{int, string} unix seconds, and "" or the reason to stop
     */
    public static function clock(array $c, ?array $good, ?int $newest, bool $accept = false): array
    {
        $say = fn (int $t): string => gmdate('Y-m-d H:i', $t) . ' UTC';
        $now = min($c['php'], $c['db']);
        if (abs($c['php'] - $c['db']) > self::SLACK_S) {
            return [$now, "This computer says it is {$say($c['php'])}, but its database says {$say($c['db'])}. One of them is wrong. Tell the host; no option helps here."];
        }
        if ($accept) {
            return [$now, ''];
        }
        if ($newest !== null && $now < $newest - self::SLACK_S) {
            return [$now, "This computer says it is {$say($now)}, but the newest entry in the database is from {$say($newest)}."];
        }
        if ($good === null) {
            return $newest === null ? [$now, ''] : [min($now, $newest), $now > $newest + self::CLOCK_H * 3600
                ? "This is the first run. This computer says it is {$say($now)}, but the newest entry in the database is from {$say($newest)}, more than " . self::CLOCK_H . ' hours ago.' : ''];
        }
        $gone = $now - $good['at'];
        $ran = $c['boot'] !== null && $c['boot'] === $good['boot'] && $c['up'] !== null && $good['up'] !== null ? $c['up'] - $good['up'] : null;
        // The last good time plus what the machine has run since: the true time is never less. So this is as late as the job may work,
        // unless a newer row proves more. Where the host hides it, or after a restart, the 36 hours are all there is.
        $time = $ran === null ? $now : min($now, max($good['at'] + $ran, $newest ?? 0));
        return [$time, match (true) {
            $gone < -self::SLACK_S => "This computer says it is {$say($now)}, but the last good run was later: {$say($good['at'])}.",
            $gone > self::CLOCK_H * 3600 => "This computer says it is {$say($now)}, but the last good run was {$say($good['at'])}, more than " . self::CLOCK_H . ' hours ago.',
            $ran !== null && $good['exact'] && $gone > $ran + self::SLACK_S => "This computer says it is {$say($now)}, " . round($gone / 3600) . ' hours after the last good run, but it has been running for only ' . round($ran / 3600) . ' hours since then.',
            default => '',
        }];
    }

    /** The sync's own rows (P-09): it keeps to the database's clock and to a mark of its own, so it is told when somebody has looked. */
    public function sync(): array
    {
        if (!class_exists(\SnowDay\Sync\Retention::class)) {
            return ['not_built_yet' => 1];
        }
        if ($this->dry) {
            return ['not_counted' => 1];
        }
        $done = ['sync_events' => 0, 'sync_flags' => 0, 'once_claims' => 0, 'sync_days' => 0];
        do {
            $this->hurry();
            $now = \SnowDay\Sync\Retention::purge($this->db, $this->accept);
            if (($now['held'] ?? '') === 'clock_jumped') {
                throw new \RuntimeException('The sync does not believe the clock and kept everything. If the date is right, run the job with --accept-clock-jump.');
            }
            unset($now['held']);
            foreach ($now as $table => $n) {
                $done[$table] = ($done[$table] ?? 0) + $n;
            }
        } while (in_array(self::CHUNK, $now, true));
        return $done;
    }

    /** Only looks: a wallet that is not the sum of its ledger means a fault in the code, or that somebody changed rows by hand. */
    public function coins(): array
    {
        $n = (int) $this->db->one('SELECT COUNT(*) AS n FROM wallets w LEFT JOIN (SELECT user_id, SUM(amount) AS s FROM wallet_ledger GROUP BY user_id) l
            ON l.user_id = w.user_id WHERE w.balance <> COALESCE(l.s, 0)')['n'];
        return ['wallets_that_do_not_add_up' => $n];
    }
}
