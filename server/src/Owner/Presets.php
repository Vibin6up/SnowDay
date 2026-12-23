<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\Identity;
use SnowDay\Core\{ApiError, Call, Db, Flags, Response};

/** "When this address first signs in, make it a teacher" (PLAT-35). The address becomes a fingerprint and a hint, and is forgotten. */
final class Presets
{
    private const DAYS = 90;
    private const HINT = 40;                 // role_preassignments.email_hint

    /** An account that takes the preset's place: an adult's whose address is stored. One without says nothing about it (D32). */
    private const HOLDER = "role <> 'student' AND email IS NOT NULL";

    public static function list(Call $call): Response
    {
        self::tidy($call->app->db);              // so that the list shows what a sign-in would do
        $rows = $call->app->db->all('SELECT * FROM role_preassignments WHERE expires_at > ? ORDER BY id DESC LIMIT 500', [Work::now()]);
        return Response::json(['preassignments' => array_map(self::show(...), $rows)]);
    }

    /**
     * Rows that must not count. A parent is not approved beforehand while parents are held: no call writes such a row, but one put
     * into the table by hand would. And a preset can never apply once its address belongs to an adult's account. Also nightly.
     * @return int how many presets were removed
     */
    public static function tidy(Db $db): int
    {
        if ((new Flags($db))->get('parent_approval') !== true) {
            $db->run("UPDATE role_preassignments SET approval = 'pending' WHERE role = 'parent' AND approval = 'approved'");
        }
        $gone = 0;
        foreach ($db->all('SELECT id FROM role_preassignments WHERE email_hmac IN (SELECT email_hmac FROM users WHERE ' . self::HOLDER . ')') as $row) {
            $gone += $db->run('DELETE FROM role_preassignments WHERE id = ?', [$row['id']]);
        }
        return $gone;
    }

    /** The same address again replaces what was set for it. */
    public static function create(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, 'email', 'role', 'approval');
        $email = Work::address($f, 'email');
        $role = $f->choice('role', ['student', 'teacher', 'parent']);
        $approval = $f->choice('approval', ['pending', 'approved'], false);
        if ($role === 'student' && $approval !== null) {
            $f->problem('approval', 'Only for teachers and parents.');
        }
        if ($role === 'parent' && $approval === 'approved') {
            // Sign-in does not ask the flag parent_approval, so a yes given now would still count after the flag went off.
            $f->problem('approval', 'A parent always waits for your yes after signing in.');
        }
        $f->done();
        $approval = match ($role) {
            'student' => 'none',
            'parent' => 'pending',
            'teacher' => $approval ?? 'approved',
        };
        $config = $call->app->config;
        $print = Identity::fingerprintOf($email, $config);
        if (hash_equals(Identity::fingerprintOf((string) $config->get('owner_email'), $config), $print)) {
            throw OwnerError::of('is_owner');
        }
        // That a student has this address, or somebody who was one, is not said (D32): the preset is stored like any other, and sign-in
        // never asks for it while that account exists.
        $there = $call->app->db->one('SELECT public_id FROM users WHERE email_hmac = ? AND ' . self::HOLDER . ' ORDER BY id LIMIT 1', [$print]);
        if ($there !== null) {
            throw OwnerError::of('account_exists', ['account' => $there['public_id']]);
        }
        $row = Work::run($call->app->db, function (Db $db) use ($call, $print, $email, $role, $approval): array {
            $v = [self::hint($email, $role), $role, $approval, $call->caller->userId, Work::now(), Work::now(self::DAYS * 86400)];
            $db->run('INSERT INTO role_preassignments (email_hmac, email_hint, role, approval, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE email_hint = ?, role = ?, approval = ?, created_by = ?, created_at = ?, expires_at = ?', [$print, ...$v, ...$v]);
            $row = $db->one('SELECT * FROM role_preassignments WHERE email_hmac = ?', [$print]);
            Work::audit($call, 'owner.preset_created', 'preset', (int) $row['id'], ['role' => $role, 'approval' => $approval]);
            return $row;
        });
        return Response::json(['preassignment' => self::show($row)], 201);
    }

    public static function delete(Call $call): Response
    {
        $id = Work::rowId($call, 'preset');
        Work::run($call->app->db, function (Db $db) use ($call, $id): void {
            if ($db->run('DELETE FROM role_preassignments WHERE id = ?', [$id]) !== 1) {
                throw ApiError::of('not_found');
            }
            Work::audit($call, 'owner.preset_deleted', 'preset', $id);
        });
        return Response::none();
    }

    /** "da…@school.example" for an adult; for a student the domain alone (D32, and a check in the database). */
    private static function hint(string $email, string $role): string
    {
        $at = (int) strrpos($email, '@');
        $name = $role === 'student' ? '' : mb_substr($email, 0, $at > 3 ? 2 : 1) . '…';
        $domain = substr($email, $at + 1);
        $room = self::HINT - 1 - mb_strlen($name);
        while (strlen($domain) > $room && substr_count($domain, '.') > 1) {
            $domain = substr($domain, strpos($domain, '.') + 1);         // a long one loses its first words
        }
        return "$name@" . substr($domain, -$room);
    }

    private static function show(array $p): array
    {
        return ['id' => (string) $p['id'], 'hint' => $p['email_hint'], 'role' => $p['role'], 'approval' => $p['approval'],
            'created_at' => Work::ms($p['created_at']), 'expires_at' => Work::ms($p['expires_at'])];
    }
}
