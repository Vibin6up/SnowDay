/* Neighborhoods & Live Street teacher panel (Wave 3 #2).
   Gated behind neighborhoods !== "off". Zero free text/chat, zero visible student levels, >=44px controls.
   Preserves the transparency note in both Visible and Invisible (Ghost) teacher modes. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, api, didIt, oops, toast, useS } from "./state.js";
import { Button, Icon, html } from "./ui.js";
import { Pick } from "./windows.js";

export const VIS_VISIBLE = 0;
export const VIS_INVISIBLE = 1;
export const TRANSPARENCY_NOTE = "Your teacher can see who is playing and where";

export const LAYOUT_OPTIONS = [
  [0, "Maple Crescent"],
  [1, "Pine Loop"],
  [2, "Aurora Lane"]
];

export function layoutLabel(idx) {
  const clean = normalizeLayoutIdx(idx);
  const found = LAYOUT_OPTIONS.find(([v]) => v === clean);
  return found ? found[1] : `Layout ${clean + 1}`;
}

export const EVENT_ACTIONS = [
  { act: "aurora", label: "Aurora", icon: "eye", ttl: 180 },
  { act: "tree_lighting", label: "Tree Lighting", icon: "home", ttl: 90 },
  { act: "goal_fireworks", label: "Fireworks", icon: "play", ttl: 120 },
  { act: "lantern_walk", label: "Lantern Walk", icon: "people", ttl: 240 },
  { act: "class_blizzard", label: "Class Blizzard", icon: "flake", ttl: 180 }
];

export const MOD_ACTIONS = [
  "eyes_up",
  "release",
  "quiet",
  "unquiet",
  "send_home",
  "gather",
  "aurora",
  "tree_lighting",
  "goal_fireworks",
  "lantern_walk",
  "class_blizzard"
];

const DEFAULT_TTL = {
  eyes_up: 300,
  release: 0,
  quiet: 300,
  unquiet: 0,
  send_home: 0,
  gather: 60,
  aurora: 180,
  tree_lighting: 90,
  goal_fireworks: 120,
  lantern_walk: 240,
  class_blizzard: 180
};

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const TAP_TARGET_STYLE = "min-height:44px;min-width:44px";

/** Resolve effective neighborhoods flag mode ("off" | "saved" | "live"). Defaults strictly to "off". */
export function resolveNeighborhoodsMode(room, boot) {
  const fromRoom = room && (room.flags || (room.info && room.info.flags));
  if (fromRoom && typeof fromRoom.neighborhoods === "string") return fromRoom.neighborhoods;
  const rawJson = room && room.info && room.info.flags_json;
  if (typeof rawJson === "string" && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed.neighborhoods === "string") return parsed.neighborhoods;
    } catch { /* ignore malformed override */ }
  }
  if (boot && boot.flags && typeof boot.flags.neighborhoods === "string") return boot.flags.neighborhoods;
  if (boot && typeof boot.neighborhoods === "string") return boot.neighborhoods;
  return "off";
}

/** True only when neighborhoods mode is "saved" or "live". */
export function isNeighborhoodsEnabled(modeOrRoom, boot) {
  const mode = typeof modeOrRoom === "string" ? modeOrRoom : resolveNeighborhoodsMode(modeOrRoom, boot);
  return mode === "saved" || mode === "live";
}

export function normalizeLayoutIdx(idx) {
  const n = Number(idx);
  if (!Number.isInteger(n) || n < 0 || n > 2) return 0;
  return n;
}

export function normalizeVis(vis) {
  return vis === VIS_INVISIBLE || vis === "1" || vis === "invisible" || vis === "ghost" || vis === true
    ? VIS_INVISIBLE
    : VIS_VISIBLE;
}

export function formatPresenceLabel(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  return n === 1 ? "1 neighbor here" : `${n} neighbors here`;
}

/** Filter out invisible ghost staff and strip any private level/email/free-text fields. */
export function filterVisiblePresence(people) {
  if (!Array.isArray(people)) return [];
  const out = [];
  for (const p of people) {
    if (!p || typeof p !== "object") continue;
    const role = p.role === "staff" ? "staff" : "student";
    const vis = role === "staff" ? normalizeVis(p.vis) : VIS_VISIBLE;
    if (role === "staff" && vis === VIS_INVISIBLE) continue;
    out.push({
      id: String(p.id || p.uid || ""),
      role,
      vis,
      badge: role === "staff" ? "staff_apple" : null,
      countsTowardCap: role !== "staff"
    });
  }
  return out;
}

