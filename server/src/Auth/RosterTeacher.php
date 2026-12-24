<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{Agreement, AgreementError, ClassError, Codes, Enrollments, Schools, Work};
use SnowDay\Core\{ApiError, App, Call, Db, Response};

/** Picture login, the teacher's side (PLAT-25, DASH-10, D50). App has checked that the caller may edit {cid}. */
final class RosterTeacher
{
    /** For the class page: is it on, who has pictures, who is locked, and at whose pictures somebody is guessing. No pictures here. */
    public static function status(Call $call): Response
    {
        $db = $call->app->db;
        $id = (int) $call->class['id'];
        Roster::remember($call, $id);           // a new class is known at school before its first child comes
        $class = $db->one('SELECT login_mode, flags_json FROM classes WHERE id = ?', [$id]);
        $lack = array_filter(self::everyone($db, $id), fn (array $c): bool => $c['pictures'] === null);
        return Response::json(['picture_login' => Roster::isOn($call->app, $class), 'allowed' => Roster::isAllowed($call->app, $class['flags_json']),
            'alert_at' => Work::ms(RosterWatch::lastAlert($db, $id)),
            'students' => array_map(fn (array $c): array => ['id' => $c['public_id'], 'locked' => $c['locked'], 'wrong_tries' => $c['wrong_tries'],
                'last_wrong_at' => Work::ms($c['last_wrong_at']), 'attention' => $c['attention'], 'badge' => $c['badge']], array_values(RosterWatch::children($db, $id))),
            'no_card' => array_values(array_column($lack, 'public_id'))]);
    }

    /** A list of names becomes children with pictures: all of them, or none. With "dry_run" nothing is made. */
    public static function paste(Call $call): Response
    {
        $f = $call->fields();
        $home = Enrollments::isFamily($call->app->db, (int) $call->class['id']);
        foreach (array_diff(array_keys($call->body), ['names', 'dry_run', 'students', ...($home ? ['agreement'] : [])]) as $other) {
            $f->problem((string) $other, 'This cannot be changed here.');
        }
        $text = $call->body['names'] ?? null;           // not text(): that trims, and the line numbers would be off
        if (!is_string($text) || trim($text) === '') {
            $f->problem('names', 'Paste one name on each line.');
        } elseif (preg_match_all('/\r\n|\r|\n/', trim($text)) >= RosterNames::MAX_LINES) {
            $f->problem('names', 'Paste ' . RosterNames::MAX_LINES . ' lines at most.');
        }
        $dry = $call->body['dry_run'] ?? false;
        is_bool($dry) || $f->problem('dry_run', 'This must be true or false.');
        $seen = $f->number('students', 0, 255, $dry !== true);
        $agreed = is_array($call->body['agreement'] ?? null) ? $call->body['agreement'] : [];
        $version = $home && $dry === false && $agreed ? Agreement::readTick($f, $agreed, 'agreement.') : 0;
        $f->done();

        $reply = Work::run($call->app->db, function (Db $db) use ($call, $text, $dry, $seen, $agreed, $version, $home): array {
            $class = self::lockOn($call, $db);
            $id = (int) $class['id'];
            $owner = $db->one('SELECT id, role, approval, status, hd, email_domain FROM users WHERE id = ?', [$class['owner_user_id']]);
            // The pilot fence (INTERFACE.md): while it is closed, new student accounts are for schools the owner let in. A child on a list
            // has no address of their own, so the school is that of the class's owner.
            $schools = new Schools($db);
            if (!$schools->mayAdd($call->app, $owner)) {
                throw RosterError::says('school_not_open', Schools::whatToAsk($owner, (int) $owner['id'] === $call->caller->userId));
            }
            $home && Agreement::mustBeOpen($call, $class);
            $here = array_column($db->all("SELECT u.display_name FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = ? AND e.status = 'active'", [$id]), 'display_name');
            $rows = RosterNames::read($text, $here);
            $free = max(0, min((int) $class['max_students'], Enrollments::seatCap($call->app->config)) - count($here));
            if ($dry) {
                return ['dry_run' => true, 'students' => count($here), 'seats_left' => $free, 'fits' => count($rows) <= $free, 'names' => $rows];
            }
            // The second press of the button, or a list pasted twice: the class is not what the teacher saw in the preview.
            if ($seen !== count($here)) {
                throw RosterError::of('roster_changed');
            }
            $wrong = array_filter($rows, fn (array $r): bool => $r['problem'] !== null);
            if ($wrong) {
                throw ApiError::of('invalid', null, array_combine(array_map(fn (array $r): string => "line_$r[line]", $wrong), array_column($wrong, 'problem')));
            }
            if (count($rows) > $free) {
                throw ClassError::of('class_full');
            }
            // One tick for each child: the lines of the list the parent agreed to.
            $not = $home ? array_filter($rows, fn (array $r): bool => !in_array($r['line'], (array) ($agreed['lines'] ?? []), true)) : [];
            if ($not) {
                throw AgreementError::of('agreement_needed', array_fill_keys(array_map(fn (array $r): string => "line_$r[line]", $not), 'Please agree for this child first.'));
            }
            $made = array_map(fn (array $r): array => self::create($call, $db, $id, $r['display_name'], $owner['hd'], $home ? $version : null), $rows);
            self::markSchool($db, $schools->ofAdult($owner), array_column($made, 'id'), $call->caller->userId);
            Work::audit($call, 'roster.pasted', $id, 'class', $id, ['made' => count($made)]);
            return ['students' => $made, 'seats_left' => $free - count($made)];
        });
        return Response::json($reply, $dry ? 200 : 201);
    }

