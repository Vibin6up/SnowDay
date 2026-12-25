<?php
declare(strict_types=1);

namespace SnowDay\Bin;

use SnowDay\System\CrashReports;
use SnowDay\Classes\{Agreement, Work};
use SnowDay\Core\Db;

/** Everything stored about one child: count it, collect it, delete it, and prove that it is gone. For the command line only. */
final class ChildData
{
    /** @return array<string,array<string,mixed>> the list of map.php */
    public static function map(): array
    {
        static $map = null;
        return $map ??= require __DIR__ . '/map.php';
    }

    /** map() without the tables that are not made yet. @return array<string,array<string,mixed>> */
    public static function here(Db $db): array
    {
        $have = array_column($db->all('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()'), 't');
        return array_filter(self::map(), fn (array $how, string $table): bool => !isset($how['coming']) || in_array($table, $have, true), ARRAY_FILTER_USE_BOTH);
    }

    /**
     * Rows whose child, class or grown-up is gone: by map.php, so that a new table cannot be forgotten. An ordinary deletion leaves none. They come
     * from a release that did not know the table, or from a hand in the database.
     * @return array<string,int> table => rows, only where there were some
     */
    public static function sweep(Db $db, bool $dry, ?callable $hurry = null): array
    {
        $bad = self::unmapped($db->pdo());
        if ($bad) {
            throw new \RuntimeException('The database holds something this release does not know, so it cannot look for what was left there: ' . implode(', ', $bad));
        }
        $out = [];
        foreach (self::here($db) as $table => $how) {
            foreach ([...array_map(fn ($w) => [$w, null], $how['left'] ?? []), ...(isset($how['blank']) ? [$how['blank']] : [])] as [$where, $set]) {
                $hurry === null || $hurry();
                $where = str_replace('{t}', "`$table`", $where);
                $n = (int) $db->one("SELECT COUNT(*) AS n FROM `$table` WHERE $where")['n'];
                if ($n > 0) {
                    $out[$table] = ($out[$table] ?? 0) + $n;
                    while (!$dry && $n > 0) {
                        $hurry === null || $hurry();
                        $n = $db->run(($set === null ? "DELETE FROM `$table` WHERE $where" : "UPDATE `$table` SET $set WHERE $where") . ' LIMIT 5000');
                    }
                }
            }
        }
        return $out;
    }

    /**
     * Columns that name an account or a class, have no foreign key, and are in no rule of map.php: rows there would stay behind unseen.
     * And tables with child data that have no rule at all. Must be empty: tests/gate/delete_test.php.
     * @return list<string>
     */
    public static function unswept(\PDO $pdo, ?array $map = null): array
    {
        $bad = [];
        $linked = [];
        foreach ($pdo->query('SELECT table_name AS t, column_name AS c FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND referenced_table_name IS NOT NULL') as $r) {
            $linked["{$r['t']}.{$r['c']}"] = true;
        }
        foreach ($map ?? self::map() as $table => $how) {
            $rule = json_encode([$how['left'] ?? [], $how['blank'] ?? [], $how['stays'] ?? '']);
            if ($how['who'] !== null && !isset($how['left']) && !isset($how['blank']) && !isset($how['stays'])) {
                $bad[] = "$table: how is a row found whose child is gone? (left, blank or stays)";
            }
            $st = $pdo->prepare("SELECT column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND data_type LIKE '%int' AND extra NOT LIKE '%GENERATED%'");
            $st->execute([$table]);
            foreach ($st->fetchAll() as ['c' => $c]) {
                if (preg_match('/(^|_)(user|class|student|child|parent|teacher|actor|target)(_id|_no)$|_by$/', $c) && !isset($linked["$table.$c"]) && !preg_match("/\\b$c\\b/", $rule)) {
                    $bad[] = "$table.$c";
                }
            }
        }
        return $bad;
    }

