<?php
/* Settings of a class and of one child: the three grades, what a child's browser gets, "Set all" with its counts, every key of
   the list, skills and standards, who may call, moving between classes, and the log. */
declare(strict_types=1);
require __DIR__ . '/../classes/helpers.php';

use SnowDay\Core\{App, NoSessions, PrivateConfig, Router};
use SnowDay\Settings\{Resolver, SettingsList, SkillList, Store};

$s = new School(4);
putenv("SNOWDAY_CONFIG=$s->config");
$app = new App(PrivateConfig::load(dirname(__DIR__, 2), ''), new Router([]), new NoSessions());
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$make = fn (Browser $who, int $grade, string $name = 'Pine Room') => $who->call('POST', '/teacher/classes', ['name' => $name, 'grade' => $grade])['json'];
$a = $make($t, 5);
$kids = [];
foreach (['maya', 'leo', 'ana', 'sam'] as $name) {
    $kids[$name] = $s->person($name);
    $kids[$name]->call('POST', '/me/class/join', ['code' => $a['code']]);
}
$at = "/teacher/classes/{$a['id']}/settings";
$sid = fn (string $name) => $s->user($name)['public_id'];
$of = fn (string $name, ?array $class = null) => '/teacher/classes/' . ($class ?? $a)['id'] . "/students/{$sid($name)}/settings";
$config = function (string $name) use (&$kids) {
    return $kids[$name]->call('GET', '/me/config')['json'];
};
$v = fn (array $r, string $key) => $r['json']['settings'][$key]['value'] ?? null;
$grades = fn (array $r) => [$v($r, 'appearance_grade'), $v($r, 'q_grade_ela'), $v($r, 'q_grade_math')];
$fields = fn (array $r) => [$r['status'], array_keys($r['json']['error']['fields'] ?? [])];
// The game's side of the bargain, built from the catalogue and not with the server's own code: token => "skill id:grade".
$game = json_decode((string) file_get_contents(dirname(__DIR__, 2) . '/catalog.json'), true);
// The ten K skills of the game, written out here on purpose. K is a letter in the token.
$kSkills = ['m0_count' => 'K.NS.3', 'm0_number' => 'K.NS.2', 'm0_next' => 'K.NS.1', 'm0_compare' => 'K.NS.5', 'm0_shapes' => 'K.G.1', 'm0_add' => 'K.CA.1', 'm0_sub' => 'K.CA.1',
    'e0_letters' => 'K.RF.3', 'e0_first' => 'K.RF.6', 'e0_sounds' => 'K.RF.7'];
foreach ($kSkills as $id => $code) {
    $game['skills'][] = ['id' => $id];
    $game['skill_standards'][] = ['skill_id' => $id, 'question_grade' => 'K'];
}
$table = [];
foreach ($game['skill_standards'] as $row) {
    $h = 0x811c9dc5;
    foreach (str_split($pair = "{$row['skill_id']}:{$row['question_grade']}") as $letter) {
        $h = (($h ^ ord($letter)) * 0x01000193) & 0xffffffff;
    }
    $table[sprintf('%08x', $h)] = $pair;
}
$order = array_flip(array_column($game['skills'], 'id'));
/** "id:grade" => rule number of one subject, in the catalogue's order */
$pairs = function (array $config, string $subject) use ($table, $order): array {
    $out = [];
    foreach ($config['skills'][$subject] ?? [] as $entry) {
        $out[$table[$entry['t']] ?? "unknown {$entry['t']}"] = $entry['r'] ?? 0;
    }
    uksort($out, fn ($p, $q) => $order[strtok($p, ':')] <=> $order[strtok($q, ':')]);
    return $out;
};
$ids = fn (array $config, string $subject) => array_map(fn ($pair) => explode(':', $pair)[0], array_keys($pairs($config, $subject)));
/** Nothing in a reply to a child says a level: no id, no code, no word. */
$silent = fn (string $text): bool => !preg_match('/[me]\d_|focus|review|level|standard|step|subject|"from"|class_value|\d\.(CA|NS|RF|RC|W|M|G)\.\d/', $text)
    && !preg_match('/grade/i', str_replace('appearance_grade', '', $text));
$asked = fn (string $subject, int $grade) => array_keys(array_filter(SkillList::all(), fn ($k) => $k['subject'] === $subject && isset($k['codes']) && array_key_exists($grade, $k['codes'])));

echo "- three grades for one child (D60)\n";
$before = $config('leo');
$r = $t->call('PATCH', $of('maya'), ['set' => ['appearance_grade' => 5, 'q_grade_ela' => 2, 'q_grade_math' => 4]]);
same([200, [5, 2, 4]], [$r['status'], $grades($r)], 'looks like 5, reading 2, math 4');
same([[5, 2, 4], 'child', 5], [$grades($r = $t->call('GET', $of('maya'))), $r['json']['settings']['q_grade_ela']['from'], $r['json']['settings']['q_grade_ela']['class_value']], 'and so it is read back, with where it came from');
foreach (['leo', 'ana', 'sam'] as $name) {
    same([5, 5, 5], $grades($t->call('GET', $of($name))), "$name keeps 5/5/5");
}
$roster = array_column($t->call('GET', "/teacher/classes/{$a['id']}/students")['json']['students'], null, 'id')[$sid('maya')];
same([5, 3, false, false], [$roster['appearance_grade'], $roster['own_settings'], isset($roster['q_grade']), isset($roster['overrides'])], 'the roster shows the looks-like grade and how many are her own, never a question grade (projector)');
same([['id' => $sid('maya'), 'own' => 3]], $t->call('GET', $at)['json']['children_with_own'], 'the class page counts the same');
same($before, $config('leo'), "a classmate's config is the same as before");

