<?php
/* For the tests of the owner's scripts: runs them as he does, and fills any table with a row about one child. */
declare(strict_types=1);
require_once __DIR__ . '/../lib.php';
require_once __DIR__ . '/../../bin/data/cli.php';

use SnowDay\Bin\Deletions;
use SnowDay\Core\{Db, PrivateConfig};

/** Stopped from outside (a time limit, Ctrl+C): end in the ordinary way, so that everything that was made is taken away again. */
function clean_up_when_stopped(): void
{
    if (function_exists('pcntl_async_signals')) {
        pcntl_async_signals(true);
        foreach ([SIGTERM, SIGINT, SIGHUP] as $signal) {
            pcntl_signal($signal, static fn () => exit(143));
        }
    }
}

/** The numbers of these tests, far from those of the fake school and of World.php. */
const MARK = 7720000;
const MARK_END = 7729999;

final class Desk
{
    public readonly PDO $pdo;
    public readonly Db $db;
    public readonly string $folder;
    private array $kept = [];
    private int $lastAudit;
    private int $lastRequest;
    private int $lastSession;

    /** A private folder with a copy of the local config, so that exports and deletions.log are not mixed with real ones. */
    public function __construct()
    {
        $values = require test_config_path();
        $this->folder = sys_get_temp_dir() . '/snowday-desk-' . bin2hex(random_bytes(6));
        mkdir($this->folder, 0700);
        file_put_contents("$this->folder/config.php", '<?php return ' . var_export($values, true) . ';');
        putenv("SNOWDAY_CONFIG=$this->folder/config.php");
        $this->pdo = sd_pdo($values, 'migrate');
        $this->db = new Db(PrivateConfig::load(dirname(__DIR__, 2), ''));
        Deletions::$folder = $this->folder;
        $this->lastAudit = (int) $this->value('SELECT COALESCE(MAX(id), 0) FROM audit_log');
        $this->lastRequest = (int) $this->value('SELECT COALESCE(MAX(id), 0) FROM data_requests');
        $this->lastSession = (int) $this->value('SELECT COALESCE(MAX(id), 0) FROM sessions');
        $this->kept = $this->pdo->query('SELECT * FROM app_kv')->fetchAll();
        $this->clean();
        clean_up_when_stopped();
        register_shutdown_function(function (): void {
            $this->clean();
            foreach ($this->kept as $row) {
                $this->insert('app_kv', $row);
            }
            exec('rm -rf ' . escapeshellarg($this->folder));
        });
    }

    public function clean(): void
    {
        $range = 'BETWEEN ' . MARK . ' AND ' . MARK_END;
        foreach (['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats'] as $t) {
            $this->pdo->exec("DELETE FROM $t WHERE class_id $range OR user_id $range");
        }
        $this->pdo->exec("DELETE FROM classes WHERE id $range");
        $this->pdo->exec("DELETE FROM users WHERE id $range");
        $this->pdo->exec('DELETE FROM audit_log WHERE id > ' . $this->lastAudit);
        $this->pdo->exec('DELETE FROM data_requests WHERE id > ' . $this->lastRequest);
        $this->pdo->exec('DELETE FROM sessions WHERE id > ' . $this->lastSession);          // a half signed in one belongs to nobody
        foreach (['role_preassignments', 'client_errors', 'teacher_codes', 'domain_rules', 'schools', 'neighborhoods'] as $t) {
            $this->pdo->exec("DELETE FROM $t WHERE id $range");
        }
        $this->pdo->exec("DELETE FROM role_preassignments WHERE email_hint = '@desk.example'");
        $this->pdo->exec("DELETE FROM parent_agreements WHERE child_no $range");
        $this->pdo->exec("DELETE FROM rate_limits WHERE bucket LIKE '%:u772%' OR bucket LIKE 'desk:%'");
        $this->pdo->exec('DELETE FROM app_kv');
        foreach (['users', 'classes', 'role_preassignments', 'client_errors', 'gifts', 'teacher_codes', 'domain_rules', 'teacher_alerts', 'level_suggestions', 'neighborhoods', 'houses', 'house_stickers'] as $t) {
            $this->pdo->exec("ALTER TABLE $t AUTO_INCREMENT = 1");
        }
    }

