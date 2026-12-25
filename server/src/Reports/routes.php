<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\Reports\{ClassReports, DifferentiationReports, ExportCall, FamilyDigest, GroupReports, StudentReports};

$reports = '/teacher/classes/{cid}/reports';

// "class": staff of the class only, so never a student's session. Which children are shown: Filters::read().
return [
    new Route('GET', "$reports/options", 'class', [ClassReports::class, 'options']),
    new Route('GET', "$reports/summary", 'class', [ClassReports::class, 'summary']),
    new Route('GET', "$reports/daily", 'class', [ClassReports::class, 'daily']),
    new Route('GET', "$reports/skills", 'class', [ClassReports::class, 'skills']),
    new Route('GET', "$reports/students", 'class', [ClassReports::class, 'students']),
    new Route('GET', "$reports/matrix", 'class', [ClassReports::class, 'matrix']),
    new Route('GET', "$reports/students/{sid}", 'class', [StudentReports::class, 'student']),
    new Route('GET', "$reports/students/{sid}/answers", 'class', [StudentReports::class, 'answers']),
    new Route('GET', "$reports/export.csv", 'class', [ExportCall::class, 'csv']),
    // M3C: small groups by shared mistake, the differentiation hub and the weekly class pulse. All three take safe=1 (D116).
    new Route('GET', "$reports/groups", 'class', [GroupReports::class, 'groups']),
    new Route('GET', "$reports/differentiation", 'class', [DifferentiationReports::class, 'differentiation']),
    new Route('GET', "$reports/digest", 'class', [FamilyDigest::class, 'pulse']),
    // One child's family note: it names the child, so it has no projector form (safe=1 is 422).
    new Route('GET', '/teacher/classes/{cid}/students/{sid}/digest', 'class', [FamilyDigest::class, 'student']),
];
