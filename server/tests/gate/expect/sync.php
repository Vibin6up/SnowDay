<?php
/* Saves that follow the account (P-09). */
declare(strict_types=1);

$list = fn (string $before, string $keys): string => preg_replace('/(\S+)/', "$before.$1", $keys);
$common = 'server_time day day.id day.left_s account wallet wallet.balance wallet.rev inventory inventory.[] once once.day once.today once.today.[] once.ever once.ever.[] gifts gifts.[] gifts.[].id gifts.[].coins gifts.[].reason gifts.[].at';
$sections = '';
foreach (['look', 'equip', 'porch', 'prefs', 'progress'] as $name) {
    $sections .= " sections.$name sections.$name.r sections.$name.rev sections.$name.value sections.$name.value.*";
}
// Not somebody who waits: until then the server keeps who they are and nothing else.
$waits = array_fill_keys(Audience::WAITING, 403);
$batch = fn (World $w, string $caller): array => ['body' => ['account' => World::pid($caller === 'owner_stale' ? 'owner' : $caller), 'client_time' => time() * 1000,
    'events' => [['id' => '0193f6a2-7c1e-7b3a-9d2e-4f5a6b7c8d9e', 't' => time() * 1000, 'type' => 'coins', 'd' => ['amount' => 1, 'reason' => 'answer', 'place' => 'town']]], 'sections' => ['look' => ['rev' => 0]]]];

return [
    'POST /sync' => ['for' => 'signed in', 'body' => $batch, 'own' => 'account client_time build config_version events sections', 'but' => $waits,
        'keys' => "$common next_sync_s results results.[] " . $list('results.[]', 'id r code was retry_after flags flags.[]') . " sections$sections
            config config.version config.qs config.qs.math config.qs.ela config.settings config.settings.* config.skills config.skills.*"],
    'GET /me/save' => ['for' => 'signed in', 'but' => $waits, 'keys' => "$common sections$sections games games.*"],
    'GET /teacher/classes/{cid}/live' => ['for' => 'class', 'projector' => true, 'has' => ['student', 'pictures_a'],
        'keys' => 'server_time day students students.[] ' . $list('students.[]', 'id here_now place game questions_today coins last_seen')],
];
