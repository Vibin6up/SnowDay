<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\GoogleLink;
use SnowDay\Bin\Deletions;
use SnowDay\Core\Db;

/**
 * Nightly: a grown-up who signed up, was never approved and left nothing behind goes 30 days after signing up, and the stored
 * address with them; also one the owner denied. They may sign in again and start over. What the owner does meanwhile does not
 * restart the 30 days. Everybody in KEPT stays, and is counted as skipped. Presets that ran out or can never
 * apply go too, and requests to add a Google account that nobody answered (D89): a fingerprint is not kept longer than needed. Can be stopped at any point and started again. Command line: server/bin/clean_waiting.php.
 * Whoever starts it sets Deletions::$folder first: each account that goes is noted there, so that a restored backup does not bring the address back.
 */
final class WaitingCleanup
{
    public const DAYS = 30;
    private const BATCH = 200;

    /**
     * True for an adult "u" without an approval whom this job may never remove all the same:
     * - approved once: approved_at stays when the approval is taken back, and a used teacher code is remembered;
     * - role set by the owner. That covers every former student too: only the owner makes a student an adult;
     * - paused, because the pause must hold;
     * - denied, while their ending lets teachers in at once: starting over would undo the "no" (D88);
     * - with a class, helping in one, or with coins, answers or a place in a class from an earlier life.
     */
    public const KEPT = "(u.approved_at IS NOT NULL OR u.role_source = 'owner' OR u.status <> 'active'
        OR (u.approval = 'revoked' AND EXISTS (SELECT 1 FROM domain_rules k JOIN domain_rule_approves a ON a.rule_id = k.id WHERE k.domain = u.email_domain))
        OR EXISTS (SELECT 1 FROM teacher_code_redemptions k WHERE k.user_id = u.id)
        OR EXISTS (SELECT 1 FROM classes k WHERE k.owner_user_id = u.id)
        OR EXISTS (SELECT 1 FROM class_staff k WHERE k.user_id = u.id)
        OR EXISTS (SELECT 1 FROM enrollments k WHERE k.user_id = u.id)
        OR EXISTS (SELECT 1 FROM wallets k WHERE k.user_id = u.id)
        OR EXISTS (SELECT 1 FROM wallet_ledger k WHERE k.user_id = u.id)
        OR EXISTS (SELECT 1 FROM answer_events k WHERE k.user_id = u.id))";

    /** Adults without an approval who signed up before "?". */
    private const OLD = "u.role IN ('teacher', 'parent') AND u.approval IN ('pending', 'revoked') AND u.status <> 'deleted' AND u.created_at < ?";

    /** When a waiting account (created_at and kept) may go, for the screens; null when it stays. */
    public static function removedAfter(array $u): ?int
    {
        return $u['kept'] ? null : Work::ms($u['created_at']) + self::DAYS * 86_400_000;
    }

    /** @return array{accounts: int, skipped: int, presets: int, links: int, finished: bool} */
    public static function run(Db $db, int $now, float $seconds = 60): array
    {
        require_once __DIR__ . '/../../bin/data/Deletions.php';
        $end = microtime(true) + $seconds;
        $before = gmdate('Y-m-d H:i:s', $now - self::DAYS * 86400);
        $done = ['accounts' => 0, 'skipped' => (int) $db->one('SELECT COUNT(*) AS n FROM users u WHERE ' . self::OLD . ' AND ' . self::KEPT, [$before])['n'],
            'presets' => $db->run('DELETE FROM role_preassignments WHERE expires_at <= ?', [gmdate('Y-m-d H:i:s', $now)]) + Presets::tidy($db), 'links' => GoogleLink::tidy($db, 10000, $now), 'finished' => true];
        $after = 0;
        do {
            $due = $db->all('SELECT u.id FROM users u WHERE u.id > ? AND ' . self::OLD . ' AND NOT ' . self::KEPT . ' ORDER BY u.id LIMIT ' . self::BATCH, [$after, $before]);
            foreach ($due as $user) {
                if (microtime(true) > $end) {
                    return ['finished' => false] + $done;
                }
                $after = (int) $user['id'];
                $done['accounts'] += (int) Deletions::settled($db, fn (): bool => Work::run($db, fn (Db $db): bool => self::remove($db, $after, $before, $now)));
            }
        } while (count($due) === self::BATCH);
        return $done;
    }

    private static function remove(Db $db, int $id, string $before, int $now): bool
    {
        // Approving, a code and making a class all lock this row first. Then everything is asked again.
        if ($db->one('SELECT id FROM users WHERE id = ? FOR UPDATE', [$id]) === null
            || $db->one('SELECT u.id FROM users u WHERE u.id = ? AND ' . self::OLD . ' AND NOT ' . self::KEPT, [$id, $before]) === null) {
            return false;
        }
        $user = $db->one('SELECT public_id, created_at FROM users WHERE id = ?', [$id]);
        // The two steps of SCHEMA.md, "Deleting one account".
        $db->run('DELETE FROM role_preassignments WHERE email_hmac = (SELECT email_hmac FROM users WHERE id = ?)', [$id]);
        $db->run('DELETE FROM users WHERE id = ?', [$id]);
        $db->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, created_at) VALUES ('system', 'user.removed_waiting', 'user', ?, ?)",
            [$id, gmdate('Y-m-d H:i:s', $now)]);
        // "student" is the list's word for any account. Last: when the note cannot be written, nobody was removed.
        Deletions::note('student', $id, $user['public_id'], $user['created_at'], $now);
        return true;
    }
}
