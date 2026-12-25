<?php
declare(strict_types=1);

namespace SnowDay\Rt;

use PDO;
use SnowDay\Classes\Work;
use SnowDay\Core\{ApiError, Call, Db, Response};

/**
 * Class neighborhood house listing, atomic lot claiming/moving, and closed-set positive porch stickers.
 * Uses server UTC clocks exclusively, enforces neighborhoods feature flag, keeps sticker counts private to owners,
 * and never exposes numeric user DB IDs, emails, question grades, or free text/chat.
 */
final class HouseCalls
{
    public const LOTS_PER_STREET = 10;
    public const LAYOUT_COUNT = 3;
    public const DEFAULT_MOVE_COOLDOWN_MIN = 60;
    public const DEFAULT_TREE_GOAL = 20;
    public const STICKERS = [
        'snowflake',
        'heart',
        'star',
        'cocoa',
        'snowman',
        'mitten',
        'bell',
        'sparkle',
    ];

    /** GET /api/v1/neighborhoods/{nid}/houses */
    public static function houses(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        $nid = self::requireId($call, 'nid');
        $data = self::getHousesData($call->app->db, (int) $class['id'], $nid, (int) $caller->userId);
        // Private because the viewer's own house includes private sticker counts.
        return Response::json($data, 200, ['Cache-Control' => 'private, no-store']);
    }

    /** POST /api/v1/neighborhoods/{nid}/claim */
    public static function claim(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        $nid = self::requireId($call, 'nid');

        self::rejectExtraKeys($call->body, ['lot']);
        $f = $call->fields();
        $lot = $f->number('lot', 0, 29);
        $f->done();

        $isTeacher = self::isTeacherInClass($call, $class);
        $targetUserId = ($isTeacher && $call->student !== null) ? (int) $call->student['id'] : (int) $caller->userId;
        $res = self::claimLot($call->app->db, (int) $class['id'], $nid, (int) $lot, $targetUserId, $isTeacher);
        return Response::json($res['body'], $res['status']);
    }

    /** POST /api/v1/houses/{hid}/sticker */
    public static function sticker(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = self::resolveClass($call);
        self::requireEnabled($call, $class['flags_json'] ?? null);
        $hid = self::requireId($call, 'hid');

        self::rejectExtraKeys($call->body, ['sticker']);
        $f = $call->fields();
        $sticker = $f->choice('sticker', self::STICKERS);
        $f->done();

        $res = self::leaveSticker($call->app->db, (int) $class['id'], $hid, (int) $caller->userId, (string) $sticker);
        return Response::json($res, 201);
    }

    /** Ensure street 1 exists with layout_idx = seq % 3 (seq=1 -> 1). Race-safe across concurrent callers. */
    public static function ensureDefaultStreet(Db $db, int $classId, ?string $now = null): array
    {
        $existing = $db->one(
            'SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE class_id = ? AND seq = 1',
            [$classId]
        );
        if ($existing !== null) {
            return self::formatStreet($existing);
        }
        $now ??= Work::now();
        $layoutIdx = 1 % self::LAYOUT_COUNT;
        try {
            $db->run(
                'INSERT INTO neighborhoods (class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at) VALUES (?, 1, ?, ?, 0, ?, ?)',
                [$classId, $layoutIdx, 'street_1', self::DEFAULT_TREE_GOAL, $now]
            );
        } catch (\PDOException $e) {
            if (!self::isUniqueViolation($e)) {
                throw $e;
            }
        }
        $row = $db->one(
            'SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE class_id = ? AND seq = 1',
            [$classId]
        );
        if ($row === null) {
            throw ApiError::of('not_found');
        }
        return self::formatStreet($row);
    }

