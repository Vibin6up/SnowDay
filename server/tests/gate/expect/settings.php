<?php
declare(strict_types=1);

$skill = 'skills skills.[] skills.[].id skills.[].subject skills.[].name skills.[].strand skills.[].grades skills.[].grades.[] skills.[].available skills.[].extra_grade skills.[].standard_code
    skills.[].rule skills.[].from skills.[].over_limit';
$class = "settings settings.* $skill children_with_own children_with_own.[] children_with_own.[].id children_with_own.[].own list list.*";
$child = "student settings settings.* $skill";
$mine = [];
foreach (require __DIR__ . '/../../../config/settings.php' as $key => $one) {
    if (($one['browser'] ?? true) && !in_array($one['type'], ['device', 'elsewhere', 'removed'], true)) {
        $mine[] = "settings.$key";
    }
}
$mine = array_diff($mine, ['settings.teacherGiftWeekMost', 'settings.studentGiftWeekMost']);

return [
    'GET /me/config' => ['for' => 'student', 'keys' => 'version qs qs.math qs.ela settings ' . implode(' ', $mine) . ' settings.earnRate skills skills.math skills.math.[] skills.math.[].t skills.math.[].r
        skills.ela skills.ela.[] skills.ela.[].t skills.ela.[].r'],
    'GET /teacher/classes/{cid}/settings' => ['for' => 'class', 'keys' => $class],
    'PATCH /teacher/classes/{cid}/settings' => ['for' => 'class, not a viewer', 'body' => ['set' => ['qCount' => 4]],
        'keys' => "$class children children.changed children.left_alone children.cleared children.over_focus_limit"],
    'GET /teacher/classes/{cid}/students/{sid}/settings' => ['for' => 'class', 'keys' => $child],
    'PATCH /teacher/classes/{cid}/students/{sid}/settings' => ['for' => 'class, not a viewer', 'body' => ['set' => ['qCount' => 4]], 'keys' => $child],
    'DELETE /teacher/classes/{cid}/students/{sid}/settings' => ['for' => 'class, not a viewer', 'body' => [], 'keys' => $child],
];
