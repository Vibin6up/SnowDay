<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\{ApiError, Call, Db, Fields, Response};

/** The owner's schools: a name, and which email endings belong to it (DomainRules puts them in). What a school decides is in Classes\Schools. */
final class SchoolBook
{
    private const SELECT = "SELECT s.id, s.name, (SELECT COUNT(*) FROM school_endings e WHERE e.school_id = s.id) AS endings,
        (SELECT COUNT(*) FROM school_people p JOIN users u ON u.id = p.user_id WHERE p.school_id = s.id AND u.role = 'teacher') AS teachers,
        (SELECT COUNT(*) FROM school_people p JOIN users u ON u.id = p.user_id WHERE p.school_id = s.id AND u.role = 'student') AS children FROM schools s";

    public static function list(Call $call): Response
    {
        return Response::json(['schools' => array_map(self::show(...), $call->app->db->all(self::SELECT . ' ORDER BY s.name, s.id'))]);
    }

    /** teachers: marked by hand. children: made with a picture card there. */
    private static function show(array $s): array
    {
        return ['id' => (string) $s['id'], 'name' => $s['name'], 'endings' => (int) $s['endings'], 'teachers' => (int) $s['teachers'], 'children' => (int) $s['children']];
    }

    public static function create(Call $call): Response
    {
        $name = self::name($call);
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call, $name): array {
            DomainRules::queue($db, $call);
            self::isNew($db, $name, 0);
            $db->run('INSERT INTO schools (name, created_by, created_at) VALUES (?, ?, ?)', [$name, $call->caller->userId, Work::now()]);
            $id = (int) $db->pdo()->lastInsertId();
            Work::audit($call, 'owner.school_created', 'school', $id);
            return self::reply($db, $id);
        }), 201);
    }

    public static function rename(Call $call): Response
    {
        $id = Work::rowId($call, 'school');
        $name = self::name($call);
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call, $id, $name): array {
            DomainRules::queue($db, $call);
            self::mustBe($db, $id);
            self::isNew($db, $name, $id);
            if ($db->run('UPDATE schools SET name = ? WHERE id = ?', [$name, $id]) === 1) {
                Work::audit($call, 'owner.school_renamed', 'school', $id);
            }
            return self::reply($db, $id);
        }));
    }

    /** Only an empty one: otherwise its teachers and children would belong nowhere from one moment to the next. */
    public static function delete(Call $call): Response
    {
        $id = Work::rowId($call, 'school');
        Work::run($call->app->db, function (Db $db) use ($call, $id): void {
            DomainRules::queue($db, $call);
            self::mustBe($db, $id);
            $s = $db->one(self::SELECT . ' WHERE s.id = ?', [$id]);
            if ($s['endings'] > 0 || $s['teachers'] > 0 || $s['children'] > 0) {
                throw OwnerError::of('school_in_use');
            }
            $db->run('DELETE FROM schools WHERE id = ?', [$id]);
            Work::audit($call, 'owner.school_deleted', 'school', $id);
        });
        return Response::none();
    }

    private static function name(Call $call): string
    {
        $f = $call->fields();
        Work::only($call, $f, 'name');
        $name = trim((string) Work::note($f, 'name', 80));
        $name !== '' || $f->problem('name', 'Give the school a name.');
        $f->done();
        return $name;
    }

    private static function isNew(Db $db, string $name, int $but): void
    {
        if ($db->one('SELECT id FROM schools WHERE name = ? AND id <> ?', [$name, $but]) !== null) {
            throw ApiError::of('invalid', null, ['name' => 'You have a school with this name already.']);
        }
    }

    private static function mustBe(Db $db, int $id): void
    {
        $db->one('SELECT id FROM schools WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::of('not_found');
    }

    private static function reply(Db $db, int $id): array
    {
        return ['school' => self::show($db->one(self::SELECT . ' WHERE s.id = ?', [$id]))];
    }

    // ---------- for the other calls of the owner ----------

    /** A school's number as a browser sends it ("3"), or null with the problem noted. */
    public static function field(Call $call, Fields $f): ?int
    {
        $v = $call->body['school'] ?? null;
        $id = is_string($v) && preg_match('/^[1-9]\d{0,8}$/D', $v) ? (int) $v : null;
        return $id !== null && $call->app->db->one('SELECT id FROM schools WHERE id = ?', [$id]) !== null ? $id : $f->problem('school', 'Pick a school from your list.');
    }

    /** Puts an ending into a school. Without one named: beside the endings of the same family of names, else into a school of its own. */
    public static function place(Db $db, Call $call, int $ruleId, string $domain, ?int $school): void
    {
        $has = $db->one('SELECT school_id FROM school_endings WHERE rule_id = ?', [$ruleId]);
        if ($school === null && $has !== null) {
            return;
        }
        if ($school === null) {
            $fits = [];
            foreach ($db->all('SELECT r.domain, e.school_id FROM school_endings e JOIN domain_rules r ON r.id = e.rule_id ORDER BY CHAR_LENGTH(r.domain), r.id') as $r) {
                if ($r['domain'] === $domain || str_ends_with($domain, ".$r[domain]") || str_ends_with($r['domain'], ".$domain")) {
                    $fits[(int) $r['school_id']] = true;
                }
            }
            // Never a silent choice between two.
            count($fits) > 1 && throw ApiError::of('invalid', null, ['school' => 'This ending fits more than one of your schools. Say which one it belongs to.']);
            $school = array_key_first($fits);
        }
        if ($school === null) {
            $name = substr($domain, 0, 80);
            $school = $db->one('SELECT id FROM schools WHERE name = ?', [$name])['id'] ?? null;
            if ($school === null) {
                $db->run('INSERT INTO schools (name, created_by, created_at) VALUES (?, ?, ?)', [$name, $call->caller->userId, Work::now()]);
                $school = (int) $db->pdo()->lastInsertId();
            }
        }
        $db->run('REPLACE INTO school_endings (rule_id, school_id) VALUES (?, ?)', [$ruleId, $school]);
    }
}