    public function value(string $sql, array $v = []): mixed
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($v);
        return $st->fetchColumn();
    }

    public function insert(string $table, array $row): void
    {
        $this->pdo->prepare("INSERT INTO $table (`" . implode('`, `', array_keys($row)) . '`) VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
    }

    /** @return array{int, string} exit code, everything it printed */
    public function script(string $name, string ...$args): array
    {
        $command = implode(' ', array_map(escapeshellarg(...), [PHP_BINARY, dirname(__DIR__, 2) . "/bin/$name", ...$args]));
        exec("$command 2>&1", $lines, $code);
        return [$code, implode("\n", $lines)];
    }

    public function user(int $n, string $role = 'student', array $more = []): int
    {
        $id = MARK + $n;
        $this->insert('users', $more + ['id' => $id, 'public_id' => 'desk' . str_pad((string) $n, 8, 'x', STR_PAD_LEFT), 'google_sub' => "seed-desk-$n", 'role' => $role, 'role_source' => 'question',
            'approval' => $role === 'student' ? 'none' : 'approved', 'email' => $role === 'student' ? null : "desk$n@desk.example", 'email_hmac' => hash('sha256', "desk$n", true), 'display_name' => "Desk $n",
            'created_at' => gmdate('Y-m-d H:i:s'), 'last_login_at' => gmdate('Y-m-d H:i:s'), 'last_active_day' => gmdate('Y-m-d')]);
        return $id;
    }

    public function class(int $n, int $owner, array $more = []): int
    {
        $id = MARK + $n;
        $now = gmdate('Y-m-d H:i:s');
        $this->insert('classes', $more + ['id' => $id, 'public_id' => 'deskc' . str_pad((string) $n, 7, 'x', STR_PAD_LEFT), 'owner_user_id' => $owner, 'name' => "Desk Room $n", 'grade' => 3,
            'join_code' => null, 'tz' => 'America/Indiana/Indianapolis', 'school_year' => 2026, 'created_at' => $now, 'updated_at' => $now]);
        $this->insert('class_staff', ['class_id' => $id, 'user_id' => $owner, 'staff_role' => 'owner', 'added_at' => $now]);
        $this->insert('class_settings', ['class_id' => $id, 'appearance_grade' => 3, 'q_grade_math' => 4, 'q_grade_ela' => 3, 'game_json' => '{}', 'updated_at' => $now]);
        return $id;
    }

    public function enroll(int $class, int $user, string $status = 'active', array $more = []): void
    {
        $this->insert('enrollments', $more + ['class_id' => $class, 'user_id' => $user, 'status' => $status, 'joined_at' => gmdate('Y-m-d H:i:s')]);
    }

    /**
     * One row about this child in $table, whatever its columns are: the name goes into every text that has room, the public id into
     * every JSON. So a table of a later package is filled too, as soon as map.php names it. $set: values that count.
     */
    public function plant(string $table, int $user, string $publicId, string $name, array $set): void
    {
        $row = [];
        foreach ($this->pdo->query("SELECT column_name AS c, data_type AS d, column_type AS t, character_maximum_length AS len, extra AS e, column_key AS k, character_set_name AS cs
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = " . $this->pdo->quote($table) . ' ORDER BY ordinal_position') as $col) {
            ['c' => $c, 'd' => $d, 't' => $t, 'len' => $len, 'e' => $e, 'cs' => $cs] = $col;
            if (stripos($e, 'GENERATED') !== false || stripos($e, 'auto_increment') !== false) {
                continue;
            }
            $row[$c] = match (true) {
                array_key_exists($c, $set) => $set[$c],
                $c === 'user_id' || $c === 'giver_id' => $user,
                $c === 'week_start' => '2026-12-20',                            // a Sunday
                str_contains($c, 'grade') && str_ends_with($d, 'int') => 3,
                str_ends_with($d, 'int') => preg_match('/_id$|_by$/', $c) ? null : 1,
                $d === 'enum' => preg_match("/^enum\('([^']*)'/", $t, $m) ? $m[1] : null,
                $d === 'date' => gmdate('Y-m-d'),
                $d === 'datetime' => gmdate('Y-m-d H:i:s'),
                $d === 'json' || $d === 'longtext' => json_encode(['who' => $publicId, 'name' => $name]),
                str_contains($d, 'binary') || str_contains($d, 'blob') => random_bytes((int) min($len, 32)),
                default => mb_substr($cs === 'ascii' ? $publicId : $name, 0, (int) $len),
            };
        }
        $this->insert($table, $row);
    }
}