echo "- what the child's browser gets\n";
$mine = $kids['maya']->call('GET', '/me/config');
$c = $mine['json'];
same(['version', 'settings', 'qs', 'skills'], array_keys($c), 'four parts');
same([$asked('math', 4), $asked('ela', 2)], [$ids($c, 'math'), $ids($c, 'ela')], 'the grade 4 math skills and the grade 2 reading skills');
same(5, $c['settings']['appearance_grade'], 'the looks-like grade, for size and coins');
ok($silent($mine['text']), 'no skill id, question grade, level, standard code or source of a value', $mine['text']);
$keys = [];
array_walk_recursive($c, function ($value, $key) use (&$keys): void {
    is_int($value) && $keys[$key] = true;
});
same(['appearance_grade', 'earnRate', 'fightRound', 'qCount', 'roamLimit', 'switchScan'], (function () use ($keys) { $k = array_keys($keys); sort($k); return $k; })(), 'every whole number in it is one of these');
same([131, 'ab011015'], [count($table), array_search('m4_mult:4', $table, true)], 'the game\'s table: 131 pairs of a skill and a grade, no two alike');
$at4 = array_unique(array_map(fn ($p) => substr($p, -1), array_keys($pairs($c, 'math'))));
$at2 = array_unique(array_map(fn ($p) => substr($p, -1), array_keys($pairs($c, 'ela'))));
same([['4'], ['2']], [array_values($at4), array_values($at2)], 'with it the game finds the right questions');
$tokens = array_column($c['skills']['ela'], 't');
$sorted = $tokens;
usort($sorted, strcmp(...));
same([$sorted, [['t']]], [$tokens, array_values(array_unique(array_map(array_keys(...), $c['skills']['ela']), SORT_REGULAR))], 'in the order of the tokens, and nothing else about a skill');
same([['id' => 'm4_mult', 'grade' => 4], null, null], [SkillList::fromToken('ab011015'), SkillList::fromToken('ab011016'), SkillList::fromToken('m4_mult')], 'the server finds the way back');
same(['298707e5', '61847998', '7673e566'], array_column(Resolver::inOrder([['t' => '7673e566'], ['t' => '61847998', 'r' => 1], ['t' => '298707e5']]), 't'), 'tokens that look like numbers are sorted as text');
$wrong = array_filter($table, fn ($pair, $token) => preg_replace('/:0$/', ':K', implode(':', SkillList::fromToken((string) $token) ?? [])) !== $pair, ARRAY_FILTER_USE_BOTH);
same([[], count($game['skill_standards'])], [$wrong, count($table)], 'from every token to exactly its own pair');
$twins = ['t439599' => ['codes' => [1 => null]], 't622382' => ['codes' => [1 => null]]];
try {
    SkillList::pairs($twins);
    ok(false, 'two pairs with one token are refused');
} catch (LogicException $e) {
    ok(str_contains($e->getMessage(), 'same token'), 'two pairs with one token are refused');
}
$five = $config('leo')['settings'];
same($five, $c['settings'], 'everything but the skills is the same as for a 5/5/5 classmate');
$me = $kids['maya']->call('GET', '/me');
ok(!str_contains($me['text'], 'grade'), 'and /me says nothing about grades');
same(['id' => $a['id'], 'name' => 'Pine Room', 'room_number' => null], $me['json']['class'], '/me has the room number');
$t->call('PATCH', "/teacher/classes/{$a['id']}", ['room_number' => '12']);
same('12', $kids['maya']->call('GET', '/me')['json']['class']['room_number'], 'as the teacher set it (D24)');

echo "- version and ETag\n";
$tagged = fn (string $name, string $tag) => $kids[$name]->call('GET', '/me/config', null, ["If-None-Match: $tag"]);
$tag = $mine['headers']['etag'];
same("\"{$c['version']}\"", $tag, 'the ETag is the version');
same([304, '', $tag], [($r = $tagged('maya', $tag))['status'], $r['text'], $r['headers']['etag']], 'nothing new: 304');
same([304, 304, 200, 200], [$tagged('maya', "W/$tag")['status'], $tagged('maya', '"' . $c['version'] . '-gzip"')['status'], $tagged('maya', '"0123456789abcdef"')['status'], $tagged('maya', 'junk')['status']], 'also when a web server marked it; an old or odd one gets it all');
$version = fn (string $name) => $config($name)['version'];
$leo = $version('leo');
$t->call('PATCH', $at, ['set' => ['qCount' => 3]]);
same([200, 3], [($r = $tagged('maya', $tag))['status'], $r['json']['settings']['qCount']], 'a class change is there at the next read');
ok($version('leo') !== $leo, 'and the version is a new one');
$t->call('PATCH', $at, ['set' => ['qCount' => 5]]);
same([$c['version'], $leo], [$version('maya'), $version('leo')], 'changed back: the old version again');
$t->call('PATCH', $at, ['set' => ['qCount' => 5]]);
$t->call('PATCH', $of('maya'), ['set' => ['qCount' => 5]]);
$t->call('PATCH', $of('maya'), ['set' => ['qCount' => null]]);
$t->call('PATCH', $at, ['set' => ['teacherGifts' => false]]);
$t->call('PATCH', $at, ['set' => ['teacherGifts' => null]]);
same([$c['version'], $leo], [$version('maya'), $version('leo')], 'what does not reach the game does not change it');
$t->call('PATCH', $of('maya'), ['set' => ['calmMode' => true]]);
ok($version('maya') !== $c['version'] && $version('leo') === $leo, "one child's setting changes only that child's");
$t->call('PATCH', $of('maya'), ['set' => ['calmMode' => null]]);
$flags = $s->admin->prepare("REPLACE INTO app_kv VALUES ('flag.earn_rate', ?, UTC_TIMESTAMP())");
same(100, $c['settings']['earnRate'], 'the earning pace is 100 percent (D37)');
$flags->execute(['80']);
same(80, $config('leo')['settings']['earnRate'], "the owner's change reaches the game");
$s->run("DELETE FROM app_kv WHERE k = 'flag.earn_rate'");

echo "- set all, and the counts\n";
$t->call('PATCH', $of('leo'), ['set' => ['q_grade_math' => 3]]);
$set = fn (array $body) => $t->call('PATCH', $at, $body)['json']['children'] ?? null;
same(['changed' => 2, 'left_alone' => 2, 'cleared' => 0, 'over_focus_limit' => 0], $set(['set' => ['q_grade_math' => 2]]), 'two follow, two keep their own math grade');
same([4, 3, 2, 2], array_map(fn ($n) => $v($t->call('GET', $of($n)), 'q_grade_math'), ['maya', 'leo', 'ana', 'sam']), 'as counted');
same(['changed' => 0, 'left_alone' => 2, 'cleared' => 0, 'over_focus_limit' => 0], $set(['set' => ['q_grade_math' => 2]]), 'the same again: nobody changes');
same(['changed' => 2, 'left_alone' => 0, 'cleared' => 2, 'over_focus_limit' => 0], $set(['set' => ['q_grade_math' => 2], 'clear_children' => true]), 'told to clear: the other two follow now');
same([[5, 2, 2], [5, 5, 2]], [$grades($t->call('GET', $of('maya'))), $grades($t->call('GET', $of('leo')))], "and Maya's reading grade, which was not sent, is still her own");
$t->call('PATCH', $of('sam'), ['set' => ['q_grade_math' => 5]]);
same(['changed' => 3, 'left_alone' => 0, 'cleared' => 1, 'over_focus_limit' => 0], $set(['set' => ['q_grade_math' => 5], 'clear_children' => true]), 'a child who had the new value already is cleared, not changed');
$t->call('PATCH', $of('leo'), ['skills' => ['m5_mult' => 'focus']]);
same(['changed' => 3, 'left_alone' => 1, 'cleared' => 0, 'over_focus_limit' => 0], $set(['skills' => ['m5_mult' => 'off']]), 'skills count the same way');
same([true, false], [in_array('m5_mult', $ids($config('leo'), 'math'), true), in_array('m5_mult', $ids($config('ana'), 'math'), true)], "Leo's own focus beats the class's off");
same(['changed' => 1, 'left_alone' => 0, 'cleared' => 1, 'over_focus_limit' => 0], $set(['skills' => ['m5_mult' => 'off'], 'clear_children' => true]), 'cleared');
same(['changed' => 4, 'left_alone' => 0, 'cleared' => 0, 'over_focus_limit' => 0], $set(['skills' => ['m5_mult' => null]]), 'and on again for all');
same(4, $set(['set' => ['largePrint' => 'large']])['changed'], 'a support setting for the whole class');
$t->call('PATCH', $of('ana'), ['set' => ['largePrint' => 'xlarge', 'qCount' => 4]]);
$r = $t->call('GET', $at)['json'];
$t->call('PATCH', $of('ana'), ['set' => ['q_grade_ela' => 2, 'readAloud' => false], 'skills' => ['e2_plurals' => 'off']]);
$r = $t->call('GET', $at)['json'];
same([['id' => $sid('ana'), 'own' => 5]], array_values(array_filter($r['children_with_own'], fn ($o) => $o['id'] === $sid('ana'))), 'the class page says how many of their own a child has, and not which');
same([['id', 'own']], array_values(array_unique(array_map(array_keys(...), $r['children_with_own']), SORT_REGULAR)), 'for every child');
$t->call('PATCH', $of('ana'), ['set' => ['q_grade_ela' => null, 'readAloud' => null], 'skills' => ['e2_plurals' => null]]);
$t->call('PATCH', $at, ['set' => ['largePrint' => null]]);

