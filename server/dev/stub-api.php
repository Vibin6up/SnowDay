<?php
/* LOCAL ONLY stand-in for the API: answers GET /api/v1/health so the environment can be checked end to end.
   server/dev-router.php stops using it as soon as api/index.php exists (P-03). Delete it then. */
declare(strict_types=1);
require __DIR__ . '/../bin/common.php';

function stub_reply(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET' || parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) !== '/api/v1/health') {
    stub_reply(404, ['error' => ['code' => 'not_found', 'message' => 'That is not here.']]);
    return;
}
try {
    $pdo = sd_pdo(sd_config());
    $hasTable = $pdo->query("SELECT COUNT(*) FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'schema_migrations'")->fetchColumn();
    $migration = $hasTable ? $pdo->query('SELECT MAX(version) FROM schema_migrations')->fetchColumn() : null;
    stub_reply(200, ['ok' => true, 'db' => true, 'migration' => $migration ?: null, 'cron_age_s' => null]);
} catch (Throwable $e) {
    error_log('health: ' . $e->getMessage());   // the reason stays in the log, never in the reply
    stub_reply(503, ['ok' => false, 'db' => false, 'migration' => null, 'cron_age_s' => null]);
}
