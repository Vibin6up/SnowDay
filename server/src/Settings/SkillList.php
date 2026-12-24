<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Core\Db;

/**
 * The game's skills and their standard codes, from server/catalog.json (exported from SD.Standards), and the ten of the question
 * level "K" from server/config/k_skills.php. K is the number 0 wherever a question grade is kept.
 */
final class SkillList
{
    public const K = 0;

    /** @var array<string,array{id:string, grade:int}> token => the pair it stands for */
    private static array $pairs = [];

    /** @return array<string,array{subject:string, name:string, strand:string, codes:array<int,?string>}> codes: question grade => code, null = no code (D65) */
    public static function all(): array
    {
        static $list = null;
        if ($list === null) {
            $file = self::withK(json_decode((string) file_get_contents(__DIR__ . '/../../catalog.json'), true, 16, JSON_THROW_ON_ERROR));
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
            unset($s);
            self::$pairs = self::pairs($list);
        }
        return $list;
    }

    /** The catalogue with the ten K skills after its own, in the same form. */
    public static function withK(array $catalog): array
    {
        $version = $catalog['skills'][0]['standards_version'];
        foreach (require __DIR__ . '/../../config/k_skills.php' as [$id, $subject, $name, $strand, $code]) {
            $catalog['skills'][] = ['id' => $id, 'subject' => $subject, 'name' => $name, 'standards_version' => $version, 'standard_code' => $code,
                'strand' => $strand, 'grade_lo' => self::K, 'grade_hi' => self::K, 'in_world' => false];
            $catalog['skill_standards'][] = ['skill_id' => $id, 'question_grade' => self::K, 'standards_version' => $version, 'standard_code' => $code];
        }
        return $catalog;
    }

    /** One of the ten that are asked at the level K and at no other. */
    public static function isK(string $id): bool
    {
        return self::has($id, self::K);
    }

    /** Does the game have questions of this skill at this question grade? */
    public static function has(string $id, ?int $grade): bool
    {
        return $grade !== null && array_key_exists($grade, self::all()[$id]['codes'] ?? []);
    }

    /**
     * What the browser gets instead of a skill and a grade (D60). The game makes the same table from its own skills, so this
     * must stay exactly: FNV-1a, 32 bits, of "<skill id>:<question grade>", as 8 small hex digits.
     * K is the letter there, not the 0 it is stored as. With "math" or "ela" for the id it is the code of a level ("qs").
     */
    public static function token(string $id, int $grade): string
    {
        return hash('fnv1a32', "$id:" . ($grade === self::K ? 'K' : $grade));
    }

    /** One skill at whatever grade, for the child's own counts in a save section: the token's function of "<skill id>:*". */
    public static function code(string $id): string
    {
        return hash('fnv1a32', "$id:*");
    }

    /** The way back, for answers that a browser reports. @return array{id:string, grade:int}|null null = not one of the game's */
    public static function fromToken(string $token): ?array
    {
        self::all();
        return self::$pairs[$token] ?? null;
    }

    /** Every pair by its token. Two pairs with one token would mix up children's answers, so the catalogue is then refused as a whole. */
    public static function pairs(array $list): array
    {
        $out = [];
        foreach ($list as $id => $s) {
            foreach (array_keys($s['codes']) as $grade) {
                $token = self::token($id, $grade);
                if (isset($out[$token])) {
                    throw new \LogicException("$id:$grade and {$out[$token]['id']}:{$out[$token]['grade']} have the same token. Rename the new skill.");
                }
                $out[$token] = ['id' => $id, 'grade' => $grade];
            }
        }
        return $out;
    }

    /** The skills that practise this standard. $gradeOf: subject => question grade. A kindergarten code counts at any. @return list<string> */
    public static function withCode(string $code, array $gradeOf): array
    {
        return array_keys(array_filter(self::all(), fn ($s) => ($s['codes'][$gradeOf[$s['subject']]] ?? $s['codes'][self::K] ?? null) === $code));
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
