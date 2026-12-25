<?php
declare(strict_types=1);

namespace SnowDay\Rt;

use PDO;
use SnowDay\Classes\Work;
use SnowDay\Core\{ApiError, Db};

/**
 * Class neighborhoods, 10-lot auto-rotation across 3 layouts, house claiming/moving, and private porch stickers.
 * Uses server clocks exclusively and avoids leaking numeric user IDs in API responses.
 */
final class Neighborhoods
{
    public const DEFAULT_LOTS = 10;
    public const LAYOUT_COUNT = 3;
    public const DEFAULT_MOVE_COOLDOWN_MIN = 60;
    public const DEFAULT_TREE_GOAL = 20;
    public const STICKERS = ['snowflake', 'heart', 'star', 'cocoa', 'snowman', 'mitten', 'bell', 'sparkle'];

    /** Ensure street 1 exists with layout_idx = seq % 3 (seq=1 -> 1). Race-safe across concurrent callers. */
    public static function ensureDefaultStreet(Db $db, int $classId, ?string $now = null): array
    {
        $existing = $db->one('SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE class_id = ? AND seq = 1', [$classId]);
        if ($existing !== null) {
            return self::formatRow($existing);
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
        $row = $db->one('SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE class_id = ? AND seq = 1', [$classId]);
        if ($row === null) {
            throw ApiError::of('not_found');
        }
        return self::formatRow($row);
    }

    /** @return list<array<string,mixed>> */
    public static function listForClass(Db $db, int $classId): array
    {
        self::ensureDefaultStreet($db, $classId);
        $lotCount = self::lotCount($db, $classId);
        $rows = $db->all(
            'SELECT n.id, n.class_id, n.seq, n.layout_idx, n.name_key, n.tree_lights, n.tree_goal, n.created_at, COUNT(h.id) AS occupied
             FROM neighborhoods n
             LEFT JOIN houses h ON h.neighborhood_id = n.id
             WHERE n.class_id = ?
             GROUP BY n.id, n.class_id, n.seq, n.layout_idx, n.name_key, n.tree_lights, n.tree_goal, n.created_at
             ORDER BY n.seq ASC',
            [$classId]
        );
        return array_map(static function (array $r) use ($lotCount): array {
            $occupied = (int) $r['occupied'];
            return self::formatRow($r) + [
                'lot_count' => $lotCount,
                'occupied_lots' => $occupied,
                'free_lots' => max(0, $lotCount - $occupied),
            ];
        }, $rows);
    }

    /**
     * Full street state with a deterministic ETag hash covering public street data (no viewer-private sticker data).
     * Omits other residents' moved_at/updated_at timestamps when $viewerUserId is known.
     * @return array{etag:string, street:array<string,mixed>}
     */
    public static function getStreet(Db $db, int $classId, int $nid, ?int $viewerUserId = null): array
    {
        $row = $db->one(
            'SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE id = ? AND class_id = ?',
            [$nid, $classId]
        );
        if ($row === null) {
            throw ApiError::of('not_found');
        }
        $lotCount = self::lotCount($db, $classId);
        $houseRows = $db->all(
            'SELECT h.id, h.lot_no, h.user_id, u.public_id AS owner_id, h.tier, h.colour, h.roof, h.theme, h.porch_json, h.jingle_json, h.moved_at, h.updated_at
             FROM houses h
             JOIN users u ON u.id = h.user_id
             WHERE h.neighborhood_id = ?
             ORDER BY h.lot_no ASC',
            [$nid]
        );
        $byLot = [];
        foreach ($houseRows as $h) {
            $lotNo = (int) $h['lot_no'];
            $entry = [
                'id' => (int) $h['id'],
                'lot_no' => $lotNo,
                'owner_id' => $h['owner_id'],
                'tier' => (int) $h['tier'],
                'colour' => $h['colour'],
                'roof' => $h['roof'],
                'theme' => $h['theme'],
                'porch' => self::decodeJsonObj($h['porch_json']),
                'jingle' => self::decodeJsonObj($h['jingle_json']),
            ];
            if ($viewerUserId !== null && (int) $h['user_id'] === $viewerUserId) {
                $entry['moved_at'] = $h['moved_at'];
                $entry['updated_at'] = $h['updated_at'];
            }
            $byLot[$lotNo] = $entry;
        }
        $lots = [];
        for ($i = 1; $i <= $lotCount; $i++) {
            $lots[] = isset($byLot[$i])
                ? ['lot_no' => $i, 'occupied' => true, 'house' => $byLot[$i]]
                : ['lot_no' => $i, 'occupied' => false, 'house' => null];
        }
        $occupied = count($byLot);
        $street = self::formatRow($row) + [
            'lot_count' => $lotCount,
            'occupied_lots' => $occupied,
            'free_lots' => max(0, $lotCount - $occupied),
            'lots' => $lots,
        ];
        $etag = '"' . substr(hash('sha256', json_encode($street, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES)), 0, 16) . '"';
        return ['etag' => $etag, 'street' => $street];
    }

    /**
     * Atomically claims or moves a user's house onto 1-based lot_no (1..lot_count).
     * Returns 409 lot_taken if occupied, 429 move_cooldown if student moved within cooldown (teachers bypass),
     * and transactionally auto-opens the next street with layout_idx = seq % 3 when all lots are filled.
     * @return array{status:int, moved:bool, house:array<string,mixed>, opened_street:?array<string,mixed>, free_lots:int}
     */
    public static function claimOrMoveLot(
        Db $db,
        int $classId,
        int $nid,
        int $lotNo,
        int $userId,
        bool $isTeacher = false,
        ?string $now = null,
        ?string $lotField = 'lot_no',
        int $displayOffset = 0,
    ): array {
        $now ??= Work::now();
        $nowTs = strtotime($now . ' UTC');
        return self::tx($db, static function (Db $db) use ($classId, $nid, $lotNo, $userId, $isTeacher, $now, $nowTs, $lotField, $displayOffset): array {
            $class = self::lockClassRow($db, $classId);
            $lotCount = self::clampLots((int) ($class['lots_per_neighborhood'] ?? self::DEFAULT_LOTS));
            if ($lotNo < 1 || $lotNo > $lotCount) {
                $lo = 1 + $displayOffset;
                $hi = $lotCount + $displayOffset;
                throw ApiError::of('invalid', null, [$lotField => "Lot must be between $lo and $hi."]);
            }
            $street = $db->one('SELECT id FROM neighborhoods WHERE id = ? AND class_id = ?', [$nid, $classId]);
            if ($street === null) {
                throw ApiError::of('not_found');
            }
            $occupant = $db->one(
                'SELECT id, user_id FROM houses WHERE neighborhood_id = ? AND lot_no = ?',
                [$nid, $lotNo]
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
            if ($mine !== null && (int) $mine['neighborhood_id'] === $nid && (int) $mine['lot_no'] === $lotNo) {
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
                        [$nid, $lotNo, $now, $now, (int) $mine['id']]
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
                        [$nid, $lotNo, $userId, $now]
                    );
                } catch (\PDOException $e) {
                    if (!self::isUniqueViolation($e)) {
                        throw $e;
                    }
                    if ($db->one('SELECT id FROM houses WHERE neighborhood_id = ? AND lot_no = ?', [$nid, $lotNo]) !== null) {
                        throw new ApiError(409, 'lot_taken', 'That lot was just taken. Pick another open lot.');
                    }
                    throw new ApiError(409, 'already_has_house', 'You already have a house in another neighborhood.');
                }
                $houseId = (int) $db->pdo()->lastInsertId();
                $status = 201;
                $moved = false;
                $opened = self::autoOpenIfFullLocked($db, $classId, $lotCount, $now);
            }
            $house = $db->one(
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
                'moved' => $moved,
                'house' => $house,
                'opened_street' => $opened,
                'free_lots' => max(0, $lotCount - $occupied),
            ];
        });
    }

