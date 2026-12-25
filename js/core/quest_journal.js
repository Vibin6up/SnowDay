/* Snow Day core: Joyful Quest Journal Postcards (SD.QuestJournal).
   Gentle, deterministic daily exploration postcards with celebratory keepsake stamps.
   Zero FOMO, zero streak punishment, zero countdown timers, zero dark patterns,
   zero free text, zero direct coin minting, and zero visible grade/level strings (D60). */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const VERSION = 1;
  const CARDS_PER_DAY = 3;
  const MAX_DAYS = 90;
  const MAX_STAMP_COUNT = 1000000;
  const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  const DECK_META = Object.freeze({
    title: "Snow Day Postcards",
    subtitle: "Gentle ideas for your snowy stroll — explore anytime you like.",
    emptyDayNote: "Take your time and pick any postcard that sounds fun.",
    revisitNote: "Welcome back! Your stamp collection is always waiting right here.",
    footerNote: "Stamps are keepsakes for exploring together.",
    roleLabel: "Snow Day Postcard Deck"
  });

  const CATALOG = Object.freeze([
    Object.freeze({
      id: "visit_porch",
      event: "visit_porch",
      title: "Porch Light Hello",
      prompt: "Visit a neighbor porch and admire the winter lights.",
      stampLabel: "Friendly Visit Stamp",
      icon: "🏡",
      place: "maple_lane",
      alt: "Postcard showing a snowy porch with warm glowing lights.",
      cheer: "Lovely stop! Every porch feels warmer with a friendly hello."
    }),
    Object.freeze({
      id: "try_hat",
      event: "try_hat",
      title: "Cozy Hat Parade",
      prompt: "Try on a cozy hat in the closet or lodge.",
      stampLabel: "Cozy Hat Stamp",
      icon: "🧢",
      place: "closet",
      alt: "Postcard showing a knitted winter hat with a fluffy pom-pom.",
      cheer: "Snug and stylish! What a cheerful winter look."
    }),
    Object.freeze({
      id: "roll_snowball",
      event: "roll_snowball",
      title: "Big Snowball Roll",
      prompt: "Roll a big snowball across the fresh powder.",
      stampLabel: "Snow Roller Stamp",
      icon: "⛄",
      place: "village_square",
      alt: "Postcard showing a big round snowball leaving tracks in fresh snow.",
      cheer: "Whoa, nice roll! Fresh snow makes wonderful giant snowballs."
    }),
    Object.freeze({
      id: "spot_snowbird",
      event: "spot_snowbird",
      title: "Snowbird Spotting",
      prompt: "Spot a cheerful snowbird resting near the pines.",
      stampLabel: "Bird Watcher Stamp",
      icon: "🐦",
      place: "pines",
      alt: "Postcard showing a tiny round snowbird perched on a snowy pine branch.",
      cheer: "Tweet tweet! Quiet eyes notice the sweetest winter friends."
    }),
    Object.freeze({
      id: "wave_snowman",
      event: "wave_snowman",
      title: "Snowman Hello",
      prompt: "Say hi to a smiling snowman in the village.",
      stampLabel: "Snowman Pal Stamp",
      icon: "☃️",
      place: "village_square",
      alt: "Postcard showing a smiling snowman with a scarf and twig arms.",
      cheer: "He looks glad to see you! Winter pals stick together."
    }),
    Object.freeze({
      id: "visit_lodge",
      event: "visit_lodge",
      title: "Winter Lodge Warm-Up",
      prompt: "Visit the Winter Lodge and peek at the cozy fireplace.",
      stampLabel: "Lodge Warmth Stamp",
      icon: "🏔️",
      place: "rideshop",
      alt: "Postcard showing the timber Winter Lodge with softly glowing windows.",
      cheer: "So toasty! Thanks for stopping by the Winter Lodge."
    }),
    Object.freeze({
      id: "cross_bridge",
      event: "cross_bridge",
      title: "Frozen Creek Stroll",
      prompt: "Take a peaceful stroll across the creek footbridge.",
      stampLabel: "Bridge Stroll Stamp",
      icon: "🌉",
      place: "bridge",
      alt: "Postcard showing a wooden footbridge arched over a sparkling frozen creek.",
      cheer: "Sparkling views below! What a calm walk over the creek."
    }),
    Object.freeze({
      id: "pet_hello",
      event: "pet_hello",
      title: "Paw Print Moment",
      prompt: "Give a friendly wave or gentle pat to a winter pet.",
      stampLabel: "Kind Paws Stamp",
      icon: "🐾",
      place: "home",
      alt: "Postcard showing little paw prints circling in clean snow.",
      cheer: "Tail wags all around! Kindness feels extra cozy today."
    }),
    Object.freeze({
      id: "firepit_pause",
      event: "firepit_pause",
      title: "Campfire Crackles",
      prompt: "Pause by the village firepit to enjoy the warm glow.",
      stampLabel: "Warm Glow Stamp",
      icon: "🔥",
      place: "firepit",
      alt: "Postcard showing a gentle stone firepit glowing in the evening snow.",
      cheer: "Crackle and glow! It is nice to take a quiet breather."
    }),
    Object.freeze({
      id: "decorate_yard",
      event: "decorate_yard",
      title: "Porch Touch",
      prompt: "Add or rearrange a cheerful decoration on your porch.",
      stampLabel: "Home Maker Stamp",
      icon: "🎀",
      place: "home",
      alt: "Postcard showing a winter wreath and lantern beside a wooden door.",
      cheer: "Your home looks welcoming and bright!"
    }),
    Object.freeze({
      id: "watch_flurries",
      event: "watch_flurries",
      title: "Flurry Gazing",
      prompt: "Take a slow moment to watch snowflakes drift past a lantern.",
      stampLabel: "Flurry Watcher Stamp",
      icon: "❄️",
      place: "maple_lane",
      alt: "Postcard showing gentle snowflakes twinkling beneath a street lantern.",
      cheer: "Every snowflake is a tiny surprise. Glad you looked up!"
    }),
    Object.freeze({
      id: "sled_peek",
      event: "sled_peek",
      title: "Hilltop View",
      prompt: "Visit the sledding hill and look out over the snowy town.",
      stampLabel: "Lookout Stamp",
      icon: "🛷",
      place: "sled",
      alt: "Postcard showing a sled resting at the top of a sunlit snowy hill.",
      cheer: "What a wide, glittery view from up here!"
    })
  ]);

  const CARD_BY_ID = Object.create(null);
  const CARD_BY_EVENT = Object.create(null);
  for (let i = 0; i < CATALOG.length; i++) {
    const c = CATALOG[i];
    CARD_BY_ID[c.id] = c;
    CARD_BY_EVENT[c.event] = c;
  }

  let payoutHook = null;

  function isPlainObj(x) {
    return !!x && typeof x === "object" && !Array.isArray(x);
  }

  function clampInt(val, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    const f = Math.floor(n);
    return f < min ? min : f > max ? max : f;
  }

  function formatDateLocal(d) {
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function isValidDayKey(key) {
    if (typeof key !== "string") return false;
    const m = DAY_KEY_RE.exec(key);
    if (!m) return false;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return false;
    const probe = new Date(y, mo - 1, da);
    return (
      probe.getFullYear() === y &&
      probe.getMonth() === mo - 1 &&
      probe.getDate() === da
    );
  }

  /** Local calendar day key in YYYY-MM-DD format (matches save.js). */
  function localDayKey(dateOrKey) {
    if (typeof dateOrKey === "string") {
      return isValidDayKey(dateOrKey) ? dateOrKey : formatDateLocal(new Date());
    }
    if (dateOrKey instanceof Date && Number.isFinite(dateOrKey.getTime())) {
      return formatDateLocal(dateOrKey);
    }
    if (typeof dateOrKey === "number" && Number.isFinite(dateOrKey)) {
      return formatDateLocal(new Date(dateOrKey));
    }
    return formatDateLocal(new Date());
  }

  /* Deterministic FNV-1a 32-bit hash + Mulberry32 PRNG keyed only by local day. */
  function hashDay(dayKey) {
    let h = 2166136261 >>> 0;
    const s = "snowday-postcards:" + dayKey;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function seededRand(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function emptyState() {
    return {
      v: VERSION,
      days: {},
      stamps: {},
      totalStamps: 0,
      lastDay: "",
      deckIndex: 0
    };
  }

  function cloneState(st) {
    const days = {};
    const dKeys = Object.keys(st.days).sort();
    for (let i = 0; i < dKeys.length; i++) {
      const k = dKeys[i];
      days[k] = st.days[k].slice();
    }
    const stamps = {};
    const sKeys = Object.keys(st.stamps).sort();
    for (let i = 0; i < sKeys.length; i++) {
      const k = sKeys[i];
      stamps[k] = st.stamps[k];
    }
    return {
      v: VERSION,
      days,
      stamps,
      totalStamps: st.totalStamps,
      lastDay: st.lastDay,
      deckIndex: st.deckIndex
    };
  }

  /**
   * Normalize raw saved data (object or JSON string) into pure JSON-serializable state.
   * Unknown fields, free text, invalid dates, and non-catalog IDs are strictly dropped.
   * Missing days never reduce earned stamps or totalStamps.
   */
  function hydrate(raw) {
    let data = raw;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch (_err) {
        return emptyState();
      }
    }
    if (!isPlainObj(data)) return emptyState();

    const days = {};
    const dayCounts = Object.create(null);
    const rawDays = isPlainObj(data.days) ? data.days : {};
    const validDayKeys = Object.keys(rawDays).filter(isValidDayKey).sort();
    const keptDayKeys = validDayKeys.slice(-MAX_DAYS);

    for (let i = 0; i < keptDayKeys.length; i++) {
      const dayKey = keptDayKeys[i];
      const list = Array.isArray(rawDays[dayKey]) ? rawDays[dayKey] : [];
      const seen = Object.create(null);
      const clean = [];
      for (let j = 0; j < list.length; j++) {
        const id = list[j];
        if (typeof id === "string" && hasOwn(CARD_BY_ID, id) && !seen[id]) {
          seen[id] = true;
          clean.push(id);
          dayCounts[id] = (dayCounts[id] || 0) + 1;
        }
      }
      if (clean.length) days[dayKey] = clean;
    }

    const stamps = {};
    const rawStamps = isPlainObj(data.stamps) ? data.stamps : {};
    let totalStamps = 0;
    for (let i = 0; i < CATALOG.length; i++) {
      const id = CATALOG[i].id;
      const fromMap = hasOwn(rawStamps, id) ? clampInt(rawStamps[id], 0, MAX_STAMP_COUNT) : 0;
      const fromDays = dayCounts[id] || 0;
      const best = clampInt(Math.max(fromMap, fromDays), 0, MAX_STAMP_COUNT);
      if (best > 0) {
        stamps[id] = best;
        totalStamps += best;
      }
    }

    const keptKeys = Object.keys(days).sort();
    const rawLast = typeof data.lastDay === "string" && isValidDayKey(data.lastDay) ? data.lastDay : "";
    const latestFromDays = keptKeys.length ? keptKeys[keptKeys.length - 1] : "";
    const lastDay = rawLast && rawLast >= latestFromDays ? rawLast : latestFromDays;
    const deckIndex = clampInt(data.deckIndex, 0, CARDS_PER_DAY - 1);

    return { v: VERSION, days, stamps, totalStamps, lastDay, deckIndex };
  }

  /* Extract normalized state from either a journal state or a save.js player object (read-only). */
  function readState(input) {
    if (isPlainObj(input) && hasOwn(input, "questJournal") && !hasOwn(input, "stamps") && !hasOwn(input, "days")) {
      return hydrate(input.questJournal);
    }
    return hydrate(input);
  }

  /** Return a fresh, strictly JSON-serializable snapshot ready for player.questJournal. */
  function serialize(stateOrPlayer) {
    return cloneState(readState(stateOrPlayer));
  }

  function cloneCard(card, stamped, count) {
    return {
      id: card.id,
      event: card.event,
      title: card.title,
      prompt: card.prompt,
      stampLabel: card.stampLabel,
      icon: card.icon,
      place: card.place,
      alt: card.alt,
      cheer: card.cheer,
      stamped: !!stamped,
      stampCount: clampInt(count, 0, MAX_STAMP_COUNT)
    };
  }

  function pickDayCatalog(dayKey) {
    const pool = CATALOG.slice();
    const rng = seededRand(hashDay(dayKey));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, CARDS_PER_DAY);
  }

  /** Return the 3 deterministic exploration postcards for the given local day. */
  function todayCards(dateOrKey, stateOrPlayer) {
    const dayKey = localDayKey(dateOrKey);
    const st = stateOrPlayer != null ? readState(stateOrPlayer) : emptyState();
    const dayList = hasOwn(st.days, dayKey) ? st.days[dayKey] : [];
    const stampedToday = Object.create(null);
    for (let i = 0; i < dayList.length; i++) stampedToday[dayList[i]] = true;

    const chosen = pickDayCatalog(dayKey);
    const out = new Array(chosen.length);
    for (let i = 0; i < chosen.length; i++) {
      const card = chosen[i];
      out[i] = cloneCard(card, !!stampedToday[card.id], st.stamps[card.id] || 0);
    }
    return out;
  }

  /** Lifetime stamps earned (all postcards, or one specific cardId). */
  function stampCount(stateOrPlayer, cardId) {
    const st = readState(stateOrPlayer);
    if (cardId != null) {
      if (typeof cardId !== "string" || !hasOwn(CARD_BY_ID, cardId)) return 0;
      return st.stamps[cardId] || 0;
    }
    return st.totalStamps;
  }

  /** How many of the given day's postcards have been stamped (0..3). */
  function todayStampCount(stateOrPlayer, dateOrKey) {
    const cards = todayCards(dateOrKey, stateOrPlayer);
    let n = 0;
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].stamped) n++;
    }
    return n;
  }

  /** Register or clear an optional callback invoked once per newly earned stamp (for future server payouts). */
  function setPayoutHook(fn) {
    payoutHook = typeof fn === "function" ? fn : null;
  }

  function findTodayCard(dayKey, eventOrId) {
    if (typeof eventOrId !== "string" || !eventOrId) return null;
    const card = hasOwn(CARD_BY_EVENT, eventOrId)
      ? CARD_BY_EVENT[eventOrId]
      : hasOwn(CARD_BY_ID, eventOrId)
        ? CARD_BY_ID[eventOrId]
        : null;
    if (!card) return null;
    const daySet = pickDayCatalog(dayKey);
    for (let i = 0; i < daySet.length; i++) {
      if (daySet[i].id === card.id) return card;
    }
    return null;
  }

  /**
   * Record an exploration event against a day's postcards.
   * Pure and immutable: never mutates the input state or any player/coins field.
   * Stamps are idempotent per (day, cardId); duplicates never double-count or double-fire hooks.
   */
  function recordEvent(stateOrPlayer, eventOrId, opts) {
    const options = isPlainObj(opts) ? opts : {};
    const day = localDayKey(options.day != null ? options.day : options.date);
    const st = cloneState(readState(stateOrPlayer));
    const card = findTodayCard(day, eventOrId);

    if (!card) {
      return {
        state: st,
        stamped: false,
        alreadyStamped: false,
        matched: false,
        card: null,
        day,
        totalStamps: st.totalStamps,
        message: "Keep wandering at your own pace — every stroll is fun."
      };
    }

    const dayList = hasOwn(st.days, day) ? st.days[day].slice() : [];
    const already = dayList.indexOf(card.id) !== -1;

    if (already) {
      return {
        state: st,
        stamped: false,
        alreadyStamped: true,
        matched: true,
        card: cloneCard(card, true, st.stamps[card.id] || 0),
        day,
        totalStamps: st.totalStamps,
        message: "Already stamped for this visit — enjoy exploring!"
      };
    }

    dayList.push(card.id);
    st.days[day] = dayList;

    // Trim only older per-day log entries beyond MAX_DAYS; never touch permanent stamps or totalStamps.
    const allDays = Object.keys(st.days).sort();
    if (allDays.length > MAX_DAYS) {
      const drop = allDays.length - MAX_DAYS;
      for (let i = 0; i < drop; i++) delete st.days[allDays[i]];
    }

    const nextCardStamps = clampInt((st.stamps[card.id] || 0) + 1, 0, MAX_STAMP_COUNT);
    const prevCardStamps = st.stamps[card.id] || 0;
    st.stamps[card.id] = nextCardStamps;
    st.totalStamps = clampInt(st.totalStamps + (nextCardStamps - prevCardStamps), 0, MAX_STAMP_COUNT * CATALOG.length);
    if (!st.lastDay || day > st.lastDay) st.lastDay = day;

    const hook = typeof options.onStamp === "function" ? options.onStamp : payoutHook;
    if (typeof hook === "function") {
      try {
        hook({
          day,
          cardId: card.id,
          event: card.event,
          stampCount: st.stamps[card.id],
          totalStamps: st.totalStamps,
          source: "quest_journal"
        });
      } catch (_err) {
        // Optional external callback must never disrupt stamp celebration.
      }
    }

    return {
      state: st,
      stamped: true,
      alreadyStamped: false,
      matched: true,
      card: cloneCard(card, true, st.stamps[card.id]),
      day,
      totalStamps: st.totalStamps,
      message: card.cheer
    };
  }

  /** Build an accessible, screen-reader-friendly view state for the postcard deck UI. */
  function deckState(stateOrPlayer, dateOrKey, opts) {
    const options = isPlainObj(opts) ? opts : {};
    const day = localDayKey(dateOrKey);
    const st = readState(stateOrPlayer);
    const rawCards = todayCards(day, st);
    const count = rawCards.length;
    const requested = options.activeIndex != null ? options.activeIndex : st.deckIndex;
    const activeIndex = clampInt(requested, 0, Math.max(0, count - 1));
    let stampedCount = 0;

    const cards = rawCards.map((c, idx) => {
      if (c.stamped) stampedCount++;
      const statusText = c.stamped ? "Stamped" : "Ready whenever you are";
      const position = idx + 1;
      return Object.assign({}, c, {
        role: "article",
        position,
        total: count,
        active: idx === activeIndex,
        statusText,
        ariaLabel:
          "Postcard " + position + " of " + count + ": " +
          c.title + ". " + c.prompt + " " + statusText + "."
      });
    });

    const summary = stampedCount === 0
      ? DECK_META.emptyDayNote
      : stampedCount === count
        ? "All " + count + " postcards stamped — enjoy your snowy stroll!"
        : stampedCount + " of " + count + " postcards stamped — explore at your own pace.";

    return {
      day,
      title: DECK_META.title,
      subtitle: DECK_META.subtitle,
      note: st.lastDay && st.lastDay !== day ? DECK_META.revisitNote : DECK_META.emptyDayNote,
      footerNote: DECK_META.footerNote,
      role: "region",
      ariaLabel: DECK_META.roleLabel,
      ariaLive: "polite",
      activeIndex,
      count,
      stampedCount,
      totalStamps: st.totalStamps,
      summary,
      cards
    };
  }

  /** Build a gentle lifetime keepsake stamp album view of all postcards (zero FOMO, zero grade/level text). */
  function keepsakeAlbum(stateOrPlayer) {
    const st = readState(stateOrPlayer);
    let earnedCount = 0;
    const stamps = CATALOG.map((c) => {
      const count = clampInt(st.stamps[c.id] || 0, 0, MAX_STAMP_COUNT);
      const earned = count > 0;
      if (earned) earnedCount++;
      const statusText = earned ? "Collected" : "Ready to explore";
      return {
        id: c.id,
        title: c.title,
        stampLabel: c.stampLabel,
        icon: c.icon,
        alt: c.alt,
        cheer: c.cheer,
        earned,
        stampCount: count,
        statusText,
        ariaLabel: c.stampLabel + " (" + c.title + "): " + statusText + (count > 1 ? ", collected " + count + " times." : ".")
      };
    });
    return {
      title: "Keepsake Stamp Album",
      subtitle: "Every stamp you collect stays right here.",
      note: "Wander at your own pace — every postcard can be collected anytime.",
      earnedCount,
      totalCount: CATALOG.length,
      totalStamps: st.totalStamps,
      stamps
    };
  }

  SD.QuestJournal = {
    VERSION,
    CARDS_PER_DAY,
    MAX_DAYS,
    DECK_META,
    CATALOG,
    localDayKey,
    todayCards,
    recordEvent,
    stampCount,
    todayStampCount,
    deckState,
    keepsakeAlbum,
    serialize,
    hydrate,
    setPayoutHook
  };
})(window.SD);
