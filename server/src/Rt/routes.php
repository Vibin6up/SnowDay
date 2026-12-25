<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\Rt\{HouseCalls, RtCalls};

$class = '/teacher/classes/{cid}';
$student = "$class/students/{sid}";

return [
    // Realtime ticket minting (student uses active enrollment; approved staff passes ?class={cid}).
    new Route('POST', '/rt/ticket', 'any', [RtCalls::class, 'ticket'], maxBody: 1024),

    // Classmate display cache for the neighborhood (no emails, no numeric DB IDs, no question grades).
    new Route('GET', '/me/class/people', 'any', [RtCalls::class, 'classPeople']),

    // Neighborhood streets & houses (client speaks 0-based lot on /houses and /claim).
    new Route('GET', '/neighborhoods', 'any', [RtCalls::class, 'listStreets']),
    new Route('GET', '/neighborhoods/{nid}', 'any', [RtCalls::class, 'getStreet'],
        ownCheck: 'looks up the neighborhood by id and the caller class from active enrollment or staff check'),
    new Route('GET', '/neighborhoods/{nid}/houses', 'any', [HouseCalls::class, 'houses'],
        ownCheck: 'looks up the neighborhood by id and the caller class from active enrollment or staff check'),
    new Route('POST', '/neighborhoods/{nid}/claim', 'any', [HouseCalls::class, 'claim'],
        ownCheck: 'looks up the neighborhood inside the caller class and writes only the caller own house', maxBody: 1024),

    // Houses & private closed-set porch stickers.
    new Route('POST', '/houses/move', 'student', [RtCalls::class, 'moveHouse'], maxBody: 1024),
    new Route('POST', '/houses/{house}/sticker', 'any', [HouseCalls::class, 'sticker'],
        ownCheck: 'looks up the house inside a neighborhood of the caller class and rejects the caller own house', maxBody: 1024),
    new Route('GET', '/me/house/stickers', 'student', [RtCalls::class, 'listStickers']),

    // Teacher neighborhood controls and live moderation.
    new Route('POST', "$class/neighborhoods", 'class:edit', [RtCalls::class, 'openStreet'], maxBody: 1024),
    new Route('PATCH', "$class/neighborhoods/{nid}/layout", 'class:edit', [RtCalls::class, 'setLayout'],
        ownCheck: 'looks up the neighborhood by id and class together after the class edit check', maxBody: 1024),
    new Route('POST', "$student/house/move", 'class:edit', [RtCalls::class, 'moveHouse'], maxBody: 1024),
    new Route('POST', "$class/mod", 'class:edit', [RtCalls::class, 'mod'], maxBody: 1024),
];
