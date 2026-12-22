/* Snow Day core: grade-scaled currency & money formatting (small coins, big coins, dollars & cents).
   Internal canonical unit is base coins (30 Skates, 80 Skis, 160 Snowboard, 400 Snowmobile, 15 Squall Warm-Up, 20 Golden Snowflake). */
(function (SD) {
  "use strict";

  const MODES = [
    ["auto", "Auto by grade"],
    ["small", "Small coins"],
    ["big", "Big coins"],
    ["dollars", "Dollars & cents"]
  ];
  const VALID_MODES = { small: true, big: true, dollars: true };

  function commas(intStr) {
    return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function resolveGrade(grade) {
    const raw = grade != null ? grade : (SD.save && SD.save.player && SD.save.player.grade);
    const g = Math.round(+raw);
    return g >= 1 && g <= 5 ? g : 3;
  }

  /**
   * Resolve active display mode: "small" | "big" | "dollars".
   * Respects settings.currencyMode when not "auto"; otherwise resolves by grade (1-2 small, 3 big, 4-5 dollars).
   */
  function mode(grade, settings) {
    const s = settings || (SD.save && SD.save.settings);
    const cfg = s && s.currencyMode;
    if (cfg && cfg !== "auto" && VALID_MODES[cfg]) return cfg;
    const g = resolveGrade(grade);
    return g <= 2 ? "small" : g === 3 ? "big" : "dollars";
  }

  function isMoney(grade, settings) {
    return mode(grade, settings) === "dollars";
  }

  /** Convert canonical base units to displayed numeric value (1x small, 10x big, 0.25x dollars). */
  function displayValue(baseUnits, grade, settings) {
    const m = mode(grade, settings);
    const n = Number(baseUnits) || 0;
    if (m === "small") return Math.round(n) || 0;
    if (m === "big") return Math.round(n * 10) || 0;
    return (Math.round(n * 25) / 100) || 0;
  }

  /** Compact formatted amount: "30", "300", "4,000", or "$7.50". */
  function format(baseUnits, grade, settings) {
    const m = mode(grade, settings);
    const val = displayValue(baseUnits, grade, settings);
    const neg = val < 0;
    if (m === "dollars") {
      const parts = Math.abs(val).toFixed(2).split(".");
      return (neg ? "-$" : "$") + commas(parts[0]) + "." + parts[1];
    }
    return (neg ? "-" : "") + commas(String(Math.abs(val)));
  }

  /** Full formatted amount with unit word for coin modes: "30 coins", "1 coin", "300 coins", or "$7.50". */
  function formatFull(baseUnits, grade, settings) {
    const m = mode(grade, settings);
    if (m === "dollars") return format(baseUnits, grade, settings);
    const val = displayValue(baseUnits, grade, settings);
    return format(baseUnits, grade, settings) + (Math.abs(val) === 1 ? " coin" : " coins");
  }

  /** Signed change string: "+15", "+150", "+$3.75", "-$7.50". */
  function formatDelta(baseUnits, grade, settings) {
    const n = Number(baseUnits) || 0;
    const s = format(n, grade, settings);
    return n >= 0 ? "+" + s : s;
  }

  /** Natural read-aloud string: "30 coins", "7 dollars and 50 cents", "75 cents", "20 dollars". */
  function say(baseUnits, grade, settings) {
    const m = mode(grade, settings);
    const val = displayValue(baseUnits, grade, settings);
    const neg = val < 0;
    if (m !== "dollars") {
      const abs = Math.abs(val);
      return (neg ? "minus " : "") + abs + (abs === 1 ? " coin" : " coins");
    }
    const totalCents = Math.round(Math.abs(val) * 100);
    const d = Math.floor(totalCents / 100);
    const c = totalCents % 100;
    let out;
    if (totalCents === 0) out = "0 dollars";
    else if (d === 0) out = c + (c === 1 ? " cent" : " cents");
    else if (c === 0) out = d + (d === 1 ? " dollar" : " dollars");
    else out = d + (d === 1 ? " dollar" : " dollars") + " and " + c + (c === 1 ? " cent" : " cents");
    return (neg ? "minus " : "") + out;
  }

  /** Checkout math string: "$12.50 - $7.50 = $5.00 left" or "50 - 30 = 20 coins left". */
  function checkoutText(haveBase, costBase, grade, settings) {
    const have = Math.max(0, Number(haveBase) || 0);
    const cost = Math.max(0, Number(costBase) || 0);
    if (have >= cost) {
      return format(have, grade, settings) + " - " + format(cost, grade, settings) + " = " + formatFull(have - cost, grade, settings) + " left";
    }
    return "Need " + formatFull(cost - have, grade, settings) + " more";
  }

  SD.Currency = {
    MODES,
    mode,
    isMoney,
    displayValue,
    format,
    formatFull,
    formatDelta,
    say,
    checkoutText
  };
})(window.SD);
