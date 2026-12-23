<?php
/* From a pasted list to names in the game, and the twelve pictures. Needs no database. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\{Pictures, RosterNames};
use SnowDay\Core\PrivateConfig;

$names = fn (string $text, array $taken = []) => array_column(RosterNames::read($text, $taken), 'display_name');

echo "- one line\n";
foreach (['Rivera, Maya' => 'Maya R.', 'Maya Rivera' => 'Maya R.', 'Maya' => 'Maya', 'Maya R.' => 'Maya R.', '  rivera ,  MAYA ' => 'Maya R.', 'MAYA RIVERA' => 'Maya R.',
    '"Rivera, Maya"' => 'Maya R.', 'Rivera; Maya' => 'Maya R.', '12. Maya Rivera' => 'Maya R.', '7) Rivera, Maya' => 'Maya R.', '- Maya Rivera' => 'Maya R.', 'Rivera, Maya J.' => 'Maya R.',
    'Rivera, Maya J' => 'Maya R.', 'Maya Jane Rivera' => 'Maya R.', 'Rivera Jr., Sam' => 'Sam R.', 'Rivera, Jr., Sam' => 'Sam R.', 'Sam Rivera III' => 'Sam R.', 'Smith, Mary Ann' => 'Mary Ann S.',
    "O'Neil, Sean" => 'Sean O.', 'de la Cruz, Ana' => 'Ana D.', 'Smith-Jones, Anne-Marie' => 'Anne-Marie S.', 'Núñez, José' => 'José N.', 'Maya Rivera 2031' => 'Maya R.', 'Maya McKay' => 'Maya M.',
    "Rivera,\u{A0}Maya" => 'Maya R.', 'Li, Bo' => 'Bo L.', 'Иванова, Анна' => 'Анна И.'] as $line => $want) {
    same([$want], $names((string) $line), "\"$line\"");
}
echo "- what may not be a name\n";
foreach (['Shit Rivera', 'Rivera, Fuck', 'F-u-c-k Rivera', "Fu\u{200B}ck Rivera", 'ｆｕｃｋ Rivera', 'Fúck', 'Hitler', '<b>Maya</b>', 'maya@school.example', '😀', '12345', ',', '...', "\u{202E}<i>",
    'Rivera, <script>', str_repeat('Maya ', 30), '=1+1'] as $line) {
    $r = RosterNames::read($line, [])[0];
    ok($r['display_name'] === null && is_string($r['problem']), 'refused: ' . json_encode(mb_substr($line, 0, 30)), $r);
}
same(['Cu N.'], $names('Nt, Cu'), 'an initial that is harmless');
ok(!in_array('Cu Nt.', $names("Ntomo, Cu\nNyman, Cu"), true), 'a second letter that would make a rude word is not used');
ok(!str_contains(json_encode(RosterNames::read("Rivera, Maya\nRivera, <x>", [])), 'Rivera'), 'the last name is in no answer');

echo "- namesakes\n";
same(['Maya Ri.', 'Maya Ro.', 'Leo K.'], $names("Rivera, Maya\nRowe, Maya\nKim, Leo"), 'two letters tell them apart');
same(['Maya R.', 'Maya R. 2', 'Maya Ro.'], $names("Rivera, Maya\nRios, Maya\nRowe, Maya"), 'a number when they do not');
same(['Maya', 'Maya 2', 'Maya 3'], $names("Maya\nMaya\nmaya"), 'without last names: numbers');
same(['Maya Ri.'], $names('Rivera, Maya', ['Maya R.']), 'one who is in the class already');
same(['Maya R. 2'], $names('Rivera, Maya', ['maya r.', 'Maya Ri.']), 'and two');
same(['Bo L.', 'Bo L. 2'], $names("Li, Bo\nLi, Bo"), 'a last name of two letters is never written out');
$many = $names(implode("\n", array_fill(0, 40, 'Rivera, Maya')));
same(40, count(array_unique($many)), 'forty the same: forty names');
same([1, 4], array_column(RosterNames::read("Maya\n\n  \nLeo", []), 'line'), 'line numbers count the empty lines');

echo "- pictures\n";
putenv('SNOWDAY_CONFIG=' . test_config_path());
$config = PrivateConfig::load(dirname(__DIR__, 2), '');
same([12, 12], [count(Pictures::LIST), count(array_unique(Pictures::LIST))], 'twelve, with twelve words');
$ids = array_keys(Pictures::LIST);
$broken = 0;
$seen = [];
foreach ($ids as $a) {
    foreach ($ids as $b) {
        foreach ($ids as $c) {
            $sealed = Pictures::seal([$a, $b, $c], 77, $config);
            $broken += (int) (Pictures::open($sealed, 77, $config) !== [$a, $b, $c] || strlen($sealed) !== 12);
            $seen[$sealed] = true;
        }
    }
}
same([0, 1728], [$broken, count($seen)], 'all 1,728 are sealed in 12 signs and come back the same');
$broken = 0;
for ($n = 0; $n < 20736; $n++) {
    $four = [$ids[intdiv($n, 1728)], $ids[intdiv($n, 144) % 12], $ids[intdiv($n, 12) % 12], $ids[$n % 12]];
    $broken += (int) (Pictures::open(Pictures::seal($four, 77, $config), 77, $config) !== $four);
}
same(0, $broken, 'and so do all 20,736 sets of four');
same([true, false, false, false], [Pictures::same(['snowman', 'fox', 'fox', 'fox'], ['snowman', 'fox', 'fox', 'fox']), Pictures::same(['fox', 'fox', 'fox'], ['snowman', 'fox', 'fox', 'fox']),
    Pictures::same(['fox', 'fox', 'fox'], ['fox', 'fox', 'fox', 'fox']), Pictures::same(['snowman', 'snowman', 'snowman'], ['snowman', 'snowman', 'snowman', 'snowman'])], 'three are never the same as four');
$sealed = Pictures::seal(['fox', 'owl', 'sled'], 77, $config);
same([null, null, null, null], [Pictures::open($sealed, 78, $config), Pictures::open(strrev($sealed), 77, $config), Pictures::open('3-11-7', 77, $config), Pictures::open(null, 77, $config)],
    "another child's, a damaged one, plain text and nothing do not open");
ok(Pictures::seal(['fox', 'owl', 'sled'], 77, $config) !== $sealed, 'the same three look different each time');
$count = array_fill_keys($ids, 0);
for ($i = 0; $i < 4000; $i++) {
    foreach (Pictures::pick(3) as $id) {
        $count[$id]++;
    }
}
ok(min($count) > 850 && max($count) < 1150, 'each picture comes up about 1,000 times in 12,000', $count);
$valid = array_map(Pictures::areValid(...), [['fox', 'fox', 'fox'], ['fox', 'owl'], ['fox', 'owl', 'sled', 'sled'], ['fox', 'owl', 'sled', 'sled', 'fox'], ['fox', 'owl', 'cat'], 'fox', null, ['a' => 'fox', 'b' => 'fox', 'c' => 'fox'], [1, 2, 3], [['fox'], 'fox', 'fox']]);
same([true, false, true, false, false, false, false, false, false, false], $valid, 'three or four known ids, nothing else');

finish();
