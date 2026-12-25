<?php
declare(strict_types=1);

use SnowDay\Auth\{Badges, EmptyPlayer, GoogleLink, GoogleLinkTeacher, Me, Roster, RosterTeacher, SameChild, SignIn, TestSignIn};
use SnowDay\Core\Route;

$child = '/teacher/classes/{cid}/students/{sid}';
$request = 'the request is looked up by its id and the child of the address together';
$any = 'the owner may decide about every child; only students are found';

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
    new Route('POST', '/teacher/classes/{cid}/roster/give-all', 'class:edit', [RosterTeacher::class, 'giveAll'], maxBody: 1024),
    new Route('POST', '/teacher/classes/{cid}/roster/unlock-all', 'class:edit', [RosterTeacher::class, 'unlockAll'], maxBody: 1024),
    new Route('POST', '/teacher/classes/{cid}/roster/{sid}/unlock', 'class:edit', [RosterTeacher::class, 'unlock'], maxBody: 1024),
    new Route('PUT', '/teacher/classes/{cid}/roster/{sid}/badge', 'class:edit', [Badges::class, 'pick'], maxBody: 1024),
    new Route('DELETE', '/teacher/classes/{cid}/students/{sid}/roster', 'class:edit', [RosterTeacher::class, 'remove'], maxBody: 1024, beforeAgreement: true),
    // Adding Google to a picture child (D89). Nothing is tied to the child before a teacher's yes.
    new Route('GET', '/me/google-link', 'student', [GoogleLink::class, 'mine']),
    new Route('POST', '/me/google-link', 'student', [GoogleLink::class, 'ask'], maxBody: 16384),
    new Route('DELETE', '/me/google-link', 'student', [GoogleLink::class, 'cancel'], maxBody: 1024),
    new Route('GET', '/teacher/classes/{cid}/google-links', 'class', [GoogleLinkTeacher::class, 'list']),
    new Route('POST', "$child/google-link", 'class:edit', [GoogleLink::class, 'askFor'], maxBody: 16384),
    new Route('POST', "$child/google-link/{request}/approve", 'class:edit', [GoogleLinkTeacher::class, 'approve'], $request, maxBody: 1024),
    new Route('POST', "$child/google-link/{request}/refuse", 'class:edit', [GoogleLinkTeacher::class, 'refuse'], $request, maxBody: 1024),
    new Route('DELETE', "$child/google-link", 'class:edit', [GoogleLinkTeacher::class, 'undo'], maxBody: 1024),
    // "This is the same child": a card and a Google account that became two students of one class.
    new Route('POST', "$child/same-child", 'class:edit', [SameChild::class, 'merge'], maxBody: 1024),
    new Route('POST', '/owner/users/{uid}/take-apart', 'owner!', [SameChild::class, 'takeApart'], $any, maxBody: 1024),
    new Route('GET', '/owner/google-links', 'owner', [GoogleLinkTeacher::class, 'ownerList']),
    new Route('POST', '/owner/google-links/{request}/approve', 'owner!', [GoogleLinkTeacher::class, 'ownerApprove'], $any, maxBody: 1024),
    new Route('POST', '/owner/google-links/{request}/refuse', 'owner!', [GoogleLinkTeacher::class, 'ownerRefuse'], $any, maxBody: 1024),
    new Route('DELETE', '/owner/google-links/{uid}', 'owner!', [GoogleLinkTeacher::class, 'ownerUndo'], $any, maxBody: 1024),
    new Route('POST', '/owner/users/{uid}/remove-empty', 'owner!', [EmptyPlayer::class, 'ownerRemove'], $any, maxBody: 1024),
    ...TestSignIn::routes(),                 // POST /auth/test, on a developer's computer only
];
