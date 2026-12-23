<?php
/* Puts the game's skills and their standard codes (server/catalog.json, and config/k_skills.php for level K) into the database. Part of every deploy, after the
   migrations; "seed.php" does it for a local copy. Can be run any number of times. Nothing is removed: a skill the game
   no longer has is marked "retired", because old answers still point at it.
   Usage: php server/bin/load_skills.php [--dry-run] */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Core\Db;

sd_cli(function (): void {
    [$words, $on] = sd_args(['dry-run'], [], 'Usage: load_skills.php [--dry-run]');
    $words === [] || throw new RuntimeException('Usage: load_skills.php [--dry-run]');
    [, $db] = sd_open();
    // With level K, as seed.php and the settings have them.
    $catalog = SnowDay\Settings\SkillList::withK(json_decode((string) file_get_contents(__DIR__ . '/../catalog.json'), true, 32, JSON_THROW_ON_ERROR));
    $write = function (Db $db) use ($catalog, $on): array {
        $n = ['new' => 0, 'changed' => 0, 'retired' => 0, 'codes_written' => 0];
        $have = array_column($db->all('SELECT * FROM skills FOR UPDATE'), null, 'skill_id');
        foreach ($catalog['skills'] as $s) {
            $row = ['subject' => $s['subject'], 'name' => $s['name'], 'strand' => $s['strand'], 'grade_lo' => $s['grade_lo'], 'grade_hi' => $s['grade_hi'], 'retired' => 0];
            $old = $have[$s['id']] ?? null;
            if ($old === null) {
                $db->run('INSERT INTO skills (skill_id, subject, name, strand, grade_lo, grade_hi, retired) VALUES (?, ?, ?, ?, ?, ?, ?)', [$s['id'], ...array_values($row)]);
                $n['new']++;
            } elseif (array_intersect_key($old, $row) != $row) {
                $db->run('UPDATE skills SET subject = ?, name = ?, strand = ?, grade_lo = ?, grade_hi = ?, retired = ? WHERE skill_id = ?', [...array_values($row), $s['id']]);
                $n['changed']++;
            }
        }
        foreach (array_diff(array_keys($have), array_column($catalog['skills'], 'id')) as $gone) {
            $n['retired'] += $db->run('UPDATE skills SET retired = 1 WHERE skill_id = ? AND retired = 0', [$gone]);
        }
        $key = array_column($db->all('SELECT skill_id, skill_key FROM skills'), 'skill_key', 'skill_id');
        foreach ($catalog['skill_standards'] as $c) {
            $n['codes_written'] += (int) ($db->run('INSERT INTO skill_standards (skill_key, question_grade, standards_version, standard_code) VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE standard_code = ?', [$key[$c['skill_id']], $c['question_grade'], $c['standards_version'], $c['standard_code'], $c['standard_code']]) > 0);
        }
        if (isset($on['dry-run'])) {
            throw new class (json_encode($n)) extends RuntimeException {
            };                                              // undoes everything; caught below
        }
        return $n;
    };
    try {
        $n = $db->transaction($write);
    } catch (RuntimeException $e) {
        $n = isset($on['dry-run']) && !$e instanceof PDOException ? json_decode($e->getMessage(), true) : throw $e;
    }
    echo count($catalog['skills']) . ' skills in the game: ' . implode(', ', array_map(fn ($k, $v) => str_replace('_', ' ', $k) . " $v", array_keys($n), $n))
        . (isset($on['dry-run']) ? " (--dry-run: nothing was done)\n" : "\n");
});
