<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\SignIn;
use SnowDay\Bin\{ChildData, Deletions, NoteError, TakenBack};
use SnowDay\Core\{ApiError, Call, Db, Response};

/** The parent's page (PLAT-80): each child's agreement, giving it, and taking it back. App has checked that the caller is on the staff of {cid}. */
final class AgreementCalls
{
    /** In a school class: needed false, and nobody in the list. */
    public static function list(Call $call): Response
    {
        $db = $call->app->db;
        $id = (int) $call->class['id'];
        $owner = $db->one('SELECT o.id, o.role, o.approval, o.status, o.hd, o.email_domain FROM classes c JOIN users o ON o.id = c.owner_user_id WHERE c.id = ?', [$id]);
        $parent = (int) $owner['id'];
        $home = Enrollments::isFamily($db, $id);
        $mine = $home && $parent === $call->caller->userId && $call->caller->role === 'parent';
        $open = $mine && Agreement::isOpen($call->app);
        $rows = !$home ? [] : $db->all("SELECT u.id, u.public_id, u.display_name, e.status FROM enrollments e JOIN users u ON u.id = e.user_id
            WHERE e.class_id = ? AND u.status <> 'deleted' AND (e.status <> 'pending' OR (e.status = 'pending' AND e.joined_at > ?)) ORDER BY u.display_name, u.id",
            [$id, Enrollments::requestsSince($call->app->config)]);
        // Taken back: the parent's own record. Without the child, whose player may be gone.
        $back = !$mine ? [] : $db->all('SELECT policy_version, agreed_at, withdrawn_at FROM parent_agreements WHERE parent_no = ? AND withdrawn_at IS NOT NULL ORDER BY withdrawn_at DESC, id DESC LIMIT 50', [$parent]);
        $shown = array_map(fn (array $r): array => ['id' => $r['public_id'], 'display_name' => $r['display_name'], 'status' => $r['status'],
            'agreement' => self::show($a = Agreement::of($db, $parent, (int) $r['id'])) === null ? null : self::show($a) + ['deletes' => $a['made_player'] ? 'player' : 'class']], $rows);
        return Response::json(['needed' => $home, 'open' => $home && Agreement::isOpen($call->app), 'can_agree' => $mine,
            // By name: the pilot fence is the same as for a teacher's list. A child with a school's Google account types the code.
            'can_add' => $open && (new Schools($db))->mayAdd($call->app, $owner), 'version' => Agreement::VERSION,
            // Who left is another grown-up's now, and is shown only while there is something to take back.
            'students' => array_values(array_filter($shown, fn (array $x): bool => $x['status'] !== 'left' || $x['agreement'] !== null)),
            'withdrawn' => array_map(fn (array $a): array => self::show($a) + ['withdrawn_at' => Work::ms($a['withdrawn_at'])], $back)]);
    }

    private static function show(?array $a): ?array
    {
        return $a === null ? null : ['version' => (int) $a['policy_version'], 'agreed_at' => Work::ms($a['agreed_at'])];
    }

    /**
     * "I agree" for one child who is in the class, asked to join it, or was taken out by this parent. It lets nobody in: that is
     * /admit, as in every class.
     */
    public static function give(Call $call): Response
    {
        $f = $call->fields();
        foreach (array_diff(array_keys($call->body), ['version', 'guardian']) as $other) {
            $f->problem((string) $other, 'This cannot be changed here.');
        }
        $version = Agreement::readTick($f, $call->body);
        $f->done();
        $childId = (int) $call->student['id'];
        Work::run($call->app->db, function (Db $db) use ($call, $childId, $version): void {
            $class = Work::lockActive($db, (int) $call->class['id']);
            $id = (int) $class['id'];
            $user = Work::lockUser($db, $childId);
            if (!Enrollments::isFamily($db, $id)) {
                throw AgreementError::of('not_a_home_class');
            }
            $row = Enrollments::find($db, $id, $childId);
            if ($user['status'] === 'deleted' || $row === null) {
                throw ApiError::of('not_found');
            }
            // A child who moved away is not this parent's to agree for: the class code brings them back.
            if ($row['status'] === 'left' || ($row['status'] === 'removed' && $row['ended_at'] === null) || ($row['status'] === 'pending' && $row['joined_at'] <= Enrollments::requestsSince($call->app->config))) {
                throw ClassError::of('not_in_class');
            }
            if (Enrollments::staysInSchool($db, $id, $childId)) {
                throw ClassError::of('in_school_class');        // agreeing would lead nowhere
            }
            Agreement::mustBeOpen($call, $class);
            Agreement::record($call, $db, $id, $childId, $version);
        });
        return Response::json(['agreement' => self::show(Agreement::of($call->app->db, $call->caller->userId, $childId))]);
    }

