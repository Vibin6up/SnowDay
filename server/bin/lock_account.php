<?php
/* Shuts a grown-up's account at once: signed out everywhere, no new sign-in, and the class codes let nobody in. For a teacher whose
   Google account was taken over. The classes and children stay as they are. The owner's page does the same; this works without it.
   Usage: php server/bin/lock_account.php <address or id> [--yes] [--dry-run]
          php server/bin/lock_account.php <address or id> --open [--yes]     lets them in again */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Owner\Work;

sd_cli(function (): void {
    $usage = 'Usage: lock_account.php <address or id> [--open] [--yes] [--dry-run]';
    [$words, $on] = sd_args(['yes', 'dry-run', 'open'], [], $usage);
    count($words) === 1 || throw new RuntimeException($usage);
    [, $db] = sd_open();
    $column = str_contains($words[0], '@') ? 'email' : 'public_id';
    $user = $column === 'email' || preg_match('/^[a-z0-9]{12}$/D', $words[0]) ? $db->one("SELECT id, public_id, role, status, display_name FROM users WHERE $column = ?", [$words[0]]) : null;
    if ($user === null || !in_array($user['role'], ['teacher', 'parent'], true)) {
        throw new RuntimeException('No teacher or parent has that address or id.');
    }
    $to = isset($on['open']) ? 'active' : 'suspended';
    $n = $db->one('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND abs_expires_at > ?', [$user['id'], gmdate('Y-m-d H:i:s')])['n'];
    echo "{$user['role']} {$user['display_name']} (id {$user['public_id']}): {$user['status']} -> $to; $n open sign-ins end\n";
    // What was done with this account lately, so that nobody has to look in the database by hand.
    $lines = $db->all('SELECT a.created_at, a.action, a.target_type, a.target_id, c.name AS class_name FROM audit_log a LEFT JOIN classes c ON c.id = a.class_id
        WHERE a.actor_id = ? ORDER BY a.id DESC LIMIT 30', [$user['id']]);
    echo $lines ? "What this account did last (number {$user['id']} in the record of changes; times are UTC):\n" : "This account has changed nothing (number {$user['id']} in the record of changes).\n";
    foreach ($lines as $l) {
        echo "  {$l['created_at']}  {$l['action']}" . ($l['class_name'] === null ? '' : "  in \"{$l['class_name']}\"") . ($l['target_type'] === 'user' ? "  about account number {$l['target_id']}" : '') . "\n";
    }
    if (!sd_may_act($on)) {
        return;
    }
    Work::run($db, function ($db) use ($user, $to): void {
        $now = gmdate('Y-m-d H:i:s');
        $now_is = $db->one('SELECT status FROM users WHERE id = ? FOR UPDATE', [$user['id']])['status'];
        $now_is !== 'deleted' || throw new RuntimeException('That account is closed.');
        $db->run('UPDATE users SET status = ? WHERE id = ?', [$to, $user['id']]);
        $db->run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [$now, $user['id']]);
        // The words of AccountCalls::change(), so that the record reads the same.
        $db->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, details, created_at) VALUES ('owner', 'owner.account_changed', 'user', ?, ?, ?)",
            [$user['id'], json_encode(['status' => [$now_is, $to]]), $now]);
    });
    echo "Done.\n";
});
