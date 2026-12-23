<?php
/* For tools/test_release.py: does the server code of a release have every file it opens?   php data_files_check.php <snowday-app-... folder>
   1. Every file name written in the code (__DIR__ . '/...', 'something.json') must be there.
   2. The code that reads the data files runs, from the release's own folder. Prints the files; exits 1 when one is missing. */
declare(strict_types=1);

$app = rtrim((string) realpath($argv[1]), '/');
$found = $missing = [];
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($app, FilesystemIterator::SKIP_DOTS)) as $f) {
    if ($f->getExtension() !== 'php') {
        continue;
    }
    $code = '';   // without comments, which name files of the project too
    foreach (token_get_all((string) file_get_contents($f->getPathname())) as $t) {
        $code .= is_array($t) ? (in_array($t[0], [T_COMMENT, T_DOC_COMMENT], true) ? ' ' : $t[1]) : $t;
    }
    $from = substr($f->getPathname(), strlen($app) + 1);
    // __DIR__ . '/../x.php'. A pattern such as '/../migrations/*.sql' must match something.
    preg_match_all('~__DIR__\s*\.\s*\'(/[^\']*\.[a-z]+)\'~', $code, $m);
    foreach ($m[1] as $rel) {
        if (str_ends_with($rel, '/vendor/autoload.php')) {
            continue;   // asked for with is_file(): there are no outside libraries yet
        }
        glob($f->getPath() . $rel) ? $found[substr((string) realpath(dirname($f->getPath() . $rel)), strlen($app) + 1) . '/' . basename($rel)] = 1 : $missing[] = "$from opens $rel";
    }
    // a bare data file name lies at the top of the server folder
    preg_match_all('~[\'"]([\w-]+\.(?:json|csv|txt|tsv))[\'"]~', $code, $m);
    foreach ($m[1] as $name) {
        is_file("$app/$name") ? $found["/$name"] = 1 : $missing[] = "$from opens $name";
    }
}
foreach ($missing as $line) {
    echo "MISSING $line\n";
}
if ($missing) {
    exit(1);
}
set_error_handler(static function (int $no, string $text): never {
    throw new ErrorException($text);
});
require "$app/src/autoload.php";
$ran = [
    'games' => SnowDay\Sync\Catalog::games(), 'items' => SnowDay\Sync\Catalog::items(), 'once' => SnowDay\Sync\Catalog::once(),
    'payouts' => SnowDay\Sync\Catalog::payouts(), 'words' => SnowDay\Sync\Catalog::words(),
    'skills' => SnowDay\Settings\SkillList::all(), 'settings' => SnowDay\Settings\SettingsList::all(),
];
foreach ($ran as $what => $list) {
    if (!$list) {
        echo "MISSING $what: the list is empty\n";
        exit(1);
    }
}
ksort($found);
echo implode(' ', array_map(static fn (string $f): string => ltrim($f, '/'), array_keys($found))), "\n";
