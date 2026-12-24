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
    private const SELECT = "SELECT r.id, r.domain, r.local_pattern, IF(a.rule_id IS NULL, r.outcome, 'staff_approved') AS outcome, r.priority, r.note, r.created_at,
        s.id AS school_id, s.name AS school_name
        FROM domain_rules r LEFT JOIN domain_rule_approves a ON a.rule_id = r.id LEFT JOIN school_endings e ON e.rule_id = r.id LEFT JOIN schools s ON s.id = e.school_id";

    public static function list(Call $call): Response
    {
        $db = $call->app->db;
        // The order in which Accounts::ruling() tries them.
        $rows = $db->all(self::SELECT . ' ORDER BY r.domain, r.priority DESC, r.local_pattern IS NULL, r.id');
        $counts = new EndingCounts($db, array_column($rows, 'domain'));
        return Response::json(['rules' => array_map(fn (array $r): array => self::show($counts, $r), $rows)]);
    }

    public static function create(Call $call): Response
    {
        $f = $call->fields();
        $sent = self::read($call, $f);
        $school = isset($call->body['school']) ? SchoolBook::field($call, $f) : null;
        foreach (['domain', 'outcome'] as $name) {
            isset($call->body[$name]) || $f->problem($name, 'This is missing.');
        }
        $f->done();
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call, $sent, $school): array {
            $rule = $sent + ['local_pattern' => null, 'priority' => 0, 'note' => null];
            self::queue($db, $call);
            $asked = self::check($call, $db, $rule, null);
            $db->run('INSERT INTO domain_rules (domain, local_pattern, outcome, priority, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$rule['domain'], $rule['local_pattern'], self::stored($rule), $rule['priority'], $rule['note'], $call->caller->userId, Work::now()]);
            $id = (int) $db->pdo()->lastInsertId();
            self::approves($db, $id, $rule);
            self::school($db, $call, $id, $rule, $school);
            Work::audit($call, 'owner.rule_created', 'domain_rule', $id, self::said($rule) + $asked);
            return self::reply($call, $db, $id);
        }), 201);
    }

    /** One step, all or nothing: there is no moment without the old rule or the new one. */
    public static function change(Call $call): Response
    {
        $id = Work::rowId($call, 'rule');
        $f = $call->fields();
        $sent = self::read($call, $f);
        $school = isset($call->body['school']) ? SchoolBook::field($call, $f) : null;
        $f->done();
        if (!$sent && $school === null) {
            throw ApiError::of('invalid', null, ['outcome' => 'Say what to change.']);
        }
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call, $id, $sent, $school): array {
            self::queue($db, $call);
            $db->one('SELECT id FROM domain_rules WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::of('not_found');
            $old = self::row($db, $id);
            $rule = $sent + $old;
            $changed = array_values(array_filter(self::PARTS, fn (string $k): bool => $k === 'priority' ? (int) $rule[$k] !== (int) $old[$k] : $rule[$k] !== $old[$k]));
            // Which school it belongs to changes nobody's role, so there is nothing to confirm about that.
            if ($school !== null && $rule['outcome'] !== 'blocked' && $school !== ($old['school_id'] === null ? null : (int) $old['school_id'])) {
                self::school($db, $call, $id, $rule, $school);
                Work::audit($call, 'owner.rule_school', 'domain_rule', $id, ['school' => [$old['school_id'], $school]]);
            }
            if (!$changed) {
                return self::reply($call, $db, $id);
            }
            $asked = self::check($call, $db, $rule, $old);
            $db->run('UPDATE domain_rules SET domain = ?, local_pattern = ?, outcome = ?, priority = ?, note = ? WHERE id = ?',
                [$rule['domain'], $rule['local_pattern'], self::stored($rule), $rule['priority'], $rule['note'], $id]);
            self::approves($db, $id, $rule);
            self::school($db, $call, $id, $rule, null);
            // Old and new, also of what stayed: one line tells the whole story. The note is the owner's own text, that it changed is enough.
            $said = array_map(fn ($was, $is): array => [$was, $is], self::said($old), self::said($rule));
            Work::audit($call, 'owner.rule_changed', 'domain_rule', $id, array_combine(array_keys(self::said($rule)), $said)
                + (in_array('note', $changed, true) ? ['note' => 'changed'] : []) + $asked);
            return self::reply($call, $db, $id);
        }));
    }

    /** New people are not matched any more. Accounts that exist stay as they are, also those a staff ending approved. */
    public static function delete(Call $call): Response
    {
        $id = Work::rowId($call, 'rule');
        Work::run($call->app->db, function (Db $db) use ($call, $id): void {
            $db->one('SELECT id FROM domain_rules WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::of('not_found');
            $row = self::row($db, $id);
            $db->run('DELETE FROM domain_rules WHERE id = ?', [$id]);
            Work::audit($call, 'owner.rule_deleted', 'domain_rule', $id, self::said($row));
        });
        return Response::none();
    }

    // ---------- what a rule may be ----------

    /** @return array<string,mixed> only what was sent, each part right by itself */
    private static function read(Call $call, Fields $f): array
    {
        Work::only($call, $f, 'confirm', 'school', ...self::PARTS);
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
            } elseif (Work::hasHiddenSigns($pattern ?? '')) {
                $f->problem('local_pattern', 'Only one line of ordinary text.');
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
    public static function queue(Db $db, Call $call): void
    {
        $db->one('SELECT id FROM users WHERE id = ? FOR UPDATE', [$call->caller->userId]);
    }

    /**
     * The parts together, and what the rule would do to people and to the other rules. Everything there is to confirm is said in
     * one refusal, so that "confirm": true never covers something the owner was not told.
     * @param array<string,mixed>|null $old the rule before a change
     * @return array<string,mixed> for the audit log: what was confirmed
     */
    private static function check(Call $call, Db $db, array $rule, ?array $old): array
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
            if (SchoolDomain::isDisguised($domain)) {
                $f->problem('domain', 'This ending uses letters of another alphabet, so it could be a look-alike. Pick one in plain letters.');
            }
        }
        $f->done();
        $others = $db->all(self::SELECT . ' WHERE r.id <> ? ORDER BY r.id', [$old['id'] ?? 0]);
        foreach ($others as $r) {
            if ($r['domain'] === $domain && $r['local_pattern'] === $pattern) {
                throw OwnerError::of('rule_exists', ['rules' => [self::other($r)]]);
            }
        }
        foreach ($others as $r) {
            if ($r['domain'] === $domain && in_array([$outcome, $r['outcome']], [['student', 'staff_approved'], ['staff_approved', 'student']], true)) {
                throw OwnerError::of('ending_is_both', ['rules' => [self::other($r)]]);
            }
        }
        $ask = self::questions($call, $db, $rule, $old, $others);
        if ($ask === null) {
            return [];
        }
        if (($call->body['confirm'] ?? false) !== true) {
            throw OwnerError::of($ask['reasons'][0], $ask);
        }
        return ['confirm' => true, 'reasons' => $ask['reasons'], 'counts' => $ask['counts'], 'rules' => array_map(fn (array $r): int => (int) $r['id'], $ask['rules'])];
    }

    /** What the owner should know before this is saved, or null. @param list<array> $others the other rules */
    private static function questions(Call $call, Db $db, array $rule, ?array $old, array $others): ?array
    {
        ['domain' => $domain, 'outcome' => $outcome, 'local_pattern' => $pattern] = $rule;
        $changed = fn (string ...$parts): bool => $old === null || array_filter($parts, fn (string $k): bool => (string) $rule[$k] !== (string) $old[$k] || ($rule[$k] === null) !== ($old[$k] === null)) !== [];
        $reasons = $near = [];
        $counts = EndingCounts::NONE;
        if ($changed('domain', 'outcome', 'local_pattern')) {
            $there = new EndingCounts($db, [$domain]);
            $counts = $pattern === null ? $there->on($domain, $outcome === 'staff_approved') : $there->fitting($domain, $pattern);
            if ($outcome === 'student') {
                [$name, $ending] = explode('@', mb_strtolower(trim((string) $call->app->config->get('owner_email')))) + ['', ''];
                if ($ending === $domain && ($pattern === null || Accounts::fits($pattern, "$name@$ending"))) {
                    $counts['owner'] = max(1, $counts['owner']);        // also before the owner's account has this address
                }
                if (array_sum($counts) > $counts['students'] + $counts['picture_students']) {
                    $reasons[] = 'ending_in_use';
                }
            } elseif ($outcome === 'staff_approved') {
                // Always: before the first child signs in there is nothing to count, and that is when this is set up.
                $reasons[] = 'confirm_staff_ending';
            }
        }
        if ($changed('domain', 'outcome', 'local_pattern', 'priority')) {
            foreach ($others as $r) {
                $wins = self::wins($rule, $r);
                if ($wins !== null) {
                    $near[] = self::other($r) + ['wins' => $wins];
                }
            }
            if ($near) {
                $reasons[] = 'rules_overlap';
            }
        }
        return $reasons ? ['reasons' => $reasons, 'counts' => $counts, 'rules' => $near,
            'says_student' => $outcome === 'staff_approved' && SchoolDomain::saysStudent($domain)] : null;
    }

    /**
     * Does one of two rules keep the other from counting for people it reaches? Then which: "this" (the one being saved) or
     * "other". Null when they do not meet, or say the same. As Accounts::ruling() decides:
     * - a name below the other's: the nearer one, for the people on it. A staff ending reaches no names below it;
     * - the same ending: a whole ending for students or blocked, with a higher priority, leaves a pattern nothing.
     */
    private static function wins(array $rule, array $other): ?string
    {
        if ($rule['outcome'] === $other['outcome']) {
            return null;
        }
        foreach ([['this', $rule, $other], ['other', $other, $rule]] as [$which, $a, $b]) {
            if (str_ends_with($a['domain'], ".{$b['domain']}") && $b['outcome'] !== 'staff_approved') {
                return $which;
            }
            if ($a['domain'] === $b['domain'] && $a['local_pattern'] === null && $b['local_pattern'] !== null && in_array($a['outcome'], ['student', 'blocked'], true)
                && (int) $a['priority'] > (int) $b['priority']) {
                return $which;
            }
        }
        return null;
    }

    /** Another rule, as a refusal names it. */
    private static function other(array $r): array
    {
        return ['id' => (string) $r['id'], 'domain' => $r['domain'], 'outcome' => $r['outcome'], 'local_pattern' => $r['local_pattern'], 'priority' => (int) $r['priority']];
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

    /** Every ending for students or staff is in a school. A blocked one is in none. */
    private static function school(Db $db, Call $call, int $id, array $rule, ?int $school): void
    {
        if ($rule['outcome'] === 'blocked') {
            $db->run('DELETE FROM school_endings WHERE rule_id = ?', [$id]);
        } else {
            SchoolBook::place($db, $call, $id, $rule['domain'], $school);
        }
    }

    private static function row(Db $db, int $id): array
    {
        return $db->one(self::SELECT . ' WHERE r.id = ?', [$id]) ?? throw ApiError::of('not_found');
    }

    /** What the audit log keeps of a rule. */
    private static function said(array $r): array
    {
        return ['domain' => $r['domain'], 'outcome' => $r['outcome'], 'local_pattern' => $r['local_pattern'], 'priority' => (int) $r['priority']];
    }

    /** The rule as it is now and, for a staff ending, the teachers who wait on it already. Inside the transaction. */
    private static function reply(Call $call, Db $db, int $id): array
    {
        $row = self::row($db, $id);
        return ['rule' => self::show(new EndingCounts($db, [$row['domain']]), $row)] + WaitingTeachers::of($call, $db, $id);
    }

    /** With a pattern there is no count: which students fit it cannot be known, because their addresses are not kept. */
    private static function show(EndingCounts $counts, array $r): array
    {
        return ['id' => (string) $r['id'], 'domain' => $r['domain'], 'outcome' => $r['outcome'], 'local_pattern' => $r['local_pattern'],
            'priority' => (int) $r['priority'], 'note' => $r['note'], 'created_at' => Work::ms($r['created_at']),
            'accounts' => $r['local_pattern'] === null ? $counts->on($r['domain'], $r['outcome'] === 'staff_approved') : null,
            'school' => $r['school_id'] === null ? null : ['id' => (string) $r['school_id'], 'name' => $r['school_name']]];
    }
}
