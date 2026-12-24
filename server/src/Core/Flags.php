<?php
declare(strict_types=1);

namespace SnowDay\Core;

/**
 * Feature flags (PLAT-93): rows "flag.<name>" in app_kv, plain text. No row means the default, and the defaults are today's
 * game with no accounts. A later package adds its flag to LIST, always starting switched off.
 */
final class Flags
{
    private const ON_OFF = ['off', 'on'];

    /** name => [allowed values, or [min, max] numbers, or a pattern; default] */
    private const LIST = [
        'accounts_mode' => [['off', 'optional', 'required'], 'off'],
        'guest_play' => [self::ON_OFF, 'on'],
        'allow_classless_students' => [self::ON_OFF, 'on'],
        'student_signup' => [['pilot', 'open'], 'pilot'],   // pilot: only a school with a "student" domain rule, see INTERFACE.md
        'parent_approval' => [self::ON_OFF, 'off'],         // parents wait until the parent-consent wording is checked (PLAT-80)
        'picture_login' => [self::ON_OFF, 'off'],
        'answers_upload' => [self::ON_OFF, 'off'],
        'wallet_authority' => [['device', 'shadow', 'server'], 'device'],
        'neighborhoods' => [['off', 'saved', 'live'], 'off'],
        'mp_snowball' => [self::ON_OFF, 'off'],
        'default_lots' => [[1, 30], '10'],
        'default_presence_cap' => [[1, 30], '10'],
        'min_build' => ['/^[\w.-]{0,16}$/D', ''],           // "" = any copy of the game may play
        'maintenance' => [self::ON_OFF, 'off'],
        'earn_rate' => [[25, 400], '100'],                  // D37: percent of the normal earning pace
        'teacher_gift_week' => [[0, 200], '200'],           // D43: coins; the owner may lower it, the database refuses more than 200
        'student_coin_gift' => [[0, 10], '5'],              // D93: coins a child may give a classmate, once a week each; 0 = no coin gifts
        'student_item_gifts_week' => [[0, 5], '2'],         // D93: small items a child may give away in a week
        'ledger_enforce' => [self::ON_OFF, 'off'],          // P-09: off = an unlikely coin event counts and is reported; on = it is refused
    ];

    /** What one class may have different, for pilots (classes.flags_json). */
    private const PER_CLASS = ['guest_play', 'picture_login', 'answers_upload', 'wallet_authority', 'neighborhoods', 'mp_snowball'];

    /** @var array<string,string>|null */
    private ?array $stored = null;

    /** The site this database belongs to (bin/common.php), read together with the flags; null when none is written down. */
    private ?string $site = null;

    public function __construct(private readonly Db $db)
    {
    }

    /** true or false for an on/off flag, a number for a number, otherwise the text. */
    public function get(string $name): bool|int|string
    {
        return self::typed($name, $this->stored()[$name] ?? self::LIST[$name][1]);
    }

    /**
     * Whose database is this? Costs nothing extra: every call but /health reads the flags anyway, once, and this is one more row.
     */
    public function site(): ?string
    {
        $this->stored();
        return $this->site;
    }

    /** @return array<string,bool|int|string> every flag */
    public function all(): array
    {
        $out = [];
        foreach (self::LIST as $name => $_) {
            $out[$name] = $this->get($name);
        }
        return $out;
    }

    /** All flags as one class sees them. $json is its classes.flags_json: {"neighborhoods": "saved"}. */
    public function forClass(?string $json): array
    {
        $own = json_decode($json ?? '', true);
        $out = $this->all();
        foreach (self::PER_CLASS as $name) {
            $v = is_array($own) ? ($own[$name] ?? null) : null;
            $v = is_bool($v) ? ($v ? 'on' : 'off') : $v;
            if (is_string($v) && self::allowed($name, $v)) {
                $out[$name] = self::typed($name, $v);
            }
        }
        return $out;
    }

    public function set(string $name, string $value): void
    {
        if (!self::allowed($name, $value)) {
            throw new \InvalidArgumentException("$name cannot be \"$value\".");
        }
        $this->db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, UTC_TIMESTAMP())
            ON DUPLICATE KEY UPDATE v = ?, updated_at = UTC_TIMESTAMP()', ["flag.$name", $value, $value]);
        $this->stored = null;
    }

    private static function allowed(string $name, string $value): bool
    {
        $rule = self::LIST[$name][0] ?? null;
        return match (true) {
            $rule === null => false,
            is_string($rule) => preg_match($rule, $value) === 1,
            is_int($rule[0]) => preg_match('/^\d{1,6}$/D', $value) === 1 && $value >= $rule[0] && $value <= $rule[1],
            default => in_array($value, $rule, true),
        };
    }

    private static function typed(string $name, string $value): bool|int|string
    {
        $rule = self::LIST[$name][0];
        return match (true) {
            $rule === self::ON_OFF => $value === 'on',
            is_array($rule) && is_int($rule[0]) => (int) $value,
            default => $value,
        };
    }

    /** @return array<string,string> the good rows; a value nobody knows counts as "not set" */
    private function stored(): array
    {
        if ($this->stored !== null) {
            return $this->stored;
        }
        try {
            $rows = $this->db->all("SELECT k, v FROM app_kv WHERE k LIKE 'flag.%' OR k = 'site.name'");
        } catch (\PDOException $e) {
            if (!Db::isMissingTable($e)) {
                throw $e;
            }
            $rows = [];                  // the first migration has not run: everything is off
        }
        $this->stored = [];
        foreach ($rows as $row) {
            if ($row['k'] === 'site.name') {
                $this->site = $row['v'];
                continue;
            }
            $name = substr($row['k'], 5);
            if (self::allowed($name, $row['v'])) {
                $this->stored[$name] = $row['v'];
            }
        }
        return $this->stored;
    }
}
