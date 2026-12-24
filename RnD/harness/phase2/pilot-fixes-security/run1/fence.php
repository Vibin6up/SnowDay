<?php
/* Pilot fixes, security review 1, branch 1 (c5b5bd7): the pilot fence and the schools, attacked through the calls of the pages.
   Usage: SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<name> php fence.php      (needs dev.py up + seed for <name>)
   "ok"/"FAIL" = what a safe system must do; "note" = a fact that was looked at and written down. Made-up names and .example endings only. */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
require "$clone/server/tests/roster/helpers.php";

function note(string $what, mixed $got = null): void
{
    echo 'note  ' . $what . ($got === null ? '' : '   ' . json_encode($got)) . "\n";
}

$s = roster_school();
$s->run("DELETE FROM domain_rules WHERE note = 'classes-test'");
$s->run("DELETE FROM domain_rules WHERE domain LIKE '%rev.example' OR domain LIKE 'xn--%'");
$s->run("DELETE FROM schools WHERE name LIKE 'Rev %'");
$s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%'");
hold_limits();
register_shutdown_function(function () use ($s): void {
    $s->run("DELETE FROM domain_rules WHERE domain LIKE '%rev.example' OR domain LIKE 'xn--%'");
    $s->run("DELETE FROM schools WHERE name LIKE 'Rev %' OR name LIKE '%rev.example'");
});
$boss = $s->signIn('seed-owner');
$s->run("UPDATE sessions SET elevated_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE) WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-owner')");
$at = fn (string $domain): array => ['hd' => $domain, 'email_domain' => $domain];
$private = ['hd' => null, 'email_domain' => 'mail.rev.example'];
$text = fn (array $r): string => (string) ($r['json']['error']['message'] ?? '');
$paste = fn (Browser $t, string $at, string $names = 'Tc Kid') => $t->call('POST', "$at/roster/paste", ['names' => $names, 'dry_run' => true]);
$join = fn (Browser|Pad $kid, array $class) => $kid->call('POST', '/me/class/join', ['code' => $class['code']]);
$sid = fn (string $name): string => (string) $s->user($name)['public_id'];
$school = function (string $name) use ($boss): string {
    $r = $boss->call('POST', '/owner/schools', ['name' => "Rev $name"]);
    $r['status'] === 201 || throw new RuntimeException($r['text']);
    return $r['json']['school']['id'];
};
/** An ending as the owner's page sends it; says yes to every question, and gives back the reply. */
$ending = function (string $domain, string $outcome, ?string $school = null, array $more = []) use ($boss): array {
    $body = ['domain' => $domain, 'outcome' => $outcome] + ($school === null ? [] : ['school' => $school]) + $more;
    $r = $boss->call('POST', '/owner/domain-rules', $body);
    if ($r['status'] === 409 && isset($r['json']['error']['fields']['reasons'])) {
        $r = $boss->call('POST', '/owner/domain-rules', $body + ['confirm' => true]);
    }
    return $r;
};
$schoolOf = fn (array $r): ?string => $r['json']['rule']['school']['name'] ?? null;

