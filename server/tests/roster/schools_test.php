<?php
/* The pilot fence as the owner means it (finding A3): a school has a name, endings for staff and endings for students, or the owner marks one
   teacher. Every pair: the same domain, sibling domains, a private address marked and unmarked, two schools, a parent. Then badges (B4), and
   the class at home that is closed until the owner opens it (B5).
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/roster/schools_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\Badges;
use SnowDay\Classes\Schools;

$s = roster_school();
$s->run("DELETE FROM domain_rules WHERE note = 'classes-test'");             // this test says itself which endings there are
$s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%'");
hold_limits();
/** An ending in a school, as the owner's page makes it. */
$school = function (string $name) use ($s): int {
    $s->run('INSERT INTO schools (name, created_at) VALUES (?, UTC_TIMESTAMP())', ["Tc $name"]);
    return (int) $s->admin->lastInsertId();
};
$ending = function (?int $school, string $domain, string $outcome, ?string $pattern = null) use ($s): int {
    $s->run("INSERT INTO domain_rules (domain, outcome, local_pattern, priority, note, created_at) VALUES (?, ?, ?, 0, 'classes-test', UTC_TIMESTAMP())", [$domain, $outcome, $pattern]);
    $id = (int) $s->admin->lastInsertId();
    $school === null || $s->run('INSERT INTO school_endings (rule_id, school_id) VALUES (?, ?)', [$id, $school]);
    return $id;
};
$mark = fn (string $who, int $school) => $s->run('REPLACE INTO school_people (user_id, school_id, set_at) SELECT id, ?, UTC_TIMESTAMP() FROM users WHERE google_sub = ?', [$school, "seed-tc-$who"]);
$at = fn (string $domain): array => ['hd' => $domain, 'email_domain' => $domain];
$private = ['hd' => null, 'email_domain' => 'home.example'];
$paste = fn (Browser $t, string $at, string $names = 'Tc Kid', ?int $n = null) => $t->call('POST', "$at/roster/paste", ['names' => $names] + ($n === null ? ['dry_run' => true] : ['students' => $n]));
$text = fn (array $r): string => (string) ($r['json']['error']['message'] ?? '');

echo "- who may add children with picture cards\n";
$north = $school('North');
$south = $school('South');
// North: staff and students look nothing alike. South: the students' numbers sit on the staff's own ending.
$ending($north, 'north-staff.example', 'staff');
$ending($north, 'students-north.example', 'student');
$ending($south, 'south.example', 'student', '\d+');
$no = [403, 'school_not_open'];

$sib = $s->person('sib', 'teacher', $at('north-staff.example'));
$sc = picture_class($sib);
same(200, $paste($sib, $sc['at'])['status'], 'sibling domains: a teacher of the staff ending');
$same = $s->person('same', 'teacher', $at('south.example'));
$mc = picture_class($same);
same(200, $paste($same, $mc['at'])['status'], 'the same domain for both');
$up = $s->person('up', 'teacher', $at('students-north.example'));
same(200, $paste($up, picture_class($up)['at'])['status'], 'the old rule: the domain of the students themselves');
$sub = $s->person('sub', 'teacher', $at('west.north-staff.example'));
same($no, said($paste($sub, picture_class($sub)['at'])), 'a name below the staff ending is not the staff ending');

$priv = $s->person('priv', 'teacher', $private);
$pc = picture_class($priv);
$r = $paste($priv, $pc['at']);
same($no, said($r), 'a private address nobody marked');
ok(str_contains($text($r), 'set In the pilot to our school') && str_contains($text($r), 'personal address'), 'the sentence to send to the owner', $text($r));
$mark('priv', $north);
same(200, $paste($priv, $pc['at'])['status'], 'the same teacher, marked for a school');

$none = $s->person('none', 'teacher', $at('else.example'));
$nc = picture_class($none);
$r = $paste($none, $nc['at']);
same($no, said($r), 'a teacher of no school');
ok(str_contains($text($r), 'add else.example to our school as a teacher ending'), 'and which ending to ask for', $text($r));
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', UTC_TIMESTAMP())", [$s->idOf($nc['class']), $s->user('sib')['id']]);
$r = $paste($sib, $nc['at']);
same([$no, true], [said($r), str_contains($text($r), 'the teacher this class belongs to')], 'a helper from a school does not open the class of a teacher without one, and the sentence names whose row');