    /** Teacher early-open: creates next street rotating layout across 0, 1, 2 (seq % 3, matching js/net/layouts.js). */
    public static function openExtraStreet(Db $db, int $classId, ?string $now = null): array
    {
        return self::tx($db, static function (Db $db) use ($classId, $now): array {
            self::lockClassRow($db, $classId);
            return self::openNextLocked($db, $classId, $now ?? Work::now());
        });
    }

    /** Teacher switches a street's town layout (0..2) while every resident keeps their lot_no. */
    public static function setLayout(Db $db, int $classId, int $nid, int $layoutIdx): array
    {
        if ($layoutIdx < 0 || $layoutIdx >= self::LAYOUT_COUNT) {
            throw ApiError::of('invalid', null, ['layout_idx' => 'Layout must be 0, 1, or 2.']);
        }
        return self::tx($db, static function (Db $db) use ($classId, $nid, $layoutIdx): array {
            self::lockClassRow($db, $classId);
            $row = $db->one('SELECT id FROM neighborhoods WHERE id = ? AND class_id = ?', [$nid, $classId]);
            if ($row === null) {
                throw ApiError::of('not_found');
            }
            $db->run('UPDATE neighborhoods SET layout_idx = ? WHERE id = ? AND class_id = ?', [$layoutIdx, $nid, $classId]);
            $updated = $db->one('SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE id = ?', [$nid]);
            return self::formatRow($updated);
        });
    }

