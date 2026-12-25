<?php
/* The people of the gate: one of every kind of caller, two teachers with a class each, and children in them. Their numbers are all
   77 000 00 to 77 099 99, so a number that slips into a reply is recognised. Every change can be undone in one step, so each call
   of the gate starts from the same state. When the test ends, the database is as it was. */
declare(strict_types=1);
require_once __DIR__ . '/../auth/helpers.php';
require_once __DIR__ . '/helpers.php';

use SnowDay\Auth\Identity;
use SnowDay\Core\PrivateConfig;
use SnowDay\Owner\TeacherCodes;

final class World
{
    public const LOW = 7700000;
    public const HIGH = 7709999;

    private const BY_PICTURES = ['auth_type' => 'roster', 'role_source' => 'roster', 'google_sub' => null, 'email_hmac' => null];
    /** Their pictures: a row that no other reply can have by chance. */
    public const PICTURES = ['pictures_a' => ['fox', 'fox', 'sled', 'owl'], 'pictures_a2' => ['owl', 'owl', 'tree', 'fish'], 'pictures_b' => ['gift', 'gift', 'star', 'cookie']];

    /** key => number, role, more columns of users. Every name is used nowhere else. */
    private const PEOPLE = [
        'owner' => [1, 'owner', ['approval' => 'approved']],
        'teacher' => [2, 'teacher', ['approval' => 'approved']],
        'coteacher' => [3, 'teacher', ['approval' => 'approved']],
        'viewer' => [4, 'teacher', ['approval' => 'approved']],
        'teacher_other' => [5, 'teacher', ['approval' => 'approved']],
        'waiting' => [6, 'teacher', ['approval' => 'pending']],
        'refused' => [7, 'teacher', ['approval' => 'revoked']],
        'blocked' => [8, 'teacher', ['approval' => 'approved']],
        'closed' => [9, 'teacher', ['approval' => 'approved']],
        'expired' => [10, 'teacher', ['approval' => 'approved']],
        'ended' => [11, 'teacher', ['approval' => 'approved']],
        'vanished' => [12, 'student', []],
        'student' => [21, 'student', []],
        'classmate' => [22, 'student', []],
        'asking' => [23, 'student', []],
        'taken_out' => [24, 'student', []],
        'student_other' => [25, 'student', []],
        'student_new' => [26, 'student', []],
        // Every class has a child with a Google account and one who signs in with pictures.
        'oak_child' => [27, 'student', []],
        'pictures_a' => [31, 'student', self::BY_PICTURES],
        'pictures_a2' => [32, 'student', self::BY_PICTURES],
        'pictures_b' => [33, 'student', self::BY_PICTURES],
    ];
    private const NAMES = ['owner' => 'Quill Ownerly', 'teacher' => 'Quill Teachley', 'coteacher' => 'Quill Cohelper', 'viewer' => 'Quill Lookson', 'teacher_other' => 'Quill Otherby',
        'waiting' => 'Quill Waitley', 'refused' => 'Quill Refuson', 'blocked' => 'Quill Blockley', 'closed' => 'Quill Closeby', 'expired' => 'Quill Expirly', 'ended' => 'Quill Endley',
        'vanished' => 'Quill Vanishy', 'student' => 'Zibbet Ash', 'classmate' => 'Wobbin Fern', 'asking' => 'Tuffle Reed', 'taken_out' => 'Snippet Moss', 'student_other' => 'Pipkin Yew', 'student_new' => 'Dabble Ivy',
        'oak_child' => 'Mizzle Oak', 'pictures_a' => 'Fidget Elm', 'pictures_a2' => 'Bumble Oak', 'pictures_b' => 'Tinsel Yew'];
    /** key => number, name, code */
    private const CLASSES = ['a' => [1, 'Quill Ash Room', 'CCCDDF'], 'a2' => [2, 'Quill Oak Room', 'CCCDDH'], 'b' => [3, 'Quill Yew Room', 'CCCDDJ']];
    public const TEACHER_CODE = 'QQGATEQQ';
    public const ROW = 7705001;               // the teacher code, the preset and the school rule

