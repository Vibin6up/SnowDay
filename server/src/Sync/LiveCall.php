<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Classes\Work;
use SnowDay\Core\{Call, Response};

/**
 * GET /teacher/classes/{cid}/live: who is here now, and today's numbers, for the staff of that class. It may stand on a
 * projector: no question grade, no skill, nothing about what a child is asked (D60). Names come from the roster call.
 */
final class LiveCall
{
    public const HERE_S = 120;

    public static function get(Call $call): Response
    {
        $nowMs = Clock::ms();
        $class = $call->class;
        $today = Clock::day($nowMs, (string) $class['tz']);
        $students = [];
        // The roster's own read (queries.txt, roster_for_class): primary keys all the way.
        foreach ($call->app->db->all("SELECT u.public_id, w.balance, l.seen_at, l.place, l.game_id, d.answers, d.rapid_count
            FROM enrollments e JOIN users u ON u.id = e.user_id
            LEFT JOIN wallets w ON w.user_id = e.user_id
            LEFT JOIN student_live l ON l.user_id = e.user_id
            LEFT JOIN daily_student_stats d ON d.user_id = e.user_id AND d.local_day = ? AND d.class_id = e.class_id
            WHERE e.class_id = ? AND e.status = 'active' ORDER BY u.display_name, u.id", [$today, $class['id']]) as $row) {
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
        return Response::json(['server_time' => $nowMs, 'day' => $today, 'students' => $students]);
    }
}
