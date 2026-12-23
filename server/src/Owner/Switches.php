<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\{Call, Db, Response};

/**
 * The site-wide switches the owner may turn from a screen. parent_approval is shown but not turned here: it waits for a checked
 * consent text (PLAT-80), so it takes server/bin/flags.php and a decision, not a click.
 */
final class Switches
{
    public static function get(Call $call): Response
    {
        $flags = $call->app->flags;
        return Response::json(['flags' => ['student_signup' => $flags->get('student_signup'), 'parent_approval' => $flags->get('parent_approval')]]);
    }

    public static function put(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, 'student_signup');
        $to = $f->choice('student_signup', ['pilot', 'open']);
        $f->done();
        $flags = $call->app->flags;
        $from = $flags->get('student_signup');
        if ($from !== $to) {
            Work::run($call->app->db, function (Db $db) use ($call, $flags, $from, $to): void {
                $flags->set('student_signup', $to);
                Work::audit($call, 'owner.flag_changed', 'flag', null, ['flag' => 'student_signup', 'from' => $from, 'to' => $to]);
            });
        }
        return self::get($call);
    }
}
