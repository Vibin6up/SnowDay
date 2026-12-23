<?php
declare(strict_types=1);

use SnowDay\Auth\{Me, Roster, RosterTeacher, SignIn, TestSignIn};
use SnowDay\Core\Route;

return [
    new Route('POST', '/auth/nonce', 'none', [SignIn::class, 'nonce'], maxBody: 1024),
    new Route('POST', '/auth/google', 'none', [SignIn::class, 'google'], maxBody: 16384),
    new Route('POST', '/auth/role', 'pre', [SignIn::class, 'role'], maxBody: 1024),
    new Route('POST', '/auth/cancel', 'pre', [SignIn::class, 'cancel'], maxBody: 1024),
    new Route('POST', '/auth/logout', 'any', [SignIn::class, 'logout'], maxBody: 1024),
    new Route('POST', '/auth/logout-all', 'any', [SignIn::class, 'logoutAll'], maxBody: 1024),
    new Route('GET', '/me', 'any', [Me::class, 'get']),
    // Picture login (P-07).
    new Route('POST', '/auth/roster/names', 'none', [Roster::class, 'names'], maxBody: 1024),
    new Route('POST', '/auth/roster/sign-in', 'none', [Roster::class, 'signIn'], maxBody: 1024),
    new Route('GET', '/teacher/classes/{cid}/roster', 'class', [RosterTeacher::class, 'status']),
    new Route('POST', '/teacher/classes/{cid}/roster/paste', 'class:edit', [RosterTeacher::class, 'paste'], maxBody: 65536),
    new Route('GET', '/teacher/classes/{cid}/roster/cards', 'class:edit', [RosterTeacher::class, 'cards']),
    new Route('POST', '/teacher/classes/{cid}/students/{sid}/roster/reset', 'class:edit', [RosterTeacher::class, 'reset'], maxBody: 1024),
    new Route('POST', '/teacher/classes/{cid}/roster/reset-all', 'class:edit', [RosterTeacher::class, 'resetAll'], maxBody: 1024),
    new Route('POST', '/teacher/classes/{cid}/roster/unlock-all', 'class:edit', [RosterTeacher::class, 'unlockAll'], maxBody: 1024),
    new Route('POST', '/teacher/classes/{cid}/roster/{sid}/unlock', 'class:edit', [RosterTeacher::class, 'unlock'], maxBody: 1024),
    new Route('DELETE', '/teacher/classes/{cid}/students/{sid}/roster', 'class:edit', [RosterTeacher::class, 'remove'], maxBody: 1024),
    ...TestSignIn::routes(),                 // POST /auth/test, on a developer's computer only
];
