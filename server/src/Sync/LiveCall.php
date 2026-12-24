<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Classes\{Agreement, Work};
use SnowDay\Core\{Call, Response, SchoolDay};

/**
 * GET /teacher/classes/{cid}/live: who is here now, and today's numbers, for the staff of that class. It may stand on a
 * projector: no question grade, no skill, nothing about what a child is asked (D60). Names come from the roster call.
 */
final class LiveCall
{
    public const HERE_S = 120;

    public static function get(Call $call): Response
    {
        $call->app->limits->hit('live', $call->app->limits->user($call->caller->userId));
        $nowMs = Clock::ms();
        $class = $call->class;
        $today = Clock::day($nowMs, SchoolDay::zone($call->app->config));
        $students = [];
        // The roster's own read (queries.txt, roster_for_class): primary keys all the way.
        foreach ($call->app->db->all("SELECT u.public_id, w.balance, l.seen_at, l.place, l.game_id, d.answers, d.rapid_count
            FROM enrollments e JOIN users u ON u.id = e.user_id
            LEFT JOIN wallets w ON w.user_id = e.user_id
            LEFT JOIN student_live l ON l.user_id = e.user_id
            LEFT JOIN daily_student_stats d ON d.user_id = e.user_id AND d.local_day = ? AND d.class_id = e.class_id
            WHERE e.class_id = ? AND e.status = 'active' AND NOT " . Agreement::BLOCKED . ' ORDER BY u.display_name, u.id', [$today, $class['id']]) as $row) {
            $seen = Work::ms($row['seen_at']);
            $here = $seen !== null && $seen >= $nowMs - self::HERE_S * 1000;
            $students[] = [
                'id' => $row['public_id'],
                'here_now' => $here,
                // Ids of the server's own lists and nothing else: the page has a label for each, and a child's words cannot stand here.
                'place' => $here && in_array($row['place'], Catalog::PLACES, true) ? $row['place'] : null,
                'game' => $here && isset(Catalog::games()[(string) $row['game_id']]) ? $row['game_id'] : null,
                'questions_today' => (int) $row['answers'] + (int) $row['rapid_count'],
                'coins' => (int) $row['balance'],
                'last_seen' => $seen,
            ];
        }
        return Reply::json(self::fit(['server_time' => $nowMs, 'day' => $today, 'students' => $students], Reply::LIVE), Reply::LIVE, 'GET /teacher/classes/{cid}/live');
    }

    /** A list too long for one reply is cut, and "cut" says so. A class has 255 seats at most, which fit three times over. */
    public static function fit(array $reply, int $max): array
    {
        while (Reply::size($reply) > $max && $reply['students']) {
            $reply['students'] = array_slice($reply['students'], 0, intdiv(count($reply['students']) * 3, 4));
            $reply['cut'] = true;
        }
        return $reply;
    }
}
