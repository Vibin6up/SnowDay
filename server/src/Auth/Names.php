<?php
declare(strict_types=1);

namespace SnowDay\Auth;

/** What other children may see as a name (D4, PLAT-51): "Maya R.", or a snow name when Google gives nothing usable. */
final class Names
{
    public const MAX = 24;                   // users.display_name
    private const FIRST_MAX = 14;

    /**
     * Not in a name, as a whole word. Real first names that only look rude (Dick, Harshit, Pornthip, Nazia) must pass, so
     * short words count only on their own.
     */
    private const BAD_WORDS = ['anal', 'anus', 'arse', 'ass', 'asshole', 'bastard', 'bitch', 'boob', 'boobs', 'butt', 'butthole', 'cock', 'crap',
        'cum', 'damn', 'dildo', 'douche', 'dyke', 'fag', 'fart', 'gook', 'hell', 'hitler', 'homo', 'idiot', 'jizz', 'kkk', 'loser', 'milf',
        'moron', 'nazi', 'negro', 'poop', 'porn', 'porno', 'prick', 'rape', 'rapist', 'retard', 'satan', 'sex', 'sexy', 'shit', 'shitty',
        'skank', 'spic', 'stupid', 'suck', 'sucks', 'tits', 'turd', 'twat', 'wank', 'wanker', 'wetback'];
    /** Not anywhere inside, also with letters doubled or split up by marks. */
    private const BAD_PARTS = ['fuck', 'cunt', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'pussy', 'asshole', 'bullshit', 'penis', 'vagina'];

    private const SNOW = ['Frosty', 'Snowy', 'Icy', 'Chilly', 'Sparkly', 'Glittery', 'Fluffy', 'Cozy', 'Merry', 'Jolly', 'Bright', 'Silver',
        'Swift', 'Gentle', 'Happy', 'Sunny', 'Brave', 'Clever', 'Twinkly', 'Woolly'];
    private const ANIMALS = ['Fox', 'Owl', 'Otter', 'Hare', 'Penguin', 'Moose', 'Badger', 'Lynx', 'Robin', 'Seal', 'Husky', 'Marmot',
        'Reindeer', 'Finch', 'Beaver', 'Sparrow', 'Puffin', 'Wolf', 'Bunny', 'Squirrel'];

    /** @return array{string, string} the name, and users.name_source: "google" or "auto" */
    public static function fromGoogle(mixed $given, mixed $family, mixed $full): array
    {
        $given = is_string($given) ? $given : '';
        $family = is_string($family) ? $family : '';
        if (trim($given) === '' && is_string($full)) {
            $words = preg_split('/\s+/u', trim($full)) ?: [];
            $given = (string) array_shift($words);
            $family = (string) array_pop($words);
        }
        // Schools add things: "Maya 2031", "Maya (Grade 3)". Keep the words in front that are words.
        $first = '';
        foreach (preg_split('/\s+/u', trim($given)) ?: [] as $word) {
            $word = self::clean($word, 200);           // shortened below
            if ($word === null || mb_strlen(trim("$first $word")) > self::FIRST_MAX) {
                $first = $first === '' && $word !== null ? mb_substr($word, 0, self::FIRST_MAX) : $first;
                break;
            }
            if ($first === '' || mb_strlen($word) > 1) {     // "Maya J": a middle letter is not needed
                $first = trim("$first $word");
            }
        }
        $first = rtrim($first, "'- ");
        // An id number for a last name gives no letter: then the first name stands alone.
        $initial = preg_match("/^['\\s-]*(\\p{L})/u", $family, $m) ? ' ' . mb_strtoupper($m[1]) . '.' : '';
        $name = self::clean($first) === null ? null : self::clean($first . $initial);
        return $name === null ? [self::snowName(), 'auto'] : [$name, 'google'];
    }

    /**
     * The filter for every name, also for one a teacher types (P-06, P-07): letters, spaces, ' and -, a dot at the very end,
     * 24 at most, nothing rude. Gives the tidy name, or null when it may not be used.
     */
    public static function clean(string $text, int $max = self::MAX): ?string
    {
        $text = trim((string) preg_replace('/\s+/u', ' ', strtr($text, ['’' => "'", '‘' => "'", '‐' => '-', '‑' => '-'])));
        // At most two accents on a letter: more of them climb over the names around it.
        if (mb_strlen($text) > $max || !preg_match("/^\\p{L}\\p{M}{0,2}(?:[ '-]?\\p{L}\\p{M}{0,2})*['-]?\\.?$/Du", $text)) {
            return null;
        }
        if (mb_strlen($text) > 1 && ($text === mb_strtoupper($text) || $text === mb_strtolower($text))) {
            $text = mb_convert_case($text, MB_CASE_TITLE);      // "MAYA R." and "maya r."; "McKay" keeps its own capitals
        }
        return self::isRude($text) ? null : $text;
    }

    public static function snowName(): string
    {
        return self::SNOW[random_int(0, count(self::SNOW) - 1)] . ' ' . self::ANIMALS[random_int(0, count(self::ANIMALS) - 1)];
    }

    private static function isRude(string $text): bool
    {
        // Compare plain letters: accents off (é is e + a mark once taken apart).
        $plain = mb_strtolower($text);
        if (class_exists(\Normalizer::class)) {
            $plain = (string) preg_replace('/\p{M}+/u', '', (string) \Normalizer::normalize($plain, \Normalizer::FORM_D));
        }
        foreach (preg_split('/[^\p{L}]+/u', $plain) ?: [] as $word) {
            if (in_array($word, self::BAD_WORDS, true)) {
                return true;
            }
        }
        $joined = (string) preg_replace('/[^\p{L}]+/u', '', $plain);
        foreach (self::BAD_PARTS as $part) {
            $loose = implode('+', str_split($part)) . '+';
            if (preg_match("/$loose/u", $joined)) {
                return true;
            }
        }
        return false;
    }
}
