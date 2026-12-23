<?php
/* The guided tour of the dashboard (P-50): the adult's own ticks. No child, no class and nobody else is ever in it. */
declare(strict_types=1);

$state = 'offered done done.[]';

return [
    'GET /me/tour' => ['for' => 'adult', 'projector' => true, 'keys' => $state],
    'PUT /me/tour' => ['for' => 'adult', 'projector' => true, 'body' => ['done' => ['start']], 'keys' => $state],
];
