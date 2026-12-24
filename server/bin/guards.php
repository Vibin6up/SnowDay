<?php
/* Database guards: triggers that make the database itself refuse what the server code must never do.
   Usage: php server/bin/guards.php            add or repair them, say what happened
          php server/bin/guards.php --status   only say what is there
          php server/bin/guards.php --require  also exit 1 when one is missing (tests, the local copy)

   They are NOT migrations, on purpose. A shared host may refuse CREATE TRIGGER, and a numbered migration that fails
   stops every later one. So this step runs after bin/migrate.php, may be run again at any time, and when the database
   says no it records "missing" and still ends well. Without a guard the protection is the server's insert-only
   ledger code plus the database rights listed in server/SCHEMA.md ("Guards").

   The result is written to app_kv as guard.<name> = active | missing, where the API can read it: the API's own
   database user is not allowed to see triggers. Nor is this tool's user once it has lost the TRIGGER right, so
   "missing" then means "cannot be confirmed", which is the safe thing to say. */
declare(strict_types=1);
require __DIR__ . '/common.php';

/* guard => [trigger => the statement that makes it]. One statement each, so no DELIMITER is ever needed.
   A cascade from a foreign key does not fire triggers: deleting an account still removes its ledger rows.

   The ledger. A row is never changed and never removed, with ONE way out, the nightly fold of old "earn" rows:
     1. it adds the summary row of a month and source (flag 8, grant id fold:<yyyy-mm>:<source>);
     2. it marks the rows that summary replaces (flag 16), changing nothing else in them;
     3. it deletes the marked rows.
   Steps 2 and 3 need @snowday_ledger_fold = 1 on the connection, and the fold job is the only code that may set it.
   The variable alone opens nothing: an unmarked row cannot be deleted (so REPLACE of a row is refused), a row can
   only be marked, a summary row can be neither marked nor deleted, and a marked row goes only if its summary row is
   there. tests/migrations/schema_test.php fails if a column of wallet_ledger is missing from the first trigger. */
const SD_GUARDS = [
    'ledger' => [
        'wallet_ledger_no_update' => "CREATE TRIGGER wallet_ledger_no_update BEFORE UPDATE ON wallet_ledger FOR EACH ROW
            IF NOT (@snowday_ledger_fold <=> 1 AND OLD.kind = 'earn' AND (OLD.flags & 24) = 0 AND NEW.flags = (OLD.flags | 16)
                    AND NEW.id = OLD.id AND NEW.user_id = OLD.user_id AND NEW.grant_id = OLD.grant_id AND NEW.kind = OLD.kind
                    AND NEW.source = OLD.source AND NEW.amount = OLD.amount AND NEW.requested <=> OLD.requested
                    AND NEW.balance_after = OLD.balance_after AND NEW.ref_id <=> OLD.ref_id
                    AND NEW.occurred_at = OLD.occurred_at AND NEW.created_at = OLD.created_at) THEN
                SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'wallet_ledger is append-only: add a new row instead';
            END IF",
        'wallet_ledger_no_delete' => "CREATE TRIGGER wallet_ledger_no_delete BEFORE DELETE ON wallet_ledger FOR EACH ROW
            IF NOT (@snowday_ledger_fold <=> 1 AND OLD.kind = 'earn' AND (OLD.flags & 24) = 16
                    AND EXISTS (SELECT 1 FROM wallet_ledger s WHERE s.user_id = OLD.user_id AND (s.flags & 8) <> 0
                                AND s.grant_id = CONVERT(CONCAT('fold:', DATE_FORMAT(OLD.occurred_at, '%Y-%m'), ':', OLD.source) USING ascii))) THEN
                SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'wallet_ledger is append-only: rows leave only with their account or in the nightly fold';
            END IF",
    ],
    // The five tables that hold "the class at that moment" have no foreign key (0 = no class), so a bare
    // DELETE FROM classes would leave their rows behind. This makes the delete_class_* steps the only way.
    'class_delete' => [
        'classes_no_orphans' => "CREATE TRIGGER classes_no_orphans BEFORE DELETE ON classes FOR EACH ROW
            IF EXISTS (SELECT 1 FROM answer_events WHERE class_id = OLD.id)
                OR EXISTS (SELECT 1 FROM game_sessions WHERE class_id = OLD.id)
                OR EXISTS (SELECT 1 FROM daily_skill_stats WHERE class_id = OLD.id)
                OR EXISTS (SELECT 1 FROM daily_student_stats WHERE class_id = OLD.id)
                OR EXISTS (SELECT 1 FROM daily_game_stats WHERE class_id = OLD.id) THEN
                SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'this class still has answers or totals: use the delete_class steps in order';
            END IF",
    ],
];

sd_cli(function (): void {
    global $argv;
    $config = sd_config();
    $pdo = sd_pdo($config, 'migrate');
    sd_own_database($pdo, sd_site($config));
    $only = in_array('--status', $argv, true);
    $there = $pdo->query('SELECT trigger_name, action_statement FROM information_schema.triggers WHERE trigger_schema = DATABASE()')
        ->fetchAll(PDO::FETCH_KEY_PAIR);
    $flat = fn (string $sql): string => strtolower((string) preg_replace('/\s+/', '', $sql));
    $missing = 0;
    foreach (SD_GUARDS as $guard => $triggers) {
        $state = 'active';
        $why = '';
        foreach ($triggers as $name => $sql) {
            // Already there with the same body: nothing to do. (The body is everything after FOR EACH ROW.)
            if (isset($there[$name]) && $flat($there[$name]) === $flat(substr($sql, strpos($sql, 'FOR EACH ROW') + 12))) {
                continue;
            }
            if ($only) {
                $state = 'missing';
                continue;
            }
            try {
                $pdo->exec("DROP TRIGGER IF EXISTS $name");
                $pdo->exec($sql);
            } catch (PDOException $e) {
                $state = 'missing';
                $why = ($e->errorInfo[1] ?? '?') . ' ' . preg_replace('/^SQLSTATE\[\w+\]: /', '', $e->getMessage());
            }
        }
        if (!$only) {
            $pdo->prepare('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE v = ?, updated_at = UTC_TIMESTAMP()')
                ->execute(["guard.$guard", $state, $state]);
        }
        $missing += (int) ($state === 'missing');
        echo "guard $guard: $state" . ($why === '' ? '' : "   (the database refused: $why)") . "\n";
    }
    if ($missing && !$only) {
        echo "A missing guard does not stop the server. Until the host allows triggers, the server's own code is the protection.\n";
    }
    if ($missing && in_array('--require', $argv, true)) {
        throw new RuntimeException('a guard is missing');
    }
});
