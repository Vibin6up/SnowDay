<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\Names;

/**
 * The filter for what a teacher types and children see: the class name, and the room number on the lodge. Names::clean()
 * knows the rude words, but only letters. Here a text is cut into bits at every space and mark, numbers are read as the
 * letters they look like ("sh1t"), and bits are also read together ("sh-it", "f u c k", "shi t").
 */
final class SeenText
{
    public const MAX = 40;

    private const UNSEEN = '/[\x{34F}\x{115F}\x{1160}\x{17B4}\x{17B5}\x{180B}-\x{180F}\x{3164}\x{FFA0}\x{FE00}-\x{FE0F}\x{E0100}-\x{E01EF}]/u';
    private const LOOKS = ['0' => 'o', '2' => 'z', '3' => 'e', '4' => 'a', '5' => 's', '7' => 't', '8' => 'b', '9' => 'g'];
    /** 1 is an i or an l, 6 a g or a b. */
    private const EITHER = [['1' => 'i', '6' => 'g'], ['1' => 'l', '6' => 'g'], ['1' => 'i', '6' => 'b'], ['1' => 'l', '6' => 'b']];
    /** No word is longer than this, also with some letters doubled. */
    private const LONGEST = 14;

    public static function clean(string $text): ?string
    {
        $text = trim((string) preg_replace('/\s+/u', ' ', strtr($text, ['’' => "'", '‘' => "'", '–' => '-'])));
        if (!preg_match("/^(?=.*[\\p{L}0-9])(?:[\\p{L}0-9 .'&-]\\p{M}{0,2}){1,40}$/Du", $text) || mb_strlen($text) > self::MAX || preg_match(self::UNSEEN, $text)) {
            return null;
        }
        $bits = preg_split("/[ .'&-]+/", $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        foreach ($bits as $i => $bit) {
            // "A55" and "Room A55" are rooms. Only at the end, and only up to three signs: "SH17" and "T175" can be read.
            $isRoom = $i === count($bits) - 1 && strlen($bit) <= 3 && preg_match('/^(?:[A-Za-z]{1,2}[0-9]+|[0-9]+[A-Za-z])$/D', $bit) === 1;
            if ((!$isRoom && !self::isNumber($bit, 3) && self::isRude($bit)) || self::isRudeTogether(array_slice($bits, $i))) {
                return null;
            }
        }
        return $text;
    }

    /** Do the first bits, two or more of them, make a rude word? */
    private static function isRudeTogether(array $bits): bool
    {
        $run = '';
        $ends = [];                          // where each bit ends in $run
        foreach ($bits as $n => $bit) {
            $run .= $bit;
            $ends[] = mb_strlen($run);
            $edge = self::isNumber($bits[0], self::MAX) || self::isNumber($bit, self::MAX);
            // "Grade 4 SS" and "A 55": a number in front or behind counts from four letters on.
            if ($n > 0 && preg_match('/\p{L}/u', $run) && !($edge && mb_strlen($run) < 4) && self::spans(mb_substr($run, 0, self::LONGEST), $ends)) {
                return true;
            }
            if (mb_strlen($run) >= self::LONGEST) {
                break;
            }
        }
        return false;
    }

    /**
     * Is there a rude word in $run that is really made of these bits? In "Who Read" one begins in the middle of nothing and ends
     * inside a word: that is chance. It counts when it is whole bits ("shi t"), or when a bit of one or two letters is in it ("f ucking").
     * @param list<int> $ends
     */
    private static function spans(string $run, array $ends): bool
    {
        foreach (self::readings($run) as $word) {
            if (!self::isBad($word)) {
                continue;
            }
            $from = 0;
            $to = mb_strlen($word);
            while ($to - $from > 1 && self::isBad(mb_substr($word, $from + 1, $to - $from - 1))) {
                $from++;
            }
            while ($to - $from > 1 && self::isBad(mb_substr($word, $from, $to - $from - 1))) {
                $to--;
            }
            if ($to - $from < 3) {
                continue;                    // no word: two alphabets side by side, which Names does not take
            }
            if (($from === 0 || in_array($from, $ends, true)) && in_array($to, $ends, true)) {
                return true;
            }
            $start = 0;
            foreach ($ends as $end) {
                if ($end - $start <= 2 && $start < $to && $end > $from) {
                    return true;
                }
                $start = $end;
            }
        }
        return false;
    }

    private static function isRude(string $bit): bool
    {
        return array_filter(self::readings($bit), self::isBad(...)) !== [];
    }

    private static function isNumber(string $bit, int $most): bool
    {
        return strlen($bit) <= $most && preg_match('/^[0-9]+$/D', $bit) === 1;
    }

    /** @return list<string> */
    private static function readings(string $text): array
    {
        return array_values(array_unique(array_map(fn (array $one): string => strtr($text, $one + self::LOOKS), self::EITHER)));
    }

    private static function isBad(string $word): bool
    {
        return Names::clean($word, 100) === null;
    }
}