echo "- one child back to the class\n";
same(['qCount' => 'class', 'largePrint' => 'child'], (function () use ($t, $of, $at) { $t->call('PATCH', $at, ['set' => ['qCount' => 3]]); $r = $t->call('PATCH', $of('ana'), ['set' => ['qCount' => null]])['json']['settings'];
    return ['qCount' => $r['qCount']['from'], 'largePrint' => $r['largePrint']['from']]; })(), 'one setting');
$t->call('PATCH', $of('ana'), ['set' => ['appearance_grade' => 1, 'blind' => true], 'skills' => ['e5_tone' => 'off']]);
$r = $t->call('DELETE', $of('ana'), []);
same([200, [], []], [$r['status'], array_filter($r['json']['settings'], fn ($o) => $o['from'] === 'child'), array_filter($r['json']['skills'], fn ($o) => $o['from'] === 'child')], 'all of them');
$t->call('PATCH', $at, ['set' => ['qCount' => null]]);

echo "- every key of the list\n";
$list = SettingsList::all();
$wrong = [];
foreach (['class' => $at, 'child' => $of('sam')] as $scope => $address) {
    $n = 0;
    foreach (SettingsList::of($scope) as $key => $one) {
        if ($one['who'] !== 'teacher') {
            continue;
        }
        foreach ($one['allowed'] as $value) {
            $r = $t->call('PATCH', $address, ['set' => [$key => $value]]);
            $again = $t->call('GET', $address);
            $n++;
            if ($r['status'] !== 200 || ($again['json']['settings'][$key]['value'] ?? null) !== $value || $again['json']['settings'][$key]['from'] !== $scope) {
                $wrong[] = "$scope $key " . json_encode($value);
            }
        }
        foreach ([[], ['a' => 1], '', 'nonsense', '1', -1, 7, 99999, 2.5, ...($one['type'] === 'yes_no' ? [0, 1, 'true'] : [true, false]),
            ...array_map(fn ($a) => is_string($a) ? strtoupper($a) . ' ' : (string) json_encode($a), $one['allowed'])] as $odd) {
            $r = $t->call('PATCH', $address, ['set' => [$key => $odd]]);
            if ($r['status'] !== 422 || !str_contains($r['json']['error']['fields'][$key] ?? '', "\"$key\"")) {
                $wrong[] = "$scope $key took " . json_encode($odd);
            }
        }
        if ($scope === 'child' || !SettingsList::isColumn($key)) {
            $r = $t->call('PATCH', $address, ['set' => [$key => null]]);
            $r['json']['settings'][$key]['from'] === ($scope === 'child' && SettingsList::isColumn($key) ? 'class' : 'site') || $wrong[] = "$scope $key null";
        } else {
            $t->call('PATCH', $address, ['set' => [$key => null]])['status'] === 422 || $wrong[] = "$scope $key null";
        }
    }
    same([], $wrong, "$n values of the $scope come back exactly, and nothing else is taken");
}
$t->call('PATCH', $at, ['set' => ['appearance_grade' => 5, 'q_grade_math' => 5, 'q_grade_ela' => 5, 'subject_mode' => 'both']]);
foreach (['class' => $at, 'child' => $of('sam')] as $scope => $address) {
    $no = array_filter($list, fn ($one, $key) => !isset(SettingsList::of($scope)[$key]) || $one['who'] !== 'teacher', ARRAY_FILTER_USE_BOTH);
    $r = $t->call('PATCH', $address, ['set' => array_map(fn () => true, $no) + ['noSuchKey' => 1, 'q_grade' => 3, '__proto__' => 1, '0' => 1]]);
    $sent = [...array_keys($no), 'noSuchKey', 'q_grade', '__proto__', 0];
    same([422, []], [$r['status'], array_diff($sent, array_keys($r['json']['error']['fields']))], count($no) . " keys that a teacher may not set for a $scope, and unknown ones: each is named");
}
same('"quality" stays on the device and is not saved here.', $t->call('PATCH', $at, ['set' => ['quality' => 'low']])['json']['error']['fields']['quality'], 'with the reason');
same([422, ['qCount']], $fields($t->call('PATCH', $at, ['set' => ['qCount' => 9, 'santa' => false]])), 'one wrong key');
same(true, $v($t->call('GET', $at), 'santa'), 'and nothing of the rest is saved');
foreach (['a list' => ['set' => 5], 'a loose key' => ['qCount' => 3], 'a word for yes' => ['clear_children' => 'yes'], 'null' => ['skills' => null]] as $what => $body) {
    same([422, array_keys($body)], $fields($t->call('PATCH', $at, $body)), "not a request: $what");
}
same([422, ['clear_children']], $fields($t->call('PATCH', $of('sam'), ['clear_children' => true])), 'clear_children is for the class only');
$s->run("UPDATE class_settings SET game_json = '{\"qCount\": 77, \"old\": 1, \"santa\": false}' WHERE class_id = ?", [$s->idOf($a)]);
same([5, false], [$v($r = $t->call('GET', $at), 'qCount'), $v($r, 'santa')], 'a stored value the list no longer knows counts as not set');
$t->call('PATCH', $at, ['set' => ['santa' => null]]);
$boss = $s->person('boss', 'owner');
$s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($a), $s->user('boss')['id'], 'coteacher']);
same([200, 422], [$boss->call('PATCH', $at, ['set' => ['standards_version' => 'IN-2023']])['status'], $t->call('PATCH', $at, ['set' => ['standards_version' => 'IN-2023']])['status']], 'the standards set is the owner\'s to change (D5)');
same([[], [5, 10, 25, 50], 'owner', 'owner', true], [array_diff(array_column($t->call('GET', $at)['json']['list'], 'key'), array_keys($list)), $list['teacherGiftAmounts']['default'], $list['teacherGiftWeekMost']['who'],
    $list['studentCoinGift']['who'], $list['studentGifts']['default']], 'gift limits as decided (D43, D93)');
