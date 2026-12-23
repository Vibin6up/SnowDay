<?php
declare(strict_types=1);

namespace SnowDay\Bin;

use SnowDay\Classes\{Agreement, Work};
use SnowDay\Core\Db;

/**
 * A parent took an agreement back (PLAT-80). That has to survive a restored backup as a deletion does: it is noted in deletions.log, two account
 * numbers and the time, and delete_student.php --again does it once more.
 */
final class TakenBack
{
    /** Nothing when the child's account is gone: then its own deletion is noted. */
    public static function note(Db $db, int $parent, int $child, string $at): void
    {
        $user = $db->one('SELECT public_id, created_at FROM users WHERE id = ?', [$child]);
        $user === null || Deletions::note('agreement', $child, $user['public_id'], $user['created_at'], (int) strtotime("$at UTC"), ['parent' => $parent]);
    }

    /** Those whose note could not be written at the time. @return list<array{parent_no: int, child_no: int, withdrawn_at: string}> */
    public static function unnoted(Db $db): array
    {
        $rows = $db->all('SELECT a.parent_no, a.child_no, a.withdrawn_at FROM parent_agreements a JOIN users u ON u.id = a.child_no WHERE a.withdrawn_at IS NOT NULL AND a.keep_until IS NULL ORDER BY a.id');
        $key = fn (int|string $parent, int|string $child, string $at): string => "$parent $child $at";
        $have = [];
        foreach ($rows ? Deletions::all() : [] as $line) {
            $line['kind'] === 'agreement' && $have[$key($line['parent'] ?? 0, $line['id'], $line['at'])] = true;
        }
        return array_values(array_filter($rows, fn (array $r): bool => !isset($have[$key($r['parent_no'], $r['child_no'], $r['withdrawn_at'])])));
    }

    /** Is it undone in this database: does an agreement from before that time count, or is the child in the parent's family class without a newer one? */
    public static function isUndone(Db $db, array $line): bool
    {
        [$parent, $child, $at] = [(int) ($line['parent'] ?? 0), (int) $line['id'], (string) $line['at']];
        $user = $db->one('SELECT public_id FROM users WHERE id = ?', [$child]);
        if ($user === null || !hash_equals($line['mark'], hash('sha256', $user['public_id']))) {
            return false;                    // gone, or somebody new with an old number
        }
        $live = $db->all('SELECT agreed_at FROM parent_agreements WHERE parent_no = ? AND child_no = ? AND withdrawn_at IS NULL AND keep_until IS NULL', [$parent, $child]);
        $newer = array_filter($live, fn (array $a): bool => $a['agreed_at'] > $at);          // agreed again since
        return count($live) > count($newer) || (!$newer && Agreement::classesOf($db, $parent, $child) !== []);
    }

    /** Once more: the agreement is taken back at its old time, the child is out of the parent's family classes, and what they collected goes. */
    public static function again(Db $db, array $line, int $now): void
    {
        [$parent, $child, $at] = [(int) $line['parent'], (int) $line['id'], (string) $line['at']];
        Work::run($db, function (Db $db) use ($parent, $child, $at, $now): void {
            $classes = Agreement::classesOf($db, $parent, $child);
            foreach ($classes as $classId) {
                Work::lockClass($db, $classId);
            }
            Work::lockUser($db, $child);
            $db->run('UPDATE parent_agreements SET withdrawn_at = ? WHERE parent_no = ? AND child_no = ? AND withdrawn_at IS NULL AND keep_until IS NULL AND agreed_at <= ?', [$at, $parent, $child, $at]);
            if ($db->one('SELECT id FROM parent_agreements WHERE parent_no = ? AND child_no = ? AND withdrawn_at IS NULL AND keep_until IS NULL', [$parent, $child]) !== null) {
                return;                      // agreed again later, and that is in the backup too
            }
            Agreement::clear($db, $classes, $child, $parent, gmdate('Y-m-d H:i:s', $now));
            $db->run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [gmdate('Y-m-d H:i:s', $now), $child]);
            $db->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, details, created_at) VALUES ('owner', 'agreement.withdrawn', 'user', ?, ?, ?)",
                [$child, json_encode(['why' => 'after_restore']), gmdate('Y-m-d H:i:s', $now)]);
        });
    }
}
