<?php
/* The names other children may see. Every case twice: with PHP's intl extension, and without it, as on some shared hosts. */
declare(strict_types=1);
require __DIR__ . '/../lib.php';

use SnowDay\Auth\Names;

foreach (extension_loaded('intl') ? [true, false] : [false] as $intl) {
    Names::$intl = $intl;
    echo $intl ? "- with intl\n" : "- without intl\n";
    foreach ([['Maya', 'Rivera', 'Maya R.'], ['MAYA', 'RIVERA', 'Maya R.'], ['maya', 'de la cruz', 'Maya D.'], ['Mary Jane', 'Watson', 'Mary Jane W.'],
        ['Maya 2031', '', 'Maya'], ['Maya J', 'Rivera', 'Maya R.'], ['Maya (Grade 3)', 'Rivera', 'Maya R.'], ['Maya', '1234567', 'Maya'], ['José', 'Ñandú', 'José Ñ.'],
        ['D’Andre', "O'Neil", "D'Andre O."], ['Anne-Marie', 'Smith', 'Anne-Marie S.'], ['Christopherson-Bartholomew', 'X', 'Christopherson X.'],
        ['Harshit', 'Patel', 'Harshit P.'], ['Dick', 'Grayson', 'Dick G.'], ['Nazia', 'Khan', 'Nazia K.'], ['', '', 'Sam B.', 'Sam Lee Brown']] as $case) {
        same([$case[2], 'google'], Names::fromGoogle($case[0], $case[1], $case[3] ?? null), "\"$case[0]\" \"$case[1]\" is \"$case[2]\"");
    }
    foreach (['123456', '', '   ', 'Fuck', 'F-u-c-k', 'Fuuuck', 'Shít', '<b>Maya</b>', "Z\u{0351}\u{0351}\u{0351}\u{0351}a", '😀', '../..', 'maya@school.example', null, ['x'],
            'ｆｕｃｋ', '𝐟𝐮𝐜𝐤', 'ᶠᵘᶜᵏ', 'ꜰᴜᴄᴋ', 'ⓕⓤⓒⓚ', "f\u{200B}u\u{200D}ck", "fu\u{3164}ck", "\u{3164}", "\u{3164}\u{3164}", "\u{1160}", "\u{FFA0}", "\u{200B}", "\u{00AD}", "\u{2800}",
            "\u{0410}ss", "f\u{0443}ck", "M\u{0430}ya", "\u{0410}\u{0455}\u{0455}", "\u{03C1}\u{03BF}\u{03BF}\u{03C1}", 'shıt', 'fück', 'ЅНІТ', 'ВІТСН', 'Fuƈk', 'Shiƭ', 'Fucĸ', 'ѕһіт', 'ғцск', 'Ƒuck', 'Ɓitch', 'Aß', 'Ꜳss', 'ΝΑΖΙ', 'Sʜit', "fu\u{0308}ck", "\xFF\xFE"] as $given) {
        [$name, $source] = Names::fromGoogle($given, 'Rivera', null);
        ok($source === 'auto' && preg_match('/^[A-Z][a-z]+ [A-Z][a-z]+$/D', $name) === 1 && Names::clean($name) === $name, json_encode($given) . " becomes a snow name ($name)");
    }
    same([null, null, 'Big Mike', 'Maya'], [Names::clean(str_repeat('a', 25)), Names::clean('Maya!'), Names::clean(' Big  Mike '), Names::clean('maya')], "the filter for a teacher's typing");
    foreach ([['Ｍａｙａ', 'Rivera', 'Maya R.'], ["Ma\u{200B}ya", 'Rivera', 'Maya R.'], ['Мария', 'Иванова', 'Мария И.'], ['Maya', 'Иванова', 'Maya'], ['Νίκος', 'Παππάς', 'Νίκος Π.'],
        ['민준', '김', '민준 김.'], ['李', '王', '李 王.'], ['Наталія', 'Шевченко', 'Наталія Ш.'], ['НАТАЛІЯ', '', 'Наталія'], ['Віталій', 'Бондар', 'Віталій Б.'], ['Світлана', 'Ткач', 'Світлана Т.'],
        ['Никита', 'Попов', 'Никита П.'], ['Zoë', "O'Brien", 'Zoë O.'], ["O'Brien", 'Lee', "O'Brien L."], ['Søren', 'Weiß', 'Søren W.'], ['Łukasz', 'Żak', 'Łukasz Ż.'], ['Ægir', 'Þór', 'Ægir Þ.'], ['Nguyễn', 'Đặng', 'Nguyễn Đ.'], ["Kaʻiulani", 'Kahale', "Ka'iulani K."], ["Jose\u{0301}", 'Paz', $intl ? 'José P.' : "Jose\u{0301} P."]] as [$given, $family, $want]) {
        same([$want, 'google'], Names::fromGoogle($given, $family, null), "\"$given\" \"$family\" is \"$want\"");
    }
}

finish();