same([true, true, true], [($c = $config('leo')['settings'])['santa'], $c['toolNumberLine'], $c['studentGifts']], 'Santa on, tools open, gifts between students on (D93)');
$t->call('PATCH', $at, ['set' => ['studentGifts' => false]]);
same(false, $config('leo')['settings']['studentGifts'], 'until the teacher switches them off');
$t->call('PATCH', $at, ['set' => ['studentGifts' => null]]);
$t->call('PATCH', $of('leo'), ['set' => ['voice' => true, 'toolMultTable' => false]]);
same([true, false, true], [($c = $config('leo')['settings'])['voice'], $c['toolMultTable'], $config('ana')['settings']['toolMultTable']], 'a microphone for one child, and the times table off for that child only');
$r = $t->call('GET', $of('leo'))['json']['settings']['voice'];
same(['value' => true, 'from' => 'child', 'own' => true, 'class_value' => false], $r, 'the teacher sees it as the child\'s own');
$t->call('PATCH', $at, ['set' => ['voiceAnswers' => false]]);
same(['value' => false, 'from' => 'class', 'own' => true, 'class_value' => false], $t->call('GET', $of('leo'))['json']['settings']['voice'], 'and, with the class switch off, what really counts and why');
same(false, $config('leo')['settings']['voice'], "the class's off-switch for microphones wins (D57)");
$t->call('PATCH', $at, ['set' => ['voiceAnswers' => null]]);
$t->call('DELETE', $of('leo'), []);
$t->call('DELETE', $of('sam'), []);

echo "- skills and standards\n";
same(array_column($game['skills'], 'id'), array_column($t->call('GET', $at)['json']['skills'], 'id'), 'the class page lists every skill of the game, and no other');
$odd = $t->call('PATCH', $at, ['skills' => ['m9_magic' => 'off', "m5_\u{E9}" => 'off', 'm5_div' => 'maybe', 'm5_mult' => true, 'e5_tone' => 'off']]);
same([422, ['skills.m9_magic', "skills.m5_\u{E9}", 'skills.m5_div', 'skills.m5_mult']], $fields($odd), 'an id the game does not know, and a rule that is none');
same([422, 422], [$t->call('PATCH', $of('maya'), ['skills' => ['m9_magic' => null]])['status'], $t->call('PATCH', $of('maya'), ['standards' => ['5.ZZ.1' => 'off']])['status']], 'also for a child');
$t->call('PATCH', $of('maya'), ['set' => ['q_grade_ela' => 2]]);
foreach (['auto', 'focus', 'review'] as $rule) {
    same([422, ['skills.e5_theme']], $fields($t->call('PATCH', $of('maya'), ['skills' => ['e5_theme' => $rule]])), "reading at grade 2: a grade 5 skill cannot be \"$rule\"");
}
same([200, 200], [$t->call('PATCH', $of('maya'), ['skills' => ['e5_theme' => 'off']])['status'], $t->call('PATCH', $of('maya'), ['skills' => ['e5_theme' => null]])['status']], 'off, and back, is fine');
same(200, $t->call('PATCH', $of('maya'), ['set' => ['q_grade_ela' => 5], 'skills' => ['e5_theme' => 'focus']])['status'], 'with the new grade in the same call it can');
same(1, $pairs($config('maya'), 'ela')['e5_theme:5'], 'and reaches the game as the number 1');
$t->call('PATCH', $of('maya'), ['set' => ['q_grade_ela' => 2]]);
same($asked('ela', 2), $ids($config('maya'), 'ela'), 'back at grade 2 the leftover rule switches nothing on');
$row = array_column($t->call('GET', $of('maya'))['json']['skills'], null, 'id');
same([false, null, true, '2.RF.3', [2, 3]], [$row['e5_theme']['available'], $row['e5_theme']['standard_code'], $row['e2_contractions']['available'], $row['e2_contractions']['standard_code'], $row['e2_contractions']['grades']], "the teacher sees codes of the child's own question grade");
same([422, ['standards.5.RC.2']], $fields($t->call('PATCH', $of('maya'), ['standards' => ['5.RC.2' => 'off']])), 'a standard of another grade');
$t->call('PATCH', $of('maya'), ['standards' => ['2.RF.3' => 'off'], 'skills' => ['e2_compound' => 'focus']]);
same(['e2_compound'], array_values(array_intersect($ids($config('maya'), 'ela'), ['e2_compound', 'e2_contractions', 'e2_affixmeaning', 'e2_affixwords'])), 'a standard off switches off all its skills, except one named by itself');
$row = array_column($t->call('GET', $at)['json']['skills'], null, 'id');
same([true, null, 'auto'], [$row['m5_order']['available'], $row['m5_order']['standard_code'], $row['m5_order']['rule']], 'order of operations is on, without a code (D65)');
$t->call('PATCH', $of('maya'), ['set' => ['q_grade_ela' => 1]]);
ok(in_array('e1_rhyme', $ids($config('maya'), 'ela'), true), 'rhyming is on in grade 1');
$t->call('PATCH', $of('maya'), ['skills' => ['e1_rhyme' => 'off']]);
ok(!in_array('e1_rhyme', $ids($config('maya'), 'ela'), true), 'and can be switched off');
$t->call('DELETE', $of('maya'), []);