    /** What the print sheet needs. The one call that shows the pictures of a whole class, to staff who may edit it. */
    public static function cards(Call $call): Response
    {
        // The teacher prints these at school, so the class may be used there from now on, whatever is going on in that network.
        Roster::remember($call, (int) $call->class['id']);
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call): array {
            $class = self::lockOn($call, $db);
            return ['code' => Codes::show($class['join_code']), 'cards' => array_map(fn (array $r): array => self::card($call->app, $r), self::rows($db, (int) $class['id']))];
        }));
    }

    /**
     * New pictures, as many as the class has now. The old ones, the lock and every session of the child end in the same moment.
     * A child who came with Google and has none yet gets their first ones, and plays on.
     */
    public static function reset(Call $call): Response
    {
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call): array {
            $class = self::lockOn($call, $db);
            $id = (int) $class['id'];
            $userId = self::lockChild($call, $db, $id, mayLack: true);
            if (Agreement::lacks($db, $id, $userId)) {
                throw AgreementError::of('agreement_needed');
            }
            self::renew($call, $db, $id, $userId, Roster::length($db, $id));
            Badges::give($db, $id);
            return ['code' => Codes::show($class['join_code']), 'card' => self::card($call->app, self::rows($db, $id, $userId)[0] ?? throw ApiError::of('not_found')),
                'linked' => GoogleLinkTeacher::linkOf($db, $userId)];
        }));
    }

    /** The same for everybody in the class, with or without a card: after the number of pictures changed, or when the sheet of cards was lost. */
    public static function resetAll(Call $call): Response
    {
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call): array {
            $class = self::lockOn($call, $db);
            $id = (int) $class['id'];
            $length = Roster::length($db, $id);
            foreach (self::lockAll($db, $id, array_column(self::everyone($db, $id), 'user_id')) as $userId) {
                self::renew($call, $db, $id, $userId, $length);
            }
            Badges::give($db, $id);
            return ['code' => Codes::show($class['join_code']), 'linked' => GoogleLinkTeacher::linkedIn($db, $id), 'cards' => array_map(fn (array $r): array => self::card($call->app, $r), self::rows($db, $id))];
        }));
    }

    /** A card for everybody who has none (D89): the children who came with Google. All other cards and all sessions stay as they are. */
    public static function giveAll(Call $call): Response
    {
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call): array {
            $class = self::lockOn($call, $db);
            $id = (int) $class['id'];
            $length = Roster::length($db, $id);
            $lack = array_filter(self::everyone($db, $id), fn (array $c): bool => $c['pictures'] === null);
            $made = self::lockAll($db, $id, array_column($lack, 'user_id'));
            foreach ($made as $userId) {
                self::renew($call, $db, $id, $userId, $length);
            }
            Badges::give($db, $id);
            return ['code' => Codes::show($class['join_code']), 'made' => array_values(array_column(array_filter($lack, fn (array $c): bool => in_array((int) $c['user_id'], $made, true)), 'public_id')),
                'cards' => array_map(fn (array $r): array => self::card($call->app, $r), self::rows($db, $id))];
        }));
    }

    private static function renew(Call $call, Db $db, int $classId, int $userId, int $length): void
    {
        $row = $db->one('SELECT pin_pictures FROM roster_credentials WHERE user_id = ?', [$userId]);
        if ($row === null) {
            self::first($call, $db, $classId, $userId, $length);
            return;
        }
        $now = Pictures::open($row['pin_pictures'], $userId, $call->app->config);
        do {
            $new = Pictures::pick($length);
        } while ($now !== null && Pictures::same($new, $now));      // "new" must not mean the same ones by chance
        $db->run('UPDATE roster_credentials SET pin_pictures = ?, failed_count = 0, locked_until = NULL, rotated_at = ? WHERE user_id = ?',
            [Pictures::seal($new, $userId, $call->app->config), Work::now(), $userId]);
        SignIn::sessions($call)->revokeAll($userId);
        Work::audit($call, 'roster.reset', $classId, 'user', $userId);
    }

    /** The first pictures of a child who is in the class. Nothing ends: there was nothing to guess before. */
    private static function first(Call $call, Db $db, int $classId, int $userId, int $length): void
    {
        $name = $db->one('SELECT display_name FROM users WHERE id = ?', [$userId])['display_name'];
        $others = array_column($db->all("SELECT u.display_name FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = ? AND e.status = 'active' AND u.id <> ?",
            [$classId, $userId]), 'display_name');
        $free = RosterNames::free($name, $others);
        if ($free !== $name) {                  // two of the same name on the pad, and one child would lock the other out
            $db->run("UPDATE users SET display_name = ?, name_source = 'teacher' WHERE id = ?", [$free, $userId]);
            Work::audit($call, 'student.renamed', $classId, 'user', $userId);
        }
        $db->run('INSERT INTO roster_credentials (user_id, pin_pictures, rotated_at) VALUES (?, ?, ?)',
            [$userId, Pictures::seal(Pictures::pick($length), $userId, $call->app->config), Work::now()]);
        Work::audit($call, 'roster.given', $classId, 'user', $userId);
    }

    /** Lowest number first, as Work wants accounts to be locked. Leaves out who went to another class meanwhile. @param array<int|string> $ids @return list<int> */
    private static function lockAll(Db $db, int $classId, array $ids): array
    {
        $ids = array_map(intval(...), array_values($ids));
        sort($ids);
        foreach ($ids as $userId) {
            Work::lockUser($db, $userId);
        }
        return array_values(array_filter($ids, fn (int $userId): bool => (Enrollments::find($db, $classId, $userId)['status'] ?? '') === 'active'));
    }

    /** The child may try again, with the same pictures. Who is signed in stays so. */
    public static function unlock(Call $call): Response
    {
        return Response::json(['unlocked' => Work::run($call->app->db, function (Db $db) use ($call): int {
            $id = (int) Work::lockActive($db, (int) $call->class['id'])['id'];
            return self::free($call, $db, $id, self::lockChild($call, $db, $id));
        })]);
    }

    /** The answer to somebody who locked a whole class for fun: one tap, and every card works again. */
    public static function unlockAll(Call $call): Response
    {
        return Response::json(['unlocked' => Work::run($call->app->db, function (Db $db) use ($call): int {
            $id = (int) Work::lockActive($db, (int) $call->class['id'])['id'];
            return array_sum(array_map(fn (int $userId): int => self::free($call, $db, $id, $userId), self::lockAll($db, $id, array_column(self::rows($db, $id), 'user_id'))));
        })]);
    }

    /** 1 when there was something to clear. The count of wrong tries for the teacher stays (RosterWatch). */
    private static function free(Call $call, Db $db, int $classId, int $userId): int
    {
        if ($db->run('UPDATE roster_credentials SET failed_count = 0 WHERE user_id = ? AND failed_count > 0', [$userId]) === 0) {
            return 0;
        }
        Work::audit($call, 'roster.unlocked', $classId, 'user', $userId);
        return 1;
    }

    /** Out of the class, as with /remove. Works with picture login switched off too. */
    public static function remove(Call $call): Response
    {
        Work::run($call->app->db, function (Db $db) use ($call): void {
            $id = (int) Work::lockActive($db, (int) $call->class['id'])['id'];
            $userId = self::lockChild($call, $db, $id);
            Enrollments::end($db, $id, $userId, 'removed', 'teacher_removed', $call->caller->userId);
            SignIn::sessions($call)->revokeAll($userId);
            Work::audit($call, 'student.removed', $id, 'user', $userId);
        });
        return Response::none();
    }

    // ---------- shared ----------

    private static function lockOn(Call $call, Db $db): array
    {
        $class = Work::lockActive($db, (int) $call->class['id']);
        return Roster::isOn($call->app, $class) ? $class : throw RosterError::of('picture_login_off');
    }

    /** The child of the address, locked: in this class now, and with pictures unless $mayLack. */
    private static function lockChild(Call $call, Db $db, int $classId, bool $mayLack = false): int
    {
        $user = Work::lockUser($db, (int) $call->student['id']);
        if ((Enrollments::find($db, $classId, (int) $user['id'])['status'] ?? '') !== 'active') {
            throw ClassError::of('not_in_class');
        }
        if (!$mayLack && $db->one('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$user['id']]) === null) {
            throw RosterError::of('not_picture_child');
        }
        return (int) $user['id'];
    }

    /** For Badges: the class and the child of the address, held, in a class with picture login. @return array{int, int} */
    public static function holdCard(Call $call, Db $db): array
    {
        $id = (int) self::lockOn($call, $db)['id'];
        return [$id, self::lockChild($call, $db, $id)];
    }

    /**
     * The card says which school the child is from: the account has no address that could. A teacher of two schools has said nothing, and a
     * school that is only an ending without a name (a number below 0) is found again by the domain.
     * @param list<int> $schools @param list<string> $children
     */
    private static function markSchool(Db $db, array $schools, array $children, int $by): void
    {
        if (count($schools) === 1 && $schools[0] > 0) {
            foreach ($children as $id) {
                $db->run('INSERT INTO school_people (user_id, school_id, set_by, set_at) SELECT id, ?, ?, ? FROM users WHERE public_id = ?', [$schools[0], $by, Work::now(), $id]);
            }
        }
    }

    /**
     * Stored about the child: the short name, the school's domain (for the school lock), the school, the class, the encrypted pictures and the badge.
     * $agreed: in a class at home, the version of the policy its parent has just agreed to for this child.
     */
    private static function create(Call $call, Db $db, int $classId, string $name, ?string $school, ?int $agreed): array
    {
        $public = Accounts::publicId();
        $now = Work::now();
        $db->run("INSERT INTO users (public_id, auth_type, role, role_source, hd, display_name, name_source, created_at) VALUES (?, 'roster', 'student', 'roster', ?, ?, 'teacher', ?)",
            [$public, $school, $name, $now]);
        $userId = (int) $db->pdo()->lastInsertId();
        $agreed === null || Agreement::record($call, $db, $classId, $userId, $agreed, madePlayer: true);
        $db->run('INSERT INTO roster_credentials (user_id, pin_pictures, rotated_at) VALUES (?, ?, ?)',
            [$userId, Pictures::seal(Pictures::pick(Roster::length($db, $classId)), $userId, $call->app->config), $now]);
        Enrollments::enter($db, $classId, $userId, $call->caller->userId);
        Work::audit($call, 'user.created', $classId, 'user', $userId, ['role' => 'student', 'source' => 'roster']);
        return ['id' => $public, 'display_name' => $name];
    }

    private static function card(App $app, array $r): array
    {
        return ['id' => $r['public_id'], 'display_name' => $r['display_name'], 'pictures' => Pictures::open($r['pin_pictures'], (int) $r['user_id'], $app->config),
            'locked' => (int) $r['failed_count'] >= Roster::TRIES, 'badge' => $r['badge'] === null ? null : (int) $r['badge']];
    }

    /** The children in the class now, with and without pictures ("pictures" null). Not those a parent has not agreed for: no card is made or shown. @return list<array<string,mixed>> */
    private static function everyone(Db $db, int $classId): array
    {
        return $db->all("SELECT u.id AS user_id, u.public_id, r.user_id AS pictures FROM enrollments e JOIN users u ON u.id = e.user_id
            LEFT JOIN roster_credentials r ON r.user_id = u.id WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.role = 'student' AND NOT " . Agreement::BLOCKED . '
            ORDER BY u.display_name, u.id', [$classId]);
    }

    /** login_cards_for_class of tests/migrations/queries.txt: only children who are in the class now, and in a class at home only those with an agreement. */
    private static function rows(Db $db, int $classId, ?int $userId = null): array
    {
        return $db->all("SELECT r.user_id, u.public_id, u.display_name, r.pin_pictures, r.failed_count, b.badge FROM enrollments e
            JOIN roster_credentials r ON r.user_id = e.user_id LEFT JOIN roster_badges b ON b.user_id = e.user_id JOIN users u ON u.id = e.user_id
            WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.role = 'student' AND NOT " . Agreement::BLOCKED . ($userId === null ? '' : ' AND u.id = ?') . '
            ORDER BY u.display_name, u.id', $userId === null ? [$classId] : [$classId, $userId]);
    }
}