    /**
     * Atomically claims an open lot (409 lot_taken on race). Auto-opens the next rotated street when no free lots remain.
     * @return array{house:array<string,mixed>, opened_street:?array<string,mixed>, free_lots:int}
     */
    public static function claimLot(Db $db, int $classId, int $nid, int $lotNo, int $userId, ?string $now = null): array
    {
        $now ??= Work::now();
        return self::tx($db, static function (Db $db) use ($classId, $nid, $lotNo, $userId, $now): array {
            $class = self::lockClassRow($db, $classId);
            $lotCount = self::clampLots((int) ($class['lots_per_neighborhood'] ?? self::DEFAULT_LOTS));
            if ($lotNo < 1 || $lotNo > $lotCount) {
                throw ApiError::of('invalid', null, ['lot_no' => "Lot must be between 1 and $lotCount."]);
            }
            $street = $db->one('SELECT id FROM neighborhoods WHERE id = ? AND class_id = ?', [$nid, $classId]);
            if ($street === null) {
                throw ApiError::of('not_found');
            }
            $mine = $db->one('SELECT id FROM houses WHERE user_id = ?', [$userId]);
            if ($mine !== null) {
                throw new ApiError(409, 'already_has_house', 'You already have a house. Move it to a new lot instead.');
            }
            try {
                $db->run(
                    'INSERT INTO houses (neighborhood_id, lot_no, user_id, tier, moved_at, updated_at) VALUES (?, ?, ?, 0, NULL, ?)',
                    [$nid, $lotNo, $userId, $now]
                );
            } catch (\PDOException $e) {
                if (!self::isUniqueViolation($e)) {
                    throw $e;
                }
                if ($db->one('SELECT id FROM houses WHERE neighborhood_id = ? AND lot_no = ?', [$nid, $lotNo]) !== null) {
                    throw new ApiError(409, 'lot_taken', 'That lot was just taken. Pick another open lot.');
                }
                throw new ApiError(409, 'already_has_house', 'You already have a house. Move it to a new lot instead.');
            }
            $houseId = (int) $db->pdo()->lastInsertId();
            $opened = self::autoOpenIfFullLocked($db, $classId, $lotCount, $now);
            $occupied = (int) $db->one('SELECT COUNT(*) AS n FROM houses WHERE neighborhood_id = ?', [$nid])['n'];
            $house = $db->one('SELECT id, neighborhood_id, lot_no, tier, colour, roof, theme, moved_at, updated_at FROM houses WHERE id = ?', [$houseId]);
            return [
                'house' => self::formatHouse($house),
                'opened_street' => $opened,
                'free_lots' => max(0, $lotCount - $occupied),
            ];
        });
    }

