<?php
/* G. Only for a tree where this branch is merged with the owner-server branch (worktree-agent-aaa30762138d64a95), which adds staff
   endings that approve teachers at once ("staff_approved", table domain_rule_approves). Does a child link still refuse them? */
declare(strict_types=1);
require __DIR__ . '/common.php';

$has = $s->admin->query("SHOW TABLES LIKE 'domain_rule_approves'")->fetchAll();
if (!$has) {
    exit("this tree has no domain_rule_approves: run it on the merged tree\n");
}
$t = $s->person('t1', 'teacher');
['at' => $at, 'code' => $code] = picture_class($t, ['login_mode' => 'both']);
$cards = pasted($t, $at, "Maya Rowe\nLeo Kim");
$mid = $cards['Maya R.']['id'];
$m = new Pad();
$m->signIn($code, 'Maya R.', $cards['Maya R.']['pictures']);
$approving = function (string $domain) use ($s, $rule): void {
    $rule($domain, 'staff');
    $s->run("INSERT INTO domain_rule_approves (rule_id, created_at) SELECT id, UTC_TIMESTAMP() FROM domain_rules WHERE domain = ? AND note = 'rev-test'", [$domain]);
};
register_shutdown_function(fn () => $s->admin->exec("DELETE a FROM domain_rule_approves a JOIN domain_rules r ON r.id = a.rule_id WHERE r.note = 'rev-test'"));

$approving('autostaff.example');
$clean();
$r = $ask($m, $person('auto1', 'Ann', 'Lee', 'autostaff.example'));
note('an address of an ending that approves teachers at once asks to be a child\'s', [$r['status'], $r['json']['error']['code'] ?? null]);
finding($r['status'] === 202, 'a staff identity of an "approve at once" ending can be tied to a child');
$m->call('DELETE', '/me/google-link', []);

$clean();
$who = $person('auto2', 'Ann', 'Lee', 'turns.example');
$ask($m, $who);
$approving('turns.example');
$req = $link($mid)['public_id'];
$r = $t->call('POST', "$at/students/$mid/google-link/$req/approve", []);
note('the ending became "approve at once" while the request waited; then the yes', [$r['status'], $r['json']['error']['code'] ?? null, 'linked' => $at_($mid)['google_sub'] !== null]);
finding($r['status'] === 200, 'a staff identity was tied to a child at the yes');

// A district rule for staff, students one name below it: the merged rules let those be students. What does the link call them?
$rule('district.example', 'staff');
$clean();
$r = $ask($m, $person('auto3', 'Maya', 'Rowe', 'district.example', '4411@student.district.example'));
note('student.district.example under a staff rule for district.example', [$r['status'], $link($mid)['google_account'] ?? null]);
$m->call('DELETE', '/me/google-link', []);
// The merged tree calls any name with "student" in it a student ending; this branch's label still wants the whole word.
$clean();
$r = $ask($m, $person('auto4', 'Maya', 'Rowe', 'ourstudents.example'));
note('"ourstudents.example": sign-in in the merged tree treats it as a student ending; the label on the teacher\'s page says', $link($mid)['google_account'] ?? null);
$m->call('DELETE', '/me/google-link', []);
echo "\ndone\n";
