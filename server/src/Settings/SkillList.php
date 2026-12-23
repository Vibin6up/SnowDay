<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Core\Db;

/** The game's skills and their standard codes, from server/catalog.json (exported from SD.Standards). */
final class SkillList
{
    /** @return array<string,array{subject:string, name:string, strand:string, codes:array<int,?string>}> codes: question grade => code, null = no code (D65) */
    public static function all(): array
    {
        static $list = null;
        if ($list === null) {
            $file = json_decode((string) file_get_contents(__DIR__ . '/../../catalog.json'), true, 16, JSON_THROW_ON_ERROR);
            $list = [];
            foreach ($file['skills'] as $s) {
                $list[$s['id']] = ['subject' => $s['subject'], 'name' => $s['name'], 'strand' => $s['strand'], 'codes' => []];
            }
            foreach ($file['skill_standards'] as $row) {
                $list[$row['skill_id']]['codes'][$row['question_grade']] = $row['standard_code'];
            }
            foreach ($list as &$s) {
                ksort($s['codes']);
            }
        }
        return $list;
    }

    /** Does the game have questions of this skill at this question grade? */
    public static function has(string $id, ?int $grade): bool
    {
        return $grade !== null && array_key_exists($grade, self::all()[$id]['codes'] ?? []);
    }

    /**
     * What the browser gets instead of a skill and a grade (D60). The game makes the same table from its own skills, so this
     * must stay exactly: FNV-1a, 32 bits, of "<skill id>:<question grade>", as 8 small hex digits.
     */
    public static function token(string $id, int $grade): string
    {
        return hash('fnv1a32', "$id:$grade");
    }

    /** The way back, for answers that a browser reports. @return array{id:string, grade:int}|null null = not one of the game's */
    public static function fromToken(string $token): ?array
    {
        static $table = null;
        if ($table === null) {
            $table = [];
            foreach (self::all() as $id => $s) {
                foreach (array_keys($s['codes']) as $grade) {
                    $table[self::token($id, $grade)] = ['id' => $id, 'grade' => $grade];
                }
            }
        }
        return $table[$token] ?? null;
    }

    /** The skills that practise this standard. $gradeOf: subject => question grade. @return list<string> */
    public static function withCode(string $code, array $gradeOf): array
    {
        return array_keys(array_filter(self::all(), fn ($s) => ($s['codes'][$gradeOf[$s['subject']]] ?? null) === $code));
    }

    /**
     * skill id => number in the database. A skill the table lacks is added from the catalogue: nothing else fills the table
     * on a new site yet, and without its row a rule cannot be saved.
     * @param list<string> $ids @return array<string,int>
     */
    public static function keys(Db $db, array $ids): array
    {
        $read = fn (): array => array_column($db->all('SELECT skill_id, skill_key FROM skills'), 'skill_key', 'skill_id');
        $keys = $read();
        $missing = array_diff($ids, array_keys($keys));
        foreach ($missing as $id) {
            $s = self::all()[$id];
            $db->run('INSERT INTO skills (skill_id, subject, name, strand, grade_lo, grade_hi) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE skill_id = skill_id',
                [$id, $s['subject'], $s['name'], $s['strand'], min(array_keys($s['codes'])), max(array_keys($s['codes']))]);
        }
        return $missing ? $read() : $keys;
    }
}
