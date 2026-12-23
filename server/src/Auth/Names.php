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

    /** Letters that are a plain one with something on it, or that look like one (Cyrillic, Greek). For finding rude words only. */
    private const LOOKS_LIKE = [
        'a' => 'àáâãäåæāăąǎǟǡǻȁȃȧʌαаѧӑӓӕḁạảấầẩẫậắằẳẵặⱥǽǣά',
        'b' => 'ƀƃƅɓβбвьѣḃḅḇ',
        'c' => 'çćĉċčƈȼɔͼϲсḉҫҁ',
        'd' => 'ðďđƌƍȡɖɗԁḋḍḏḑḓẟԃ',
        'e' => 'èéêëēĕėęěǝȅȇȩɇəɛεеѐёєҽӗәӛḕḗḙḛḝẹẻẽếềểễệέԑ',
        'f' => 'ƒϝғḟẝӻ',
        'g' => 'ĝğġģǥǧǵɠԍḡ',
        'h' => 'ĥħȟнђћңһӈӊԋԧḣḥḧḩḫẖⱨ',
        'i' => 'ìíîïĩīĭįıǀǐȉȋɨɩΐίιϊіїḭḯỉị',
        'j' => 'ĵǰȷɉϳј',
        'k' => 'ķĸƙǩκϰкқҝҟҡӄԟḱḳḵ',
        'l' => 'ĺļľŀłƚȴӏḷḹḻḽⱡ',
        'm' => 'мӎḿṁṃ',
        'n' => 'ñńņňŋƞǹȵɲήηπпҥԥṅṇṉṋ',
        'o' => 'òóôõöøōŏőœơǒǫǭȍȏȫȭȯȱɵοσόоӧөṍṏṑṓọỏốồổỗộớờởỡợǿ',
        'p' => 'þƥƿρрҏᵽṕṗ',
        'q' => 'ɋԛ',
        'r' => 'ŕŗřȑȓɍʀгяґṙṛṝṟѓӷ',
        's' => 'śŝşšſșȿʂςѕṡṣṥṧṩẛẜƨƽ',
        't' => 'ţťŧƫƭțȶʈτтҭṫṭṯṱẗⱦԏ',
        'u' => 'ùúûüũūŭůűųưǔǖǘǚǜȕȗɯʉʋΰμυϋύцџṳṵṷṹṻụủứừửữựʊ',
        'v' => 'νѵѷṽṿỽ',
        'w' => 'ŵωώшщѡԝẁẃẅẇẉẘ',
        'x' => 'χхҳӽӿẋẍ',
        'y' => 'ýÿŷƴȳɏʏγучўүұӯӱӳẏẙỳỵỷỹỿҹ',
        'z' => 'źżžƶȥɀʐζẑẓẕ',
        'ss' => 'ß',
    ];

    /** Small letters that look like another one as a capital: Η, Ν, Υ. */
    private const CAPITALS = ['η' => 'h', 'ή' => 'h', 'ν' => 'n', 'υ' => 'y', 'ύ' => 'y'];

    /** One alphabet for the whole name: a mixed one is how look-alike letters are smuggled in. Latin without phonetic signs. */
    private const ALPHABETS = ['A-Za-zÀ-ÖØ-öø-ɏəḀ-ỿ', '\p{Cyrillic}', '\p{Greek}', '\p{Arabic}', '\p{Hebrew}', '\p{Armenian}', '\p{Georgian}',
        '\p{Ethiopic}', '\p{Devanagari}', '\p{Bengali}', '\p{Gurmukhi}', '\p{Gujarati}', '\p{Tamil}', '\p{Telugu}', '\p{Kannada}', '\p{Malayalam}',
        '\p{Sinhala}', '\p{Thai}', '\p{Lao}', '\p{Khmer}', '\p{Myanmar}', '\p{Hangul}', '\p{Han}\p{Hiragana}\p{Katakana}ー'];

    /** Drawn as nothing or as a gap, though Unicode calls some of them letters. */
    private const INVISIBLE = '/[\p{Cf}\p{Cc}\x{34F}\x{115F}\x{1160}\x{17B4}\x{17B5}\x{180B}-\x{180F}\x{2800}\x{3164}\x{FFA0}\x{FE00}-\x{FE0F}\x{E0100}-\x{E01EF}]/u';

    /** Is PHP's intl extension used? null = when it is there. A test sets false, because a shared host may lack it. */
    public static ?bool $intl = null;

    /** @return array{string, string} the name, and users.name_source: "google" or "auto" */
    public static function fromGoogle(mixed $given, mixed $family, mixed $full): array
    {
        $given = is_string($given) ? self::plain($given) : '';
        $family = is_string($family) ? self::plain($family) : '';
        if ($given === '' && is_string($full)) {
            $words = preg_split('/\s+/u', self::plain($full)) ?: [];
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
        // A last name in another alphabet, or an initial that makes a rude word: the first name alone.
        $name = self::clean($first) === null ? null : self::clean($first . $initial) ?? self::clean($first);
        return $name === null ? [self::snowName(), 'auto'] : [$name, 'google'];
    }

    /**
     * The filter for every name, also for one a teacher types (P-06, P-07): letters of one alphabet, spaces, ' and -, a dot at
     * the very end, 24 at most, nothing rude. Gives the tidy name, or null when it may not be used.
     */
    public static function clean(string $text, int $max = self::MAX): ?string
    {
        $text = self::plain($text);
        // At most two accents on a letter: more of them climb over the names around it.
        if (mb_strlen($text) > $max || !preg_match("/^\\p{L}\\p{M}{0,2}(?:[ '-]?\\p{L}\\p{M}{0,2})*['-]?\\.?$/Du", $text)
            || !array_filter(self::ALPHABETS, fn (string $letters): bool => preg_match("/^[$letters\\p{M} '.-]+$/Du", $text) === 1)) {
            return null;
        }
        if (mb_strlen($text) > 1 && ($text === mb_strtoupper($text) || $text === mb_strtolower($text))) {
            $text = mb_convert_case($text, MB_CASE_TITLE);      // "MAYA R." and "maya r."; "McKay" keeps its own capitals
        }
        return self::isRude($text) ? null : $text;
    }

    /**
     * Is the first name just what stands before the @? Some schools fill the profile that way ("krivera"), and it would put a part of
     * the address on the list of names. Numbers and marks do not count; without a last name, numbers around it in the address do not
     * either ("krivera27"). A name that is an id with numbers in it is refused by clean() already.
     */
    public static function isMailName(string $given, string $family, string $email): bool
    {
        $at = strrpos($email, '@');
        if (!$at) {
            return false;
        }
        $bare = fn (string $text, string $keep): string => (string) preg_replace("/[^$keep]+/u", '', mb_strtolower(self::plain($text)));
        $local = substr($email, 0, $at);
        $first = preg_split('/\s+/u', self::plain($given))[0] ?? '';
        foreach ([$given, $first] as $name) {
            $name = $bare($name, '\p{L}\p{N}');
            if ($name !== '' && ($name === $bare($local, '\p{L}\p{N}') || (trim($family) === '' && $name === $bare($local, '\p{L}')))) {
                return true;
            }
        }
        return false;
    }

    /** One way to write each letter: full-width, bold and other special forms become the plain one, invisible signs go. */
    private static function plain(string $text): string
    {
        if (!mb_check_encoding($text, 'UTF-8')) {
            return '';
        }
        $text = (string) preg_replace(self::INVISIBLE, '', (string) preg_replace('/\s+/u', ' ', $text));
        if (self::$intl ?? extension_loaded('intl')) {
            $text = (string) \Normalizer::normalize($text, \Normalizer::FORM_KC);
        } else {
            // Without intl: full-width letters by hand. Other special forms are in no alphabet above or are refused here;
            // the child then gets a snow name, which is safe.
            $text = (string) preg_replace_callback('/[\x{FF01}-\x{FF5E}]/u', fn (array $m): string => mb_chr(mb_ord($m[0]) - 0xFEE0), $text);
            $text = (string) preg_replace('/[\x{FB00}-\x{FDFF}\x{FE70}-\x{FEFF}\x{FF5F}-\x{FFEF}\x{1D400}-\x{1D7FF}\x{2100}-\x{214F}]/u', '?', $text);
        }
        $text = (string) preg_replace(self::INVISIBLE, '', $text);
        $text = strtr($text, ['’' => "'", '‘' => "'", 'ʼ' => "'", 'ʻ' => "'", '‐' => '-', '‑' => '-']);
        return trim((string) preg_replace('/\s+/u', ' ', $text));
    }

    public static function snowName(): string
    {
        return self::SNOW[random_int(0, count(self::SNOW) - 1)] . ' ' . self::ANIMALS[random_int(0, count(self::ANIMALS) - 1)];
    }

    private static function isRude(string $text): bool
    {
        static $plainOf = null;
        if ($plainOf === null) {
            $plainOf = [];
            foreach (self::LOOKS_LIKE as $letter => $others) {
                $plainOf += array_fill_keys(mb_str_split($others), $letter);
            }
        }
        $small = (string) preg_replace('/\p{M}+/u', '', mb_strtolower($text));
        foreach ([$plainOf, self::CAPITALS + $plainOf] as $letters) {
            $plain = strtr($small, $letters);
            if (array_intersect(preg_split('/[^\p{L}]+/u', $plain) ?: [], self::BAD_WORDS)) {
                return true;
            }
            $joined = (string) preg_replace('/[^\p{L}]+/u', '', $plain);
            foreach (self::BAD_PARTS as $part) {
                if (preg_match('/' . implode('+', str_split($part)) . '+/u', $joined)) {
                    return true;
                }
            }
        }
        return false;
    }
}
