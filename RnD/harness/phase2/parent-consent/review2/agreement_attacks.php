<?php
/* PLAT-80 security review 2 (head 64fda77), adapted from review 1: the per-child agreement step (b1bd7ff), with the switch "parents can be approved" on.
   Usage: SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<name> php agreement_attacks.php      (needs dev.py up + seed for <name>)
   "ok"/"FAIL" = what a safe system must do; "note" = a fact that was looked at and written down. Made-up names only. */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
require "$clone/server/tests/roster/helpers.php";
require_once "$clone/server/bin/data/load.php";

use SnowDay\Bin\{ChildData, Deletions, Nightly};
use SnowDay\Core\{Db, PrivateConfig};

function note(string $what, mixed $got = null): void
{
    echo 'note  ' . $what . ($got === null ? '' : '   ' . json_encode($got)) . "\n";
}

$s = roster_school(2);
$folder = sys_get_temp_dir() . '/sd-rev-agree-' . bin2hex(random_bytes(4));
mkdir($folder, 0700);
file_put_contents("$folder/config.php", '<?php return ' . var_export(['home_classes' => true] + (require $s->config), true) . ';');
putenv("SNOWDAY_CONFIG=$folder/config.php");
$last = (int) $s->row('SELECT COALESCE(MAX(id), 0) AS n FROM parent_agreements')['n'];
register_shutdown_function(function () use ($s, $folder, $last): void {
    $s->run("DELETE FROM parent_agreements WHERE id > $last");
    exec('rm -rf ' . escapeshellarg($folder));
});
$db = new Db(PrivateConfig::load("$clone/server", ''));
$s->flag('parent_approval', 'on');
$tick = ['version' => 2, 'guardian' => true];
$in = fn (string $who): Pad => as_pad($s->signIn("seed-tc-$who"));
$class = function (Pad $p, string $name, array $more = []): array {
    $c = $p->call('POST', '/teacher/classes', $more + ['name' => $name, 'grade' => 1, 'login_mode' => 'both'])['json'];
    return $c + ['at' => "/teacher/classes/{$c['id']}"];
};
$add = function (Pad $p, array $c, string $names, ?array $lines) use ($tick): array {
    $n = count($p->call('GET', "$c[at]/students")['json']['students'] ?? []);
    return $p->call('POST', "$c[at]/roster/paste", ['names' => $names, 'students' => $n] + ($lines === null ? [] : ['agreement' => $tick + ['lines' => $lines]]));
};
$list = fn (Pad $p, array $c): array => $p->call('GET', "$c[at]/agreements")['json'];
$rows = fn (int $child): array => $s->admin->query("SELECT parent_no, child_no, policy_version, withdrawn_at IS NOT NULL AS back, keep_until FROM parent_agreements WHERE child_no = $child ORDER BY id")->fetchAll();
$idOf = fn (string $public): int => (int) ($s->row('SELECT id FROM users WHERE public_id = ?', [$public])['id'] ?? 0);
$pub = fn (string $name): string => (string) $s->user($name)['public_id'];
$move = fn (Pad $b, string $code): array => isset(($r = $b->call('POST', '/me/class/join', ['code' => $code]))['json']['error']['fields']['token'])
    ? $b->call('POST', '/me/class/join', ['code' => $code, 'confirm_move' => $r['json']['error']['fields']['token']]) : $r;
