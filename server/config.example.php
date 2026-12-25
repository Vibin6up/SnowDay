<?php
/* Snow Day server config: the shape, with fake values. Safe to publish; never put a real value here.
   On the host "sh switch.sh setup ADDRESS" makes it, as domains/ADDRESS/snowday-private/config.php (docs/RELEASE.md, part 1).
   Local: server/dev.py writes one from this file, with random passwords, outside the repo. */
return [
    'env' => 'production',                 // local | staging | production. Test sign-ins and seed data need "local"
    'db' => [
        'dsn' => 'mysql:host=localhost;dbname=CHANGE_ME;charset=utf8mb4',
        'user' => 'CHANGE_ME_app',         // data rights only: SELECT, INSERT, UPDATE, DELETE
        'password' => 'CHANGE_ME',
        'migrate_user' => 'CHANGE_ME_migrate',   // schema rights; used only by bin/migrate.php and bin/seed.php
        'migrate_password' => 'CHANGE_ME',
    ],
    'origins' => ['https://CHANGE_ME'],    // the site's own address, such as https://game.example.test. Not used when env is local
    'owner_email' => 'owner@example.test',
    'help_contact' => 'CHANGE_ME',         // how teachers reach you, shown on their help page: a phone number, an email address, or both. Only teachers and parents you have approved see it
    'default_tz' => 'America/Indiana/Indianapolis',   // the site's school day: everything daily (Santa, finds, limits, reports) goes from midnight to midnight here, for every class and child. Choose it before the first day and leave it
    'join_request_days' => 14,             // a request to join a class that no teacher answers ends after this many days
    'email_pepper' => 'CHANGE_ME',         // 32+ random characters. Generate once and keep a copy: changing it orphans the stored email hashes
    'ip_pepper' => 'CHANGE_ME',
    'csrf_key' => 'CHANGE_ME',
    'google_client_id' => 'CHANGE_ME.apps.googleusercontent.com',
    'cookie' => ['secure' => true],        // false only for http://localhost
];
