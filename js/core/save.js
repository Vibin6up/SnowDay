/* Snow Day core: saved players and teacher settings (localStorage, this browser only).
   Change the shape of saved data only here, and keep normPlayer() able to read older saves. */
(function (SD) {
  "use strict";
  const U = SD.U, KEY = "snowDay.v1";
  const DEFAULT_SETTINGS = {
    skills: {},          // skillId -> false when the teacher turns it off (missing = on)
    qCount: 5,           // questions in each question break
    fightRound: 120,     // snowball fight: seconds in the first round
    readAloud: true, sound: true, speechRate: 1,
    quality: "auto"      // "auto" | "low" | "high"
  };
  const S = { players: [], settings: Object.assign({}, DEFAULT_SETTINGS), canSave: true, player: null };

  function normPlayer(p) {
    p = p || {};
    const stats = p.stats || {};
    return {
      id: p.id || U.uid(), name: String(p.name || "Player").slice(0, 14), v: 1,
      look: SD.Kid.normLook(p.look),
      coins: Math.max(0, Math.floor(+p.coins || 0)),
      owned: Array.isArray(p.owned) ? p.owned.slice() : [],     // shop item ids (shop comes later)
      equip: Object.assign({}, p.equip || {}),                    // slot -> item id
      stats: { plays: Object.assign({}, stats.plays || {}), best: Object.assign({}, stats.best || {}), skills: Object.assign({}, stats.skills || {}) },
      created: p.created || Date.now()
    };
  }
  S.normPlayer = normPlayer;

  S.load = function () {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.players)) { S.players = d.players.map(normPlayer); S.settings = Object.assign({}, DEFAULT_SETTINGS, d.settings || {}); }
      }
      localStorage.setItem(KEY + ".test", "1"); localStorage.removeItem(KEY + ".test");
    } catch (e) { S.canSave = false; }
  };
  S.persist = function () { try { localStorage.setItem(KEY, JSON.stringify({ players: S.players, settings: S.settings })); } catch (e) { S.canSave = false; } };
  S.exportJSON = () => JSON.stringify({ players: S.players, settings: S.settings }, null, 2);
  S.importJSON = function (text) {
    const d = JSON.parse(text);
    if (!d || !Array.isArray(d.players)) throw new Error("Not a Snow Day backup");
    S.players = d.players.map(normPlayer); S.settings = Object.assign({}, DEFAULT_SETTINGS, d.settings || {}); S.persist();
  };

  /** Give the current player coins (negative to spend). Returns the new total. */
  S.addCoins = function (n) { const p = S.player; if (!p) return 0; p.coins = Math.max(0, p.coins + Math.round(n)); S.persist(); return p.coins; };
  /** Called by SD.Q.record. */
  S.recordAnswer = function (skill, right) {
    const p = S.player; if (!p || !skill) return;
    const a = p.stats.skills[skill] || [0, 0]; a[1]++; if (right) a[0]++; p.stats.skills[skill] = a; S.persist();
  };
  /** Called when a game ends. score is whatever the game counts (hits, fish, cups...). */
  S.recordGame = function (gameId, score) {
    const p = S.player; if (!p) return;
    p.stats.plays[gameId] = (p.stats.plays[gameId] || 0) + 1;
    if (score != null && score > (p.stats.best[gameId] || 0)) p.stats.best[gameId] = score;
    S.persist();
  };

  SD.save = S;
})(window.SD);
