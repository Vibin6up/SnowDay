<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\{Call, Response};

/** Crashes in the game or dashboard, grouped. The browser sends no names, and anything that looks like one is taken out here too. */
final class ClientErrors
{
    public static function post(Call $call): Response
    {
        $f = $call->fields();
        $build = $f->text('build', 16);
        if ($build !== '' && !preg_match('/^[\w.-]+$/D', $build)) {
            $f->problem('build', 'Letters, numbers, dots and dashes only.');
        }
        $message = $f->text('message', 2000, cut: true);
        $stack = $f->text('stack', 8000, required: false, cut: true);
        $device = $f->text('device', 40, required: false);
        $f->done();

        $limits = $call->app->limits;
        $limits->hit('client_error_ip', $limits->network($call->request->ip));
        // A device id is only the sender's word. Someone who makes up a new one each time still meets the network limit above.
        $device === ''
            ? $limits->hit('client_error_no', $limits->network($call->request->ip))
            : $limits->hit('client_error', $limits->secret('d', $device));
        $message = mb_substr(CrashReports::withoutNames($call->app->db, self::scrub($message)), 0, 300);
        $stack = mb_substr(CrashReports::withoutNames($call->app->db, self::scrub($stack)), 0, 1500);
        $call->app->db->run('INSERT INTO client_errors (build, sig, message, stack, ua_family, seen, first_at, last_at)
            VALUES (?, ?, ?, ?, ?, 1, UTC_TIMESTAMP(), UTC_TIMESTAMP())
            ON DUPLICATE KEY UPDATE seen = seen + 1, last_at = UTC_TIMESTAMP()', [
            $build,
            substr(hash('sha256', $message . "\n" . self::topFrame($stack), true), 0, 8),
            $message,
            $stack === '' ? null : $stack,
            self::browser($call->request->header('User-Agent')),
        ]);
        return Response::none();
    }

    /** Take out emails, folders (a home folder is often a person's name), address queries and long codes. */
    public static function scrub(string $text): string
    {
        return trim((string) preg_replace([
            '/[^\S\n]+|[\x00-\x09\x0B-\x1F\x7F]+/u',
            '/[^\s@<>()"\']+@[^\s@<>()"\']+\.[^\s@<>()"\':]+/u',
            '~[a-z][a-z-]*://[^\s()\'"?#]*/([^\s/()\'"?#]*)(?:[?#][^\s()\'":]*)?~iu',      // https://host/a/b.js?x=1:10:5 -> b.js:10:5
            '~[a-z]:\\\\(?:[^\\\\\n]+\\\\)*~iu',
            '~(?<!\w)/(?:home|Users)/[^\s:()\'"]*/~u',
            '/[A-Za-z0-9_-]{24,}/',
        ], [' ', '[email]', '$1', '', '', '[code]'], $text));
    }

    /** Chrome puts the message on line 1 and frames under it; Firefox and Safari start with a frame. */
    private static function topFrame(string $stack): string
    {
        foreach (explode("\n", $stack) as $line) {
            if (preg_match('/:\d+/', $line)) {
                return trim($line);
            }
        }
        return '';
    }

    /** "ChromeOS Chrome 142", never the whole user-agent string. */
    public static function browser(string $ua): ?string
    {
        $os = 'Other';
        foreach (['CrOS' => 'ChromeOS', 'Windows' => 'Windows', 'iPad' => 'iPad', 'iPhone' => 'iPhone', 'Android' => 'Android',
            'Macintosh' => 'Mac', 'Linux' => 'Linux'] as $sign => $name) {
            if (str_contains($ua, $sign)) {
                $os = $name;
                break;
            }
        }
        foreach (['Edg' => 'Edge', 'Firefox' => 'Firefox', 'Chrome' => 'Chrome', 'Version' => 'Safari'] as $sign => $name) {
            if (preg_match("~\\b$sign\w*/(\d{1,4})~", $ua, $m)) {
                return "$os $name $m[1]";
            }
        }
        return $ua === '' ? null : $os;
    }
}
