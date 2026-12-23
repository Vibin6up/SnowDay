<?php
declare(strict_types=1);

use SnowDay\Core\Route;
use SnowDay\Reports\{ClassReports, ExportCall, StudentReports};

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
];
