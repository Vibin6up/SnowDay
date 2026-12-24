<?php
/* For the tests of the owner's calls: accounts called seed-ow-..., signed in with the local test sign-in or a pretend Google.
   Everything made here is removed at the end, and settings that were there come back. */
declare(strict_types=1);
require_once __DIR__ . '/../auth/helpers.php';

final class Office
{
    public readonly PDO $admin;
    public readonly string $config;
    public readonly PretendGoogle $google;
    /** @var list<string> several web servers, because PHP's own answers one request at a time */
    public array $sites = [];
    public readonly string $folder;
    /** @var array<string,int> table => the highest id from before */
    private array $last = [];
    private array $kept;
    private array $rules;

    public function __construct(int $servers = 1)
    {
        $values = require test_config_path();
        $this->admin = sd_pdo($values, 'migrate');
        $this->google = new PretendGoogle('k1');
        $this->folder = sys_get_temp_dir() . '/snowday-owner-' . bin2hex(random_bytes(6));
        mkdir($this->folder, 0700);
        $this->config = "$this->folder/config.php";
        file_put_contents($this->config, '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $this->google->keySet(),
            'owner_email' => 'the.boss@example.test'] + $values, true) . ';');
        putenv("SNOWDAY_CONFIG=$this->config");
        foreach (['audit_log', 'sessions', 'teacher_codes', 'role_preassignments'] as $table) {
            $this->last[$table] = (int) $this->admin->query("SELECT COALESCE(MAX(id), 0) FROM $table")->fetchColumn();
        }
        $this->kept = $this->admin->query("SELECT * FROM app_kv WHERE k LIKE 'flag.%'")->fetchAll();
        $this->rules = $this->admin->query('SELECT * FROM domain_rules')->fetchAll();
        $this->clear();
        register_shutdown_function(function (): void {
            $this->clear();
            foreach (['app_kv' => $this->kept, 'domain_rules' => $this->rules] as $table => $rows) {
                foreach ($rows as $row) {
                    $this->run("INSERT INTO $table (" . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')', array_values($row));
                }
            }
            exec('rm -rf ' . escapeshellarg($this->folder));
        });
        $this->flag('accounts_mode', 'optional');
        while (count($this->sites) < $servers) {
            $this->sites[] = test_server($this->config);
        }
    }

    private function clear(): void
    {
        $a = $this->admin;
        $a->exec("DELETE FROM app_kv WHERE k LIKE 'flag.%' OR k LIKE 'nonce.%'");
        $a->exec('DELETE FROM domain_rules');
        $a->exec('DELETE FROM schools');
        $a->exec("DELETE c FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE 'seed-ow-%'");
        $a->exec("DELETE FROM users WHERE google_sub LIKE 'seed-ow-%' OR (auth_type = 'roster' AND display_name LIKE 'Ow %')");
        foreach ($this->last as $table => $id) {
            $a->exec("DELETE FROM $table WHERE id > $id");
        }
        $this->forgive();
    }

    /** Forget all counted tries. */
    public function forgive(): void
    {
        $this->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'teacher_code%' OR bucket LIKE 'auth_google%'");
    }

    public function flag(string $name, string $v): void
    {
        $this->run('REPLACE INTO app_kv VALUES (?, ?, UTC_TIMESTAMP())', ["flag.$name", $v]);
    }

    public function run(string $sql, array $v = []): void
    {
        $this->admin->prepare($sql)->execute($v);
    }

    /** First row of a query, or []. */
    public function row(string $sql, array $v = []): array
    {
        $st = $this->admin->prepare($sql);
        $st->execute($v);
        return $st->fetch() ?: [];
    }

    public function user(string $name): array
    {
        return $this->row('SELECT * FROM users WHERE google_sub = ?', ["seed-ow-$name"]);
    }

    /** An account as sign-in leaves it: a waiting teacher unless said otherwise. $more: columns of users. */
    public function make(string $name, string $role = 'teacher', array $more = []): array
    {
        $adult = $role !== 'student';
        $config = SnowDay\Core\PrivateConfig::load(dirname(__DIR__, 2), '');
        $row = $more + ['public_id' => SnowDay\Auth\Accounts::publicId(), 'google_sub' => "seed-ow-$name", 'role' => $role, 'role_source' => $adult ? 'question' : 'domain',
            'approval' => $adult ? 'pending' : 'none', 'email' => $adult ? "$name@school.example" : null, 'hd' => 'school.example', 'email_domain' => 'school.example',
            'email_hmac' => SnowDay\Auth\Identity::fingerprintOf("$name@school.example", $config), 'display_name' => 'Maya R.', 'created_at' => gmdate('Y-m-d H:i:s')];
        $this->run('INSERT INTO users (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')', array_values($row));
        return $row;
    }

    public function person(string $name, string $role = 'teacher', array $more = []): Browser
    {
        $this->make($name, $role, $more);
        return $this->signIn("seed-ow-$name");
    }

    public function signIn(string $sub): Browser
    {
        $b = $this->browser();
        $r = $b->call('POST', '/auth/test', ['google_id' => $sub]);
        $r['status'] === 200 || throw new RuntimeException("$sub cannot sign in: {$r['text']}");
        return $b;
    }

    public function browser(): Browser
    {
        return new Browser($this->sites[0] . '/api/v1');
    }

    /** The first sign-in of a new person, through Google. */
    public function arrive(string $name, string $email, ?string $hd): array
    {
        return $this->browser()->google($this->google, ['sub' => "seed-ow-$name", 'email' => $email, 'hd' => $hd]);
    }

    /** A class, by hand: the calls for classes are another package. */
    public function classOf(string $teacher, string $name): int
    {
        $owner = $this->user($teacher)['id'];
        $this->run("INSERT INTO classes (public_id, owner_user_id, name, grade, tz, school_year, created_at, updated_at) VALUES (?, ?, ?, 3, 'UTC', 2026, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
            [SnowDay\Auth\Accounts::publicId(), $owner, $name]);
        $id = (int) $this->admin->lastInsertId();
        $this->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'owner', UTC_TIMESTAMP())", [$id, $owner]);
        return $id;
    }

    public function audits(string $action): int
    {
        return (int) $this->row('SELECT COUNT(*) AS n FROM audit_log WHERE id > ? AND action = ?', [$this->last['audit_log'], $action])['n'];
    }

    /** The number of the last line of the log from before this test: the copy may have older ones, of other tests or of somebody trying things. */
    public function before(): int
    {
        return $this->last['audit_log'];
    }

    /** @return string every audit line of this test, as text */
    public function auditText(): string
    {
        return json_encode($this->admin->query("SELECT action, target_type, target_id, details FROM audit_log WHERE id > {$this->last['audit_log']}")->fetchAll());
    }

    public function logText(): string
    {
        return implode('', array_map('file_get_contents', [...glob("$this->folder/logs/*") ?: [], ...glob("$this->folder/*.log") ?: []]));
    }

    /**
     * Sends all at the same moment, spread over the web servers. @param list<array{Browser, string, string, array}> $calls
     * $later is done one second after they were sent.
     * @return list<array{status:int, text:string, json:mixed}>
     */
    public function together(array $calls, ?callable $later = null): array
    {
        $multi = curl_multi_init();
        $all = [];
        foreach ($calls as $i => [$who, $method, $path, $body]) {
            $site = $this->sites[$i % count($this->sites)];
            $c = curl_init("$site/api/v1$path");
            curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60, CURLOPT_POSTFIELDS => json_encode($body ?: new stdClass()),
                CURLOPT_HTTPHEADER => ['Content-Type: application/json', "Origin: $site", "X-SD-CSRF: $who->csrf", 'Cookie: ' . implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($who->cookies), $who->cookies)), 'Expect:']]);
            curl_multi_add_handle($multi, $c);
            $all[] = $c;
        }
        $sent = microtime(true);
        do {
            curl_multi_exec($multi, $running);
            curl_multi_select($multi, 0.1);
            if ($later !== null && microtime(true) > $sent + 1) {
                $later();
                $later = null;
            }
        } while ($running || $later !== null);
        return array_map(function ($c): array {
            $text = (string) curl_multi_getcontent($c);
            return ['status' => curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'text' => $text, 'json' => json_decode($text, true)];
        }, $all);
    }
}
