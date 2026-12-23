<?php
declare(strict_types=1);

use SnowDay\Auth\{Me, SignIn, TestSignIn};
use SnowDay\Core\Route;

return [
    new Route('POST', '/auth/nonce', 'none', [SignIn::class, 'nonce'], maxBody: 1024),
    new Route('POST', '/auth/google', 'none', [SignIn::class, 'google'], maxBody: 16384),
    new Route('POST', '/auth/role', 'pre', [SignIn::class, 'role'], maxBody: 1024),
    new Route('POST', '/auth/cancel', 'pre', [SignIn::class, 'cancel'], maxBody: 1024),
    new Route('POST', '/auth/logout', 'any', [SignIn::class, 'logout'], maxBody: 1024),
    new Route('POST', '/auth/logout-all', 'any', [SignIn::class, 'logoutAll'], maxBody: 1024),
    new Route('GET', '/me', 'any', [Me::class, 'get']),
    ...TestSignIn::routes(),                 // POST /auth/test, on a developer's computer only
];