echo "== 1. endings that look alike\n";
$a = $school('A');
$b = $school('B');
same([201, 201], [$ending('a.rev.example', 'staff', $a)['status'], $ending('kids.a.rev.example', 'student', $a)['status']], 'school A: staff a.rev.example, students kids.a.rev.example');
same([201, 201], [$ending('sa.rev.example', 'staff', $b)['status'], $ending('student.sa.rev.example', 'student', $b)['status']], 'school B: staff sa.rev.example, students student.sa.rev.example');
$ta = $s->person('ta', 'teacher', $at('a.rev.example'));
$tb = $s->person('tb', 'teacher', $at('sa.rev.example'));
$ca = picture_class($ta, ['login_mode' => 'both']);
$cb = picture_class($tb, ['login_mode' => 'both', 'name' => 'Oak Room']);
same([200, 200], [$paste($ta, $ca['at'])['status'], $paste($tb, $cb['at'])['status']], 'each teacher may add children in the own class');
$ka = $s->person('ka', 'student', $at('kids.a.rev.example') + ['display_name' => 'Kid A.']);
$kb = $s->person('kb', 'student', $at('student.sa.rev.example') + ['display_name' => 'Kid B.']);
same([403, 'wrong_school'], said($join($kb, $ca)), 'a child of B types the code of A: refused');
same([403, 'wrong_school'], said($join($ka, $cb)), 'a child of A types the code of B: refused');
same([200, 200], [$join($ka, $ca)['status'], $join($kb, $cb)['status']], 'each joins the own school');
// upper case, a dot at the end, an @ in front
foreach (['A.REV.example' => 'upper case', 'a.rev.example.' => 'a dot at the end', '@a.rev.example' => 'an @ in front', ' a.rev.example ' => 'spaces'] as $typed => $what) {
    same([409, 'rule_exists'], said($ending($typed, 'staff', $b)), "the same ending again with $what is the same ending (and cannot be put into school B)");
}
foreach (['а.rev.example' => 'a Cyrillic a', "a\u{200B}.rev.example" => 'a hidden sign', 'a..rev.example' => 'two dots', 'rev' => 'no dot'] as $typed => $what) {
    same(422, $ending($typed, 'staff', $b)['status'], "an ending with $what is refused");
}
$r = $ending('xn--80a.rev.example', 'staff', $b);
note('a look-alike in its xn-- form as a plain staff ending (people still wait for approval)', [$r['status'], $r['json']['error']['code'] ?? $schoolOf($r)]);
$r = $ending('xn--80a.rev.example', 'staff_approved', $b);
note('  and as "teachers at once"', [$r['status'], $r['json']['error']['fields'] ?? null]);
$s->run("DELETE FROM domain_rules WHERE domain LIKE 'xn--%'");
// public mail
$list = (new ReflectionClass(SnowDay\Auth\SchoolDomain::class))->getConstant('PUBLIC');
$in = [];
foreach (array_slice($list, 0, 4) as $mail) {
    foreach (['staff', 'staff_approved', 'student'] as $outcome) {
        $r = $ending($mail, $outcome, $b);
        $r['status'] === 422 || $in[] = "$outcome $mail";
        $r = $ending("sub.$mail", $outcome, $b);
        $r['status'] === 422 || $in[] = "$outcome sub.$mail";
    }
}
same([], $in, 'public mail (first four of the list, and a name below each) cannot be an ending for staff or for students');

echo "== 2. an ending without a school named falls beside its family\n";
$r = $ending('west.a.rev.example', 'student');
same('Rev A', $schoolOf($r), 'a name below a.rev.example: school A');
$r = $ending('rev.example', 'student');
note('the name ABOVE the endings of both schools, added with no school named, goes into', $schoolOf($r));
$tp = $s->person('tp', 'teacher', $at('rev.example'));
$cp = picture_class($tp, ['login_mode' => 'both', 'name' => 'Top Room']);
$app = roster_app();
$sch = new SnowDay\Classes\Schools($app->db);
$tpRow = $s->user('tp');
note('  a teacher whose Google domain is that upper name is then of the schools', array_map(fn ($id) => $s->row('SELECT name FROM schools WHERE id = ?', [$id])['name'] ?? $id, $sch->ofAdult($tpRow)));
$kc = $s->person('kc', 'student', $at('student.sa.rev.example') + ['display_name' => 'Kid C.']);
note('  and a child of B typing that teacher\'s code', said($join($kc, $cp)));
$s->run("DELETE FROM enrollments WHERE user_id = ?", [$s->user('kc')['id']]);
$boss->call('DELETE', '/owner/domain-rules/' . $r['json']['rule']['id'], []);
$s->run("DELETE FROM domain_rules WHERE domain = 'rev.example'");

