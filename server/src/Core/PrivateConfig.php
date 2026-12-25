<?php
declare(strict_types=1);

namespace SnowDay\Core;

require_once __DIR__ . '/../../bin/common.php';

/**
 * The private config, checked. The API does not start without a good one (PLAT-72).
 * Never name a source file config.php in any mix of capitals: .gitignore keeps that name out of the repository.
 */
final class PrivateConfig
{
    public readonly string $env;
    public readonly bool $https;
    public readonly ?string $googleClientId;
    /** @var list<string>|null the site's own addresses; null locally, where any port of this computer will do */
    public readonly ?array $origins;

    private function __construct(private readonly array $values, public readonly string $dir)
    {
        $env = $values['env'] ?? null;
        if (!in_array($env, ['local', 'staging', 'production'], true)) {
            throw new ConfigError('"env" must be local, staging or production.');
        }
        foreach (['email_pepper', 'ip_pepper', 'csrf_key'] as $key) {
            $v = $values[$key] ?? null;
            if (!is_string($v) || strlen($v) < 32 || str_contains($v, 'CHANGE_ME')) {
                throw new ConfigError("\"$key\" needs 32 or more random characters.");
            }
        }
        foreach (['dsn', 'user', 'password'] as $key) {
            $v = $values['db'][$key] ?? null;
            if (!is_string($v) || $v === '' || str_contains($v, 'CHANGE_ME')) {
                throw new ConfigError("\"db.$key\" is not filled in.");
            }
        }
        $this->https = ($values['cookie']['secure'] ?? true) !== false;
        if (!$this->https && $env !== 'local') {
            throw new ConfigError('"cookie.secure" may be false only when env is local.');
        }
        $origins = $values['origins'] ?? null;
        if ($env !== 'local') {
            if (!is_array($origins) || !$origins) {
                throw new ConfigError('"origins" must list the address of the site.');
            }
            foreach ($origins as $origin) {
                if (!is_string($origin) || !preg_match('~^https://[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?$~D', $origin)) {
                    throw new ConfigError('"origins" must look like https://game.example.test, in small letters with nothing after the name.');
                }
            }
            $this->origins = array_values($origins);
        } elseif (isset($values['lan_origins']) && is_array($values['lan_origins']) && $values['lan_origins'] !== []) {
            foreach ($values['lan_origins'] as $origin) {
                if (!is_string($origin) || !preg_match('~^http://(localhost|127\.0\.0\.1|\[::1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.local)(:\d{1,5})?$~Di', $origin)) {
                    throw new ConfigError('"lan_origins" may only contain local http:// loopback, RFC 1918, or .local origins.');
                }
            }
            $this->origins = array_map('strtolower', array_values($values['lan_origins']));
        } else {
            $this->origins = null;
        }
        $zone = $values['default_tz'] ?? null;
        if ($zone !== null && \SnowDay\Classes\ZoneNames::tidy($zone) === null) {
            throw new ConfigError('"default_tz" must be the name of a time zone, such as America/New_York.');
        }
        $this->env = $env;
        $id = (string) ($values['google_client_id'] ?? '');
        $this->googleClientId = $id === '' || str_contains($id, 'CHANGE_ME') ? null : $id;
    }

    /** @param string $app the folder holding src/ and bin/ */
    public static function load(string $app, string $webRoot): self
    {
        // Beside the code first, so staging and production can sit in one hosting account; then the home folder.
        $path = getenv('SNOWDAY_CONFIG') ?: '';
        if ($path === '') {
            $path = dirname($app) . '/snowday-private/config.php';
            $home = (string) getenv('HOME');
            if (!is_file($path) && $home !== '' && \sd_release($app) === null) {      // a release never takes one from elsewhere: it may be the other site's
                $path = "$home/snowday-private/config.php";
            }
        }
        $real = realpath($path);
        if ($real === false) {
            throw new ConfigError('no config file was found.');
        }
        $root = $webRoot === '' ? false : realpath($webRoot);
        if (($root !== false && str_starts_with($real, rtrim($root, '/') . '/'))
            || str_contains($real, '/public_html/')          // another site of the same account could serve it
            || \sd_config_is_exposed($real, (string) realpath($app))) {
            throw new ConfigError('the config file is where the web or the public repository could show it.');
        }
        // Nothing the file prints may go out: an empty line before <?php would be sent ahead of every header. And if the
        // file ends the program (exit, die), the answer is an empty 503, not a 200 that looks healthy.
        $web = !headers_sent();
        if ($web) {
            http_response_code(503);
        }
        ob_start(static fn (): string => '');
        try {
            $values = require $real;
        } catch (\Throwable) {
            $values = null;                                  // a typing mistake in the file; its text stays out of the log
        } finally {
            ob_end_clean();
        }
        if (!is_array($values)) {
            throw new ConfigError('the config file cannot be read.');
        }
        if ($web) {
            http_response_code(200);
        }
        $config = new self($values, dirname($real));
        $wrong = \sd_wrong_env($app, $config->env);
        return $wrong === null ? $config : throw new ConfigError($wrong);
    }

    /** One value by path, such as get('db', 'dsn'); null when it is not there. */
    public function get(string ...$path): mixed
    {
        $v = $this->values;
        foreach ($path as $key) {
            $v = is_array($v) ? ($v[$key] ?? null) : null;
        }
        return $v;
    }
}