/** Display student label respecting projector name-hiding mode. */
export function studentLabel(student, allStudents, hideNames) {
  if (!student) return "Student";
  if (!hideNames) return String(student.display_name || "Student");
  const ids = (Array.isArray(allStudents) ? allStudents : []).map((x) => x.id).sort();
  const idx = ids.indexOf(student.id);
  return idx >= 0 ? `Student ${idx + 1}` : "Student";
}

/** Build a validated zero-PII moderation payload for /internal/mod via PHP. */
export function buildModPayload({ cid, act, target = "all", ttl } = {}) {
  const cleanCid = typeof cid === "string" ? cid.trim() : "";
  if (!SAFE_ID_RE.test(cleanCid)) throw new Error("Valid class id is required.");
  if (!MOD_ACTIONS.includes(act)) throw new Error("Unsupported moderation action.");
  const secs = ttl === undefined || ttl === null ? DEFAULT_TTL[act] : Math.floor(Number(ttl));
  if (!Number.isFinite(secs) || secs < 0 || secs > 3600) throw new Error("Invalid duration.");
  if (target === "all" || target === null || target === undefined || target === "") {
    return { cid: cleanCid, all: true, act, ttl: secs };
  }
  const cleanTarget = String(target).trim();
  if (!SAFE_ID_RE.test(cleanTarget)) throw new Error("Valid student id is required.");
  return { cid: cleanCid, target: cleanTarget, act, ttl: secs };
}

/** Build a validated move-student-house payload (teacher move bypasses 60-min cooldown). */
export function buildMoveHousePayload({ nid, lotNo, maxLots = 10 } = {}) {
  const cleanNid = Math.floor(Number(nid));
  const cleanLot = Math.floor(Number(lotNo));
  const limit = Math.max(1, Math.min(30, Math.floor(Number(maxLots) || 10)));
  if (!Number.isInteger(cleanNid) || cleanNid < 1) throw new Error("Pick a street first.");
  if (!Number.isInteger(cleanLot) || cleanLot < 1 || cleanLot > limit) {
    throw new Error(`Lot must be between 1 and ${limit}.`);
  }
  return { neighborhood_id: cleanNid, lot_no: cleanLot };
}

/** Pure panel state factory for deterministic UI logic and unit testing. */
export function createStreetPanelState(initial = {}) {
  const streets = Array.isArray(initial.streets)
    ? initial.streets.map((s) => ({
      ...s,
      id: Number(s.id),
      seq: Number(s.seq) || 1,
      layout_idx: normalizeLayoutIdx(s.layout_idx),
      lots_count: Math.max(1, Number(s.lot_count ?? s.lots_count) || 10),
      occupied_lots: s.occupied_lots === undefined || s.occupied_lots === null ? null : Math.max(0, Number(s.occupied_lots) || 0),
      present_count: Math.max(0, Number(s.present_count) || 0)
    }))
    : [];
  const selectedNid = Number.isInteger(initial.selectedNid)
    ? initial.selectedNid
    : (streets[0] ? streets[0].id : 0);
  return {
    streets,
    selectedNid,
    activeNid: Number.isInteger(initial.activeNid) ? initial.activeNid : 0,
    vis: normalizeVis(initial.vis),
    eyesUp: Boolean(initial.eyesUp),
    quietAll: Boolean(initial.quietAll),
    quietTargets: Array.isArray(initial.quietTargets) ? [...initial.quietTargets] : [],
    moveStudentId: typeof initial.moveStudentId === "string" ? initial.moveStudentId : "",
    moveTargetNid: Number.isInteger(initial.moveTargetNid) ? initial.moveTargetNid : selectedNid,
    moveTargetLot: Number.isInteger(initial.moveTargetLot) ? initial.moveTargetLot : 1,
    transparencyNote: TRANSPARENCY_NOTE
  };
}

