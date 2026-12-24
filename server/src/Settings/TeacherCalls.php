<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Classes\{Agreement, ClassError, Work};
use SnowDay\Core\{ApiError, Call, Db, Fields, Response};

/** The teacher reads and changes the settings of a class ("Set all") and of one child. App has checked class, role and child. */
final class TeacherCalls
{
    private const RULES = ['auto', 'focus', 'review', 'off'];

    public static function getClass(Call $call): Response
    {
        return Response::json(self::classView($call, (int) $call->class['id']));
    }

    /** Set all. Children's own settings stay, unless clear_children is true: then those for the keys sent go. */
    public static function changeClass(Call $call): Response
    {
        [$f, $sent] = self::read($call, 'class');
        $clear = $call->body['clear_children'] ?? false;
        is_bool($clear) || $f->problem('clear_children', '"clear_children" must be true or false.');
        $f->done();
        $classId = (int) $call->class['id'];
        $count = Work::run($call->app->db, function (Db $db) use ($call, $f, $sent, $clear, $classId): array {
            Work::lockActive($db, $classId);
            $old = Store::ofClass($db, $classId);
            [$new, $skills] = self::change($f, $sent, $old, fn (array $layer) => [$layer, Store::NOTHING]);
            // "auto" is what a class has without a rule.
            $new['skills'] = array_filter($new['skills'], fn ($rule) => $rule !== 'auto');
            Store::save($call, $classId, null, $old, $new);

            $count = ['changed' => 0, 'left_alone' => 0, 'cleared' => 0, 'over_focus_limit' => 0];
            foreach (Store::ofChildren($db, $classId) as $userId => $child) {
                $own = array_intersect_key($child['values'], $sent['set']) || array_intersect_key($child['skills'] + $child['extra'], $skills);
                $after = $child;
                if ($own && $clear) {
                    $after = ['values' => array_diff_key($child['values'], $sent['set']), 'skills' => array_diff_key($child['skills'], $skills),
                        'extra' => array_diff_key($child['extra'], $skills)];
                    Store::save($call, $classId, $userId, $child, $after);
                }
                $count['over_focus_limit'] += (int) (array_column(Resolver::rules($new, $after), 'over_limit') !== []);
                $count['cleared'] += (int) ($own && $clear);
                $count['left_alone'] += (int) ($own && !$clear);
                $count['changed'] += (int) (self::plays($old, $child) !== self::plays($new, $after));
            }
            return $count;
        });
        return Response::json(self::classView($call, $classId) + ['children' => $count]);
    }

    public static function getChild(Call $call): Response
    {
        return Response::json(self::childView($call->app->db, (int) $call->class['id'], (int) $call->student['id']));
    }

    public static function changeChild(Call $call): Response
    {
        [$f, $sent] = self::read($call, 'child');
        $f->done();
        return self::act($call, fn (array $class, array $child) => self::change($f, $sent, $child, fn (array $layer) => [$class, $layer])[0]);
    }

    /** Everything as the class has it. */
    public static function clearChild(Call $call): Response
    {
        return self::act($call, fn () => Store::NOTHING);
    }

    // ---------- shared ----------

    /** $work gets the layers of the class and the child and gives back the child's new one. */
    private static function act(Call $call, callable $work): Response
    {
        $classId = (int) $call->class['id'];
        $userId = (int) $call->student['id'];
        Work::run($call->app->db, function (Db $db) use ($call, $classId, $userId, $work): void {
            Work::lockActive($db, $classId);
            $old = self::child($db, $classId, $userId);       // under the lock: the child may have moved a moment ago
            Store::save($call, $classId, $userId, $old, $work(Store::ofClass($db, $classId), $old));
        });
        return Response::json(self::childView($call->app->db, $classId, $userId));
    }

    private static function child(Db $db, int $classId, int $userId): array
    {
        return Store::ofChildren($db, $classId, $userId)[$userId] ?? throw ClassError::of('not_in_class');
    }