$par = $s->person('par', 'parent', $at('north-staff.example'));
$fc = picture_class($par);
$r = $paste($par, $fc['at']);
same([$no, true], [said($r), str_contains($text($r), 'parent account')], 'a parent, also one with a staff address');
$s->run("UPDATE users SET approval = 'revoked' WHERE google_sub = 'seed-tc-sib'");
same([403, 'forbidden'], said($paste($sib, $sc['at'])), 'a teacher whose approval was taken back');
$s->run("UPDATE users SET approval = 'approved', hd = NULL WHERE google_sub = 'seed-tc-sib'");
same($no, said($paste($sib, $sc['at'])), 'an address Google does not vouch for is not the staff ending');
$s->run("UPDATE users SET hd = 'north-staff.example' WHERE google_sub = 'seed-tc-sib'");
$app = roster_app();
ok((new Schools($app->db))->mayAdd($app, $s->row("SELECT * FROM users WHERE google_sub = 'seed-owner'")), "the site's owner needs no school");
$s->flag('student_signup', 'open');
same(200, $paste($none, $nc['at'])['status'], 'and without the fence nobody does');
$s->flag('student_signup', 'pilot');

$ending($school('Low A'), 'a.rev.example', 'student');
$one = $s->person('rev', 'teacher', $at('rev.example'));
$rc = picture_class($one);
same(200, $paste($one, $rc['at'])['status'], 'a domain above one school: that school');
$lowB = $school('Low B');
$ending($lowB, 'b.rev.example', 'student');
same($no, said($paste($one, $rc['at'])), 'above two schools: the address does not say which, so none');
same([403, 'wrong_school'], said($s->person('revb', 'student', $at('b.rev.example'))->call('POST', '/me/class/join', ['code' => $rc['code']])), 'and no child of either comes in');
$mark('rev', $lowB);
same(200, $paste($one, $rc['at'])['status'], 'until the owner says which');

echo "- who may join\n";
$join = fn (Browser|Pad $kid, array $class) => $kid->call('POST', '/me/class/join', ['code' => $class['code']]);
$kidN = $s->person('kidn', 'student', $at('students-north.example'));
same([200, 'joined'], [($r = $join($kidN, $sc))['status'], $r['json']['state'] ?? null], "sibling domains: the school's student joins, though the class is locked to the teacher's own ending");
same('org', $s->row('SELECT domain_lock FROM classes WHERE id = ?', [$s->idOf($sc['class'])])['domain_lock'], 'which it still is');
$kidS = $s->person('kids', 'student', $at('south.example'));
same([403, 'wrong_school'], said($join($kidS, $sc)), 'a student of the other school does not');
$s->run("UPDATE classes SET domain_lock = 'any'");
same([403, 'wrong_school'], said($join($kidS, $sc)), 'also when the class takes any account');
same([403, 'wrong_school'], said($join($kidS, $nc)), 'nor into the class of a teacher without a school');
same(200, $join($kidS, $pcS = $mc)['status'], 'but into one of the own school');
same([403, 'wrong_school'], said($join($kidS, $pc)), "not to a marked teacher of the other school, and nobody asks “move?”");
$own = $s->person('own', 'student', $private);
same(200, $join($own, $pc)['status'], 'a child the owner let in by address belongs to no school yet: the code decides');
ok($sib->call('GET', $sc['at'])['json']['turned_away']['wrong_school'] === 1, 'the class page counts who was turned away');

echo "- children with cards carry their school\n";
$cards = pasted($priv, $pc['at'], "Tc Ann\nTc Bob");
$ann = $s->row('SELECT * FROM users WHERE public_id = ?', [$cards['Tc A.']['id']]);
same([null, $north], [$ann['hd'], (int) $s->row('SELECT school_id FROM school_people WHERE user_id = ?', [$ann['id']])['school_id']], 'made by a teacher with a private address: no domain, but the school');
$pad = new Pad();
same(200, $pad->signIn($pc['code'], 'Tc A.', $cards['Tc A.']['pictures'])['status'], 'she signs in');
same([403, 'wrong_school'], said($join($pad, $mc)), 'the code of a class of the other school');
same([409, 'confirm_move'], said($join($pad, $sc)), 'of her own school: the question about moving');
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', UTC_TIMESTAMP())", [$s->idOf($mc['class']), $s->user('priv')['id']]);
$r = $priv->call('POST', "{$pc['at']}/students/{$cards['Tc A.']['id']}/move", ['to_class' => $mc['class']['id']]);
same([403, 'other_school', true], [...said($r), str_contains($text($r), 'in the same school')], 'nor does a teacher who helps in both move her there, and is told what to ask for');
$s->run("UPDATE enrollments SET status = 'pending', joined_at = UTC_TIMESTAMP() WHERE user_id = ?", [$s->user('kidn')['id']]);
$s->run('INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, \'pending\', UTC_TIMESTAMP())', [$s->idOf($mc['class']), $s->user('kidn')['id']]);
same([403, 'other_school'], said($same->call('POST', "{$mc['at']}/students/{$s->user('kidn')['public_id']}/admit", [])), 'nor a yes to an old request');