/** Pure state reducer handling street selection, layout change, ghost/visible mode, and moderation toggles. */
export function reduceStreetState(state, action) {
  if (!action || typeof action !== "object") return state;
  switch (action.type) {
    case "set_streets": {
      const next = createStreetPanelState({ ...state, streets: action.streets });
      if (state.streets.length && next.streets.some((s) => s.id === state.selectedNid)) {
        next.selectedNid = state.selectedNid;
      }
      if (!next.moveTargetNid && next.selectedNid) next.moveTargetNid = next.selectedNid;
      return next;
    }
    case "add_street": {
      const s = action.street;
      if (!s) return state;
      const item = {
        ...s,
        id: Number(s.id),
        seq: Number(s.seq) || (state.streets.length + 1),
        layout_idx: normalizeLayoutIdx(s.layout_idx),
        lots_count: Math.max(1, Number(s.lot_count ?? s.lots_count) || 10),
        occupied_lots: s.occupied_lots === undefined || s.occupied_lots === null ? null : Math.max(0, Number(s.occupied_lots) || 0),
        present_count: Math.max(0, Number(s.present_count) || 0)
      };
      const streets = state.streets.some((x) => x.id === item.id)
        ? state.streets.map((x) => (x.id === item.id ? item : x))
        : [...state.streets, item];
      return { ...state, streets, selectedNid: item.id, moveTargetNid: state.moveTargetNid || item.id };
    }
    case "select_street": {
      const nid = Number(action.nid) || 0;
      return { ...state, selectedNid: nid };
    }
    case "set_layout": {
      const nid = Number(action.nid);
      const layoutIdx = normalizeLayoutIdx(action.layout_idx);
      return {
        ...state,
        streets: state.streets.map((s) => (s.id === nid ? { ...s, layout_idx: layoutIdx } : s))
      };
    }
    case "set_vis":
      return { ...state, vis: normalizeVis(action.vis) };
    case "join_street":
      return {
        ...state,
        activeNid: Number(action.nid) || state.selectedNid,
        selectedNid: Number(action.nid) || state.selectedNid,
        vis: action.vis !== undefined ? normalizeVis(action.vis) : state.vis
      };
    case "set_eyes_up":
      return { ...state, eyesUp: Boolean(action.on) };
    case "set_quiet": {
      const target = action.target || "all";
      if (target === "all") {
        return { ...state, quietAll: Boolean(action.on) };
      }
      const next = new Set(state.quietTargets);
      if (action.on) next.add(String(target)); else next.delete(String(target));
      return { ...state, quietTargets: [...next] };
    }
    case "set_move":
      return {
        ...state,
        moveStudentId: action.studentId !== undefined ? String(action.studentId) : state.moveStudentId,
        moveTargetNid: action.nid !== undefined ? (Number(action.nid) || 0) : state.moveTargetNid,
        moveTargetLot: action.lotNo !== undefined ? Math.max(1, Math.min(30, Number(action.lotNo) || 1)) : state.moveTargetLot
      };
    default:
      return state;
  }
}

function getStreetClient(cid) {
  if (!api || typeof api.more !== "function") return null;
  if (!api.streets) {
    Object.assign(api, {
      streets: api.more((call) => ({
        list: (classId) => call("GET", `/neighborhoods?class=${encodeURIComponent(classId)}`),
        setLayout: (classId, nid, layoutIdx) => call(
          "PATCH",
          `/teacher/classes/${encodeURIComponent(classId)}/neighborhoods/${encodeURIComponent(nid)}/layout`,
          { layout_idx: normalizeLayoutIdx(layoutIdx) }
        ),
        openStreet: (classId) => call("POST", `/teacher/classes/${encodeURIComponent(classId)}/neighborhoods`, {}),
        ticket: (classId, nid, vis) => call(
          "POST",
          `/rt/ticket?class=${encodeURIComponent(classId)}`,
          { neighborhood_id: nid, vis: normalizeVis(vis) }
        ),
        mod: (classId, payload) => call(
          "POST",
          `/teacher/classes/${encodeURIComponent(classId)}/mod`,
          payload
        ),
        moveHouse: (classId, sid, payload) => call(
          "POST",
          `/teacher/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(sid)}/house/move`,
          payload
        )
      }))
    });
  }
  return cid ? api.streets : null;
}

/**
 * "Neighborhoods & Live Street" teacher panel.
 * Renders null when neighborhoods === "off".
 */
