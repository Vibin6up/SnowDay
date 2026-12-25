/* Tests for js/core/quest_journal.js (SD.QuestJournal):
   deterministic daily postcards, stamp completion & idempotency, serialize/hydrate round-trip,
   zero missing-day penalty, zero FOMO/shaming/grade/level wording, accessible deck state,
   optional payout hook dispatch, and zero direct coin mutation. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const file = new URL("../js/core/quest_journal.js", import.meta.url);
const source = fs.readFileSync(file, "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));

function loadJournal() {
  const window = { SD: {} };
  vm.runInNewContext(source, { window, Date, Math, Object, Array, JSON, Number, String });
  return { SD: window.SD, QJ: window.SD.QuestJournal };
}

test("exposes SD.QuestJournal on window.SD with frozen catalog of cozy Snow Day postcards", () => {
  const { QJ } = loadJournal();
  assert.ok(QJ, "SD.QuestJournal should be defined");
  assert.ok(Object.isFrozen(QJ.CATALOG));
  assert.ok(Object.isFrozen(QJ.DECK_META));
  assert.ok(QJ.CATALOG.length >= 6);
  const ids = new Set(QJ.CATALOG.map((c) => c.id));
  assert.equal(ids.size, QJ.CATALOG.length, "postcard IDs must be unique");
  for (const required of ["visit_porch", "try_hat", "roll_snowball", "spot_snowbird", "wave_snowman", "visit_lodge"]) {
    assert.ok(ids.has(required), `missing expected postcard: ${required}`);
  }
});

test("deterministic daily selection gives the same 3 cards for the same local day and varies across days", () => {
  const a = loadJournal().QJ;
  const b = loadJournal().QJ;
  const day = "2026-12-24";

  const cardsA = a.todayCards(day);
  const cardsB = b.todayCards(day);
  assert.equal(cardsA.length, 3);
  assert.deepEqual(cardsA.map((c) => c.id), cardsB.map((c) => c.id));
  assert.equal(new Set(cardsA.map((c) => c.id)).size, 3, "no duplicate cards in a single day");

  // Date object using local calendar day matches string key
  const localDate = new Date(2026, 11, 24, 15, 30, 0);
  assert.equal(a.localDayKey(localDate), "2026-12-24");
  assert.deepEqual(a.todayCards(localDate).map((c) => c.id), cardsA.map((c) => c.id));

  // Across a month, selection rotates with variety
  const seenCardIds = new Set();
  const seenDecks = new Set();
  for (let d = 1; d <= 30; d++) {
    const key = `2026-12-${String(d).padStart(2, "0")}`;
    const deck = a.todayCards(key).map((c) => c.id);
    seenDecks.add(deck.join(","));
    for (const id of deck) seenCardIds.add(id);
  }
  assert.ok(seenDecks.size >= 15, `expected varied daily decks, got ${seenDecks.size}`);
  assert.equal(seenCardIds.size, a.CATALOG.length, "all postcards should appear across 30 days");

  // Mutating a returned card must not corrupt catalog or subsequent calls
  cardsA[0].title = "Tampered";
  assert.notEqual(a.todayCards(day)[0].title, "Tampered");
});

test("stamp completion, non-matching events, idempotency, and optional payout hook", () => {
  const { QJ } = loadJournal();
  const day = "2026-12-24";
  const deck = QJ.todayCards(day);
  const target = deck[0];
  const offDayCard = QJ.CATALOG.find((c) => !deck.some((d) => d.id === c.id));
  assert.ok(offDayCard);

  const hookCalls = [];
  QJ.setPayoutHook((payload) => hookCalls.push(payload));

  let state = QJ.hydrate(null);
  assert.equal(QJ.stampCount(state), 0);
  assert.equal(QJ.todayStampCount(state, day), 0);

  // Off-day card does not stamp or fire hook
  const miss = QJ.recordEvent(state, offDayCard.event, { day });
  assert.equal(miss.matched, false);
  assert.equal(miss.stamped, false);
  assert.equal(miss.alreadyStamped, false);
  assert.equal(miss.card, null);
  assert.equal(QJ.stampCount(miss.state), 0);
  assert.equal(hookCalls.length, 0);

  // Unknown / free-text / prototype-key events safely ignored
  for (const bad of ["", null, undefined, "__proto__", "constructor", "custom free text note"]) {
    const r = QJ.recordEvent(miss.state, bad, { day });
    assert.equal(r.matched, false);
    assert.equal(r.stamped, false);
    assert.equal(QJ.stampCount(r.state), 0);
  }
  assert.equal(hookCalls.length, 0);

  // First matching event stamps postcard and fires optional hook once without coins
  const first = QJ.recordEvent(state, target.event, { day });
  assert.equal(first.matched, true);
  assert.equal(first.stamped, true);
  assert.equal(first.alreadyStamped, false);
  assert.equal(first.card.id, target.id);
  assert.equal(first.card.stamped, true);
  assert.equal(QJ.stampCount(first.state), 1);
  assert.equal(QJ.stampCount(first.state, target.id), 1);
  assert.equal(QJ.todayStampCount(first.state, day), 1);
  assert.equal(hookCalls.length, 1);
  assert.deepEqual(plain(hookCalls[0]), {
    day,
    cardId: target.id,
    event: target.event,
    stampCount: 1,
    totalStamps: 1,
    source: "quest_journal"
  });
  assert.equal("coins" in hookCalls[0], false);

  // Input state was not mutated
  assert.equal(QJ.stampCount(state), 0);

  // Second identical event on same day is idempotent (no double stamp, no second hook call)
  const dup = QJ.recordEvent(first.state, target.event, { day });
  assert.equal(dup.matched, true);
  assert.equal(dup.stamped, false);
  assert.equal(dup.alreadyStamped, true);
  assert.equal(QJ.stampCount(dup.state), 1);
  assert.equal(QJ.stampCount(dup.state, target.id), 1);
  assert.equal(QJ.todayStampCount(dup.state, day), 1);
  assert.equal(hookCalls.length, 1);

  // Stamp remaining two cards on the same day with per-call hook override
  const perCall = [];
  const second = QJ.recordEvent(dup.state, deck[1].event, { day, onStamp: (p) => perCall.push(p) });
  assert.equal(second.stamped, true);
  assert.equal(perCall.length, 1);
  assert.equal(hookCalls.length, 1, "per-call onStamp should not double-fire global hook");

  // Throwing hook must never break stamping
  const third = QJ.recordEvent(second.state, deck[2].event, {
    day,
    onStamp: () => { throw new Error("offline"); }
  });
  assert.equal(third.stamped, true);
  assert.equal(QJ.todayStampCount(third.state, day), 3);
  assert.equal(QJ.stampCount(third.state), 3);

  QJ.setPayoutHook(null);
});

test("serialize / hydrate round-trip is pure JSON and drops invalid or free-text fields", () => {
  const { QJ } = loadJournal();
  const day = "2026-12-25";
  const deck = QJ.todayCards(day);
  const r = QJ.recordEvent(QJ.hydrate({}), deck[0].event, { day });
  const saved = QJ.serialize(r.state);

  const json = JSON.stringify(saved);
  const parsed = JSON.parse(json);
  assert.deepEqual(plain(saved), parsed, "serialize output must be pure JSON");
  assert.deepEqual(Object.keys(saved).sort(), Object.keys(parsed).sort(), "no undefined or non-JSON keys");
  assert.deepEqual(plain(QJ.hydrate(json)), parsed, "hydrate(JSON string) must round-trip cleanly");
  assert.deepEqual(plain(QJ.hydrate(saved)), parsed, "hydrate(object) must round-trip cleanly");

  // Corrupt inputs never throw
  for (const bad of [null, undefined, "", "{bad", [], 42, true]) {
    assert.doesNotThrow(() => QJ.hydrate(bad));
    assert.equal(QJ.stampCount(QJ.hydrate(bad)), 0);
  }

  // Drops free-text fields, invalid day keys, non-catalog card IDs, and duplicate day entries
  const dirty = {
    v: 1,
    freeText: "secret child note",
    message: "hello",
    streak: 99,
    days: {
      "2026-12-25": [deck[0].id, deck[0].id, "unknown_card", "<script>"],
      "2026-02-31": [deck[0].id],
      "not-a-day": [deck[1].id]
    },
    stamps: {
      [deck[0].id]: 1,
      invented: 50,
      __proto__: 10
    },
    deckIndex: 99
  };
  const clean = QJ.hydrate(dirty);
  assert.equal("freeText" in clean, false);
  assert.equal("message" in clean, false);
  assert.equal("streak" in clean, false);
  assert.deepEqual(plain(Object.keys(clean.days)), ["2026-12-25"]);
  assert.deepEqual(plain(clean.days["2026-12-25"]), [deck[0].id]);
  assert.deepEqual(plain(Object.keys(clean.stamps)), [deck[0].id]);
  assert.equal(clean.totalStamps, 1);
  assert.equal(clean.deckIndex, QJ.CARDS_PER_DAY - 1);
});

test("zero missing-day penalty and MAX_DAYS trim preserves lifetime stamps", () => {
  const { QJ } = loadJournal();
  let state = QJ.hydrate({});

  // Stamp one postcard on 105 different days (exceeding MAX_DAYS = 90)
  const start = new Date(2026, 0, 1);
  for (let i = 0; i < 105; i++) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const dayKey = QJ.localDayKey(dt);
    const card = QJ.todayCards(dayKey)[0];
    state = QJ.recordEvent(state, card.event, { day: dayKey }).state;
  }

  assert.equal(QJ.stampCount(state), 105, "lifetime stamps must never shrink when day log trims");
  assert.equal(Object.keys(state.days).length, QJ.MAX_DAYS);

  // Skip an entire year — returning keeps every single earned stamp
  const laterDay = "2028-01-15";
  const deck = QJ.deckState(state, laterDay);
  assert.equal(deck.totalStamps, 105);
  assert.equal(deck.note, QJ.DECK_META.revisitNote);
  const res = QJ.recordEvent(state, deck.cards[0].event, { day: laterDay });
  assert.equal(QJ.stampCount(res.state), 106);
  assert.equal("streak" in res.state, false);
});

test("compatible with save.js player object and zero coin mutation", () => {
  const { QJ } = loadJournal();
  const day = "2026-12-26";
  const player = {
    id: "p1",
    name: "Frosty",
    v: 2,
    grade: 3,
    coins: 42,
    owned: ["hat:beanie"],
    questJournal: null
  };

  const firstCard = QJ.todayCards(day, player)[0];
  const res = QJ.recordEvent(player, firstCard.event, { day });
  assert.equal(player.coins, 42, "must never mutate player.coins");
  assert.equal("coins" in res.state, false, "journal state must never store coins");
  assert.equal(player.questJournal, null, "recordEvent must stay pure and not mutate player");

  // Save serialized snapshot onto player object and read back seamlessly
  player.questJournal = QJ.serialize(res.state);
  assert.equal(QJ.stampCount(player), 1);
  assert.equal(QJ.todayStampCount(player, day), 1);
  assert.equal(QJ.todayCards(day, player)[0].stamped, true);
  assert.equal(player.coins, 42);
});

test("accessible card-deck state and zero FOMO, shaming, or grade/level wording (D60)", () => {
  const { QJ } = loadJournal();
  const day = "2026-12-24";
  const freshDeck = QJ.deckState(null, day);
  assert.equal(freshDeck.role, "region");
  assert.equal(freshDeck.ariaLive, "polite");
  assert.equal(freshDeck.activeIndex, 0);
  assert.equal(freshDeck.count, 3);
  assert.equal(freshDeck.stampedCount, 0);

  for (const card of freshDeck.cards) {
    assert.equal(card.role, "article");
    assert.ok(card.alt.length > 10);
    assert.ok(card.ariaLabel.includes(`Postcard ${card.position} of ${card.total}`));
    assert.equal(card.statusText, "Ready whenever you are");
  }

  const stampedRes = QJ.recordEvent(null, freshDeck.cards[0].event, { day });
  const updatedDeck = QJ.deckState(stampedRes.state, day, { activeIndex: 1 });
  assert.equal(updatedDeck.activeIndex, 1);
  assert.equal(updatedDeck.cards[1].active, true);
  assert.equal(updatedDeck.cards[0].statusText, "Stamped");

  // Collect every user-facing string across catalog, metadata, deck state, and messages
  const dupRes = QJ.recordEvent(stampedRes.state, freshDeck.cards[0].event, { day });
  const missRes = QJ.recordEvent(stampedRes.state, "nope", { day });
  const strings = [
    ...Object.values(QJ.DECK_META),
    ...QJ.CATALOG.flatMap((c) => [c.title, c.prompt, c.stampLabel, c.alt, c.cheer]),
    freshDeck.summary,
    freshDeck.note,
    updatedDeck.summary,
    ...freshDeck.cards.flatMap((c) => [c.ariaLabel, c.statusText]),
    ...updatedDeck.cards.flatMap((c) => [c.ariaLabel, c.statusText]),
    stampedRes.message,
    dupRes.message,
    missRes.message
  ];

  const FOMO_RE =
    /\b(expire[sd]?|expiring|countdown|hurry|urgent|rush|last chance|before midnight|today only|streak|broken|penalty|punish|shame|lazy|failed?|oops|wrong|behind|forgot|missed?|missing|lose|lost|must|required|deadline|running out|limited time|act now|fomo|time left|timer)\b/i;
  const GRADE_COIN_RE =
    /\b(grade|k-5|kindergarten|level|xp|tier|rank|leaderboard|coins?|dollars?|cents?|money|cash|buy|spend|price|cost|prize|jackpot|shop|reward)\b/i;

  for (const s of strings) {
    assert.doesNotMatch(s, FOMO_RE, `FOMO/shaming wording found in: "${s}"`);
    assert.doesNotMatch(s, GRADE_COIN_RE, `grade/level/coin wording found in: "${s}"`);
  }
});

test("keepsakeAlbum lists all stamps with zero FOMO/grade wording and aaa_ui_mount uses right args", () => {
  const { QJ } = loadJournal();
  const day = "2026-12-24";
  const deck = QJ.todayCards(day);
  const res = QJ.recordEvent(null, deck[0].event, { day });
  const album = QJ.keepsakeAlbum(res.state);
  assert.equal(album.totalCount, QJ.CATALOG.length);
  assert.equal(album.earnedCount, 1);
  assert.equal(album.totalStamps, 1);
  const earned = album.stamps.find((s) => s.id === deck[0].id);
  assert.ok(earned && earned.earned && earned.stampCount === 1);

  const FOMO_RE =
    /\b(expire[sd]?|expiring|countdown|hurry|urgent|rush|last chance|before midnight|today only|streak|broken|penalty|punish|shame|lazy|failed?|oops|wrong|behind|forgot|missed?|missing|lose|lost|must|required|deadline|running out|limited time|act now|fomo|time left|timer)\b/i;
  const GRADE_COIN_RE =
    /\b(grade|k-5|kindergarten|level|xp|tier|rank|leaderboard|coins?|dollars?|cents?|money|cash|buy|spend|price|cost|prize|jackpot|shop|reward)\b/i;
  const texts = [
    album.title,
    album.subtitle,
    album.note,
    ...album.stamps.flatMap((s) => [s.statusText, s.ariaLabel])
  ];
  for (const t of texts) {
    assert.doesNotMatch(t, FOMO_RE, `FOMO wording in album: "${t}"`);
    assert.doesNotMatch(t, GRADE_COIN_RE, `grade/coin wording in album: "${t}"`);
  }

  const mountSrc = fs.readFileSync(new URL("../js/core/aaa_ui_mount.js", import.meta.url), "utf8");
  assert.match(mountSrc, /todayStampCount\(st, null\)/);
  assert.match(mountSrc, /c\.cheer/);
  assert.match(mountSrc, /min-height:44px/);
  assert.match(mountSrc, /keepsakeAlbum/);
});