    /**
     * Returns lots 0..9 (or 0..lotCount-1), owner public_id only (zero numeric user ID, email, or question level),
     * house look/porch/jingle, and private sticker counts strictly for the viewer's own house.
     *
     * @return array<string,mixed>
     */
    public static function getHousesData(Db $db, int $classId, int $nid, int $viewerUserId): array
    {
        $street = $db->one(
            'SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE id = ? AND class_id = ?',
            [$nid, $classId]
        );
        if ($street === null) {
            throw ApiError::of('not_found');
        }

        $lotCount = self::lotCount($db, $classId);
        $houseRows = $db->all(
            'SELECT h.id, h.lot_no, h.user_id, u.public_id AS owner_id, h.tier, h.colour, h.roof, h.theme,
                    h.porch_json, h.jingle_json, h.moved_at, h.updated_at
             FROM houses h
             JOIN users u ON u.id = h.user_id
             WHERE h.neighborhood_id = ?
             ORDER BY h.lot_no ASC',
            [$nid]
        );

        $byLot = [];
        $ownHouseId = null;
        foreach ($houseRows as $h) {
            $lotIdx = (int) $h['lot_no'] - 1;
            $byLot[$lotIdx] = $h;
            if ((int) $h['user_id'] === $viewerUserId) {
                $ownHouseId = (int) $h['id'];
            }
        }

        $ownStickers = null;
        if ($ownHouseId !== null) {
            $counts = array_fill_keys(self::STICKERS, 0);
            $stickerRows = $db->all(
                'SELECT sticker, COUNT(*) AS n FROM house_stickers WHERE house_id = ? GROUP BY sticker',
                [$ownHouseId]
            );
            foreach ($stickerRows as $sr) {
                $code = (string) $sr['sticker'];
                if (array_key_exists($code, $counts)) {
                    $counts[$code] = (int) $sr['n'];
                }
            }
            $ownStickers = [
                'total' => array_sum($counts),
                'counts' => $counts,
            ];
        }

        $lots = [];
        for ($lot = 0; $lot < $lotCount; $lot++) {
            if (!isset($byLot[$lot])) {
                $lots[] = [
                    'lot' => $lot,
                    'occupied' => false,
                    'house' => null,
                ];
                continue;
            }
            $h = $byLot[$lot];
            $isMine = (int) $h['user_id'] === $viewerUserId;
            $entry = [
                'house_id' => (int) $h['id'],
                'lot' => $lot,
                'owner_id' => (string) $h['owner_id'],
                'look' => [
                    'tier' => (int) $h['tier'],
                    'colour' => $h['colour'],
                    'roof' => $h['roof'],
                    'theme' => $h['theme'],
                ],
                'porch' => self::decodeJsonObj($h['porch_json']),
                'jingle' => self::decodeJsonObj($h['jingle_json']),
                'moved_at' => $h['moved_at'],
                'updated_at' => $h['updated_at'],
                'is_mine' => $isMine,
            ];
            if ($isMine && $ownStickers !== null) {
                $entry['stickers'] = $ownStickers;
            }
            $lots[] = [
                'lot' => $lot,
                'occupied' => true,
                'house' => $entry,
            ];
        }

        $occupied = count($byLot);
        return [
            'neighborhood_id' => (int) $street['id'],
            'seq' => (int) $street['seq'],
            'layout_idx' => (int) $street['layout_idx'],
            'name_key' => $street['name_key'],
            'tree_lights' => (int) $street['tree_lights'],
            'tree_goal' => (int) $street['tree_goal'],
            'lot_count' => $lotCount,
            'occupied_lots' => $occupied,
            'free_lots' => max(0, $lotCount - $occupied),
            'lots' => $lots,
        ];
    }