export function LiveStreet({
  canEdit = true,
  room: roomProp = null,
  flags = null,
  onListStreets = null,
  onSetLayout = null,
  onOpenStreet = null,
  onJoinStreet = null,
  onModAction = null,
  onMoveHouse = null
}) {
  const s = useS();
  const room = roomProp || s.room;
  const effectiveRoom = flags ? { ...(room || {}), flags } : room;
  const mode = resolveNeighborhoodsMode(effectiveRoom, s.boot);

  const [state, setState] = useState(() => createStreetPanelState());
  const [loading, setLoading] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState("all");
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const cid = room && room.cid ? room.cid : (room && room.info ? room.info.id : "");
  const activeStudents = ((room && room.students) || []).filter((x) => x.status === "active");

  useEffect(() => {
    if (!isNeighborhoodsEnabled(mode) || !cid) return;
    let alive = true;
    const load = async () => {
      setLoading(true);
      try {
        const client = getStreetClient(cid);
        const res = onListStreets
          ? await onListStreets(cid)
          : (client ? await client.list(cid) : { streets: [] });
        if (!alive || !mounted.current) return;
        const streets = Array.isArray(res) ? res : (res && res.streets) || [];
        setState((prev) => reduceStreetState(prev, { type: "set_streets", streets }));
      } catch (e) {
        if (alive && mounted.current) oops(e);
      } finally {
        if (alive && mounted.current) setLoading(false);
      }
    };
    load();
    return () => { alive = false; };
  }, [mode, cid]);

  if (!isNeighborhoodsEnabled(mode)) return null;

  const isLive = mode === "live";
  const currentStreet = state.streets.find((x) => x.id === state.selectedNid) || null;
  const moveStreet = state.streets.find((x) => x.id === state.moveTargetNid) || currentStreet;
  const maxLots = moveStreet ? moveStreet.lots_count : 10;

  const sendMod = async (act, target = "all", ttl) => {
    try {
      const payload = buildModPayload({ cid, act, target, ttl });
      const client = getStreetClient(cid);
      if (onModAction) await onModAction(payload);
      else if (client) await client.mod(cid, payload);
      else throw new Error("Live moderation is unavailable right now.");

      if (act === "eyes_up") setState((prev) => reduceStreetState(prev, { type: "set_eyes_up", on: true }));
      if (act === "release") setState((prev) => reduceStreetState(prev, { type: "set_eyes_up", on: false }));
      if (act === "quiet") setState((prev) => reduceStreetState(prev, { type: "set_quiet", target, on: true }));
      if (act === "unquiet") setState((prev) => reduceStreetState(prev, { type: "set_quiet", target, on: false }));

      const msg = {
        eyes_up: "Eyes up sent to the street.",
        release: "Students can play again.",
        quiet: target === "all" ? "Quiet mode is on for the street." : "Quiet mode is on for that student.",
        unquiet: target === "all" ? "Quiet mode is off for the street." : "Quiet mode is off for that student.",
        gather: "Gather at the Neighborhood Tree sent.",
        send_home: "Sent home.",
        aurora: "Aurora event started on the street!",
        tree_lighting: "Tree Lighting started on the street!",
        goal_fireworks: "Fireworks started on the street!",
        lantern_walk: "Lantern Walk started on the street!",
        class_blizzard: "Class Blizzard started on the street!"
      }[act];
      didIt(msg);
    } catch (e) {
      oops(e);
    }
  };

  const changeLayout = async (nid, layoutIdx) => {
    const clean = normalizeLayoutIdx(layoutIdx);
    try {
      const client = getStreetClient(cid);
      if (onSetLayout) await onSetLayout(cid, nid, clean);
      else if (client) await client.setLayout(cid, nid, clean);
      setState((prev) => reduceStreetState(prev, { type: "set_layout", nid, layout_idx: clean }));
      didIt(`Street switched to ${layoutLabel(clean)}.`);
    } catch (e) {
      oops(e);
    }
  };

  const openAnother = async () => {
    try {
      const client = getStreetClient(cid);
      const created = onOpenStreet
        ? await onOpenStreet(cid)
        : (client ? await client.openStreet(cid) : null);
      if (created) {
        const street = created.street || created;
        setState((prev) => reduceStreetState(prev, { type: "add_street", street }));
        didIt("Opened a new street.");
      }
    } catch (e) {
      oops(e);
    }
  };

  const joinStreet = async (nid) => {
    const vis = normalizeVis(state.vis);
    try {
      const client = getStreetClient(cid);
      const res = onJoinStreet
        ? await onJoinStreet({ cid, nid, vis })
        : (client ? await client.ticket(cid, nid, vis) : null);
      setState((prev) => reduceStreetState(prev, { type: "join_street", nid, vis }));
      toast(vis === VIS_INVISIBLE
        ? "Joined in Invisible (Ghost) mode."
        : "Joined visibly. Students hear a gentle chime.");
      return res;
    } catch (e) {
      oops(e);
      return null;
    }
  };

  const moveStudentHouse = async () => {
    if (!state.moveStudentId) {
      toast("Choose a student first.", { kind: "bad" });
      return;
    }
    try {
      const payload = buildMoveHousePayload({
        nid: state.moveTargetNid || state.selectedNid,
        lotNo: state.moveTargetLot,
        maxLots
      });
      const client = getStreetClient(cid);
      if (onMoveHouse) await onMoveHouse(cid, state.moveStudentId, payload);
      else if (client) await client.moveHouse(cid, state.moveStudentId, payload);
      didIt(`House moved to Lot ${payload.lot_no}.`);
    } catch (e) {
      oops(e);
    }
  };

  const quietTarget = selectedStudent !== "all" && activeStudents.some((st) => st.id === selectedStudent)
    ? selectedStudent
    : "all";
  const isTargetQuiet = quietTarget === "all"
    ? state.quietAll
    : state.quietTargets.includes(quietTarget);

  return html`<section class="card set-group live-street" aria-labelledby="live-street-title">
    <div class="row" style="justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div>
        <h2 id="live-street-title">Neighborhoods &amp; Live Street</h2>
        <p class="hint" data-live-transparency="true"><${Icon} n="info" s="16" /> ${TRANSPARENCY_NOTE}</p>
      </div>
      <span class=${isLive ? "pill" : "pill warm"} role="status">${isLive ? "Live street" : "Saved street"}</span>
    </div>

    <div class="set-row" style="margin-top:12px">
      <div class="set-text">
        <p class="set-name">How you join the street</p>
        <p class="hint">${state.vis === VIS_INVISIBLE
          ? "Ghost mode: no chime, toast, avatar, tag, map dot, or picker entry. You can still see who is playing and use moderation controls."
          : "Visible mode: students see your teacher badge and hear a gentle chime once when you enter."}</p>
      </div>
      <div class="set-do">
        <${Pick}
          label="Teacher join visibility"
          value=${state.vis}
          disabled=${!canEdit}
          options=${[[VIS_VISIBLE, "Visible"], [VIS_INVISIBLE, "Invisible (Ghost)"]]}
          onPick=${(v) => setState((prev) => reduceStreetState(prev, { type: "set_vis", vis: v }))}
        />
      </div>
    </div>

    <div class="row" style="justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:16px 0 8px">
      <h3>Streets</h3>
      <${Button} icon="plus" disabled=${!canEdit} style=${TAP_TARGET_STYLE} onClick=${openAnother}>Open another street</${Button}>
    </div>

    ${loading && !state.streets.length
      ? html`<p class="hint" role="status">Loading streets…</p>`
      : state.streets.length === 0
        ? html`<p class="hint">No streets yet. Open a street to get started.</p>`
        : html`<div class="street-list" role="list" aria-label="Class streets">
          ${state.streets.map((st) => {
            const label = st.name || `Street ${st.seq}`;
            const joined = state.activeNid === st.id;
            return html`<div class="set-row tall" role="listitem" key=${st.id} style="gap:12px;flex-wrap:wrap">
              <div class="set-text">
                <p class="set-name">${label}${joined ? html` <span class="pill">Joined${state.vis === VIS_INVISIBLE ? " · Ghost" : ""}</span>` : null}</p>
                <p class="hint">${formatPresenceLabel(st.present_count)} · ${st.occupied_lots !== null ? `${st.occupied_lots}/${st.lots_count} lots` : `${st.lots_count} lots`}</p>
              </div>
              <div class="set-do" style="gap:8px;flex-wrap:wrap">
                <${Pick}
                  label=${`${label} layout`}
                  value=${st.layout_idx}
                  disabled=${!canEdit}
                  options=${LAYOUT_OPTIONS}
                  onPick=${(idx) => changeLayout(st.id, idx)}
                />
                <${Button}
                  kind=${joined ? "" : "main"}
                  icon=${state.vis === VIS_INVISIBLE ? "eyeoff" : "eye"}
                  disabled=${!canEdit || !isLive}
                  style=${TAP_TARGET_STYLE}
                  onClick=${() => joinStreet(st.id)}
                >${joined ? "Switch mode" : "Join street"}</${Button}>
              </div>
            </div>`;
          })}
        </div>`}

    <div class="set-group" style="margin-top:20px;padding-top:16px;border-top:1px solid rgba(0,0,0,0.08)">
      <h3>Live controls</h3>
      <p class="hint">Quick, calm tools for your class. No chat or student levels are shown here.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
        <${Button}
          kind=${state.eyesUp ? "" : "main"}
          icon="eye"
          disabled=${!canEdit || !isLive}
          style=${TAP_TARGET_STYLE}
          onClick=${() => sendMod("eyes_up", "all")}
        >Eyes Up</${Button}>
        <${Button}
          icon="play"
          disabled=${!canEdit || !isLive}
          style=${TAP_TARGET_STYLE}
          onClick=${() => sendMod("release", "all")}
        >Release</${Button}>
        <${Button}
          icon="people"
          disabled=${!canEdit || !isLive}
          style=${TAP_TARGET_STYLE}
          onClick=${() => sendMod("gather", "all")}
        >Gather at Tree</${Button}>
      </div>

      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px" role="group" aria-label="Class events">
        ${EVENT_ACTIONS.map((ev) => html`<${Button}
          key=${ev.act}
          kind=${ev.act === "class_blizzard" ? "main" : ""}
          icon=${ev.icon}
          disabled=${!canEdit || !isLive}
          style=${TAP_TARGET_STYLE}
          onClick=${() => sendMod(ev.act, "all", ev.ttl)}
        >${ev.label}</${Button}>`)}
      </div>

      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px">
        <label class="field" style="min-width:180px">
          <span>Quiet target</span>
          <select
            aria-label="Quiet target"
            style=${TAP_TARGET_STYLE}
            value=${selectedStudent}
            disabled=${!canEdit || !isLive}
            onChange=${(e) => setSelectedStudent(e.currentTarget.value)}
          >
            <option value="all">Whole street</option>
            ${activeStudents.map((st) => html`<option key=${st.id} value=${st.id}>${studentLabel(st, activeStudents, s.hide)}</option>`)}
          </select>
        </label>
        <${Button}
          icon="eyeoff"
          disabled=${!canEdit || !isLive}
          style=${TAP_TARGET_STYLE}
          onClick=${() => sendMod("quiet", quietTarget)}
        >${isTargetQuiet ? "Keep Quiet" : "Quiet"}</${Button}>
        <${Button}
          icon="check"
          disabled=${!canEdit || !isLive}
          style=${TAP_TARGET_STYLE}
          onClick=${() => sendMod("unquiet", quietTarget)}
        >Unquiet</${Button}>
        <${Button}
          icon="home"
          disabled=${!canEdit || !isLive}
          style=${TAP_TARGET_STYLE}
          onClick=${() => sendMod("send_home", quietTarget)}
        >Send Home</${Button}>
      </div>
    </div>

    <div class="set-group" style="margin-top:20px;padding-top:16px;border-top:1px solid rgba(0,0,0,0.08)">
      <h3>Move Student House</h3>
      <p class="hint">Teacher moves bypass the 60-minute house move cooldown.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end;margin-top:10px">
        <label class="field" style="min-width:160px">
          <span>Student</span>
          <select
            aria-label="Student to move"
            style=${TAP_TARGET_STYLE}
            value=${state.moveStudentId}
            disabled=${!canEdit}
            onChange=${(e) => setState((prev) => reduceStreetState(prev, { type: "set_move", studentId: e.currentTarget.value }))}
          >
            <option value="">Choose a student…</option>
            ${activeStudents.map((st) => html`<option key=${st.id} value=${st.id}>${studentLabel(st, activeStudents, s.hide)}</option>`)}
          </select>
        </label>
        <label class="field" style="min-width:150px">
          <span>Target street</span>
          <select
            aria-label="Target street"
            style=${TAP_TARGET_STYLE}
            value=${String(state.moveTargetNid || "")}
            disabled=${!canEdit || state.streets.length === 0}
            onChange=${(e) => setState((prev) => reduceStreetState(prev, { type: "set_move", nid: Number(e.currentTarget.value) }))}
          >
            ${state.streets.map((st) => html`<option key=${st.id} value=${String(st.id)}>${st.name || `Street ${st.seq}`}</option>`)}
          </select>
        </label>
        <label class="field" style="width:96px">
          <span>Lot (1–${maxLots})</span>
          <input
            type="number"
            min="1"
            max=${String(maxLots)}
            aria-label="Target lot number"
            style=${TAP_TARGET_STYLE}
            value=${String(state.moveTargetLot)}
            disabled=${!canEdit}
            onInput=${(e) => setState((prev) => reduceStreetState(prev, { type: "set_move", lotNo: Number(e.currentTarget.value) }))}
          />
        </label>
        <${Button}
          icon="home"
          disabled=${!canEdit || !state.moveStudentId || state.streets.length === 0}
          style=${TAP_TARGET_STYLE}
          onClick=${moveStudentHouse}
        >Move House</${Button}>
      </div>
    </div>
  </section>`;
}

export default LiveStreet;