    /**
     * Moves a resident's house to a new lot. Enforces the server-clock cooldown (default 60 min -> 429), bypassed for teachers.
     * @return array{house:array<string,mixed>, opened_street:?array<string,mixed>}
     */
    public static function moveHouse(
        Db $db,
        int $classId,
        int $userId,
        int $targetNid,
        int $targetLotNo,
        bool $isTeacher = false,
        ?string $now = null,
    ): array {
        $now ??= Work::now();
        $nowTs = strtotime($now . ' UTC');
        return self::tx($db, static function (Db $db) use ($classId, $userId, $targetNid, $targetLotNo, $isTeacher, $now, $nowTs): array {
            $class = self::lockClassRow($db, $classId);
            $lotCount = self::clampLots((int) ($class['lots_per_neighborhood'] ?? self::DEFAULT_LOTS));
            if ($targetLotNo < 1 || $targetLotNo > $lotCount) {
                throw ApiError::of('invalid', null, ['lot_no' => "Lot must be between 1 and $lotCount."]);
            }
            $target = $db->one('SELECT id FROM neighborhoods WHERE id = ? AND class_id = ?', [$targetNid, $classId]);
            if ($target === null) {
                throw ApiError::of('not_found');
            }
            $house = $db->one(
                'SELECT h.id, h.neighborhood_id, h.lot_no, h.tier, h.colour, h.roof, h.theme, h.moved_at, h.updated_at
                 FROM houses h
                 JOIN neighborhoods n ON n.id = h.neighborhood_id
                 WHERE h.user_id = ? AND n.class_id = ?',
                [$userId, $classId]
            );
            if ($house === null) {
                throw new ApiError(404, 'house_not_found', 'Claim a lot first before moving.');
            }
            if ((int) $house['neighborhood_id'] === $targetNid && (int) $house['lot_no'] === $targetLotNo) {
                return ['house' => self::formatHouse($house), 'opened_street' => null];
            }
            $cooldownMin = isset($class['move_cooldown_min']) ? max(0, (int) $class['move_cooldown_min']) : self::DEFAULT_MOVE_COOLDOWN_MIN;
            if (!$isTeacher && $cooldownMin > 0 && $house['moved_at'] !== null) {
                $elapsed = $nowTs - strtotime($house['moved_at'] . ' UTC');
                $cooldownSec = $cooldownMin * 60;
                if ($elapsed < $cooldownSec) {
                    $wait = max(1, $cooldownSec - $elapsed);
                    throw new ApiError(429, 'move_cooldown', 'Wait a little before moving your house again.', $wait);
                }
            }
            try {
                $db->run(
                    'UPDATE houses SET neighborhood_id = ?, lot_no = ?, moved_at = ?, updated_at = ? WHERE id = ?',
                    [$targetNid, $targetLotNo, $now, $now, (int) $house['id']]
                );
            } catch (\PDOException $e) {
                if (!self::isUniqueViolation($e)) {
                    throw $e;
                }
                throw new ApiError(409, 'lot_taken', 'That lot is already taken. Pick another open lot.');
            }
            $opened = self::autoOpenIfFullLocked($db, $classId, $lotCount, $now);
            $updated = $db->one('SELECT id, neighborhood_id, lot_no, tier, colour, roof, theme, moved_at, updated_at FROM houses WHERE id = ?', [(int) $house['id']]);
            return ['house' => self::formatHouse($updated), 'opened_street' => $opened];
        });
    }

    /**
     * Leave one positive sticker per giver, house, and school day. Never on your own house.
     * @return array{ok:bool, sticker:string, local_day:string}
     */
    public static function leaveSticker(
        Db $db,
        int $classId,
        int $houseId,
        int $giverUserId,
        string $sticker,
        string $localDay,
        ?string $now = null,
    ): array {
        if (!in_array($sticker, self::STICKERS, true)) {
            throw ApiError::of('invalid', null, ['sticker' => 'Pick one of the eight porch stickers.']);
        }
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/D', $localDay)) {
            throw ApiError::of('invalid', null, ['local_day' => 'Invalid day.']);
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
        try {
            $db->run(
                'INSERT INTO house_stickers (house_id, giver_user_id, sticker, local_day, created_at) VALUES (?, ?, ?, ?, ?)',
                [$houseId, $giverUserId, $sticker, $localDay, $now]
            );
        } catch (\PDOException $e) {
            if (!self::isUniqueViolation($e)) {
                throw $e;
            }
            throw new ApiError(429, 'sticker_limit', 'You already left a sticker on this house today.');
        }
        return ['ok' => true, 'sticker' => $sticker, 'local_day' => $localDay];
    }

