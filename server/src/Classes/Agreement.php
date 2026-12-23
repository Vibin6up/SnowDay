<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Core\{App, Call, Db, Fields};

/**
 * The parent's agreement (PLAT-80, D79, D108). In a family class (family_classes: one that a parent made) nobody is let in, gets pictures or
 * plays without a row of parent_agreements by the parent who owns it. In a school class the school agrees, and nothing here applies.
 */
final class Agreement
{
    /**
     * Does legal/privacy.html have the part for classes at home (id="home-class")? While it has not, there is nothing a parent could agree to,
     * and the server takes no agreement and no child into a family class, whatever the switches say. legal/check_legal.py compares this
     * with the page, both ways, so the two can only change together (docs/legal-home-class.html).
     */
    private const IN_POLICY = false;
    /** The version of legal/privacy.html that is agreed to. 1 is the pilot's page, which has no such part: nobody ever agreed to that. */
    public const VERSION = 2;
    /** The oldest version that still counts. Raise it only when every parent must agree again: until they do, their children cannot play. */
    public const OLDEST = 2;

    /** An agreement "a" that counts, besides that its parent must still be one. */
    private const COUNTS = 'a.withdrawn_at IS NULL AND a.keep_until IS NULL AND a.policy_version >= ' . self::OLDEST;

