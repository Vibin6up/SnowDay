<?php
/* Pilot fixes, security review 1: the same database AFTER migration 0013: does every rule from before still mean what it meant?
   Usage: SD_CLONE=<checkout of the branch> SD_PRE=<the json premigrate.php wrote> SNOWDAY_DEV_NAME=<the same name> php migrated.php */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
$pre = json_decode((string) file_get_contents((string) getenv('SD_PRE')), true) ?: exit("SD_PRE=<file> is needed\n");
require "$clone/server/tests/roster/helpers.php";
function note(string $what, mixed $got = null): void
{
    echo 'note  ' . $what . ($got === null ? '' : '   ' . json_encode($got)) . "\n";
}
$s = roster_school();
$s->run("DELETE FROM domain_rules WHERE note = 'classes-test'");
hold_limits();
$s->run("DELETE FROM rate_limits");
$in = fn (string $who): Browser => $s->signIn("seed-kp-$who");
$paste = fn (Browser $t, string $class) => $t->call('POST', "/teacher/classes/$class/roster/paste", ['names' => 'Keep New', 'dry_run' => true]);
$join = fn (Browser|Pad $kid, string $code) => $kid->call('POST', '/me/class/join', ['code' => $code]);

echo "== who could add children before, and who can now\n";
foreach (['dist', 'north', 'south', 'east'] as $who) {
    $r = $paste($in("m$who"), $pre[$who]['class']);
    $now = $r['status'] === 200;
    $line = "the teacher \"$who\": before " . ($pre[$who]['can_add'] ? 'yes' : 'no') . ', now ' . ($now ? 'yes' : 'no');
    $pre[$who]['can_add'] && !$now ? ok(false, "$line: somebody who could add children cannot any more", said($r)) : ($pre[$who]['can_add'] === $now ? ok(true, $line) : note("$line (CHANGED by the migration)", $r['json']['error']['message'] ?? null));
}
echo "== children from before\n";
foreach (['dist', 'south', 'east'] as $who) {
    $t = $in("m$who");
    $cards = cards($t, "/teacher/classes/{$pre[$who]['class']}");
    same(2, count($cards), "$who: the two card children are on the teacher's page");
    $first = array_key_first($cards);
    $pad = new Pad();
    same(200, $pad->signIn($pre[$who]['code'], $first, $cards[$first]['pictures'])['status'], '  a card from before signs in');
    ok(isset($cards[$first]['badge']) && $cards['Keep A.']['badge'] !== $cards['Keep B.']['badge'], '  both have a badge, not the same one', [$cards['Keep A.']['badge'] ?? null, $cards['Keep B.']['badge'] ?? null]);
    // a second class of the same teacher: the child may move there
    $two = picture_class($t, ['login_mode' => 'both', 'name' => 'Second Room']);
    same([409, 'confirm_move'], said($join($pad, $two['code'])), '  and may move to another class of the own teacher');
    $r = $t->call('POST', "/teacher/classes/{$pre[$who]['class']}/students/{$cards[$first]['id']}/move", ['to_class' => $two['class']['id']]);
    same(200, $r['status'], '  the teacher moves the child there');
    // another school's class
    $otherWho = $who === 'dist' ? 'east' : 'dist';
    $pad2 = new Pad();
    $second = array_key_last($cards);
    $pad2->signIn($pre[$who]['code'], $second, $cards[$second]['pictures']);
    same([403, 'wrong_school'], said($join($pad2, $pre[$otherWho]['code'])), "  a card child from before and the code of the school \"$otherWho\": refused");
}
$kd = $in('kdist');
same([403, 'wrong_school'], said($join($kd, $pre['east']['code'])), 'the Google child of the district and the code of "east": refused');
same([403, 'wrong_school'], said($join($kd, $pre['north']['code'])), '  and the code of the teacher of north-staff (another school since the migration, as before by the class lock)');
$n = $s->person('newn', 'student', ['hd' => 'students-north.example', 'email_domain' => 'students-north.example', 'display_name' => 'North N.']);
note('a student of students-north.example and the code of a teacher of north-staff.example (two schools until the owner puts the endings together)', said($join($n, $pre['north']['code'])));
echo "== parents\n";
same([true, false], [$in('mpar')->call('GET', '/teacher/classes')['json']['may_create'], $in('mpar2')->call('GET', '/teacher/classes')['json']['may_create']], 'the parent who had a class keeps the right to make one; the parent without one looks and tries');
finish();