echo "== 3. a student ending that is the end of another school's staff ending\n";
$c = $school('C');
$d = $school('D');
$ending('c.rev.example', 'student', $c);
$r = $ending('staff.c.rev.example', 'staff', $d);
same('Rev D', $schoolOf($r), 'staff.c.rev.example goes into D when D is named');
$td = $s->person('td', 'teacher', $at('staff.c.rev.example'));
$cd = picture_class($td, ['login_mode' => 'both', 'name' => 'Dee Room']);
$kcc = $s->person('kcc', 'student', $at('c.rev.example') + ['display_name' => 'Kid Cc.']);
same([403, 'wrong_school'], said($join($kcc, $cd)), 'a child of C (c.rev.example) and the code of a teacher of D (staff.c.rev.example): refused');
$tc = $s->person('tc', 'teacher', $at('c.rev.example'));
$cc = picture_class($tc, ['login_mode' => 'both', 'name' => 'Cee Room']);
$kd = $s->person('kd', 'student', $at('pupils.staff.c.rev.example') + ['display_name' => 'Kid D.']);
$r = $ending('pupils.staff.c.rev.example', 'student', $d);
// FINDING (small): the teacher of C has no staff ending, so the old habit counts every student ending at or below c.rev.example, also D's.
$r = $join($kd, $cc);
note('a child of D whose student ending sits below c.rev.example and the code of a teacher of C (who has no staff ending of their own)', said($r));
note('  that teacher is of the schools', array_map(fn ($id) => $s->row('SELECT name FROM schools WHERE id = ?', [$id])['name'] ?? $id, (new SnowDay\Classes\Schools(roster_app()->db))->ofAdult($s->user('tc'))));

echo "== 4. teacher of A against a child of B: every door\n";
$cardsB = pasted($tb, $cb['at'], "Tc Bea\nTc Bo");
$bea = $cardsB['Tc B.'] ?? null;
$beaRow = $s->row("SELECT u.* FROM users u WHERE u.display_name LIKE 'Tc B%' AND u.auth_type = 'roster' ORDER BY u.id LIMIT 1");
$bid = $beaRow['public_id'];
same(404, $ta->call('GET', "{$cb['at']}/students")['status'], 'the list of B\'s class');
same(404, $ta->call('GET', "{$cb['at']}/roster/cards")['status'], 'the cards of B\'s class');
same(404, $ta->call('GET', "{$ca['at']}/students/$bid")['status'], 'B\'s child through A\'s own class address');
same(404, $ta->call('POST', "{$ca['at']}/students/$bid/admit", [])['status'], 'admit B\'s child');
same(404, $ta->call('POST', "{$cb['at']}/students/$bid/move", ['to_class' => $ca['class']['id']])['status'], 'move B\'s child out of B\'s class');
same(404, $ta->call('PUT', "{$ca['at']}/roster/$bid/badge", ['badge' => 1])['status'], 'a badge for B\'s child');
$r = $ta->call('POST', "{$ca['at']}/students/{$sid('ka')}/same-child", ['child' => $bid, 'dry_run' => true]);
same([409, 'not_in_class'], said($r), 'same-child with B\'s child as the other one: not in this class');
// A helps in B's class (a row nobody can make through a page; put in by hand) and tries to carry a child home
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', UTC_TIMESTAMP())", [$s->idOf($cb['class']), $s->user('ta')['id']]);
$r = $ta->call('POST', "{$cb['at']}/students/$bid/move", ['to_class' => $ca['class']['id']]);
same(403, $r['status'], 'a helper in B\'s class cannot move a child of B into the own class of A');
note('  it said', said($r));
$r = $ta->call('POST', "{$cb['at']}/students/{$sid('kb')}/move", ['to_class' => $ca['class']['id']]);
same(403, $r['status'], '  nor B\'s Google child');
$s->run('DELETE FROM class_staff WHERE class_id = ? AND user_id = ?', [$s->idOf($cb['class']), $s->user('ta')['id']]);
// a child of B asks, the request is carried by hand into A's class, A says yes
$kb2 = $s->person('kb2', 'student', $at('student.sa.rev.example') + ['display_name' => 'Kid B2.']);
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'pending', UTC_TIMESTAMP())", [$s->idOf($ca['class']), $s->user('kb2')['id']]);
same([403, 'other_school'], said($ta->call('POST', "{$ca['at']}/students/{$sid('kb2')}/admit", [])), 'a yes to a request of a child of B that lies in A\'s class: refused');
// a child of B who was in A's class before the fence, taken out by the teacher, taken back
$s->run("UPDATE enrollments SET status = 'removed', end_reason = 'teacher_removed', ended_at = UTC_TIMESTAMP() WHERE class_id = ? AND user_id = ?", [$s->idOf($ca['class']), $s->user('kb2')['id']]);
same([403, 'other_school'], said($ta->call('POST', "{$ca['at']}/students/{$sid('kb2')}/admit", [])), 'taking back a child of B who was once in A\'s class: refused');
// B's card child signs in and types A's code
$pad = new Pad();
$first = array_key_first($cardsB);
same(200, $pad->signIn($cb['code'], $first, $cardsB[$first]['pictures'])['status'], 'a card child of B signs in');
same([403, 'wrong_school'], said($join($pad, $ca)), '  and types the code of A: refused');

