<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/**
 * What the game sells, pays and lets a child find, as the server knows it: server/catalog.json
 * (tools/export_catalog.py), server/payouts.json (tools/export_payouts.py) and server/once.json (tools/export_once.py).
 * None is written by hand; each tool has a --check that the tests run.
 *
 * These lists are also the only words a device can make the server keep or show: an item, a game, a place or a find
 * that is not here is refused or left out, so nothing a child types can reach a save, a report or a projector.
 */
final class Catalog
{
    /** Where a child can be (the "place" of a session event). The teacher's page has a label for each. */
    public const PLACES = ['town', 'lodge', 'home', 'game', 'shop', 'menu'];
    /** Where a question can come up outside the games. Anything else is kept as "other". */
    public const ASKED_AT = ['town', 'lodge', 'home'];
    public const OTHER = 'other';
    public const TIERS = ['low', 'mid', 'high'];

    /** @return array<string,true> the ids of the games */
    public static function games(): array
    {
        static $games = null;
        return $games ??= array_fill_keys(array_column(self::file('catalog.json')['games'], 'id'), true);
    }

    /** @return array<string,array{scope:string, coins:int, item:?string}> the once-only finds by key */
    public static function once(): array
    {
        static $once = null;
        if ($once === null) {
            $once = [];
            $file = self::file('once.json');
            foreach (['day', 'ever'] as $scope) {
                foreach ($file[$scope] as $key => $find) {
                    $once[$key] = ['scope' => $scope, 'coins' => (int) ($find['coins'] ?? 0), 'item' => $find['item'] ?? null];
                }
            }
        }
        return $once;
    }

    /** A game or place for a report: the id when the server knows it, else "other". */
    public static function where(string $id): string
    {
        return isset(self::games()[$id]) || in_array($id, self::ASKED_AT, true) ? $id : self::OTHER;
    }

    /** @return array<string,array{id:string, price:int, get:string, needs:?string}> by id, and by each older id of the same thing */
    public static function items(): array
    {
        static $items = null;
        if ($items === null) {
            $items = [];
            foreach (self::file('catalog.json')['items'] as $it) {
                $row = ['id' => $it['id'], 'price' => (int) $it['price'], 'get' => $it['get'], 'needs' => $it['needs'] ?? null];
                foreach ([$it['id'], ...($it['aliases'] ?? [])] as $id) {
                    $items[$id] = $row;
                }
            }
        }
        return $items;
    }

    /** @return array<string,array{answer:int, play:int, finish:int}> game => the most one payment of each kind can be, on the easiest course */
    public static function payouts(): array
    {
        static $pay = null;
        if ($pay === null) {
            $pay = [];
            foreach (self::file('payouts.json')['games'] as $game => $p) {
                $answers = $p['answers'];
                $pay[$game] = [
                    // A list is every payment of a play; with luck in the game it is {count, each, total} as [least, most].
                    'answer' => max(1, array_is_list($answers) ? max([0, ...$answers]) : (int) $answers['each'][1]),
                    'play' => 1,
                    'finish' => (int) $p['finish'][1],
                ];
            }
        }
        return $pay;
    }

    private static function file(string $name): array
    {
        return json_decode((string) file_get_contents(__DIR__ . '/../../' . $name), true, 16, JSON_THROW_ON_ERROR);
    }
}
