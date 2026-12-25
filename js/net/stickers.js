/* Snow Day multiplayer porch visits & closed-set positive stickers.
   Strictly matches server whitelist (8 icons), zero free text/chat, zero public leaderboards,
   reduceMotion-safe, and >=44px touch targets. Classic script on window.SD. */
(function (SD) {
  "use strict";

  const MIN_TAP_PX = 44;

  const CATALOG = Object.freeze([
    Object.freeze({ id: "snowflake", label: "Snowflake", emoji: "❄️", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"/></svg>' }),
    Object.freeze({ id: "heart",     label: "Heart",     emoji: "❤️", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor"><path d="M12 21s-7-4.4-9.5-8.5C.6 9.3 2.5 5 6.5 5c2.1 0 3.7 1.1 5.5 3 1.8-1.9 3.4-3 5.5-3 4 0 5.9 4.3 4 7.5C19 16.6 12 21 12 21z"/></svg>' }),
    Object.freeze({ id: "star",      label: "Star",      emoji: "⭐", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>' }),
    Object.freeze({ id: "cocoa",     label: "Cocoa",     emoji: "☕", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h12v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9zM16 11h2a2 2 0 0 1 0 4h-2M8 5c0-1 1-1.5 1-2.5M12 5c0-1 1-1.5 1-2.5"/></svg>' }),
    Object.freeze({ id: "snowman",   label: "Snowman",   emoji: "⛄", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="3"/><circle cx="12" cy="16" r="5"/><path d="M8 10h8"/></svg>' }),
    Object.freeze({ id: "mitten",    label: "Mitten",    emoji: "🧤", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 13V8a5 5 0 0 1 10 0v5l2-1a2 2 0 0 1 1 3.5L17 19H7v-6zM7 19h10v2H7z"/></svg>' }),
    Object.freeze({ id: "bell",      label: "Bell",      emoji: "🔔", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 16v-5a6 6 0 1 0-12 0v5l-2 2h16l-2-2zM10 20a2 2 0 0 0 4 0"/></svg>' }),
    Object.freeze({ id: "sparkle",   label: "Sparkle",   emoji: "✨", svg: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>' }),
  ]);

  const ALLOWED = new Set(CATALOG.map((item) => item.id));
  const BY_ID = Object.create(null);
  for (let i = 0; i < CATALOG.length; i++) BY_ID[CATALOG[i].id] = CATALOG[i];

  let deps = {
    api: null,
    now: () => Date.now(),
  };

  let sentToday = Object.create(null);

  const S = SD.Stickers = {
    CATALOG,
    IDS: Object.freeze(CATALOG.map((item) => item.id)),
  };

  function getApi() {
    return deps.api || SD.Net || null;
  }

  function utcDay() {
    return new Date(deps.now()).toISOString().slice(0, 10);
  }

  function prefersReducedMotion() {
    if (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.reduceMotion === "1") {
      return true;
    }
    if (SD.save && SD.save.prefs && SD.save.prefs.reduceMotion) return true;
    try {
      return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) {
      return false;
    }
  }

  function postJson(path, bodyObj) {
    const api = getApi();
    if (!api) return Promise.reject({ code: "offline", status: 0, retry: 0 });
    const raw = JSON.stringify(bodyObj);
    if (typeof api.post === "function") return api.post(path, raw);
    return api.send("POST", path, raw);
  }

  S.configure = function (opts) {
    opts = opts || {};
    if ("api" in opts) deps.api = opts.api || null;
    if (typeof opts.now === "function") deps.now = opts.now;
    return S;
  };

  S.reset = function () {
    sentToday = Object.create(null);
    return S;
  };

  S.isAllowed = function (stickerId) {
    return typeof stickerId === "string" && ALLOWED.has(stickerId);
  };

  S.hasSentToday = function (houseId) {
    const key = String(houseId) + ":" + utcDay();
    return Boolean(sentToday[key]);
  };

  /** Sends strictly { sticker: <whitelisted id> } to POST /houses/{hid}/sticker. */
  S.send = async function (houseId, stickerId) {
    if (!S.isAllowed(stickerId)) {
      return {
        ok: false,
        status: 422,
        code: "invalid_sticker",
        message: "Pick one of the cheerful porch stickers.",
      };
    }
    if (houseId === null || houseId === undefined || houseId === "") {
      return {
        ok: false,
        status: 400,
        code: "missing_house",
        message: "Pick a neighbor's porch first.",
      };
    }
    const day = utcDay();
    const key = String(houseId) + ":" + day;
    if (sentToday[key]) {
      return {
        ok: false,
        status: 429,
        code: "sticker_limit",
        message: "You already left a sticker on this porch today.",
      };
    }
    try {
      // Strictly closed payload: zero free text, notes, or chat fields.
      const res = await postJson("/houses/" + encodeURIComponent(String(houseId)) + "/sticker", {
        sticker: stickerId,
      });
      sentToday[key] = stickerId;
      return {
        ok: true,
        status: 201,
        sticker: stickerId,
        utcDay: (res && res.utc_day) || day,
        message: "Sent a " + BY_ID[stickerId].label + " sticker!",
      };
    } catch (err) {
      const status = (err && typeof err.status === "number") ? err.status : 0;
      const code = (err && err.code) || "server_error";
      if (status === 429 || code === "sticker_limit") {
        sentToday[key] = sentToday[key] || "sent";
        return {
          ok: false,
          status: 429,
          code: "sticker_limit",
          message: "You already left a sticker on this porch today.",
        };
      }
      if (status === 422 && code === "own_house") {
        return {
          ok: false,
          status: 422,
          code: "own_house",
          message: "Leave stickers on a neighbor's porch!",
        };
      }
      if (status === 0 || code === "offline") {
        return {
          ok: false,
          status: 0,
          code: "offline",
          message: "Back online to leave a sticker on this porch.",
        };
      }
      return {
        ok: false,
        status,
        code,
        message: "Could not leave a sticker right now.",
      };
    }
  };

  /** Private summary for the viewer's own house only (never rendered for neighbors). */
  S.renderPrivateSummary = function (stickers) {
    const box = document.createElement("div");
    box.className = "sd-sticker-private-summary";
    box.setAttribute("aria-label", "Your private porch stickers");

    const title = document.createElement("p");
    title.className = "sd-sticker-private-title";
    const total = stickers && typeof stickers.total === "number" ? stickers.total : 0;
    title.textContent = "Your private porch stickers: " + total;
    box.appendChild(title);

    const row = document.createElement("div");
    row.className = "sd-sticker-private-row";
    const counts = (stickers && stickers.counts) || {};
    for (let i = 0; i < CATALOG.length; i++) {
      const item = CATALOG[i];
      const n = Number(counts[item.id] || 0);
      if (n <= 0) continue;
      const chip = document.createElement("span");
      chip.className = "sd-sticker-chip";
      chip.dataset.sticker = item.id;
      chip.textContent = item.emoji + " " + n;
      row.appendChild(chip);
    }
    box.appendChild(row);
    return box;
  };

  /** Renders the porch visit banner + 1-tap cheerful sticker picker (strictly closed icon set). */
  S.renderPorchVisit = function (container, house, opts) {
    opts = opts || {};
    const reduce = prefersReducedMotion();
    const readOnly = Boolean(opts.readOnly);
    const root = document.createElement("section");
    root.className = "sd-porch-visit";
    root.setAttribute("aria-label", "Porch visit");
    root.dataset.reduceMotion = reduce ? "1" : "0";
    if (!reduce) {
      root.className += " has-motion";
    }

    const banner = document.createElement("header");
    banner.className = "sd-porch-banner";
    const title = document.createElement("h2");
    title.className = "sd-porch-title";
    const lotNum = typeof house.lot === "number" ? (house.lot + 1) : null;
    title.textContent = house.is_mine
      ? "Welcome to your porch!"
      : (house.owner_name ? ("Visiting " + String(house.owner_name) + "'s porch") : (lotNum !== null ? ("Visiting Lot " + lotNum + "'s porch") : "Visiting a neighbor's porch"));
    banner.appendChild(title);

    if (typeof opts.onClose === "function") {
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "sd-porch-close";
      closeBtn.textContent = "Back to street";
      closeBtn.style.minWidth = MIN_TAP_PX + "px";
      closeBtn.style.minHeight = MIN_TAP_PX + "px";
      closeBtn.addEventListener("click", opts.onClose);
      banner.appendChild(closeBtn);
    }
    root.appendChild(banner);

    const statusLine = document.createElement("p");
    statusLine.className = "sd-sticker-status";
    statusLine.setAttribute("role", "status");
    statusLine.setAttribute("aria-live", "polite");

    if (house.is_mine) {
      statusLine.textContent = "Only you can see your porch sticker counts.";
      root.appendChild(statusLine);
      root.appendChild(S.renderPrivateSummary(house.stickers));
    } else {
      const alreadySent = S.hasSentToday(house.house_id);
      statusLine.textContent = readOnly
        ? "Back online to leave a sticker."
        : (alreadySent ? "You left a sticker on this porch today!" : "Tap one cheerful sticker to leave on this porch:");
      root.appendChild(statusLine);

      const grid = document.createElement("div");
      grid.className = "sd-sticker-grid";
      grid.setAttribute("role", "group");
      grid.setAttribute("aria-label", "Choose a porch sticker");

      const buttons = [];
      for (let i = 0; i < CATALOG.length; i++) {
        const item = CATALOG[i];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sd-sticker-btn";
        btn.dataset.sticker = item.id;
        btn.setAttribute("aria-label", "Leave " + item.label + " sticker");
        btn.style.minWidth = MIN_TAP_PX + "px";
        btn.style.minHeight = MIN_TAP_PX + "px";
        btn.textContent = item.emoji + " " + item.label;
        if (readOnly || alreadySent) {
          btn.disabled = true;
          btn.setAttribute("aria-disabled", "true");
        }
        btn.addEventListener("click", async function () {
          if (readOnly || btn.disabled) return;
          const result = await S.send(house.house_id, item.id);
          statusLine.textContent = result.message;
          if (result.ok || result.code === "sticker_limit") {
            for (let j = 0; j < buttons.length; j++) {
              buttons[j].disabled = true;
              buttons[j].setAttribute("aria-disabled", "true");
            }
          }
          if (typeof opts.onResult === "function") opts.onResult(result);
        });
        buttons.push(btn);
        grid.appendChild(btn);
      }
      root.appendChild(grid);
    }

    if (container) {
      container.innerHTML = "";
      container.appendChild(root);
    }
    return root;
  };

  /** Compact 8-icon positive preset tray for on-porch quick stickers (M-19: strict closed set, zero free text, >=44px). */
  S.renderStickerTray = function (container, house, opts) {
    opts = opts || {};
    const reduce = prefersReducedMotion();
    const readOnly = Boolean(opts.readOnly);
    const tray = document.createElement("div");
    tray.className = "sd-sticker-tray";
    tray.setAttribute("role", "group");
    tray.setAttribute("aria-label", "Choose a porch sticker");
    tray.dataset.reduceMotion = reduce ? "1" : "0";

    const alreadySent = house ? S.hasSentToday(house.house_id) : false;
    const status = document.createElement("p");
    status.className = "sd-sticker-tray-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.textContent = readOnly
      ? "Back online to leave a sticker."
      : (alreadySent ? "You left a sticker on this porch today!" : "Pick a cheerful sticker for this porch:");
    tray.appendChild(status);

    const grid = document.createElement("div");
    grid.className = "sd-sticker-tray-grid";
    const buttons = [];
    for (let i = 0; i < CATALOG.length; i++) {
      const item = CATALOG[i];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sd-sticker-btn sd-sticker-tray-btn";
      btn.dataset.sticker = item.id;
      btn.setAttribute("aria-label", "Leave " + item.label + " sticker");
      btn.style.minWidth = MIN_TAP_PX + "px";
      btn.style.minHeight = MIN_TAP_PX + "px";
      btn.textContent = item.emoji + " " + item.label;
      if (readOnly || alreadySent) {
        btn.disabled = true;
        btn.setAttribute("aria-disabled", "true");
      }
      btn.addEventListener("click", async function () {
        if (readOnly || btn.disabled || !house) return;
        const result = await S.send(house.house_id, item.id);
        status.textContent = result.message;
        if (result.ok || result.code === "sticker_limit") {
          for (let j = 0; j < buttons.length; j++) {
            buttons[j].disabled = true;
            buttons[j].setAttribute("aria-disabled", "true");
          }
        }
        if (typeof opts.onResult === "function") opts.onResult(result);
      });
      buttons.push(btn);
      grid.appendChild(btn);
    }
    tray.appendChild(grid);

    if (container) {
      container.innerHTML = "";
      container.appendChild(tray);
    }
    return tray;
  };
})(window.SD = window.SD || {});
