<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Core\{Call, Response};

/** GET /me/config: how the game plays for the child who is signed in. The caller's own, always: there is no id to send. */
final class ConfigCall
{
    public static function get(Call $call): Response
    {
        $config = Resolver::forStudent($call->app, $call->caller->userId);
        $tag = ['ETag' => "\"{$config['version']}\""];
        // A web server that compresses may have turned "abc" into W/"abc" or "abc-gzip".
        preg_match_all('/"([0-9a-f]{16})(?:-\w+)?"/', $call->request->header('If-None-Match'), $had);
        return in_array($config['version'], $had[1], true) ? new Response(304, '', $tag) : Response::json($config, 200, $tag);
    }
}
