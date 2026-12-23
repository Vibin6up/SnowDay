<?php
/* F. How long the owner's new reads take with the accounts of f_explain.sql in the database (run that first). */
declare(strict_types=1);
require __DIR__ . '/boot.php';
$o = new Office(1);
$owner = $o->signIn('seed-owner');
for ($i = 1; $i <= 30; $i++) {
    plant($o, "s$i.example", $i % 2 ? 'student' : 'staff', null, $i % 2 === 0);
}
note('accounts / audit lines', [(int) $o->row('SELECT COUNT(*) n FROM users')['n'], (int) $o->row('SELECT COUNT(*) n FROM audit_log')['n']]);
foreach (['/owner/summary', '/owner/domain-rules', '/owner/teacher-codes/refused', '/owner/auto-joined', '/owner/flags'] as $path) {
    $t = microtime(true);
    $r = $owner->call('GET', $path);
    note("GET $path", [$r['status'], round((microtime(true) - $t) * 1000) . ' ms', strlen($r['text']) . ' bytes']);
}
// A first sign-in at a staff ending, with all that in the tables.
$t = microtime(true);
$got = says($o, 'f-new', 'teacher', 'new.teacher@s2.example', 's2.example');
note('first sign-in + answer at a staff ending', [$got, round((microtime(true) - $t) * 1000) . ' ms']);
$t = microtime(true);
$r = $owner->call('POST', '/owner/domain-rules', ['domain' => 's33.example', 'outcome' => 'student']);
note('POST a student ending 160 students and 15 adults use', [$r['status'], $r['json']['error']['fields'] ?? null, round((microtime(true) - $t) * 1000) . ' ms']);
