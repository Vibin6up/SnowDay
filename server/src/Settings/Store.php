<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Classes\Work;
use SnowDay\Core\{Call, Db};

/**
 * Settings in the database. A layer is what one class, or one child in one class, has set: ['values' => [key => value],
 * 'skills' => [skill id => rule], 'extra' => [skill id => grade]]; extra is one child's only. What is not in it was not set. Whoever writes holds the class row (Work::lockActive).
 */
final class Store
{
    public const NOTHING = ['values' => [], 'skills' => [], 'extra' => []];

    public static function ofClass(Db $db, int $classId): array
    {
        $row = $db->one('SELECT * FROM class_settings WHERE class_id = ?', [$classId]) ?? [];
        $rules = $db->all('SELECT k.skill_id, r.rule FROM class_skill_rules r JOIN skills k ON k.skill_key = r.skill_key WHERE r.class_id = ?', [$classId]);
        return ['values' => self::values($row, 'class'), 'skills' => self::rules($rules), 'extra' => []];
    }

    /**
     * The children who are in the class now, also those with nothing of their own.
     * @return array<int,array{id:string, values:array<string,mixed>, skills:array<string,string>, extra:array<string,int>}> by account number; id is the public one
     */
    public static function ofChildren(Db $db, int $classId, ?int $only = null): array
    {
        $one = $only === null ? '' : ' AND e.user_id = ' . $only;
        $out = [];
        foreach ($db->all("SELECT s.*, e.user_id AS child, u.public_id FROM enrollments e JOIN users u ON u.id = e.user_id
            LEFT JOIN student_settings s ON s.class_id = e.class_id AND s.user_id = e.user_id
            WHERE e.class_id = ? AND e.status = 'active'$one ORDER BY e.user_id", [$classId]) as $row) {
            $out[$row['child']] = ['id' => $row['public_id'], 'values' => self::values($row, 'child'), 'skills' => [], 'extra' => self::extra($row)];
        }
        $rules = [];
        foreach ($db->all('SELECT e.user_id, k.skill_id, e.rule FROM student_skill_rules e JOIN skills k ON k.skill_key = e.skill_key WHERE e.class_id = ?' . $one, [$classId]) as $row) {
            $rules[$row['user_id']][] = $row;
        }
        foreach (array_intersect_key($rules, $out) as $userId => $rows) {        // a child who left keeps rows here, which count for nobody
            $out[$userId]['skills'] = self::rules($rows);
        }
        return $out;
    }

    /** Writes what differs between the two layers, with one line in the audit log for each. $userId null: the class. */
    public static function save(Call $call, int $classId, ?int $userId, array $old, array $new): void
    {
        $values = self::changes($old['values'], $new['values']);
        $skills = self::changes($old['skills'], $new['skills']);
        $extra = self::changes($old['extra'], $new['extra']);
        if (!$values && !$skills && !$extra) {
            return;
        }
        $db = $call->app->db;
        $by = $call->caller->userId;
        $now = Work::now();
        $row = self::row($new, $userId === null) + ['updated_by' => $by, 'updated_at' => $now];
        $set = implode(', ', array_map(fn ($k) => "$k = ?", array_keys($row)));
        if ($userId === null) {
            $db->run("UPDATE class_settings SET $set, rev = rev + 1 WHERE class_id = ?", [...array_values($row), $classId]);
        } else {
            $all = ['class_id' => $classId, 'user_id' => $userId] + $row;
            $db->run('INSERT INTO student_settings (' . implode(', ', array_keys($all)) . ') VALUES (' . implode(', ', array_fill(0, count($all), '?')) . ")
                ON DUPLICATE KEY UPDATE $set, rev = rev + 1", [...array_values($all), ...array_values($row)]);
        }

        $table = $userId === null ? 'class_skill_rules' : 'student_skill_rules';
        $who = ['class_id' => $classId] + ($userId === null ? [] : ['user_id' => $userId]);
        $keys = $skills ? SkillList::keys($db, array_keys($skills)) : [];
        foreach ($skills as $id => [, $rule]) {
            $at = $who + ['skill_key' => $keys[$id]];
            if ($rule === null) {
                $db->run("DELETE FROM $table WHERE " . implode(' AND ', array_map(fn ($k) => "$k = ?", array_keys($at))), array_values($at));
            } else {
                $all = $at + ['rule' => $rule, 'updated_by' => $by, 'updated_at' => $now];
                $db->run("INSERT INTO $table (" . implode(', ', array_keys($all)) . ') VALUES (' . implode(', ', array_fill(0, count($all), '?')) . ')
                    ON DUPLICATE KEY UPDATE rule = ?, until_day = NULL, updated_by = ?, updated_at = ?', [...array_values($all), $rule, $by, $now]);
            }
        }

        $named = fn (string $kind, array $changes): array => array_combine(array_map(fn ($id) => "$kind:$id", array_keys($changes)), $changes);
        foreach ($values + $named('skill', $skills) + $named('extra', $extra) as $key => [$from, $to]) {
            Work::audit($call, $userId === null ? 'settings.class' : 'settings.child', $classId, $userId === null ? 'class' : 'user', $userId ?? $classId,
                ['key' => $key, 'old' => $from, 'new' => $to]);
        }
    }

    /** @return array<string,array{mixed,mixed}> key => [before, after]; null = not set */
    private static function changes(array $old, array $new): array
    {
        $out = [];
        foreach ($old + $new as $key => $_) {
            $pair = [$old[$key] ?? null, $new[$key] ?? null];
            if ($pair[0] !== $pair[1]) {
                $out[$key] = $pair;
            }
        }
        return $out;
    }

    /** A value the list does not know (any more) counts as not set. */
    private static function values(array $row, string $scope): array
    {
        $kept = $row;
        foreach (['game_json', 'access_json'] as $column) {
            $more = json_decode($row[$column] ?? '', true);
            $kept += is_array($more) ? $more : [];
        }
        $out = [];
        foreach (SettingsList::of($scope) as $key => $one) {
            if (isset($kept[$key]) && SettingsList::fits($one, $kept[$key])) {
                $out[$key] = $kept[$key];
            }
        }
        return $out;
    }

    /** @return array<string,mixed> the columns; for a child null = as the class */
    private static function row(array $layer, bool $class): array
    {
        $row = $game = $access = [];
        foreach (SettingsList::of($class ? 'class' : 'child') as $key => $one) {
            $v = $layer['values'][$key] ?? null;
            if (SettingsList::isColumn($key)) {
                $row[$key] = $v;
            } elseif ($v !== null && !$class && ($one['support'] ?? false)) {
                $access[$key] = $v;
            } elseif ($v !== null) {
                $game[$key] = $v;
            }
        }
        if ($layer['extra']) {
            $game['extraSkills'] = $layer['extra'];
        }
        $json = fn (array $part): ?string => $part || $class ? json_encode((object) $part, JSON_THROW_ON_ERROR) : null;
        return $row + ['game_json' => $json($game)] + ($class ? [] : ['access_json' => $json($access)]);
    }

    /** Skills from another grade, kept in game_json: only pairs that the game has, and none of K. */
    private static function extra(array $row): array
    {
        $kept = json_decode($row['game_json'] ?? '', true)['extraSkills'] ?? null;
        return array_filter(is_array($kept) ? $kept : [], fn ($grade, $id) => is_int($grade) && $grade !== SkillList::K && SkillList::has((string) $id, $grade), ARRAY_FILTER_USE_BOTH);
    }

    private static function rules(array $rows): array
    {
        return array_intersect_key(array_column($rows, 'rule', 'skill_id'), SkillList::all());
    }
}
