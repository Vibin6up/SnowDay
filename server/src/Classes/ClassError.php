<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Core\ApiError;

/** The refusals only classes and joining give (PLAT-33). A child may read every message. */
final class ClassError
{
    private const LIST = [
        'code_not_found' => [404, "That code didn't work. Check it with your teacher."],
        'wrong_school' => [403, 'This code is for a different school. Ask your teacher.'],
        'class_full' => [409, 'This class is full. Please tell your teacher.'],
        'joining_locked' => [403, 'Your teacher has closed this class for now.'],
        'removed' => [403, 'Please ask your teacher.'],
        'family_code' => [403, 'This code is for a family class. Stay in your school class.'],
        'in_school_class' => [409, "This child is in a teacher's class at school and stays there. A child in a school class cannot join a family class."],
        'not_a_student' => [403, 'This is a grown-up account. Only players enter a class code.'],
        'grade_locked' => [409, 'Your grade is already set. Your teacher can change it.'],
        'needs_class_code' => [403, 'Ask your teacher or grown-up for a class code.'],
        'class_limit_reached' => [409, 'You have as many classes as your account allows. Archive one to make room.'],
        'class_archived' => [409, 'This class is archived. Restore it first.'],
        'archive_first' => [409, 'Archive this class before you delete it.'],
        'restore_window_passed' => [409, 'This class was archived too long ago to bring back.'],
        'not_in_class' => [409, 'This student is not in your class now.'],
        'code_needed' => [409, 'This student left your class. They can come back by entering your class code.'],
        'request_expired' => [409, 'This student asked too long ago. Have them enter your class code again.'],
        'other_school' => [403, 'This student belongs to another school. Ask the owner of Snow Day: “Please put this student\'s teacher and me in the same school.”'],
        'home_not_open' => [403, 'Parents look and try during the pilot, so there are no classes at home yet. Your child\'s progress is with their class teacher.'],
        'owner_must_move' => [403, "Only the owner of this class can move a student there."],
        'in_another_class' => [409, 'This student is in another class now. They can come back by entering your class code.'],
    ];

    public static function of(string $code): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message);
    }

    /** D11: the question before a move. Both names go along in "fields", for the two big buttons, and $token is the "yes". */
    public static function confirmMove(string $from, string $to, string $token): ApiError
    {
        return new ApiError(409, 'confirm_move', "Move from $from to $to? Your house and your class settings will change.", null, ['from' => $from, 'to' => $to, 'token' => $token]);
    }
}
