<?php
declare(strict_types=1);

namespace SnowDay\Bin;

use SnowDay\Classes\{Enrollments, Purge, Work};
use SnowDay\Core\Db;
use SnowDay\System\CrashReports;

/** One class: find it, close it, collect it, delete it. For the command line only. */
final class ClassData
{
    public const RESTORE_DAYS = 30;           // as in Classes\ClassCalls

    /** @var list<string> exports that went with the classes deleted in this run */
    public static array $files = [];

    /** By public id, by code as the teacher sees it, or by its exact name when only one class has that name. */
    public static function find(Db $db, string $which): array
    {
        $code = strtoupper(str_replace('-', '', $which));
        $all = preg_match('/^[a-z0-9]{12}$/D', $which) ? $db->all('SELECT * FROM classes WHERE public_id = ?', [$which]) : [];
        $all = $all ?: (preg_match('/^[A-Z0-9]{6}$/D', $code) ? $db->all('SELECT * FROM classes WHERE join_code = ?', [$code]) : []);
        $all = $all ?: $db->all('SELECT * FROM classes WHERE name = ? ORDER BY id', [$which]);
        if (count($all) !== 1) {
            throw new \RuntimeException($all ? "More than one class is called \"$which\". Use the id:" . implode('', array_map(fn ($c) => "\n  {$c['public_id']}  {$c['name']}  ({$c['status']}, made {$c['created_at']})", $all))
                : "There is no class \"$which\". Give its id, its code or its exact name.");
        }
        return $all[0];
    }

    /** "2027-08-01": the day in the class's own time zone. */
    public static function day(string $tz, int $now, int $plus = 0): string
    {
        return (new \DateTimeImmutable("@$now"))->setTimezone(new \DateTimeZone($tz))->modify("+$plus days")->format('Y-m-d');
    }