    /**
     * Atomically claims or moves a user's house onto lot 0..9 (stored as lot_no 1..10 for schema compatibility).
     * Returns 409 lot_taken if occupied, 429 move_cooldown if student moved within 60 min (teachers bypass),
     * and transactionally auto-opens the next street with layout_idx = seq % 3 when all lots are filled.
     *
     * @return array{status:int, body:array<string,mixed>}
     */
    public static function claimLot(
        Db $db,
        int $classId,
        int $nid,
        int $lot,
        int $userId,
        bool $isTeacher = false,
        ?string $now = null,
    ): array {
        $now ??= Work::now();
        $nowTs = strtotime($now . ' UTC');
        return self::tx($db, static function (Db $db) use ($classId, $nid, $lot, $userId, $isTeacher, $now, $nowTs): array {
            $class = self::lockClassRow($db, $classId);
            $lotCount = self::clampLots((int) ($class['lots_per_neighborhood'] ?? self::LOTS_PER_STREET));
            if ($lot < 0 || $lot >= $lotCount) {
                $max = $lotCount - 1;
                throw ApiError::of('invalid', null, ['lot' => "Lot must be between 0 and $max."]);
            }
            $dbLot = $lot + 1;

            $street = $db->one('SELECT id FROM neighborhoods WHERE id = ? AND class_id = ?', [$nid, $classId]);
            if ($street === null) {
                throw ApiError::of('not_found');
            }

            $occupant = $db->one(
                'SELECT id, user_id FROM houses WHERE neighborhood_id = ? AND lot_no = ?',
                [$nid, $dbLot]
            );
            if ($occupant !== null && (int) $occupant['user_id'] !== $userId) {
                throw new ApiError(409, 'lot_taken', 'That lot was just taken. Pick another open lot.');
            }

            $mine = $db->one(
                'SELECT h.id, h.neighborhood_id, h.lot_no, h.moved_at
                 FROM houses h
                 JOIN neighborhoods n ON n.id = h.neighborhood_id
                 WHERE h.user_id = ? AND n.class_id = ?',
                [$userId, $classId]
            );

            $opened = null;
            if ($mine !== null && (int) $mine['neighborhood_id'] === $nid && (int) $mine['lot_no'] === $dbLot) {
                $houseId = (int) $mine['id'];
                $status = 200;
                $moved = false;
            } elseif ($mine !== null) {
                $cooldownMin = isset($class['move_cooldown_min']) ? max(0, (int) $class['move_cooldown_min']) : self::DEFAULT_MOVE_COOLDOWN_MIN;
                if (!$isTeacher && $cooldownMin > 0 && $mine['moved_at'] !== null) {
                    $elapsed = $nowTs - strtotime($mine['moved_at'] . ' UTC');
                    $cooldownSec = $cooldownMin * 60;
                    if ($elapsed < $cooldownSec) {
                        $wait = max(1, $cooldownSec - $elapsed);
                        throw new ApiError(429, 'move_cooldown', 'Wait a little before moving your house again.', $wait);
                    }
                }
                try {
                    $db->run(
                        'UPDATE houses SET neighborhood_id = ?, lot_no = ?, moved_at = ?, updated_at = ? WHERE id = ?',
                        [$nid, $dbLot, $now, $now, (int) $mine['id']]
                    );
                } catch (\PDOException $e) {
                    if (!self::isUniqueViolation($e)) {
                        throw $e;
                    }
                    throw new ApiError(409, 'lot_taken', 'That lot was just taken. Pick another open lot.');
                }
                $houseId = (int) $mine['id'];
                $status = 200;
                $moved = true;
                $opened = self::autoOpenIfFullLocked($db, $classId, $lotCount, $now);
            } else {
                try {
                    $db->run(
                        'INSERT INTO houses (neighborhood_id, lot_no, user_id, tier, moved_at, updated_at) VALUES (?, ?, ?, 0, NULL, ?)',
                        [$nid, $dbLot, $userId, $now]
                    );
                } catch (\PDOException $e) {
                    if (!self::isUniqueViolation($e)) {
                        throw $e;
                    }
                    if ($db->one('SELECT id FROM houses WHERE neighborhood_id = ? AND lot_no = ?', [$nid, $dbLot]) !== null) {
                        throw new ApiError(409, 'lot_taken', 'That lot was just taken. Pick another open lot.');
                    }
                    throw new ApiError(409, 'already_has_house', 'You already have a house in another neighborhood.');
                }
                $houseId = (int) $db->pdo()->lastInsertId();
                $status = 201;
                $moved = false;
                $opened = self::autoOpenIfFullLocked($db, $classId, $lotCount, $now);
            }

            $houseRow = $db->one(
                'SELECT h.id, h.neighborhood_id, h.lot_no, u.public_id AS owner_id, h.tier, h.colour, h.roof, h.theme,
                        h.porch_json, h.jingle_json, h.moved_at, h.updated_at
                 FROM houses h
                 JOIN users u ON u.id = h.user_id
                 WHERE h.id = ?',
                [$houseId]
            );
            $occupied = (int) ($db->one('SELECT COUNT(*) AS n FROM houses WHERE neighborhood_id = ?', [$nid])['n'] ?? 0);

            return [
                'status' => $status,
                'body' => [
                    'house' => self::formatClaimHouse($houseRow),
                    'moved' => $moved,
                    'opened_street' => $opened,
                    'free_lots' => max(0, $lotCount - $occupied),
                ],
            ];
        });
    }

