<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\{Call, Response};

/**
 * How a teacher reaches the person who runs Snow Day (finding B2). It stands in the private config ("help_contact") and nowhere in the
 * repository, and only an approved teacher or parent gets it: anybody with a Google account can sign in and wait. null: not filled in, and the help page says so.
 */
final class HelpContact
{
    public static function get(Call $call): Response
    {
        $text = $call->app->config->get('help_contact');
        $text = is_string($text) ? trim((string) preg_replace('/\s+/u', ' ', $text)) : '';
        return Response::json(['contact' => $text === '' || str_contains($text, 'CHANGE_ME') ? null : mb_substr($text, 0, 200)]);
    }
}
