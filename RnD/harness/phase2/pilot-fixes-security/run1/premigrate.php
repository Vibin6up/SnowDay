<?php
/* Pilot fixes, security review 1: a database as it is BEFORE migration 0013, with endings, teachers, classes and card children in it.
   Usage: SD_CLONE=<checkout of the base, a0af663> SNOWDAY_DEV_NAME=<name> php premigrate.php     then, from the branch: dev.py migrate; php migrated.php
   Everything it makes is kept (renamed so that the helper's cleaning does not take it). Made-up names and .example endings only. */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
require "$clone/server/tests/roster/helpers.php";
$s = roster_school();
hold_limits();
same(12, (int) $s->row('SELECT MAX(version) AS v FROM schema_migrations')['v'], 'this database is at migration 12');
$rule = fn (string $domain, string $outcome, ?string $pattern = null) => $s->run("INSERT INTO domain_rules (domain, outcome, local_pattern, priority, note, created_at) VALUES (?, ?, ?, 0, 'review-keep', UTC_TIMESTAMP())", [$domain, $outcome, $pattern]);
$approves = fn (string $domain) => $s->run('INSERT INTO domain_rule_approves (rule_id, created_at) SELECT id, UTC_TIMESTAMP() FROM domain_rules WHERE domain = ? AND outcome = \'staff\'', [$domain]);
$s->run("DELETE FROM domain_rules WHERE note = 'review-keep'");
// 1. the pilot district (D119): staff at the main ending, let in at once; students one name below
$rule('district.example', 'staff');
$approves('district.example');
$rule('student.district.example', 'student');
// 2. a district whose endings do not look alike (the shape of finding A3)
$rule('north-staff.example', 'staff');
$rule('students-north.example', 'student');
// 3. students told by a pattern on the staff's own ending
$rule('south.example', 'student', '\d+');
// 4. a blocked ending, and two unrelated student endings
$rule('bad.example', 'blocked');
$rule('student.east.example', 'student');
$rule('student.west.example', 'student');
$at = fn (string $d): array => ['hd' => $d, 'email_domain' => $d];
$made = [];
foreach (['dist' => 'district.example', 'north' => 'north-staff.example', 'south' => 'south.example', 'east' => 'east.example'] as $who => $domain) {
    $t = $s->person("m$who", 'teacher', $at($domain) + ['email' => "m$who@$domain", 'display_name' => ucfirst($who) . ' T.']);
    $c = picture_class($t, ['login_mode' => 'both', 'name' => ucfirst($who) . ' Room']);
    $r = $t->call('POST', "{$c['at']}/roster/paste", ['names' => "Keep Ann\nKeep Bob", 'dry_run' => true]);
    $can = $r['status'] === 200;
    if ($can) {
        $t->call('POST', "{$c['at']}/roster/paste", ['names' => "Keep Ann\nKeep Bob", 'students' => $r['json']['students']]);
    }
    $made[$who] = ['can_add' => $can, 'class' => $c['class']['id'], 'code' => $c['code'], 'cards' => $can ? array_map(fn ($x) => ['id' => $x['id'], 'pictures' => $x['pictures']], cards($t, $c['at'])) : []];
}
// Google children in two of the classes
foreach (['dist' => 'student.district.example', 'east' => 'student.east.example'] as $who => $domain) {
    $k = $s->person("k$who", 'student', $at($domain) + ['display_name' => 'Keep G.']);
    $made[$who]['google_child_joined'] = $k->call('POST', '/me/class/join', ['code' => $made[$who]['code']])['status'];
}
// a parent with a class, and one without
$p = $s->person('mpar', 'parent', ['hd' => null, 'email_domain' => 'mail.example', 'email' => 'mpar@mail.example']);
$made['parent_class'] = $p->call('POST', '/teacher/classes', ['name' => 'Kitchen', 'grade' => 1])['status'];
$s->person('mpar2', 'parent', ['hd' => null, 'email_domain' => 'mail.example', 'email' => 'mpar2@mail.example']);
echo json_encode($made, JSON_PRETTY_PRINT), "\n";
file_put_contents(getenv('SD_OUT') ?: 'php://stderr', json_encode($made));
// keep it all: out of reach of the helper's cleaning
$s->run("UPDATE users SET google_sub = REPLACE(google_sub, 'seed-tc-', 'seed-kp-') WHERE google_sub LIKE 'seed-tc-%'");
finish();