    /** Tables of this database that map.php does not name, and columns that name an account but are not covered. Must be empty. */
    public static function unmapped(\PDO $pdo, ?array $map = null): array
    {
        $map ??= self::map();
        $bad = [];
        foreach ($pdo->query('SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE()') as $r) {
            if (!isset($map[$r['t']])) {
                $bad[$r['t']] = "table {$r['t']}";
            } elseif ($r['c'] === 'user_id' && $map[$r['t']]['who'] === null && $r['t'] !== 'class_staff') {
                $bad["{$r['t']}.user_id"] = "column {$r['t']}.user_id";
            }
        }
        foreach ($map as $table => $how) {
            if (!isset($how['coming']) && !$pdo->query("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = " . $pdo->quote($table))->fetchColumn()) {
                $bad[$table] = "table $table is in map.php but not in the database";
            }
        }
        // A link to an account that is neither the child's own row nor "the grown-up who did it".
        foreach ($pdo->query("SELECT table_name AS t, column_name AS c FROM information_schema.key_column_usage
            WHERE table_schema = DATABASE() AND referenced_table_name = 'users'") as $r) {
            if (!preg_match('/^user_id$|_by$|^from_user_id$|^owner_user_id$|^gone_user_id$|^giver_user_id$/', $r['c'])) {
                $bad["{$r['t']}.{$r['c']}"] = "column {$r['t']}.{$r['c']}";
            }
        }
        return array_values($bad);
    }

    private static function where(string $who, int $id): string
    {
        return str_replace(':id', (string) $id, $who);
    }

    /** @return array<string,int> table => rows about this child, only where there are some */
    public static function count(Db $db, int $id): array
    {
        $out = [];
        foreach (self::here($db) as $table => $how) {
            $n = $how['who'] === null ? 0 : (int) $db->one("SELECT COUNT(*) AS n FROM $table WHERE " . self::where($how['who'], $id))['n'];
            if ($n > 0) {
                $out[$table] = $n;
            }
        }
        return $out;
    }

    /**
     * The one child somebody means: a public id, or a class and a name. Children who left the class are found as well.
     * @return array<string,mixed> the row of users
     */
    public static function find(Db $db, string $who, string $name = ''): array
    {
        if ($name === '') {
            $user = preg_match('/^[a-z0-9]{12}$/D', $who) ? $db->one('SELECT * FROM users WHERE public_id = ?', [$who]) : null;
            $user ?? throw new \RuntimeException("There is no account $who. Give the 12 signs of the child's id, or the class and the child's name.");
        } else {
            $class = ClassData::find($db, $who);
            $all = $db->all("SELECT u.*, e.status AS in_class FROM users u JOIN enrollments e ON e.user_id = u.id
                WHERE e.class_id = ? AND u.role = 'student' AND u.display_name = ? ORDER BY u.id", [$class['id'], $name]);
            if (count($all) !== 1) {
                $list = array_map(fn ($u) => "\n  {$u['public_id']}  {$u['display_name']}  ({$u['in_class']})", $all);
                throw new \RuntimeException($all ? 'More than one child fits. Use the id:' . implode('', $list) : "Nobody called \"$name\" is or was in \"{$class['name']}\".");
            }
            $user = $all[0];
        }
        if ($user['role'] !== 'student') {
            throw new \RuntimeException('That account is a grown-up\'s, not a child\'s. If a child chose "teacher" by mistake, the owner first changes the role to student.');
        }
        return $user;
    }

    /** "Maya R. (id abc..., in Pinecone Room)", for the person at the keyboard. Never for a log. */
    public static function describe(Db $db, array $user): string
    {
        $in = $db->one('SELECT c.name FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.live_user = ?', [$user['id']]);
        return "{$user['display_name']} (id {$user['public_id']}, " . ($in === null ? 'in no class now' : "in \"{$in['name']}\"") . ", account since {$user['created_at']} UTC)";
    }

    // ---------- export ----------

    /**
     * Every row about the child, readable: numbers of other people are left out, skills and classes get their names.
     * $class: only what belongs to that class. @return array<string,list<array<string,mixed>>>
     */
    public static function collect(Db $db, int $id, ?int $class = null): array
    {
        $skills = array_column($db->all('SELECT skill_key, name FROM skills'), 'name', 'skill_key');
        $classes = array_column($db->all('SELECT id, name FROM classes'), 'name', 'id');
        $out = [];
        foreach (self::here($db) as $table => $how) {
            if ($how['who'] === null || $table === 'rate_limits' || $table === 'app_kv') {
                continue;                                       // counts of tries and an open question: nothing to read
            }
            $where = self::where($how['who'], $id);
            if ($class !== null) {
                if ($table === 'answer_details') {
                    $where = "answer_id IN (SELECT id FROM answer_events WHERE user_id = $id AND class_id = $class)";
                } elseif ($db->one("SELECT 1 AS y FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'class_id'", [$table])) {
                    $where .= " AND class_id = $class";
                } else {
                    continue;
                }
            }
            $rows = $db->all("SELECT * FROM $table WHERE $where");
            foreach ($rows as &$row) {
                $row = array_diff_key($row, array_flip([...$how['hide'], ...($how['secret'] ?? [])]));
                foreach ($row as $column => $v) {
                    if ($column === 'skill_key') {
                        $row['skill'] = $skills[$v] ?? null;
                        unset($row[$column]);
                    } elseif ($column === 'class_id') {
                        $row['class'] = $v === null || $v === 0 ? null : $classes[$v] ?? '(a class that was deleted)';
                        unset($row[$column]);
                    } elseif (is_string($v) && preg_match('/(_json|^evidence|^payload|^choices|^pre_claims|^details)$/D', $column)) {
                        $row[$column] = json_decode($v, true) ?? $v;
                    } elseif (is_string($v) && !mb_check_encoding($v, 'UTF-8')) {
                        $row[$column] = bin2hex($v);
                    }
                }
                if (isset($row['details']['sent_out'])) {
                    $row['details'] = ['sent_out' => 'this child, with the class'];      // the numbers of the classmates
                }
            }
            unset($row);
            if ($rows) {
                $out[$table] = $rows;
            }
        }
        return self::withoutOthers($db, $id, $out);
    }

    /** Nobody else's number or id, wherever a later package may put one: in a reference, an alert's details, a suggestion's evidence. */
    private static function withoutOthers(Db $db, int $id, array $all): array
    {
        preg_match_all('/(?<![A-Za-z0-9])[a-z0-9]{12}(?![A-Za-z0-9])/', (string) json_encode($all, JSON_INVALID_UTF8_SUBSTITUTE), $m);
        $others = [];
        foreach (array_chunk(array_values(array_unique($m[0])), 500) as $words) {
            $found = $db->all('SELECT public_id FROM users WHERE id <> ? AND public_id IN (' . implode(', ', array_fill(0, count($words), '?')) . ')', [$id, ...$words]);
            array_push($others, ...array_column($found, 'public_id'));
        }
        $clean = function (mixed $v) use (&$clean, $others): mixed {
            if (!is_array($v)) {
                return is_string($v) ? str_replace($others, '[somebody else]', $v) : $v;
            }
            $out = [];
            foreach ($v as $k => $one) {
                // A number inside a stored list, such as {"with_user_id": 57}.
                if (!is_string($k) || !preg_match('/(^|_)(user|student|child|sender|giver|from|to)s?_ids?$|_by$/', $k)) {
                    $out[is_string($k) ? str_replace($others, '[somebody else]', $k) : $k] = $clean($one);
                }
            }
            return $out;
        };
        return $clean($all);
    }

    /** The same in plain words, for a parent. @param array<string,list<array<string,mixed>>> $all from collect() */
    public static function summary(array $all): string
    {
        $u = $all['users'][0] ?? [];
        $w = $all['wallets'][0] ?? null;
        $lines = [];
        if ($u) {
            $lines[] = "Name in the game: {$u['display_name']}";
            $lines[] = 'Signs in with: ' . ($u['auth_type'] === 'google' ? 'a Google account' . ($u['email_domain'] ? " of {$u['email_domain']}" : '') . '. The email address is not stored.' : 'pictures');
            $lines[] = "Account since: {$u['created_at']} UTC. Last played: " . ($u['last_active_day'] ?? 'never');
        }
        foreach ($all['enrollments'] ?? [] as $e) {
            $lines[] = "Class: {$e['class']} ({$e['status']}), since {$e['joined_at']} UTC" . ($e['ended_at'] ? ", until {$e['ended_at']} UTC" : '');
        }
        if ($w) {
            $lines[] = "Coins: {$w['balance']} now, {$w['lifetime_earned']} earned and {$w['lifetime_spent']} spent in all";
        }
        foreach (['inventory' => 'Things owned', 'achievements_unlocked' => 'Badges', 'game_sessions' => 'Games played in the last 180 days', 'teacher_alerts' => 'Notes to the teacher about this child',
            'student_settings' => 'Own settings made by the teacher', 'audit_log' => 'Lines in the record of changes'] as $table => $title) {
            $lines[] = "$title: " . count($all[$table] ?? []);
        }
        $answers = $all['answer_events'] ?? [];
        $lines[] = 'Answers kept (the last 90 days): ' . count($answers);
        foreach (['math' => 'math', 'ela' => 'reading'] as $subject => $word) {
            $of = array_filter($answers, fn ($a) => $a['subject'] === $subject);
            if ($of) {
                $right = count(array_filter($of, fn ($a) => (int) $a['correct_first'] === 1));
                $lines[] = "  $word: " . count($of) . " questions, $right right at the first try (" . round(100 * $right / count($of)) . '%)';
            }
        }
        return implode("\n", $lines) . "\n";
    }

    // ---------- delete ----------

    /**
     * Removes the child for good, in one transaction. What stays, on purpose:
     * - lines in audit_log, without whom they were about (no number, no details, no network): that a class changed is still true;
     * - one line "student.deleted" and, for a request, one row in data_requests: the account's number and no name. After a backup
     *   is restored the number is what lets us delete the child again;
     * - gifts to a class: how much and to how many, never to whom;
     * - that a parent agreed, and took it back: two account numbers, the version and the times, for two more years.
     * @param string $why the word for the audit line: request, idle, closed, class_deleted
     * @return list<string> the exports with this child in them, which are removed too
     */
    public static function delete(Db $db, int $id, string $why, int $now, string $actor = 'owner'): array
    {
        $public = $db->one('SELECT public_id FROM users WHERE id = ?', [$id])['public_id'] ?? throw new \RuntimeException('That account is gone already.');
        // "This is the same child" (Auth\SameChild): the account that was put away is this child too, and does not wait for its 30 days.
        foreach ($db->all('SELECT gone_user_id AS id FROM student_merges WHERE user_id = ?', [$id]) as $other) {
            self::delete($db, (int) $other['id'], $why, $now, $actor);
        }
        Work::run($db, function (Db $db) use ($id, $why, $now, $actor): void {
            $at = gmdate('Y-m-d H:i:s', $now);
            // The order of all class changes: classes, then the account (Classes\Work).
            foreach ($db->all('SELECT class_id FROM enrollments WHERE user_id = ? ORDER BY class_id', [$id]) as $row) {
                Work::lockClass($db, (int) $row['class_id']);
            }
            $user = $db->one('SELECT * FROM users WHERE id = ? FOR UPDATE', [$id]) ?? throw new \RuntimeException('That account is gone already.');
            if ($user['role'] === 'owner' || $db->one('SELECT id FROM classes WHERE owner_user_id = ? LIMIT 1', [$id]) !== null) {
                throw new \RuntimeException('That account owns the site or a class, so it cannot be deleted here.');
            }
            $db->run('DELETE FROM role_preassignments WHERE email_hmac = ?', [$user['email_hmac'] ?? '']);
            // Put away by "the same child": the name it had stands in the kept child's row about the Google account. The account stays, the name goes.
            $db->run('UPDATE google_links l JOIN student_merges m ON m.user_id = l.user_id AND m.merged_at = l.approved_at SET l.google_name = NULL WHERE m.gone_user_id = ?', [$id]);
            $db->run('DELETE FROM app_kv WHERE k = ?', ["move.$id"]);
            $db->run('DELETE FROM rate_limits WHERE bucket LIKE ?', ["%:u$id"]);
            // The numbers of the children an archiving sent out (ClassCalls::archive).
            foreach ($db->all("SELECT id, details FROM audit_log WHERE action = 'class.archived' AND details LIKE ?", ["%$id%"]) as $line) {
                $details = json_decode($line['details'], true);
                if (in_array($id, $details['sent_out'] ?? [], true)) {
                    $details['sent_out'] = array_values(array_diff($details['sent_out'], [$id]));
                    $db->run('UPDATE audit_log SET details = ? WHERE id = ?', [json_encode($details), $line['id']]);
                }
            }
            // The details of a line about the child can hold their grades and settings.
            $db->run("UPDATE audit_log SET target_id = NULL, details = NULL, ip_hmac = NULL WHERE target_type = 'user' AND target_id = ?", [$id]);
            $db->run('UPDATE audit_log SET actor_id = NULL, ip_hmac = NULL WHERE actor_id = ?', [$id]);
            $db->run("UPDATE data_requests SET target_note = NULL WHERE target_type = 'user' AND target_id = ?", [$id]);
            CrashReports::sweep($db, [$user['display_name'], $user['public_id']]);
            $db->run('UPDATE parent_agreements SET keep_until = ? WHERE child_no = ? AND keep_until IS NULL', [Nightly::keepAgreement($now), $id]);
            Agreement::endOfParent($db, $id, $at);                      // when it was a parent's account
            foreach (self::here($db) as $table => $how) {
                $how['who'] !== null && $how['goes'] === 'swept' && $db->run("DELETE FROM `$table` WHERE " . str_replace(':id', (string) $id, $how['who']));
            }
            $db->run('DELETE FROM users WHERE id = ?', [$id]);          // the foreign keys take everything else
            $db->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, details, created_at) VALUES (?, ?, 'user', ?, ?, ?)",
                [$actor, $user['role'] === 'student' ? 'student.deleted' : 'user.deleted', $id, json_encode(['why' => $why]), $at]);
            // Last, and inside: when the note cannot be written, nothing was deleted.
            Deletions::note('student', $id, $user['public_id'], $user['created_at'], $now);
        });
        return Exports::forget($public);
    }

