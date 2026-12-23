<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\Settings\{ConfigCall, TeacherCalls};

$class = '/teacher/classes/{cid}/settings';
$child = '/teacher/classes/{cid}/students/{sid}/settings';

return [
    new Route('GET', '/me/config', 'student', [ConfigCall::class, 'get']),
    new Route('GET', $class, 'class', [TeacherCalls::class, 'getClass']),
    new Route('PATCH', $class, 'class:edit', [TeacherCalls::class, 'changeClass'], maxBody: 16384),
    new Route('GET', $child, 'class', [TeacherCalls::class, 'getChild']),
    new Route('PATCH', $child, 'class:edit', [TeacherCalls::class, 'changeChild'], maxBody: 16384),
    new Route('DELETE', $child, 'class:edit', [TeacherCalls::class, 'clearChild'], maxBody: 1024),
];
