/* Snow Day core: the mini-game registry and the "ctx" object each game gets.
   A game is one file in js/games/ that calls SD.Games.register({...}). See DESIGN.md, "Game contract". */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, UI = SD.UI, A = SD.A;
  const list = [], byId = {};
  const Games = {};

  /**
   * def = {
   *   id, name, icon (emoji), color (hex for its sign), blurb (one line for kids),
   *   status: "stub" | "ready",
   *   enter(ctx)   build the world, place the kid, start play (can be async)
   *   update(dt, ctx)  optional, every frame while playing
   *   exit(ctx)    optional, clean up anything not inside ctx.world
   * }
   */
  Games.register = function (def) { if (byId[def.id]) throw new Error("Duplicate game id " + def.id); list.push(def); byId[def.id] = def; };
  Games.list = () => list.slice();
  Games.get = (id) => byId[id];

  let cur = null;

  /* ---------- Coins and stars: one rule for every game ----------
     Every coin a game round pays comes from this table, in stored base coins (currency.js scales what is shown).
     Numbers are read when they are used, so a later package can change SD.Games.REWARDS (server rates) at any time.
       first, retry  coins for a right answer on the first try / on the retry after a hint
       questions     the most answers a round pays for
       finish        bonus for finishing. A map = one amount per variant (sled slopes), "variant" is the default one
       pickups       kind: { per, pay }: "pay" coins for every "per" collected ("up" rounds a part up)
       pickupCap     the most all pickups together can pay in a round (and never more than the right answers)
       daily         kind: { pay }: paid once a day, for a round's work done in full (see work) and a right answer
     Right answers pay at once, always, and leaving keeps them. Only what comes on top at the end depends on the round:
       care          the finish bonus grows with the share of right answers: full from "full" on, never under "least"
       minSecs       the finish bonus and the pickups grow with the time played, up to this many seconds, unless the share
                     of right answers is at least care.full. ramp 2 = with its square: half the time earns a quarter. The results card says so when it made a difference.
       work          like minSecs, but for work and not for time: how much of it (ctx.work) earns the whole bonus. Being
                     quick and right is no substitute. Beat Studio: beats of music heard after a change to the tune
       wrongSecs     how long the explanation stays after a wrong answer before the child can go on: this, not a missing
                     coin, is what makes guessing slow. Only time with the page on screen counts
       rush          an answer that is wrong within "secs" is a fast wrong one. With "some" of them among the last "of"
                     answers the next question's answers open after "wait" seconds, with "many" after "longWait"
                     ("Take your time!"). See SD.Q.rushWait: from game to game, in the player's save.
       reentry       a child who leaves a round (or reloads the page in one) and starts one within "within" seconds gets the first question no sooner
                     than "secs" after the start
       audioFinish   the most an audio (blind) round pays for finishing: it has no fort to build and no cookie to frost,
                     and no minSecs
       stars         the least share of right answers for 2, 3, ... stars, on the 3-star and the 5-star card */
  const REWARDS = {
    first: 2, retry: 1,
    finishShare: 0.5,          // the finish bonus needs this share of the questions honestly tried, and shrinks with it
    care: { full: 0.75, least: 0.55 },
    ramp: 2,
    wrongSecs: 4,
    rush: { secs: 4.5, of: 7, some: 3, wait: 4, many: 5, longWait: 6 },
    reentry: { within: 30, secs: 12 },
    audioFinish: 3,
    stars: { 3: [0.5, 0.75], 5: [0.33, 0.6, 0.75, 0.92] },   // 3 of 4 is a very good round: the same stars as 4 of 5
    games: {
      sled: { questions: 5, finish: { bunny: 2, pine: 3, peak: 4 }, variant: "bunny", pickupCap: 3, pickups: { flake: { per: 20, pay: 1 } } },
      skating: { questions: 6, finish: 1, pickupCap: 2, pickups: { star: { per: 3, pay: 1 } } },
      delivery: { questions: 5, finish: 3, pickupCap: 3, pickups: { parcel: { per: 4, pay: 1 } } },
      fishing: { questions: 6, finish: 2, pickupCap: 3, pickups: { trout: { per: 1, pay: 2 }, treasure: { per: 1, pay: 3 } } },
      snowball: { questions: 5, finish: 8, pickupCap: 3, pickups: { hit: { per: 10, pay: 1 }, decoy: { per: 2, pay: 1 } } },
      cocoa: { questions: 8, finish: 2, pickupCap: 3, pickups: { vip: { per: 1, pay: 1 }, perfect: { per: 1, pay: 1 } } },
      bakery: { questions: 5, finish: 5, minSecs: 120, pickupCap: 3, pickups: { cookie: { per: 2, pay: 1, up: true } } },
      snowman: { questions: 4, finish: 3, minSecs: 95, pickupCap: 3, pickups: { allPicks: { per: 1, pay: 1 }, theme: { per: 1, pay: 2 } } },
      studio: { questions: 3, finish: 6, work: 200, pickupCap: 0, pickups: {}, daily: { jingle: { pay: 4 } } }
    }
  };
  const NO_REWARD = { questions: 5, finish: 0, pickupCap: 0, pickups: {} };   // a game that is not in the table yet
  const rewardOf = (id) => REWARDS.games[id] || NO_REWARD;

  /**
   * What a round is worth, in base coins. Pure: it adds nothing to the wallet.
   * o = { first, retry   right answers on the first try / on the retry
   *       honest         questions really tried, right or wrong (rushed taps and no input at all don't count)
   *       total          questions in the round (default: the table's)
   *       pickups        { kind: how many collected }
   *       variant        for a finish bonus that differs (sled slope)
   *       secs           how long the round took (left out = long enough)
   *       work           how much work was done (left out = enough)
   *       daily          the once-a-day bonus to add, or nothing
   *       audio          true for an audio (blind) round
   *       finished       false = left early: only the right answers pay }
   * Without one honest try only right answers pay. Returns { answers, finish, pickups, daily, total, short }.
   * short = playing longer, or working more, would have paid more (see minSecs, work).
   */
  Games.payout = function (gameId, o) {
    o = o || {};
    const T = rewardOf(gameId), n = (v) => Math.max(0, Math.floor(+v || 0));
    const first = Math.min(T.questions, n(o.first)), retry = Math.min(T.questions - first, n(o.retry));
    const right = first + retry, honest = n(o.honest), total = o.total != null ? n(o.total) : T.questions;
    const answers = REWARDS.first * first + REWARDS.retry * retry;
    let finish = 0, pickups = 0, daily = 0, short = false;
    if (o.finished !== false && honest > 0) {
      const share = total > 0 ? Math.min(1, first / total) : 0;
      const time = o.audio || o.secs == null || !T.minSecs || share >= REWARDS.care.full ? 1 : Math.pow(Math.min(1, Math.max(0, o.secs / T.minSecs)), REWARDS.ramp);
      const done = o.audio || o.work == null || !T.work ? 1 : Math.min(1, n(o.work) / T.work);
      const care = Math.min(1, Math.max(REWARDS.care.least, share / REWARDS.care.full));
      let bonus = 0, got = 0;
      if (honest >= total * REWARDS.finishShare) {
        bonus = typeof T.finish === "object" ? T.finish[o.variant] != null ? T.finish[o.variant] : T.finish[T.variant] : T.finish;
        if (o.audio) bonus = Math.min(bonus, REWARDS.audioFinish);
        bonus *= Math.min(1, honest / total) * care;
      }
      const has = o.pickups || {};
      Object.keys(T.pickups).forEach((k) => {
        const p = T.pickups[k], lots = n(has[k]) / p.per;
        got += p.pay * (p.up ? Math.ceil(lots) : Math.floor(lots));
      });
      got = Math.min(got, T.pickupCap, right);
      const round = (x) => Math.round(x + 1e-9);
      finish = round(bonus * time * done); pickups = round(got * time);
      short = finish + pickups < round(bonus) + got;
      if (o.daily && done === 1 && first > 0) daily = round(T.daily[o.daily].pay * care);
    }
    return { answers, finish, pickups, daily, total: answers + finish + pickups + daily, short };
  };

  /** Stars from the share of questions right on the first try: 1-3 (grades 1-2) or 1-5. Nothing asked = 0 (no star row). */
  function starsFor(right, total, maxStars) {
    if (!(total > 0)) return 0;
    const pct = Math.max(0, Math.min(1, right / total));
    const steps = REWARDS.stars[maxStars <= 3 ? 3 : 5];
    return 1 + steps.filter((least) => pct >= least).length;
  }
  Games.REWARDS = REWARDS;
  Games.starsFor = starsFor;

  /** The owner's "Earning speed" for signed-in children: 1 = as in the table. Nobody else has it. */
  const pace = () => { const r = +(SD.save.settings || {}).earnRate; return SD.save.account && r >= 25 && r <= 400 ? r / 100 : 1; };
  /** Put n coins this game earned in the wallet. c.earned is the game's own count: the wallet can also change elsewhere. */
  function pay(c, n) {
    if (!(n > 0)) return 0;
    c.due = (c.due || 0) + n * pace(); n = Math.round(c.due + 1e-9) - c.earned;      // over the whole round, so that small payments lose nothing
    if (!(n > 0)) return 0;
    c.earned += n;
    UI.setCoins(SD.save.addCoins(n), true);
    return n;
  }
  /**
   * One answer: "first" (right on the first try), "wrong" (first try wrong) or "retry" (right on the second try, sent
   * after its "wrong"). Right answers pay here and now, so leaving early keeps them. rushed = tapped too fast to have been
   * read: pays nothing and is no honest try. idle = a ride nobody has steered: a right answer pays, but it is no honest try
   * either, so such a ride earns no bonus and no pickups.
   */
  function answered(c, kind, rushed, idle) {
    const t = c.tally, worth = () => Games.payout(c.def.id, Object.assign({ finished: false }, t)).answers, before = worth();
    if (kind !== "retry") { t.asked++; if (!rushed && !idle) t.honest++; }
    if (!rushed && (kind === "first" || kind === "retry")) t[kind]++;
    c.gain = pay(c, worth() - before);
    if (c.gain > 0) A.sfx.coin();
    if (SD.save.roundOpen) SD.save.roundOpen(true);
    return c.gain;
  }
  /** Was the studio's once-a-day bonus already paid today, on any computer? The save remembers the day. */
  const paidToday = () => { const p = SD.save.player; return !!p && p.jingleDay === SD.save.dayKey(); };

  const BLIND_ADVENTURES = {
    snowball: {
      music: "snowball", ride: null, react: "throw",
      introSfx: ["snowPack", "whoosh"],
      intro: "Snowball Fight! Pack snowballs and defend your snow fort by answering questions!",
      steps: [
        { sfx: ["snowPack", "whoosh"], say: "Round 1! Snowball packed, incoming toss! Answer to launch a return throw!" },
        { sfx: ["snowPack", "whoosh"], say: "Round 2! Footsteps crunch near the fort! Answer to defend your wall!" },
        { sfx: ["whoosh", "splat"], say: "Round 3! A snow flurry flies overhead! Answer cleanly to score a hit!" },
        { sfx: ["snowPack", "whoosh"], say: "Round 4! Fort snowballs stocked! Take aim with your next answer!" },
        { sfx: ["snowPack", "whoosh"], say: "Final round! One last snowball volley for the win!" }
      ],
      winSfx: ["splat"],
      finishTitle: "Snow Fort Champions!",
      finishLine: (r, n) => (r >= Math.ceil(n * 0.6) ? "Your snow fort stood strong!" : "Great snowball hustle!")
    },
    snowman: {
      music: "snowman", ride: null, react: "hop",
      introSfx: ["crunch", "pop"],
      intro: "Snowman Workshop! Roll big snowballs, stack them up, and dress your snowman!",
      steps: [
        { sfx: ["crunch", "snowPack"], say: "Step 1: Rolling a giant snowy base across the yard!" },
        { sfx: ["crunch", "snowPack"], say: "Step 2: Packing and lifting the middle snowball!" },
        { sfx: ["pop", "sparkle"], say: "Step 3: Placing the snowman's smiling head on top!" },
        { sfx: ["pop"], say: "Step 4: Adding a bright carrot nose and cozy scarf!" },
        { sfx: ["sparkle"], say: "Step 5: Crowning your snowman with a winter top hat!" }
      ],
      winSfx: ["sparkle"],
      finishTitle: "Awesome Snowman!",
      finishLine: (r) => `You built ${r} frosty pieces of your snowman!`
    },
    sled: {
      music: "sled", ride: "skis", react: "cheer",
      introSfx: ["tick", "tick", "whoosh"],
      intro: "Sled Hill! Ready, set, go! Listen closely as you zoom down the slope toward the answer gates!",
      steps: [
        { sfx: ["whoosh"], say: "Gate 1 ahead! Answer cleanly for a speed boost!" },
        { sfx: ["whoosh"], say: "Gate 2 coming up fast around the bend!" },
        { sfx: ["whoosh", "jump"], say: "Gate 3 over a snowy crest! Keep gliding!" },
        { sfx: ["whoosh"], say: "Gate 4 through the pine valley!" },
        { sfx: ["whoosh"], say: "Final gate at the bottom of the hill! Finish strong!" }
      ],
      winSfx: ["boost", "sparkle"],
      finishTitle: "Fast Downhill Run!",
      finishLine: (r, n) => `You zoomed cleanly through ${r} of ${n} downhill gates!`
    },
    fishing: {
      music: "fishing", ride: null, react: "cheer",
      introSfx: ["splash", "reelTick"],
      intro: "Ice Fishing! Cast your line into the frozen pond and listen for a bobber bite!",
      steps: [
        { sfx: ["splash", "reelTick", "ding"], say: "Cast out... reel ticks... bobber bite! Catch fish number 1!" },
        { sfx: ["splash", "reelTick", "ding"], say: "Dipping the line... a tug on the hook! Reel in fish number 2!" },
        { sfx: ["reelTick", "ding"], say: "Shimmering ripples under the ice... a big bite! Catch fish number 3!" },
        { sfx: ["splash", "reelTick", "ding"], say: "Line drops deep... nibble, nibble, bite! Catch fish number 4!" },
        { sfx: ["reelTick", "ding"], say: "One last cast before sunset... a trophy bite! Reel it in!" }
      ],
      winSfx: ["splash", "coin"],
      finishTitle: "Great Catch!",
      finishLine: (r) => `You reeled in ${r} sparkling winter fish!`
    },
    cocoa: {
      music: "cocoa", ride: null, react: "thumbsup",
      introSfx: ["pour", "marshmallow"],
      intro: "Hot Cocoa Stand! Warm mugs and fluffy marshmallows are ready for chilly customers!",
      steps: [
        { sfx: ["pour", "marshmallow"], say: "Customer 1 steps up! Pouring rich hot cocoa with fluffy marshmallows!" },
        { sfx: ["pour", "marshmallow"], say: "Customer 2 orders a steaming winter mug!" },
        { sfx: ["pour", "marshmallow"], say: "Customer 3 is chilly from sledding and wants warm cocoa!" },
        { sfx: ["pour", "marshmallow"], say: "Customer 4 asks for extra marshmallows on top!" },
        { sfx: ["pour", "marshmallow"], say: "Final customer of the shift! Serve a perfect mug!" }
      ],
      winSfx: ["chime", "marshmallow"],
      finishTitle: "Coziest Cocoa Stand!",
      finishLine: (r) => `You served ${r} happy cocoa customers!`
    },
    skating: {
      music: "cozy", ride: "skates", react: "spin",
      introSfx: ["sparkle"],
      intro: "Ice Skating! Lace up your skates and glide smoothly through the frozen pond arches!",
      steps: [
        { sfx: ["step:ice", "jump"], say: "Blade glide into Ice Arch 1! Answer to twirl cleanly!" },
        { sfx: ["step:ice", "whoosh"], say: "Carving a crisp figure-eight toward Arch 2!" },
        { sfx: ["step:ice", "sparkle"], say: "Gliding swiftly into Ice Arch 3!" },
        { sfx: ["step:ice", "whoosh"], say: "Graceful turn approaching Arch 4!" },
        { sfx: ["step:ice", "sparkle"], say: "Final Ice Arch! Finish with a sparkling winter spin!" }
      ],
      winSfx: ["sparkle"],
      finishTitle: "Graceful Skater!",
      finishLine: (r, n) => `You glided through ${r} of ${n} winter ice arches!`
    },
    studio: {
      music: "cozy", ride: null, react: "dance",
      introSfx: ["chime", "ding"],
      intro: "Porch Jingle Studio! Answer each musical measure to compose a winter chime melody!",
      steps: [
        { sfx: ["chime"], say: "Measure 1: silver sleigh bells are tuned and ready!" },
        { sfx: ["ding"], say: "Measure 2: warm celesta notes sparkle in the air!" },
        { sfx: ["chime"], say: "Measure 3: rhythmic snow-bell harmony!" },
        { sfx: ["ding"], say: "Measure 4: bright winter melody rising!" },
        { sfx: ["chime", "sparkle"], say: "Final measure! Complete your celebratory porch jingle!" }
      ],
      winSfx: ["sparkle"],
      endSfx: ["goldenFlake", "jingle"],
      finishTitle: "Porch Jingle Maestro!",
      finishLine: (r) => `Your musical studio recorded ${r} shining measures!`
    },
    delivery: {
      music: "sled", ride: "snowmobile", react: "cheer",
      introSfx: ["jingle", "boost"],
      intro: "Snowmobile Delivery Rally! Engine purring, sleigh bells ringing — deliver cocoa parcels across the village!",
      steps: [
        { sfx: ["jingle", "lodgeDoor"], say: "Stop 1: Arriving at Pinecrest Cabin! Answer to deliver the parcel!" },
        { sfx: ["jingle", "boost"], say: "Stop 2: Zooming down the snowy trail to Frosty Bakery!" },
        { sfx: ["jingle", "lodgeDoor"], say: "Stop 3: Pulling up to Winter Lodge! Parcel ready!" },
        { sfx: ["jingle", "boost"], say: "Stop 4: Climbing toward Whispering Pines!" },
        { sfx: ["jingle", "lodgeDoor"], say: "Final stop: Summit Lodge! Deliver the last cocoa parcel!" }
      ],
      winSfx: ["boost", "jingle"],
      finishTitle: "Express Snowmobile Delivery!",
      finishLine: (r, n) => `You delivered ${r} of ${n} cocoa parcels on time!`
    },
    bakery: {
      music: "cocoa", ride: null, react: "clap",
      introSfx: ["ding", "pop"],
      intro: "Cabin Cookie Bakery! The oven is warm and sugar cookie trays are ready for frosting!",
      steps: [
        { sfx: ["ding", "pop"], say: "Oven chime! Batch 1 of snowflake cookies is ready to frost!" },
        { sfx: ["ding", "marshmallow"], say: "Batch 2: starlight cookies fresh from the oven!" },
        { sfx: ["ding", "pop"], say: "Batch 3: evergreen pine cookies need sprinkles!" },
        { sfx: ["ding", "marshmallow"], say: "Batch 4: warm gingerbread cookies ready to box!" },
        { sfx: ["ding", "sparkle"], say: "Final batch: cozy mitten cookies! Frost and box them up!" }
      ],
      winSfx: ["sparkle", "marshmallow"],
      finishTitle: "Master Cookie Baker!",
      finishLine: (r) => `You frosted and boxed ${r} delicious cookie batches!`
    }
  };

  async function playCueSfx(ctx, list) {
    if (!ctx.alive || !Array.isArray(list) || !A.sfx) return;
    for (let k = 0; k < list.length && ctx.alive; k++) {
      const spec = String(list[k] || "");
      const [name, arg] = spec.split(":");
      if (A.sfx[name]) { try { A.sfx[name](arg); } catch (e) { SD.Diag.soft("game sound", e); } }
      if (k + 1 < list.length) await ctx.wait(0.22);
    }
  }

  function speakPromptAndWait(ctx, text, icon) {
    return new Promise((resolve) => {
      if (!ctx.alive) { resolve(); return; }
      ctx.banner(text, 0, true);
      if (SD.Access && SD.Access.announce) SD.Access.announce(text);
      if (SD.Access && SD.Access.cue) SD.Access.cue(icon || "❄️", text);
      let done = false, timer = null, speechTimer = null, cancelIdle = null, keyFn = null;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(speechTimer);
        if (typeof cancelIdle === "function") try { cancelIdle(); } catch (e) { SD.Diag.soft("game speech", e); }
        if (keyFn && typeof window !== "undefined") window.removeEventListener("keydown", keyFn, true);
        if (ctx._onEnd === finish) ctx._onEnd = null;
        resolve();
      };
      ctx._onEnd = finish;
      keyFn = (e) => {
        if (e.key === "Enter" || e.key === " " || e.code === "Space") {
          const cf = U.$("confirm");
          if (cf && !cf.hidden) return;
          e.preventDefault(); e.stopPropagation();
          finish();
        }
      };
      if (typeof window !== "undefined") window.addEventListener("keydown", keyFn, true);
      if (A && typeof A.onIdleSpeech === "function") {
        speechTimer = setTimeout(() => {
          if (done || !ctx.alive) { finish(); return; }
          cancelIdle = A.onIdleSpeech(() => setTimeout(finish, 260));
        }, 120);
        timer = setTimeout(finish, Math.max(3200, Math.min(7500, 1400 + text.length * 65)));
      } else {
        timer = setTimeout(finish, Math.max(1200, Math.min(4500, 700 + text.length * 42)));
      }
    });
  }

  async function runBlindAdventure(id, ctx) {
    const def = ctx.def, kid = ctx.kid, S = ctx.Scenery;
    const adv = BLIND_ADVENTURES[id] || {
      music: "cozy", ride: null, react: "cheer",
      introSfx: ["chime"],
      intro: `${def.name}! Listen closely and answer each round to earn winter rewards!`,
      steps: [1, 2, 3, 4, 5].map((n) => ({ sfx: ["tick"], say: `Round ${n}! Get ready for your next question!` })),
      winSfx: ["sparkle"],
      finishTitle: `Nice ${def.name}!`,
      finishLine: (r, n) => `You completed ${r} of ${n} rounds!`
    };

    if (S) {
      if (S.ground) ctx.add(S.ground(80));
      if (S.mountains) ctx.add(S.mountains());
      if (S.forest) ctx.add(S.forest([[-7, -8, 1.1], [7, -9, 1.2], [-11, -14, 1.3], [11, -15, 1.2]]));
    }
    if (kid) {
      kid.place(0, 0, 0);
      if (typeof kid.setRide === "function") {
        const paint = (ctx.player && ctx.player.equip && ctx.player.equip.sledPaint) || "gold";
        kid.setRide(adv.ride, adv.ride === "snowmobile" ? { paint } : undefined);
      }
    }
    ctx.camera([0, 2.3, 6.8], [0, 1.3, 0], true);
    if (A.music) A.music(adv.music || "cozy");

    // never more rounds than the game's reward table pays for, so every right answer pays
    const rounds = Math.min(rewardOf(id).questions, Math.max(3, Math.min(5, (ctx.settings && ctx.settings.qCount) || 5)));
    let right = 0, streak = 0;

    const updateChips = (stepIdx) => {
      const list = [
        { id: "round", icon: def.icon || "❄️", value: `${Math.min(rounds, stepIdx + 1)}/${rounds}`, label: "round" },
        { id: "coins", icon: "🪙", value: SD.Currency ? SD.Currency.format(ctx.earned()) : ctx.earned(), label: "earned" }
      ];
      if (streak >= 2) list.push({ id: "streak", icon: "🔥", value: `${streak}x`, label: "streak" });
      ctx.chips(list);
    };

    updateChips(0);
    await playCueSfx(ctx, adv.introSfx);
    await speakPromptAndWait(ctx, adv.intro, def.icon);

    for (let r = 0; r < rounds && ctx.alive; r++) {
      updateChips(r);
      const step = adv.steps[r === rounds - 1 ? adv.steps.length - 1 : r % adv.steps.length];   // the last one says it is the last
      await playCueSfx(ctx, step.sfx);
      await speakPromptAndWait(ctx, step.say, def.icon);
      if (!ctx.alive) return;
      ctx.banner("");
      const res = await ctx.ask({ count: 1, retry: false, audioSafe: true });
      if (!ctx.alive) return;
      if (res && res.correct > 0) {
        right++;
        streak++;
        await playCueSfx(ctx, adv.winSfx);
        if (streak >= 2 && A.sfx && A.sfx.combo) A.sfx.combo(streak);
        if (kid && kid.react) kid.react(adv.react || "cheer");
      } else {
        streak = 0;
        if (kid && kid.react) kid.react("oops");
      }
      updateChips(r);
      await ctx.wait(0.45);
    }

    if (!ctx.alive) return;
    if (adv.endSfx) await playCueSfx(ctx, adv.endSfx);
    if (A.sfx && A.sfx.win) A.sfx.win();
    ctx.finish({
      title: adv.finishTitle,
      lines: [`${right} of ${rounds} right!`, adv.finishLine(right, rounds)],
      right,
      total: rounds
    });
  }

  /** Start a game. onEnd() runs after the results screen closes. */
  Games.start = function (id, kid, onEnd) {
    const def = byId[id]; if (!def) return;
    E.clearWorld(); E.snowAt(0, 0); E.camSpeed = 3; E.paused = false;
    const player = SD.save.player;
    SD.Q.session = { right: 0, total: 0 };
    /* ctx.Q: SD.Q with next(o) forwarding options ({inWorld:true}) and record(q, firstTry, responseMs). */
    const Qc = Object.create(SD.Q);
    Qc.next = (o) => {
      const q = SD.Q.next(o);
      if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(q, "world");
      if (SD.MathTools && SD.MathTools.onQuestionShow) SD.MathTools.onQuestionShow(q);
      return q;
    };
    /* An answer given in the game's own world: saved, counted and (when right) paid. Returns the coins it paid.
       After ms can come { rushed: true } (tapped too fast to have been read): pays nothing; or { noInput: true } (nobody
       has steered this ride): a right answer pays. Neither is an honest try. */
    Qc.record = (q, firstTry, ms, extra) => {
      SD.Q.record(q, firstTry, ms, extra);
      return me && cur === me ? answered(me, firstTry ? "first" : "wrong", !!(extra && extra.rushed), !!(extra && extra.noInput)) : 0;
    };
    /* Shown on the card, so the whiteboard and math tools are told by the card itself, not here. */
    const nextQuestion = (o) => {
      o = Object.assign({}, o, { inWorld: true });
      return Qc.next(o) || { card: true, q: SD.Q.next(Object.assign({}, o, { inWorld: false })) };
    };
    const open = SD.save.roundOpen ? SD.save.roundOpen(true) : 0;      // a round that was left, or lost in a reload, a moment ago
    const back = open > 0 && Math.abs(Date.now() - open) < REWARDS.reentry.within * 1000;
    let me = null;            // this game's running state (= cur while it runs)
    const isBlind = !!(SD.Access && SD.Access.is && SD.Access.is("blind"));
    const ctx = {
      def, kid, player, settings: SD.save.settings, alive: true,
      access: SD.Access ? SD.Access.current() : {},
      timeScale: SD.Access ? SD.Access.timeScale() : 1,
      /** Resolved grade 1-5 of the active player (3 when unknown), for grade-aware pacing. */
      grade: player && player.grade >= 1 && player.grade <= 5 ? player.grade : 3,
      E, U, A, UI, Q: Qc, Scenery: SD.Scenery, THREE: window.THREE,
      /** Add an object to this game's world (all of it is freed when the game ends). */
      add(o) { E.world.add(o); return o; },
      /** Seconds of game time. Never resolves after the game ends, so code after `await ctx.wait()` just stops. */
      wait(s) { return new Promise((r) => E.wait(s).then(() => { if (ctx.alive) r(); })); },
      /** Run fn(dt, t) every frame while this game is running. */
      every(fn) { return E.onUpdate((dt, t) => { if (!ctx.alive) return "done"; try { return fn(dt, t); } catch (e) { broken(me, e); return "done"; } }); },
      /** Receive taps and drags on the 3D view: fn(e) with e.type "down" | "move" | "up", e.ground(), e.hit(objs). */
      onPointer(fn) { E.pointerHandler = (e) => { if (ctx.alive && !SD.Q.isOpen() && !(SD.Whiteboard && SD.Whiteboard.isOpen && SD.Whiteboard.isOpen())) fn(e); }; },
      camera(pos, look, snap) { E.setCamera(pos, look, snap); },
      /** Big message at the top (ms=0 keeps it up). speakText (string, or true = the text) reads it aloud and shows
          the HUD repeat-speaker button until the banner is cleared. */
      banner(text, ms, speakText) { UI.banner(text, ms, speakText); },
      actions(btns) { if (ctx.alive) UI.actions(btns); },
      /** HUD chips. Cleared by the core before the results card; calls after the game ended are ignored. */
      chips(c) { if (ctx.alive) UI.chips(c); },
      /** Question break on the card. Pauses game time while open. Resolves {correct,total,results}. Each right answer
          is paid the moment it is given. */
      async ask(o) {
        if (me.settle > 0) {
          const left = me.settle - (SD.Q.shownMs() - me.s0) / 1000; me.settle = 0;
          if (left > 0) { ctx.banner("Getting ready…", left * 1000); await ctx.wait(left); }
        }
        UI.actions([]); E.paused = true;
        const o2 = Object.assign({ nextLockMs: REWARDS.wrongSecs * 1000 }, o), told = o2.onAnswer;
        o2.onAnswer = (first) => {
          if (cur === me) {
            answered(me, first ? "first" : "wrong");
            // with retry on, the card only moves on when it is right; one crossed-out answer = right on the second try, later tries pay nothing
            if (!first && o2.retry && document.querySelectorAll("#qAnswers .ans.wrong").length === 1) answered(me, "retry");
          }
          if (told) told(first);
        };
        try { return await SD.Q.round(o2); }
        finally {
          o2.onAnswer = null;      // the card's last buttons and speech still hold o2: do not let them hold this game's scene
          if (SD.Whiteboard && SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null, null);
          if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
          E.paused = false;
        }
      },
      /**
       * The next question for a game that shows answers in its own world. Returns a question with short answers, or
       * { card:true, q } when none of the skills the teacher left on has short answers: pass q to ctx.askCard().
       * o = { grade?, subject? }
       */
      nextQuestion,
      /**
       * Ask q (from nextQuestion) on the question card and resolve true (right on the first try) or false. The card
       * records the answer, so don't call ctx.Q.record(). Never resolves after the game ends, like ctx.wait().
       * With every skill off (q is null) nothing is asked and the game ends with a friendly note. It counts as
       * finished, so a child who owes a game before roaming town isn't stuck.
       */
      async askCard(q) {
        const stop = () => new Promise(() => {});
        if (!ctx.alive) return stop();
        ctx.banner("");
        if (!q) { ctx.finish({ title: SD.Q.NONE_TEXT, lines: ["Come back and play again soon!"] }); return stop(); }
        const r = await ctx.ask({ count: 1, retry: false, question: q });
        return ctx.alive ? r.correct > 0 : stop();
      },
      /* Coins: games report what happened, the REWARDS table decides what it pays. Answers are reported by
         ctx.Q.record() and ctx.ask()/askCard() on their own. */
      /** The child collected or did something that counts as a pickup (a kind from the table). Paid at the end. */
      pickup(kind, n) { me.pickups[kind] = (me.pickups[kind] || 0) + (n == null ? 1 : n); },
      /** The child did n more of the work that earns this game's bonus (see work in the table). */
      work(n) { me.work += n; },
      /** Share of that work done so far, 0-1. */
      worked: () => Math.min(1, me.work / (rewardOf(def.id).work || 1)),
      /** Ask for a once-a-day bonus (kind from the table). Returns the coins finish() will add: 0 when it was paid today
          already or the work is not all done. total = questions in the round. */
      daily(kind, total) {
        if (!(rewardOf(def.id).daily || {})[kind] || paidToday()) return 0;
        const n = Games.payout(def.id, Object.assign({}, me.tally, { total, work: me.work, daily: kind })).daily;
        if (n) me.daily = kind;
        return Math.round(n * pace());
      },
      /** Seconds this game should wait before its first question (0, except right after leaving a round). ask() waits by itself. */
      settle: () => me.settle,
      /** Seconds an explanation stays after a wrong answer before the child can go on. */
      wrongSecs: () => REWARDS.wrongSecs,
      /** Coins the last answer paid / coins this game has paid so far. */
      gain: () => me.gain,
      earned: () => me.earned,
      /** A coin change as this child sees money: "+2", "+20" or "+$0.50"; "" for nothing. */
      money: (n) => (!n ? "" : SD.Currency ? SD.Currency.formatDelta(n) : "+" + n),
      /**
       * End the game and show the results card.
       * r = { title, lines:[...], score, right?, total?, variant?, camera? }
       *   total    questions in the round (default: the table's). The finish bonus needs half of them tried.
       *   variant  which finish bonus (sled slope)
       *   camera   false keeps the game's own final camera. Default: the camera moves to the kid, who cheers
       *            on the left while the card shows on the right.
       * The finish bonus and pickups are added here. Coins and stars on the card are worked out here too.
       */
      finish(r) { return Games.finish(r || {}); }
    };
    cur = me = {
      def, ctx, onEnd, isBlind, s0: SD.Q.shownMs(), earned: 0, work: 0, gain: 0, daily: null, settle: back ? REWARDS.reentry.secs : 0,
      tally: { first: 0, retry: 0, honest: 0, asked: 0 }, pickups: {}
    };
    UI.chips(null); UI.actions([]); UI.banner("");
    if (isBlind) {
      runBlindAdventure(id, ctx).catch((e) => broken(me, e));
      return;
    }
    if (def.update) cur.upd = E.onUpdate((dt) => { if (!ctx.alive) return "done"; try { def.update(dt, ctx); } catch (e) { broken(me, e); return "done"; } });
    new Promise((r) => r(def.enter(ctx))).catch((e) => broken(me, e));
  };
  /** A game threw: end its round kindly. It is closed like any other round, so the reward table and the record of open
      rounds decide the coins: what the answers paid stays. A round that was over already is only written down. */
  function broken(c, e) { SD.Diag.caught("game", e); endBroken(c); }
  function endBroken(c) {
    if (cur !== c) return;
    Games.finish({ title: "Let’s try another game", lines: ["That game got stuck. It wasn’t you!"].concat(c.earned > 0 ? "You keep the coins you earned." : []), total: rewardOf(c.def.id).questions, broken: true });
  }
  SD.Diag.onGameError = (id) => { if (cur && cur.def.id === id) endBroken(cur); };
  Games.finish = async function (r) {
    if (!cur) return; const c = cur; cur = null;
    r = r || {};
    let end;
    try { end = await close(c, r); }
    catch (e) { SD.Diag.caught("game end", e); end = { completed: !r.silent, stars: 0, maxStars: 3, coins: c.earned }; }   // the child still gets back to town
    UI.chips(null);
    if (c.onEnd) c.onEnd(end);
  };
  /** Stop the game, pay what the round still earns, write it down and show the results card. */
  async function close(c, r) {
    const completed = !r.silent;
    if (SD.save.roundOpen) SD.save.roundOpen(!completed);
    const secs = (SD.Q.shownMs() - c.s0) / 1000;             // with the page on screen
    c.ctx.alive = false; E.pointerHandler = null; E.paused = false;
    if (typeof c.ctx._onEnd === "function") { try { c.ctx._onEnd(); } catch (e) { SD.Diag.soft("game exit", e); } }
    if (SD.Q && SD.Q.cancel) SD.Q.cancel();
    if (SD.Whiteboard) {
      if (SD.Whiteboard.close) SD.Whiteboard.close();
      if (SD.Whiteboard.setQuestion) SD.Whiteboard.setQuestion(null, null);
    }
    if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
    if (SD.Voice && SD.Voice.stop) SD.Voice.stop();
    if (SD.Access && SD.Access.stopScan) SD.Access.stopScan();
    if (r.silent && A && A.hush) A.hush();
    if (c.isBlind && c.ctx.kid) {
      if (typeof c.ctx.kid.setRide === "function") try { c.ctx.kid.setRide(null); } catch (e) { SD.Diag.soft("game exit", e); }
      if (typeof c.ctx.kid.pose === "function") c.ctx.kid.pose(null);
    }
    if (!c.isBlind && c.def.exit) try { c.def.exit(c.ctx); } catch (e) { SD.Diag.caught("game exit", e); }
    UI.actions([]); UI.banner(""); UI.chips(null);   // the game's HUD (chips, buttons, banner) never sits on the results card
    if (completed) {
      const end = Games.payout(c.def.id, Object.assign({}, c.tally, { total: r.total, pickups: c.pickups, variant: r.variant, secs, work: c.work, daily: c.daily, audio: c.isBlind }));
      pay(c, end.finish + end.pickups + end.daily);
      if (end.short && !r.broken) r = Object.assign({}, r, { lines: (r.lines || []).concat(rewardOf(c.def.id).work ? "Make more music for the full bonus!" : "Play the whole round for the full bonus!") });
    }
    const player = SD.save.player;
    const gr = (player && player.grade) || (SD.Q && SD.Q.grade && SD.Q.grade()) || 3;
    const maxStars = gr <= 2 ? 3 : 5;
    const ses = SD.Q.session || { right: 0, total: 0 }; SD.Q.session = null;
    const coins = c.earned;
    const stars = completed ? starsFor(c.tally.first, c.tally.asked && Math.max(c.tally.asked, +r.total || 0), maxStars) : 0;
    SD.save.recordGame(c.def.id, r.score, Object.assign({
      secs: Math.round(secs),
      right: ses.right,
      total: ses.total,
      coins,
      quit: !completed,
      stars,
      maxStars
    }, completed && c.daily ? { daily: c.daily } : null));
    if (completed) {
      if (SD.Ach && SD.Ach.track && !r.broken) {
        try {
          SD.Ach.track("game_finish", {
            gameId: c.def.id,
            coins,
            stars,
            maxStars,
            perfect: stars > 0 && stars === maxStars,
            right: r.right != null ? r.right : ses.right,
            total: r.total != null ? r.total : ses.total,
            score: r.score,
            stats: r
          });
        } catch (e) { SD.Diag.soft("game goals", e); }
      }
      const stop = r.camera === false ? null : celebrate(c.ctx.kid);
      await UI.showResults({ title: r.title || "Nice playing!", lines: r.lines || [], coins, stars, maxStars });
      if (stop) stop();
    }
    return { completed, stars, maxStars, coins };
  }
  /** Results moment: swing the camera round to the kid (left of the card) and keep the kid cheering. Returns stop(). */
  function celebrate(kid) {
    try {
      if (!kid || !kid.root) return null;
      const k = kid.root.getWorldPosition(new window.THREE.Vector3()), cam = E.camera.position;
      let dx = cam.x - k.x, dz = cam.z - k.z; const d = Math.hypot(dx, dz);
      if (d < 0.01) { dx = 0; dz = 1; } else { dx /= d; dz /= d; }
      const wide = window.innerWidth / window.innerHeight > 1.15, side = wide ? 2.05 : 0, rx = dz, rz = -dx;   // (rx, rz) = the camera's right
      E.camSpeed = 3;
      E.setCamera([k.x + dx * 6.8 + rx * side, k.y + 2.0, k.z + dz * 6.8 + rz * side], [k.x + rx * side, k.y + (wide ? 1.3 : 0.2), k.z + rz * side]);
      kid.faceTo(Math.atan2(dx, dz));
      const cheer = () => { if (kid.react) kid.react("cheer", { hold: true }); };   // hold: the arms stay up between the jumps (no arms-out frames)
      const t0 = setTimeout(cheer, 350), t = setInterval(cheer, 2200);
      return () => { clearTimeout(t0); clearInterval(t); if (kid.pose) kid.pose(null); };
    } catch (e) { console.warn("results camera", e); return null; }
  }

  /** Leave without results (home button). */
  Games.quit = function () { return Games.finish({ silent: true }); };
  Games.running = () => !!cur;
  Games.current = () => (cur ? cur.def.id : null);

  /**
   * Placeholder controls for games that aren't built yet: a banner plus
   * "Try a question break" and "Finish" buttons. Delete the call once the real game exists.
   * extra(r) runs after a question break with its result, for demos of the game's question pattern.
   */
  Games.stub = function (ctx, note, extra) {
    const show = () => ctx.actions([
      { label: "Try a question break", kind: "white", onClick: async () => { ctx.banner(""); const r = await ctx.ask(); if (extra) await extra(r); else ctx.banner(`You got ${r.correct} of ${r.total} right!`, 3000); if (ctx.alive) show(); } },
      { label: "Finish", kind: "green", onClick: () => ctx.finish({ title: `${ctx.def.name}`, lines: ["This game isn’t built yet.", note || ""].filter(Boolean) }) }
    ]);
    ctx.banner(`${ctx.def.name} is coming soon!`, 3500);
    show();
  };

  SD.Games = Games;
})(window.SD);