    /**
     * Looks through every column of every table for what is left of a child. Allowed: the notes delete() leaves.
     * Whole numbers are compared only in columns that hold account numbers, unless $everywhere (for a test whose number is nowhere else).
     * @param list<string> $words the public id; in a test also the name
     * @return list<string> "table.column: rows"
     */
    public static function leftovers(\PDO $pdo, int $id, array $words, bool $everywhere = false): array
    {
        $found = [];
        $columns = $pdo->query('SELECT table_name AS t, column_name AS c, data_type AS d FROM information_schema.columns WHERE table_schema = DATABASE() ORDER BY 1, ordinal_position')->fetchAll();
        foreach ($columns as ['t' => $t, 'c' => $c, 'd' => $d]) {
            $or = [];
            $values = [];
            if (str_ends_with($d, 'int')) {
                if ($everywhere || preg_match('/user|_by$|^actor_id$|^child_no$/', $c) || ($t === 'users' && $c === 'id')) {
                    $or[] = "`$c` = $id";
                } elseif ($c === 'target_id') {
                    $or[] = "(`$c` = $id AND target_type = 'user')";
                }
            } elseif (preg_match('/char|text|json|binary|blob/', $d)) {
                foreach ([...$words, ...($everywhere ? [(string) $id] : [])] as $word) {
                    $or[] = "INSTR(CAST(`$c` AS CHAR CHARACTER SET utf8mb4), ?) > 0";
                    $values[] = $word;
                }
            }
            if (!$or) {
                continue;
            }
            $but = match ("$t.$c") {
                'audit_log.target_id' => " AND action NOT IN ('student.deleted', 'user.deleted', 'student.exported')",
                'data_requests.target_id' => ' AND 1 = 0',
                'parent_agreements.child_no' => ' AND keep_until IS NULL',          // without a day to go it would stay for ever
                default => '',
            };
            $st = $pdo->prepare("SELECT COUNT(*) FROM `$t` WHERE (" . implode(' OR ', $or) . ")$but");
            $st->execute($values);
            $n = (int) $st->fetchColumn();
            if ($n > 0) {
                $found[] = "$t.$c: $n";
            }
        }
        return $found;
    }
}
