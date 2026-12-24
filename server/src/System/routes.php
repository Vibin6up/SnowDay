<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\System\{Bootstrap, ClientErrors, Health, HelpContact};

return [
    new Route('GET', '/health', 'none', [Health::class, 'get'], always: true, duringMaintenance: true),
    new Route('GET', '/bootstrap', 'none', [Bootstrap::class, 'get'], always: true),
    new Route('POST', '/client-errors', 'none', [ClientErrors::class, 'post'], always: true, maxBody: 16384),
    new Route('GET', '/teacher/help-contact', 'staff+', [HelpContact::class, 'get']),
];
