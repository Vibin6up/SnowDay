<?php
declare(strict_types=1);

namespace SnowDay\Tour;

use SnowDay\Core\{Call, Db, Response};

/** The guided tour of the dashboard: what this adult has seen of it. Only their own; no address names anybody else. */
final class TourCalls
{
    /** The chapters of teach/tour/steps.js. A closed list, so that nothing else can be kept here. */
    public const CHAPTERS = ['start', 'class', 'students', 'child', 'settings', 'help'];
    private const OFFERED = 'offered';

    public static function get(Call $call): Response
    {
        return self::state($call);
    }

    /** Ticks chapters. Any call, also an empty one, records that the tour was offered. clear: all ticks go first ("Start again"). */
    public static function put(Call $call): Response
    {
        $f = $call->fields();
        foreach (array_diff(array_keys($call->body), ['done', 'clear']) as $other) {
            $f->problem(mb_substr((string) $other, 0, 40), 'This cannot be changed here.');
        }
        $done = $call->body['done'] ?? [];
        $known = is_array($done) && array_is_list($done) && !array_filter($done, fn ($c) => !in_array($c, self::CHAPTERS, true));
        $known || $f->problem('done', 'This must be a list of chapters of the tour.');
        $clear = $call->body['clear'] ?? false;
        is_bool($clear) || $f->problem('clear', 'This must be true or false.');
        $f->done();

        $me = $call->caller->userId;
        $call->app->db->transaction(function (Db $db) use ($me, $done, $clear): void {
            $now = gmdate('Y-m-d H:i:s');
            if ($clear) {
                $db->run('DELETE FROM staff_tour WHERE user_id = ? AND chapter <> ?', [$me, self::OFFERED]);
            }
            foreach (array_unique([self::OFFERED, ...$done]) as $chapter) {
                // The first time counts. Two tabs at once: the second changes nothing.
                $db->run('INSERT INTO staff_tour (user_id, chapter, seen_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE seen_at = seen_at', [$me, $chapter, $now]);
            }
        });
        return self::state($call);
    }

    private static function state(Call $call): Response
    {
        $rows = array_column($call->app->db->all('SELECT chapter FROM staff_tour WHERE user_id = ?', [$call->caller->userId]), 'chapter');
        return Response::json(['offered' => $rows !== [], 'done' => array_values(array_intersect(self::CHAPTERS, $rows))]);
    }
}