$allMath = array_fill_keys($asked('math', 5), 'off');
$r = $t->call('PATCH', $at, ['skills' => $allMath]);
same([422, 'all_skills_off', ['math']], [...said($r), array_keys($r['json']['error']['fields'])], 'not every math skill off');
same(count($allMath), count($ids($config('leo'), 'math')), 'and nothing was saved');
same(200, $t->call('PATCH', $at, ['skills' => $allMath, 'set' => ['subject_mode' => 'ela']])['status'], 'unless the class has reading only');
same(['ela'], array_keys($config('leo')['skills']), 'then no math goes out');
same([422, 'all_skills_off'], said($t->call('PATCH', $at, ['set' => ['subject_mode' => 'both']])), 'back to both needs a math skill first');
same(200, $t->call('PATCH', $at, ['set' => ['subject_mode' => 'both'], 'skills' => ['m5_div' => 'auto']])['status'], 'one is enough');
same(['m5_div'], $ids($config('leo'), 'math'), 'and it is the only one');
$t->call('PATCH', "/teacher/classes/{$a['id']}", ['grade' => 3]);
$t->call('PATCH', $at, ['skills' => array_fill_keys(array_diff($asked('math', 3), ['m3_div']), 'off')]);
$t->call('PATCH', $of('leo'), ['set' => ['q_grade_math' => 5], 'skills' => ['m5_div' => 'auto']]);
$t->call('PATCH', $at, ['skills' => ['m5_div' => 'off']]);
$t->call('PATCH', $of('leo'), ['skills' => ['m5_div' => null, 'm5_mult' => 'auto']]);
$s->run('DELETE FROM student_skill_rules WHERE class_id = ?', [$s->idOf($a)]);
same(['ela'], array_keys($config('leo')['skills']), 'a child who ends with no math skill at all is asked reading');
$s->run("UPDATE student_settings SET subject_mode = 'math' WHERE class_id = ? AND user_id = ?", [$s->idOf($a), $s->user('leo')['id']]);
same($asked('math', 5), $ids($config('leo'), 'math'), 'and with nothing left whatever, every skill of the grade');
$t->call('PATCH', "/teacher/classes/{$a['id']}", ['grade' => 5]);
$t->call('PATCH', $at, ['skills' => array_fill_keys(array_column($game['skills'], 'id'), null)]);
$t->call('DELETE', $of('leo'), []);
$number = $s->row("SELECT skill_key FROM skills WHERE skill_id = 'm5_volume'")['skill_key'];
$s->run("DELETE FROM skills WHERE skill_id = 'm5_volume'");
same([200, 'off'], [($r = $t->call('PATCH', $at, ['skills' => ['m5_volume' => 'off']]))['status'], array_column($r['json']['skills'], 'rule', 'id')['m5_volume']], 'a skill that the database lacks is added from the catalogue');
$t->call('PATCH', $at, ['skills' => ['m5_volume' => null]]);
$s->run("UPDATE skills SET skill_key = ? WHERE skill_id = 'm5_volume'", [$number]);          // the seeded answers point at this number
foreach ($game['skill_standards'] as $row) {
    $row['skill_id'] === 'm5_volume' && $s->run('INSERT INTO skill_standards (skill_key, question_grade, standards_version, standard_code) SELECT skill_key, ?, ?, ? FROM skills WHERE skill_id = ?', [$row['question_grade'], $row['standards_version'], $row['standard_code'], 'm5_volume']);
}
same(['m5_volume' => 'off', 'e1_begin' => 'off'], (function () use ($t, $make) {      // PLAT-67 item 8: the names and values are the ones the game keeps on the device
    $new = $make($t, 5, 'From Device');
    $r = $t->call('PATCH', "/teacher/classes/{$new['id']}/settings", ['set' => ['qCount' => 4, 'fightRound' => 90, 'calmMode' => true, 'cocoaBuild' => false, 'roamLimit' => 300, 'unlockAllGames' => true, 'currencyMode' => 'big',
        'timeOfDay' => 'twilight', 'speechRate' => 0.8], 'skills' => ['m5_volume' => 'off', 'e1_begin' => 'off']]);
    return array_filter(array_column($r['json']['skills'] ?? [], 'rule', 'id'), fn ($rule) => $rule !== 'auto');
})(), 'a new class can start with the settings of a computer, also skills of other grades');

echo "- rules that change\n";
$seen = [$version('sam')];
foreach (['focus', 'review', 'off', 'auto', null] as $rule) {
    $t->call('PATCH', $of('sam'), ['skills' => ['m5_mult' => $rule]]);
    $seen[] = $version('sam');
    same([['focus' => 1, 'review' => 2, 'auto' => 0][$rule ?? 'auto'] ?? null, $rule ?? 'auto'], [$pairs($config('sam'), 'math')['m5_mult:5'] ?? null, array_column($t->call('GET', $of('sam'))['json']['skills'], 'rule', 'id')['m5_mult']], 'one child: now ' . ($rule ?? 'as the class'));
}
same([4, true, true], [count(array_unique($seen)), $seen[0] === $seen[4], $seen[0] === $seen[5]], 'a change of skills alone gives a new version, and the way back the old one');
$seen = [$version('sam')];
foreach (['focus', 'off', 'review', null] as $rule) {
    $t->call('PATCH', $at, ['skills' => ['m5_mult' => $rule]]);
    $seen[] = $version('sam');
    same($rule ?? 'auto', array_column($t->call('GET', $at)['json']['skills'], 'rule', 'id')['m5_mult'], 'the class: now ' . ($rule ?? 'auto'));
}
same([4, true], [count(array_unique($seen)), $seen[0] === $seen[4]], 'with its versions');

echo "- four focus skills in a subject\n";
$five = array_slice($asked('math', 5), 0, 5);
$focus = fn (array $ids) => array_fill_keys($ids, 'focus');
$r = $t->call('PATCH', $of('sam'), ['skills' => $focus($five)]);
same([422, ['skills' => 'Focus on 4 math skills at most. Take one off first.']], [$r['status'], $r['json']['error']['fields'] ?? null], 'five for a child: no');
same('Focus on 4 ELA skills at most. Take one off first.', $t->call('PATCH', $of('sam'), ['skills' => $focus(array_slice($asked('ela', 5), 0, 5))])['json']['error']['fields']['skills'] ?? null, 'the other subject is called ELA (D76)');
same([200, 200, 422], [$t->call('PATCH', $of('sam'), ['skills' => $focus(array_slice($five, 0, 4))])['status'], $t->call('PATCH', $of('sam'), ['skills' => $focus(array_slice($asked('ela', 5), 0, 4))])['status'],
    $t->call('PATCH', $of('sam'), ['skills' => $focus([$five[4]])])['status']], 'four of each subject: yes; one more: no');
same(200, $t->call('PATCH', $of('sam'), ['skills' => [$five[0] => null, $five[4] => 'focus']])['status'], 'one for another in the same call: yes');
same([422, ['skills']], $fields($t->call('PATCH', $at, ['skills' => $focus($five)])), 'five for the class: no');
$t->call('DELETE', $of('sam'), []);
$t->call('PATCH', $of('sam'), ['skills' => [$five[4] => 'focus']]);
$r = $t->call('PATCH', $at, ['skills' => $focus(array_slice($five, 0, 4))]);
same([200, 1], [$r['status'], $r['json']['children']['over_focus_limit']], 'four for the class: the reply says that one child did not get them all');
$marked = fn (string $name) => array_map(fn ($p) => explode(':', $p)[0], array_keys(array_filter($pairs($config($name), 'math'), fn ($r) => $r === 1)));
same([array_slice($five, 0, 4), [$five[0], $five[1], $five[2], $five[4]]], [$marked('leo'), $marked('sam')], "a child with one of their own keeps it, and has four, not five");
$row = array_filter($t->call('GET', $of('sam'))['json']['skills'], fn ($k) => $k['over_limit']);
same([[$five[3], 'auto', 'class']], array_values(array_map(fn ($k) => [$k['id'], $k['rule'], $k['from']], $row)), 'the teacher sees which one gave way');
same([], array_filter($t->call('GET', $of('leo'))['json']['skills'], fn ($k) => $k['over_limit']), 'and none for a classmate');
same([422, 200], [$t->call('PATCH', $of('leo'), ['skills' => [$five[4] => 'focus']])['status'], $t->call('PATCH', $of('sam'), ['set' => ['qCount' => 4], 'skills' => ['m5_volume' => 'off']])['status']], 'a fifth for a classmate: no; another change for a child with one too many: yes');
$t->call('PATCH', $at, ['skills' => array_fill_keys($five, null)]);
$t->call('DELETE', $of('sam'), []);

