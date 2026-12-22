<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\{Call, Response};

/** The game's first question: are there accounts here? Any failure, or no answer in 4 s, means "play as today". */
final class Bootstrap
{
    public static function get(Call $call): Response
    {
        $f = $call->app->flags->all();
        return Response::json([
            'accounts_mode' => $f['accounts_mode'],
            'google_client_id' => $call->app->config->googleClientId,
            'guest_play' => $f['guest_play'],
            'picture_login' => $f['picture_login'],
            'min_build' => $f['min_build'] === '' ? null : $f['min_build'],
            'server_time' => (int) (microtime(true) * 1000),
            'flags' => array_intersect_key($f, array_flip(
                ['allow_classless_students', 'answers_upload', 'wallet_authority', 'neighborhoods', 'mp_snowball'])),
        ]);
    }
}
