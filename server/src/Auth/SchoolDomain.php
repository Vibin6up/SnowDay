<?php
declare(strict_types=1);

namespace SnowDay\Auth;

/** What the part of an address after the @ can say about a person, without knowing any school (D87, D88). */
final class SchoolDomain
{
    /** Mail that anybody can have. No rule may make its users students, and none may approve them. */
    private const PUBLIC = [
        'gmail.com', 'googlemail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'aim.com', 'msn.com', 'passport.com', 'ymail.com', 'rocketmail.com', 'proton.me',
        'protonmail.com', 'pm.me', 'tutanota.com', 'tuta.io', 'tuta.com', 'zoho.com', 'zohomail.com', 'fastmail.com', 'hey.com', 'mail.com', 'email.com', 'inbox.com', 'mail.ru',
        'yandex.ru', 'yandex.com', 'qq.com', '163.com', '126.com', 'sina.com', 'naver.com', 'hanmail.net', 'web.de', 't-online.de', 'gmx.net', 'gmx.de', 'gmx.com', 'gmx.us', 'comcast.net',
        'xfinity.com', 'att.net', 'sbcglobal.net', 'bellsouth.net', 'ameritech.net', 'verizon.net', 'charter.net', 'spectrum.net', 'cox.net', 'frontier.com', 'frontiernet.net',
        'earthlink.net', 'juno.com', 'netzero.net', 'optonline.net', 'windstream.net', 'centurylink.net', 'centurytel.net', 'embarqmail.com', 'duck.com', 'mailinator.com',
        'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com',
    ];

    /** The same four in every country: yahoo.co.uk, hotmail.fr, outlook.com.br. */
    private const PUBLIC_ABROAD = '/(^|\.)(yahoo|hotmail|outlook|live)\.((com|co)\.)?[a-z]{2}$/D';

    /**
     * A typed ending as Google writes it, or null. Plain letters only: a look-alike letter of another alphabet, or a hidden
     * sign, must not pass for the school's own name.
     */
    public static function tidy(string $typed): ?string
    {
        $domain = strtolower(trim($typed, " \t\r\n"));
        $domain = preg_replace('/^@|\.$/D', '', $domain);
        return preg_match('/^(?=.{4,190}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/D', $domain) ? $domain : null;
    }

    public static function isPublicMail(string $domain): bool
    {
        foreach (self::PUBLIC as $one) {
            if ($domain === $one || str_ends_with($domain, ".$one")) {
                return true;
            }
        }
        return preg_match(self::PUBLIC_ABROAD, $domain) === 1;
    }

    /** "student" anywhere in it, so "students" too (D87). */
    public static function saysStudent(string $domain): bool
    {
        return str_contains($domain, 'student') && !self::isPublicMail($domain);
    }

    /** Letters of another alphabet in disguise: "xn--..." is shown to people as something else. */
    public static function isDisguised(string $domain): bool
    {
        return preg_match('/(^|\.)xn--/', $domain) === 1;
    }

    /** Does the generic rule make this person a student? Only a school's Workspace counts: there Google runs the names. */
    public static function isStudent(Identity $who): bool
    {
        return $who->hd !== null && $who->domain !== null && self::saysStudent($who->domain);
    }
}