$answer = fn (int $child, array $c, string $x) => $s->run("INSERT INTO answer_events (user_id, eid, occurred_at, local_day, class_id, skill_key, subject, question_grade, correct_first, game_id, received_at)
    SELECT ?, UNHEX(MD5(?)), UTC_TIMESTAMP(), UTC_DATE(), ?, MIN(skill_key), 'math', 3, 1, 'sled', UTC_TIMESTAMP() FROM skills", [$child, $x, $s->idOf($c)]);

$s->person('pat', 'parent', ['display_name' => 'Pat H.']);
$pat = $in('pat');
$den = $class($pat, 'Den Room');
$s->person('quin', 'parent', ['display_name' => 'Quin J.']);
$quin = $in('quin');
$nest = $class($quin, 'Nest Room');
$s->person('tess', 'teacher', ['display_name' => 'Tess T.']);
$tess = $in('tess');
$pine = $class($tess, 'Pine Room');

echo "== A. is the step closed on the server while the privacy page has no \"home-class\" part?\n";
$page = (string) file_get_contents("$clone/legal/privacy.html");
note('legal/privacy.html has id="home-class"', str_contains($page, 'id="home-class"'));
note('GET agreements for the parent\'s own class', array_diff_key($list($pat, $den), ['students' => 0, 'withdrawn' => 0]));
$s->person('ann', 'student', ['display_name' => 'Ann B.']);
$ann = $in('ann');
same([202, 'waiting'], said($ann->call('POST', '/me/class/join', ['code' => $den['code']])), 'a child types the parent\'s code and waits');
$annAt = "$den[at]/students/{$pub('ann')}";
$r = $pat->call('POST', "$annAt/agreement", $tick);
note('POST agreement straight to the server, version 2', [$r['status'], $r['json']]);
$r = $pat->call('POST', "$annAt/admit", []);
note('  then admit', [$r['status'], $r['json']['student']['status'] ?? $r['json']['error']['code'] ?? null]);
$r = $add($pat, $den, 'Ivy Fox', [1]);
note('  and a pasted name with a tick', [$r['status'], $r['json']['students'][0]['display_name'] ?? $r['json']['error']['code'] ?? null]);

echo "== B. whose agreement counts; forged ids; replays\n";
$s->person('bo', 'student', ['display_name' => 'Bo C.']);
$bo = $in('bo');
$bo->call('POST', '/me/class/join', ['code' => $nest['code']]);            // waits in the OTHER parent's class
$boAt = fn (array $c) => "$c[at]/students/{$pub('bo')}";
same(404, $pat->call('POST', $boAt($den) . '/agreement', $tick)['status'], 'a parent cannot agree for a child who waits in another parent\'s class (through their own class)');
same(404, $pat->call('POST', $boAt($nest) . '/agreement', $tick)['status'], 'nor through that class');
// an agreement by parent A must not open parent B's class
$s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, agreed_at) VALUES (?, ?, 2, UTC_TIMESTAMP())', [$s->user('pat')['id'], $s->user('bo')['id']]);
same([409, 'agreement_needed'], said($quin->call('POST', $boAt($nest) . '/admit', [])), 'another parent\'s agreement does not let the child into this parent\'s class');
// old version, withdrawn, and dated rows count for nothing
foreach (['a version 1 row (the pilot page)' => 'policy_version = 1', 'a row taken back' => 'withdrawn_at = UTC_TIMESTAMP()', 'a row with its last day set' => "keep_until = '2030-01-01'"] as $what => $set) {
    $s->run("INSERT INTO parent_agreements (parent_no, child_no, policy_version, agreed_at) VALUES (?, ?, 2, UTC_TIMESTAMP())", [$s->user('quin')['id'], $s->user('bo')['id']]);
    $s->run("UPDATE parent_agreements SET $set WHERE parent_no = ? AND child_no = ?", [$s->user('quin')['id'], $s->user('bo')['id']]);
    same([409, 'agreement_needed'], said($quin->call('POST', $boAt($nest) . '/admit', [])), "$what does not count");
    $s->run('DELETE FROM parent_agreements WHERE parent_no = ? AND child_no = ?', [$s->user('quin')['id'], $s->user('bo')['id']]);
}
// body tricks
foreach (['guardian 1' => ['version' => 1, 'guardian' => 1], 'version 1.0' => ['version' => 1.0, 'guardian' => true], 'version true' => ['version' => true, 'guardian' => true], 'a parent id in the body' => $tick + ['parent_no' => 1], 'a list' => [$tick]] as $what => $body) {
    $r = $quin->call('POST', $boAt($nest) . '/agreement', $body);
    ok(in_array($r["status"], [400, 422], true) || ($what === "version 1.0" && in_array($r["status"], [200, 409], true)), "body with $what", said($r));
    $s->run('DELETE FROM parent_agreements WHERE parent_no = ? AND child_no = ?', [$s->user('quin')['id'], $s->user('bo')['id']]);
}
// a pending (waiting) parent account, a revoked one, and one turned into a student
foreach (['pending', 'revoked'] as $state) {
    $s->run("UPDATE users SET approval = ? WHERE google_sub = 'seed-tc-quin'", [$state]);
    $q = $in('quin');
    $got = [$q->call('GET', "$nest[at]/agreements")['status'], $q->call('POST', $boAt($nest) . '/agreement', $tick)['status'], $q->call('GET', "$nest[at]/students")['status']];
    same([403, 403, 403], $got, "a parent whose approval is \"$state\" reads and agrees nothing");
    $r = (new Pad())->call('POST', '/me/class/look', ['code' => $nest['code']]);
    $s->person("z$state", 'student', ['display_name' => 'Zoe Z.']);
    same([404, 'code_not_found'], said($in("z$state")->call('POST', '/me/class/join', ['code' => $nest['code']])), '  and their code works for nobody');
}
$s->run("UPDATE users SET approval = 'approved' WHERE google_sub = 'seed-tc-quin'");
$quin = $in('quin');

