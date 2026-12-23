<?php
/* The guided tour's memory: only the signed-in adult's own, closed lists only, and gone with the account. */
declare(strict_types=1);
require __DIR__ . '/../classes/helpers.php';

use SnowDay\Tour\TourCalls;

$s = new School(2);
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$parent = $s->person('p1', 'parent');
$waits = $s->person('w1', 'teacher', ['approval' => 'pending']);
$kid = $s->person('maya');
$see = fn (Browser $b) => $b->call('GET', '/me/tour')['json'];
$put = fn (Browser $b, array $body = []) => $b->call('PUT', '/me/tour', $body);
$rows = fn (string $name): int => (int) $s->row('SELECT COUNT(*) AS n FROM staff_tour WHERE user_id = ?', [$s->user($name)['id']])['n'];

echo "- who may ask\n";
same(['offered' => false, 'done' => []], $see($t), 'a new teacher: never offered, nothing seen');
same([403, 'forbidden'], said($kid->call('GET', '/me/tour')), 'a child cannot look');
same([403, 'forbidden'], said($put($kid, ['done' => ['start']])), 'nor write');
same(0, $rows('maya'), 'and nothing was kept for the child');
$out = new Browser($s->sites[0] . '/api/v1');
same([401, 'not_signed_in'], said($out->call('GET', '/me/tour')), 'signed out: no');
same([401, 'not_signed_in'], said($put($out, ['done' => ['start']])), 'signed out: no writing either');
same(200, $put($waits, ['done' => ['start']])['status'], 'an adult who waits for approval may');
same(200, $put($parent, ['done' => ['start']])['status'], 'a parent may');

echo "- what is kept\n";
same(['offered' => true, 'done' => []], $put($t)['json'], '"Not now" is an empty call: offered, nothing seen');
same(['offered' => true, 'done' => ['start', 'child']], $put($t, ['done' => ['child', 'start']])['json'], 'two chapters, in the order of the tour');
same(['start', 'class', 'child'], $put($t, ['done' => ['class', 'start']])['json']['done'], 'more are added to them, and one sent twice counts once');
same(4, $rows('t1'), 'one row for each, and one for the offer');
same(['offered' => true, 'done' => ['start', 'class', 'child']], $see($s->signIn('seed-tc-t1')), 'the same on another computer');
same(['offered' => false, 'done' => []], $see($x), 'and nothing of it for another teacher');
same(['offered' => true, 'done' => TourCalls::CHAPTERS], $put($t, ['done' => TourCalls::CHAPTERS])['json'], 'all chapters');
same(['offered' => true, 'done' => ['start']], $put($t, ['clear' => true, 'done' => ['start']])['json'], '"Start again" takes the ticks away, but it is not offered again');

echo "- what is refused\n";
foreach (['a chapter that is none' => ['done' => ['nosuch']], 'the row of the offer by name' => ['done' => ['offered']], 'free text' => ['done' => 'Maya R.'], 'an object' => ['done' => ['a' => 'start']],
    'a list in the list' => ['done' => [['start']]], 'clear as a word' => ['clear' => 'yes'], 'another account' => ['user_id' => 1]] as $what => $body) {
    same([422, 'invalid'], said($put($t, $body)), $what);
}
same(['start'], $see($t)['done'], 'and none of it changed anything');
$proof = $t->csrf;
$t->csrf = 'wrong';
same([403, 'forbidden'], said($put($t, ['done' => ['class']])), 'without the proof of this page nothing is written');
$t->csrf = $proof;
$r = $s->together(array_fill(0, 8, [$x, 'PUT', '/me/tour', ['done' => ['start', 'class']]]));
same([200], array_values(array_unique(array_column($r, 'status'))), 'eight at the same moment all go through');
same(3, $rows('t2'), 'and leave three rows');

$id = $s->user('p1')['id'];
$s->run('DELETE FROM users WHERE id = ?', [$id]);
same([], $s->row('SELECT chapter FROM staff_tour WHERE user_id = ?', [$id]), 'the account goes, and this with it');
finish();