    /**
     * True for a child "u" who is in a family class now without that parent's agreement, as when OLDEST was raised. CookieSessions asks this
     * for every request of a child, so there is no way in that forgets it. In a school class it is false.
     */
    public const BLOCKED = "EXISTS (SELECT 1 FROM enrollments he JOIN family_classes hf ON hf.class_id = he.class_id JOIN classes hc ON hc.id = he.class_id
        JOIN users ho ON ho.id = hc.owner_user_id WHERE he.live_user = u.id
        AND NOT EXISTS (SELECT 1 FROM parent_agreements a WHERE a.child_no = u.id AND a.parent_no = ho.id AND ho.role = 'parent' AND " . self::COUNTS . '))';

    /** Tables with a child and a class in them. enrollments goes last. */
    private const OF_CLASS = ['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats',
        'student_settings', 'student_skill_rules', 'teacher_alerts', 'level_suggestions', 'enrollments'];

    /**
     * May family classes take new children? Only with the words in the privacy policy, and while the owner's switch "parents can be approved"
     * is on. Closed: no agreement, nobody let in, nobody added, and a class code stores nothing. Children who are in play on.
     */
    public static function isOpen(App $app): bool
    {
        // The tests, on a developer's computer only, may act as if the page had its part.
        $written = self::IN_POLICY || ($app->config->env === 'local' && $app->config->get('home_classes') === true);
        return $written && $app->flags->get('parent_approval') === true;
    }

    /** The agreement that counts, or null. @return array{id: int, policy_version: int, agreed_at: string, made_player: int}|null */
    public static function of(Db $db, int $parentId, int $childId): ?array
    {
        return $db->one("SELECT a.id, a.policy_version, a.agreed_at, a.made_player FROM parent_agreements a JOIN users p ON p.id = a.parent_no AND p.role = 'parent' AND p.status <> 'deleted'
            WHERE a.child_no = ? AND a.parent_no = ? AND " . self::COUNTS . ' ORDER BY a.id DESC LIMIT 1', [$childId, $parentId]);
    }

    /** May this child not be in this class, because its parent has not agreed? */
    public static function lacks(Db $db, int $classId, int $childId): bool
    {
        return Enrollments::isFamily($db, $classId)
            && self::of($db, (int) $db->one('SELECT owner_user_id FROM classes WHERE id = ?', [$classId])['owner_user_id'], $childId) === null;
    }

    /** The same for the class the child is in now. For the end of every sign-in: says it in words, where the session would only be dead. */
    public static function isBlocked(Db $db, int $childId): bool
    {
        return $db->one('SELECT u.id FROM users u WHERE u.id = ? AND ' . self::BLOCKED, [$childId]) !== null;
    }

    /** Only the parent who owns the class may add children to it, and only while family classes take any. The caller has asked isFamily(). */
    public static function mustBeOpen(Call $call, array $class): void
    {
        if ((int) $class['owner_user_id'] !== $call->caller->userId || $call->caller->role !== 'parent') {
            throw AgreementError::of('only_the_parent');
        }
        if (!self::isOpen($call->app)) {
            throw AgreementError::of('home_closed');
        }
    }

    /**
     * What the parent ticked: the version that was on the screen, and "I am the parent or legal guardian". @param array<string,mixed> $sent
     * @param string $at in front of the names of the fields
     */
    public static function readTick(Fields $f, array $sent, string $at = ''): int
    {
        $version = $sent['version'] ?? null;
        is_int($version) && $version > 0 && $version <= 65535 || $f->problem("{$at}version", 'Say which version of the privacy policy was read.');
        ($sent['guardian'] ?? null) === true || $f->problem("{$at}guardian", 'Please tick that you are the parent or legal guardian.');
        return is_int($version) ? $version : 0;
    }

    /**
     * Write it down. The caller holds the child's row, or has just made it.
     * @param bool $madePlayer the player is made with this agreement, so it goes with it (withdraw)
     */
    public static function record(Call $call, Db $db, int $classId, int $childId, int $version, bool $madePlayer = false): void
    {
        if ($version !== self::VERSION) {
            throw AgreementError::of('policy_changed');
        }
        $parent = (int) $call->caller->userId;
        if (self::of($db, $parent, $childId) !== null) {
            return;                                  // pressed twice
        }
        $db->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES (?, ?, ?, ?, ?)', [$parent, $childId, $version, (int) $madePlayer, Work::now()]);
        Work::audit($call, 'agreement.given', $classId, 'user', $childId, ['version' => $version]);
    }

    /**
     * The child is in this class now. If it is not a family class of the parent whose agreement made the player, the player is not that
     * parent's alone any more, for good, also when the other class is deleted later: taking back can never delete it again.
     */
    public static function entered(Db $db, int $classId, int $childId): void
    {
        $db->run('UPDATE parent_agreements SET made_player = 0 WHERE child_no = ? AND made_player = 1
            AND NOT EXISTS (SELECT 1 FROM classes c JOIN family_classes f ON f.class_id = c.id WHERE c.id = ? AND c.owner_user_id = parent_agreements.parent_no)', [$childId, $classId]);
    }

    /**
     * An agreement for a child who is not, was not and does not ask to be in any class of that parent: the request it was made for ended,
     * or the class is gone. It ends as well, or an old tick would let the child in one day, where the parent cannot even see it.
     */
    private const LOOSE = 'withdrawn_at IS NULL AND keep_until IS NULL AND NOT EXISTS (SELECT 1 FROM enrollments e JOIN classes c ON c.id = e.class_id
        WHERE e.user_id = parent_agreements.child_no AND c.owner_user_id = parent_agreements.parent_no AND (e.status IN (\'active\', \'pending\') OR e.ended_at IS NOT NULL))';

    public static function endLoose(Db $db, ?int $childId, string $now): int
    {
        return $db->run('UPDATE parent_agreements SET withdrawn_at = ? WHERE ' . ($childId === null ? '' : 'child_no = ? AND ') . self::LOOSE, $childId === null ? [$now] : [$now, $childId]);
    }

    private const NO_PARENT = "withdrawn_at IS NULL AND keep_until IS NULL AND NOT EXISTS (SELECT 1 FROM users p WHERE p.id = parent_agreements.parent_no AND p.role = 'parent' AND p.status <> 'deleted')";

    /** For the nightly job's dry run: how many the two methods around this would end. @return array{all: int, with_child: int} */
    public static function countEnding(Db $db): array
    {
        $n = $db->one('SELECT COUNT(*) AS n, COALESCE(SUM(EXISTS (SELECT 1 FROM users u WHERE u.id = child_no)), 0) AS c FROM parent_agreements WHERE (' . self::LOOSE . ') OR (' . self::NO_PARENT . ')');
        return ['all' => (int) $n['n'], 'with_child' => (int) $n['c']];
    }

    /** Nobody is there any more who agreed: the account is gone, or is not a parent's. Null: of everybody, for the nightly job. */
    public static function endOfParent(Db $db, ?int $parentId, string $now): int
    {
        return $parentId !== null ? $db->run('UPDATE parent_agreements SET withdrawn_at = ? WHERE parent_no = ? AND withdrawn_at IS NULL AND keep_until IS NULL', [$now, $parentId])
            : $db->run('UPDATE parent_agreements SET withdrawn_at = ? WHERE ' . self::NO_PARENT, [$now]);
    }

    /** The family classes of this parent the child is, was or asks to be in, lowest first, as Work wants them locked. @return list<int> */
    public static function classesOf(Db $db, int $parentId, int $childId): array
    {
        return array_map(intval(...), array_column($db->all('SELECT e.class_id FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN family_classes f ON f.class_id = c.id
            WHERE e.user_id = ? AND c.owner_user_id = ? ORDER BY e.class_id', [$childId, $parentId]), 'class_id'));
    }

    /**
     * The child leaves these family classes, and what they collected goes. For withdraw(), and for doing it again after a backup was put back.
     * The caller holds the classes and the child. The player itself, and what other classes have, is not touched.
     * @param list<int> $classes from classesOf()
     */
    public static function clear(Db $db, array $classes, int $childId, int $by, string $now): void
    {
        foreach ($classes as $classId) {
            if ((Enrollments::find($db, $classId, $childId)['status'] ?? '') === 'active') {
                Enrollments::end($db, $classId, $childId, 'removed', 'teacher_removed', $by, $now);
            }
            foreach (self::OF_CLASS as $table) {
                $db->run("DELETE FROM $table WHERE user_id = ? AND class_id = ?", [$childId, $classId]);
            }
            $db->run("UPDATE audit_log SET details = NULL WHERE class_id = ? AND target_type = 'user' AND target_id = ? AND action LIKE 'settings.%'", [$classId, $childId]);
        }
    }
}