echo "- an ending nobody put into a school, and cards from before schools\n";
$ending(null, 'student.lone.example', 'student');
$lone = $s->person('lone', 'teacher', $at('lone.example'));
$lc = picture_class($lone);
$old = pasted($lone, $lc['at'], 'Tc Cy');
same([true, []], [isset($old['Tc C.']), $s->row('SELECT school_id FROM school_people p JOIN users u ON u.id = p.user_id WHERE u.public_id = ?', [$old['Tc C.']['id']])], 'it counts as a school of its own');
$cy = new Pad();
$cy->signIn($lc['code'], 'Tc C.', $old['Tc C.']['pictures']);
same([[403, 'wrong_school'], [409, 'confirm_move']], [said($join($cy, $mc)), said($join($cy, picture_class($lone, ['name' => 'Oak Room'])))], 'and its children are known by the domain of their teacher');

echo "- badges\n";
$b = picture_class($priv, ['name' => 'Badge Room', 'max_students' => 60]);
$names = [];
for ($i = 0; $i < 25; $i++) {
    $names[] = 'Tc ' . chr(65 + $i) . 'x';
}
$cards = pasted($priv, $b['at'], implode("\n", $names));
$has = array_column($cards, 'badge', 'id');
same(25, count(array_unique($has)), '25 children, 25 different ones');
$times = array_count_values(array_map(fn ($n) => intdiv($n, Badges::COLOURS), $has));
ok(count($times) === Badges::SHAPES && max($times) - min($times) <= 1, 'the shapes are used evenly, for a black and white printer', $times);
$list = json_decode((string) file_get_contents(dirname(__DIR__, 3) . '/teach/img/badges.json'), true);
same([Badges::SHAPES, Badges::COLOURS], [count($list['shapes']), count($list['colours'])], 'as many as the drawings');
same([], array_values(array_intersect(array_column($list['shapes'], 'id'), array_keys(SnowDay\Auth\Pictures::LIST))), 'and none of them is a login picture');
$seen = $pad->call('POST', '/auth/roster/names', ['code' => $b['code']]);
same($has, array_column(array_map(fn ($n) => ['id' => $cards[$n['display_name']]['id'], 'badge' => $n['badge']], $seen['json']['names']), 'badge', 'id'), 'the names on the pad have the badges of the cards');
[$one, $two] = [$cards['Tc A.'], $cards['Tc B.']];
$r = $priv->call('PUT', "{$b['at']}/roster/{$one['id']}/badge", ['badge' => $two['badge']]);
$now = cards($priv, $b['at']);
same([200, $two['id'], $two['badge'], $one['badge']], [$r['status'], $r['json']['swapped_with'], $now['Tc A.']['badge'], $now['Tc B.']['badge']], 'the teacher picks one a classmate has: they swap');
same([422, 422], [$priv->call('PUT', "{$b['at']}/roster/{$one['id']}/badge", ['badge' => 72])['status'], $priv->call('PUT', "{$b['at']}/roster/{$one['id']}/badge", [])['status']], 'only those there are');
$old = $now['Tc C.'];
$priv->call('POST', "{$b['at']}/students/{$old['id']}/roster/reset", []);
$now = cards($priv, $b['at']);
same([true, false], [$now['Tc C.']['badge'] === $old['badge'], $now['Tc C.']['pictures'] === $old['pictures']], 'new pictures, the same badge: the one says nothing about the other');
$to = picture_class($priv, ['name' => 'Second Room']);
$first = pasted($priv, $to['at'], 'Tc Zed')['Tc Z.'];
$s->run('UPDATE roster_badges SET badge = ? WHERE user_id = (SELECT id FROM users WHERE public_id = ?)', [$now['Tc D.']['badge'], $first['id']]);
$priv->call('POST', "{$b['at']}/students/{$now['Tc D.']['id']}/move", ['to_class' => $to['class']['id']]);
$there = cards($priv, $to['at']);
ok($there['Tc Z.']['badge'] === $now['Tc D.']['badge'] && $there['Tc D.']['badge'] !== $there['Tc Z.']['badge'], 'moved into a class where somebody has the same one: the newcomer gets another');

echo "- classes at home\n";
$s->run("DELETE FROM home_openings WHERE user_id = ?", [$s->user('par')['id']]);
$r = $par->call('POST', '/teacher/classes', ['name' => 'Kitchen', 'grade' => 1]);
same([403, 'home_not_open', true], [...said($r), str_contains($text($r), 'class teacher')], 'closed until the owner opens them for this parent, and says where the progress is');
same([false, 1], [($r = $par->call('GET', '/teacher/classes')['json'])['may_create'], count($r['classes'])], 'no button; a class from before is still there');
same([false, 0], [($r = $par->call('GET', '/teacher/approval')['json'])['may_create_classes'], $r['class_limit']], 'and the approval page says the same');
finish();
