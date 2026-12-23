<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Classes\Enrollments;
use SnowDay\Core\App;

/** Which value counts: the child's own, then the class's, then the site's (PLAT-55). Only the result goes to a browser. */
final class Resolver
{
    /** Skills with "focus" in one subject (DASH-20). */
    public const MOST_FOCUS = 4;

    /** The order and the numbers of "r" in the config: a word would say something about the child. */
    private const NUMBER = ['focus' => 1, 'review' => 2];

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
        // The class's off-switch for microphones is stronger than a child's own setting (D57).
        if ($out['voice']['value'] && !$out['voiceAnswers']['value']) {
            $out['voice'] = ['value' => false, 'from' => $out['voiceAnswers']['from']];
        }
        return $out;
    }

    /**
     * The rule for every skill: auto, focus, review or off. A child has four focus skills in a subject at most: when the class
     * brings more than there is room for beside the child's own, the last ones count as auto.
     * Those carry over_limit: true.
     * @return array<string,array{rule:string, from:string, over_limit?:true}>
     */
    public static function rules(array $class, array $child = Store::NOTHING): array
    {
        $out = [];
        foreach (SkillList::all() as $id => $_) {
            $out[$id] = match (true) {
                isset($child['skills'][$id]) => ['rule' => $child['skills'][$id], 'from' => 'child'],
                isset($class['skills'][$id]) => ['rule' => $class['skills'][$id], 'from' => 'class'],
                default => ['rule' => 'auto', 'from' => 'site'],
            };
        }
        foreach (self::focused($class, $child) as $ids) {
            usort($ids, fn ($a, $b) => ($out[$b]['from'] === 'child') <=> ($out[$a]['from'] === 'child'));      // the child's own first
            foreach (array_slice($ids, self::MOST_FOCUS) as $id) {
                $out[$id] = ['rule' => 'auto', 'over_limit' => true] + $out[$id];
            }
        }
        return $out;
    }

    /** The skills set to focus that have questions here, before the limit. @return array{math:list<string>, ela:list<string>} */
    public static function focused(array $class, array $child = Store::NOTHING): array
    {
        $values = self::values($class, $child);
        $out = ['math' => [], 'ela' => []];
        foreach (SkillList::all() as $id => $skill) {
            $s = $skill['subject'];
            if (($child['skills'][$id] ?? $class['skills'][$id] ?? '') === 'focus' && (isset($child['extra'][$id]) || SkillList::has($id, $values["q_grade_$s"]['value']))) {
                $out[$s][] = $id;
            }
        }
        return $out;
    }

    /**
     * What may be asked, for the subjects in use: at their question grades, and the skills of another grade that the teacher
     * added for this child. Exactly what was set, so a list can be empty.
     * @return array<string,array<string,string>> subject => "skill id:grade" => rule
     */
    public static function pools(array $class, array $child = Store::NOTHING): array
    {
        $values = self::values($class, $child);
        $mode = $values['subject_mode']['value'];
        $out = $mode === 'both' ? ['math' => [], 'ela' => []] : [$mode => []];
        foreach (self::rules($class, $child) as $id => ['rule' => $rule, 'from' => $from]) {
            $s = SkillList::all()[$id]['subject'];
            if (!isset($out[$s])) {
                continue;
            }
            $grade = $values["q_grade_$s"]['value'];
            if ($rule !== 'off' && SkillList::has($id, $grade)) {
                $out[$s]["$id:$grade"] = $rule;
            }
            // Added on purpose for this child, so the class's "off" does not stop it; the child's own does.
            $more = $child['extra'][$id] ?? null;
            if ($more !== null && ($rule !== 'off' || $from !== 'child')) {
                $out[$s]["$id:$more"] = $rule === 'off' ? 'auto' : $rule;
            }
        }
        return $out;
    }

    /**
     * The config of one child, complete, for GET /me/config and for a sync reply. Never a question grade, a skill's id, a
     * standard code or where a value came from (D60). "qs" is a code for the level of each subject, made like those of the skills. "version" is made from the rest, so it changes when, and only when, something in it does.
     * @return array{version:string, settings:array<string,mixed>, qs:object, skills:object}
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
                'q_grade_ela' => $u['frozen_q_ela'] ?? $u['self_grade']], fn ($g) => $g !== null)] + Store::NOTHING;
        }
        return self::config($class, $child, $app->flags->get('earn_rate'));
    }

    /** @return array{version:string, settings:array<string,mixed>, qs:object, skills:object} */
    public static function config(array $class, array $child, int $earnRate): array
    {
        $values = self::values($class, $child);
        $settings = [];
        foreach ($values as $key => $v) {
            if (SettingsList::all()[$key]['browser'] ?? true) {
                $settings[$key] = $v['value'];
            }
        }
        $settings['earnRate'] = $earnRate;

        $skills = $levels = [];
        foreach (self::served($class, $child) as $subject => $pool) {
            foreach ($pool as $pair => $rule) {
                [$id, $grade] = explode(':', $pair);
                $skills[$subject][] = ['t' => SkillList::token($id, (int) $grade)] + (isset(self::NUMBER[$rule]) ? ['r' => self::NUMBER[$rule]] : []);
            }
            $skills[$subject] = self::inOrder($skills[$subject]);
            // An added skill has a grade of its own, so the list alone does not say which level the subject is at.
            $levels[$subject] = SkillList::token($subject, $values["q_grade_$subject"]['value']);
        }
        $config = ['settings' => $settings, 'qs' => (object) $levels, 'skills' => (object) $skills];
        return ['version' => substr(hash('sha256', json_encode($config, JSON_THROW_ON_ERROR)), 0, 16)] + $config;
    }

    /**
     * By token, because the catalogue's order would begin with the lowest grade. As text: <=> would read "298707e5" as a number.
     * @param list<array{t:string, r?:int}> $entries
     */
    public static function inOrder(array $entries): array
    {
        usort($entries, fn ($a, $b) => strcmp($a['t'], $b['t']));
        return $entries;
    }

    /**
     * Saving refuses to switch everything off, but a child can still end there: a new class, a new grade. A subject with nothing
     * left is left out; with nothing left at all, the child gets every skill of the grade, because a game must ask something.
     */
    private static function served(array $class, array $child): array
    {
        return array_filter(self::pools($class, $child)) ?: array_filter(self::pools(['skills' => []] + $class, ['skills' => []] + $child));
    }
}
