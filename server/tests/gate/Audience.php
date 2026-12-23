<?php
/* Who may do what, in numbers: the answer each kind of caller must get. Written down here on its own, not read from the server's
   route table: the gate compares the two. */
declare(strict_types=1);

final class Audience
{
    /** Callers nobody is behind any more, or never was. */
    public const NOBODY = ['signed_out', 'guest', 'ended', 'expired', 'blocked', 'closed', 'vanished'];
    public const STUDENTS = ['student', 'student_other', 'student_new'];
    public const WAITING = ['waiting', 'refused'];
    public const TEACHERS = ['teacher', 'coteacher', 'viewer', 'teacher_other'];
    public const OWNER = ['owner', 'owner_stale'];

    private const NOT_CLASS = [404 => ['teacher_other', 'owner', 'owner_stale'], 403 => [...self::STUDENTS, ...self::WAITING]];

    /** audience => status => callers. Whoever is not named may call. NOBODY gets 401 everywhere but in "everybody". */
    private const REFUSED = [
        'everybody' => [],                                                                                          // no sign-in needed
        'role question open' => [401 => [...self::STUDENTS, ...self::WAITING, ...self::TEACHERS, ...self::OWNER]],
        'signed in' => [401 => ['pre']],
        'student' => [401 => ['pre'], 403 => [...self::WAITING, ...self::TEACHERS, ...self::OWNER]],
        'adult' => [401 => ['pre'], 403 => self::STUDENTS],                                                         // also one who waits
        'approved adult' => [401 => ['pre'], 403 => [...self::STUDENTS, ...self::WAITING]],
        'class' => [401 => ['pre']] + self::NOT_CLASS,                                                              // class A: teacher, co-teacher, viewer
        'class, not a viewer' => [401 => ['pre'], 403 => [...self::STUDENTS, ...self::WAITING, 'viewer']] + self::NOT_CLASS,
        'class owner' => [401 => ['pre'], 403 => [...self::STUDENTS, ...self::WAITING, 'viewer', 'coteacher']] + self::NOT_CLASS,
        'site owner' => [401 => ['pre'], 403 => [...self::STUDENTS, ...self::WAITING, ...self::TEACHERS]],
        'site owner, fresh' => [401 => ['pre'], 403 => [...self::STUDENTS, ...self::WAITING, ...self::TEACHERS, 'owner_stale']],
    ];

    /** The word in the route table, for a route that has no row yet: only so that it is tried at all. */
    private const FROM_ACCESS = ['none' => 'everybody', 'pre' => 'role question open', 'any' => 'signed in', 'student' => 'student', 'staff' => 'adult', 'staff+' => 'approved adult',
        'class' => 'class', 'class:edit' => 'class, not a viewer', 'class:owner' => 'class owner', 'owner' => 'site owner', 'owner!' => 'site owner, fresh'];

    public static function guess(string $access): string
    {
        return self::FROM_ACCESS[$access] ?? 'nobody has said';
    }

    /** @return array<string,int> caller => the status they must get; 0 = they may call */
    public static function table(string $audience): array
    {
        $refused = self::REFUSED[$audience] ?? throw new LogicException("There is no audience \"$audience\".");
        $out = array_fill_keys(self::NOBODY, $audience === 'everybody' ? 0 : 401)
            + array_fill_keys(['pre', ...self::STUDENTS, ...self::WAITING, ...self::TEACHERS, ...self::OWNER], 0);
        foreach ($refused as $status => $callers) {
            foreach ($callers as $caller) {
                $out[$caller] = $status;
            }
        }
        return $out;
    }
}