echo "== 5. who else\n";
$par = $s->person('par', 'parent', $at('a.rev.example'));
$s->run('DELETE FROM home_openings WHERE user_id = ?', [$s->user('par')['id']]);
same([403, 'home_not_open'], said($par->call('POST', '/teacher/classes', ['name' => 'Kitchen', 'grade' => 1])), 'a parent with a staff address: no class');
$wait = $s->person('wait', 'teacher', $at('a.rev.example') + ['approval' => 'pending']);
same([403, 'forbidden'], said($wait->call('POST', '/teacher/classes', ['name' => 'Wait Room', 'grade' => 1])), 'a teacher who waits: no class');
same(403, $wait->call('GET', "{$ca['at']}/students")['status'], '  and no list');
$lone = $s->person('lone', 'teacher', $at('nowhere.rev.example'));
$cl = picture_class($lone, ['login_mode' => 'both', 'name' => 'Lone Room']);
same([403, 'school_not_open'], said($paste($lone, $cl['at'])), 'a teacher of no school cannot add children');
same([403, 'wrong_school'], said($join($ka, $cl)), '  and a child of A cannot type that code');
$free = $s->person('free', 'student', $at('nowhere.rev.example') + ['display_name' => 'Free F.']);
note('  a Google child of no school and the code of the teacher of no school', said($join($free, $cl)));
$free2 = $s->person('free2', 'student', $at('nowhere.rev.example') + ['display_name' => 'Free G.']);
note('  a Google child of no school and the code of a teacher of A', said($join($free2, $ca)));

echo "== 6. the mark, set and taken away\n";
$priv = $s->person('priv', 'teacher', $private);
$cpv = picture_class($priv, ['login_mode' => 'both', 'name' => 'Private Room']);
same([403, 'school_not_open'], said($paste($priv, $cpv['at'])), 'a private address, not marked: no children');
same(200, $boss->call('PATCH', "/owner/users/{$sid('priv')}", ['school' => $a])['status'], 'the owner marks: in the pilot, school A');
$cardsP = pasted($priv, $cpv['at'], "Tc Pia\nTc Pau");
same(2, count($cardsP), 'two children with cards');
same(200, $boss->call('PATCH', "/owner/users/{$sid('priv')}", ['school' => null])['status'], 'the owner takes the mark away');
same([403, 'school_not_open'], said($paste($priv, $cpv['at'])), 'no more children can be added');
same(2, count(array_filter($priv->call('GET', "{$cpv['at']}/students")['json']['students'] ?? [], fn ($c) => $c['status'] === 'active')), 'the two children are still in the class, and the teacher still sees them');
$p2 = new Pad();
$firstP = array_key_first($cardsP);
same(200, $p2->signIn($cpv['code'], $firstP, $cardsP[$firstP]['pictures'])['status'], 'and they still sign in');
$pid = $cardsP[$firstP]['id'];
same(200, $priv->call('POST', "{$cpv['at']}/students/$pid/remove", [])['status'], 'the teacher takes one out');
note('  and takes the same child back (the child is of A, the teacher of no school now)', said($priv->call('POST', "{$cpv['at']}/students/$pid/admit", [])));
note('  marks on other roles', [
    'parent' => said($boss->call('PATCH', "/owner/users/{$sid('par')}", ['school' => $a])) + [2 => $boss->last['json']['error']['fields'] ?? null],
    'student' => said($boss->call('PATCH', "/owner/users/{$sid('ka')}", ['school' => $a])) + [2 => $boss->last['json']['error']['fields'] ?? null],
    'home for a teacher' => said($boss->call('PATCH', "/owner/users/{$sid('ta')}", ['home_classes' => true])) + [2 => $boss->last['json']['error']['fields'] ?? null]]);