    /**
     * "I take it back". The child is signed out and out of the parent's classes in the same moment, and what was collected goes.
     * The whole player goes only when this very agreement made it (a name the parent added) and it has never been in anybody else's
     * class: made_player says so, and entering a school class ends that for good (Agreement::entered). Of every other child only what belongs to
     * this parent's family classes goes. So a click here cannot delete anything of a school's. Works while family classes are closed.
     */
    public static function withdraw(Call $call): Response
    {
        $f = $call->fields();
        $typed = $f->text('confirm', 100);
        $f->done();
        $db = $call->app->db;
        $childId = (int) $call->student['id'];
        $me = (int) $call->caller->userId;
        $now = Work::now();
        $deleted = Work::run($db, function (Db $db) use ($call, $childId, $me, $typed, $now): string {
            $mine = Agreement::classesOf($db, $me, $childId);
            foreach ($mine as $classId) {
                Work::lockClass($db, $classId);
            }
            $user = Work::lockUser($db, $childId);
            if ($user['status'] === 'deleted') {
                throw ApiError::of('not_found');
            }
            $agreement = Agreement::of($db, $me, $childId) ?? throw AgreementError::of('no_agreement');
            if ($typed !== $user['display_name']) {
                throw ApiError::of('invalid', null, ['confirm' => "Type the child's name exactly as it is shown."]);
            }
            // Was in, not only asked: a request keeps no end date.
            $been = (int) $db->one("SELECT COUNT(*) AS n FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN family_classes f ON f.class_id = c.id
                WHERE e.user_id = ? AND c.owner_user_id = ? AND (e.status = 'active' OR e.ended_at IS NOT NULL)", [$childId, $me])['n'];
            $in = Enrollments::current($db, $childId);
            $db->run('UPDATE parent_agreements SET withdrawn_at = ? WHERE parent_no = ? AND child_no = ? AND withdrawn_at IS NULL AND keep_until IS NULL', [$now, $me, $childId]);
            Agreement::clear($db, $mine, $childId, $me, $now);
            // While the child is in another class, that class's grown-up decides about the playing.
            if ($in === null || in_array((int) $in['id'], $mine, true)) {
                SignIn::sessions($call)->revokeAll($childId);
            }
            // made_player alone says so for every call. Asked once more, for a row that no call of ours wrote: a player with a place anywhere
            // else is not deleted from here.
            $elsewhere = $db->one("SELECT e.class_id FROM enrollments e JOIN classes c ON c.id = e.class_id LEFT JOIN family_classes f ON f.class_id = c.id
                WHERE e.user_id = ? AND (c.owner_user_id <> ? OR f.class_id IS NULL) AND (e.status = 'active' OR e.ended_at IS NOT NULL) LIMIT 1", [$childId, $me]) !== null;
            $what = $agreement['made_player'] && !$elsewhere ? 'player' : ($been > 0 ? 'class' : 'nothing');
            if ($what === 'player') {
                // Closed for every call from here on, also while its rows are still being removed.
                $db->run("UPDATE users SET status = 'deleted', deleted_at = ? WHERE id = ?", [$now, $childId]);
            }
            Work::audit($call, 'agreement.withdrawn', (int) $call->class['id'], 'user', $childId, ['deleted' => $what]);
            return $what;
        });
        return Response::json(['withdrawn' => true, 'deleted' => $deleted, 'finished' => self::finish($call, $me, $childId, $now, $deleted === 'player')]);
    }

    /**
     * Outside the database: the note that lets a restored backup be put right again; then the player, in the one way a child's data is
     * deleted, shared with bin/delete_student.php. False: the nightly job does the rest (Nightly::agreements).
     */
    private static function finish(Call $call, int $me, int $childId, string $at, bool $player): bool
    {
        try {
            require_once __DIR__ . '/../../bin/data/load.php';
            Deletions::$folder = $call->app->config->dir;
            TakenBack::note($call->app->db, $me, $childId, $at);
            if ($player && $call->app->db->isNewerThanCode()) {
                return false;
            }
            $player && ChildData::delete($call->app->db, $childId, 'agreement_withdrawn', time(), $call->caller->role);
            return true;
        } catch (NoteError $e) {
            error_log('Snow Day: ' . $e->getMessage());          // a path, no name
            return false;
        } catch (\PDOException $e) {
            return Db::isUnavailable($e) ? false : throw $e;
        }
    }
}
