<?php
declare(strict_types=1);

namespace SnowDay\Rt;

use SnowDay\Classes\Work;
use SnowDay\Core\{ApiError, Call, Db, Response};

/**
 * Class neighborhood house listing, atomic lot claiming/moving, and closed-set positive porch stickers.
 * Thin HTTP/0-based-lot layer over SnowDay\Rt\Neighborhoods (single source of truth for stickers, lots, and layout rotation).
 * Never exposes other residents' timestamps, numeric user DB IDs, emails, question grades, or free text/chat.
 */
final class HouseCalls
{
    public const LOTS_PER_STREET = Neighborhoods::DEFAULT_LOTS;
    public const LAYOUT_COUNT = Neighborhoods::LAYOUT_COUNT;
    public const DEFAULT_MOVE_COOLDOWN_MIN = Neighborhoods::DEFAULT_MOVE_COOLDOWN_MIN;
    public const DEFAULT_TREE_GOAL = Neighborhoods::DEFAULT_TREE_GOAL;
    public const STICKERS = Neighborhoods::STICKERS;

    /** GET /api/v1/neighborhoods/{nid}/houses */
    public static function houses(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = RtCalls::resolveClass($call);
        RtCalls::requireEnabled($call, $class['flags_json'] ?? null);
        $nid = self::requireId($call, 'nid');
        $data = self::getHousesData($call->app->db, (int) $class['id'], $nid, (int) $caller->userId);
        // Headers::api enforces Cache-Control: no-store across all API responses.
        return Response::json($data);
    }

    /** POST /api/v1/neighborhoods/{nid}/claim */
    public static function claim(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = RtCalls::resolveClass($call);
        RtCalls::requireEnabled($call, $class['flags_json'] ?? null);
        $nid = self::requireId($call, 'nid');

        self::rejectExtraKeys($call->body, ['lot']);
        $f = $call->fields();
        $lot = $f->number('lot', 0, 29);
        $f->done();

        $isStaff = RtCalls::isStaffInClass($call, $class);
        $targetUserId = ($isStaff && $call->class !== null && $call->student !== null) ? (int) $call->student['id'] : (int) $caller->userId;
        $res = self::claimLot($call->app->db, (int) $class['id'], $nid, (int) $lot, $targetUserId, $isStaff);
        return Response::json($res['body'], $res['status']);
    }

    /** POST /api/v1/houses/{house}/sticker */
    public static function sticker(Call $call): Response
    {
        $caller = $call->caller ?? throw ApiError::of('not_signed_in');
        $class = RtCalls::resolveClass($call);
        RtCalls::requireEnabled($call, $class['flags_json'] ?? null);
        $houseId = self::requireId($call, 'house');

        self::rejectExtraKeys($call->body, ['sticker']);
        $f = $call->fields();
        $sticker = $f->choice('sticker', self::STICKERS);
        $f->done();

        $res = self::leaveSticker($call->app->db, (int) $class['id'], $houseId, (int) $caller->userId, (string) $sticker);
        return Response::json($res, 201);
    }

    /** Ensure street 1 exists with layout_idx = seq % 3 (seq=1 -> 1). Delegates to Neighborhoods. */
    public static function ensureDefaultStreet(Db $db, int $classId, ?string $now = null): array
    {
        return Neighborhoods::ensureDefaultStreet($db, $classId, $now);
    }

    /**
     * Returns lots 0..lotCount-1, owner public_id only (zero numeric user ID, email, or question level),
     * house look/porch/jingle, and private sticker counts + timestamps strictly for the viewer's own house.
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

        $classRow = $db->one('SELECT lots_per_neighborhood FROM classes WHERE id = ?', [$classId]);
        $rawLots = (int) ($classRow['lots_per_neighborhood'] ?? self::LOTS_PER_STREET);
        $lotCount = max(1, min(30, $rawLots > 0 ? $rawLots : self::LOTS_PER_STREET));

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
                'is_mine' => $isMine,
            ];
            if ($isMine) {
                $entry['moved_at'] = $h['moved_at'];
                $entry['updated_at'] = $h['updated_at'];
                if ($ownStickers !== null) {
                    $entry['stickers'] = $ownStickers;
                }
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
     * Atomically claims or moves a user's house onto 0-based lot 0..lotCount-1 (stored as lot_no 1..lotCount).
     * Delegates to Neighborhoods::claimOrMoveLot.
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
        $res = Neighborhoods::claimOrMoveLot($db, $classId, $nid, $lot + 1, $userId, $isTeacher, $now, 'lot', -1);
        return [
            'status' => $res['status'],
            'body' => [
                'house' => self::formatClaimHouse($res['house']),
                'moved' => $res['moved'],
                'opened_street' => $res['opened_street'],
                'free_lots' => $res['free_lots'],
            ],
        ];
    }

    /**
     * Leave one positive sticker from the closed 8-icon whitelist per giver, house, and UTC day.
     * Delegates to Neighborhoods::leaveSticker. Never exposes counts or broadcasts public leaderboards.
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
        $now ??= Work::now();
        $utcDay = gmdate('Y-m-d', strtotime($now . ' UTC'));
        $res = Neighborhoods::leaveSticker($db, $classId, $houseId, $giverUserId, $sticker, $utcDay, $now);
        return [
            'ok' => $res['ok'],
            'sticker' => $res['sticker'],
            'utc_day' => $res['local_day'],
        ];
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
