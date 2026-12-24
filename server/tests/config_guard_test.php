<?php
/* Where may the private config live? Copies bin/common.php into each layout and lets it look for the config itself.
   Usage: php server/tests/config_guard_test.php */
declare(strict_types=1);

$top = sys_get_temp_dir() . '/snowday-guard-' . bin2hex(random_bytes(6));
$bad = 0;

/** Build a home folder, put the server and the config where told, and report whether the config is accepted. */
$case = function (string $what, string $server, string $config, bool $git, bool $want) use ($top, &$bad): void {
    static $n = 0;
    $home = $top . '/' . ++$n;
    mkdir("$home/$server/bin", 0700, true);
    copy(__DIR__ . '/../bin/common.php', "$home/$server/bin/common.php");
    if ($git) {
        file_put_contents(dirname("$home/$server") . '/.git', '');
    }
    is_dir(dirname("$home/$config")) || mkdir(dirname("$home/$config"), 0700, true);
    file_put_contents("$home/$config", '<?php return ["env" => "local"];');
    $code = 'require $argv[1]; try { sd_config(); echo "accepted"; } catch (RuntimeException $e) { echo "refused"; }';
    // The planned place is found through HOME, as on the host; any other place needs SNOWDAY_CONFIG.
    $env = ['HOME' => $home] + ($config === 'snowday-private/config.php' ? [] : ['SNOWDAY_CONFIG' => "$home/$config"]);
    $p = proc_open([PHP_BINARY, '-r', $code, '--', "$home/$server/bin/common.php"], [1 => ['pipe', 'w']], $pipes, null, $env);
    $got = stream_get_contents($pipes[1]);
    proc_close($p);
    $ok = $got === ($want ? 'accepted' : 'refused');
    $bad += (int) !$ok;
    echo ($ok ? 'ok    ' : 'FAIL  ') . "$what: $got\n";
};

$case('host, ~/snowday-app/, config in ~/snowday-private/', 'snowday-app', 'snowday-private/config.php', false, true);
$case('host, ~/server/, config in ~/snowday-private/', 'server', 'snowday-private/config.php', false, true);
$case('host, config inside ~/snowday-app/', 'snowday-app', 'snowday-app/config.php', false, false);
$case('checkout, config outside it', 'project/server', 'snowday-private/config.php', true, true);
$case('checkout, config in the project folder', 'project/server', 'project/config.php', true, false);
$case('checkout, config inside server/', 'project/server', 'project/server/config.php', true, false);

// A release and a config of the other kind, or a config that lies elsewhere (common.php: two sites in one account).
$pair = function (string $what, ?string $release, string $env, string $config, string $want) use ($top, &$bad): void {
    static $n = 100;
    $home = $top . '/' . ++$n;
    mkdir("$home/site/snowday-app-x/bin", 0700, true);
    copy(__DIR__ . '/../bin/common.php', "$home/site/snowday-app-x/bin/common.php");
    $release === null || file_put_contents("$home/site/snowday-app-x/release.json", $release);
    mkdir(dirname("$home/$config"), 0700, true);
    file_put_contents("$home/$config", "<?php return ['env' => '$env'];");
    $code = 'require $argv[1]; try { sd_config(); echo "accepted"; } catch (RuntimeException $e) { echo $e->getMessage(); }';
    $p = proc_open([PHP_BINARY, '-r', $code, '--', "$home/site/snowday-app-x/bin/common.php"], [1 => ['pipe', 'w']], $pipes, null, ['HOME' => $home]);
    $got = stream_get_contents($pipes[1]);
    proc_close($p);
    $ok = str_contains($got, $want);
    $bad += (int) !$ok;
    echo ($ok ? 'ok    ' : 'FAIL  ') . "$what: " . ($ok ? $want : $got) . "\n";
};
[$practice, $real] = ['{"release": "p-1", "commit": "x", "practice": true}', '{"release": "v1", "commit": "x", "practice": false}'];
$pair('practice release, practice config', $practice, 'staging', 'site/snowday-private/config.php', 'accepted');
$pair('real release, real config', $real, 'production', 'site/snowday-private/config.php', 'accepted');
$pair('practice release, real config', $practice, 'production', 'site/snowday-private/config.php', 'belongs to the REAL site');
$pair('real release, practice config', $real, 'staging', 'site/snowday-private/config.php', 'belongs to the PRACTICE site');
$pair('a release without a config of its own, one in the home folder', $practice, 'staging', 'snowday-private/config.php', 'There is no config for this site');
$pair('a release whose note is broken', '{', 'staging', 'site/snowday-private/config.php', 'nobody can say whose release this is');

foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($top, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $f) {
    $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
}
rmdir($top);
exit($bad ? 1 : 0);
