/* Snow Day core: Chromebook dynamic quality governor (SD.PerfGov).
   Pure math ring-buffer controller with zero DOM/Three.js dependencies and zero per-frame allocations. */
(function (root) {
  "use strict";
  const SD = root.SD = root.SD || {};

  const TIERS = Object.freeze(["low", "mid", "high", "ultra"]);
  const TIER_INDEX = Object.freeze({ low: 0, mid: 1, high: 2, ultra: 3 });

  const BUDGETS = Object.freeze({
    low: Object.freeze({ tier: "low", pixelRatioCap: 0.8, crowdMaxLod: 0, particleScale: 0.3, shadows: false, auroraEnabled: false, sparkleK: 0, animEvery: 2 }),
    mid: Object.freeze({ tier: "mid", pixelRatioCap: 1.15, crowdMaxLod: 1, particleScale: 0.6, shadows: false, auroraEnabled: true, sparkleK: 0.5, animEvery: 1 }),
    high: Object.freeze({ tier: "high", pixelRatioCap: 1.5, crowdMaxLod: 2, particleScale: 0.85, shadows: true, auroraEnabled: true, sparkleK: 0.8, animEvery: 1 }),
    ultra: Object.freeze({ tier: "ultra", pixelRatioCap: 2, crowdMaxLod: 3, particleScale: 1, shadows: true, auroraEnabled: true, sparkleK: 1, animEvery: 1 })
  });
  const PROFILES = Object.freeze([BUDGETS.low, BUDGETS.mid, BUDGETS.high, BUDGETS.ultra]);

  function optNum(opts, key, fallback) {
    const v = opts && opts[key];
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  }

  function validTier(tier) {
    return typeof tier === "string" && Object.prototype.hasOwnProperty.call(TIER_INDEX, tier);
  }

  function create(opts) {
    const cap = Math.max(8, Math.min(360, Math.floor(optNum(opts, "windowSize", 90))));
    const minSamples = Math.max(1, Math.min(cap, Math.floor(optNum(opts, "minSamples", Math.min(30, cap)))));
    const maxSampleMs = Math.max(1, optNum(opts, "maxSampleMs", 500));

    const downMedianMs = optNum(opts, "downMedianMs", 34);
    const downP90Ms = optNum(opts, "downP90Ms", 45);
    const downHoldMs = Math.max(0, optNum(opts, "downHoldMs", 1500));
    const downCooldownMs = Math.max(0, optNum(opts, "downCooldownMs", 2000));

    const upMedianMs = optNum(opts, "upMedianMs", 20);
    const upP90Ms = optNum(opts, "upP90Ms", 26);
    const upHoldMs = Math.max(0, optNum(opts, "upHoldMs", 12000));
    const upCooldownMs = Math.max(0, optNum(opts, "upCooldownMs", 12000));
    const maxUpRecoveries = Math.max(0, Math.floor(optNum(opts, "maxUpRecoveries", 2)));

    const warnMedianMs = optNum(opts, "warnMedianMs", 83);
    const warnHoldMs = Math.max(0, optNum(opts, "warnHoldMs", 6000));
    const warnStartupGraceMs = Math.max(0, optNum(opts, "warnStartupGraceMs", 4000));
    const warnCooldownMs = Math.max(0, optNum(opts, "warnCooldownMs", 30000));

    const defaultTier = opts && validTier(opts.initialTier) ? opts.initialTier : "mid";

    // Fixed ring buffer and scratch buffer for zero-allocation percentile calculation.
    const ring = new Float64Array(cap);
    const scratch = new Float64Array(cap);

    // Single reusable output descriptors (mutated in place, never re-allocated).
    const budget = {
      tier: "mid",
      pixelRatioCap: 1.15,
      crowdMaxLod: 1,
      particleScale: 0.6,
      shadows: false,
      auroraEnabled: true,
      sparkleK: 0.5,
      animEvery: 1
    };
    const stats = {
      count: 0,
      median: 0,
      p90: 0,
      tier: "mid",
      locked: null,
      upRecoveries: 0,
      filteredSpikes: 0,
      samples: 0,
      lastMs: 0,
      clockMs: 0
    };

    let head = 0;
    let count = 0;
    let tierIdx = TIER_INDEX[defaultTier];
    let lockedTier = null;
    let median = 0;
    let p90 = 0;
    let upRecoveries = 0;
    let filteredSpikes = 0;
    let totalSamples = 0;
    let lastMs = 0;
    let clockMs = 0;
    let firstValidNowMs = -1;
    let lastSampleNowMs = -1;
    let badSinceMs = -1;
    let goodSinceMs = -1;
    let lastStepMs = -Infinity;
    let warnSlowSinceMs = -1;
    let lastWarnMs = -Infinity;

    function clearWindow() {
      head = 0;
      count = 0;
      median = 0;
      p90 = 0;
    }

    function applyTier(idx) {
      const p = PROFILES[idx];
      tierIdx = idx;
      budget.tier = p.tier;
      budget.pixelRatioCap = p.pixelRatioCap;
      budget.crowdMaxLod = p.crowdMaxLod;
      budget.particleScale = p.particleScale;
      budget.shadows = p.shadows;
      budget.auroraEnabled = p.auroraEnabled;
      budget.sparkleK = p.sparkleK;
      budget.animEvery = p.animEvery;
      stats.tier = p.tier;
    }

    function syncStats() {
      stats.count = count;
      stats.median = median;
      stats.p90 = p90;
      stats.tier = budget.tier;
      stats.locked = lockedTier;
      stats.upRecoveries = upRecoveries;
      stats.filteredSpikes = filteredSpikes;
      stats.samples = totalSamples;
      stats.lastMs = lastMs;
      stats.clockMs = clockMs;
    }

    function computePercentiles() {
      const n = count;
      if (n === 0) {
        median = 0;
        p90 = 0;
        return;
      }
      for (let i = 0; i < n; i++) scratch[i] = ring[i];
      // In-place insertion sort on typed scratch buffer: zero allocation, fast for small N.
      for (let i = 1; i < n; i++) {
        const v = scratch[i];
        let j = i - 1;
        while (j >= 0 && scratch[j] > v) {
          scratch[j + 1] = scratch[j];
          j--;
        }
        scratch[j + 1] = v;
      }
      const mid = n >> 1;
      median = (n & 1) === 1 ? scratch[mid] : (scratch[mid - 1] + scratch[mid]) * 0.5;
      const p90Idx = Math.min(n - 1, Math.max(0, Math.ceil(n * 0.9) - 1));
      p90 = scratch[p90Idx];
    }

    function sample(ms, nowMs) {
      const hasNow = typeof nowMs === "number" && Number.isFinite(nowMs) && nowMs >= 0;

      // Ignore GC / tab-hide spikes (> maxSampleMs), non-positive, and non-finite samples.
      if (typeof ms !== "number" || !(ms > 0 && ms <= maxSampleMs)) {
        filteredSpikes++;
        if (typeof ms === "number" && ms > maxSampleMs) {
          goodSinceMs = -1;
          warnSlowSinceMs = -1;
        }
        if (hasNow && nowMs > clockMs) {
          clockMs = nowMs;
        }
        syncStats();
        return budget;
      }

      if (hasNow) {
        clockMs = (firstValidNowMs >= 0 && nowMs < clockMs) ? clockMs : nowMs;
        if (firstValidNowMs < 0) firstValidNowMs = clockMs;
      } else {
        if (firstValidNowMs < 0) firstValidNowMs = 0;
        clockMs += ms;
      }

      const now = clockMs;
      lastSampleNowMs = now;
      lastMs = ms;
      totalSamples++;

      ring[head] = ms;
      head++;
      if (head >= cap) head = 0;
      if (count < cap) count++;

      computePercentiles();

      if (lockedTier === null && count >= minSamples) {
        const isBad = median >= downMedianMs || p90 >= downP90Ms;
        const isGood = median <= upMedianMs && p90 <= upP90Ms;

        if (isBad) {
          goodSinceMs = -1;
          if (badSinceMs < 0) badSinceMs = now;
          else if (
            tierIdx > 0 &&
            (now - badSinceMs) >= downHoldMs &&
            (now - lastStepMs) >= downCooldownMs
          ) {
            applyTier(tierIdx - 1);
            clearWindow();
            lastStepMs = now;
            badSinceMs = -1;
            goodSinceMs = -1;
          }
        } else if (isGood) {
          badSinceMs = -1;
          if (goodSinceMs < 0) goodSinceMs = now;
          else if (
            tierIdx < PROFILES.length - 1 &&
            upRecoveries < maxUpRecoveries &&
            (now - goodSinceMs) >= upHoldMs &&
            (now - lastStepMs) >= upCooldownMs
          ) {
            applyTier(tierIdx + 1);
            clearWindow();
            upRecoveries++;
            lastStepMs = now;
            goodSinceMs = -1;
            badSinceMs = -1;
          }
        } else {
          // Deadband: hold current tier and clear continuous streak timers.
          badSinceMs = -1;
          goodSinceMs = -1;
        }

        if (tierIdx === 0 && count >= minSamples && median >= warnMedianMs) {
          if (warnSlowSinceMs < 0) warnSlowSinceMs = now;
        } else {
          warnSlowSinceMs = -1;
        }
      } else {
        badSinceMs = -1;
        goodSinceMs = -1;
        warnSlowSinceMs = -1;
      }

      syncStats();
      return budget;
    }

    function setLocked(tier) {
      if (tier === null || tier === undefined || tier === false || tier === "" || tier === "auto") {
        lockedTier = null;
        badSinceMs = -1;
        goodSinceMs = -1;
        warnSlowSinceMs = -1;
        syncStats();
        return budget;
      }
      if (!validTier(tier)) return budget;
      lockedTier = tier;
      applyTier(TIER_INDEX[tier]);
      clearWindow();
      badSinceMs = -1;
      goodSinceMs = -1;
      warnSlowSinceMs = -1;
      syncStats();
      return budget;
    }

    function shouldWarnSlow(nowMs) {
      if (lockedTier !== null) return false;
      if (tierIdx !== 0 || count < minSamples || median < warnMedianMs) return false;
      if (warnSlowSinceMs < 0 || firstValidNowMs < 0 || lastSampleNowMs < 0) return false;
      const now = typeof nowMs === "number" && Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : clockMs;
      if (now < lastSampleNowMs || (now - lastSampleNowMs) > maxSampleMs) return false;
      if ((now - firstValidNowMs) < warnStartupGraceMs) return false;
      if ((now - warnSlowSinceMs) < warnHoldMs) return false;
      if (lastWarnMs !== -Infinity && (now - lastWarnMs) < warnCooldownMs) return false;
      lastWarnMs = now;
      return true;
    }

    function reset(resetOpts) {
      const nextTier = resetOpts && validTier(resetOpts.initialTier) ? resetOpts.initialTier : defaultTier;
      ring.fill(0);
      scratch.fill(0);
      head = 0;
      count = 0;
      lockedTier = null;
      median = 0;
      p90 = 0;
      upRecoveries = 0;
      filteredSpikes = 0;
      totalSamples = 0;
      lastMs = 0;
      clockMs = 0;
      firstValidNowMs = -1;
      lastSampleNowMs = -1;
      badSinceMs = -1;
      goodSinceMs = -1;
      lastStepMs = -Infinity;
      warnSlowSinceMs = -1;
      lastWarnMs = -Infinity;
      applyTier(TIER_INDEX[nextTier]);
      syncStats();
      return budget;
    }

    applyTier(tierIdx);
    syncStats();

    return {
      sample,
      getBudget: function () { return budget; },
      getTier: function () { return budget.tier; },
      getStats: function () { syncStats(); return stats; },
      setLocked,
      isLocked: function () { return lockedTier !== null; },
      getLocked: function () { return lockedTier; },
      shouldWarnSlow,
      reset
    };
  }

  const defaultGov = create();

  SD.PerfGov = {
    TIERS,
    BUDGETS,
    create,
    sample: defaultGov.sample,
    getBudget: defaultGov.getBudget,
    getTier: defaultGov.getTier,
    getStats: defaultGov.getStats,
    setLocked: defaultGov.setLocked,
    isLocked: defaultGov.isLocked,
    getLocked: defaultGov.getLocked,
    shouldWarnSlow: defaultGov.shouldWarnSlow,
    reset: defaultGov.reset
  };
})(typeof window !== "undefined" ? window : globalThis);
