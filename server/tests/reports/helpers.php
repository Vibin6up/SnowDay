<?php
/* For the report tests: the two made-up classes of server/seed/reports.php, loaded when they are not there and then taken out again. */
declare(strict_types=1);
require_once __DIR__ . '/../sync/helpers.php';
require_once __DIR__ . '/../../seed/reports.php';

/** Is the question level K in this database? */
function report_school(School $s): bool
{
    ini_set('memory_limit', '512M');
    // Always made anew: what stands there may be from another day. When it was there before, it stays there after.
    $was = $s->row("SELECT id FROM users WHERE google_sub = 'seed-report-teacher'") !== [];
    $got = seed_reports($s->admin, new DateTimeImmutable('now', new DateTimeZone(SEED_TZ)));
    $was || register_shutdown_function(fn () => seed_reports_remove($s->admin));
    return $got['k'];
}

final class ReportSchool
{
    public Browser $teacher;
    /** @var array{aurora:string, blizzard:string} the public ids */
    public array $rooms = [];

    public function __construct(public readonly School $s)
    {
        $this->teacher = $s->signIn('seed-report-teacher');
        foreach ($this->teacher->call('GET', '/teacher/classes')['json']['classes'] as $c) {
            $this->rooms[$c['name'] === 'Aurora Room' ? 'aurora' : 'blizzard'] = $c['id'];
        }
    }

    public function kid(int $n): array
    {
        return $this->s->row('SELECT * FROM users WHERE google_sub = ?', [sprintf('seed-report-%03d', $n)]);
    }

    /** One report. $q: the filters. */
    public function get(string $room, string $what, array $q = [], ?Browser $as = null): array
    {
        return ($as ?? $this->teacher)->call('GET', "/teacher/classes/{$this->rooms[$room]}/reports/$what" . ($q ? '?' . http_build_query($q) : ''));
    }
}

/** Forgets how many reports were asked for, so a test is not slowed by the limit it is not about. */
function report_forget_limits(School $s): void
{
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'report:%' OR bucket LIKE 'export:%'");
}