echo "- a skill from another grade, for one child\n";
$plain = $pairs($config('sam'), 'math');
$r = $t->call('PATCH', $of('sam'), ['extra' => ['m3_area' => 3, 'm4_factors' => 4], 'skills' => ['m3_area' => 'focus']]);
$row = array_column($r['json']['skills'], null, 'id');
same([200, false, 3, '3.M.5', 'focus'], [$r['status'], $row['m3_area']['available'], $row['m3_area']['extra_grade'], $row['m3_area']['standard_code'], $row['m3_area']['rule']], 'taken, and shown to the teacher');
$now = $pairs($config('sam'), 'math');
ksort($now);
$want = $plain + ['m3_area:3' => 1, 'm4_factors:4' => 0];
ksort($want);
same($want, $now, 'both come on top of the grade 5 skills, also a skill that is there at grade 5');
same($plain, $pairs($config('leo'), 'math'), 'for this child only');
foreach (['not at grade 5' => ['m3_area' => 5], 'no such skill' => ['m9_magic' => 3], 'a word' => ['m3_area' => '3'], 'no such skill to clear' => ['m9_magic' => null], 'yes' => ['m3_area' => true]] as $what => $extra) {
    same([422, ['extra.' . key($extra)]], $fields($t->call('PATCH', $of('sam'), ['extra' => $extra])), "refused: $what");
}
same([422, ['extra']], $fields($t->call('PATCH', $at, ['extra' => ['m3_area' => 3]])), 'not for a whole class');
same([422, ['skills.m3_time1']], $fields($t->call('PATCH', $of('sam'), ['skills' => ['m3_time1' => 'auto']])), 'and never by a rule alone');
same(['changed' => 0, 'left_alone' => 1, 'cleared' => 0, 'over_focus_limit' => 0], $set(['skills' => ['m3_area' => 'off']]), "the class's off leaves it alone");
same(['changed' => 1, 'left_alone' => 0, 'cleared' => 1, 'over_focus_limit' => 0], $set(['skills' => ['m3_area' => 'off'], 'clear_children' => true]), 'unless told to clear');
$t->call('PATCH', $at, ['skills' => ['m4_factors' => 'off']]);
$now = $pairs($config('sam'), 'math');
same([true, false], [isset($now['m4_factors:4']), isset($now['m4_factors:5'])], 'a skill that is off for the class can still be added');
$t->call('PATCH', $of('sam'), ['skills' => ['m4_factors' => 'off']]);
ok(!isset($pairs($config('sam'), 'math')['m4_factors:4']), "the child's own off stops it");
$t->call('PATCH', $of('sam'), ['skills' => ['m4_factors' => null], 'extra' => ['m4_factors' => null]]);
$t->call('PATCH', $at, ['skills' => ['m3_area' => null, 'm4_factors' => null]]);
same([$plain, []], [$pairs($config('sam'), 'math'), array_filter($t->call('GET', $at)['json']['children_with_own'], fn ($o) => $o['id'] === $sid('sam'))], 'taken off again: as before');

echo "- no level for any child to read\n";
$t->call('PATCH', $at, ['skills' => ['m5_mult' => 'focus', 'e5_tone' => 'review']]);
foreach ([[1, 1], [1, 5], [2, 4], [3, 3], [5, 1], [5, 5]] as [$ela, $math]) {
    $t->call('PATCH', $of('sam'), ['set' => ['q_grade_ela' => $ela, 'q_grade_math' => $math], 'skills' => [$asked('ela', $ela)[0] => 'focus', $asked('math', $math)[0] => 'review'], 'extra' => ['m3_area' => 3]]);
    $r = $kids['sam']->call('GET', '/me/config');
    ok($r['status'] === 200 && $silent($r['text']) && isset($pairs($r['json'], 'math')['m3_area:3']), "reading $ela, math $math", $r['text']);
}
$t->call('DELETE', $of('sam'), []);
$t->call('PATCH', $at, ['skills' => ['m5_mult' => null, 'e5_tone' => null]]);

echo "- the question level K (D85)\n";
$code = fn (string $pair) => hash('fnv1a32', $pair);
$level = fn (string $name) => $config($name)['qs'];
same(['math' => $code('math:5'), 'ela' => $code('ela:5')], $level('sam'), 'the level of each subject travels as a code');
$r = $t->call('PATCH', $of('sam'), ['set' => ['q_grade_math' => 0]]);
same([200, [5, 5, 0], 5], [$r['status'], $grades($r), $r['json']['settings']['q_grade_math']['class_value']], 'math at K, which is 0; ELA and looks stay');
$r = $kids['sam']->call('GET', '/me/config');
$mathK = array_keys(array_filter($kSkills, fn ($id) => $id[0] === 'm', ARRAY_FILTER_USE_KEY));
same([$mathK, $asked('ela', 5)], [$ids($r['json'], 'math'), $ids($r['json'], 'ela')], 'the seven K math skills and no other math; ELA as before');
same(['math' => $code('math:K'), 'ela' => $code('ela:5')], $r['json']['qs'], 'and the code of "math:K"');
ok($silent($r['text']) && !preg_match('/"K"|:0[,}\]]\s*"?(?:math|ela)/', $r['text']), 'nothing readable says K', $r['text']);
$t->call('PATCH', $of('sam'), ['extra' => ['m3_area' => 3]]);
same([true, $code('math:K')], [isset($pairs($config('sam'), 'math')['m3_area:3']), $level('sam')['math']], 'a skill added from grade 3 does not change the level');
same([422, ['extra.m0_count']], $fields($t->call('PATCH', $of('leo'), ['extra' => ['m0_count' => 0]])), 'a K skill cannot be added to another level');
$t->call('PATCH', $of('sam'), ['extra' => ['m3_area' => null], 'skills' => ['m0_add' => 'off', 'm0_count' => 'focus']]);
same([false, 1, 0], [isset(($p = $pairs($config('sam'), 'math'))['m0_add:K']), $p['m0_count:K'], $p['m0_shapes:K']], 'off, focus and auto for K skills');
$r = $t->call('PATCH', $at, ['skills' => ['m0_shapes' => 'off', 'e0_first' => 'focus']]);
$row = array_column($r['json']['skills'], null, 'id');
same([200, ['off', false, 'K.G.1', [0]], 'focus'], [$r['status'], [$row['m0_shapes']['rule'], $row['m0_shapes']['available'], $row['m0_shapes']['standard_code'], $row['m0_shapes']['grades']], $row['e0_first']['rule']],
    'a grade 5 class can set its K skills too, and the teacher sees their codes');
