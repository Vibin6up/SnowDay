<?php
/* For the tests of classes: accounts made for the test, signed in with the local test sign-in, and requests sent at the same
   moment. Every account is called seed-tc-..., and everything it made is removed at the end. */
declare(strict_types=1);
require_once __DIR__ . '/../auth/helpers.php';

final class School
{
    public readonly PDO $admin;
    public readonly string $config;
    /** @var list<string> several web servers, because PHP's own answers one request at a time */
    public array $sites = [];
    private array $kept;
    /** The log lines of this test are those with a higher number. The copy may have older ones, of other tests or of somebody trying things. */
    public readonly int $lastAudit;
    private int $lastSession;

    public function __construct(int $servers = 1)
    {
        $this->config = test_config_path();
        $this->admin = sd_pdo(require $this->config, 'migrate');
        $this->kept = $this->admin->query("SELECT * FROM app_kv WHERE k LIKE 'flag.%'")->fetchAll();
        $this->lastAudit = (int) $this->admin->query('SELECT COALESCE(MAX(id), 0) FROM audit_log')->fetchColumn();
        $this->lastSession = (int) $this->admin->query('SELECT COALESCE(MAX(id), 0) FROM sessions')->fetchColumn();
        $this->clear();
        register_shutdown_function(function (): void {
            $this->clear();
            foreach ($this->kept as $row) {
                $this->admin->prepare('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, ?)')->execute([$row['k'], $row['v'], $row['updated_at']]);
            }
        });
        $this->flag('accounts_mode', 'optional');
        while (count($this->sites) < $servers) {
            $this->sites[] = test_server($this->config);
        }
    }

    private function clear(): void
    {
        $a = $this->admin;
        $a->exec("DELETE FROM app_kv WHERE k LIKE 'flag.%'");
        $mine = "(SELECT c.id FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE 'seed-tc-%')";
        foreach (['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats'] as $table) {
            $a->exec("DELETE FROM $table WHERE class_id IN $mine");
        }
        $a->exec("DELETE c FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub LIKE 'seed-tc-%'");
        $a->exec("DELETE FROM users WHERE google_sub LIKE 'seed-tc-%' OR (auth_type = 'roster' AND display_name LIKE 'Tc %')");
        $a->exec("DELETE FROM domain_rules WHERE note = 'classes-test'");
        $a->exec("DELETE FROM schools WHERE name LIKE 'Tc %' OR name LIKE '%.example'");
        $a->exec("DELETE FROM sessions WHERE id > $this->lastSession");
        $a->exec("DELETE FROM audit_log WHERE id > $this->lastAudit");
        $a->exec("DELETE FROM rate_limits WHERE bucket LIKE 'join:%' OR bucket LIKE 'class_move:%'");
        $a->exec("DELETE FROM app_kv WHERE k LIKE 'move.%'");
    }

    public function flag(string $name, string $v): void
    {
        $this->admin->prepare('REPLACE INTO app_kv VALUES (?, ?, UTC_TIMESTAMP())')->execute(["flag.$name", $v]);
    }

    /** First row of a query, or []. */
    public function row(string $sql, array $v = []): array
    {
        $st = $this->admin->prepare($sql);
        $st->execute($v);
        return $st->fetch() ?: [];
    }

    public function run(string $sql, array $v = []): void
    {
        $this->admin->prepare($sql)->execute($v);
    }

    /** Makes an account and signs it in. $more: columns of users. */
    public function person(string $name, string $role = 'student', array $more = []): Browser
    {
        $staff = $role !== 'student';
        $row = $more + ['public_id' => \SnowDay\Auth\Accounts::publicId(), 'google_sub' => "seed-tc-$name", 'role' => $role, 'role_source' => $staff ? 'question' : 'domain',
            'approval' => $staff ? 'approved' : 'none', 'email' => $staff ? "$name@school.example" : null, 'hd' => 'school.example', 'email_domain' => 'school.example',
            'display_name' => 'Maya R.', 'created_at' => gmdate('Y-m-d H:i:s')];
        $this->run('INSERT INTO users (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')', array_values($row));
        // Classes at home are opened for one parent at a time (D108). These tests are about what happens then; owner/schools_test.php has the closed door.
        $role === 'parent' && $this->run('INSERT INTO home_openings (user_id, opened_at) SELECT id, UTC_TIMESTAMP() FROM users WHERE google_sub = ?', ["seed-tc-$name"]);
        return $this->signIn("seed-tc-$name");
    }

    public function signIn(string $sub): Browser
    {
        $b = new Browser($this->sites[0] . '/api/v1');
        $r = $b->call('POST', '/auth/test', ['google_id' => $sub]);
        $r['status'] === 200 || throw new RuntimeException("$sub cannot sign in: {$r['text']}");
        return $b;
    }

    /** Removed from a class, or the class was archived: the child was signed out (P-07). The same browser signs in once more. */
    public function again(Browser $b, string $name): void
    {
        $b->call('GET', '/me')['status'] === 401 || ok(false, "$name was signed out");
        $b->cookies = [];
        $b->call('POST', '/auth/test', ['google_id' => "seed-tc-$name"]);
    }

    public function user(string $name): array
    {
        return $this->row('SELECT * FROM users WHERE google_sub = ?', ["seed-tc-$name"]);
    }

    public function idOf(array $class): int
    {
        return (int) $this->row('SELECT id FROM classes WHERE public_id = ?', [$class['id']])['id'];
    }

    public function enrollment(array $class, string $name): array
    {
        return $this->row('SELECT status, end_reason, ended_at, ended_by FROM enrollments WHERE class_id = ? AND user_id = ?', [$this->idOf($class), $this->user($name)['id']]);
    }

    /** How many classes the child is in now. */
    public function live(string $name): int
    {
        return (int) $this->row("SELECT COUNT(*) AS n FROM enrollments WHERE user_id = ? AND status = 'active'", [$this->user($name)['id']])['n'];
    }

    /**
     * Sends all at the same moment, spread over the web servers. @param list<array{Browser, string, string, array}> $calls
     * @return list<array{status:int, json:mixed}>
     */
    public function together(array $calls): array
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
        do {
            curl_multi_exec($multi, $running);
            curl_multi_select($multi, 0.1);
        } while ($running);
        return array_map(fn ($c) => ['status' => curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'json' => json_decode((string) curl_multi_getcontent($c), true)], $all);
    }
}

/** Enters a code and says yes to the question when it comes. */
function move(Browser $b, string $code): array
{
    $r = $b->call('POST', '/me/class/join', ['code' => $code]);
    return isset($r['json']['error']['fields']['token']) ? $b->call('POST', '/me/class/join', ['code' => $code, 'confirm_move' => $r['json']['error']['fields']['token']]) : $r;
}

/** [status, code or state] */
function said(array $r): array
{
    return [$r['status'], $r['json']['error']['code'] ?? $r['json']['state'] ?? null];
}
