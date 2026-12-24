<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\{Call, Db, Fields, Response};

/** The site-wide switches the owner may turn from a screen. The bounds may be narrower than those of Core\Flags, never wider. */
final class Switches
{
    /** name => the choices, or [least, most, step] */
    private const LIST = [
        'student_signup' => ['pilot', 'open'],
        'parent_approval' => ['on', 'off'],          // D79: parents are in the pilot. The checked consent text comes first (PLAT-80)
        'answers_upload' => ['on', 'off'],           // the pilot's go / no-go sheet asks the owner to turn it: reports need it
        'earn_rate' => [0.5, 2.0, 0.05],             // 1 = the normal pace. The flag holds percent
        'teacher_gift_week' => [0, 200, 1],
        'student_coin_gift' => [0, 10, 1],           // D93: 0 = no coin gifts. Once a week for each classmate is the gifts' own rule
        'student_item_gifts_week' => [0, 5, 1],
    ];

    /** Shown with their value and the command to type (owner-site.js), never changed from a screen. */
    private const TO_SEE = ['accounts_mode', 'guest_play', 'allow_classless_students', 'picture_login', 'wallet_authority', 'ledger_enforce', 'neighborhoods', 'mp_snowball', 'maintenance'];

    public static function get(Call $call): Response
    {
        $allowed = array_map(fn (array $rule): array => is_string($rule[0]) ? $rule : ['min' => $rule[0], 'max' => $rule[1], 'step' => $rule[2]], self::LIST);
        $others = [];
        foreach (self::TO_SEE as $name) {
            $v = $call->app->flags->get($name);
            $others[$name] = is_bool($v) ? ($v ? 'on' : 'off') : $v;
        }
        return Response::json(['flags' => self::now($call), 'allowed' => $allowed, 'others' => $others]);
    }

    /** @return array<string,string|int|float> */
    private static function now(Call $call): array
    {
        $out = [];
        foreach (array_keys(self::LIST) as $name) {
            $v = $call->app->flags->get($name);
            $out[$name] = is_bool($v) ? ($v ? 'on' : 'off') : ($name === 'earn_rate' ? $v / 100 : $v);
        }
        return $out;
    }

    public static function put(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, ...array_keys(self::LIST));
        $want = [];
        foreach (array_intersect_key(self::LIST, $call->body) as $name => $rule) {
            $want[$name] = match (true) {
                is_string($rule[0]) => $f->choice($name, $rule),
                $name === 'earn_rate' => self::pace($f, $call->body[$name], $rule),
                default => $f->number($name, $rule[0], $rule[1]),
            };
        }
        if (!$call->body) {
            $f->problem('flags', 'Say what to change.');
        }
        $f->done();
        Work::run($call->app->db, function (Db $db) use ($call, $want): void {
            $now = self::now($call);
            foreach ($want as $name => $to) {
                if ($now[$name] != $to) {
                    $call->app->flags->set($name, (string) ($name === 'earn_rate' ? (int) round($to * 100) : $to));
                    Work::audit($call, 'owner.flag_changed', 'flag', null, ['flag' => $name, 'from' => $now[$name], 'to' => $to]);
                }
            }
        });
        return self::get($call);
    }

    /** @param array{float, float, float} $rule */
    private static function pace(Fields $f, mixed $v, array $rule): ?float
    {
        [$least, $most, $step] = $rule;
        $steps = is_int($v) || is_float($v) ? $v / $step : 0.5;
        return $v >= $least && $v <= $most && abs($steps - round($steps)) < 1e-6 ? round($v, 2)
            : $f->problem('earn_rate', "This must be a number from $least to $most, in steps of $step.");
    }
}