same([false, $plain], [isset($pairs($config('sam'), 'math')['m0_shapes:K']), $pairs($config('leo'), 'math')], 'that reaches the child at K, and nobody else');
same([200, 200], [$t->call('PATCH', $at, ['skills' => ['m0_shapes' => 'auto', 'e0_first' => null]])['status'], $t->call('PATCH', $at, ['standards' => ['K.CA.1' => 'off']])['status']], 'on again; by standard');
same('off', array_column($t->call('GET', $at)['json']['skills'], 'rule', 'id')['m0_sub'], 'K.CA.1 is adding and taking away');
$t->call('PATCH', $at, ['standards' => ['K.CA.1' => null]]);
same([422, 'all_skills_off'], said($t->call('PATCH', $of('sam'), ['skills' => array_fill_keys($mathK, 'off')])), 'not every K math skill off for a child at K');
$r = $t->call('PATCH', $at, ['set' => ['q_grade_ela' => 0]]);
same([200, 0, $code('ela:K')], [$r['status'], $v($r, 'q_grade_ela'), $level('leo')['ela']], 'a whole class can be at K');
$t->call('PATCH', $at, ['set' => ['q_grade_ela' => 5]]);
$r = $t->call('PATCH', $at, ['set' => ['appearance_grade' => 0, 'q_grade_math' => 'K', 'q_grade_ela' => 6]]);
same([422, ['appearance_grade', 'q_grade_math', 'q_grade_ela']], $fields($r), 'nobody looks like K; the value is 0, not "K"; 6 is none');
same('"q_grade_math" must be 0 (K), 1, 2, 3, 4 or 5.', $r['json']['error']['fields']['q_grade_math'], 'said in words');
$t->call('DELETE', $of('sam'), []);
// Once the game's own files are here, both sides must have the same ten.
$js = dirname(__DIR__, 3) . '/js/skills/pictures.js';
if (is_file($js)) {
    preg_match_all('/\bid: "([me]0_\w+)".*?\bcode: "(K\.[A-Z]+\.\d+)"/', (string) file_get_contents($js), $m);
    same($kSkills, array_combine($m[1], $m[2]), 'the ids and codes of js/skills/pictures.js');
}

echo "- the first-time tour and spoken questions\n";
$c = $config('leo')['settings'];
same([true, 'auto'], [$c['firstRunTutorial'], $c['questionVoice']], 'the tour is shown and questions speak by themselves, unless the teacher says otherwise');
same(200, $t->call('PATCH', $at, ['set' => ['firstRunTutorial' => false, 'questionVoice' => 'tap']])['status'], 'both can be changed for a class');
$t->call('PATCH', $of('ana'), ['set' => ['questionVoice' => 'auto']]);
same([[false, 'tap'], [false, 'auto']], array_map(fn ($n) => [($c = $config($n)['settings'])['firstRunTutorial'], $c['questionVoice']], ['leo', 'ana']), 'and reach the game; one child can hear them at once');
same([422, 422], [$t->call('PATCH', $of('ana'), ['set' => ['firstRunTutorial' => true]])['status'], $t->call('PATCH', $at, ['set' => ['questionVoice' => true]])['status']], 'the tour is for a whole class; the voice is one of two words');
$t->call('PATCH', $at, ['set' => ['firstRunTutorial' => null, 'questionVoice' => null], 'clear_children' => true]);

echo "- a skill the game does not have (any more)\n";
$drop = function () use ($s): void {
    foreach (['class_skill_rules', 'student_skill_rules'] as $rules) {
        $s->run("DELETE r FROM $rules r JOIN skills k ON k.skill_key = r.skill_key WHERE k.skill_id = 'm5_test_gone'");
    }
    $s->run("DELETE FROM skills WHERE skill_id = 'm5_test_gone'");
};
$drop();
register_shutdown_function($drop);
$s->run("INSERT INTO skills (skill_id, subject, name, grade_lo, grade_hi) VALUES ('m5_test_gone', 'math', 'Gone', 5, 5)");
$key = $s->row("SELECT skill_key FROM skills WHERE skill_id = 'm5_test_gone'")['skill_key'];
$s->run("INSERT INTO class_skill_rules (class_id, skill_key, rule, updated_at) VALUES (?, ?, 'focus', UTC_TIMESTAMP())", [$s->idOf($a), $key]);
$s->run("INSERT INTO student_skill_rules (class_id, user_id, skill_key, rule, updated_at) VALUES (?, ?, ?, 'focus', UTC_TIMESTAMP())", [$s->idOf($a), $s->user('sam')['id'], $key]);
$db = $app->db;
same([[], []], [Store::ofClass($db, $s->idOf($a))['skills'], Store::ofChildren($db, $s->idOf($a), (int) $s->user('sam')['id'])[$s->user('sam')['id']]['skills']], 'its rules are not read');
same([$plain, []], [$pairs($config('sam'), 'math'), array_filter($t->call('GET', $at)['json']['children_with_own'], fn ($o) => $o['id'] === $sid('sam'))], 'and count for nothing');
$drop();

echo "- the owner's numbers\n";
$site = array_column($boss->call('GET', $at)['json']['site'], null, 'key');
same([['teacherGiftWeekMost', 'studentCoinGift', 'studentItemGiftsWeekMost', 'earnRate'], [200, 5, 2, 100], ['owner']], [array_keys($site), array_column($site, 'value'), array_values(array_unique(array_column($site, 'who')))], 'the owner sees them');
same(false, isset($t->call('GET', $at)['json']['site']), 'a teacher does not');
$flag = $app->flags;
foreach (['teacher_gift_week' => ['0', '200', '201'], 'student_coin_gift' => ['0', '10', '11'], 'student_item_gifts_week' => ['0', '5', '6'], 'earn_rate' => ['25', '400', '401']] as $name => [$low, $high, $over]) {
    $flag->set($name, $low);
    $got = [$flag->get($name)];
    $flag->set($name, $high);
    $got[] = $flag->get($name);
    try {
        $flag->set($name, $over);
        $got[] = 'taken';
    } catch (InvalidArgumentException) {
        $got[] = 'refused';
    }
    same([(int) $low, (int) $high, 'refused'], $got, "$name: $low to $high");
    $s->run('DELETE FROM app_kv WHERE k = ?', ["flag.$name"]);
}

echo "- who may call\n";
$viewer = $s->person('viewer', 'teacher');
$s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($a), $s->user('viewer')['id'], 'viewer']);
$waiting = $s->person('waiting', 'teacher', ['approval' => 'pending']);
$out = new Browser($s->sites[0] . '/api/v1');
$calls = [['GET', $at, null], ['PATCH', $at, ['set' => ['qCount' => 3]]], ['GET', $of('maya'), null], ['PATCH', $of('maya'), ['set' => ['qCount' => 3]]], ['DELETE', $of('maya'), []]];
foreach (['another teacher' => [$x, 404], 'a student of the class' => [$kids['maya'], 403], 'an adult who waits' => [$waiting, 403], 'nobody signed in' => [$out, 401]] as $what => [$who, $status]) {
    same(array_fill(0, 5, $status), array_map(fn ($c) => $who->call(...$c)['status'], $calls), "$what: $status on all five");
}
same([200, 403, 200, 403, 403], array_map(fn ($c) => $viewer->call(...$c)['status'], $calls), 'a viewer looks and changes nothing');
same([403, 403, 401], [$t->call('GET', '/me/config')['status'], $waiting->call('GET', '/me/config')['status'], $out->call('GET', '/me/config')['status']], "the child's config is for students only");
same(5, $config('maya')['settings']['qCount'], 'nothing changed');
$other = $make($x, 3, 'Other Room');
same([404, 404], [$x->call('GET', $of('maya', $other))['status'], $x->call('PATCH', $of('maya', $other), ['set' => ['qCount' => 3]])['status']], 'nor through a class of their own');
$ask = $kids['maya']->call('GET', "/me/config?student={$sid('leo')}&sid={$sid('leo')}");
same($version('maya'), $ask['json']['version'], 'a child cannot ask for somebody else');
same(403, $t->call('PATCH', $at, ['set' => ['qCount' => 3]], [])['status'], 'without the X-SD-CSRF header: no');