echo "== C. taking back: what goes, what stays, whose\n";
// C1 a neighbour's child who typed the code, was agreed for and let in, and had things of their own before
$s->person('cy', 'student', ['display_name' => 'Cy D.', 'needs_code' => 0, 'self_grade' => 3]);
$cy = $in('cy');
$cyId = (int) $s->user('cy')['id'];
$s->run('INSERT INTO wallets (user_id, balance, lifetime_earned, updated_at) VALUES (?, 40, 40, UTC_TIMESTAMP())', [$cyId]);
$cy->call('POST', '/me/class/join', ['code' => $den['code']]);
$cyAt = "$den[at]/students/{$pub('cy')}";
$pat->call('POST', "$cyAt/agreement", $tick);
$pat->call('POST', "$cyAt/admit", []);
$r = $pat->call('DELETE', "$cyAt/agreement", ['confirm' => 'Cy D.']);
note('C1 a child with a Google account and coins of their own from before, let into the family class; the parent takes back', $r['json']);
note('   the account afterwards', $s->row('SELECT id, status FROM users WHERE id = ?', [$cyId]) ?: 'gone, with the coins from before');
note('   what is left of the record', $rows($cyId));

// C2 only ever asked: nothing may be deleted
$s->person('di', 'student', ['display_name' => 'Di E.', 'needs_code' => 0, 'self_grade' => 2]);
$di = $in('di');
$diId = (int) $s->user('di')['id'];
$di->call('POST', '/me/class/join', ['code' => $den['code']]);
$diAt = "$den[at]/students/{$pub('di')}";
$pat->call('POST', "$diAt/agreement", $tick);
$r = $pat->call('DELETE', "$diAt/agreement", ['confirm' => 'Di E.']);
same(['withdrawn' => true, 'deleted' => 'nothing', 'finished' => true], $r['json'], 'C2 agreed for a child who only asked, then taken back: nothing is deleted');
note('   the child\'s account and session', [$s->row('SELECT status FROM users WHERE id = ?', [$diId])['status'] ?? 'gone', $di->call('GET', '/me')['status']]);

// C3 the agreement with no row in any class of the parent: can it be seen, can it be taken back?
$s->person('eve', 'student', ['display_name' => 'Eve F.']);
$eve = $in('eve');
$eveId = (int) $s->user('eve')['id'];
$eve->call('POST', '/me/class/join', ['code' => $den['code']]);
$eveAt = "$den[at]/students/{$pub('eve')}";
$pat->call('POST', "$eveAt/agreement", $tick);
same([200, 'joined'], said($eve->call('POST', '/me/class/join', ['code' => $pine['code']])), 'C3 agreed for while waiting; the child joins a school class instead');
$seen = in_array('Eve F.', array_column($list($pat, $den)['students'], 'display_name'), true);
$r = $pat->call('DELETE', "$eveAt/agreement", ['confirm' => 'Eve F.']);
note('   the agreement still counts in the table', $rows($eveId));
note('   the parent sees it in the list / can take it back', [$seen, $r['status'], $r['json']['error']['code'] ?? $r['json']]);

