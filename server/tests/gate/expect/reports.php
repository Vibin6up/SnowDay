<?php
/* The reports of a class (P-25 to P-28): for its staff, a viewer too, and for nobody else. They name the children of the class and say
   question levels, because they are for the teacher's own screen. The form for a projector (safe=1) is another reply of the same calls:
   tests/reports/reports_test.php tries that one, with every skill and every day. */
declare(strict_types=1);

/** One child of class A has answered one question today. */
$played = function (World $w): void {
    $id = World::id('student');
    $class = World::id('class a');
    $day = (new DateTimeImmutable('now', new DateTimeZone((string) $w->db->query("SELECT tz FROM classes WHERE id = $class")->fetchColumn())))->format('Y-m-d');
    $w->db->exec("INSERT IGNORE INTO skills (skill_id, subject, name, strand, grade_lo, grade_hi) VALUES ('m3_mult', 'math', 'Multiplication facts 0-10', 'Computation', 3, 3)");
    $skill = $w->db->query("SELECT skill_key FROM skills WHERE skill_id = 'm3_mult'")->fetchColumn();
    $w->db->exec("INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade, total, right_first, got_there, attempts_sum, ms_sum, ms_count) VALUES ($id, '$day', $class, $skill, 3, 1, 1, 1, 1, 4000, 1)");
    $w->db->exec("INSERT INTO daily_student_stats (user_id, local_day, class_id, answers, right_first, games, play_secs, active_secs) VALUES ($id, '$day', $class, 1, 1, 1, 60, 60)");
    $w->db->exec("INSERT INTO daily_game_stats (user_id, local_day, class_id, game_id, plays, secs, answers, right_first) VALUES ($id, '$day', $class, 'sled', 1, 60, 1, 1)");
    $w->db->exec("INSERT INTO answer_events (user_id, eid, class_id, occurred_at, local_day, skill_key, subject, question_grade, correct_first, final_correct, response_ms, picked, game_id, received_at)
        VALUES ($id, UNHEX(REPLACE(UUID(), '-', '')), $class, UTC_TIMESTAMP(), '$day', $skill, 'math', 3, 1, 1, 4000, '12', 'sled', UTC_TIMESTAMP())");
    $w->db->exec("INSERT INTO answer_details (answer_id, question_text, choices, right_answer) VALUES (LAST_INSERT_ID(), '3 x 4 = ?', '[\"12\"]', '12')");
};
$in = fn (string $before, string $keys): string => preg_replace('/(\S+)/', "$before.$1", trim($keys));
$all = fn (string $list, string $keys): string => "$list $list.[] " . $in("$list.[]", $keys);

$head = 'range range.from range.to range.asked_from range.today range.no_answer_from filters filters.subject filters.skills filters.levels filters.game filters.students filters.safe ';
$counts = 'questions right_first right_second wrong rushed no_answer first_try answer_s average_s helped whiteboard ';
$skill = 'skill name subject strand ';
$at = 'level level_name ';
$trend = 'trend before now ';
$bands = $in('bands', 'not_enough help getting ontrack mastered') . ' bands ';
$game = $all('by_game', 'game name students questions right_first first_try plays play_s');
$subject = 'questions right_first first_try level level_name trend before now';
$class = ['for' => 'class', 'before' => $played];

return [
    'GET /teacher/classes/{cid}/reports/options' => $class + ['has' => ['student', 'classmate'], 'keys' => 'today first_day answers_from ' . $all('subjects', 'subject name') . ' '
        . $all('skills', "code $skill levels levels.[] " . $in('levels.[]', "$at standard_code")) . ' ' . $all('levels', $at) . ' ' . $all('games', 'game name') . ' ' . $all('students', 'id name')
        . ' rules ' . $in('rules', 'enough trend_half trend_points few_students mastery_days')],
    'GET /teacher/classes/{cid}/reports/summary' => $class + ['keys' => $head . 'students students_active days_active few few_why few_before totals ' . $in('totals', $counts) . ' before ' . $in('before', "from to students_active $counts")
        . ' play play.games play.play_s play.active_s ' . $all('by_subject', "subject students $counts") . ' ' . $all('by_level', "$at students $counts") . " $game by_game_from"],
    'GET /teacher/classes/{cid}/reports/daily' => $class + ['keys' => $head . 'by days days.[] columns columns.[] ' . $all('rows', 'students total ' . $in('total', $counts) . ' cells cells.[] cells.[].[]') . ' withheld withheld_days few few_why'],
    'GET /teacher/classes/{cid}/reports/skills' => $class + ['keys' => $head . $all('rows', "$skill $at standard_code students $counts $bands trends " . $in('trends', 'improving steady slipping not_enough') . ' trend ' . $in('trend', $trend)) . ' withheld few few_why'],
    'GET /teacher/classes/{cid}/reports/students' => $class + ['has' => ['student', 'classmate'], 'keys' => $head . $all('rows', "id name $counts active_days last_day $bands math ela " . $in('math', $subject) . ' ' . $in('ela', $subject)) . ' next'],
    'GET /teacher/classes/{cid}/reports/matrix' => $class + ['has' => ['student', 'classmate'], 'keys' => $head . $all('skills', $skill) . ' '
        . $all('rows', 'id name cells cells.[] ' . $in('cells.[]', 'skill level questions right_first first_try band score answers days last_day trend')) . ' next'],
    'GET /teacher/classes/{cid}/reports/students/{sid}' => $class + ['has' => ['student'], 'keys' => 'student student.id student.name ' . $head . 'totals ' . $in('totals', $counts) . ' before ' . $in('before', "from to $counts")
        . ' active_days play ' . $in('play', 'games play_s active_s coins_earned coins_spent coins_given') . ' ' . $all('subjects', "subject $at $trend levels levels.[] " . $in('levels.[]', "$at first_day last_day questions right_first first_try"))
        . ' ' . $all('strongest', "skill name $at band") . ' ' . $all('next_steps', "skill name $at band") . ' columns columns.[] '
        . $all('skills', "$skill $at standard_code $counts mastery " . $in('mastery', 'band score answers days last_day') . ' trend ' . $in('trend', $trend) . ' days days.[] days.[].[]') . ' '
        . $all('days', "day $counts math ela play " . $in('math', 'questions right_first first_try') . ' ' . $in('ela', 'questions right_first first_try') . ' ' . $in('play', 'games play_s active_s coins_earned coins_spent coins_given'))
        . ' ' . $all('games', 'game name questions right_first first_try plays play_s') . ' games_from'],
    // The words of a question, its choices and what the child picked: for the staff of the class only, never in a reply that a child gets.
    'GET /teacher/classes/{cid}/reports/students/{sid}/answers' => $class + ['has' => ['student'], 'keys' => 'student student.id student.name ' . $head . $all('answers', "at day $skill $at standard_code question choices choices.[]
        right_answer picked second_picked mistakes mistakes.[] result tries rushed timed_out counts kind answer_s hints whiteboard read_aloud game game_name") . ' next'],
    // A file, so it has no names to list. What is in the five of them: reports_test.php.
    'GET /teacher/classes/{cid}/reports/export.csv' => $class + ['query' => 'kind=students', 'keys' => ''],
    // M3C. Small groups by shared mistake (tests/reports/groups_test.php tries safe=1). A group is named by its skill and mistake.
    'GET /teacher/classes/{cid}/reports/groups' => $class + ['keys' => $head . 'active_students few few_why games_from min_students withheld window ' . $in('window', 'days from to') . ' '
        . $all('rows', "id error_tag label step_focus two_min_prompt impact $skill $at standard_code student_count questions right_first first_try games_from students students.[] " . $in('students.[]', 'id name'))],
    // The differentiation hub (tests/reports/differentiation_test.php tries safe=1). The payload of an action is what the settings take: open.
    'GET /teacher/classes/{cid}/reports/differentiation' => $class + ['keys' => $head . 'active_students few few_why games_from min_students withheld window ' . $in('window', 'days from to')
        . ' counts ' . $in('counts', 'reteach enrichment rushing growing') . ' ' . $all('trend', 'day questions right_first first_try rushed suppressed') . ' '
        . $all('buckets', 'bucket label why next_step student_count questions first_try average_s rushed rushed_pct delta_pct trend_direction suppressed '
            . $all('trend', 'day questions right_first first_try rushed suppressed') . ' '
            . $all('actions', 'type label rule skill skill_name subject setting_key from_level target_level student_ids student_ids.[] payload payload.*') . ' '
            . $all('students', 'id name bucket bucket_label why next_step subject level level_name questions right_first first_try recent_first_try average_s rushed rushed_pct delta_pct trend_direction top_error_tag '
                . 'top_skill ' . $in('top_skill', 'skill code name subject level level_name standard_code') . ' ' . $all('sparkline', 'day questions right_first first_try rushed') . ' '
                . $all('actions', 'type label rule skill skill_name subject setting_key from_level target_level student_id payload payload.*')))],
    // The weekly class pulse: counts of the class, never a name, also on the teacher's own screen (tests/reports/family_digest_test.php).
    'GET /teacher/classes/{cid}/reports/digest' => $class + ['keys' => 'note_type is_empty print_ready safe safe_message few suppressed range ' . $in('range', 'from to') . ' class ' . $in('class', 'id name')
        . ' total_students students_active active_days active_day_list active_day_list.[] questions_practiced withheld_days withheld_skills gentle_focus_note '
        . $all('top_celebrated_skills', 'skill name subject questions students celebration_note levels levels.[]')],
    // One child's family note, to print for home: what went well, no level and no score.
    'GET /teacher/classes/{cid}/students/{sid}/digest' => $class + ['has' => ['student'], 'keys' => 'note_type is_empty print_ready greeting summary closing range ' . $in('range', 'from to')
        . ' student ' . $in('student', 'id name') . ' class ' . $in('class', 'id name')
        . ' effort ' . $in('effort', 'active_days games_played helpful_hints_used lessons_completed longest_streak_days minutes_practicing questions_practiced workspace_uses effort_highlights effort_highlights.[]')
        . ' home_activity ' . $in('home_activity', 'minutes prompt subject title') . ' ' . $all('skills_practiced', 'skill name subject note questions active_days') . ' ' . $all('strengths', 'skill name subject highlight')],
];
