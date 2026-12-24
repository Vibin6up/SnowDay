<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\Owner\{AccountCalls, Approval, DomainRules, HealthCard, Presets, SchoolBook, Summary, Switches, TeacherCodes, Waiting, WaitingTeachers};

// "owner" looks, "owner!" changes: that one also needs a sign-in from the last 10 minutes.
$account = 'any account is the owner\'s to use; AccountCalls::lock() refuses the owner\'s own';
$row = 'the row is looked up by its number, and every one is the owner\'s to use';

return [
    // The waiting adult's own two calls.
    new Route('GET', '/teacher/approval', 'staff', [Approval::class, 'status']),
    new Route('POST', '/teacher/redeem-code', 'staff', [Approval::class, 'redeem'], maxBody: 1024),

    new Route('GET', '/owner/summary', 'owner', [Summary::class, 'get']),
    new Route('GET', '/owner/health', 'owner', [HealthCard::class, 'get']),
    new Route('GET', '/owner/auto-joined', 'owner', [AccountCalls::class, 'autoJoined']),
    new Route('GET', '/owner/pending', 'owner', [Waiting::class, 'list']),
    new Route('POST', '/owner/pending/{uid}/approve', 'owner!', [Waiting::class, 'approve'], $account, maxBody: 1024),
    new Route('POST', '/owner/pending/{uid}/deny', 'owner!', [Waiting::class, 'deny'], $account, maxBody: 1024),

    // POST although it only looks: a name or an address in a web address would end up in the host's access log.
    new Route('POST', '/owner/users/find', 'owner', [AccountCalls::class, 'find'], maxBody: 2048),
    new Route('GET', '/owner/users/{uid}', 'owner', [AccountCalls::class, 'get'], $account),
    new Route('PATCH', '/owner/users/{uid}', 'owner!', [AccountCalls::class, 'change'], $account, maxBody: 1024),
    new Route('POST', '/owner/users/{uid}/logout-all', 'owner!', [AccountCalls::class, 'logoutAll'], $account, maxBody: 1024),

    new Route('GET', '/owner/teacher-codes', 'owner', [TeacherCodes::class, 'list']),
    new Route('POST', '/owner/teacher-codes', 'owner!', [TeacherCodes::class, 'create'], maxBody: 2048),
    new Route('GET', '/owner/teacher-codes/refused', 'owner', [TeacherCodes::class, 'refused']),      // before the next: the first that fits counts
    new Route('GET', '/owner/teacher-codes/{code}', 'owner', [TeacherCodes::class, 'get'], $row),
    new Route('POST', '/owner/teacher-codes/{code}/revoke', 'owner!', [TeacherCodes::class, 'revoke'], $row, maxBody: 1024),

    new Route('GET', '/owner/preassignments', 'owner', [Presets::class, 'list']),
    new Route('POST', '/owner/preassignments', 'owner!', [Presets::class, 'create'], maxBody: 2048),
    new Route('DELETE', '/owner/preassignments/{preset}', 'owner!', [Presets::class, 'delete'], $row, maxBody: 1024),

    new Route('GET', '/owner/schools', 'owner', [SchoolBook::class, 'list']),
    new Route('POST', '/owner/schools', 'owner!', [SchoolBook::class, 'create'], maxBody: 1024),
    new Route('PATCH', '/owner/schools/{school}', 'owner!', [SchoolBook::class, 'rename'], $row, maxBody: 1024),
    new Route('DELETE', '/owner/schools/{school}', 'owner!', [SchoolBook::class, 'delete'], $row, maxBody: 1024),

    new Route('GET', '/owner/domain-rules', 'owner', [DomainRules::class, 'list']),
    new Route('POST', '/owner/domain-rules', 'owner!', [DomainRules::class, 'create'], maxBody: 2048),
    new Route('PATCH', '/owner/domain-rules/{rule}', 'owner!', [DomainRules::class, 'change'], $row, maxBody: 2048),
    new Route('GET', '/owner/domain-rules/{rule}/waiting-teachers', 'owner', [WaitingTeachers::class, 'list'], $row),
    new Route('POST', '/owner/domain-rules/{rule}/waiting-teachers/approve', 'owner!', [WaitingTeachers::class, 'approve'], $row, maxBody: 8192),
    new Route('DELETE', '/owner/domain-rules/{rule}', 'owner!', [DomainRules::class, 'delete'], $row, maxBody: 1024),

    new Route('GET', '/owner/flags', 'owner', [Switches::class, 'get']),
    new Route('PUT', '/owner/flags', 'owner!', [Switches::class, 'put'], maxBody: 1024),
];
