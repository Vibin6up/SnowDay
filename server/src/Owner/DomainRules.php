<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\{ApiError, Call, Db, Response};

/** How a school's email domain is treated at a first sign-in. A "student" rule also lets that school through the pilot fence. */
final class DomainRules
{
    /** Everybody's mailbox: a "student" rule for these would open the fence to the world. */
    private const PUBLIC = ['gmail.com', 'googlemail.com'];

    public static function list(Call $call): Response
    {
        // The order in which Accounts::rule() tries them.
        $rows = $call->app->db->all('SELECT * FROM domain_rules ORDER BY domain, priority DESC, local_pattern IS NULL, id');
        return Response::json(['rules' => array_map(self::show(...), $rows)]);
    }

    public static function create(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, 'domain', 'outcome', 'local_pattern', 'priority', 'note');
        $domain = Work::domain($f, 'domain');
        $outcome = $f->choice('outcome', ['student', 'staff', 'blocked']);
        $pattern = isset($call->body['local_pattern']) ? $f->text('local_pattern', 80) : null;
        $priority = $f->number('priority', -100, 100, false) ?? 0;
        $note = Work::note($f, 'note', 120);
        // Tried the way Accounts::rule() uses it, which passes over a broken one in silence.
        if (str_contains($pattern ?? '', '@')) {
            $f->problem('local_pattern', 'Only the part before the @, without the @ itself.');
        } elseif ($pattern !== null && $pattern !== '' && @preg_match('~^(?:' . str_replace('~', '\~', $pattern) . ')$~Di', '123456') === false) {
            $f->problem('local_pattern', 'This pattern has a mistake in it. For addresses that are all digits write \d+');
        }
        if ($outcome === 'student' && in_array($domain, self::PUBLIC, true)) {
            $f->problem('domain', 'Anybody can have this address. Pick the domain of a school.');
        }
        $f->done();
        $row = Work::run($call->app->db, function (Db $db) use ($call, $domain, $outcome, $pattern, $priority, $note): array {
            // No unique key says "one rule for one thing", so the same request sent twice queues at the owner's row.
            $db->one('SELECT id FROM users WHERE id = ? FOR UPDATE', [$call->caller->userId]);
            if ($db->one('SELECT id FROM domain_rules WHERE domain = ? AND local_pattern <=> ? LIMIT 1', [$domain, $pattern]) !== null) {
                throw OwnerError::of('rule_exists');
            }
            $db->run('INSERT INTO domain_rules (domain, local_pattern, outcome, priority, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$domain, $pattern, $outcome, $priority, $note, $call->caller->userId, Work::now()]);
            $id = (int) $db->pdo()->lastInsertId();
            Work::audit($call, 'owner.rule_created', 'domain_rule', $id, ['domain' => $domain, 'outcome' => $outcome]);
            return $db->one('SELECT * FROM domain_rules WHERE id = ?', [$id]);
        });
        return Response::json(['rule' => self::show($row)], 201);
    }

    public static function delete(Call $call): Response
    {
        $id = Work::rowId($call, 'rule');
        Work::run($call->app->db, function (Db $db) use ($call, $id): void {
            $row = $db->one('SELECT domain, outcome FROM domain_rules WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::of('not_found');
            $db->run('DELETE FROM domain_rules WHERE id = ?', [$id]);
            Work::audit($call, 'owner.rule_deleted', 'domain_rule', $id, $row);
        });
        return Response::none();
    }

    private static function show(array $r): array
    {
        return ['id' => (string) $r['id'], 'domain' => $r['domain'], 'outcome' => $r['outcome'], 'local_pattern' => $r['local_pattern'],
            'priority' => (int) $r['priority'], 'note' => $r['note'], 'created_at' => Work::ms($r['created_at'])];
    }
}