    /** What each caller may be told about: people and classes. Anything else in a reply to them is a leak. */
    private const KNOWS = [
        'student' => ['student', 'class a'], 'student_other' => ['student_other', 'class b'], 'student_new' => ['student_new'],
        'waiting' => ['waiting'], 'refused' => ['refused'],
        'teacher' => ['teacher', 'class a', 'class a2', 'student', 'classmate', 'asking', 'taken_out', 'pictures_a', 'oak_child', 'pictures_a2'],
        'coteacher' => ['coteacher', 'class a', 'class a2', 'student', 'classmate', 'asking', 'taken_out', 'pictures_a', 'oak_child', 'pictures_a2'],
        'viewer' => ['viewer', 'class a', 'student', 'classmate', 'asking', 'taken_out', 'pictures_a'],
        'teacher_other' => ['teacher_other', 'class b', 'student_other', 'pictures_b'],
    ];
    /** Who and what belongs to another class than A: in the reply to a call about class A nobody of these, also not for a teacher of both. */
    private const NOT_A = ['class a2', 'oak_child', 'pictures_a2'];

    public readonly PDO $db;
    public readonly PrivateConfig $config;
    public readonly PretendGoogle $google;
    public readonly string $api;
    public readonly string $folder;
    /** @var array<string,array{cookie:string, csrf:string}> */
    public array $callers = [];
    public int $calls = 0;
    /** @var array<string,list<string>> table => columns that can be written */
    private array $columns = [];
    /** @var array<string,string> table => how to find the gate's rows */
    private array $mine = [];
    /** @var array<string,list<array<string,mixed>>> */
    private array $picture = [];
    /** whole tables that are put back at the end */
    private array $before = [];
    private const WHOLE = ['app_kv', 'rate_limits', 'domain_rules'];

