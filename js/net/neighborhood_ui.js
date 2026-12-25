/* Snow Day net: live Neighborhoods & Snowball Arena UI controller (SD.NeighborhoodUI).
   Classic script on window.SD (IIFE, "use strict", no bundler/modules); also module.exports for Node.
   100% lazy-loaded strictly when neighborhoods !== "off" or loopback ?rt=loop is active.
   Wires:
     - SD.TownLayouts + SD.Houses (10-lot street, free-lot claiming, street switcher, teacher notice)
     - SD.PorchAudio + SD.Stickers (per-porch jingle, closed 8-icon sticker picker, private inbox)
     - SD.StreetEvents (Neighborhood Tree lights, 0x8B aurora/lantern/snowman/tree/fireworks/flyby/squall)
     - SD.ArenaDoors + SD.Session (side-by-side Snow Pals Co-op vs Friendly Fort Toss, Calm auto-steer)
     - SD.TeacherMod (Eyes Up / Release / Quiet / Unquiet / Gather / Send Home / Ghost Mode)
   Invariants: zero chat/free text, zero visible grade levels (D60/D73), >=44px targets,
   iOS 15.4 / keyboard / Escape / reduceMotion / sensoryCalm safe. */
(function (root) {
  "use strict";

  var STYLE_ID = "sd-nbhd-style";
  var ROOT_ID = "sdNbhdRoot";
  var MIN_TAP = 44;

  var LOOP_COLOURS = [
    "#d95b5b", "#4e8cd9", "#3c9a68", "#e6a43b", "#8a6bc9",
    "#3aa0a8", "#d97a9a", "#7a9e4e", "#6b7fd7", "#c96f4b"
  ];
  var LOOP_ROOFS = ["plain", "woolhat", "candy", "star", "aurora"];
  var LOOP_JINGLES = [
    { bpm: 120, inst: "celesta", root: 60, steps: [0, 4, 7, 12, null, 7, 4, null] },
    { bpm: 128, inst: "glockenspiel", root: 64, steps: [0, 3, 7, null, 12, 7, null, null] },
    { bpm: 116, inst: "musicbox", root: 62, steps: [0, 4, 7, 9, 12, null, 7, null] }
  ];
  var LOOP_NAMES = ["Maple", "Pine", "Birch", "Clover", "Frosty", "Sunny"];

  var CSS = [
    "#" + ROOT_ID + "{position:fixed;inset:0;pointer-events:none;z-index:24;font-family:var(--display,Fredoka,Andika,system-ui,sans-serif);}",
    ".sd-nbhd-pill{position:fixed;top:84px;left:14px;pointer-events:auto;display:inline-flex;align-items:center;gap:8px;min-height:44px;min-width:44px;padding:8px 14px;border-radius:999px;border:3px solid var(--ink,#1d2b4f);background:rgba(253,248,236,.95);color:var(--ink,#1d2b4f);font:700 15px/1 var(--display,Fredoka,Andika,system-ui,sans-serif);box-shadow:0 3px 0 var(--ink,#1d2b4f);cursor:pointer;z-index:25;}",
    ".sd-nbhd-pill:focus-visible{outline:3px solid #2b7fff;outline-offset:2px;}",
    ".sd-nbhd-pill .sd-nbhd-count{padding:3px 8px;border-radius:999px;background:#e1efff;border:2px solid var(--ink,#1d2b4f);font-size:13px;font-weight:800;}",
    ".sd-nbhd-pill .sd-nbhd-tree{font-size:13px;font-weight:800;color:#1f7a48;}",
    ".sd-nbhd-prompt{position:fixed;left:50%;bottom:88px;transform:translateX(-50%);pointer-events:auto;display:inline-flex;align-items:center;gap:8px;min-height:48px;min-width:44px;padding:10px 18px;border-radius:999px;border:3px solid var(--ink,#1d2b4f);background:#fff4cc;color:var(--ink,#1d2b4f);font:800 16px/1.1 var(--display,Fredoka,Andika,system-ui,sans-serif);box-shadow:0 4px 0 var(--ink,#1d2b4f);cursor:pointer;z-index:26;max-width:92vw;white-space:nowrap;}",
    ".sd-nbhd-prompt.is-claim{background:#d7f5e1;}",
    ".sd-nbhd-prompt.is-mine{background:#e8f2ff;}",
    ".sd-nbhd-backdrop{position:fixed;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(16,28,54,.55);z-index:68;box-sizing:border-box;}",
    ".sd-nbhd-card{width:min(760px,96vw);max-height:88vh;overflow:auto;background:var(--snow,#fdf8ec);color:var(--ink,#1d2b4f);border:4px solid var(--ink,#1d2b4f);border-radius:24px;box-shadow:0 8px 0 var(--ink,#1d2b4f);padding:18px;box-sizing:border-box;}",
    ".sd-nbhd-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;}",
    ".sd-nbhd-head h2{margin:0;font-size:1.35rem;line-height:1.2;}",
    ".sd-nbhd-close{min-width:44px;min-height:44px;border-radius:999px;border:3px solid var(--ink,#1d2b4f);background:#fff;color:var(--ink,#1d2b4f);font:800 22px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 0 var(--ink,#1d2b4f);}",
    ".sd-teacher-notice{margin:0 0 10px;padding:8px 12px;border-radius:14px;background:#fff4d4;border:2px solid var(--ink,#1d2b4f);font-size:14px;font-weight:700;text-align:center;}",
    ".sd-ghost-badge{margin:0 0 10px;padding:6px 10px;border-radius:12px;background:#eef3fa;border:2px dashed #556b8e;font-size:13px;font-weight:700;text-align:center;}",
    ".sd-nbhd-tree-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px;padding:8px 12px;border-radius:14px;background:#e6f6ec;border:2px solid #2b6f47;font-size:14px;font-weight:700;}",
    ".sd-nbhd-tree-track{flex:1;height:12px;border-radius:999px;background:#cce6d5;border:1.5px solid #2b6f47;overflow:hidden;}",
    ".sd-nbhd-tree-fill{height:100%;background:#ffd24d;transition:width .25s ease;}",
    ".sd-street-tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;}",
    ".sd-street-tab{min-height:44px;min-width:44px;padding:8px 14px;border-radius:999px;border:2.5px solid var(--ink,#1d2b4f);background:#fff;color:var(--ink,#1d2b4f);font:700 14px/1 var(--display,Fredoka,Andika,system-ui,sans-serif);cursor:pointer;}",
    ".sd-street-tab.is-active{background:#d7eeff;box-shadow:0 3px 0 var(--ink,#1d2b4f);}",
    ".sd-nbhd-lots{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px;}",
    ".sd-lot-card{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:16px;border:2.5px solid var(--ink,#1d2b4f);background:#fff;box-sizing:border-box;}",
    ".sd-lot-card.is-free{background:#eefaf2;border-style:dashed;border-color:#2c7a4d;}",
    ".sd-lot-card.is-mine{background:#fff8dc;}",
    ".sd-lot-title{margin:0;font-size:15px;font-weight:800;}",
    ".sd-lot-free-label,.sd-lot-owner,.sd-lot-stickers-private{margin:0;font-size:13px;font-weight:600;line-height:1.25;}",
    ".sd-lot-claim-btn,.sd-lot-visit-btn{min-height:44px;min-width:44px;padding:8px 10px;border-radius:12px;border:2.5px solid var(--ink,#1d2b4f);background:#e1f5e8;color:var(--ink,#1d2b4f);font:700 13px/1.1 var(--display,Fredoka,Andika,system-ui,sans-serif);cursor:pointer;}",
    ".sd-lot-visit-btn{background:#e4f0ff;}",
    ".sd-porch-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;}",
    ".sd-porch-title{margin:0;font-size:1.25rem;}",
    ".sd-porch-close{min-height:44px;min-width:44px;padding:8px 12px;border-radius:12px;border:2.5px solid var(--ink,#1d2b4f);background:#fff;font:700 14px/1 var(--display,Fredoka,Andika,system-ui,sans-serif);cursor:pointer;}",
    ".sd-sticker-status{margin:0 0 10px;font-size:14px;font-weight:700;}",
    ".sd-sticker-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}",
    ".sd-sticker-btn{min-height:48px;min-width:44px;padding:8px 12px;border-radius:14px;border:2.5px solid var(--ink,#1d2b4f);background:#fff;color:var(--ink,#1d2b4f);font:700 15px/1.1 var(--display,Fredoka,Andika,system-ui,sans-serif);cursor:pointer;box-shadow:0 2px 0 var(--ink,#1d2b4f);}",
    ".sd-sticker-btn:disabled{opacity:.55;cursor:default;box-shadow:none;}",
    ".sd-sticker-private-summary{padding:10px;border-radius:14px;background:#eef6ff;border:2px solid var(--ink,#1d2b4f);}",
    ".sd-sticker-private-title{margin:0 0 8px;font-size:15px;font-weight:800;}",
    ".sd-sticker-private-row{display:flex;flex-wrap:wrap;gap:8px;}",
    ".sd-sticker-chip{padding:6px 10px;border-radius:999px;background:#fff;border:2px solid var(--ink,#1d2b4f);font-size:14px;font-weight:800;}",
    ".sd-nbhd-card[data-reduce-motion='1'] .sd-nbhd-tree-fill{transition:none;}",
    "@media(max-width:640px){.sd-nbhd-pill{top:76px;left:10px;padding:6px 10px;font-size:13px;}.sd-nbhd-pill .sd-nbhd-tree{display:none;}.sd-nbhd-prompt{bottom:96px;font-size:14px;padding:8px 14px;}.sd-sticker-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}"
  ].join("\n");

  function getSD() {
    if (typeof window !== "undefined" && window.SD) return window.SD;
    return (root && root.SD) || {};
  }

  function layoutLabel(layoutIdx) {
    var SD = getSD();
    if (SD.TownLayouts && typeof SD.TownLayouts.getLayout === "function") {
      try { return SD.TownLayouts.getLayout(layoutIdx).name; } catch (e) { /* fallback */ }
    }
    var names = ["Maple Crescent", "Pine Loop", "Aurora Lane"];
    return names[((layoutIdx | 0) % 3 + 3) % 3];
  }

  function createLoopMock() {
    var streets = [
      { id: 101, seq: 1, layout_idx: 0, name_key: "street_1", tree_lights: 12, tree_goal: 20, lot_count: 10, occupied: [0, 1, 2, 4, 6] },
      { id: 102, seq: 2, layout_idx: 1, name_key: "street_2", tree_lights: 16, tree_goal: 20, lot_count: 10, occupied: [0, 2, 3, 5, 7, 8] },
      { id: 103, seq: 3, layout_idx: 2, name_key: "street_3", tree_lights: 8, tree_goal: 20, lot_count: 10, occupied: [1, 4, 9] }
    ];
    var housesByStreet = {};
    var nextHouseId = 500;
    var myHouse = null;
    for (var si = 0; si < streets.length; si++) {
      var st = streets[si];
      var map = {};
      for (var oi = 0; oi < st.occupied.length; oi++) {
        var lot = st.occupied[oi];
        var hIdx = si * 5 + oi;
        var hid = nextHouseId++;
        var isMine = si === 0 && oi === 0;
        map[lot] = {
          house_id: hid,
          lot: lot,
          owner_id: isMine ? "you" : ("pal_" + (hIdx + 1)),
          owner_name: isMine ? "You" : LOOP_NAMES[hIdx % LOOP_NAMES.length],
          look: {
            tier: (hIdx % 3) + 1,
            colour: LOOP_COLOURS[hIdx % LOOP_COLOURS.length],
            roof: LOOP_ROOFS[hIdx % LOOP_ROOFS.length],
            theme: (hIdx % 2 === 0) ? "warm" : "frost"
          },
          porch: { lights: true, wreath: oi % 2 === 0 },
          jingle: oi % 2 === 0 ? LOOP_JINGLES[hIdx % LOOP_JINGLES.length] : null,
          is_mine: isMine,
          stickers: isMine ? { total: 5, counts: { snowflake: 2, star: 1, cocoa: 1, sparkle: 1 } } : undefined
        };
        if (isMine) myHouse = { nid: st.id, lot: lot, house_id: hid };
      }
      housesByStreet[st.id] = map;
    }

    function streetPayload(nid) {
      var s = streets.find(function (x) { return String(x.id) === String(nid); }) || streets[0];
      var map = housesByStreet[s.id] || {};
      var lots = [];
      for (var l = 0; l < 10; l++) {
        if (map[l]) lots.push({ lot: l, occupied: true, house: JSON.parse(JSON.stringify(map[l])) });
        else lots.push({ lot: l, occupied: false, house: null });
      }
      var occ = lots.filter(function (x) { return x.occupied; }).length;
      return {
        neighborhood_id: s.id,
        seq: s.seq,
        layout_idx: s.layout_idx,
        name_key: s.name_key,
        tree_lights: s.tree_lights,
        tree_goal: s.tree_goal,
        lot_count: 10,
        occupied_lots: occ,
        free_lots: 10 - occ,
        lots: lots
      };
    }

    var api = {
      streets: streets,
      send: async function (method, path, rawBody) {
        var m = String(method || "GET").toUpperCase();
        var p = String(path || "");
        if (m === "GET" && p === "/neighborhoods") {
          return {
            streets: streets.map(function (s) {
              var pay = streetPayload(s.id);
              return { id: s.id, seq: s.seq, layout_idx: s.layout_idx, name_key: s.name_key, lot_count: 10, occupied_lots: pay.occupied_lots, free_lots: pay.free_lots };
            })
          };
        }
        var hm = p.match(/^\/neighborhoods\/(\d+)\/houses$/);
        if (m === "GET" && hm) return streetPayload(Number(hm[1]));
        var cm = p.match(/^\/neighborhoods\/(\d+)\/claim$/);
        if (m === "POST" && cm) {
          var nid = Number(cm[1]);
          var body = rawBody ? JSON.parse(rawBody) : {};
          var lot = body.lot;
          var map = housesByStreet[nid] || (housesByStreet[nid] = {});
          if (map[lot] && !map[lot].is_mine) throw { status: 409, code: "lot_taken" };
          var moved = !!myHouse;
          if (myHouse && housesByStreet[myHouse.nid]) delete housesByStreet[myHouse.nid][myHouse.lot];
          var hid = myHouse ? myHouse.house_id : nextHouseId++;
          var mine = {
            house_id: hid,
            neighborhood_id: nid,
            lot: lot,
            owner_id: "you",
            owner_name: "You",
            look: { tier: 2, colour: "#3c9a68", roof: "woolhat", theme: "warm" },
            porch: { lights: true, wreath: true },
            jingle: LOOP_JINGLES[0],
            is_mine: true,
            stickers: { total: 5, counts: { snowflake: 2, star: 1, cocoa: 1, sparkle: 1 } }
          };
          map[lot] = mine;
          myHouse = { nid: nid, lot: lot, house_id: hid };
          var sp = streetPayload(nid);
          return { house: mine, moved: moved, free_lots: sp.free_lots };
        }
        var sm = p.match(/^\/houses\/(\d+)\/sticker$/);
        if (m === "POST" && sm) {
          var sBody = rawBody ? JSON.parse(rawBody) : {};
          return { ok: true, sticker: sBody.sticker, utc_day: new Date().toISOString().slice(0, 10) };
        }
        throw { status: 404, code: "not_found" };
      },
      post: function (path, rawBody) {
        return api.send("POST", path, rawBody);
      }
    };
    return api;
  }

  function realApi() {
    return {
      send: async function (method, path, rawBody) {
        var SD = getSD();
        var opts = { method: method, credentials: "same-origin", cache: "no-store", headers: {} };
        if (SD.Net && SD.Net.csrf) opts.headers["X-SD-CSRF"] = SD.Net.csrf;
        if (rawBody !== undefined) {
          opts.headers["Content-Type"] = "application/json";
          opts.body = typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody);
        }
        var res = await fetch("/api/v1" + path, opts);
        var data = null;
        try { data = await res.json(); } catch (e) { data = null; }
        if (!res.ok) {
          var err = (data && data.error) || {};
          throw { status: res.status, code: err.code || "server_error", retry: Number(err.retry_after || 0) };
        }
        return data;
      },
      post: function (path, rawBody) {
        return this.send("POST", path, rawBody);
      }
    };
  }

  function ensureStyle(doc) {
    if (!doc || doc.getElementById(STYLE_ID)) return;
    var el = doc.createElement("style");
    el.id = STYLE_ID;
    el.textContent = CSS;
    (doc.head || doc.body || doc.documentElement).appendChild(el);
  }

  function detectReduceMotion(SD) {
    if (SD && SD.E && SD.E.reduceMotion) return true;
    if (SD && SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    try {
      if (typeof window !== "undefined" && window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function readMpSnowballFlag(opts) {
    if (opts && opts.mpSnowball !== undefined) return String(opts.mpSnowball);
    try {
      if (opts && opts.loop && typeof location !== "undefined") {
        var q = new URLSearchParams(location.search || "").get("mp_snowball");
        if (q === "1" || q === "on" || q === "true") return "on";
      }
    } catch (e) { /* ignore */ }
    var SD = getSD();
    if (SD.Account && SD.Account.flags && SD.Account.flags.mp_snowball != null) {
      return String(SD.Account.flags.mp_snowball);
    }
    if (SD.Account && SD.Account.config && SD.Account.config.flags && SD.Account.config.flags.mp_snowball != null) {
      return String(SD.Account.config.flags.mp_snowball);
    }
    if (SD.Account && SD.Account.boot && SD.Account.boot.flags && SD.Account.boot.flags.mp_snowball != null) {
      return String(SD.Account.boot.flags.mp_snowball);
    }
    if (SD.Flags && SD.Flags.mp_snowball != null) return String(SD.Flags.mp_snowball);
    return "off";
  }

  var active = null;

  function mount(opts) {
    unmount();
    var o = opts || {};
    var SD = getSD();
    var doc = o.document || (typeof document !== "undefined" ? document : null);
    var town = o.town || SD.Town || null;
    var live = o.live || SD.Live || null;
    var loop = !!o.loop;
    var api = o.api || (loop ? createLoopMock() : realApi());
    var savedMode = String(o.flag || "off") === "saved" && !loop;

    if (SD.Houses && typeof SD.Houses.configure === "function") {
      SD.Houses.configure({ api: api, onChange: syncAfterHouseChange });
    }
    if (SD.Stickers && typeof SD.Stickers.configure === "function") {
      SD.Stickers.configure({ api: api });
    }

    var state = {
      mounted: true,
      loop: loop,
      savedMode: savedMode,
      flag: String(o.flag || "off"),
      mpSnowball: readMpSnowballFlag(o),
      player: o.player || (SD.save && SD.save.player) || null,
      street: null,
      streets: [],
      peopleById: {},
      peopleMeta: {},
      nearest: null,
      drawerOpen: null, // null | "switcher" | "porch" | "doors"
      activeSession: null,
      pendingLaunch: null,
      treeBonus: Math.max(0, Math.floor(Number(o.treeBonus) || 0)),
      celebratedStreets: {},
      tree: null,
      promptKey: "",
      pillKey: ""
    };

    var rootEl = null, pillEl = null, promptEl = null, modalEl = null, doorsCtrl = null, socialCtrl = null;
    if (SD.SocialTown && typeof SD.SocialTown.mount === "function") {
      socialCtrl = SD.SocialTown.mount({
        document: doc,
        town: town,
        live: live,
        loop: loop,
        readOnly: savedMode,
        peopleById: state.peopleMeta,
        onTreeCelebrate: function () {
          advanceTreeProgress(2);
        }
      });
    }
    if (doc && doc.body) {
      ensureStyle(doc);
      rootEl = doc.createElement("div");
      rootEl.id = ROOT_ID;
      rootEl.setAttribute("aria-label", "Neighborhood controls");

      pillEl = doc.createElement("button");
      pillEl.type = "button";
      pillEl.className = "sd-nbhd-pill";
      pillEl.setAttribute("aria-label", "Open neighborhood streets");
      pillEl.addEventListener("click", function () { openSwitcher(); });
      rootEl.appendChild(pillEl);

      promptEl = doc.createElement("button");
      promptEl.type = "button";
      promptEl.className = "sd-nbhd-prompt";
      promptEl.hidden = true;
      promptEl.addEventListener("click", onPromptClick);
      rootEl.appendChild(promptEl);

      doc.body.appendChild(rootEl);
    }

    function hydrateOwnerNames(street) {
      if (!street || !Array.isArray(street.lots)) return false;
      var changed = false;
      for (var i = 0; i < street.lots.length; i++) {
        var e = street.lots[i];
        if (!e || !e.occupied || !e.house) continue;
        if (e.house.is_mine) {
          if (e.house.owner_name !== "You") { e.house.owner_name = "You"; changed = true; }
          continue;
        }
        var oid = e.house.owner_id ? String(e.house.owner_id) : "";
        var name = oid && state.peopleById[oid];
        if (name && e.house.owner_name !== name) { e.house.owner_name = name; changed = true; }
      }
      return changed;
    }

    function fetchPeopleNames() {
      if (state.loop) return;
      api.send("GET", "/me/class/people").then(function (data) {
        if (!state.mounted || !data || !Array.isArray(data.people)) return;
        for (var i = 0; i < data.people.length; i++) {
          var p = data.people[i];
          if (p && p.id && p.display_name) state.peopleById[String(p.id)] = String(p.display_name);
          if (p && p.id) state.peopleMeta[String(p.id)] = p;
        }
        if (socialCtrl && typeof socialCtrl.setPeople === "function") socialCtrl.setPeople(state.peopleMeta);
        if (state.street && hydrateOwnerNames(state.street)) {
          applyStreetToTown(state.street);
          syncPill();
          if (state.drawerOpen === "switcher") renderSwitcherModal();
        }
      }).catch(function () { /* optional name hydration */ });
    }

    function syncAfterHouseChange(hs) {
      if (!state.mounted || !hs || !hs.street) return;
      state.street = hs.street;
      state.streets = hs.streets || state.streets;
      hydrateOwnerNames(state.street);
      applyStreetToTown(state.street);
      syncPill();
      if (state.drawerOpen === "switcher") renderSwitcherModal();
    }

    function currentPlayer() {
      return (SD.save && SD.save.player) || state.player || null;
    }

    function applyPlayerPorchToMine(street) {
      if (!street || !Array.isArray(street.lots)) return;
      var pl = currentPlayer();
      if (!pl || !pl.porch) return;
      var norm = (SD.save && typeof SD.save.normPorch === "function")
        ? SD.save.normPorch(pl.porch)
        : Object.assign({}, pl.porch);
      for (var i = 0; i < street.lots.length; i++) {
        var e = street.lots[i];
        if (e && e.occupied && e.house && e.house.is_mine) {
          e.house.porch = Object.assign({}, e.house.porch || {}, norm);
        }
      }
    }

    function applyStreetToTown(street) {
      if (!street) return;
      if (socialCtrl && typeof socialCtrl.setStreet === "function") socialCtrl.setStreet(street);
      if (!town) return;
      var layoutIdx = street.layout_idx || 0;
      var pl = currentPlayer();
      applyPlayerPorchToMine(street);
      if (typeof town.setStreetLayout === "function") town.setStreetLayout(layoutIdx);
      if (typeof town.mountNeighborhood === "function") {
        town.mountNeighborhood(street.lots || [], street.lots || [], {
          layoutIdx: layoutIdx,
          treeLights: street.tree_lights || 0,
          treeGoal: street.tree_goal || 20,
          readOnly: state.savedMode,
          player: pl,
          onLotTap: function (lotNo, lotEntry) {
            if (!lotEntry || !lotEntry.occupied) doClaimLot(lotNo);
            else openPorch(lotNo);
          }
        });
      }
      if (typeof town.setNeighborhoodTree === "function") {
        town.setNeighborhoodTree(street.tree_lights || 0, street.tree_goal || 20);
      }
      if (SD.StreetEvents && typeof SD.StreetEvents.createNeighborhoodTree === "function") {
        var resCount = Math.max(3, Math.min(10, street.occupied_lots || 3));
        state.tree = SD.StreetEvents.createNeighborhoodTree({
          residentCount: resCount,
          lights: street.tree_lights || 0
        });
      }
      if (typeof town.setPorchLots === "function" && SD.TownLayouts) {
        var porchLots = [];
        for (var i = 0; i < (street.lots || []).length; i++) {
          var e = street.lots[i];
          if (!e || !e.occupied || !e.house || !e.house.jingle) continue;
          var geom = SD.TownLayouts.getLot(layoutIdx, e.lot);
          porchLots.push({
            id: String(e.house.house_id || e.lot),
            ownerName: e.house.owner_name || ("Lot " + (e.lot + 1)),
            x: geom.x,
            z: geom.z,
            ry: geom.ry,
            jingle: e.house.jingle,
            isMine: !!e.house.is_mine
          });
        }
        town.setPorchLots(porchLots, {
          myLotId: street.lots.find(function (l) { return l.occupied && l.house && l.house.is_mine; })
            ? String(street.lots.find(function (l) { return l.occupied && l.house && l.house.is_mine; }).house.house_id)
            : null
        });
      }
    }

    function syncPill() {
      if (!pillEl) return;
      var s = state.street;
      var label = s ? layoutLabel(s.layout_idx) : "Neighborhood";
      var count = s ? (s.occupied_lots + "/" + s.lot_count) : "…";
      var treeTxt = s ? ("🎄 " + (s.tree_lights || 0) + "/" + (s.tree_goal || 20)) : "";
      var key = label + "|" + count + "|" + treeTxt;
      if (key === state.pillKey) return;
      state.pillKey = key;
      pillEl.innerHTML = "";
      var ic = doc.createElement("span"); ic.setAttribute("aria-hidden", "true"); ic.textContent = "🏡";
      var nm = doc.createElement("span"); nm.textContent = label;
      var ct = doc.createElement("span"); ct.className = "sd-nbhd-count"; ct.textContent = count;
      pillEl.appendChild(ic); pillEl.appendChild(nm); pillEl.appendChild(ct);
      if (treeTxt) {
        var tr = doc.createElement("span"); tr.className = "sd-nbhd-tree"; tr.textContent = treeTxt;
        pillEl.appendChild(tr);
      }
      pillEl.setAttribute("aria-label", label + ", " + count + " lots claimed. Open street switcher.");
    }

    function closeModal() {
      if (doorsCtrl && typeof doorsCtrl.destroy === "function") {
        try { doorsCtrl.destroy(); } catch (e) { /* ignore */ }
      }
      doorsCtrl = null;
      if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl);
      modalEl = null;
      state.drawerOpen = null;
      if (doc) doc.removeEventListener("keydown", onEscKey);
    }

    function onEscKey(e) {
      if (e && e.key === "Escape" && state.drawerOpen) {
        if (typeof e.preventDefault === "function") e.preventDefault();
        closeModal();
      }
    }

    function openModalBackdrop(label) {
      closeModal();
      if (!doc || !rootEl) return null;
      var bd = doc.createElement("div");
      bd.className = "sd-nbhd-backdrop";
      bd.setAttribute("role", "presentation");
      bd.addEventListener("click", function (ev) { if (ev.target === bd) closeModal(); });
      modalEl = bd;
      rootEl.appendChild(bd);
      doc.addEventListener("keydown", onEscKey);
      return bd;
    }

    function renderSwitcherModal() {
      var bd = openModalBackdrop("Neighborhood streets");
      if (!bd) return false;
      state.drawerOpen = "switcher";
      var reduce = detectReduceMotion(SD);
      var card = doc.createElement("section");
      card.className = "sd-nbhd-card";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      card.setAttribute("aria-label", "Neighborhood streets");
      card.dataset.reduceMotion = reduce ? "1" : "0";

      var head = doc.createElement("div");
      head.className = "sd-nbhd-head";
      var h2 = doc.createElement("h2");
      h2.textContent = state.street ? (layoutLabel(state.street.layout_idx) + " · Street " + state.street.seq) : "Neighborhood";
      var cls = doc.createElement("button");
      cls.type = "button"; cls.className = "sd-nbhd-close"; cls.textContent = "×";
      cls.setAttribute("aria-label", "Close neighborhood streets");
      cls.addEventListener("click", closeModal);
      head.appendChild(h2); head.appendChild(cls);
      card.appendChild(head);

      if (state.street) {
        var lights = state.street.tree_lights || 0;
        var goal = Math.max(1, state.street.tree_goal || 20);
        var pct = Math.max(0, Math.min(100, Math.round(lights / goal * 100)));
        var tbar = doc.createElement("div");
        tbar.className = "sd-nbhd-tree-bar";
        var tlbl = doc.createElement("span");
        tlbl.textContent = "🎄 Neighborhood Tree: " + lights + " / " + goal + " lights";
        var track = doc.createElement("div"); track.className = "sd-nbhd-tree-track";
        var fill = doc.createElement("div"); fill.className = "sd-nbhd-tree-fill"; fill.style.width = pct + "%";
        track.appendChild(fill); tbar.appendChild(tlbl); tbar.appendChild(track);
        card.appendChild(tbar);
      }

      if (SD.Houses && typeof SD.Houses.buildStreetBar === "function") {
        var barHost = doc.createElement("div");
        SD.Houses.buildStreetBar(barHost, {
          onSwitch: function (nid) { switchStreet(nid); }
        });
        card.appendChild(barHost);
      }

      if (state.street && SD.Houses && typeof SD.Houses.buildLotCard === "function") {
        var grid = doc.createElement("div");
        grid.className = "sd-nbhd-lots";
        for (var i = 0; i < state.street.lots.length; i++) {
          (function (entry) {
            var c = SD.Houses.buildLotCard(entry, {
              onClaim: function (lotNo) { doClaimLot(lotNo); },
              onVisit: function () { openPorch(entry.lot); }
            });
            if (SD.TownLayouts && town && typeof town.walkToPoint === "function") {
              var wBtn = doc.createElement("button");
              wBtn.type = "button";
              wBtn.className = "sd-lot-visit-btn";
              wBtn.style.minHeight = MIN_TAP + "px";
              wBtn.style.minWidth = MIN_TAP + "px";
              wBtn.style.background = "#fdf6dd";
              wBtn.textContent = "Walk here";
              wBtn.addEventListener("click", function () {
                var geom = SD.TownLayouts.getLot(state.street.layout_idx || 0, entry.lot);
                closeModal();
                town.walkToPoint(geom.ent[0], geom.ent[1]);
              });
              c.appendChild(wBtn);
            }
            grid.appendChild(c);
          })(state.street.lots[i]);
        }
        card.appendChild(grid);
      }

      bd.appendChild(card);
      return true;
    }

    function openSwitcher() {
      return renderSwitcherModal();
    }

    function openPorch(lotNo) {
      if (!state.street || !SD.Stickers) return false;
      var entry = state.street.lots[lotNo];
      if (!entry || !entry.occupied || !entry.house) return false;
      var bd = openModalBackdrop("Porch visit");
      if (!bd) return false;
      state.drawerOpen = "porch";
      var card = doc.createElement("div");
      card.className = "sd-nbhd-card";
      card.style.maxWidth = "560px";
      SD.Stickers.renderPorchVisit(card, entry.house, {
        readOnly: state.savedMode,
        onClose: closeModal,
        onResult: function (res) {
          if (res && res.ok && SD.UI && typeof SD.UI.toast === "function") {
            SD.UI.toast(res.message);
          }
        }
      });
      bd.appendChild(card);
      return true;
    }

    function openMyPorch() {
      if (!state.street) return false;
      var mine = state.street.lots.find(function (l) { return l.occupied && l.house && l.house.is_mine; });
      return mine ? openPorch(mine.lot) : openSwitcher();
    }

    async function doClaimLot(lotNo) {
      if (!SD.Houses || !state.street) return { ok: false };
      var res = await SD.Houses.claimLot(lotNo, state.street.neighborhood_id);
      if (SD.UI && typeof SD.UI.toast === "function") {
        SD.UI.toast(res.ok ? ("Lot " + (lotNo + 1) + " is yours!") : (res.message || "Could not claim this lot."));
      }
      if (res.ok && state.street && town && typeof town.refreshPorch === "function") {
        var pl = currentPlayer();
        if (pl) town.refreshPorch(pl);
      }
      return res;
    }

    function advanceTreeProgress(delta) {
      if (!state.mounted || !state.street) {
        return { lights: 0, goal: 0, reachedGoal: false, celebrated: false };
      }
      var step = Math.max(1, Math.floor(Number(delta) || 1));
      var goal = Math.max(1, Math.floor(Number(state.street.tree_goal) || 20));
      var prev = Math.max(0, Math.floor(Number(state.street.tree_lights) || 0));
      var next = Math.min(goal, prev + step);
      state.street.tree_lights = next;
      state.street.tree_goal = goal;
      if (api && Array.isArray(api.streets)) {
        for (var i = 0; i < api.streets.length; i++) {
          if (String(api.streets[i].id) === String(state.street.neighborhood_id)) {
            api.streets[i].tree_lights = next;
            break;
          }
        }
      }
      if (town && typeof town.setNeighborhoodTree === "function") {
        town.setNeighborhoodTree(next, goal);
      }
      if (SD.StreetEvents && typeof SD.StreetEvents.createNeighborhoodTree === "function") {
        var resCount = Math.max(3, Math.min(10, state.street.occupied_lots || 3));
        state.tree = SD.StreetEvents.createNeighborhoodTree({
          residentCount: resCount,
          lights: next
        });
      }
      syncPill();
      if (state.drawerOpen === "switcher") renderSwitcherModal();
      var sid = String(state.street.neighborhood_id || 0);
      var reachedGoal = next >= goal;
      var celebrated = false;
      if (reachedGoal && !state.celebratedStreets[sid]) {
        state.celebratedStreets[sid] = true;
        celebrated = true;
        if (town && typeof town.applyLiveEvent === "function") {
          town.applyLiveEvent({ kind: "tree_lighting", arg: next });
          town.applyLiveEvent({ kind: "goal_fireworks", arg: next });
        }
      } else if (SD.UI && typeof SD.UI.toast === "function") {
        SD.UI.toast("🎄 Neighborhood Tree: " + next + "/" + goal + " lights!");
      }
      return { lights: next, goal: goal, reachedGoal: reachedGoal, celebrated: celebrated };
    }

    async function switchStreet(nid) {
      if (!SD.Houses) return null;
      var res = await SD.Houses.switchStreet(nid, { saved: state.savedMode, readOnly: state.savedMode });
      if (res && res.street) {
        state.street = res.street;
        hydrateOwnerNames(state.street);
        applyStreetToTown(res.street);
        syncPill();
        if (state.drawerOpen === "switcher") renderSwitcherModal();
      }
      return res;
    }

    function onPromptClick() {
      var n = state.nearest;
      if (!n) return;
      if (n.kind === "free") doClaimLot(n.lot);
      else if (n.kind === "mine") openPorch(n.lot);
      else if (n.kind === "visit") openPorch(n.lot);
    }

    function update(dt, localPos) {
      if (!state.mounted) return;
      if (socialCtrl && typeof socialCtrl.update === "function") {
        socialCtrl.update(dt, localPos);
      }
      if (!promptEl) return;
      if (!state.street || !SD.TownLayouts || !localPos) {
        if (!promptEl.hidden) promptEl.hidden = true;
        return;
      }
      var layoutIdx = state.street.layout_idx || 0;
      var best = null, bestD = 7.5;
      var lots = state.street.lots || [];
      for (var i = 0; i < lots.length; i++) {
        var entry = lots[i];
        var geom = SD.TownLayouts.getLot(layoutIdx, entry.lot);
        var d = Math.hypot(localPos.x - geom.ent[0], localPos.z - geom.ent[1]);
        if (d < bestD) {
          bestD = d;
          best = {
            lot: entry.lot,
            kind: (!entry.occupied || !entry.house) ? "free" : (entry.house.is_mine ? "mine" : "visit"),
            name: entry.house && entry.house.owner_name ? entry.house.owner_name : ("Lot " + (entry.lot + 1))
          };
        }
      }
      state.nearest = best;
      // Avoid duplicate prompt when SD.SocialTown renders the M-19 Ring Doorbell / Leave Sticker bar on an occupied neighbor porch.
      var socialPorchHandles = !!(best && best.kind === "visit" && socialCtrl && typeof socialCtrl.hasActivePorchBar === "function" && socialCtrl.hasActivePorchBar());
      var key = (best && !socialPorchHandles) ? (best.kind + ":" + best.lot) : "";
      if (key === state.promptKey) return;
      state.promptKey = key;
      if (!best || socialPorchHandles) { promptEl.hidden = true; return; }
      promptEl.hidden = false;
      if (best.kind === "free") {
        promptEl.className = "sd-nbhd-prompt is-claim";
        promptEl.textContent = "🏡 Claim Lot " + (best.lot + 1) + " — free!";
      } else if (best.kind === "mine") {
        promptEl.className = "sd-nbhd-prompt is-mine";
        promptEl.textContent = "💌 My porch stickers";
      } else {
        promptEl.className = "sd-nbhd-prompt";
        promptEl.textContent = "✨ Leave a sticker for " + best.name;
      }
    }

    function shouldShowSnowballDoors() {
      var mp = readMpSnowballFlag({ loop: state.loop, mpSnowball: state.mpSnowball });
      if (mp !== "on" && mp !== "1" && mp !== "true" && mp !== "live") return false;
      if (state.savedMode) return false;
      var transport = live && typeof live.getTransport === "function" ? live.getTransport() : (state.loop ? "loop" : "none");
      return transport === "ws" || transport === "loop";
    }

    function gatherDoorPlayers(d) {
      if (d && Array.isArray(d.players) && d.players.length) return d.players.slice();
      if (live && typeof live.getRemotes === "function") {
        var rem = live.getRemotes() || [];
        var list = [];
        for (var i = 0; i < rem.length && list.length < 3; i++) {
          var r = rem[i];
          if (!r || r.invisible || r.vis === 1) continue;
          var nm = (r.uid && state.peopleById[String(r.uid)]) || r.name || LOOP_NAMES[i % LOOP_NAMES.length];
          list.push({ slot: r.slot, id: "rt-" + r.slot, name: nm, calmMode: false });
        }
        if (list.length) return list;
      }
      if (state.loop) {
        return [
          { slot: 1, id: "rt-1", name: "Maple", calmMode: false },
          { slot: 2, id: "rt-2", name: "Pine", calmMode: false }
        ];
      }
      return [];
    }

    function openSnowballDoors(doorOpts) {
      var d = doorOpts || {};
      var AD = SD.ArenaDoors;
      if (!AD || typeof AD.mount !== "function") {
        var fallbackRes = { solo: true, mode: "coop", autoSteered: false, notice: "" };
        if (typeof d.onStart === "function") d.onStart("solo", fallbackRes, { session: null, mode: "coop", res: fallbackRes, solo: true, players: [] });
        return null;
      }
      var bd = openModalBackdrop("Snowball Arena");
      if (!bd) return null;
      state.drawerOpen = "doors";
      var localCalm = !!(SD.save && SD.save.settings && SD.save.settings.calmMode);
      var doorPlayers = gatherDoorPlayers(d);
      doorsCtrl = AD.mount(bd, {
        flag: readMpSnowballFlag({ loop: state.loop, mpSnowball: state.mpSnowball }),
        live: live,
        calmMode: localCalm,
        players: doorPlayers,
        reduceMotion: detectReduceMotion(SD),
        onClose: function () { closeModal(); if (typeof d.onClose === "function") d.onClose(); },
        onSelect: function (selMode, res) {
          closeModal();
          var session = null;
          if (!res.solo && SD.Session && typeof SD.Session.create === "function" && live) {
            try {
              if (state.activeSession && typeof state.activeSession.destroy === "function") state.activeSession.destroy();
              session = SD.Session.create({ live: live, mode: selMode, calmMode: localCalm });
              if (typeof session.sendLobby === "function") {
                session.sendLobby(selMode === "coop" ? "COOP" : "JOIN");
              }
              state.activeSession = session;
            } catch (e) { session = null; }
          }
          var launch = {
            session: session,
            mode: selMode,
            res: res,
            solo: !session || !!res.solo,
            autoSteered: !!res.autoSteered,
            notice: res.notice || "",
            players: doorPlayers
          };
          state.pendingLaunch = launch;
          if (typeof d.onStart === "function") d.onStart(selMode, res, launch);
        }
      });
      return doorsCtrl;
    }

    function takeSnowballLaunch() {
      var launch = state.pendingLaunch;
      state.pendingLaunch = null;
      if (launch && launch.session && state.activeSession === launch.session) {
        state.activeSession = null;
      }
      return launch;
    }

    async function loadInitial() {
      if (!SD.Houses) return;
      fetchPeopleNames();
      try {
        var listRes = await api.send("GET", "/neighborhoods");
        var list = (listRes && Array.isArray(listRes.streets)) ? listRes.streets : [];
        if (list.length) {
          SD.Houses.setStreets(list);
          state.streets = list;
          await switchStreet(list[0].id);
        } else {
          syncPill();
        }
      } catch (e) {
        if (SD.Houses.loadStreet) await SD.Houses.loadStreet(1, { saved: true, readOnly: true });
        syncPill();
      }
      if (!state.mounted) return;
      if (state.treeBonus > 0 && state.street) {
        var goal = Math.max(1, Math.floor(Number(state.street.tree_goal) || 20));
        state.street.tree_lights = Math.min(goal, (state.street.tree_lights || 0) + state.treeBonus);
        if (town && typeof town.setNeighborhoodTree === "function") {
          town.setNeighborhoodTree(state.street.tree_lights, goal);
        }
        syncPill();
      }
      if (typeof o.onReady === "function") {
        try { o.onReady(active); } catch (e) { /* ignore */ }
      }
    }

    function teardown(tOpts) {
      closeModal();
      state.mounted = false;
      if (socialCtrl && typeof socialCtrl.unmount === "function") {
        try { socialCtrl.unmount(); } catch (e) { /* ignore */ }
      }
      socialCtrl = null;
      var keepSession = !!(tOpts && tOpts.keepSession);
      if (!keepSession && state.activeSession && typeof state.activeSession.destroy === "function") {
        try { state.activeSession.destroy(); } catch (e) { /* ignore */ }
      }
      if (!keepSession) {
        state.activeSession = null;
        state.pendingLaunch = null;
      }
      if (town && typeof town.unmountNeighborhood === "function") {
        try { town.unmountNeighborhood(); } catch (e) { /* ignore */ }
      }
      if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      rootEl = pillEl = promptEl = null;
    }

    active = {
      state: function () {
        return {
          mounted: state.mounted,
          loop: state.loop,
          drawerOpen: state.drawerOpen,
          streetId: state.street ? state.street.neighborhood_id : null,
          layoutIdx: state.street ? state.street.layout_idx : null,
          occupiedLots: state.street ? state.street.occupied_lots : 0,
          freeLots: state.street ? state.street.free_lots : 0,
          treeLights: state.street ? state.street.tree_lights : 0,
          treeGoal: state.street ? state.street.tree_goal : 0,
          nearest: state.nearest,
          hasActiveSession: !!state.activeSession
        };
      },
      update: update,
      openSwitcher: openSwitcher,
      openPorch: openPorch,
      openMyPorch: openMyPorch,
      closeModal: closeModal,
      switchStreet: switchStreet,
      claimLot: doClaimLot,
      advanceTreeProgress: advanceTreeProgress,
      shouldShowSnowballDoors: shouldShowSnowballDoors,
      openSnowballDoors: openSnowballDoors,
      getActiveSession: function () { return state.activeSession; },
      takeSnowballLaunch: takeSnowballLaunch,
      triggerStreetEvent: function (ev) {
        if (!ev) return false;
        var SE = SD.StreetEvents;
        var kind = ev.kind || (SE && SE.KIND_NAMES && SE.KIND_NAMES[ev.k]) || ev.k;
        if (kind === "class_blizzard" && socialCtrl && typeof socialCtrl.startClassBlizzard === "function") {
          return socialCtrl.startClassBlizzard(ev);
        }
        if (town && typeof town.applyLiveEvent === "function") return town.applyLiveEvent(ev);
        return false;
      },
      startClassBlizzard: function (evOpts) {
        if (socialCtrl && typeof socialCtrl.startClassBlizzard === "function") {
          return socialCtrl.startClassBlizzard(evOpts);
        }
        return false;
      },
      getSocial: function () { return socialCtrl; },
      getSocialState: function () { return socialCtrl ? socialCtrl.getState() : { mounted: false }; },
      unmount: teardown
    };

    if (typeof window !== "undefined") {
      window.SD_NBHD_TEST = active;
    }

    syncPill();
    loadInitial();
    return active;
  }

  function unmount(opts) {
    if (active) {
      var prev = active;
      active = null;
      prev.unmount(opts);
    }
    if (typeof window !== "undefined" && window.SD_NBHD_TEST) {
      try { delete window.SD_NBHD_TEST; } catch (e) { window.SD_NBHD_TEST = undefined; }
    }
  }

  var api = {
    mount: mount,
    unmount: unmount,
    update: function (dt, lp) { if (active) active.update(dt, lp); },
    openSwitcher: function () { return active ? active.openSwitcher() : false; },
    openPorch: function (lot) { return active ? active.openPorch(lot) : false; },
    openMyPorch: function () { return active ? active.openMyPorch() : false; },
    closeModal: function () { if (active) active.closeModal(); },
    advanceTreeProgress: function (delta) { return active ? active.advanceTreeProgress(delta) : { lights: 0, goal: 0, reachedGoal: false, celebrated: false }; },
    shouldShowSnowballDoors: function () { return active ? active.shouldShowSnowballDoors() : false; },
    openSnowballDoors: function (opts) { return active ? active.openSnowballDoors(opts) : null; },
    getActiveSession: function () { return active ? active.getActiveSession() : null; },
    takeSnowballLaunch: function () { return active ? active.takeSnowballLaunch() : null; },
    triggerStreetEvent: function (ev) { return active ? active.triggerStreetEvent(ev) : false; },
    startClassBlizzard: function (opts) { return active ? active.startClassBlizzard(opts) : false; },
    getSocial: function () { return active ? active.getSocial() : null; },
    getSocialState: function () { return active ? active.getSocialState() : { mounted: false }; },
    getState: function () { return active ? active.state() : { mounted: false }; },
    createLoopMock: createLoopMock,
    layoutLabel: layoutLabel
  };

  if (typeof window !== "undefined" && window) {
    window.SD = window.SD || {};
    window.SD.NeighborhoodUI = api;
  } else if (root && root.window === root) {
    root.SD = root.SD || {};
    root.SD.NeighborhoodUI = api;
  }
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