foreach (['0', '-1', '99999999', "$a OR 1=1", ['x'], 1, '1e3', ' 1'] as $wrong) {
    $r = $boss->call('PATCH', "/owner/users/{$sid('priv')}", ['school' => $wrong]);
    $r['status'] === 422 || ok(false, 'a school that is not one of the list is refused', [$wrong, $r['status'], $r['text']]);
}
ok(true, 'a school number that is not in the list (0, -1, text, a list, a number) is refused each time');
foreach ([[$ta, 'a teacher'], [$par, 'a parent'], [$ka, 'a child']] as [$who, $what]) {
    same(403, $who->call('PATCH', "/owner/users/{$sid('priv')}", ['school' => $a])['status'], "$what cannot mark anybody");
    same(403, $who->call('GET', '/owner/schools')['status'], "  nor read the schools");
    same(403, $who->call('GET', '/owner/health')['status'], "  nor the Health card");
    same(403, $who->call('GET', '/owner/flags')['status'], "  nor the switches");
}

echo "== 7. a school edited or deleted while classes exist\n";
same([409, 'school_in_use'], said($boss->call('DELETE', "/owner/schools/$b", [])), 'school B with endings and children cannot be deleted');
$rules = array_column($boss->call('GET', '/owner/domain-rules')['json']['rules'], null, 'domain');
// the owner takes B's endings away one by one
foreach (['sa.rev.example', 'student.sa.rev.example'] as $domain) {
    $r = $boss->call('DELETE', '/owner/domain-rules/' . $rules[$domain]['id'], []);
    if ($r['status'] === 409) {
        $r = $boss->call('DELETE', '/owner/domain-rules/' . $rules[$domain]['id'], ['confirm' => true]);
    }
    note("the ending $domain removed", $r['status']);
}
$left = $boss->call('GET', '/owner/schools')['json']['schools'];
note('school B now', array_values(array_filter($left, fn ($x) => $x['name'] === 'Rev B')));
same([409, 'school_in_use'], said($boss->call('DELETE', "/owner/schools/$b", [])), '  still cannot be deleted: its card children carry it');
same([403, 'school_not_open'], said($paste($tb, $cb['at'])), 'the teacher of B, whose ending is gone, cannot add children');
same(true, count(array_filter($tb->call('GET', "{$cb['at']}/students")['json']['students'], fn ($c) => $c['status'] === 'active')) >= 2, '  but still sees the class');
same([403, 'wrong_school'], said($join($kc, $ca)), 'a Google child of B (the student ending is gone, so of no school now) and the code of A: the class\'s own lock still refuses');
$s->run("UPDATE classes SET domain_lock = 'any' WHERE id = ?", [$s->idOf($ca['class'])]);
note('  the same with the class set to take any account (a teacher can set that): the child belongs to no school, so the code decides, as before this branch', said($join($kc, $ca)));
$mid = $s->row('SELECT id FROM schools WHERE id = ?', [(int) $a]);
$boss->call('PATCH', "/owner/schools/$a", ['name' => 'Rev <img src=x onerror=alert(1)>']);
note('a school renamed with markup is stored as', $s->row('SELECT name FROM schools WHERE id = ?', [(int) $a])['name'] ?? null);
$boss->call('PATCH', "/owner/schools/$a", ['name' => 'Rev A']);
finish();
