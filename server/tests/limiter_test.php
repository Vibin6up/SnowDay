<?php
/* Core/RateLimiter.php at the edge of a window, and the clock that tests may hold still. */
declare(strict_types=1);
require __DIR__ . '/lib.php';
putenv('SNOWDAY_CONFIG=' . test_config_path());

use SnowDay\Core\{ApiError, Db, PrivateConfig, RateLimiter};

$db = new Db(PrivateConfig::load(dirname(__DIR__), ''));
$limits = new RateLimiter($db, str_repeat('p', 32), RateLimiter::testClock('local'));
$forget = fn () => $db->run("DELETE FROM rate_limits WHERE bucket LIKE '%:limiter-test'");
register_shutdown_function($forget);
$forget();
/** How many of $n tries go through, and the wait the last refusal names. */
$try = function (string $rule, int $n) use ($limits): array {
    $through = $wait = 0;
    for ($i = 0; $i < $n; $i++) {
        try {
            $limits->hit($rule, 'limiter-test');
            $through++;
        } catch (ApiError $e) {
            $wait = $e->retryAfter;
        }
    }
    return [$through, $wait];
};

echo "- a window is a minute (hour, day) of the clock\n";
$noon = intdiv(time(), 86400) * 86400 + 43200;
hold_limits($noon + 59);
same([20, 1], $try('save', 25), 'in the last second of a minute: 20, and "wait one second"');
hold_limits($noon + 60);
same([20, 60], $try('save', 25), 'a second later 20 more: twice the number is the most that can come close together');
hold_limits($noon + 119);
same([0, 1], $try('save', 25), 'and not one more in that minute');
hold_limits($noon + 3599);
same([5, 1], $try('teacher_code', 6), 'guesses: five in the last second of an hour');
hold_limits($noon + 3600);
same(5, $try('teacher_code', 5)[0], 'five in the next');
foreach ([2, 3] as $hour) {
    hold_limits($noon + $hour * 3600);
    $try('teacher_code', 5);
}
hold_limits($noon + 4 * 3600);
same(0, $try('teacher_code', 5)[0], 'but twenty a day, however they are spread');

echo "- the clock of the limits\n";
let_limits_run();
$forget();
$limits->hit('save', 'limiter-test');
$start = (int) $db->one("SELECT window_start AS s FROM rate_limits WHERE bucket = 'save:60:limiter-test'")['s'];
ok(abs(time() - $start) <= 61, 'not held: the real time');
same([null, null], [RateLimiter::testClock('production'), RateLimiter::testClock('staging')], 'only a local copy can hold it, whatever the surroundings say');

finish();