    public function __construct()
    {
        $values = require test_config_path();
        $this->db = sd_pdo($values, 'migrate');
        $this->google = new PretendGoogle('k1');
        $rtKeys = \SnowDay\Rt\TicketSigner::generateKeypair();
        $this->folder = sys_get_temp_dir() . '/snowday-gate-' . bin2hex(random_bytes(6));
        mkdir($this->folder, 0700);
        file_put_contents("$this->folder/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $this->google->keySet(), 'home_classes' => true,
            'owner_email' => 'nobody@gate-school.example',
            'rt' => ['url' => 'wss://rt.gate.example', 'kid' => 'k1', 'private_key' => base64_encode($rtKeys['secret'])]] + $values, true) . ';');
        putenv("SNOWDAY_CONFIG=$this->folder/config.php");
        $this->config = PrivateConfig::load(dirname(__DIR__, 2), '');
        $this->look();
        foreach (self::WHOLE as $table) {
            // Not the gate's own, from a run that was killed.
            $this->before[$table] = $this->db->query("SELECT * FROM $table" . ($table === 'domain_rules' ? ' WHERE id < ' . self::LOW : ''))->fetchAll();
        }
        clean_up_when_stopped();
        register_shutdown_function(function (): void {
            $this->unbreak();
            $this->remove();
            foreach ($this->before as $table => $rows) {
                $this->insert($table, $rows);
            }
            foreach (['users', 'classes', 'teacher_codes', 'role_preassignments', 'domain_rules', 'parent_agreements', 'neighborhoods', 'houses', 'house_stickers'] as $table) {
                $this->db->exec("ALTER TABLE $table AUTO_INCREMENT = 1");      // the database takes the next free number
            }
            exec('rm -rf ' . escapeshellarg($this->folder));
        });
        $this->unbreak();
        $this->remove();
        $this->make();
        $this->api = test_server("$this->folder/config.php") . '/api/v1';
        $this->signEverybodyIn();
        $this->keep();
    }

    /** Which rows are the gate's: by number in any column that names an account or a class, else everything made since now. */
    private function look(): void
    {
        $all = $this->db->query("SELECT table_name AS t, column_name AS c, data_type AS d, extra AS e FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name <> 'schema_migrations' ORDER BY table_name, ordinal_position")->fetchAll();
        $or = [];
        foreach ($all as ['t' => $t, 'c' => $c, 'd' => $d, 'e' => $e]) {
            $or[$t] ??= [];
            if (stripos($e, 'GENERATED') === false) {
                $this->columns[$t][] = $c;
            }
            if (str_ends_with($d, 'int') && (preg_match('/(user|class|giver)_id$|_by$|^(actor|target|owner)_id$/', $c) || ($c === 'id' && in_array($t, ['users', 'classes'], true)))) {
                $or[$t][] = "$c BETWEEN " . self::LOW . ' AND ' . self::HIGH;
            } elseif ($c === 'id') {
                $or[$t][] = 'id > ' . (int) $this->db->query("SELECT COALESCE(MAX(id), 0) FROM $t WHERE id < " . self::LOW)->fetchColumn();
            } elseif ($c === 'answer_id') {
                $or[$t][] = 'answer_id IN (SELECT id FROM answer_events WHERE user_id BETWEEN ' . self::LOW . ' AND ' . self::HIGH . ')';
            }
        }
        foreach ($or as $t => $any) {
            $this->mine[$t] = in_array($t, self::WHOLE, true) ? '1 = 1' : implode(' OR ', $any);
        }
        unset($this->mine['skills'], $this->mine['skill_standards']);
        $this->mine = array_filter($this->mine);
    }

    private function remove(): void
    {
        $range = 'BETWEEN ' . self::LOW . ' AND ' . self::HIGH;
        foreach (['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats'] as $t) {
            $this->db->exec("DELETE FROM $t WHERE {$this->mine[$t]}");
        }
        // The coin ledger refuses a plain DELETE; with the account its rows go by themselves.
        $this->db->exec("DELETE FROM classes WHERE id $range OR owner_user_id $range");
        $this->db->exec("DELETE FROM users WHERE id $range");
        foreach (array_diff(array_keys($this->mine), ['users', 'classes', 'wallet_ledger', 'answer_events', 'game_sessions', 'answer_details']) as $t) {
            $this->db->exec("DELETE FROM $t WHERE {$this->mine[$t]}");
        }
    }

    /** From now on nearly every change fails inside the database, with words that must not come out. */
    public function break(): void
    {
        $this->db->exec("CREATE TRIGGER gate_break BEFORE INSERT ON audit_log FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SELECT gate_secret FROM users in /home/kid/snowday-app/src/Core/Db.php'");
    }

    public function unbreak(): void
    {
        $this->db->exec('DROP TRIGGER IF EXISTS gate_break');
    }

    /** @param list<array<string,mixed>> $rows */
    public function insert(string $table, array $rows): void
    {
        foreach ($rows as $row) {
            $row = array_intersect_key($row, array_flip($this->columns[$table]));
            $this->db->prepare("INSERT INTO $table (`" . implode('`, `', array_keys($row)) . '`) VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
        }
    }

    public static function id(string $key): int
    {
        return self::LOW + (str_starts_with($key, 'class ') ? self::CLASSES[substr($key, 6)][0] : self::PEOPLE[$key][0]);
    }

    /** The public id: "gate" and letters, 12 signs. */
    public static function pid(string $key): string
    {
        return 'gate' . substr(strtr(hash('sha256', $key), '01l', 'xyz'), 0, 8);
    }

    private function make(): void
    {
        $now = gmdate('Y-m-d H:i:s');
        $this->insert('app_kv', [...array_values(array_filter($this->before['app_kv'], fn ($r) => !preg_match('/^(flag|move|nonce)\./', $r['k']))), ['k' => 'flag.accounts_mode', 'v' => 'optional', 'updated_at' => $now]]);
        foreach (self::PEOPLE as $key => [$n, $role, $more]) {
            $adult = $role !== 'student';
            $email = "$key@gate-school.example";
            $this->insert('users', [$more + ['id' => self::LOW + $n, 'public_id' => self::pid($key), 'google_sub' => 'seed-gate-' . str_replace('_', '-', $key), 'role' => $role,
                'role_source' => $adult ? 'question' : 'domain', 'approval' => 'none', 'email' => $adult ? $email : null, 'email_hmac' => Identity::fingerprintOf($email, $this->config),
                'email_domain' => 'gate-school.example', 'hd' => 'gate-school.example', 'display_name' => self::NAMES[$key], 'created_at' => $now]]);
            $adult || $this->insert('wallets', [['user_id' => self::LOW + $n, 'balance' => 0, 'updated_at' => $now]]);
        }
        $this->insert('app_kv', [['k' => 'flag.picture_login', 'v' => 'on', 'updated_at' => $now]]);
        foreach (self::PICTURES as $key => $pictures) {
            $this->insert('roster_credentials', [['user_id' => self::id($key), 'pin_pictures' => \SnowDay\Auth\Pictures::seal($pictures, self::id($key), $this->config), 'rotated_at' => $now]]);
        }
        foreach (self::CLASSES as $key => [$n, $name, $code]) {
            $owner = self::id($key === 'b' ? 'teacher_other' : 'teacher');
            $class = self::LOW + $n;
            $this->insert('classes', [['id' => $class, 'public_id' => self::pid("class $key"), 'owner_user_id' => $owner, 'name' => $name, 'grade' => 3, 'join_code' => $code, 'join_mode' => 'open', 'login_mode' => 'both',
                'domain_lock' => 'any', 'org_hd' => 'gate-school.example', 'tz' => 'America/Indiana/Indianapolis', 'school_year' => (int) gmdate('Y') - ((int) gmdate('n') < 7 ? 1 : 0), 'created_at' => $now, 'updated_at' => $now]]);
            $staff = [[$owner, 'owner'], ...($key === 'b' ? [] : [[self::id('coteacher'), 'coteacher']]), ...($key === 'a' ? [[self::id('viewer'), 'viewer']] : [])];
            $this->insert('class_staff', array_map(fn ($s) => ['class_id' => $class, 'user_id' => $s[0], 'staff_role' => $s[1], 'added_by' => $owner, 'added_at' => $now], $staff));
            $this->insert('class_settings', [['class_id' => $class, 'appearance_grade' => 3, 'q_grade_math' => $key === 'b' ? 2 : 4, 'q_grade_ela' => 3, 'game_json' => json_encode(['qCount' => $key === 'b' ? 5 : 3]), 'updated_by' => $owner, 'updated_at' => $now]]);
        }
        foreach ([['a', 'student', 'active'], ['a', 'classmate', 'active'], ['a', 'asking', 'pending'], ['a', 'taken_out', 'removed'], ['b', 'student_other', 'active'], ['b', 'vanished', 'active'],
            ['a2', 'oak_child', 'active'], ['a', 'pictures_a', 'active'], ['a2', 'pictures_a2', 'active'], ['b', 'pictures_b', 'active']] as [$class, $who, $status]) {
            $this->insert('enrollments', [['class_id' => self::id("class $class"), 'user_id' => self::id($who), 'status' => $status, 'joined_at' => $now,
                'ended_at' => $status === 'removed' ? $now : null, 'end_reason' => $status === 'removed' ? 'teacher_removed' : null]]);
        }
        // Each child plays differently, so that one child's settings in another's reply show.
        foreach ([['a', 'student', 4, ['calmMode' => true], ['largePrint' => 'large']], ['a', 'classmate', 5, ['roamLimit' => 480], ['largePrint' => 'xlarge']], ['b', 'student_other', 1, ['roamLimit' => 120], ['dyslexia' => true]]] as [$class, $who, $grade, $game, $access]) {
            $this->insert('student_settings', [['class_id' => self::id("class $class"), 'user_id' => self::id($who), 'q_grade_math' => $grade, 'game_json' => json_encode($game), 'access_json' => json_encode($access), 'updated_at' => $now]]);
        }
        $later = gmdate('Y-m-d H:i:s', time() + 86400 * 30);
        $this->insert('teacher_codes', [['id' => self::ROW, 'code_hash' => TeacherCodes::hash(self::TEACHER_CODE, $this->config), 'code_hint' => 'TEQQ', 'label' => 'gate', 'grants_kind' => 'teacher', 'max_uses' => 5,
            'expires_at' => $later, 'created_by' => self::id('owner'), 'created_at' => $now]]);
        $this->insert('role_preassignments', [['id' => self::ROW, 'email_hmac' => Identity::fingerprintOf('preset@gate-school.example', $this->config), 'email_hint' => 'pr…@gate-school.example', 'role' => 'teacher',
            'approval' => 'approved', 'created_by' => self::id('owner'), 'created_at' => $now, 'expires_at' => $later]]);
        $this->insert('domain_rules', [['id' => self::ROW, 'domain' => 'gate-kids.example', 'outcome' => 'student', 'note' => 'gate', 'created_by' => self::id('owner'), 'created_at' => $now]]);
    }

    private function signEverybodyIn(): void
    {
        foreach (array_keys(self::PEOPLE) as $key) {
            if (isset(self::PICTURES[$key]) || $key === 'oak_child') {
                continue;                            // they are only there to be seen, or not
            }
            $b = new Browser($this->api);
            $r = $b->call('POST', '/auth/test', ['google_id' => 'seed-gate-' . str_replace('_', '-', $key)]);
            $r['status'] === 200 || throw new RuntimeException("$key cannot sign in: {$r['text']}");
            $this->callers[$key] = ['cookie' => "sd={$b->cookies['sd']}", 'csrf' => $b->csrf];
        }
        // Signed in once more, longer than 10 minutes ago.
        $b = new Browser($this->api);
        $b->call('POST', '/auth/test', ['google_id' => 'seed-gate-owner']);
        $this->callers['owner_stale'] = ['cookie' => "sd={$b->cookies['sd']}", 'csrf' => $b->csrf];
        $this->db->exec("UPDATE sessions SET elevated_until = NULL WHERE token_hash = UNHEX('" . hash('sha256', $b->cookies['sd']) . "')");
        // Sessions that must be dead: signed out, ran out, paused, closed, account gone.
        $r = $this->send('POST', '/auth/logout', 'ended', []);
        $r['status'] === 204 || throw new RuntimeException('signing out does not work');
        $this->db->exec("UPDATE sessions SET abs_expires_at = '2020-01-01', idle_expires_at = '2020-01-01' WHERE user_id = " . self::id('expired'));
        $this->db->exec("UPDATE users SET status = 'suspended' WHERE id = " . self::id('blocked'));
        $this->db->exec("UPDATE users SET status = 'deleted', deleted_at = UTC_TIMESTAMP() WHERE id = " . self::id('closed'));
        $this->db->exec('DELETE FROM users WHERE id = ' . self::id('vanished'));
        // Somebody whose role question is open.
        $b = new Browser($this->api);
        $r = $b->google($this->google, ['sub' => 'gate-pre', 'email' => 'new.person@gate-other.example', 'hd' => 'gate-other.example']);
        ($r['json']['state'] ?? '') === 'needs_role' || throw new RuntimeException("the role question does not come: {$r['text']}");
        $this->callers['pre'] = ['cookie' => implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($b->cookies), $b->cookies)), 'csrf' => $b->csrf];
        $this->callers['signed_out'] = ['cookie' => '', 'csrf' => ''];
        // A player without an account, with whatever may lie in an old browser.
        $this->callers['guest'] = ['cookie' => 'sd=' . str_repeat('ab', 32) . '; theme=1', 'csrf' => str_repeat('cd', 32)];
    }

    /** Remember the state that back() returns to. */
    private function keep(): void
    {
        $this->db->exec('DELETE FROM rate_limits');
        foreach ($this->mine as $table => $where) {
            $this->picture[$table] = $this->db->query("SELECT * FROM $table WHERE $where")->fetchAll();
        }
    }

    public function back(): void
    {
        $this->db->beginTransaction();
        $this->remove();
        $this->db->exec('SET FOREIGN_KEY_CHECKS = 0');
        foreach ($this->picture as $table => $rows) {
            $this->insert($table, $rows);
        }
        $this->db->exec('SET FOREIGN_KEY_CHECKS = 1');
        $this->db->commit();
    }

    /**
     * The gate's rows as text, to see whether a refused call changed something after all. Without what a refusal may write: the log,
     * the counters of tries, "still here" times. @param list<string> $only people: only their rows
     */
    public function state(array $only = []): array
    {
        $out = [];
        $ids = implode(', ', array_map(self::id(...), $only));
        foreach ($this->mine as $table => $where) {
            if (in_array($table, ['audit_log', 'rate_limits', 'client_errors'], true)) {
                continue;
            }
            if ($only) {
                $column = $table === 'users' ? 'id' : 'user_id';
                if (!in_array($column, $this->columns[$table], true)) {
                    continue;
                }
                $where = "$column IN ($ids)";
            }
            foreach ($this->db->query("SELECT * FROM $table WHERE $where")->fetchAll() as $row) {
                if ($table === 'app_kv' && preg_match('/^(nonce|move)\./', $row['k'])) {
                    continue;
                }
                unset($row['last_seen_at'], $row['idle_expires_at'], $row['last_active_day'], $row['last_login_at']);
                $out[] = "$table " . json_encode(array_map(fn ($v) => is_string($v) && !mb_check_encoding($v, 'UTF-8') ? bin2hex($v) : $v, $row));
            }
        }
        sort($out);
        return $out;
    }

    /**
     * One request, with nothing added that is not asked for. $body: an array goes as JSON, a text as it is, null = none.
     * @param array{origin?:?string, type?:?string, csrf?:?string, cookie?:string, headers?:list<string>} $change
     * @return array{status:int, headers:array<string,string>, text:string, json:mixed}
     */
    public function send(string $method, string $path, string $caller, array|string|null $body = null, array $change = []): array
    {
        $this->calls++;
        $as = $this->callers[$caller];
        $site = substr($this->api, 0, -strlen('/api/v1'));
        $lines = array_filter([
            'Origin' => array_key_exists('origin', $change) ? $change['origin'] : ($method === 'GET' ? null : $site),
            'Content-Type' => array_key_exists('type', $change) ? $change['type'] : ($body === null ? null : 'application/json'),
            'X-SD-CSRF' => array_key_exists('csrf', $change) ? $change['csrf'] : $as['csrf'],
            'Cookie' => trim($as['cookie'] . '; ' . ($change['cookie'] ?? ''), '; '),
        ], fn ($v) => $v !== null && $v !== '');
        $headers = array_map(fn ($k, $v) => "$k: $v", array_keys($lines), $lines);
        isset($lines['Content-Type']) || $headers[] = 'Content-Type:';              // curl adds one of its own otherwise
        $got = [];
        $c = curl_init($this->api . $path);
        curl_setopt_array($c, [CURLOPT_PATH_AS_IS => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60, CURLOPT_NOBODY => $method === 'HEAD',
            CURLOPT_HTTPHEADER => [...$headers, ...($change['headers'] ?? []), 'Expect:'],
            CURLOPT_HEADERFUNCTION => static function ($c, string $line) use (&$got): int {
                if (str_contains($line, ':')) {
                    [$k, $v] = explode(':', $line, 2);
                    $k = strtolower($k);
                    $got[$k] = (isset($got[$k]) ? $got[$k] . "\n" : '') . trim($v);
                }
                return strlen($line);
            }] + ($body === null ? [] : [CURLOPT_POSTFIELDS => is_array($body) ? json_encode($body ?: new stdClass()) : $body]));
        $text = (string) curl_exec($c);
        return ['status' => curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'headers' => $got, 'text' => $text, 'json' => json_decode($text, true)];
    }

    /** @return array<string,list<string>> "student" or "class a" => the words that give them away */
    private static function marks(): array
    {
        static $marks = [];
        if (!$marks) {
            foreach (self::PEOPLE as $key => $_) {
                $marks[$key] = [self::NAMES[$key], self::pid($key), "$key@gate-school.example"];
            }
            foreach (self::CLASSES as $key => [, $name, $code]) {
                $marks["class $key"] = [$name, self::pid("class $key"), $code, substr($code, 0, 3) . '-' . substr($code, 3)];
            }
        }
        return $marks;
    }

    private const HEX32 = '/^[0-9a-f]{32}$/D';

    /**
     * The places of a reply that are random by design: once in many runs one of them holds the seven digits of somebody's number
     * by chance. Each is left out only while it looks exactly as here, so a number put there on purpose ("req-7700021") is still found.
     */
    private const RANDOM = [
        'header' => [
            'x-request-id' => '/^[0-9a-f]{12}$/D',                       // Core/App.php: six random bytes, to find a call in the log
            'etag' => '/^(?:W\/)?"[0-9a-f]{12,64}"$/D',                  // Settings/ConfigCall.php: a fingerprint of the settings
        ],
        'cookie' => [
            'sd' => '/^[0-9a-f]{64}$/D',                                 // Auth/CookieSessions.php: the secret of the session
            'sd_nonce' => '/^\d{10}\.[0-9a-f]{64}$/D',                 // Auth/Nonce.php: a time, and the seal of the number of one try to sign in
            'sd_mail' => '/^\d{10}\.[A-Za-z0-9_-]{38,600}$/D',           // Auth/SealedAddress.php: a time and an encrypted text
        ],
        'json' => [
            'csrf' => '/^[0-9a-f]{64}$/D',                               // Auth/CookieSessions.php: a fingerprint with a secret key
            'nonce' => self::HEX32,                                      // Auth/Nonce.php
            'token' => self::HEX32,                                      // Classes/MoveToken.php: the "yes" for one move
            'handle' => '/^[A-Za-z0-9_-]{16,40}$/D',                     // Auth/Roster.php: a time, random bytes and a fingerprint
        ],
    ];

    /** The somebody whose number stands at the beginning or the end of this value, or null. There chance hardly ever puts one. */
    private static function atAnEnd(string $v): ?string
    {
        $v = trim($v, 'W/"');
        foreach ([...array_keys(self::PEOPLE), ...array_map(fn ($k) => "class $k", array_keys(self::CLASSES))] as $who) {
            if (str_starts_with(ltrim($v, '0'), (string) self::id($who)) || str_ends_with($v, (string) self::id($who))) {
                return $who;
            }
        }
        return null;
    }

    /**
     * The random values in this reply that look as they should. Never one that is a number with zeros in front. And, but for the request id,
     * which is new for every call and would do so by chance too often, never one that begins or ends with somebody's number.
     * @return list<string>
     */
    private static function random(array $r): array
    {
        $out = [];
        $take = function (string $kind, string $name, mixed $v) use (&$out): void {
            $shape = self::RANDOM[$kind][$name] ?? null;
            if ($shape !== null && is_string($v) && preg_match($shape, $v) && !preg_match('/^0*77\d{5}$/D', $v)
                && ($name === 'x-request-id' || self::atAnEnd($v) === null)) {
                $out[] = $v;
            }
        };
        foreach ($r['headers'] as $name => $v) {
            $take('header', $name, $v);
        }
        foreach (explode("\n", $r['headers']['set-cookie'] ?? '') as $line) {
            if (preg_match('/^(?:__(?:Host|Secure)-)?(\w+)=([^;]*)/', $line, $m)) {
                $take('cookie', $m[1], $m[2]);
            }
        }
        $json = [$r['json']];
        array_walk_recursive($json, fn (mixed $v, string|int $name) => $take('json', (string) $name, $v));
        return $out;
    }

    /**
     * What this reply says that this caller may not know. @param list<string> $also people and classes the call may name as well
     * @param bool $classA the call was about class A alone @param bool $pictures the reply may show pictures, of children of that class
     * @return list<string>
     */
    public function leaks(array $r, string $caller, array $also = [], bool $classA = false, bool $pictures = false): array
    {
        $headers = $r['headers'];
        unset($headers['date'], $headers['content-length'], $headers['host']);
        $text = $r['text'] . "\n" . json_encode($r['json'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n" . implode("\n", $headers);
        $found = [];
        $owner = in_array($caller, ['owner', 'owner_stale'], true) && $r['status'] < 300;
        $knows = [...array_diff(self::KNOWS[$caller] ?? [], $classA ? self::NOT_A : []), ...$also];
        // Any row of three or four pictures, whoever's: only where the interface shows them, and then never those of another class.
        $names = implode('|', array_keys(\SnowDay\Auth\Pictures::LIST));
        if (!$pictures && preg_match("/\\b($names)\\W{1,4}($names)\\W{1,4}($names)\\b/i", $text, $m)) {
            $found[] = "pictures: \"$m[0]\"";
        }
        foreach (self::PICTURES as $who => $row) {
            if (!in_array($who, $knows, true) && preg_match('/' . implode('\W+', $row) . '/i', $text)) {
                $found[] = "the pictures of $who";
            }
        }
        foreach (self::marks() as $who => $words) {
            if (!$owner && !in_array($who, $knows, true)) {
                foreach ($words as $word) {
                    preg_match('/(?<![\w.+-])' . preg_quote($word, '/') . '(?!\w)/iu', $text) && $found[] = "\"$word\" ($who)";
                }
            }
        }
        foreach ([$headers['etag'] ?? '', ...(preg_match_all('/(?<==)[^;\s]{12,}/', $headers['set-cookie'] ?? '', $all) ? $all[0] : [])] as $value) {
            $who = self::atAnEnd($value);
            $who === null || $found[] = 'the internal number ' . self::id($who) . " ($who) at one end of \"" . substr($value, 0, 80) . '"';
        }
        $json = [$r['json']];
        array_walk_recursive($json, function (mixed $v, string|int $name) use (&$found): void {
            $who = is_string($v) && isset(self::RANDOM['json'][$name]) ? self::atAnEnd($v) : null;
            $who === null || $found[] = 'the internal number ' . self::id($who) . " ($who) at one end of \"$name\"";
        });
        foreach (self::random($r) as $value) {       // the whole value only, not a longer word that begins like it
            $text = preg_replace('/(?<![\w.-])' . preg_quote($value, '/') . '(?![\w.-])/', '(random)', $text);
        }
        if (preg_match('/(?<![\w.-])77\d{5}(?![\w-])/', $text, $m) && !($owner && (int) $m[0] >= self::ROW)) {
            $found[] = "the internal number $m[0]";
        }
        // The gate's own numbers also inside a longer word, in any header, a cookie and X-Request-Id: "req-7700021", "u7700021".
        foreach ([...array_keys(self::PEOPLE), ...array_map(fn ($k) => "class $k", array_keys(self::CLASSES))] as $who) {
            if (preg_match('/[\w.-]*(?<!\d)0*' . self::id($who) . '(?!\d)[\w.-]*/', $text, $m)) {
                $found[] = 'the internal number ' . self::id($who) . " ($who)" . ($m[0] === (string) self::id($who) ? '' : ' in "' . substr($m[0], 0, 80) . '"');
            }
        }
        $adult = in_array($caller, ['teacher', 'coteacher', 'viewer', 'teacher_other', 'waiting', 'refused'], true);
        $own = $adult ? "$caller@gate-school.example" : ($caller === 'pre' ? 'new.person@gate-other.example' : '');
        foreach (preg_match_all('/[\w.+-]+@[\w-]+\.[\w.]+/u', $text, $all) && !$owner ? array_unique($all[0]) : [] as $address) {
            $address === $own || $found[] = "the address $address";
        }
        foreach (['google_sub', 'seed-gate-', 'token_hash', 'csrf_secret', 'email_hmac'] as $word) {
            stripos($text, $word) === false || $found[] = "\"$word\"";
        }
        return [...$found, ...self::innards($text)];
    }

    /** SQL, a path or a stack trace: what the server is made of. In no reply, least of all in a 500. @return list<string> */
    public static function innards(string $text): array
    {
        $found = [];
        foreach (['/SQLSTATE/i', '/\bSELECT\b.{1,300}\bFROM\b/is', '/\b(INSERT|REPLACE)\s+INTO\b/i', '/\bUPDATE\s+`?\w+`?\s+SET\b/i', '/\bDELETE\s+FROM\b/i', '/syntax to use near/i', '/\.php\b/i',
            '~(?<![\w:/.])/(?:home|var|tmp|usr|opt|srv|run|etc|root)/~i', '/stack trace|^#\d+ /im', '/\bPDO\w*|\bmysqli?\b|MariaDB/i', '~SnowDay\\\\~', '/(Fatal|Parse) error|Uncaught/i', '/ on line \d+/i'] as $sign) {
            preg_match($sign, $text, $m) && $found[] = 'something of the server\'s inside: "' . mb_substr(trim($m[0]), 0, 60) . '"';
        }
        return $found;
    }
}
