<?php
declare(strict_types=1);

namespace SnowDay\Rt;

use SnowDay\Core\{ApiError, Call, Response};
use SnowDay\Settings\{Resolver, Store};

/**
 * Controller methods for realtime tickets, class people cache, neighborhoods, house moving, teacher moderation,
 * and private porch sticker inbox. Every endpoint is gated by Flags::get('neighborhoods') !== 'off' (per-class override aware).
 */
final class RtCalls
{
    public const MOD_ACTIONS = [
        'eyes_up',
        'release',
        'quiet',
        'unquiet',
        'send_home',
        'gather',
        'kick',
    ];

    private const MOD_DEFAULT_TTL = [
        'eyes_up' => 300,
        'release' => 0,
        'quiet' => 300,
        'unquiet' => 0,
        'send_home' => 0,
        'gather' => 60,
        'kick' => 0,
    ];

    /** POST /api/v1/rt/ticket */
    public static function ticket(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = self::resolveClass($call);
        $mode = self::requireEnabled($call, $class['flags_json'] ?? null);
        if ($mode !== 'live') {
            throw new ApiError(503, 'neighborhoods_saved', 'Live play is resting right now. You can visit your saved street.');
        }

        $f = $call->fields();
        $nid = $f->number('neighborhood_id', 0, 0xffffffff, false);
        $visInput = $call->body['vis'] ?? 0;
        $visNorm = TicketSigner::normalizeVis($visInput);
        if ($visNorm === -1) {
            $f->problem('vis', 'Visibility must be 0 or 1.');
        }
        $f->done();

        $db = $call->app->db;
        $classId = (int) $class['id'];
        $street = ($nid !== null && $nid > 0)
            ? Neighborhoods::getStreet($db, $classId, $nid, $caller->userId)['street']
            : Neighborhoods::ensureDefaultStreet($db, $classId);

        $isStaff = self::isStaffInClass($call, $class);
        $role = $isStaff ? 'staff' : 'student';
        // Strictly clamp invisible mode to staff only.
        $vis = ($isStaff && $visNorm === 1) ? 1 : 0;

        $user = $db->one('SELECT public_id FROM users WHERE id = ?', [$caller->userId]) ?? throw ApiError::of('not_found');
        $settings = self::resolveSocialSettings($call, $classId, $caller->userId, $isStaff);
        $homeLot = $isStaff ? 0 : Neighborhoods::homeLotInStreet($db, $caller->userId, (int) $street['id']);
        $cap = max(1, min(TicketSigner::MAX_ROOM_HARD, (int) ($class['presence_cap'] ?? $call->app->flags->get('default_presence_cap'))));

        $signer = TicketSigner::fromConfig($call->app->config);
        $ticket = $signer->sign([
            'uid' => $user['public_id'],
            'cid' => $class['public_id'],
            'nid' => (int) $street['id'],
            'home_lot' => $homeLot,
            'cap' => $cap,
            'role' => $role,
            'vis' => $vis,
            'social' => $settings['social'],
            'watch' => $isStaff,
            'resident' => $homeLot > 0,
            'calm' => $settings['calm'],
        ]);

        $relayUrl = (string) ($call->app->config->get('rt', 'url') ?? '');
        return Response::json([
            'url' => $relayUrl,
            'ticket' => $ticket,
            'nid' => (int) $street['id'],
            'vis' => $vis,
            'expires_in' => $signer->ttlSec(),
        ]);
    }

