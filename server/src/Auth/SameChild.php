<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{ClassError, Enrollments, Work};
use SnowDay\Core\{ApiError, Call, Db, Response};
use SnowDay\Owner\OwnerError;

/**
 * "This is the same child" (finding B9): a child with a picture card also signed in with Google and typed the class code, and the class has
 * them twice. The teacher says so, and one account is left with both ways to sign in. The game that began first is the one that is kept.
 *
 * The other account is closed, not mixed in: users.status = deleted, which the nightly job removes after 30 days. Until then nothing of it is
 * lost, so the owner can take the two apart again, and only that brings the put-away game back. The Google sign-in alone can be taken off the kept
 * account at any time, also after the 30 days, by the teacher and by the owner (GoogleLinkTeacher::undo): the merge writes the same "linked" row
 * as a teacher's yes does. Only the sealed form of the Google account moves (D32), as in GoogleLinkTeacher.
 */
final class SameChild
{
    /** Nightly::CLOSED_DAYS: after this the closed account is gone, and with it the way back. */
    public const DAYS = 30;

    // ---------- the teacher ----------

    /** {child: the other one, dry_run?}. With dry_run it only says which game would be kept. */
    public static function merge(Call $call): Response
    {
        $f = $call->fields();
        foreach (array_diff(array_keys($call->body), ['child', 'dry_run']) as $name) {
            $f->problem((string) $name, 'This cannot be changed here.');
        }
        $other = $f->text('child', 12);
        $dry = $call->body['dry_run'] ?? false;
        is_bool($dry) || $f->problem('dry_run', 'This must be true or false.');
        $f->done();
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call, $other, $dry): array {
            $classId = (int) Work::lockActive($db, (int) $call->class['id'])['id'];
            if (Enrollments::isFamily($db, $classId)) {
                throw GoogleLinkError::of('family_class');
            }
            // An id from a body: it must be of a child in this very class, or it does not exist.
            $id = !preg_match('/^[a-z0-9]{12}$/D', $other) ? null : $db->one("SELECT u.id FROM users u JOIN enrollments e ON e.live_user = u.id WHERE u.public_id = ? AND e.class_id = ?", [$other, $classId])['id'] ?? null;
            $id !== null && $id !== (int) $call->student['id'] || throw ClassError::of('not_in_class');
            $ids = [(int) $call->student['id'], (int) $id];
            sort($ids);
            $pair = [];
            foreach ($ids as $one) {
                $u = Work::lockUser($db, $one);
                if ($u['role'] !== 'student' || $u['status'] !== 'active' || (Enrollments::find($db, $classId, $one)['status'] ?? '') !== 'active') {
                    throw ClassError::of('not_in_class');
                }
                $pair[$u['google_sub'] === null ? 'pictures' : 'google'] = $u;
            }
            if (count($pair) !== 2) {
                throw GoogleLinkError::of('same_needs_both');
            }
            ['pictures' => $card, 'google' => $google] = $pair;
            [$a, $b] = [self::game($db, $card), self::game($db, $google)];
            $keepsCard = $b['began'] === null || ($a['began'] !== null && $a['began'] <= $b['began']);
            [$kept, $gone, $shown] = $keepsCard ? [$card, $google, [$a, $b]] : [$google, $card, [$b, $a]];
            $say = ['keeps' => $keepsCard ? 'pictures' : 'google', 'kept' => self::say($kept, $shown[0]), 'put_away' => self::say($gone, $shown[1]), 'until' => (time() + self::DAYS * 86400) * 1000];
            if ($dry) {
                return ['done' => false, 'print_card' => false] + $say;
            }
            $now = Work::now();
            $print = $keepsCard ? self::moveGoogle($db, $google, $card) : self::movePictures($call, $db, $card, $google, $classId);
            $db->run('INSERT INTO student_merges (gone_user_id, user_id, class_id, moved, old_name, merged_by, merged_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$gone['id'], $kept['id'], $classId, $keepsCard ? 'google' : 'pictures', $kept['display_name'], $call->caller->userId, $now]);
            self::link($call, $db, (int) $kept['id'], $google, $classId, $now);
            Enrollments::end($db, $classId, (int) $gone['id'], 'left', 'account_deleted', $call->caller->userId);
            $db->run("UPDATE users SET status = 'deleted', deleted_at = ? WHERE id = ?", [Work::now(), $gone['id']]);
            SignIn::sessions($call)->revokeAll((int) $gone['id']);
            Work::audit($call, 'student.same_child', $classId, 'user', (int) $kept['id'], ['kept' => $say['keeps']]);
            return ['done' => true, 'print_card' => $print] + $say;
        }));
    }

    /** When did this account's game begin (null: never played), and how many coins are in it? */
    private static function game(Db $db, array $u): array
    {
        return ['began' => $db->one('SELECT created_at FROM player_profiles WHERE user_id = ?', [$u['id']])['created_at'] ?? null,
            'coins' => (int) ($db->one('SELECT balance FROM wallets WHERE user_id = ?', [$u['id']])['balance'] ?? 0)];
    }

    private static function say(array $u, array $game): array
    {
        return ['id' => $u['public_id'], 'display_name' => $u['display_name'], 'began_at' => Work::ms($game['began']), 'coins' => $game['coins']];
    }

    /** The Google account goes into the card child's row, as after a teacher's yes to a request (GoogleLinkTeacher::tie). "hd" stays where it is. */
    private static function moveGoogle(Db $db, array $from, array $to): bool
    {
        $db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'pending'", [$to['id']]);
        $db->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE id = ?", [$from['id']]);        // first: one Google id, one row
        $db->run("UPDATE users SET auth_type = 'google', google_sub = ?, email_hmac = ?, email_domain = ? WHERE id = ?", [$from['google_sub'], $from['email_hmac'], $from['email_domain'], $to['id']]);
        return false;
    }

    /**
     * The card goes to the Google child, with the name that is printed on it and what the teacher had set for the card child. When the Google
     * child has a card already, that one stays, and it is the one to use: true, print it.
     */
    private static function movePictures(Call $call, Db $db, array $from, array $to, int $classId): bool
    {
        foreach (['student_settings' => 'appearance_grade, q_grade_math, q_grade_ela, subject_mode, game_json, access_json, rev, updated_by, updated_at',
            'student_skill_rules' => 'skill_key, rule, level_floor, level_cap, until_day, updated_by, updated_at'] as $table => $columns) {
            if ($db->one("SELECT user_id FROM $table WHERE class_id = ? AND user_id = ? LIMIT 1", [$classId, $to['id']]) === null) {
                $db->run("INSERT INTO $table (class_id, user_id, $columns) SELECT class_id, ?, $columns FROM $table WHERE class_id = ? AND user_id = ?", [$to['id'], $classId, $from['id']]);
            }
        }
        if ($db->one('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$to['id']]) !== null) {
            return true;
        }
        self::moveCard($call, $db, (int) $from['id'], (int) $to['id']);
        $db->run("UPDATE users SET display_name = ?, name_source = 'teacher' WHERE id = ?", [$from['display_name'], $to['id']]);
        return false;
    }

    /** The pictures are sealed with the number of their child, so they are opened and sealed again. Ones that cannot be read become new ones. */
    private static function moveCard(Call $call, Db $db, int $from, int $to): void
    {
        $row = $db->one('SELECT pin_pictures FROM roster_credentials WHERE user_id = ?', [$from]);
        $pictures = Pictures::open($row['pin_pictures'], $from, $call->app->config) ?? Pictures::pick(Pictures::LENGTH);
        $db->run('UPDATE roster_credentials SET user_id = ?, pin_pictures = ?, failed_count = 0 WHERE user_id = ?', [$to, Pictures::seal($pictures, $to, $call->app->config), $from]);
        $db->run('DELETE FROM roster_badges WHERE user_id = ?', [$to]);
        $db->run('UPDATE roster_badges SET user_id = ? WHERE user_id = ?', [$to, $from]);          // it is printed on the same card
    }

    /**
     * The kept child has a card, so the Google account is something that was added, and can be taken off (GoogleLinkTeacher::cut). Not when there is
     * such a row already: then a teacher had said yes to this account before.
     */
    private static function link(Call $call, Db $db, int $userId, array $google, int $classId, string $now): void
    {
        $who = Identity::fromArray(['sub' => $google['google_sub'], 'fp' => bin2hex((string) $google['email_hmac']), 'domain' => $google['email_domain'], 'hd' => $google['hd'], 'name' => '', 'name_source' => 'auto']);
        $db->run("INSERT IGNORE INTO google_links (user_id, public_id, state, started, google_name, google_account, asked_at, expires_at, approved_by, approved_at)
            VALUES (?, ?, 'linked', 'teacher', ?, ?, ?, ?, ?, ?)", [$userId, Accounts::publicId(), $google['display_name'], GoogleLink::kind($call, $who, $classId), $now, $now, $call->caller->userId, $now]);
    }

    /**
     * For GoogleLinkTeacher::cut, which holds the child's row: the Google account is taken off a child who was made one of two. While the other
     * account is still there, closed, the Google account waits in it, so that taking the two apart gives back everything. Nobody can sign in
     * with it until then, and it goes with that account after the 30 days. False: there is no such account, and nothing is kept.
     */
    public static function park(Db $db, array $kept): bool
    {
        $m = self::last($db, (int) $kept['id']);
        $gone = $m === null ? null : Work::lockUser($db, (int) $m['gone_user_id']);
        if ($gone === null || $gone['status'] !== 'deleted' || $gone['google_sub'] !== null) {
            return false;
        }
        self::moveGoogle($db, $kept, $gone);
        return true;
    }

    /** Until when the put-away account of this child is there, or null. */
    public static function until(Db $db, int $userId): ?int
    {
        return self::shown($db, $userId)['until'] ?? null;
    }

    // ---------- the owner: taking them apart again ----------

    /** For the owner's page about one child: what was put away last, or null. */
    public static function shown(Db $db, int $userId): ?array
    {
        $m = self::last($db, $userId);
        return $m === null ? null : ['at' => Work::ms($m['merged_at']), 'until' => Work::ms($m['merged_at']) + self::DAYS * 86400000, 'display_name' => $m['display_name']];
    }

    private static function last(Db $db, int $userId): ?array
    {
        return $db->one("SELECT m.*, u.display_name FROM student_merges m JOIN users u ON u.id = m.gone_user_id WHERE m.user_id = ? AND u.status = 'deleted'
            ORDER BY m.merged_at DESC, m.gone_user_id DESC LIMIT 1", [$userId]);
    }

    /** Both are again what they were, but for what the kept one has played since: that stays with it. */
    public static function takeApart(Call $call): Response
    {
        $f = $call->fields();
        $f->done();
        $public = Work::run($call->app->db, function (Db $db) use ($call): string {
            $keptId = $db->one("SELECT id FROM users WHERE public_id = ? AND role = 'student' AND status <> 'deleted'", [$call->ids['uid']])['id'] ?? throw ApiError::of('not_found');
            $m = self::last($db, (int) $keptId) ?? throw OwnerError::of('not_merged');
            $class = $m['class_id'] === null ? null : Work::lockClass($db, (int) $m['class_id']);
            $ids = [(int) $keptId, (int) $m['gone_user_id']];
            sort($ids);
            $u = [];
            foreach ($ids as $id) {
                $u[$id] = Work::lockUser($db, $id);
            }
            [$kept, $gone] = [$u[(int) $keptId], $u[(int) $m['gone_user_id']]];
            // Again under the lock: two presses, or the nightly job.
            if ($db->run('DELETE FROM student_merges WHERE gone_user_id = ? AND user_id = ?', [$gone['id'], $kept['id']]) !== 1 || $gone['status'] !== 'deleted') {
                throw OwnerError::of('not_merged');
            }
            // Whose Google account was it? The put-away child's when it moved, else the kept one's. It is with the other one now: with the kept one, or,
            // after "Undo Google", waiting in the closed account. A Google account that was added later stays where it is.
            $merged = $db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'linked' AND approved_at = ?", [$kept['id'], $m['merged_at']]) === 1;
            if ($m['moved'] === 'google' && $gone['google_sub'] === null && $merged) {
                self::moveGoogle($db, $kept, $gone);
            } elseif ($m['moved'] === 'pictures' && $gone['google_sub'] !== null) {
                if ($kept['google_sub'] === null) {
                    self::moveGoogle($db, $gone, $kept);
                } else {
                    $db->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE id = ?", [$gone['id']]);
                }
            }
            if ($m['moved'] === 'pictures' && $db->one('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$gone['id']]) === null
                && $db->one('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$kept['id']]) !== null) {
                self::moveCard($call, $db, (int) $kept['id'], (int) $gone['id']);
                $db->run('UPDATE users SET display_name = ? WHERE id = ? AND display_name = ?', [$m['old_name'], $kept['id'], $gone['display_name']]);
            }
            // It keeps a card of its own beside Google, as before: then Google can still be taken off.
            $now = Work::lockUser($db, (int) $kept['id']);
            if ($now['google_sub'] !== null && $m['class_id'] !== null && $db->one('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$kept['id']]) !== null) {
                self::link($call, $db, (int) $kept['id'], $now, (int) $m['class_id'], Work::now());
            }
            $db->run("UPDATE users SET status = 'active', deleted_at = NULL WHERE id = ?", [$gone['id']]);
            foreach ($ids as $id) {
                SignIn::sessions($call)->revokeAll($id);          // whoever is signed in now came through one of the two ways
            }
            if ($class !== null && $class['status'] === 'active' && Enrollments::current($db, (int) $gone['id']) === null && !Enrollments::isFull($db, $class, $call->app->config)) {
                Enrollments::enter($db, (int) $class['id'], (int) $gone['id'], $call->caller->userId);
            }
            Work::audit($call, 'student.taken_apart', (int) ($class['id'] ?? 0), 'user', (int) $kept['id']);
            return $gone['public_id'];
        });
        return Response::json(['apart' => true, 'other' => $public]);
    }
}
