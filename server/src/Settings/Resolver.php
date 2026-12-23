<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Classes\Enrollments;
use SnowDay\Core\App;

/** Which value counts: the child's own, then the class's, then the site's (PLAT-55). Only the result goes to a browser. */
final class Resolver
{
    /**
     * @param array $class a layer of Store @param array $child the same
     * @return array<string,array{value:mixed, from:string}>
     */
    public static function values(array $class, array $child = Store::NOTHING): array
    {
        $out = [];
        foreach (SettingsList::of('class') + SettingsList::of('child') as $key => $one) {
            $out[$key] = match (true) {
                isset($child['values'][$key]) => ['value' => $child['values'][$key], 'from' => 'child'],
                isset($class['values'][$key]) => ['value' => $class['values'][$key], 'from' => 'class'],
                default => ['value' => $one['default'], 'from' => 'site'],
            };
        }
        return $out;
    }

    /** @return array{rule:string, from:string} auto, focus, review or off */
    public static function rule(string $id, array $class, array $child = Store::NOTHING): array
    {
        return match (true) {
            isset($child['skills'][$id]) => ['rule' => $child['skills'][$id], 'from' => 'child'],
            isset($class['skills'][$id]) => ['rule' => $class['skills'][$id], 'from' => 'class'],
            default => ['rule' => 'auto', 'from' => 'site'],
        };
    }

    /**
     * What may be asked: subject => skill id => rule, for the subjects in use, at their question grades. Exactly what the
     * teacher set, so a list can be empty.
     * @return array<string,array<string,string>>
     */
    public static function pools(array $class, array $child = Store::NOTHING): array
    {
        $values = self::values($class, $child);
        $mode = $values['subject_mode']['value'];
        $out = $mode === 'both' ? ['math' => [], 'ela' => []] : [$mode => []];
        foreach (SkillList::all() as $id => $skill) {
            $s = $skill['subject'];
            if (isset($out[$s]) && SkillList::has($id, $values["q_grade_$s"]['value'])) {
                $rule = self::rule($id, $class, $child)['rule'];
                if ($rule !== 'off') {
                    $out[$s][$id] = $rule;
                }
            }
        }
        return $out;
    }

    /**
     * The config of one child, complete, for GET /me/config and for a sync reply. Never a question grade, a standard code or
     * where a value came from. "version" is made from the rest, so it changes when, and only when, something in it does.
     * @return array{version:string, settings:array<string,mixed>, skills:object}
     */
    public static function forStudent(App $app, int $userId): array
    {
        $db = $app->db;
        $in = Enrollments::current($db, $userId);
        if ($in !== null) {
            $class = Store::ofClass($db, (int) $in['id']);
            $child = Store::ofChildren($db, (int) $in['id'], $userId)[$userId] ?? Store::NOTHING;
        } else {
            // No class: the site's settings, and the grades that applied last, or the one the child picked.
            $u = $db->one('SELECT self_grade, frozen_q_math, frozen_q_ela FROM users WHERE id = ?', [$userId]);
            $class = Store::NOTHING;
            $child = ['values' => array_filter(['appearance_grade' => $u['self_grade'], 'q_grade_math' => $u['frozen_q_math'] ?? $u['self_grade'],
                'q_grade_ela' => $u['frozen_q_ela'] ?? $u['self_grade']], fn ($g) => $g !== null), 'skills' => []];
        }
        return self::config($class, $child, $app->flags->get('earn_rate'));
    }

    /** @return array{version:string, settings:array<string,mixed>, skills:object} */
    public static function config(array $class, array $child, int $earnRate): array
    {
        $values = self::values($class, $child);
        $settings = [];
        foreach ($values as $key => $v) {
            if (SettingsList::all()[$key]['browser'] ?? true) {
                $settings[$key] = $v['value'];
            }
        }
        $settings['voice'] = $settings['voice'] && $values['voiceAnswers']['value'];
        $settings['earnRate'] = $earnRate;

        $skills = [];
        foreach (self::served($class, $child) as $subject => $pool) {
            foreach ($pool as $id => $rule) {
                $skills[$subject][] = ['id' => $id, 'step' => SkillList::step($id, $values["q_grade_$subject"]['value'])] + ($rule === 'auto' ? [] : ['rule' => $rule]);
            }
        }
        $config = ['settings' => $settings, 'skills' => (object) $skills];
        return ['version' => substr(hash('sha256', json_encode($config, JSON_THROW_ON_ERROR)), 0, 16)] + $config;
    }

    /**
     * Saving refuses to switch everything off, but a child can still end there: a new class, a new grade. A subject with nothing
     * left is left out; with nothing left at all, the child gets every skill of the grade, because a game must ask something.
     */
    private static function served(array $class, array $child): array
    {
        return array_filter(self::pools($class, $child)) ?: self::pools(['skills' => []] + $class, ['skills' => []] + $child);
    }
}
