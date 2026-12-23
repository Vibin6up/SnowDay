<?php
declare(strict_types=1);

use SnowDay\Classes\{AgreementCalls, ClassCalls, JoinCalls, RosterCalls};
use SnowDay\Core\Route;

$class = '/teacher/classes/{cid}';
$student = "$class/students/{sid}";

return [
    // The player's own calls. Joining is open to "any" because a child who tapped "teacher" turns back into a student here.
    new Route('POST', '/me/class/join', 'any', [JoinCalls::class, 'join'], maxBody: 1024),
    new Route('POST', '/me/class/look', 'any', [JoinCalls::class, 'look'], maxBody: 1024),
    new Route('PATCH', '/me', 'student', [JoinCalls::class, 'pickGrade'], maxBody: 1024),

    new Route('GET', '/teacher/classes', 'staff', [ClassCalls::class, 'list']),
    new Route('POST', '/teacher/classes', 'staff+', [ClassCalls::class, 'create'], maxBody: 4096),
    new Route('GET', $class, 'class', [ClassCalls::class, 'get']),
    new Route('PATCH', $class, 'class:edit', [ClassCalls::class, 'change'], maxBody: 4096),
    new Route('POST', "$class/regenerate-code", 'class:edit', [ClassCalls::class, 'newCode'], maxBody: 1024),
    new Route('POST', "$class/archive", 'class:owner', [ClassCalls::class, 'archive'], maxBody: 1024),
    new Route('POST', "$class/restore", 'class:owner', [ClassCalls::class, 'restore'], maxBody: 1024),
    new Route('DELETE', $class, 'class:owner', [ClassCalls::class, 'delete'], maxBody: 1024),

    new Route('GET', "$class/students", 'class', [RosterCalls::class, 'list']),
    new Route('PATCH', $student, 'class:edit', [RosterCalls::class, 'change'], maxBody: 1024),
    new Route('POST', "$student/admit", 'class:edit', [RosterCalls::class, 'admit'], maxBody: 1024, beforeAgreement: true),
    new Route('POST', "$student/remove", 'class:edit', [RosterCalls::class, 'remove'], maxBody: 1024, beforeAgreement: true),
    new Route('POST', "$student/move", 'class:edit', [RosterCalls::class, 'move'], maxBody: 1024),

    // A class at home (PLAT-80). Only its owner, the parent, agrees and takes back; a helper may look.
    new Route('GET', "$class/agreements", 'class', [AgreementCalls::class, 'list']),
    new Route('POST', "$student/agreement", 'class:owner', [AgreementCalls::class, 'give'], maxBody: 1024, beforeAgreement: true),
    new Route('DELETE', "$student/agreement", 'class:owner', [AgreementCalls::class, 'withdraw'], maxBody: 1024, beforeAgreement: true),
];