    /**
     * Leave one positive sticker from the closed 8-icon whitelist per giver, house, and UTC day.
     * Never exposes counts or broadcasts public leaderboards.
     *
     * @return array{ok:bool, sticker:string, utc_day:string}
     */
    public static function leaveSticker(
        Db $db,
        int $classId,
        int $houseId,
        int $giverUserId,
        string $sticker,
        ?string $now = null,
    ): array {
        if (!in_array($sticker, self::STICKERS, true)) {
            throw ApiError::of('invalid', null, ['sticker' => 'Pick one of the allowed porch stickers.']);
        }
        $house = $db->one(
            'SELECT h.id, h.user_id FROM houses h JOIN neighborhoods n ON n.id = h.neighborhood_id WHERE h.id = ? AND n.class_id = ?',
            [$houseId, $classId]
        );
        if ($house === null) {
            throw ApiError::of('not_found');
        }
        if ((int) $house['user_id'] === $giverUserId) {
            throw new ApiError(422, 'own_house', 'You can only leave stickers on a neighbor\'s house.');
        }

        $now ??= Work::now();
        $utcDay = gmdate('Y-m-d', strtotime($now . ' UTC'));
        try {
            $db->run(
                'INSERT INTO house_stickers (house_id, giver_user_id, sticker, local_day, created_at) VALUES (?, ?, ?, ?, ?)',
                [$houseId, $giverUserId, $sticker, $utcDay, $now]
            );
        } catch (\PDOException $e) {
            if (!self::isUniqueViolation($e)) {
                throw $e;
            }
            throw new ApiError(429, 'sticker_limit', 'You already left a sticker on this house today.');
        }

        return [
            'ok' => true,
            'sticker' => $sticker,
            'utc_day' => $utcDay,
        ];
    }

    private static function autoOpenIfFullLocked(Db $db, int $classId, int $lotCount, string $now): ?array
    {
        $streets = $db->all(
            'SELECT n.id, COUNT(h.id) AS occupied
             FROM neighborhoods n
             LEFT JOIN houses h ON h.neighborhood_id = n.id
             WHERE n.class_id = ?
             GROUP BY n.id',
            [$classId]
        );
        foreach ($streets as $s) {
            if ((int) $s['occupied'] < $lotCount) {
                return null;
            }
        }
        $max = (int) ($db->one('SELECT COALESCE(MAX(seq), 0) AS m FROM neighborhoods WHERE class_id = ?', [$classId])['m'] ?? 0);
        if ($max === 0) {
            return self::ensureDefaultStreet($db, $classId, $now);
        }
        $nextSeq = $max + 1;
        // Rotate town layouts deterministically across 0, 1, 2 using seq % 3.
        $layoutIdx = $nextSeq % self::LAYOUT_COUNT;
        $nameKey = "street_$nextSeq";
        $db->run(
            'INSERT INTO neighborhoods (class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
            [$classId, $nextSeq, $layoutIdx, $nameKey, self::DEFAULT_TREE_GOAL, $now]
        );
        $newId = (int) $db->pdo()->lastInsertId();
        $row = $db->one(
            'SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE id = ?',
            [$newId]
        );
        return self::formatStreet($row);
    }

    private static function requireEnabled(Call $call, ?string $classFlagsJson): string
    {
        $mode = (string) $call->app->flags->forClass($classFlagsJson)['neighborhoods'];
        if ($mode === 'off') {
            throw new ApiError(503, 'neighborhoods_off', 'Neighborhoods are turned off right now.');
        }
        return $mode;
    }