    /** GET /api/v1/me/class/people (ETag cached; zero emails, zero numeric DB IDs, zero question grades). */
    public static function classPeople(Call $call): Response
    {
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        $db = $call->app->db;
        $classId = (int) $class['id'];

        $students = $db->all(
            "SELECT u.public_id, u.display_name,
                    COALESCE(ss.appearance_grade, cs.appearance_grade, c.grade) AS appearance_grade,
                    p.look_json, p.look_rev, p.equip_json, p.equip_rev, p.porch_rev
             FROM enrollments e
             JOIN users u ON u.id = e.user_id
             JOIN classes c ON c.id = e.class_id
             LEFT JOIN class_settings cs ON cs.class_id = e.class_id
             LEFT JOIN student_settings ss ON ss.class_id = e.class_id AND ss.user_id = e.user_id
             LEFT JOIN player_profiles p ON p.user_id = e.user_id
             WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active'
             ORDER BY u.display_name ASC, u.public_id ASC",
            [$classId]
        );
        $staff = $db->all(
            "SELECT u.public_id, u.display_name
             FROM class_staff s
             JOIN users u ON u.id = s.user_id
             WHERE s.class_id = ? AND u.status = 'active'
             ORDER BY u.display_name ASC, u.public_id ASC",
            [$classId]
        );

        $people = [];
        foreach ($students as $r) {
            $look = self::decodeObj($r['look_json']);
            $equip = self::decodeObj($r['equip_json']);
            $people[] = [
                'id' => $r['public_id'],
                'display_name' => $r['display_name'],
                'appearance_grade' => (int) $r['appearance_grade'],
                'role' => 'student',
                'look' => $look,
                'pet' => $equip['pet'] ?? null,
                'ride' => $equip['ride'] ?? null,
                'trail' => $equip['trail'] ?? null,
                'revs' => [
                    'look' => (int) ($r['look_rev'] ?? 0),
                    'equip' => (int) ($r['equip_rev'] ?? 0),
                    'porch' => (int) ($r['porch_rev'] ?? 0),
                ],
            ];
        }
        foreach ($staff as $r) {
            $people[] = [
                'id' => $r['public_id'],
                'display_name' => $r['display_name'],
                'appearance_grade' => null,
                'role' => 'staff',
                'look' => null,
                'pet' => null,
                'ride' => null,
                'trail' => null,
                'revs' => ['look' => 0, 'equip' => 0, 'porch' => 0],
            ];
        }

        $payload = ['class_id' => $class['public_id'], 'people' => $people];
        $etag = '"' . substr(hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES)), 0, 16) . '"';
        if (trim($call->request->header('If-None-Match')) === $etag) {
            return new Response(304, '', ['ETag' => $etag]);
        }
        return Response::json($payload, 200, ['ETag' => $etag]);
    }

    /** GET /api/v1/neighborhoods */
    public static function listStreets(Call $call): Response
    {
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        return Response::json(['streets' => Neighborhoods::listForClass($call->app->db, (int) $class['id'])]);
    }

    /** GET /api/v1/neighborhoods/{nid} */
    public static function getStreet(Call $call): Response
    {
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        $nid = self::requireNid($call);
        $res = Neighborhoods::getStreet($call->app->db, (int) $class['id'], $nid, $call->caller?->userId);
        if (trim($call->request->header('If-None-Match')) === $res['etag']) {
            return new Response(304, '', ['ETag' => $res['etag']]);
        }
        return Response::json($res['street'], 200, ['ETag' => $res['etag']]);
    }

    /** POST /api/v1/houses/move and POST /api/v1/teacher/classes/{cid}/students/{sid}/house/move (staff bypasses cooldown). */
    public static function moveHouse(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        $extra = array_diff(array_keys($call->body), ['neighborhood_id', 'lot_no']);
        if ($extra !== []) {
            throw ApiError::of('invalid', null, ['fields' => 'Unexpected fields are not allowed.']);
        }
        $f = $call->fields();
        $targetNid = $f->number('neighborhood_id', 1, 0xffffffff);
        $targetLot = $f->number('lot_no', 1, 30);
        $f->done();

        $isTeacher = $call->class !== null && $call->student !== null && self::isStaffInClass($call, $class);
        $targetUserId = $isTeacher ? (int) $call->student['id'] : $caller->userId;
        $res = Neighborhoods::moveHouse($call->app->db, (int) $class['id'], $targetUserId, (int) $targetNid, (int) $targetLot, $isTeacher);
        return Response::json($res);
    }

    /** PATCH /api/v1/teacher/classes/{cid}/neighborhoods/{nid}/layout */
    public static function setLayout(Call $call): Response
    {
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        if (!self::isStaffInClass($call, $class)) {
            throw ApiError::of('forbidden');
        }
        $nid = self::requireNid($call);
        $f = $call->fields();
        $layoutIdx = $f->number('layout_idx', 0, Neighborhoods::LAYOUT_COUNT - 1);
        $f->done();
        return Response::json(Neighborhoods::setLayout($call->app->db, (int) $class['id'], $nid, (int) $layoutIdx));
    }

    /** POST /api/v1/teacher/classes/{cid}/neighborhoods */
    public static function openStreet(Call $call): Response
    {
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        if (!self::isStaffInClass($call, $class)) {
            throw ApiError::of('forbidden');
        }
        return Response::json(Neighborhoods::openExtraStreet($call->app->db, (int) $class['id']), 201);
    }

    /** POST /api/v1/teacher/classes/{cid}/mod (forwards HMAC-signed moderation command to relay /internal/mod). */
    public static function mod(Call $call): Response
    {
        $class = self::resolveClass($call);
        $mode = self::requireEnabled($call, $class['flags_json'] ?? null);
        if ($mode !== 'live') {
            throw new ApiError(503, 'neighborhoods_saved', 'Live play is resting right now.');
        }
        if (!self::isStaffInClass($call, $class)) {
            throw ApiError::of('forbidden');
        }

        $extra = array_diff(array_keys($call->body), ['cid', 'all', 'target', 'act', 'ttl']);
        if ($extra !== []) {
            throw ApiError::of('invalid', null, ['fields' => 'Unexpected fields are not allowed.']);
        }
        if (array_key_exists('cid', $call->body) && $call->body['cid'] !== $class['public_id']) {
            throw ApiError::of('not_found');
        }

        $f = $call->fields();
        $act = (string) $f->choice('act', self::MOD_ACTIONS);
        $ttlInput = $f->number('ttl', 0, 3600, false);
        $targetInput = $call->body['target'] ?? null;
        $allInput = $call->body['all'] ?? null;
        if ($allInput !== null && !is_bool($allInput)) {
            $f->problem('all', 'Must be true or false.');
        }
        $target = 'all';
        $hasSpecificTarget = $targetInput !== null && $targetInput !== '' && $targetInput !== 'all';
        if ($allInput === true && $hasSpecificTarget) {
            $f->problem('target', 'Do not pass both target and all: true.');
        } elseif ($allInput === false && !$hasSpecificTarget) {
            $f->problem('target', 'Pick a student or set all to true.');
        } elseif ($hasSpecificTarget) {
            if (!is_string($targetInput) || !preg_match('/^[A-Za-z0-9_-]{1,24}$/D', $targetInput)) {
                $f->problem('target', 'Invalid student id.');
            } else {
                $target = $targetInput;
            }
        }
        $f->done();

        if ($target !== 'all') {
            // Confirm the target belongs to THIS class (never allow modding another class's student).
            $stu = $call->app->guard->studentInClass($target, $class);
            if (($stu['status'] ?? '') !== 'active') {
                throw ApiError::of('not_found');
            }
        }

        $ttl = $ttlInput !== null ? (int) $ttlInput : (self::MOD_DEFAULT_TTL[$act] ?? 0);
        $internalUrl = $call->app->config->get('rt', 'internal_url');
        $hmacSecret = $call->app->config->get('rt', 'hmac_secret');
        if (!is_string($internalUrl) || trim($internalUrl) === '' || str_contains($internalUrl, 'CHANGE_ME')
            || !is_string($hmacSecret) || strlen($hmacSecret) < 32 || str_contains($hmacSecret, 'CHANGE_ME')) {
            throw new ApiError(503, 'rt_not_configured', 'Live moderation is not switched on right now.');
        }

        $baseUrl = rtrim(trim($internalUrl), '/');
        $parts = parse_url($baseUrl);
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        $isLoopback = in_array($host, ['127.0.0.1', 'localhost', '::1', '[::1]'], true);
        if ($scheme !== 'https' && !($scheme === 'http' && $isLoopback)) {
            throw new ApiError(503, 'rt_not_configured', 'Live moderation is not switched on right now.');
        }

        $payload = [
            'cid' => (string) $class['public_id'],
            'target' => $target,
            'act' => $act,
            'ttl' => $ttl,
        ];
        $rawBody = json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
        $ts = time();
        $canonical = "$ts\nPOST\n/internal/mod\n$rawBody";
        $sig = hash_hmac('sha256', $canonical, $hmacSecret);

        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => implode("\r\n", [
                    'Content-Type: application/json',
                    "X-SD-Timestamp: $ts",
                    "X-SD-Signature: $sig",
                    'Content-Length: ' . strlen($rawBody),
                ]) . "\r\n",
                'content' => $rawBody,
                'timeout' => 3.0,
                'ignore_errors' => true,
            ],
        ]);
        $resp = @file_get_contents($baseUrl . '/internal/mod', false, $ctx);
        if (!is_string($resp)) {
            throw new ApiError(503, 'rt_unavailable', 'Live street could not be reached right now.');
        }
        $status = 0;
        foreach ($http_response_header ?? [] as $line) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $line, $m)) {
                $status = (int) $m[1];
            }
        }
        if ($status < 200 || $status >= 300) {
            throw new ApiError(503, 'rt_unavailable', 'Live street could not be reached right now.');
        }
        $decoded = json_decode($resp, true);
        return Response::json([
            'ok' => true,
            'act' => $act,
            'applied' => is_array($decoded) ? (int) ($decoded['applied'] ?? 0) : 0,
        ]);
    }

    /** GET /api/v1/me/house/stickers (private to house owner). */
    public static function listStickers(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        return Response::json(Neighborhoods::listStickersForOwner($call->app->db, (int) $class['id'], $caller->userId));
    }

    /** Enforce Flags::get('neighborhoods') !== 'off' (with per-class flags_json override support). */
    public static function requireEnabled(Call $call, ?string $classFlagsJson): string
    {
        $mode = (string) $call->app->flags->forClass($classFlagsJson)['neighborhoods'];
        if ($mode === 'off') {
            throw new ApiError(503, 'neighborhoods_off', 'Neighborhoods are turned off right now.');
        }
        return $mode;
    }

    public static function resolveClass(Call $call): array
    {
        $db = $call->app->db;
        if ($call->class !== null) {
            return $db->one('SELECT id, public_id, flags_json, lots_per_neighborhood, presence_cap, move_cooldown_min, status FROM classes WHERE id = ?', [(int) $call->class['id']])
                ?? throw ApiError::of('not_found');
        }
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $cid = $call->request->query['class'] ?? null;
        if (is_string($cid) && $cid !== '') {
            if (!preg_match('/^[\x20-\x7E]{1,24}$/D', $cid)) {
                throw ApiError::of('not_found');
            }
            $staffClass = $call->app->guard->classStaff($caller, $cid);
            return $db->one('SELECT id, public_id, flags_json, lots_per_neighborhood, presence_cap, move_cooldown_min, status FROM classes WHERE id = ?', [(int) $staffClass['id']])
                ?? throw ApiError::of('not_found');
        }
        if ($caller->role !== 'student' && !$caller->isApproved()) {
            throw ApiError::of('forbidden');
        }
        $row = $db->one(
            "SELECT c.id, c.public_id, c.flags_json, c.lots_per_neighborhood, c.presence_cap, c.move_cooldown_min, c.status
             FROM enrollments e
             JOIN classes c ON c.id = e.class_id
             WHERE e.live_user = ? AND c.status = 'active'",
            [$caller->userId]
        );
        return $row ?? throw new ApiError(404, 'no_class', 'Join a class to visit your neighborhood.');
    }

    public static function isStaffInClass(Call $call, array $class): bool
    {
        $caller = $call->caller;
        if ($caller === null || !$caller->isApproved()) {
            return false;
        }
        if ($call->class !== null && (int) $call->class['id'] === (int) $class['id']) {
            return true;
        }
        return $call->app->db->one(
            'SELECT staff_role FROM class_staff WHERE class_id = ? AND user_id = ?',
            [(int) $class['id'], $caller->userId]
        ) !== null;
    }

    private static function requireNid(Call $call): int
    {
        $raw = $call->ids['nid'] ?? '';
        if (!preg_match('/^\d{1,10}$/D', $raw) || (int) $raw < 1) {
            throw ApiError::of('not_found');
        }
        return (int) $raw;
    }

    /** @return array{social:string, calm:bool} */
    private static function resolveSocialSettings(Call $call, int $classId, int $userId, bool $isStaff): array
    {
        if ($isStaff) {
            return ['social' => 'on', 'calm' => false];
        }
        try {
            $classLayer = Store::ofClass($call->app->db, $classId);
            $childLayer = Store::ofChildren($call->app->db, $classId, $userId)[$userId] ?? Store::NOTHING;
            $values = Resolver::values($classLayer, $childLayer);
            $social = (string) ($values['social']['value'] ?? 'on');
            if (!in_array($social, ['on', 'quiet', 'solo'], true)) {
                $social = 'on';
            }
            return ['social' => $social, 'calm' => (bool) ($values['calmMode']['value'] ?? false)];
        } catch (\Throwable) {
            return ['social' => 'on', 'calm' => false];
        }
    }

    private static function decodeObj(?string $raw): ?array
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        $v = json_decode($raw, true);
        return is_array($v) ? $v : null;
    }
}
