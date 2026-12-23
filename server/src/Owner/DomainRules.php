<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\{Accounts, SchoolDomain};
use SnowDay\Core\{ApiError, Call, Db, Fields, Response};

/**
 * How an email ending is treated at a first sign-in (Accounts::ruling()). A "student" rule also lets that school through the pilot
 * fence. "staff_approved" (D88) is stored as a "staff" rule with a row in domain_rule_approves.
 */
final class DomainRules
{
    private const OUTCOMES = ['student', 'staff', 'staff_approved', 'blocked'];
    private const PARTS = ['domain', 'outcome', 'local_pattern', 'priority', 'note'];
    private const SELECT = "SELECT r.id, r.domain, r.local_pattern, IF(a.rule_id IS NULL, r.outcome, 'staff_approved') AS outcome, r.priority, r.note, r.created_at
        FROM domain_rules r LEFT JOIN domain_rule_approves a ON a.rule_id = r.id";

    public static function list(Call $call): Response
    {
        $db = $call->app->db;
        // The order in which Accounts::ruling() tries them.
        $rows = $db->all(self::SELECT . ' ORDER BY r.domain, r.priority DESC, r.local_pattern IS NULL, r.id');
        return Response::json(['rules' => array_map(fn (array $r): array => self::show($db, $r), $rows)]);
    }

