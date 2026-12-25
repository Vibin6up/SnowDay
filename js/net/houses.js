/* Snow Day multiplayer houses: street switcher, teacher-visibility notice, empty-lot claim card,
   409/429 handling, and read-only ghost-street fallback when offline or in saved mode.
   Classic script on window.SD (no modules, no free text/chat). */
(function (SD) {
  "use strict";

  const TEACHER_NOTICE = "🍎 Your teacher can see who is playing and where";
  const FREE_LOT_LABEL = "This lot is free!";
  const LOT_COUNT = 10;
  const GHOST_PREFIX = "snowDay.ghostStreet.";
  const GHOST_LAST_KEY = GHOST_PREFIX + "last";
  const MIN_TAP_PX = 44;

  const H = SD.Houses = {
    TEACHER_NOTICE,
    FREE_LOT_LABEL,
    LOT_COUNT,
  };

  let deps = {
    api: null,
    storage: null,
    now: () => Date.now(),
    onChange: null,
  };

  let state = {
    streets: [],
    activeId: null,
    street: null,
    mode: "live", // "live" | "saved" | "ghost"
    offline: false,
    readOnly: false,
    myHouse: null,
    error: null,
    cooldownUntil: 0,
  };

  function getApi() {
    return deps.api || SD.Net || null;
  }

  function getStorage() {
    if (deps.storage) return deps.storage;
    try {
      return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
    } catch (e) {
      return null;
    }
  }

  function emit() {
    if (typeof deps.onChange === "function") {
      try { deps.onChange(H.state()); } catch (e) { /* keep UI alive */ }
    }
  }

  function clone(v) {
    return v === null || v === undefined ? v : JSON.parse(JSON.stringify(v));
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

  function normalizeLots(rawLots, count) {
    const total = Number.isInteger(count) && count > 0 ? count : LOT_COUNT;
    const byLot = {};
    if (Array.isArray(rawLots)) {
      for (let i = 0; i < rawLots.length; i++) {
        const entry = rawLots[i];
        if (!entry || typeof entry.lot !== "number") continue;
        byLot[entry.lot] = entry;
      }
    }
    const out = [];
    for (let lot = 0; lot < total; lot++) {
      const found = byLot[lot];
      if (found && found.occupied && found.house) {
        out.push({ lot, occupied: true, house: clone(found.house) });
      } else {
        out.push({ lot, occupied: false, house: null });
      }
    }
    return out;
  }

  function normalizeStreet(raw) {
    const count = Number.isInteger(raw.lot_count) && raw.lot_count > 0 ? raw.lot_count : LOT_COUNT;
    const lots = normalizeLots(raw.lots, count);
    const occupied = lots.filter((l) => l.occupied).length;
    return {
      neighborhood_id: raw.neighborhood_id || raw.id || null,
      seq: Number(raw.seq || 1),
      layout_idx: Number(raw.layout_idx || 0),
      name_key: String(raw.name_key || ("street_" + (raw.seq || 1))),
      tree_lights: Number(raw.tree_lights || 0),
      tree_goal: Number(raw.tree_goal || 20),
      lot_count: count,
      occupied_lots: occupied,
      free_lots: Math.max(0, count - occupied),
      lots,
    };
  }

  function saveGhost(street) {
    const store = getStorage();
    if (!store || !street || !street.neighborhood_id) return;
    try {
      const payload = JSON.stringify({ saved_at: deps.now(), street });
      store.setItem(GHOST_PREFIX + String(street.neighborhood_id), payload);
      store.setItem(GHOST_LAST_KEY, payload);
    } catch (e) { /* quota or privacy mode */ }
  }

  function loadGhost(nid) {
    const store = getStorage();
    if (!store) return null;
    try {
      const raw = (nid ? store.getItem(GHOST_PREFIX + String(nid)) : null) || store.getItem(GHOST_LAST_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.street ? normalizeStreet(parsed.street) : null;
    } catch (e) {
      return null;
    }
  }

  function upsertStreetSummary(raw) {
    const id = raw.id !== undefined ? raw.id : raw.neighborhood_id;
    if (!id) return;
    const summary = {
      id,
      seq: Number(raw.seq || 1),
      layout_idx: Number(raw.layout_idx || 0),
      name_key: String(raw.name_key || ("street_" + (raw.seq || 1))),
      lot_count: Number(raw.lot_count || LOT_COUNT),
      occupied_lots: Number(raw.occupied_lots || 0),
      free_lots: Number(raw.free_lots !== undefined ? raw.free_lots : LOT_COUNT),
    };
    const idx = state.streets.findIndex((s) => String(s.id) === String(id));
    if (idx >= 0) {
      state.streets[idx] = Object.assign({}, state.streets[idx], summary);
    } else {
      state.streets.push(summary);
      state.streets.sort((a, b) => a.seq - b.seq);
    }
  }

  function streetLabel(s) {
    const seq = Number((s && s.seq) || 1);
    return "Street " + seq;
  }

  function postJson(path, bodyObj) {
    const api = getApi();
    if (!api) return Promise.reject({ code: "offline", status: 0, retry: 0 });
    const raw = JSON.stringify(bodyObj);
    if (typeof api.post === "function") return api.post(path, raw);
    return api.send("POST", path, raw);
  }

  function isOfflineError(err) {
    const status = err && typeof err.status === "number" ? err.status : 0;
    const code = (err && err.code) || "";
    return status === 0 || status === 503 || code === "offline" || code === "neighborhoods_saved" || code === "neighborhoods_off" || code === "maintenance";
  }

  function enterGhostFallback(nid, err) {
    const cached = loadGhost(nid);
    state.mode = "ghost";
    state.offline = true;
    state.readOnly = true;
    state.activeId = cached ? cached.neighborhood_id : (nid !== undefined ? nid : state.activeId);
    state.street = cached || normalizeStreet({ neighborhood_id: nid || 0, seq: 1, layout_idx: 0, lots: [] });
    state.error = {
      code: (err && err.code) || "offline",
      status: (err && err.status) || 0,
      message: cached
        ? "Offline — showing your saved ghost street (read-only)."
        : "Offline — no saved street yet. Try again when you are back online.",
      retryAfter: 0,
    };
    emit();
    return { ok: false, ghost: true, readOnly: true, street: clone(state.street), error: clone(state.error) };
  }

  H.configure = function (opts) {
    opts = opts || {};
    if ("api" in opts) deps.api = opts.api || null;
    if ("storage" in opts) deps.storage = opts.storage || null;
    if (typeof opts.now === "function") deps.now = opts.now;
    if ("onChange" in opts) deps.onChange = opts.onChange || null;
    return H;
  };

  H.reset = function () {
    state = {
      streets: [],
      activeId: null,
      street: null,
      mode: "live",
      offline: false,
      readOnly: false,
      myHouse: null,
      error: null,
      cooldownUntil: 0,
    };
    return H;
  };

  H.state = function () {
    return clone(state);
  };

  H.setStreets = function (list) {
    state.streets = [];
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) upsertStreetSummary(list[i]);
    }
    if (state.activeId === null && state.streets.length > 0) {
      state.activeId = state.streets[0].id;
    }
    emit();
    return H.state();
  };

  H.loadStreet = async function (nid, opts) {
    opts = opts || {};
    const api = getApi();
    if (!api || opts.offline) {
      return enterGhostFallback(nid, { code: "offline", status: 0 });
    }
    try {
      const data = await api.send("GET", "/neighborhoods/" + encodeURIComponent(String(nid)) + "/houses");
      const street = normalizeStreet(data);
      state.street = street;
      state.activeId = street.neighborhood_id;
      state.mode = opts.saved ? "saved" : "live";
      state.offline = false;
      state.readOnly = Boolean(opts.saved && opts.readOnly);
      state.error = null;
      const mine = street.lots.find((l) => l.occupied && l.house && l.house.is_mine);
      if (mine) {
        state.myHouse = {
          neighborhood_id: street.neighborhood_id,
          lot: mine.lot,
          house_id: mine.house.house_id,
        };
      }
      upsertStreetSummary({
        id: street.neighborhood_id,
        seq: street.seq,
        layout_idx: street.layout_idx,
        name_key: street.name_key,
        lot_count: street.lot_count,
        occupied_lots: street.occupied_lots,
        free_lots: street.free_lots,
      });
      saveGhost(street);
      emit();
      return { ok: true, ghost: false, readOnly: state.readOnly, street: clone(street) };
    } catch (err) {
      if (isOfflineError(err)) {
        return enterGhostFallback(nid, err);
      }
      state.error = {
        code: (err && err.code) || "server_error",
        status: (err && err.status) || 500,
        message: "Could not load this street right now.",
        retryAfter: Number((err && err.retry) || 0),
      };
      emit();
      return { ok: false, ghost: false, readOnly: state.readOnly, error: clone(state.error) };
    }
  };

  H.switchStreet = async function (nid, opts) {
    state.activeId = nid;
    emit();
    return H.loadStreet(nid, opts);
  };

  H.claimLot = async function (lot, nid) {
    const targetNid = nid !== undefined && nid !== null ? nid : state.activeId;
    if (state.readOnly || state.mode === "ghost") {
      return {
        ok: false,
        status: 0,
        code: "read_only",
        retryAfter: 0,
        message: "This ghost street is read-only while offline.",
      };
    }
    if (!Number.isInteger(lot) || lot < 0 || lot >= LOT_COUNT) {
      return {
        ok: false,
        status: 422,
        code: "invalid_lot",
        retryAfter: 0,
        message: "Pick a free lot from 0 to 9.",
      };
    }
    if (targetNid === null || targetNid === undefined) {
      return {
        ok: false,
        status: 400,
        code: "no_street",
        retryAfter: 0,
        message: "Pick a street first.",
      };
    }
    try {
      const res = await postJson("/neighborhoods/" + encodeURIComponent(String(targetNid)) + "/claim", { lot });
      const house = res && res.house ? clone(res.house) : null;
      if (house && state.street && String(state.street.neighborhood_id) === String(targetNid)) {
        // Clear previous lot if this user moved within the same street.
        for (let i = 0; i < state.street.lots.length; i++) {
          const entry = state.street.lots[i];
          if (entry.occupied && entry.house && entry.house.is_mine && entry.lot !== lot) {
            state.street.lots[i] = { lot: entry.lot, occupied: false, house: null };
          }
        }
        state.street.lots[lot] = {
          lot,
          occupied: true,
          house: Object.assign({}, house, { is_mine: true }),
        };
        state.street.occupied_lots = state.street.lots.filter((l) => l.occupied).length;
        state.street.free_lots = Math.max(0, state.street.lot_count - state.street.occupied_lots);
        upsertStreetSummary({
          id: state.street.neighborhood_id,
          seq: state.street.seq,
          layout_idx: state.street.layout_idx,
          name_key: state.street.name_key,
          lot_count: state.street.lot_count,
          occupied_lots: state.street.occupied_lots,
          free_lots: state.street.free_lots,
        });
        saveGhost(state.street);
      }
      if (house) {
        state.myHouse = {
          neighborhood_id: house.neighborhood_id !== undefined ? house.neighborhood_id : targetNid,
          lot: house.lot !== undefined ? house.lot : lot,
          house_id: house.house_id || null,
        };
      }
      if (res && res.opened_street) {
        upsertStreetSummary(Object.assign({ lot_count: LOT_COUNT, occupied_lots: 0, free_lots: LOT_COUNT }, res.opened_street));
      }
      state.error = null;
      emit();
      return {
        ok: true,
        status: 200,
        house,
        moved: Boolean(res && res.moved),
        openedStreet: res && res.opened_street ? clone(res.opened_street) : null,
        freeLots: res && typeof res.free_lots === "number" ? res.free_lots : (state.street ? state.street.free_lots : 0),
      };
    } catch (err) {
      const status = (err && typeof err.status === "number") ? err.status : 0;
      const code = (err && err.code) || "server_error";
      const retryAfter = Number((err && err.retry) || 0);
      if (isOfflineError(err)) {
        enterGhostFallback(targetNid, err);
        return {
          ok: false,
          status: 0,
          code: "offline",
          retryAfter: 0,
          readOnly: true,
          message: "Offline — showing your saved ghost street (read-only).",
        };
      }
      let message = "Could not claim this lot right now.";
      if (status === 409 || code === "lot_taken") {
        message = "That lot was just taken! Pick another free lot.";
      } else if (status === 429 || code === "move_cooldown") {
        const waitSec = retryAfter > 0 ? retryAfter : 60;
        const mins = Math.max(1, Math.ceil(waitSec / 60));
        state.cooldownUntil = deps.now() + waitSec * 1000;
        message = "Wait " + mins + " min before moving your house again.";
      }
      state.error = { code, status, message, retryAfter };
      emit();
      return { ok: false, status, code, retryAfter, message };
    }
  };

  function makeButton(label, onClick, disabled) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.minWidth = MIN_TAP_PX + "px";
    b.style.minHeight = MIN_TAP_PX + "px";
    if (disabled) {
      b.disabled = true;
      b.setAttribute("aria-disabled", "true");
    }
    if (typeof onClick === "function") {
      b.addEventListener("click", onClick);
    }
    return b;
  }

  /** Renders the street switcher bar with the required teacher-visibility notice and ghost-street badge. */
  H.buildStreetBar = function (container, handlers) {
    handlers = handlers || {};
    const reduce = prefersReducedMotion();
    const root = document.createElement("section");
    root.className = "sd-street-bar";
    root.setAttribute("aria-label", "Neighborhood streets");
    root.dataset.mode = state.mode;
    root.dataset.reduceMotion = reduce ? "1" : "0";

    const notice = document.createElement("p");
    notice.className = "sd-teacher-notice";
    notice.setAttribute("role", "note");
    notice.textContent = TEACHER_NOTICE;
    root.appendChild(notice);

    if (state.mode === "ghost" || state.readOnly) {
      const ghostBadge = document.createElement("p");
      ghostBadge.className = "sd-ghost-badge";
      ghostBadge.setAttribute("role", "status");
      ghostBadge.textContent = state.error ? state.error.message : "Offline ghost street (read-only).";
      root.appendChild(ghostBadge);
    }

    const tabs = document.createElement("div");
    tabs.className = "sd-street-tabs";
    tabs.setAttribute("role", "tablist");
    for (let i = 0; i < state.streets.length; i++) {
      const s = state.streets[i];
      const active = String(s.id) === String(state.activeId);
      const btn = makeButton(streetLabel(s), function () {
        if (typeof handlers.onSwitch === "function") {
          handlers.onSwitch(s.id, s);
        } else {
          H.switchStreet(s.id);
        }
      }, false);
      btn.className = active ? "sd-street-tab is-active" : "sd-street-tab";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.dataset.streetId = String(s.id);
      btn.dataset.layoutIdx = String(s.layout_idx);
      tabs.appendChild(btn);
    }
    root.appendChild(tabs);

    if (container) {
      container.innerHTML = "";
      container.appendChild(root);
    }
    return root;
  };

  /** Renders either an empty-lot "This lot is free!" claim card or an occupied house card. */
  H.buildLotCard = function (lotEntry, handlers) {
    handlers = handlers || {};
    const reduce = prefersReducedMotion();
    const card = document.createElement("article");
    card.className = "sd-lot-card";
    card.dataset.lot = String(lotEntry.lot);
    card.dataset.reduceMotion = reduce ? "1" : "0";

    const heading = document.createElement("h3");
    heading.className = "sd-lot-title";
    heading.textContent = "Lot " + (lotEntry.lot + 1);
    card.appendChild(heading);

    if (!lotEntry.occupied || !lotEntry.house) {
      card.className += " is-free";
      const label = document.createElement("p");
      label.className = "sd-lot-free-label";
      label.textContent = FREE_LOT_LABEL;
      card.appendChild(label);

      const readOnly = Boolean(state.readOnly || state.mode === "ghost");
      const btn = makeButton(readOnly ? "Read-only offline" : "Claim this lot", function () {
        if (readOnly) return;
        if (typeof handlers.onClaim === "function") {
          handlers.onClaim(lotEntry.lot);
        } else {
          H.claimLot(lotEntry.lot);
        }
      }, readOnly);
      btn.className = "sd-lot-claim-btn";
      btn.dataset.lot = String(lotEntry.lot);
      card.appendChild(btn);
      return card;
    }

    const house = lotEntry.house;
    card.className += house.is_mine ? " is-mine" : " is-occupied";
    const ownerTag = document.createElement("p");
    ownerTag.className = "sd-lot-owner";
    ownerTag.textContent = house.is_mine ? "Your house" : (house.owner_name ? (String(house.owner_name) + "'s house") : ("House " + String(house.owner_id || "")));
    card.appendChild(ownerTag);

    if (house.is_mine && house.stickers && typeof house.stickers.total === "number") {
      const priv = document.createElement("p");
      priv.className = "sd-lot-stickers-private";
      priv.textContent = "Your porch stickers: " + house.stickers.total;
      card.appendChild(priv);
    }

    if (house.is_mine) {
      const viewBtn = makeButton("View stickers", function () {
        if (typeof handlers.onVisit === "function") {
          handlers.onVisit(house, lotEntry);
        }
      }, false);
      viewBtn.className = "sd-lot-visit-btn";
      viewBtn.dataset.houseId = String(house.house_id || "");
      card.appendChild(viewBtn);
    } else {
      const visitBtn = makeButton("Visit porch", function () {
        if (typeof handlers.onVisit === "function") {
          handlers.onVisit(house, lotEntry);
        }
      }, false);
      visitBtn.className = "sd-lot-visit-btn";
      visitBtn.dataset.houseId = String(house.house_id || "");
      card.appendChild(visitBtn);
    }

    return card;
  };
})(window.SD = window.SD || {});
