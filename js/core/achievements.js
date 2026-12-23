/* Snow Day core: Punny Achievements & Secret Non-Shop Rewards (SD.Ach).
   20 themed goals across 5 groups; completing a group grants 1 exclusive secret reward
   directly into player.owned (hidden from shops until unlocked). */
(function (SD) {
  "use strict";

  const GROUPS = [
    {
      id: "starter",
      title: "Snow Many Firsts!",
      name: "Snow Many Firsts!",
      icon: "❄️",
      reward: {
        key: "hat:aurora_crown",
        name: "Aurora Crown",
        icon: "👑",
        desc: "Shimmering northern-lights crystal crown!"
      },
      items: [
        {
          id: "first_coin",
          title: "Penny for Your Frost",
          icon: "🪙",
          young: "Earn your first coin!",
          older: "Earn your very first snow coin!"
        },
        {
          id: "first_emote",
          title: "Chillin' Like a Villain",
          icon: "😎",
          young: "Do a fun emote!",
          older: "Strike your first snow-day emote!"
        },
        {
          id: "pet_animal",
          title: "Purr-fect Pal",
          icon: "🐾",
          young: "Pet a cute animal!",
          older: "Click a pet to hear it say hello!"
        },
        {
          id: "custom_outfit",
          title: "Bundle Up, Buttercup!",
          icon: "🧥",
          young: "Change your cozy outfit!",
          older: "Customize your winter outfit & style!"
        }
      ]
    },
    {
      id: "trails",
      title: "Ice to Meet You!",
      name: "Ice to Meet You!",
      icon: "⛷️",
      reward: {
        key: "emote:frostcomet",
        name: "Frost Comet Emote",
        icon: "☄️",
        desc: "A spinning cosmic snow-star flip!"
      },
      items: [
        {
          id: "first_ski",
          title: "Ski You Later!",
          icon: "🎿",
          young: "Go skiing in town!",
          older: "Glide through town on winter skis!"
        },
        {
          id: "first_board",
          title: "Board to Be Wild",
          icon: "🏂",
          young: "Ride a snowboard!",
          older: "Carve the snow trails on a snowboard!"
        },
        {
          id: "stunt_ramp",
          title: "Sled-endary Air!",
          icon: "🚀",
          young: "Jump off a ramp!",
          older: "Launch high off a village stunt ramp!"
        },
        {
          id: "creek_jump",
          title: "Creek Leaper",
          icon: "🌊",
          young: "Jump over the icy creek!",
          older: "Soar cleanly across the frozen creek!"
        }
      ]
    },
    {
      id: "northpole",
      title: "Sleigh My Name!",
      name: "Sleigh My Name!",
      icon: "🛷",
      reward: {
        key: "yard:gold_snowglobe",
        name: "Golden Snowglobe",
        icon: "🔮",
        desc: "Giant swirling golden holiday lawn snowglobe!"
      },
      items: [
        {
          id: "santa_gift",
          title: "Special De-sleigh-very!",
          icon: "🎁",
          young: "Get a gift from Santa!",
          older: "Catch a falling gift from Santa's sleigh!"
        },
        {
          id: "pet_rudolph",
          title: "Rudolph's Bestie",
          icon: "🦌",
          young: "Say hi to Mini Rudolph!",
          older: "Visit shiny-nosed Mini Rudolph!"
        },
        {
          id: "yard_deco",
          title: "Home Sweet Snow-me",
          icon: "🏡",
          young: "Put something in your yard!",
          older: "Decorate a spot on your front porch or lawn!"
        },
        {
          id: "save_jingle",
          title: "Jingle Bell Rocker",
          icon: "🔔",
          young: "Make a porch song!",
          older: "Compose & save your own porch jingle!"
        }
      ]
    },
    {
      id: "games",
      title: "Freeze the Day!",
      name: "Freeze the Day!",
      icon: "⛄",
      reward: {
        key: "jacket:aurora_cape",
        name: "Northern Lights Cape",
        icon: "🧣",
        desc: "Iridescent aurora-woven winter cloak!"
      },
      items: [
        {
          id: "snowball_master",
          title: "Snowball Master",
          icon: "❄️",
          young: "Win a snowball fight!",
          older: "Win Snowball Fight with a sharp throwing streak!"
        },
        {
          id: "cocoa_pro",
          title: "Cocoa Connoisseur",
          icon: "☕",
          young: "Serve hot cocoa!",
          older: "Finish a bustling Hot Cocoa Stand shift!"
        },
        {
          id: "fishing_bonus",
          title: "Reel Genius",
          icon: "🐟",
          young: "Catch a bonus fish or treasure!",
          older: "Reel in a Golden Trout or Sunken Treasure!"
        },
        {
          id: "snowman_art",
          title: "Frosty Architect",
          icon: "☃️",
          young: "Build a snowman!",
          older: "Build & decorate a custom snowman!"
        }
      ]
    },
    {
      id: "scholar",
      title: "You're Snow Smart!",
      name: "You're Snow Smart!",
      icon: "🌟",
      reward: {
        key: "pack:galaxy_pack",
        name: "Galaxy Jetpack",
        icon: "🚀",
        desc: "Crystalline cosmic starlight jetpack!"
      },
      items: [
        {
          id: "ans_10",
          title: "Warm-Up Wizard",
          icon: "✨",
          target: 10,
          young: "Answer 10 questions!",
          older: "Answer 10 learning questions correctly!"
        },
        {
          id: "streak_10",
          title: "Hot Streak Hero",
          icon: "🔥",
          target: 5,
          young: "Get 5 in a row right!",
          older: "Nail a 5+ question hot streak!"
        },
        {
          id: "refresher_hero",
          title: "Snow Stopping You!",
          icon: "🏅",
          young: "Finish a quick skill peek!",
          older: "Complete a Refresher Lesson or earn max stars!"
        },
        {
          id: "top_stars_3",
          title: "Blizzard Honor Roll",
          icon: "🏆",
          target: 3,
          young: "Get top stars 3 times!",
          older: "Earn top stars across 3 mini-games!"
        }
      ]
    }
  ];

  const LIST = [];
  const REWARDS = [];
  const BY_ID = Object.create(null);
  const GROUP_BY_ID = Object.create(null);

  GROUPS.forEach((grp) => {
    grp.secretReward = grp.reward;
    GROUP_BY_ID[grp.id] = grp;
    if (grp.reward) {
      grp.reward.group = grp.id;
      REWARDS.push(grp.reward);
    }
    grp.items.forEach((item) => {
      item.name = item.title;
      item.group = grp.id;
      item.groupTitle = grp.title;
      item.groupIcon = grp.icon;
      item.target = item.target || 1;
      LIST.push(item);
      BY_ID[item.id] = item;
    });
  });

  /* With Santa visits switched off (teacher settings) a mail plane drops supply packages: the goal for opening one, and
     its group's name, then speak of the post. Same goal, same reward. */
  function wordsWithoutSanta(o, words) {
    Object.keys(words).forEach((k) => {
      const usual = o[k];
      Object.defineProperty(o, k, { enumerable: true, configurable: true, get: () => (SD.save && SD.save.settings && SD.save.settings.santaVisits === false ? words[k] : usual) });
    });
  }
  wordsWithoutSanta(BY_ID.santa_gift, { title: "Special Delivery!", name: "Special Delivery!", icon: "📦", young: "Open a supply package!", older: "Open a supply package from the mail plane!" });
  const POST_GROUP = "Winter Post!";
  GROUPS.forEach((grp) => { if (grp.id === "northpole") { wordsWithoutSanta(grp, { title: POST_GROUP, name: POST_GROUP, icon: "✉️" }); grp.items.forEach((it) => wordsWithoutSanta(it, { groupTitle: POST_GROUP, groupIcon: "✉️" })); } });

  /* ---------- Per-session tracking helpers ---------- */
  const streakByPlayer = Object.create(null);
  const lookSnap = Object.create(null);
  let lastVoiceAt = 0;

  function activePlayer(p) {
    return p || (SD.save && SD.save.player) || null;
  }

  function ensurePlayerState(p) {
    if (!p) return null;
    if (!Array.isArray(p.achievements)) p.achievements = [];
    if (!Array.isArray(p.unseenGoals)) {
      p.unseenGoals = [];
    }
    if (!Array.isArray(p.owned)) p.owned = [];
    return p;
  }

  function getStreak(p) {
    if (!p || !p.id) return { cur: 0, best: 0 };
    return streakByPlayer[p.id] || (streakByPlayer[p.id] = { cur: 0, best: 0 });
  }

  function totalCorrectAnswers(p) {
    if (!p || !p.stats || !p.stats.skills) return 0;
    let sum = 0;
    const sk = p.stats.skills;
    const keys = Object.keys(sk);
    for (let i = 0; i < keys.length; i++) {
      const a = sk[keys[i]];
      if (Array.isArray(a)) sum += Math.max(0, Number(a[0]) || 0);
    }
    return sum;
  }

  function totalTopStars(p) {
    if (!p || !Array.isArray(p.pendingSync)) return 0;
    let cnt = 0;
    for (let i = 0; i < p.pendingSync.length; i++) {
      const s = p.pendingSync[i];
      if (!s || s.type !== "session" || s.quit) continue;
      const st = Number(s.stars) || 0;
      const mx = Number(s.maxStars) || 0;
      if (st > 0 && mx > 0 && st >= mx) cnt++;
    }
    return cnt;
  }

  function refreshBadgeDOM(p) {
    const n = unseenCount(p);
    if (SD.UI && typeof SD.UI.updateGoalsBadge === "function") {
      try { SD.UI.updateGoalsBadge(p); return; } catch (e) {}
    }
    const badge = typeof document !== "undefined" && document.getElementById("goalsBadge");
    if (badge) {
      badge.hidden = n <= 0;
      badge.textContent = n > 9 ? "9+" : n > 0 ? String(n) : "";
    }
  }

  function celebrateUnlock(ach, groupReward) {
    const title = ach ? ach.title : "Goal";
    const end = /[!?.]$/.test(title) ? "" : "!";
    const msg = groupReward
      ? `🏆 Goal & Secret Reward! ${groupReward.icon} ${groupReward.name} unlocked!`
      : `🏆 Goal Unlocked: ${ach.icon} ${title}${end}`;
    if (SD.UI && typeof SD.UI.toast === "function") {
      try { SD.UI.toast(msg); } catch (e) {}
    }
    if (SD.A && SD.A.sfx) {
      try {
        if (groupReward && typeof SD.A.sfx.goldenFlake === "function") SD.A.sfx.goldenFlake();
        else if (typeof SD.A.sfx.chime === "function") SD.A.sfx.chime();
        else if (typeof SD.A.sfx.sparkle === "function") SD.A.sfx.sparkle();
      } catch (e) {}
    }
    const now = Date.now();
    if (now - lastVoiceAt > 2000 && SD.A && typeof SD.A.playVoiceClip === "function") {
      lastVoiceAt = now;
      try {
        SD.A.playVoiceClip("narrator:ach_unlock", "narrator", "Awesome job! You unlocked a brand new goal reward!");
      } catch (e) {}
    }
  }

  /* ---------- Public API ---------- */
  function isUnlocked(achId, p) {
    const pl = activePlayer(p);
    return !!(pl && Array.isArray(pl.achievements) && pl.achievements.indexOf(achId) >= 0);
  }

  function unseenIds(p) {
    const pl = activePlayer(p);
    return pl && Array.isArray(pl.unseenGoals) ? pl.unseenGoals.slice() : [];
  }

  function isUnseen(achId, p) {
    return unseenIds(p).indexOf(achId) >= 0;
  }

  function unseenCount(p) {
    const pl = activePlayer(p);
    if (!pl) return 0;
    if (Array.isArray(pl.unseenGoals)) return pl.unseenGoals.length;
    return Math.max(0, Math.floor(+pl.unseenGoals || 0));
  }

  function markSeen(p) {
    const pl = activePlayer(p);
    if (!pl) return;
    pl.unseenGoals = [];
    if (SD.save && typeof SD.save.persist === "function") SD.save.persist();
    refreshBadgeDOM(pl);
  }

  function goalText(ach, grade) {
    const item = typeof ach === "string" ? BY_ID[ach] : ach;
    if (!item) return "";
    const pl = activePlayer(null);
    const g = Math.round(+(grade != null ? grade : (pl && pl.grade) || 3)) || 3;
    return g <= 2 ? (item.young || item.older || "") : (item.older || item.young || "");
  }

  function groupProgress(groupId, p) {
    const pl = activePlayer(p);
    const grp = GROUP_BY_ID[groupId];
    if (!grp) return { groupId, total: 0, unlocked: 0, done: false, rewardUnlocked: false, reward: null };
    const total = grp.items.length;
    let unlocked = 0;
    for (let i = 0; i < total; i++) {
      if (isUnlocked(grp.items[i].id, pl)) unlocked++;
    }
    const done = total > 0 && unlocked >= total;
    const rewardKey = grp.reward && grp.reward.key;
    const rewardUnlocked = !!(rewardKey && pl && Array.isArray(pl.owned) && pl.owned.indexOf(rewardKey) >= 0);
    return {
      groupId: grp.id,
      total,
      unlocked,
      done,
      rewardUnlocked,
      reward: grp.reward || null
    };
  }

  function progress(ach, p) {
    const item = typeof ach === "string" ? BY_ID[ach] : ach;
    const pl = activePlayer(p);
    if (!item) return { cur: 0, target: 1 };
    const target = item.target || 1;
    if (isUnlocked(item.id, pl)) return { cur: target, target };
    if (!pl) return { cur: 0, target };
    if (item.id === "ans_10") return { cur: Math.min(target, totalCorrectAnswers(pl)), target };
    if (item.id === "streak_10") return { cur: Math.min(target, getStreak(pl).best), target };
    if (item.id === "top_stars_3") return { cur: Math.min(target, totalTopStars(pl)), target };
    return { cur: 0, target };
  }

  function grantGroupRewardIfComplete(grp, pl) {
    if (!grp || !pl || !grp.reward || !grp.reward.key) return null;
    for (let i = 0; i < grp.items.length; i++) {
      if (pl.achievements.indexOf(grp.items[i].id) < 0) return null;
    }
    if (pl.owned.indexOf(grp.reward.key) >= 0) return null;
    pl.owned.push(grp.reward.key);
    if (grp.reward.key === "emote:frostcomet" && SD.Town && typeof SD.Town.refreshEmotes === "function") {
      try { SD.Town.refreshEmotes(pl); } catch (e) {}
    }
    return grp.reward;
  }

  function unlock(achId, opts) {
    const ach = BY_ID[achId];
    const pl = ensurePlayerState(activePlayer(opts && opts.player));
    if (!ach || !pl) return false;
    const grp = GROUP_BY_ID[ach.group];
    if (pl.achievements.indexOf(achId) >= 0) {
      const healed = grantGroupRewardIfComplete(grp, pl);
      if (healed) {
        if (SD.save && typeof SD.save.persist === "function") SD.save.persist();
        refreshBadgeDOM(pl);
      }
      return false;
    }
    pl.achievements.push(achId);
    if (pl.unseenGoals.indexOf(achId) < 0) pl.unseenGoals.push(achId);
    const rewardUnlocked = grantGroupRewardIfComplete(grp, pl);
    if (SD.save && typeof SD.save.persist === "function") SD.save.persist();
    refreshBadgeDOM(pl);
    if (!(opts && opts.quiet)) celebrateUnlock(ach, rewardUnlocked);
    return true;
  }

  function track(event, data) {
    const pl = activePlayer(data && data.player);
    if (!pl) return false;
    data = data || {};
    const ev = String(event || "").toLowerCase();

    if (ev === "coin" || ev === "coins") {
      if ((data.amount == null || data.amount > 0) && (pl.coins > 0 || (data.amount || 0) > 0)) {
        return unlock("first_coin", { player: pl });
      }
      return false;
    }
    if (ev === "emote") {
      return unlock("first_emote", { player: pl });
    }
    if (ev === "pet") {
      const a = unlock("pet_animal", { player: pl });
      const b = data.species === "reindeer" ? unlock("pet_rudolph", { player: pl }) : false;
      return a || b;
    }
    if (ev === "pet_rudolph" || ev === "rudolph") {
      const a = unlock("pet_animal", { player: pl });
      const b = unlock("pet_rudolph", { player: pl });
      return a || b;
    }
    if (ev === "outfit" || ev === "custom_outfit" || ev === "closet_save" || ev === "look") {
      return unlock("custom_outfit", { player: pl });
    }
    if (ev === "ride") {
      if (data.id === "skis") return unlock("first_ski", { player: pl });
      if (data.id === "snowboard") return unlock("first_board", { player: pl });
      return false;
    }
    if (ev === "ski" || ev === "first_ski") return unlock("first_ski", { player: pl });
    if (ev === "snowboard" || ev === "first_board") return unlock("first_board", { player: pl });
    if (ev === "ramp" || ev === "stunt_ramp") return unlock("stunt_ramp", { player: pl });
    if (ev === "creek_jump" || ev === "creek") return unlock("creek_jump", { player: pl });
    if (ev === "santa_gift" || ev === "gift") return unlock("santa_gift", { player: pl });
    if (ev === "yard_deco" || ev === "porch_deco" || ev === "yard") return unlock("yard_deco", { player: pl });
    if (ev === "save_jingle" || ev === "jingle") return unlock("save_jingle", { player: pl });
    if (ev === "snowball_win" || ev === "snowball_master") {
      if (data.won || (data.hits || 0) >= 5 || (data.streak || 0) >= 3 || (data.bestStreak || 0) >= 3) {
        return unlock("snowball_master", { player: pl });
      }
      return false;
    }
    if (ev === "cocoa_pro") return unlock("cocoa_pro", { player: pl });
    if (ev === "fishing_bonus") return unlock("fishing_bonus", { player: pl });
    if (ev === "snowman_art") return unlock("snowman_art", { player: pl });
    if (ev === "refresher") {
      if (data.passed !== false) return unlock("refresher_hero", { player: pl });
      return false;
    }
    if (ev === "answer") {
      const st = getStreak(pl);
      if (data.correct) {
        st.cur++;
        if (st.cur > st.best) st.best = st.cur;
      } else {
        st.cur = 0;
      }
      let any = false;
      if (st.best >= 5 || (data.streak || 0) >= 5) {
        if (unlock("streak_10", { player: pl })) any = true;
      }
      if (totalCorrectAnswers(pl) >= 10) {
        if (unlock("ans_10", { player: pl })) any = true;
      }
      return any;
    }
    if (ev === "game_finish") {
      let any = false;
      const gid = data.gameId || data.id || "";
      const stars = Number(data.stars) || 0;
      const maxStars = Number(data.maxStars) || 0;
      const perfect = !!(data.perfect || (stars > 0 && maxStars > 0 && stars >= maxStars));
      const lines = data.stats && Array.isArray(data.stats.lines) ? data.stats.lines : [];

      if (gid === "snowball") {
        if (perfect || data.won || (data.bestStreak || 0) >= 3 || (data.score || 0) >= 5 || (stars >= Math.max(2, maxStars - 1) && (data.right || 0) >= 3)) {
          if (unlock("snowball_master", { player: pl })) any = true;
        }
      } else if (gid === "cocoa") {
        if (unlock("cocoa_pro", { player: pl })) any = true;
      } else if (gid === "fishing") {
        const bonusHit = !!(data.goldCaught || data.treasureCaught || data.bonus ||
          lines.some((l) => /golden trout|sunken treasure|arctic char/i.test(String(l))));
        if (bonusHit && unlock("fishing_bonus", { player: pl })) any = true;
      } else if (gid === "snowman") {
        if (unlock("snowman_art", { player: pl })) any = true;
      }
      if (perfect) {
        if (unlock("refresher_hero", { player: pl })) any = true;
        if (totalTopStars(pl) >= 3 && unlock("top_stars_3", { player: pl })) any = true;
      }
      return any;
    }
    return false;
  }

  /* ---------- Passive SD.save Hooks (zero-edit integration with ui.js / studio.js) ---------- */
  function installSaveHooks() {
    const S = SD.save;
    if (!S || S._achHooked) return;
    S._achHooked = true;

    if (typeof S.setYardSpot === "function") {
      const orig = S.setYardSpot;
      S.setYardSpot = function (slotId, itemId) {
        const res = orig.apply(this, arguments);
        if (itemId && itemId !== "none") {
          try { track("yard_deco", { slotId, itemId }); } catch (e) {}
        }
        return res;
      };
    }

    if (typeof S.setPorch === "function") {
      const orig = S.setPorch;
      S.setPorch = function (fields) {
        const res = orig.apply(this, arguments);
        if (fields && typeof fields === "object") {
          if (fields.jingle != null) {
            try { track("save_jingle"); } catch (e) {}
          }
          const decoKeys = ["door", "wreath", "lights", "icicles", "lantern", "mat", "mailbox", "yardProp", "spots"];
          for (let i = 0; i < decoKeys.length; i++) {
            const v = fields[decoKeys[i]];
            if (v !== undefined && v !== "none" && v !== "classic") {
              try { track("yard_deco"); } catch (e) {}
              break;
            }
          }
        }
        return res;
      };
    }

    if (typeof S.equipItem === "function") {
      const orig = S.equipItem;
      S.equipItem = function (slot, id) {
        const res = orig.apply(this, arguments);
        const mode = SD.App && SD.App.mode;
        if ((mode === "closet" || mode === "lodge") && slot && id && id !== "none") {
          try { track("custom_outfit"); } catch (e) {}
        }
        return res;
      };
    }

    if (typeof S.persist === "function") {
      const orig = S.persist;
      let inPersist = false;
      S.persist = function () {
        const res = orig.apply(this, arguments);
        if (inPersist) return res;
        const pl = S.player;
        if (!pl || !pl.id || !pl.look) return res;
        const snap = JSON.stringify(pl.look);
        const prev = lookSnap[pl.id];
        lookSnap[pl.id] = snap;
        const mode = SD.App && SD.App.mode;
        if (prev && prev !== snap && (mode === "closet" || mode === "lodge")) {
          inPersist = true;
          try { track("custom_outfit", { player: pl }); } catch (e) {}
          inPersist = false;
        }
        return res;
      };
    }
  }

  installSaveHooks();

  SD.Ach = {
    GROUPS,
    LIST,
    REWARDS,
    track,
    unlock,
    isUnlocked,
    isUnseen,
    unseenIds,
    unseenCount,
    markSeen,
    groupProgress,
    progress,
    goalText
  };
})(window.SD);