    private static function resolveClass(Call $call): array
    {
        $db = $call->app->db;
        if ($call->class !== null) {
            return $db->one(
                'SELECT id, public_id, flags_json, lots_per_neighborhood, presence_cap, move_cooldown_min, status FROM classes WHERE id = ?',
                [(int) $call->class['id']]
            ) ?? throw ApiError::of('not_found');
        }
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $cid = $call->request->query['class'] ?? null;
        if (is_string($cid) && $cid !== '') {
            if (!preg_match('/^[\x20-\x7E]{1,24}$/D', $cid)) {
                throw ApiError::of('not_found');
            }
            $staffClass = $call->app->guard->classStaff($caller, $cid);
            return $db->one(
                'SELECT id, public_id, flags_json, lots_per_neighborhood, presence_cap, move_cooldown_min, status FROM classes WHERE id = ?',
                [(int) $staffClass['id']]
            ) ?? throw ApiError::of('not_found');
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

    private static function isTeacherInClass(Call $call, array $class): bool
    {
        $caller = $call->caller;
        if ($caller === null || !$caller->isApproved() || !in_array($caller->role, ['teacher', 'owner'], true)) {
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

    private static function requireId(Call $call, string $key): int
    {
        $raw = $call->ids[$key] ?? '';
        if (!preg_match('/^\d{1,10}$/D', $raw) || (int) $raw < 1) {
            throw ApiError::of('not_found');
        }
        return (int) $raw;
    }

    /** @param list<string> $allowed */
    private static function rejectExtraKeys(array $body, array $allowed): void
    {
        $extra = array_diff(array_keys($body), $allowed);
        if ($extra !== []) {
            throw ApiError::of('invalid', null, ['fields' => 'Unexpected fields are not allowed.']);
        }
    }

    private static function lotCount(Db $db, int $classId): int
    {
        $row = $db->one('SELECT lots_per_neighborhood FROM classes WHERE id = ?', [$classId]);
        return self::clampLots((int) ($row['lots_per_neighborhood'] ?? self::LOTS_PER_STREET));
    }

    private static function clampLots(int $n): int
    {
        return max(1, min(30, $n > 0 ? $n : self::LOTS_PER_STREET));
    }

    private static function lockClassRow(Db $db, int $classId): array
    {
        $suffix = self::isMysql($db) ? ' FOR UPDATE' : '';
        $row = $db->one("SELECT id, lots_per_neighborhood, move_cooldown_min, status FROM classes WHERE id = ?$suffix", [$classId]);
        if ($row === null) {
            throw ApiError::of('not_found');
        }
        return $row;
    }

    private static function tx(Db $db, callable $work): mixed
    {
        return self::isMysql($db) ? Work::run($db, $work) : $db->transaction($work);
    }

    private static function isMysql(Db $db): bool
    {
        return $db->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
    }

    private static function isUniqueViolation(\PDOException $e): bool
    {
        $code = (int) ($e->errorInfo[1] ?? 0);
        $msg = $e->getMessage();
        return $code === 1062
            || str_contains($msg, 'Duplicate entry')
            || str_contains($msg, 'UNIQUE constraint failed');
    }

    private static function formatStreet(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'seq' => (int) $r['seq'],
            'layout_idx' => (int) $r['layout_idx'],
            'name_key' => $r['name_key'],
            'tree_lights' => (int) $r['tree_lights'],
            'tree_goal' => (int) $r['tree_goal'],
            'created_at' => $r['created_at'],
        ];
    }

    private static function formatClaimHouse(array $h): array
    {
        return [
            'house_id' => (int) $h['id'],
            'neighborhood_id' => (int) $h['neighborhood_id'],
            'lot' => (int) $h['lot_no'] - 1,
            'owner_id' => (string) $h['owner_id'],
            'look' => [
                'tier' => (int) $h['tier'],
                'colour' => $h['colour'],
                'roof' => $h['roof'],
                'theme' => $h['theme'],
            ],
            'porch' => self::decodeJsonObj($h['porch_json']),
            'jingle' => self::decodeJsonObj($h['jingle_json']),
            'moved_at' => $h['moved_at'],
            'updated_at' => $h['updated_at'],
        ];
    }

    private static function decodeJsonObj(?string $raw): ?array
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        $v = json_decode($raw, true);
        return is_array($v) ? $v : null;
    }
}