echo "- to another class\n";
$t->call('PATCH', $of('maya'), ['set' => ['appearance_grade' => 2, 'q_grade_ela' => 2, 'untimed' => true, 'qCount' => 4]]);
$x->call('PATCH', "/teacher/classes/{$other['id']}/settings", ['set' => ['qCount' => 3, 'santa' => false], 'skills' => ['m3_area' => 'off']]);
$old = $version('maya');
move($kids['maya'], $other['code']);
$c = $config('maya');
same([3, 3, false, false], [$c['settings']['appearance_grade'], $c['settings']['qCount'], $c['settings']['santa'], $c['settings']['untimed']], "the new class's settings, and nothing of the old class's");
same([array_values(array_diff($asked('math', 3), ['m3_area'])), $asked('ela', 3)], [$ids($c, 'math'), $ids($c, 'ela')], 'and its questions');
ok($c['version'] !== $old, 'with another version');
same([[409, 'not_in_class'], [409, 'not_in_class'], [409, 'not_in_class']], array_map(fn ($call) => said($t->call(...$call)), array_slice($calls, 2)), 'the old teacher is out');
same(['changed' => 3, 'left_alone' => 0, 'cleared' => 0, 'over_focus_limit' => 0], $set(['set' => ['qCount' => 4]]), 'and does not count the child any more');
move($kids['maya'], $a['code']);
$c = $config('maya')['settings'];
same([5, true], [$c['appearance_grade'], $c['untimed']], 'back by code: the class looks-like grade again (D60), the support settings still there');

echo "- a child without a class\n";
$t->call('POST', "/teacher/classes/{$a['id']}/students/{$sid('maya')}/remove", []);
$s->again($kids['maya'], 'maya');
$c = $config('maya');
same([5, 5, $asked('ela', 2), $asked('math', 5)], [$c['settings']['appearance_grade'], $c['settings']['qCount'], $ids($c, 'ela'), $ids($c, 'math')], 'taken out: the last grades stay, the rest is the site\'s');
$kids['new'] = $s->person('new');
$c = $kids['new']->call('GET', '/me/config');
same([200, null, '{}'], [$c['status'], $c['json']['settings']['appearance_grade'], json_encode(json_decode($c['text'])->skills)], 'never asked for a grade: none, and no skills yet');
$kids['new']->call('PATCH', '/me', ['grade' => 2]);
$c = $config('new');
$s->run("UPDATE users SET self_grade = 5, frozen_q_math = 3, frozen_q_ela = 1 WHERE google_sub = 'seed-tc-new'");
$frozen = $config('new');
same([5, $asked('math', 3), $asked('ela', 1)], [$frozen['settings']['appearance_grade'], $ids($frozen, 'math'), $ids($frozen, 'ela')], 'three frozen grades, each its own');
$s->run("UPDATE users SET frozen_q_math = 0 WHERE google_sub = 'seed-tc-new'");
same([$mathK, $code('math:K')], [$ids($config('new'), 'math'), $config('new')['qs']['math']], 'K stays too, after the class');
same([2, $asked('math', 2), $asked('ela', 2)], [$c['settings']['appearance_grade'], $ids($c, 'math'), $ids($c, 'ela')], 'after the grade question: that grade for all three');

echo "- the same moment, and an archived class\n";
$calls = [];
foreach (SettingsList::of('child') as $key => $one) {
    $calls[] = [$t, 'PATCH', $of('ana'), ['set' => [$key => $one['allowed'][0]]]];
}
$got = $s->together($calls);
same([200 => count($calls)], array_count_values(array_column($got, 'status')), count($calls) . ' changes of one child at once');
same(count($calls), count(array_filter($t->call('GET', $of('ana'))['json']['settings'], fn ($o) => $o['from'] === 'child')), 'none is lost');
$gone = $make($t, 4, 'Old Room');
$t->call('POST', "/teacher/classes/{$gone['id']}/archive", []);
same([200, [409, 'class_archived']], [$t->call('GET', "/teacher/classes/{$gone['id']}/settings")['status'], said($t->call('PATCH', "/teacher/classes/{$gone['id']}/settings", ['set' => ['qCount' => 3]]))], 'can be looked at, not changed');

echo "- the log\n";
$t->call('DELETE', $of('leo'), []);
$t->call('DELETE', $of('ana'), []);
$s->run("DELETE FROM audit_log WHERE class_id = ? AND action LIKE 'settings.%'", [$s->idOf($a)]);
$t->call('PATCH', $of('leo'), ['set' => ['q_grade_math' => 4, 'dyslexia' => true], 'skills' => ['m4_mult' => 'focus'], 'extra' => ['m3_area' => 3]]);
$t->call('PATCH', $of('leo'), ['set' => ['q_grade_math' => 4]]);
$t->call('PATCH', $at, ['set' => ['q_grade_math' => 3], 'clear_children' => true]);
$log = $s->admin->query("SELECT * FROM audit_log WHERE class_id = {$s->idOf($a)} AND action LIKE 'settings.%' ORDER BY id")->fetchAll();
[$tid, $lid, $aid] = [(int) $s->user('t1')['id'], (int) $s->user('leo')['id'], $s->idOf($a)];
$line = fn ($action, $type, $target, $key, $old, $new) => [$tid, $aid, $action, $type, $target, ['key' => $key, 'old' => $old, 'new' => $new]];
$want = [$line('settings.child', 'user', $lid, 'q_grade_math', null, 4), $line('settings.child', 'user', $lid, 'dyslexia', null, true), $line('settings.child', 'user', $lid, 'skill:m4_mult', null, 'focus'),
    $line('settings.child', 'user', $lid, 'extra:m3_area', null, 3),
    $line('settings.class', 'class', $aid, 'q_grade_math', 5, 3), $line('settings.child', 'user', $lid, 'q_grade_math', 4, null)];
$seen = array_map(fn ($l) => [$l['actor_id'], $l['class_id'], $l['action'], $l['target_type'], $l['target_id'], json_decode($l['details'], true)], $log);
usort($want, fn ($p, $q) => json_encode($p) <=> json_encode($q));
usort($seen, fn ($p, $q) => json_encode($p) <=> json_encode($q));
same($want, $seen, 'one line for each change: who, class, child, key, old and new; none for a change that is none');
ok(!preg_match('/Maya|Room|@|example/', implode(' ', array_column($log, 'details'))), 'without a name');

finish();
