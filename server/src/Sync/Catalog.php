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
    /**
     * The kinds of mistake an answer may name ("err", "err2"). The question bank (P-10) adds its tags here; a tag that is
     * not in this list is stored as "other". The last five are the steps of a word problem (L-08, L-19) that SD.StepCoach
     * coaches; js/core/adaptive.js keeps the same closed list.
     */
    public const MISTAKES = ['near_fact', 'no_regroup', 'added_before_dividing', 'off_by_one', 'place_value', 'reversed', 'wrong_operation', 'guess',
        'extra_number', 'missed_step', 'unit_mismatch', 'remainder_drop', 'remainder_ignore'];
    /** A fly-by's id as the game makes it: the school day and the number of the visit. Stored as it is; any other id only as its digest. */
    public const FLYBY = '/^d[0-9]{1,8}-[0-9]{1,2}$/D';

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

    /** Where coins were earned, for the ledger: a game, a place, or "other". */
    public static function place(string $id): string
    {
        return isset(self::games()[$id]) || isset(self::payouts()[$id]) || in_array($id, self::PLACES, true) || in_array($id, self::ASKED_AT, true) ? $id : self::OTHER;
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

    /**
     * How a fly-by is named in a table: the game's own form (day and number) as it is, anything else as twelve hex
     * digits made from it. So two tabs still agree on which visit it was, and no word a child chose is kept.
     */
    public static function flyby(string $id): string
    {
        return preg_match(self::FLYBY, $id) ? $id : 'x' . substr(hash('sha256', $id), 0, 12);
    }

    /** @return array<string,true> every id word of the game (server/words.json): what a save section may hold as text */
    public static function words(): array
    {
        static $words = null;
        return $words ??= array_fill_keys(self::file('words.json')['words'], true);
    }

    /** May this text stand in a save? A word of the game, an id of the catalogue, a find, a colour or a number. Never a word a child made up. */
    public static function known(string $text): bool
    {
        return $text === '' || isset(self::words()[$text]) || isset(self::items()[$text]) || isset(self::once()[$text])
            || preg_match('/^(?:#[0-9A-Fa-f]{3,8}|-?[0-9]{1,15}(?:\.[0-9]{1,6})?|[0-9]{4}-[0-9]{2}-[0-9]{2})$/D', $text) === 1;
    }

    private static function file(string $name): array
    {
        return json_decode((string) file_get_contents(__DIR__ . '/../../' . $name), true, 16, JSON_THROW_ON_ERROR);
    }
}