    /**
     * What ClassCalls::archive() does, for a job without a caller. The log line has "sent_out", because restore() reads there who
     * comes back. False when the class is not active any more.
     */
    public static function archive(Db $db, int $id, int $now, string $actor): bool
    {
        return Work::run($db, function (Db $db) use ($id, $now, $actor): bool {
            $class = Work::lockClass($db, $id);
            if (($class['status'] ?? '') !== 'active') {
                return false;
            }
            $members = fn (): array => array_column($db->all("SELECT user_id FROM enrollments WHERE class_id = ? AND status = 'active' ORDER BY user_id", [$id]), 'user_id');
            foreach ($members() as $userId) {
                Work::lockUser($db, $userId);
            }
            $at = gmdate('Y-m-d H:i:s', $now);
            $out = $members();
            foreach ($out as $userId) {
                // ended_by must be an account: the class's owner. The log says that it was the system or the site's owner.
                Enrollments::end($db, $id, $userId, 'left', 'class_archived', (int) $class['owner_user_id'], $at);
                $db->run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [$at, $userId]);      // as the web call does
            }
            $db->run("UPDATE classes SET status = 'archived', join_code = NULL, archived_at = ?, purge_after = ?, updated_at = ? WHERE id = ?",
                [$at, self::day($class['tz'], $now, self::RESTORE_DAYS), $at, $id]);
            self::log($db, $actor, 'class.archived', $id, $now, ['sent_out' => $out]);
            return true;
        });
    }

    /** From here on the class is gone for every call; its rows go in purge(). */
    public static function markDeleted(Db $db, int $id, int $now, string $actor): void
    {
        Work::run($db, function (Db $db) use ($id, $now, $actor): void {
            $class = Work::lockClass($db, $id);
            if ($class === null || $class['status'] !== 'archived') {
                return;
            }
            $db->run("UPDATE classes SET status = 'deleted', purge_after = ?, updated_at = ? WHERE id = ?",
                [self::day($class['tz'], $now), gmdate('Y-m-d H:i:s', $now), $id]);
            self::log($db, $actor, 'class.deleted', $id, $now);
            $db->run('DELETE FROM class_staff WHERE class_id = ?', [$id]);
        });
    }

    /** Picture-password children who go with this class: step 1 of Purge, asked beforehand. @return list<int> */
    public static function goesWith(Db $db, int $id): array
    {
        $sql = preg_replace('/^DELETE FROM users/', 'SELECT id FROM users', Purge::STEPS['delete_class_1_roster_accounts'], 1);
        return array_column($db->all($sql . ' ORDER BY id', ['class_id' => $id, 'class_id2' => $id]), 'id');
    }

    /** True when the class is gone, false when time ran out; then the next run goes on. */
    public static function purge(Db $db, int $id, float $seconds, int $now, string $actor): bool
    {
        $end = microtime(true) + $seconds;
        // One by one, so that each leaves as completely as a child who is deleted alone. Purge would only drop the account.
        foreach (self::goesWith($db, $id) as $userId) {
            if (microtime(true) > $end) {
                return false;
            }
            self::$files = [...self::$files, ...ChildData::delete($db, $userId, 'class_deleted', $now, $actor)];
        }
        $class = $db->one('SELECT public_id, created_at FROM classes WHERE id = ?', [$id]);
        // Crash reports are written without names; this is for one that slipped through. Also the children who keep their account.
        CrashReports::sweep($db, array_column($db->all('SELECT u.display_name FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = ?', [$id]), 'display_name'),
            [$db->one('SELECT name FROM classes WHERE id = ?', [$id])['name'], $class['public_id']]);
        // Before the class goes, so that a run that stops here is finished by the next one.
        $db->run("UPDATE audit_log SET details = NULL WHERE class_id = ? AND action = 'settings.child'", [$id]);     // the grades and settings of its children
        Deletions::note('class', $id, $class['public_id'], $class['created_at'], $now);
        self::$files = [...self::$files, ...Exports::forget($class['public_id'])];
        return Purge::run($db, $id, max(0.1, $end - microtime(true)));
    }

    public static function log(Db $db, string $actor, string $action, int $id, int $now, array $details = []): void
    {
        $db->run("INSERT INTO audit_log (actor_role, action, class_id, target_type, target_id, details, created_at) VALUES (?, ?, ?, 'class', ?, ?, ?)",
            [$actor, $action, $id, $id, $details ? json_encode($details) : null, gmdate('Y-m-d H:i:s', $now)]);
    }

    /** @return array{class: array<string,mixed>, staff: list<string>, children: list<array<string,mixed>>} */
    public static function collect(Db $db, array $class): array
    {
        $id = (int) $class['id'];
        $strip = fn (array $row): array => array_diff_key($row, array_flip(['id', 'class_id', 'owner_user_id', 'updated_by', 'from_user_id', 'undone_by', 'join_code']));
        $out = ['class' => $strip($class)];
        $out['staff'] = array_map(fn ($s) => "{$s['display_name']} ({$s['staff_role']})",
            $db->all('SELECT u.display_name, s.staff_role FROM class_staff s JOIN users u ON u.id = s.user_id WHERE s.class_id = ? ORDER BY s.staff_role', [$id]));
        foreach (['class_settings', 'gifts'] as $table) {
            $out[$table] = array_map($strip, $db->all("SELECT * FROM $table WHERE class_id = ?", [$id]));
        }
        $out['class_skill_rules'] = $db->all('SELECT k.name AS skill, r.rule, r.until_day, r.updated_at FROM class_skill_rules r JOIN skills k ON k.skill_key = r.skill_key WHERE r.class_id = ?', [$id]);
        $out['children'] = [];
        foreach ($db->all("SELECT u.id, u.public_id, u.display_name, e.status FROM enrollments e JOIN users u ON u.id = e.user_id
            WHERE e.class_id = ? AND e.status <> 'pending' ORDER BY u.display_name, u.id", [$id]) as $child) {
            // A child who is in the class: everything. One who left: only what belongs to this class.
            $out['children'][] = ['id' => $child['public_id'], 'display_name' => $child['display_name'], 'in_class' => $child['status'],
                'data' => ChildData::collect($db, (int) $child['id'], $child['status'] === 'active' ? null : $id)];
        }
        return $out;
    }
}