    /** What can be checked without knowing the question grades. @return array{Fields, array{set:array, skills:array, standards:array, extra:array}} */
    private static function read(Call $call, string $scope): array
    {
        $f = $call->fields();
        $sent = ['set' => [], 'skills' => [], 'standards' => [], 'extra' => []];
        foreach ($call->body as $part => $v) {
            if ($scope === 'class' && $part === 'clear_children') {
                continue;
            }
            if (!isset($sent[$part]) || ($scope === 'class' && $part === 'extra')) {
                $f->problem((string) $part, '"' . mb_substr((string) $part, 0, 40) . '" is not known here. Settings go inside "set".');
            } elseif (!is_array($v)) {
                $f->problem($part, "\"$part\" must be an object.");
            } else {
                $sent[$part] = $v;
            }
        }
        foreach ($sent['set'] as $key => $v) {
            $wrong = SettingsList::problem((string) $key, $v, $scope, $call->caller->role);
            $wrong === null || $f->problem((string) $key, $wrong);
        }
        foreach (['skills', 'standards'] as $part) {
            foreach ($sent[$part] as $id => $rule) {
                $name = '"' . mb_substr((string) $id, 0, 40) . '"';
                if ($part === 'skills' && !isset(SkillList::all()[$id])) {
                    $f->problem("skills.$id", "$name is not a skill of the game.");
                } elseif ($rule !== null && !in_array($rule, self::RULES, true)) {
                    $f->problem("$part.$id", "$name must be auto, focus, review or off.");
                }
            }
        }
        foreach ($sent['extra'] as $id => $grade) {
            if ($grade !== null && !(is_int($grade) && $grade !== SkillList::K && SkillList::has((string) $id, $grade))) {
                $f->problem("extra.$id", 'The game has no questions for "' . mb_substr((string) $id, 0, 40) . '" at that grade.');
            } elseif (!isset(SkillList::all()[$id])) {
                $f->problem("extra.$id", '"' . mb_substr((string) $id, 0, 40) . '" is not a skill of the game.');
            }
        }
        return [$f, $sent];
    }

    /**
     * The layer with the changes in it, checked against the grades it will have. $layers: from this layer to [class, child].
     * @return array{array, array<string,?string>} the layer, and the rule for each skill named, standards spelled out
     */
    private static function change(Fields $f, array $sent, array $layer, callable $layers): array
    {
        $set = fn (array $had, array $new): array => array_filter($new + $had, fn ($v) => $v !== null);
        $focused = Resolver::focused(...$layers($layer));
        $layer = ['values' => $set($layer['values'], $sent['set']), 'skills' => $layer['skills'], 'extra' => $set($layer['extra'], $sent['extra'])];
        $values = Resolver::values(...$layers($layer));
        $gradeOf = ['math' => $values['q_grade_math']['value'], 'ela' => $values['q_grade_ela']['value']];

        $skills = $sent['skills'];
        foreach ($sent['standards'] as $code => $rule) {
            $ids = SkillList::withCode((string) $code, $gradeOf);
            $ids || $f->problem("standards.$code", '"' . mb_substr((string) $code, 0, 40) . '" has no questions at this question grade.');
            $skills += array_fill_keys($ids, $rule);                   // a skill named by itself wins
        }
        foreach ($sent['skills'] as $id => $rule) {
            // "off" and "as before" are fine at any grade: they switch nothing on. So is any rule for a K skill: the class may be at
            // grade 1 with one child at K, and at another level the rule waits and counts for nothing.
            if (!in_array($rule, [null, 'off'], true) && !isset($layer['extra'][$id]) && !SkillList::isK($id) && !SkillList::has($id, $gradeOf[SkillList::all()[$id]['subject']])) {
                $f->problem("skills.$id", "\"$id\" has no questions at this question grade, so it cannot be switched on.");
            }
        }
        $f->done();
        $layer['skills'] = $set($layer['skills'], $skills);

        foreach (Resolver::focused(...$layers($layer)) as $subject => $now) {
            // Only when there are more than before: too many from an older change must not block an unrelated one.
            if (count($now) > max(Resolver::MOST_FOCUS, count($focused[$subject]))) {
                $f->problem('skills', 'Focus on ' . Resolver::MOST_FOCUS . ($subject === 'math' ? ' math' : ' ELA') . ' skills at most. Take one off first.');
            }
        }
        $f->done();

        if ($skills || $sent['extra'] || array_intersect_key($sent['set'], ['q_grade_math' => 0, 'q_grade_ela' => 0, 'subject_mode' => 0])) {
            $empty = array_keys(array_filter(Resolver::pools(...$layers($layer)), fn ($pool) => !$pool));
            if ($empty) {
                throw new ApiError(422, 'all_skills_off', 'Every skill of a subject would be off. Leave one on, or choose the other subject only.', null,
                    array_fill_keys($empty, 'Every skill is off.'));
            }
        }
        return [$layer, $skills];
    }