// C4 the boundary of "only this class's data": a child who was at school first, then at home
$s->person('fay', 'student', ['display_name' => 'Fay G.']);
$fay = $in('fay');
$fayId = (int) $s->user('fay')['id'];
$fay->call('POST', '/me/class/join', ['code' => $pine['code']]);
$answer($fayId, $pine, 'fay-school');
$s->run('UPDATE wallets SET balance = 10, lifetime_earned = 10 WHERE user_id = ?', [$fayId]);
$tess->call('POST', "$pine[at]/students/{$pub('fay')}/remove", []);
$fay = $in('fay');
$fay->call('POST', '/me/class/join', ['code' => $den['code']]);
$fayAt = "$den[at]/students/{$pub('fay')}";
$pat->call('POST', "$fayAt/agreement", $tick);
$pat->call('POST', "$fayAt/admit", []);
$fay = $in('fay');
$answer($fayId, $den, 'fay-home');
$s->run('UPDATE wallets SET balance = 90, lifetime_earned = 90 WHERE user_id = ?', [$fayId]);          // 80 coins earned at home
$pat->call('PATCH', $fayAt, ['display_name' => 'Fay Home']);
$pat->call('PATCH', "$fayAt/settings", ['settings' => ['q_grade_math' => 1]]);
$tables = array_column($s->admin->query("SELECT DISTINCT a.table_name AS t FROM information_schema.columns a JOIN information_schema.columns b ON b.table_schema = a.table_schema AND b.table_name = a.table_name
    WHERE a.table_schema = DATABASE() AND a.column_name = 'user_id' AND b.column_name = 'class_id' ORDER BY 1")->fetchAll(), 't');
note('C4 tables with user_id and class_id', $tables);
$count = fn (): array => array_filter(array_combine($tables, array_map(fn ($t) => (int) $s->row("SELECT COUNT(*) AS n FROM `$t` WHERE user_id = ? AND class_id = ?", [$fayId, $s->idOf($den)])['n'], $tables)));
$perUser = function () use ($s, $fayId): array {
    $out = [];
    foreach ($s->admin->query("SELECT table_name AS t, column_name AS c FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND referenced_table_name = 'users'")->fetchAll() as $k) {
        $n = (int) $s->row("SELECT COUNT(*) AS n FROM `{$k['t']}` WHERE `{$k['c']}` = ?", [$fayId])['n'];
        if ($n) {
            $out["{$k['t']}.{$k['c']}"] = $n;
        }
    }
    return $out;
};
note('   rows of the family class about the child before', $count());
$before = $perUser();
$r = $pat->call('DELETE', "$fayAt/agreement", ['confirm' => 'Fay Home']);
same(['withdrawn' => true, 'deleted' => 'class', 'finished' => true], $r['json'], '   taken back: "class"');
same([], $count(), '   no row of the family class about the child is left');
same(1, (int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ? AND class_id = ?', [$fayId, $s->idOf($pine)])['n'], '   the school\'s answer stays');
note('   what the account still holds that came from the time at home', $s->row('SELECT u.display_name, u.name_source, u.self_grade, u.frozen_q_math, u.needs_code, u.status, w.balance FROM users u LEFT JOIN wallets w ON w.user_id = u.id WHERE u.id = ?', [$fayId]));
note('   rows by table, before -> after', [$before, $perUser()]);
note('   audit lines about the child in the family class that keep details', $s->admin->query("SELECT action, details FROM audit_log WHERE class_id = {$s->idOf($den)} AND target_type = 'user' AND target_id = $fayId AND details IS NOT NULL")->fetchAll());
same(401, $fay->call('GET', '/me')['status'], '   signed out at once');
$fay = $in('fay');
$r = $fay->call('POST', '/sync', ['v' => 1]);
note('   after the take-back the child signs in again with Google: GET /me, POST /sync', [$fay->call('GET', '/me')['status'], $r['status'], $r['json']['error']['code'] ?? 'accepted']);
note('   is it noted outside the database (deletions.log), so that a restored backup can be cleaned again?', is_file("$folder/deletions.log") ? trim((string) file_get_contents("$folder/deletions.log")) : 'no file: nothing noted');

// C5 the teacher's-class child is never deleted by a parent: at school now, at home before
$s->person('gus', 'student', ['display_name' => 'Gus H.']);
$gus = $in('gus');
$gusId = (int) $s->user('gus')['id'];
$gus->call('POST', '/me/class/join', ['code' => $den['code']]);
$gusAt = "$den[at]/students/{$pub('gus')}";
$pat->call('POST', "$gusAt/agreement", $tick);
$pat->call('POST', "$gusAt/admit", []);
$answer($gusId, $den, 'gus-home');
$move($gus, $pine['code']);
$answer($gusId, $pine, 'gus-school');
$r = $pat->call('DELETE', "$gusAt/agreement", ['confirm' => 'Gus H.']);
same([['withdrawn' => true, 'deleted' => 'class', 'finished' => true], 200, 'active', 1, 0], [$r['json'], $gus->call('GET', '/me')['status'], $s->enrollment($pine, 'gus')['status'], (int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ? AND class_id = ?', [$gusId, $s->idOf($pine)])['n'],
    (int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ? AND class_id = ?', [$gusId, $s->idOf($den)])['n']], 'C5 a child at school now: only the family class\'s rows go, the session and the school class stay');

// C6 a teacher made a parent by the owner (or a parent account used as a teacher's): can school children be deleted?
$s->person('hal', 'student', ['display_name' => 'Hal I.']);
$hal = $in('hal');
$halId = (int) $s->user('hal')['id'];
$hal->call('POST', '/me/class/join', ['code' => $pine['code']]);
$answer($halId, $pine, 'hal-school');
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-tess'");
$tp = $in('tess');
$halAt = "$pine[at]/students/{$pub('hal')}";
$a = $tp->call('POST', "$halAt/agreement", $tick);
$r = $tp->call('DELETE', "$halAt/agreement", ['confirm' => 'Hal I.']);
note('C6 teacher turned parent agrees for a school child and takes it back', [$a['status'], $r['json'], 'account' => $s->row('SELECT status FROM users WHERE id = ?', [$halId]) ?: 'DELETED']);
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-tess'");
$tess = $in('tess');

// C7 a parent turned teacher keeps the power to delete
$r = $add($pat, $den, 'Joy Fox', [1]);
$joy = $r['json']['students'][0]['id'] ?? '';
$joyId = $idOf($joy);
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-pat'");
$pt = $in('pat');
$r = $pt->call('DELETE', "$den[at]/students/$joy/agreement", ['confirm' => 'Joy F.']);
note('C7 a parent who is a teacher now takes back an agreement given as a parent', [$r['status'], $r['json'], 'account' => $s->row('SELECT status FROM users WHERE id = ?', [$joyId]) ?: 'deleted']);
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-pat'");
$pat = $in('pat');

// C8 the confirmation, and other people's classes in the address
$r = $add($pat, $den, 'Kai Fox', [1]);
$kai = $r['json']['students'][0]['id'] ?? '';
same([404, 404, 422], [$quin->call('DELETE', "$nest[at]/students/$kai/agreement", ['confirm' => 'Kai F.'])['status'], $quin->call('DELETE', "$den[at]/students/$kai/agreement", ['confirm' => 'Kai F.'])['status'],
    $pat->call('DELETE', "$den[at]/students/$kai/agreement", ['confirm' => 'kai f.'])['status']], 'C8 another parent cannot take back; the name must match exactly');

echo "== D. sessions and the picture pad of a child without an agreement\n";
$s->run('DELETE FROM parent_agreements WHERE child_no = ?', [$idOf($kai)]);       // as if the oldest version that counts had been raised
$cards = $s->row('SELECT pin_pictures FROM roster_credentials WHERE user_id = ?', [$idOf($kai)]);
$p = new Pad();
note('a child in the family class whose agreement is gone: on the pad / cards / live / roster', [isset($p->names($den['code'])['Kai F.']), isset(cards($pat, $den['at'])['Kai F.']),
    count(array_filter($pat->call('GET', "$den[at]/live")['json']['students'], fn ($x) => $x['id'] === $kai)), count(array_filter($pat->call('GET', "$den[at]/students")['json']['students'], fn ($x) => $x['id'] === $kai))]);
$r = $pat->call('GET', "$den[at]/students/$kai/settings");
note('  the parent can still read and change that child\'s settings and name', [$r['status'], $pat->call('PATCH', "$den[at]/students/$kai", ['display_name' => 'Kai New'])['status']]);

echo "== E. the nightly step\n";
Deletions::$folder = $folder;
$night = fn (int $t, bool $dry = false): array => (new Nightly(PrivateConfig::load("$clone/server", ''), $db, $t, $dry, 60))->agreements();
$s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, agreed_at) VALUES (?, 4000000002, 2, UTC_TIMESTAMP())', [$s->user('pat')['id']]);
$r = $night(time());
note('one night', $r);
note('  a row whose child is gone', $rows(4000000002));
// a parent who is deleted: do their agreements go on counting under the number?
$n = (int) $s->row('SELECT COUNT(*) AS n FROM parent_agreements a WHERE a.withdrawn_at IS NULL AND a.keep_until IS NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = a.parent_no)')['n'];
$s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, agreed_at) VALUES (4000000003, ?, 2, UTC_TIMESTAMP())', [$idOf($kai)]);
$night(time());
note('  an agreement whose PARENT account is gone, child still there, after a night', $s->row('SELECT withdrawn_at, keep_until FROM parent_agreements WHERE parent_no = 4000000003'));
$s->run('DELETE FROM parent_agreements WHERE parent_no = 4000000003 OR child_no = 4000000002');
finish();
