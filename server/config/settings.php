<?php
/* The one list of settings (PLAT-55 and the "Every setting" table of the dashboard plan). A key that is not here does not exist: the
   server refuses it. This file holds no secrets; the private config is another file, outside the project.

   type     yes_no, or one_of the values in "allowed" (compared exactly: "5" is not 5)
   default  the site's own value, when neither the child nor the class has one
   scope    where a value of its own can be kept: class, child. "site" = one value for everybody, "device" = stays in the browser
   who      teacher (owner or co-teacher of the class), owner, player (at the device) or nobody
   group    where the dashboard shows it
   support  an accommodation: shown in the child's own panel only, never in a list of children
   browser  false = the child's config does not carry it
   home     it is changed at another address, which also checks it; here it is only named, so that nobody makes a second one
   flag     one value for the whole site, kept in Core/Flags.php, which also knows what is allowed. Only the owner sees and changes it
   hidden   why no teacher page shows it: the game has nothing yet that could obey it. Everything else a teacher can set must reach the
            game through C.TABLE in js/core/sync.js (tools/test_settings_reach.py tries every one). Take "hidden" away with the package that builds it
   removed  an old setting of the game that has no successor
   names    words for values that need one in a message: the question level K is stored as 0
   Names with an underscore are columns of class_settings / student_settings. The others keep the name the game uses. */
declare(strict_types=1);

$yesNo = fn (string $label, bool $default, array $scope, string $group, array $more = []): array => $more
    + ['label' => $label, 'type' => 'yes_no', 'allowed' => [true, false], 'default' => $default, 'scope' => $scope, 'who' => 'teacher', 'group' => $group];
$oneOf = fn (string $label, array $allowed, mixed $default, array $scope, string $group, array $more = []): array => $more
    + ['label' => $label, 'type' => 'one_of', 'allowed' => $allowed, 'default' => $default, 'scope' => $scope, 'who' => 'teacher', 'group' => $group];
$fixed = fn (string $label, mixed $value): array => ['label' => $label, 'type' => 'one_of', 'allowed' => [$value], 'default' => $value, 'scope' => ['site'],
    'who' => 'nobody', 'group' => 'gifts', 'browser' => false];
$device = fn (string $label): array => ['label' => $label, 'type' => 'device', 'scope' => ['device'], 'who' => 'player', 'group' => 'device'];
$flag = fn (string $label, string $flag, string $group): array => ['label' => $label, 'type' => 'number', 'scope' => ['site'], 'who' => 'owner', 'group' => $group,
    'home' => "the flag $flag", 'flag' => $flag];
$home = fn (string $label, string $where, array $scope, string $who): array => ['label' => $label, 'type' => 'elsewhere', 'scope' => $scope, 'who' => $who, 'group' => 'class', 'home' => $where];
$gone = fn (string $why): array => ['label' => $why, 'type' => 'removed', 'scope' => [], 'who' => 'nobody', 'group' => 'removed', 'removed' => $why];

$both = ['class', 'child'];
$level = ['browser' => false, 'names' => [0 => '0 (K)']];       // K, below grade 1 (D85): spoken questions with pictures
$classPage = 'PATCH /teacher/classes/{cid}';
$support = ['support' => true];
$hidden = fn (string $why): array => ['hidden' => $why];
$noTool = $hidden('This helper is not on the workspace yet: the game has the hundreds chart and the times table.');
$alone = $hidden('Every child plays in a town of their own until neighborhoods are built: there is nobody to do it with.');

