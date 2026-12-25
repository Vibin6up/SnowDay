<?php
declare(strict_types=1);

return [
    'GET /health' => ['for' => 'everybody', 'keys' => 'ok db migration cron_age_s jobs jobs.nightly jobs.backup'],
    'GET /bootstrap' => ['for' => 'everybody', 'keys' => 'accounts_mode google_client_id guest_play picture_login min_build server_time flags flags.allow_classless_students flags.answers_upload
        flags.wallet_authority flags.neighborhoods flags.mp_snowball'],
    'POST /client-errors' => ['for' => 'everybody', 'body' => ['build' => 'gate', 'message' => 'Gate'], 'ok' => 204, 'keys' => ''],
    'GET /teacher/help-contact' => ['for' => 'approved adult', 'keys' => 'contact'],
];