    /** All that decides how the game plays for a child, to see whether a change reached them. */
    private static function plays(array $class, array $child): array
    {
        return [array_column(Resolver::values($class, $child), 'value'), Resolver::pools($class, $child)];
    }

    private static function classView(Call $call, int $classId): array
    {
        $db = $call->app->db;
        $class = Store::ofClass($db, $classId);
        $own = [];
        $not = array_column($db->all('SELECT u.public_id FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = ? AND ' . Agreement::BLOCKED, [$classId]), 'public_id');
        foreach (Store::ofChildren($db, $classId) as $child) {
            if (in_array($child['id'], $not, true)) {
                continue;                    // in a family class, before the parent's agreement
            }
            // Only how many: this page may be on a projector, and "reading grade" or "read aloud" beside a name says too much.
            // Added skills count as one, as in the roster's own_settings.
            $n = count($child['values']) + count($child['skills']) + (int) ($child['extra'] !== []);
            if ($n) {
                $own[] = ['id' => $child['id'], 'own' => $n];
            }
        }
        return ['settings' => array_intersect_key(Resolver::values($class), SettingsList::of('class')), 'skills' => self::skillView($class),
            'children_with_own' => $own, 'list' => SettingsList::describe()]
            + ($call->caller->role === 'owner' ? ['site' => SettingsList::site($call->app->flags)] : []);
    }

    private static function childView(Db $db, int $classId, int $userId): array
    {
        $child = self::child($db, $classId, $userId);
        $class = Store::ofClass($db, $classId);
        $without = Resolver::values($class);
        $settings = [];
        foreach (array_intersect_key(Resolver::values($class, $child), SettingsList::of('child')) as $key => $v) {
            // "own" can differ from the value: the class's off-switch for microphones is stronger.
            $settings[$key] = $v + ['own' => $child['values'][$key] ?? null, 'class_value' => $without[$key]['value']];
        }
        return ['student' => $child['id'], 'settings' => $settings, 'skills' => self::skillView($class, $child)];
    }

    /** Every skill of the game, with the code at the question grade that counts here (null: none, D65). A K skill always has its own. */
    private static function skillView(array $class, array $child = Store::NOTHING): array
    {
        $values = Resolver::values($class, $child);
        $rules = Resolver::rules($class, $child);
        $out = [];
        foreach (SkillList::all() as $id => $s) {
            $grade = $values["q_grade_{$s['subject']}"]['value'];
            $extra = $child['extra'][$id] ?? null;
            $out[] = ['id' => $id, 'subject' => $s['subject'], 'name' => $s['name'], 'strand' => $s['strand'], 'grades' => array_keys($s['codes']),
                'available' => SkillList::has($id, $grade), 'extra_grade' => $extra,
                'standard_code' => $s['codes'][SkillList::has($id, $grade) ? $grade : $extra] ?? $s['codes'][SkillList::K] ?? null] + $rules[$id] + ['over_limit' => false];
        }
        return $out;
    }
}