return [
    // Three grades that have nothing to do with each other (D60). Without a class: users.self_grade and frozen_q_*.
    'appearance_grade' => $oneOf('Looks like', [1, 2, 3, 4, 5], null, $both, 'questions'),
    'q_grade_math' => $oneOf('Math questions', [0, 1, 2, 3, 4, 5], null, $both, 'questions', $level),
    'q_grade_ela' => $oneOf('Reading questions', [0, 1, 2, 3, 4, 5], null, $both, 'questions', $level),
    'subject_mode' => $oneOf('Subjects', ['both', 'math', 'ela'], 'both', $both, 'questions', ['browser' => false]),
    'standards_version' => $oneOf('Standards', ['IN-2023'], 'IN-2023', ['class'], 'questions', ['who' => 'owner', 'browser' => false]),     // D5
    'qCount' => $oneOf('Questions in a break', [3, 4, 5], 5, $both, 'questions'),
    'secondTry' => $yesNo('A second try with a hint', true, $both, 'questions'),                      // D26
    'saveWork' => $yesNo('Keep workspace work for 30 days', true, ['class'], 'questions', $hidden('Work on the workspace is not sent or kept yet, so there is nothing to look at.')),            // D28

    'roamLimit' => $oneOf('Brain Boost, seconds between games (0 = off)', [0, 120, 180, 300, 480], 180, $both, 'play'),
    'unlockAllGames' => $yesNo('All games open', false, $both, 'play'),
    'calmMode' => $yesNo('Calm games', false, $both, 'play'),
    'cocoaBuild' => $yesNo('Build drinks (math models)', true, $both, 'play'),
    'fightRound' => $oneOf('First snowball round, seconds (playing alone)', [60, 90, 120], 60, ['class'], 'play'),
    'currencyMode' => $oneOf('Coins shown as', ['auto', 'small', 'big', 'dollars'], 'auto', ['class'], 'play'),
    'timeOfDay' => $oneOf('Time of day', ['cycle', 'morning', 'midday', 'afternoon', 'twilight'], 'cycle', ['class'], 'play'),     // one sky for the class
    'santa' => $yesNo('Santa visits', true, ['class'], 'play'),                                       // D51
    'firstRunTutorial' => $yesNo('Show the first-time tour to new students', true, ['class'], 'play'),     // D84, D97

    'readAloud' => $yesNo('Read questions aloud', true, $both, 'reading'),
    'readChoices' => $yesNo('Read the choices too', true, $both, 'reading'),
    'speechRate' => $oneOf('Reading speed', [0.8, 0.93, 1.05], 0.93, $both, 'reading'),               // the child may change it for the session (D63)
    'quietStart' => $yesNo('Quiet class: start muted', false, ['class'], 'reading'),
    'questionVoice' => $oneOf('Spoken questions: play by themselves (auto) or wait for a tap (tap)', ['auto', 'tap'], 'auto', $both, 'reading'),     // D105
    'voiceAnswers' => $yesNo('Microphone answers allowed', true, ['class'], 'reading'),     // D57: off beats a child's own "voice"

    // Accommodations. Four of them also make sense for a whole class.
    'untimed' => $yesNo('More time', false, $both, 'support', $support),
    'captions' => $yesNo('Sound cues in writing', false, $both, 'support', $support),
    'largePrint' => $oneOf('Print size', ['normal', 'large', 'xlarge'], 'normal', $both, 'support', $support),
    'sensoryCalm' => $yesNo('Sensory calm', false, $both, 'support', $support),
    'blind' => $yesNo('Audio Village', false, ['child'], 'support', $support),
    'voice' => $yesNo('Answers by microphone', false, ['child'], 'support', $support),
    'dyslexia' => $yesNo('Easier-to-read letters', false, ['child'], 'support', $support),
    'highContrast' => $yesNo('High contrast', false, ['child'], 'support', $support),
    'colorblind' => $yesNo('Symbols beside colors', false, ['child'], 'support', $support),
    'switchScan' => $oneOf('One-switch scanning, milliseconds (0 = off)', [0, 1500, 2500, 4000], 0, ['child'], 'support', $support),

    // Helper tools (D27): open to all. A key for each, so that a new tool is open and a child can differ in one alone.
    'toolCounters' => $yesNo('Counters', true, $both, 'tools', $noTool),
    'toolTenFrame' => $yesNo('Ten-frames', true, $both, 'tools', $noTool),
    'toolBaseTen' => $yesNo('Base-ten blocks', true, $both, 'tools', $noTool),
    'toolNumberLine' => $yesNo('Number line', true, $both, 'tools', $noTool),
    'toolFractionStrips' => $yesNo('Fraction strips', true, $both, 'tools', $noTool),
    'toolHundredsChart' => $yesNo('Hundreds chart', true, $both, 'tools'),
    'toolMultTable' => $yesNo('Times table', true, $both, 'tools'),

    'social' => $oneOf('Playing with others: on, quiet (seen, no emotes), solo (own street)', ['on', 'quiet', 'solo'], 'on', $both, 'social', $alone),
    'emotes' => $yesNo('Emotes', true, $both, 'social', $alone),
    'porchJingles' => $yesNo('Porch jingles', true, $both, 'social', $alone),
    'snowballMeadow' => $yesNo('Snowball meadow open', true, ['class'], 'social', $hidden('The meadow is not in the town yet.')),                    // D45
    'studentGifts' => $yesNo('Gifts between students', true, ['class'], 'social', $hidden('Students cannot give gifts yet.')),                    // D93: on, the teacher can switch it off
    'teacherGifts' => $yesNo('Coin gifts from teachers', true, ['class'], 'gifts', ['browser' => false] + $hidden('Teachers have no page to give coins on yet.')),

    // The owner may lower the teachers' weekly limit; the decided 200 is the most, and the database refuses anything above it.
    'teacherGiftWeekMost' => $flag('Teacher coins for one student in a week, at most', 'teacher_gift_week', 'gifts'),
    'studentCoinGift' => $flag('Coins in a gift from a student to a classmate; 0 = none', 'student_coin_gift', 'gifts'),               // D93
    'studentItemGiftsWeekMost' => $flag('Small items one student may give away in a week, at most', 'student_item_gifts_week', 'gifts'),
    'teacherGiftAmounts' => $fixed('Coins in one teacher gift', [5, 10, 25, 50]),                     // D43
    'teacherGiftNoticeAt' => $fixed('Tell the teacher at this many coins in a week', 100),

    'earnRate' => $flag('Earning pace, percent of the normal one', 'earn_rate', 'play'),               // D37
    'extraSkills' => ['label' => 'Skills from another grade', 'type' => 'elsewhere', 'scope' => ['child'], 'who' => 'teacher', 'group' => 'questions',
        'home' => 'the "extra" part of the same call for one student'],

    'room_number' => $home('Room number on the lodge', $classPage, ['class'], 'teacher'),             // D24
    'lots_per_neighborhood' => $home('Houses in a neighborhood', $classPage, ['class'], 'teacher'),   // D15
    'presence_cap' => $home('Players in a neighborhood at once', $classPage, ['class'], 'teacher'),
    'move_cooldown_min' => $home('Minutes between house moves', $classPage, ['class'], 'teacher'),    // D16
    'max_students' => $home('Students in a class, at most', $classPage, ['class'], 'owner'),
    'class_limit' => $home('Classes of one teacher, at most', "the owner's page of the account", ['site'], 'owner'),

    'sound' => $device('Sound effects on'),
    'music' => $device('Music on'),
    'musicVolume' => $device('Music volume'),
    'sfxVolume' => $device('Effects volume'),
    'voiceVolume' => $device('Voice volume'),                                                         // D63
    'quality' => $device('Graphics quality'),

    'grade' => $gone('There are three grades now: appearance_grade, q_grade_math and q_grade_ela.'),
    'subject' => $gone('This is subject_mode now.'),
    'lockedByTeacher' => $gone('A signed-in student can never change a grade.'),
    'voiceName' => $gone('There is one narrator and no voice to choose.'),                            // D63
    'teacherWebhookUrl' => $gone('Nothing about a child is sent to other addresses.'),
    'hundredsChart' => $gone('This is toolHundredsChart now, and open to all.'),
    'multTable' => $gone('This is toolMultTable now, and open to all.'),
];
