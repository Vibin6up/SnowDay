<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\Tour\TourCalls;

return [
    // "staff" and not "staff+": an adult who waits for approval may take the tour too.
    new Route('GET', '/me/tour', 'staff', [TourCalls::class, 'get']),
    new Route('PUT', '/me/tour', 'staff', [TourCalls::class, 'put'], maxBody: 1024),
];
