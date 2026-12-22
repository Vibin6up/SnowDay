<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** Security headers (PLAT-74) for the API and the dashboard, in one place. The game's own pages are F-04's. */
final class Headers
{
    /** @return array<string,string> */
    public static function api(bool $https): array
    {
        return [
            'Cache-Control' => 'no-store',
            'X-LiteSpeed-Cache-Control' => 'no-cache',      // the host's own page cache must never keep a reply
            'Content-Security-Policy' => "default-src 'none'; frame-ancestors 'none'",
            'Cross-Origin-Resource-Policy' => 'same-origin',
        ] + self::shared($https);
    }

    /**
     * For the static files under /teach/. $relay is the live-play server's host name, "" until there is one.
     * @return array<string,string>
     */
    public static function teach(string $relay, bool $https, bool $reportOnly = false): array
    {
        if ($relay !== '' && !preg_match('/^[a-z0-9.-]+(:\d{1,5})?$/Di', $relay)) {
            throw new \InvalidArgumentException('The relay must be a plain host name, such as live.example.test');
        }
        $google = 'https://accounts.google.com/gsi/';
        $csp = implode('; ', [
            "default-src 'self'",
            "script-src 'self' {$google}client",
            "style-src 'self' 'unsafe-inline' {$google}style",
            "img-src 'self' data: blob:",
            "font-src 'self'",
            "connect-src 'self' $google" . ($relay === '' ? '' : " https://$relay wss://$relay"),
            "frame-src $google",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'",
        ]);
        return [
            'Cache-Control' => 'no-cache',                  // keep a copy, but ask whether it is still the newest
            'Content-Security-Policy' . ($reportOnly ? '-Report-Only' : '') => $csp,
            'Cross-Origin-Opener-Policy' => 'same-origin-allow-popups',     // Google's sign-in window
            'Permissions-Policy' => 'camera=(), microphone=(), geolocation=()',
        ] + self::shared($https);
    }

    private static function shared(bool $https): array
    {
        return [
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'DENY',
            'Referrer-Policy' => 'strict-origin-when-cross-origin',
        ] + ($https ? ['Strict-Transport-Security' => 'max-age=31536000'] : []);
    }
}