    /** Private sticker totals and giver public IDs for the house owner only (D42). */
    public static function listStickersForOwner(Db $db, int $classId, int $ownerUserId): array
    {
        $house = $db->one(
            'SELECT h.id, h.neighborhood_id, h.lot_no FROM houses h JOIN neighborhoods n ON n.id = h.neighborhood_id WHERE h.user_id = ? AND n.class_id = ?',
            [$ownerUserId, $classId]
        );
        if ($house === null) {
            return ['house_id' => null, 'total' => 0, 'counts' => array_fill_keys(self::STICKERS, 0), 'stickers' => []];
        }
        $rows = $db->all(
            'SELECT s.sticker, s.local_day, s.created_at, u.public_id AS from_id
             FROM house_stickers s
             JOIN users u ON u.id = s.giver_user_id
             WHERE s.house_id = ?
             ORDER BY s.created_at DESC, s.id DESC
             LIMIT 100',
            [(int) $house['id']]
        );
        $counts = array_fill_keys(self::STICKERS, 0);
        foreach ($db->all('SELECT sticker, COUNT(*) AS n FROM house_stickers WHERE house_id = ? GROUP BY sticker', [(int) $house['id']]) as $c) {
            if (isset($counts[$c['sticker']])) {
                $counts[$c['sticker']] = (int) $c['n'];
            }
        }
        return [
            'house_id' => (int) $house['id'],
            'total' => array_sum($counts),
            'counts' => $counts,
            'stickers' => array_map(static fn (array $r): array => [
                'sticker' => $r['sticker'],
                'local_day' => $r['local_day'],
                'from_id' => $r['from_id'],
                'created_at' => $r['created_at'],
            ], $rows),
        ];
    }

    /** Helper for ticket minting: returns the user's home lot number in $nid, or 0 if none / staff. */
    public static function homeLotInStreet(Db $db, int $userId, int $nid): int
    {
        $row = $db->one('SELECT lot_no FROM houses WHERE user_id = ? AND neighborhood_id = ?', [$userId, $nid]);
        return $row === null ? 0 : (int) $row['lot_no'];
    }

    private static function autoOpenIfFullLocked(Db $db, int $classId, int $lotCount, string $now): ?array
    {
        $streets = $db->all(
            'SELECT n.id, COUNT(h.id) AS occupied FROM neighborhoods n LEFT JOIN houses h ON h.neighborhood_id = n.id WHERE n.class_id = ? GROUP BY n.id',
            [$classId]
        );
        foreach ($streets as $s) {
            if ((int) $s['occupied'] < $lotCount) {
                return null;
            }
        }
        return self::openNextLocked($db, $classId, $now);
    }

    private static function openNextLocked(Db $db, int $classId, string $now): array
    {
        $max = (int) ($db->one('SELECT COALESCE(MAX(seq), 0) AS m FROM neighborhoods WHERE class_id = ?', [$classId])['m'] ?? 0);
        if ($max === 0) {
            return self::ensureDefaultStreet($db, $classId, $now);
        }
        $nextSeq = $max + 1;
        // Rotate town layouts deterministically across 0, 1, 2 using seq % 3 (D74 / js/net/layouts.js).
        $layoutIdx = $nextSeq % self::LAYOUT_COUNT;
        $nameKey = "street_$nextSeq";
        $db->run(
            'INSERT INTO neighborhoods (class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
            [$classId, $nextSeq, $layoutIdx, $nameKey, self::DEFAULT_TREE_GOAL, $now]
        );
        $id = (int) $db->pdo()->lastInsertId();
        $row = $db->one('SELECT id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at FROM neighborhoods WHERE id = ?', [$id]);
        return self::formatRow($row);
    }

    private static function lotCount(Db $db, int $classId): int
    {
        $row = $db->one('SELECT lots_per_neighborhood FROM classes WHERE id = ?', [$classId]);
        return self::clampLots((int) ($row['lots_per_neighborhood'] ?? self::DEFAULT_LOTS));
    }

    private static function clampLots(int $n): int
    {
        return max(1, min(30, $n > 0 ? $n : self::DEFAULT_LOTS));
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

    private static function formatRow(array $r): array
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

    private static function formatHouse(array $h): array
    {
        return [
            'id' => (int) $h['id'],
            'neighborhood_id' => (int) $h['neighborhood_id'],
            'lot_no' => (int) $h['lot_no'],
            'tier' => (int) $h['tier'],
            'colour' => $h['colour'],
            'roof' => $h['roof'],
            'theme' => $h['theme'],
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
