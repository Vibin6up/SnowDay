<?php
declare(strict_types=1);

namespace SnowDay\Auth;

/**
 * A pasted class list becomes names as the game shows them (D4): "Rivera, Maya", "Maya Rivera" and "Maya" give "Maya R.",
 * "Maya R." and "Maya". Only that short name leaves this class: the rest of the line is never stored, logged or sent back.
 */
final class RosterNames
{
    public const MAX_LINES = 300;
    private const LONGEST = 100;

    /**
     * @param list<string> $taken the names in the class now
     * @return list<array{line: int, display_name: ?string, changed: bool, problem: ?string}> one for each line with text.
     *         "changed": a namesake is in the class or in the list, so this one got a second letter or a number
     */
    public static function read(string $text, array $taken): array
    {
        $rows = [];
        foreach (preg_split('/\r\n|\r|\n/', $text) ?: [] as $i => $line) {
            if (trim($line) !== '') {
                $rows[] = ['line' => $i + 1] + self::one(trim($line));
            }
        }
        $small = fn (?string $name): string => mb_strtolower((string) $name);
        $times = array_count_values(array_map(fn (array $r): string => $small($r['short']), $rows));
        $timesLonger = array_count_values(array_map(fn (array $r): string => $small($r['longer']), $rows));
        $used = array_fill_keys(array_map($small, $taken), true);
        $out = [];
        foreach ($rows as $r) {
            $name = $r['short'];
            if ($name !== null) {
                // "Maya R." alone; of two, "Maya Ri." and "Maya Ro."; when that does not tell them apart, "Maya R. 2".
                $can = $times[$small($name)] === 1 ? [$name] : [];
                if ($r['longer'] !== null && $timesLonger[$small($r['longer'])] === 1) {
                    $can[] = $r['longer'];
                }
                $can[] = $name;
                $name = null;
                foreach ($can as $one) {
                    if (!isset($used[$small($one)])) {
                        $name = $one;
                        break;
                    }
                }
                $name ??= self::numbered($r['short'], $used);
                $used[$small($name)] = true;
            }
            $out[] = ['line' => $r['line'], 'display_name' => $name, 'changed' => $name !== $r['short'], 'problem' => $r['problem']];
        }
        return $out;
    }

    /**
     * The name on the list for a child who came with Google and gets pictures now: the one they have (made from the profile name,
     * never from an address, or typed by the teacher), with a number when a classmate has it. Nothing more of a last name is known.
     * @param list<string> $taken
     */
    public static function free(string $name, array $taken): string
    {
        $used = array_fill_keys(array_map(mb_strtolower(...), $taken), true);
        return isset($used[mb_strtolower($name)]) ? self::numbered($name, $used) : $name;
    }

    /** "Maya R. 2", or the next number that is free. @param array<string,true> $used in small letters */
    private static function numbered(string $name, array $used): string
    {
        for ($n = 2; ; $n++) {
            $try = rtrim(mb_substr($name, 0, Names::MAX - strlen(" $n"))) . " $n";
            if (!isset($used[mb_strtolower($try)])) {
                return $try;
            }
        }
    }

    /** @return array{short: ?string, longer: ?string, problem: ?string} */
    private static function one(string $line): array
    {
        $no = fn (string $why): array => ['short' => null, 'longer' => null, 'problem' => $why];
        if (mb_strlen($line) > self::LONGEST) {
            return $no('This line is too long for one name.');
        }
        if (str_contains($line, '@')) {
            return $no('Please leave out email addresses.');
        }
        // What lists bring along: "12. Maya", "- Maya", quotes from a spreadsheet file.
        $line = trim((string) preg_replace('/^(?:\d+[\s.):-]*|[-*\x{2022}]\s+)/u', '', str_replace(['"', ';', "\t"], ['', ',', ' '], $line)));
        $parts = array_values(array_filter(array_map(self::words(...), explode(',', $line)), fn (array $words): bool => $words !== []));
        if (count($parts) >= 2) {
            [$family, $given] = [implode(' ', $parts[0]), $parts[1]];
        } elseif ($parts) {
            $given = [array_shift($parts[0])];
            $family = (string) array_pop($parts[0]);
        } else {
            return $no('There is no name on this line.');
        }
        // "Maya J.": a middle letter would push out the one of the last name.
        $given = array_filter($given, fn (string $w, int $i): bool => $i === 0 || !preg_match('/^\p{L}\.?$/Du', $w), ARRAY_FILTER_USE_BOTH);
        [$short, $source] = Names::fromGoogle(implode(' ', $given), $family, null);
        if ($source === 'auto') {               // the filter made up a snow name, because this one may not be used
            return $no("This name cannot be used. Use letters, spaces, ' and - only, and no rude words.");
        }
        $longer = null;
        // Two letters of a last name of three or more: never all of it.
        if (preg_match_all('/\p{L}/u', $family, $m) >= 3 && preg_match('/^(.+ )\p{L}\.$/Du', $short, $first)) {
            $longer = Names::clean($first[1] . mb_strtoupper($m[0][0]) . mb_strtolower($m[0][1]) . '.');
        }
        return ['short' => $short, 'longer' => $longer, 'problem' => null];
    }

    /** Without "Jr." and "III", and without numbers. @return list<string> */
    private static function words(string $part): array
    {
        return array_values(array_filter(preg_split('/\s+/u', trim($part)) ?: [],
            fn (string $w): bool => preg_match('/\p{L}/u', $w) === 1 && !preg_match('/\d/', $w) && !preg_match('/^(?:jr|sr|ii|iii|iv)\.?$/Di', $w)));
    }
}
