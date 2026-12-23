<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\Sync\{LiveCall, SaveCall, SyncCall};

return [
    // "any": students, and the pilot's adults when they play to try it out. The account is always the session's own.
    new Route('POST', '/sync', 'any', [SyncCall::class, 'post']),
    new Route('GET', '/me/save', 'any', [SaveCall::class, 'get']),
    new Route('GET', '/teacher/classes/{cid}/live', 'class', [LiveCall::class, 'get']),
];
