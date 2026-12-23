<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/**
 * What the game sells and pays, as the server knows it: server/catalog.json (tools/export_catalog.py) and
 * server/payouts.json (tools/export_payouts.py, a copy of tests/payouts.json). Neither is written by hand.
 */
final class Catalog
{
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