    public static function create(Call $call): Response
    {
        $f = $call->fields();
        $sent = self::read($call, $f);
        foreach (['domain', 'outcome'] as $name) {
            isset($call->body[$name]) || $f->problem($name, 'This is missing.');
        }
        $f->done();
        $row = Work::run($call->app->db, function (Db $db) use ($call, $sent): array {
            $rule = $sent + ['local_pattern' => null, 'priority' => 0, 'note' => null];
            self::queue($db, $call);
            self::check($call, $db, $rule, null);
            $db->run('INSERT INTO domain_rules (domain, local_pattern, outcome, priority, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$rule['domain'], $rule['local_pattern'], self::stored($rule), $rule['priority'], $rule['note'], $call->caller->userId, Work::now()]);
            $id = (int) $db->pdo()->lastInsertId();
            self::approves($db, $id, $rule);
            Work::audit($call, 'owner.rule_created', 'domain_rule', $id, ['domain' => $rule['domain'], 'outcome' => $rule['outcome']]);
            return self::row($db, $id);
        });
        return Response::json(['rule' => self::show($call->app->db, $row)], 201);
    }

    /** One step, all or nothing: there is no moment without the old rule or the new one. */
    public static function change(Call $call): Response
    {
        $id = Work::rowId($call, 'rule');
        $f = $call->fields();
        $sent = self::read($call, $f);
        $f->done();
        if (!$sent) {
            throw ApiError::of('invalid', null, ['outcome' => 'Say what to change.']);
        }
        $row = Work::run($call->app->db, function (Db $db) use ($call, $id, $sent): array {
            self::queue($db, $call);
            $db->one('SELECT id FROM domain_rules WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::of('not_found');
            $old = self::row($db, $id);
            $rule = $sent + $old;
            $changed = array_values(array_filter(self::PARTS, fn (string $k): bool => $k === 'priority' ? (int) $rule[$k] !== (int) $old[$k] : $rule[$k] !== $old[$k]));
            if (!$changed) {
                return $old;
            }
            self::check($call, $db, $rule, $old);
            $db->run('UPDATE domain_rules SET domain = ?, local_pattern = ?, outcome = ?, priority = ?, note = ? WHERE id = ?',
                [$rule['domain'], $rule['local_pattern'], self::stored($rule), $rule['priority'], $rule['note'], $id]);
            self::approves($db, $id, $rule);
            // A pattern or a note is the owner's own text: that it changed is enough.
            $said = [];
            foreach ($changed as $k) {
                $said[$k] = in_array($k, ['local_pattern', 'note'], true) ? 'changed' : [$old[$k], $rule[$k]];
            }
            Work::audit($call, 'owner.rule_changed', 'domain_rule', $id, $said);
            return self::row($db, $id);
        });
        return Response::json(['rule' => self::show($call->app->db, $row)]);
    }

    /** New people are not matched any more. Accounts that exist stay as they are, also those a staff ending approved. */
    public static function delete(Call $call): Response
    {
        $id = Work::rowId($call, 'rule');
        Work::run($call->app->db, function (Db $db) use ($call, $id): void {
            $db->one('SELECT id FROM domain_rules WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::of('not_found');
            $row = self::row($db, $id);
            $db->run('DELETE FROM domain_rules WHERE id = ?', [$id]);
            Work::audit($call, 'owner.rule_deleted', 'domain_rule', $id, ['domain' => $row['domain'], 'outcome' => $row['outcome']]);
        });
        return Response::none();
    }

    // ---------- what a rule may be ----------

    /** @return array<string,mixed> only what was sent, each part right by itself */
    private static function read(Call $call, Fields $f): array
    {
        Work::only($call, $f, 'confirm', ...self::PARTS);
        $sent = $call->body;
        $out = [];
        if (isset($sent['domain'])) {
            $out['domain'] = Work::domain($f, 'domain');
        }
        if (isset($sent['outcome'])) {
            $out['outcome'] = $f->choice('outcome', self::OUTCOMES);
        }
        if (array_key_exists('local_pattern', $sent)) {
            $pattern = $out['local_pattern'] = $sent['local_pattern'] === null ? null : $f->text('local_pattern', 80);
            // Tried the way Accounts::fits() uses it, which passes over a broken one in silence.
            if (str_contains($pattern ?? '', '@')) {
                $f->problem('local_pattern', 'Only the part before the @, without the @ itself.');
            } elseif (($pattern ?? '') !== '' && @preg_match('~^(?:' . str_replace('~', '\~', $pattern) . ')$~Di', '123456') === false) {
                $f->problem('local_pattern', 'This pattern has a mistake in it. For addresses that are all digits write \d+');
            }
        }
        if (isset($sent['priority'])) {
            $out['priority'] = $f->number('priority', -100, 100);
        }
        if (array_key_exists('note', $sent)) {
            $out['note'] = Work::note($f, 'note', 120);
        }
        if (isset($sent['confirm']) && !is_bool($sent['confirm'])) {
            $f->problem('confirm', 'This must be true or false.');
        }
        return $out;
    }

    /** No unique key says "one rule for one thing", so changes to the rules queue at the owner's row. */
    private static function queue(Db $db, Call $call): void
    {
        $db->one('SELECT id FROM users WHERE id = ? FOR UPDATE', [$call->caller->userId]);
    }

    /** The parts together, and what the rule would do to people who are here already. @param array<string,mixed>|null $old the rule before a change */
    private static function check(Call $call, Db $db, array $rule, ?array $old): void
    {
        ['domain' => $domain, 'outcome' => $outcome, 'local_pattern' => $pattern] = $rule;
        $f = new Fields([]);
        if ($outcome !== 'blocked' && SchoolDomain::isPublicMail($domain)) {
            $f->problem('domain', 'Anybody can have this address. Pick the domain of a school.');
        }
        if ($outcome === 'staff_approved') {
            if ($pattern !== null) {
                $f->problem('local_pattern', 'Teachers are let in at once only for a whole ending, not for some of its addresses.');
            }
            if (SchoolDomain::saysStudent($domain)) {
                $f->problem('domain', 'This ending has the word "student" in it, so its people are students. Pick the ending your staff use.');
            } elseif (SchoolDomain::isDisguised($domain)) {
                $f->problem('domain', 'This ending uses letters of another alphabet, so it could be a look-alike. Pick one in plain letters.');
            }
        }
        $f->done();
        if ($db->one('SELECT id FROM domain_rules WHERE domain = ? AND local_pattern <=> ? AND id <> ? LIMIT 1', [$domain, $pattern, $old['id'] ?? 0]) !== null) {
            throw OwnerError::of('rule_exists');
        }
        $same = $old !== null && [$domain, $outcome, $pattern] === [$old['domain'], $old['outcome'], $old['local_pattern']];
        if ($same || ($call->body['confirm'] ?? false) === true) {
            return;
        }
        if ($outcome === 'student') {
            $there = self::people($db, $domain, $pattern, false);
            [$name, $ending] = explode('@', mb_strtolower(trim((string) $call->app->config->get('owner_email')))) + ['', ''];
            if ($ending === $domain && ($pattern === null || Accounts::fits($pattern, "$name@$ending"))) {
                $there['owner'] = max(1, $there['owner']);              // also before the owner's account has this address
            }
            if (array_sum($there) > $there['students']) {
                throw OwnerError::of('ending_in_use', $there);
            }
        } elseif ($outcome === 'staff_approved') {
            $there = self::people($db, $domain, null, true);
            if ($there['students'] > 0) {
                throw OwnerError::of('students_use_ending', $there);
            }
        }
    }

    /**
     * How many accounts there are on an ending. Numbers only: nothing about any one student (D32).
     * @param bool $exact the address itself, not the school's Workspace around it
     * @return array{owner: int, teachers: int, parents: int, waiting: int, denied: int, students: int}
     */
    private static function people(Db $db, string $domain, ?string $pattern, bool $exact): array
    {
        $out = ['owner' => 0, 'teachers' => 0, 'parents' => 0, 'waiting' => 0, 'denied' => 0, 'students' => 0];
        // The third: adults whose address Google does not vouch for. No rule reaches them, but they do use this ending.
        [$where, $v] = $exact ? ['email_domain = ?', [$domain]]
            : ['(email_domain = ? OR hd = ? OR (email_domain IS NULL AND email LIKE ?))', [$domain, $domain, "%@$domain"]];
        foreach ($db->all("SELECT role, approval, email, COUNT(*) AS n FROM users WHERE status <> 'deleted' AND $where GROUP BY role, approval, email", $v) as $u) {
            if ($pattern !== null && $u['email'] !== null && !Accounts::fits($pattern, $u['email'])) {
                continue;
            }
            $out[match (true) {
                $u['role'] === 'student' => 'students',
                $u['role'] === 'owner' => 'owner',
                $u['approval'] === 'pending' => 'waiting',
                $u['approval'] === 'revoked' => 'denied',
                default => $u['role'] . 's',
            }] += (int) $u['n'];
        }
        return $out;
    }

    // ---------- the row ----------

    private static function stored(array $rule): string
    {
        return $rule['outcome'] === 'staff_approved' ? 'staff' : $rule['outcome'];
    }

    private static function approves(Db $db, int $id, array $rule): void
    {
        if ($rule['outcome'] === 'staff_approved') {
            $db->run('INSERT IGNORE INTO domain_rule_approves (rule_id, created_at) VALUES (?, ?)', [$id, Work::now()]);
        } else {
            $db->run('DELETE FROM domain_rule_approves WHERE rule_id = ?', [$id]);
        }
    }

    private static function row(Db $db, int $id): array
    {
        return $db->one(self::SELECT . ' WHERE r.id = ?', [$id]) ?? throw ApiError::of('not_found');
    }

    /** With a pattern there is no count: which students fit it cannot be known, because their addresses are not kept. */
    private static function show(Db $db, array $r): array
    {
        return ['id' => (string) $r['id'], 'domain' => $r['domain'], 'outcome' => $r['outcome'], 'local_pattern' => $r['local_pattern'],
            'priority' => (int) $r['priority'], 'note' => $r['note'], 'created_at' => Work::ms($r['created_at']),
            'accounts' => $r['local_pattern'] === null ? self::people($db, $r['domain'], null, $r['outcome'] === 'staff_approved') : null];
    }
}
