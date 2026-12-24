/* Tests for js/net/teacher_mod.js and teach/js/live_street.js helper state logic. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// Load classic IIFE js/net/teacher_mod.js into an isolated window.SD context.
const modSource = fs.readFileSync(new URL("../js/net/teacher_mod.js", import.meta.url), "utf8");
const win = { SD: {} };
vm.runInNewContext(modSource, {
  window: win,
  Uint8Array,
  DataView,
  ArrayBuffer,
  Set,
  Map,
  Date,
  Object,
  Number,
  String,
  Boolean,
  Math,
  Error,
  TypeError,
  RangeError,
  JSON
});
const TeacherMod = win.SD.TeacherMod;

// Install minimal browser globals so teach/js/live_street.js can import teach/js/state.js cleanly in Node.
const noop = () => {};
globalThis.location = { origin: "https://snowday.example", pathname: "/teach/", search: "", hash: "" };
globalThis.history = { replaceState: noop };
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.setInterval = () => 0;
globalThis.clearInterval = noop;
delete globalThis.BroadcastChannel;
globalThis.self = globalThis;
globalThis.document = {
  hidden: false,
  activeElement: null,
  body: null,
  head: { append: noop },
  addEventListener: noop,
  removeEventListener: noop,
  createElement: () => ({}),
  getElementById: () => null,
  querySelector: () => null
};

const LiveStreetMod = await import("../teach/js/live_street.js");

function makeSig(seedByte = 0xA5) {
  const sig = new Uint8Array(16);
  for (let i = 0; i < 16; i++) sig[i] = (seedByte + i * 7) & 0xFF;
  return sig;
}

function makeFakeDom() {
  const appended = [];
  let active = { id: "play-btn", isConnected: true, focused: false, focus() { this.focused = true; active = this; } };
  function makeNode(tag) {
    const attrs = new Map();
    const listeners = new Map();
    const node = {
      tag,
      id: "",
      textContent: "",
      style: {},
      children: [],
      parentNode: null,
      isConnected: false,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      appendChild(child) {
        child.parentNode = node;
        child.isConnected = true;
        node.children.push(child);
        return child;
      },
      removeChild(child) {
        const idx = node.children.indexOf(child);
        if (idx >= 0) node.children.splice(idx, 1);
        child.parentNode = null;
        child.isConnected = false;
      },
      addEventListener(type, fn) { listeners.set(type, fn); },
      removeEventListener(type) { listeners.delete(type); },
      dispatchKey(key) {
        const fn = listeners.get("keydown");
        const ev = { key, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
        if (fn) fn(ev);
        return ev;
      },
      focus() { active = node; }
    };
    return node;
  }
  const body = {
    children: appended,
    appendChild(child) {
      child.parentNode = body;
      child.isConnected = true;
      appended.push(child);
      return child;
    },
    removeChild(child) {
      const idx = appended.indexOf(child);
      if (idx >= 0) appended.splice(idx, 1);
      child.parentNode = null;
      child.isConnected = false;
    }
  };
  return {
    body,
    appended,
    get activeElement() { return active; },
    createElement: makeNode,
    getPrevFocus: () => active,
    setPrevFocus: (el) => { active = el; }
  };
}

function makeSignedFrame(kind, id, { dur = 0, arg = 0, seed = 42, t0 = 1000, sigByte = 0x33 } = {}) {
  return TeacherMod.encodeEventFrame({ k: kind, id, seed, t0, dur, arg, sig: makeSig(sigByte) });
}

test("0x8B EVENT frame encode/decode round-trip and signature rejection", () => {
  const frame = makeSignedFrame(TeacherMod.EVENT_KIND.EYES_UP, 99, { dur: 120, arg: 1, seed: 777, t0: 5555 });
  assert.equal(frame.byteLength, 33);
  const parsed = TeacherMod.parseEventFrame(frame);
  assert.ok(parsed);
  assert.equal(parsed.op, 0x8B);
  assert.equal(parsed.k, TeacherMod.EVENT_KIND.EYES_UP);
  assert.equal(parsed.id, 99);
  assert.equal(parsed.seed, 777);
  assert.equal(parsed.t0, 5555);
  assert.equal(parsed.dur, 120);
  assert.equal(parsed.arg, 1);
  assert.equal(parsed.sig.byteLength, 16);

  // Rejects bad length / bad opcode
  assert.equal(TeacherMod.parseEventFrame(new Uint8Array(32)), null);
  const badOp = frame.slice();
  badOp[0] = 0x81;
  assert.equal(TeacherMod.parseEventFrame(badOp), null);

  // Controller rejects all-zero sig and failed verifier
  const ctrl = TeacherMod.createController({
    document: null,
    verifySig: () => false
  });
  assert.equal(ctrl.handleEvent(frame).reason, "bad_sig");
  const zeroSigFrame = TeacherMod.encodeEventFrame({ k: 10, id: 1, seed: 0, t0: 0, dur: 0, arg: 0, sig: new Uint8Array(16) });
  const ctrlAllow = TeacherMod.createController({ document: null, verifySig: () => true });
  assert.equal(ctrlAllow.handleEvent(zeroSigFrame).reason, "bad_sig");
});

test("eyes_up shows gentle overlay with focus lock, reduceMotion, optional voice cue, and release restores focus", () => {
  const dom = makeFakeDom();
  const startBtn = dom.activeElement;
  const paused = [];
  const ducked = [];
  const spoken = [];
  const ctrl = TeacherMod.createController({
    document: dom,
    reduceMotion: true,
    verifySig: () => true,
    setTimeout: () => 1,
    clearTimeout: noop,
    hooks: {
      onPause: (v) => paused.push(v),
      onAudioDuck: (v) => ducked.push(v),
      speak: (t) => spoken.push(t)
    }
  });

  // arg=1 requests optional voice cue
  const res = ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.EYES_UP, 1, { dur: 60, arg: 1 }));
  assert.equal(res.handled, true);
  assert.equal(res.act, "eyes_up");
  assert.equal(ctrl.isEyesUp(), true);
  assert.deepEqual(paused, [true]);
  assert.deepEqual(ducked, [true]);
  assert.equal(spoken.length, 1);

  assert.equal(dom.appended.length, 1);
  const overlay = dom.appended[0];
  assert.equal(overlay.getAttribute("role"), "dialog");
  assert.equal(overlay.getAttribute("aria-modal"), "true");
  assert.equal(overlay.getAttribute("data-reduce-motion"), "true");
  assert.equal(overlay.style.transition, "none");
  assert.equal(dom.activeElement, overlay);

  // Student cannot dismiss via Escape or tab out
  const esc = overlay.dispatchKey("Escape");
  assert.equal(esc.prevented, true);
  assert.equal(esc.stopped, true);
  assert.equal(dom.appended.length, 1);

  // Replay of same event id ignored
  assert.equal(ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.EYES_UP, 1, { dur: 60, arg: 1 })).reason, "replay");
  assert.equal(spoken.length, 1);

  // Release removes overlay and restores focus
  const rel = ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.RELEASE, 2));
  assert.equal(rel.handled, true);
  assert.equal(rel.act, "release");
  assert.equal(ctrl.isEyesUp(), false);
  assert.equal(dom.appended.length, 0);
  assert.equal(dom.activeElement, startBtn);
  assert.deepEqual(paused, [true, false]);
  assert.deepEqual(ducked, [true, false]);

  // Explicit voiceCue: false suppresses spoken cue even when arg bit 0 is set
  const mutedSpoken = [];
  const mutedCtrl = TeacherMod.createController({
    document: null,
    voiceCue: false,
    verifySig: () => true,
    setTimeout: () => 1,
    clearTimeout: noop,
    hooks: { speak: (t) => mutedSpoken.push(t) }
  });
  mutedCtrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.EYES_UP, 3, { arg: 1 }));
  assert.equal(mutedSpoken.length, 0);
});

test("quiet and unquiet are strictly silent without shaming, overlay, chime, or toast", () => {
  const dom = makeFakeDom();
  let chimes = 0;
  let toasts = 0;
  let spoken = 0;
  const quietEvents = [];
  const ctrl = TeacherMod.createController({
    document: dom,
    voiceCue: true,
    verifySig: () => true,
    setTimeout: () => 1,
    clearTimeout: noop,
    hooks: {
      playChime: () => { chimes++; },
      onToast: () => { toasts++; },
      speak: () => { spoken++; },
      onQuietChange: (q) => quietEvents.push(q)
    }
  });

  const qRes = ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.QUIET, 10, { dur: 300, arg: 1 }));
  assert.equal(qRes.handled, true);
  assert.equal(ctrl.isQuiet(), true);
  assert.equal(ctrl.shouldRelaySocial(), false);
  assert.equal(ctrl.shouldShowLocalEmote(), true);
  assert.equal(chimes, 0);
  assert.equal(toasts, 0);
  assert.equal(spoken, 0);
  assert.equal(dom.appended.length, 0);

  const uRes = ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.UNQUIET, 11));
  assert.equal(uRes.handled, true);
  assert.equal(ctrl.isQuiet(), false);
  assert.equal(ctrl.shouldRelaySocial(), true);
  assert.equal(chimes, 0);
  assert.equal(toasts, 0);
  assert.equal(spoken, 0);
  assert.equal(dom.appended.length, 0);
  assert.deepEqual(quietEvents, [true, false]);
});

test("send_home, gather, and kick dispatch cleanly; non-mod ambient events are ignored", () => {
  const sentHome = [];
  const gathered = [];
  const kicked = [];
  const ctrl = TeacherMod.createController({
    document: null,
    verifySig: () => true,
    setTimeout: () => 1,
    clearTimeout: noop,
    hooks: {
      onSendHome: (info) => sentHome.push(info),
      onGather: (info) => gathered.push(info),
      onKick: (info) => kicked.push(info)
    }
  });

  assert.equal(ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.SANTA, 20)).reason, "non_mod");
  assert.equal(ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.SEND_HOME, 21, { seed: 5 })).act, "send_home");
  assert.equal(ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.GATHER, 22, { dur: 45, seed: 9 })).act, "gather");
  assert.equal(ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.KICK, 23, { arg: 2 })).act, "kick");

  assert.equal(sentHome[0].target, "home");
  assert.equal(gathered[0].target, "neighborhood_tree");
  assert.equal(gathered[0].dur, 45);
  assert.equal(kicked[0].arg, 2);
});

test("strict Invisible Ghost Mode (vis=1): zero chime, zero toast, zero avatar/tag/map dot/picker entry, still receives events and moderates", async () => {
  const dom = makeFakeDom();
  let chimes = 0;
  const toasts = [];
  const modCalls = [];
  const ctrl = TeacherMod.createController({
    document: dom,
    role: "staff",
    uid: "staff_0001",
    cid: "cls_1001",
    nid: 7,
    vis: TeacherMod.VIS_INVISIBLE,
    verifySig: () => true,
    modApi: async (payload) => { modCalls.push(payload); return { ok: true }; },
    hooks: {
      playChime: () => { chimes++; },
      onToast: (t) => toasts.push(t)
    }
  });

  const enter = ctrl.enterStreet(7, TeacherMod.VIS_INVISIBLE);
  assert.equal(enter.visible, false);
  assert.equal(enter.chimed, false);
  assert.equal(enter.toasted, false);
  assert.equal(chimes, 0);
  assert.equal(toasts.length, 0);
  assert.equal(dom.appended.length, 0);
  assert.equal(ctrl.getTeacherAvatar("staff_0001"), null);
  assert.equal(ctrl.shouldRenderFootprints("staff_0001"), false);
  assert.equal(ctrl.wand.isVisible(), false);
  assert.equal(ctrl.wand.canModerate(), true);

  const rawPeople = [
    { id: "stu_1", role: "student", x: 1, z: 2, home_lot: 1, q_grade_math: 2, email: "x@school.example" },
    { id: "staff_0001", role: "staff", vis: 1, x: 3, z: 4 }
  ];
  assert.equal(ctrl.getMapDots(rawPeople).length, 1);
  assert.equal(ctrl.getMapDots(rawPeople)[0].uid, "stu_1");
  const picker = ctrl.getPickerEntries(rawPeople);
  assert.equal(picker.length, 1);
  assert.equal("q_grade_math" in picker[0], false);
  assert.equal("email" in picker[0], false);

  // Ghost teacher still receives 0x8B EVENT and can invoke audited mod actions
  assert.equal(ctrl.handleEvent(makeSignedFrame(TeacherMod.EVENT_KIND.GATHER, 30, { dur: 30 })).handled, true);
  await ctrl.wand.eyesUp(180);
  assert.deepEqual({ ...modCalls[0] }, { cid: "cls_1001", all: true, act: "eyes_up", ttl: 180 });
  assert.equal(chimes, 0);
  assert.equal(toasts.length, 0);
});

test("Visible Mode (vis=0) emits chime once on street entry, marks staff badge, and non-staff cannot become ghost", async () => {
  const dom = makeFakeDom();
  let chimes = 0;
  const toasts = [];
  const ctrl = TeacherMod.createController({
    document: dom,
    role: "staff",
    uid: "staff_0002",
    cid: "cls_1001",
    nid: 3,
    vis: TeacherMod.VIS_VISIBLE,
    verifySig: () => true,
    modApi: async (p) => ({ ok: true, p }),
    hooks: {
      playChime: () => { chimes++; },
      onToast: (t) => toasts.push(t)
    }
  });

  const first = ctrl.enterStreet(3, TeacherMod.VIS_VISIBLE);
  assert.equal(first.visible, true);
  assert.equal(first.chimed, true);
  assert.equal(first.toasted, true);
  assert.equal(chimes, 1);
  assert.deepEqual(toasts, ["Your teacher is here"]);

  // Repeated presence update on same street must NOT chime again
  const repeat = ctrl.onTeacherPresence({ uid: "staff_0002", nid: 3, role: "staff", vis: 0, action: "move", x: 4, z: 5 });
  assert.equal(repeat.chimed, false);
  assert.equal(repeat.toasted, false);
  assert.equal(chimes, 1);

  const av = ctrl.getTeacherAvatar("staff_0002");
  assert.equal(av.badge, "staff_apple");
  assert.equal(av.countsTowardCap, false);
  assert.equal(av.hasHouse, false);
  assert.equal(ctrl.wand.isVisible(), true);
  assert.equal(ctrl.getMapDots([]).length, 1);
  assert.equal(ctrl.getPickerEntries([]).length, 1);

  // Switching to ghost strips avatar immediately without toast/chime; switching back chimes once
  ctrl.setMode(TeacherMod.VIS_INVISIBLE);
  assert.equal(ctrl.getTeacherAvatar("staff_0002"), null);
  assert.equal(ctrl.getMapDots([]).length, 0);
  assert.equal(chimes, 1);
  ctrl.setMode(TeacherMod.VIS_VISIBLE);
  assert.equal(chimes, 2);

  // Non-staff role strictly forced to vis=0 and blocked from mod API
  const stuCtrl = TeacherMod.createController({ document: null, role: "student", vis: 1, cid: "cls_1001" });
  assert.equal(stuCtrl.isGhost(), false);
  assert.equal(stuCtrl.getStatus().vis, 0);
  await assert.rejects(() => stuCtrl.wand.eyesUp(60));

  // Free text or student levels strictly rejected by wand validator
  assert.throws(() => TeacherMod.validateModPayload({ cid: "cls_1001", all: true, act: "eyes_up", message: "hello" }));
  assert.throws(() => TeacherMod.validateModPayload({ cid: "cls_1001", all: true, act: "quiet", q_grade: 2 }));
});

test("live_street.js panel helpers: flag gating, layout/ghost state, transparency note, mod & move payloads", () => {
  // Feature-flag gating
  assert.equal(LiveStreetMod.resolveNeighborhoodsMode(null, null), "off");
  assert.equal(LiveStreetMod.isNeighborhoodsEnabled("off"), false);
  assert.equal(LiveStreetMod.isNeighborhoodsEnabled("saved"), true);
  assert.equal(LiveStreetMod.isNeighborhoodsEnabled("live"), true);
  assert.equal(LiveStreetMod.resolveNeighborhoodsMode({ info: { flags_json: '{"neighborhoods":"live"}' } }, { flags: { neighborhoods: "off" } }), "live");
  assert.equal(LiveStreetMod.resolveNeighborhoodsMode({ info: {} }, { flags: { neighborhoods: "saved" } }), "saved");

  // Transparency note invariant preserved in both modes
  assert.equal(LiveStreetMod.TRANSPARENCY_NOTE, "Your teacher can see who is playing and where");

  // State transitions: layout selector, open another street, ghost toggle, eyes up, quiet
  let st = LiveStreetMod.createStreetPanelState({
    streets: [{ id: 1, seq: 1, layout_idx: 0, lots_count: 10, present_count: 4 }],
    vis: 0
  });
  assert.equal(st.transparencyNote, LiveStreetMod.TRANSPARENCY_NOTE);
  st = LiveStreetMod.reduceStreetState(st, { type: "set_layout", nid: 1, layout_idx: 2 });
  assert.equal(st.streets[0].layout_idx, 2);
  st = LiveStreetMod.reduceStreetState(st, { type: "add_street", street: { id: 2, seq: 2, layout_idx: 1, lots_count: 10, present_count: 0 } });
  assert.equal(st.streets.length, 2);
  assert.equal(st.selectedNid, 2);
  st = LiveStreetMod.reduceStreetState(st, { type: "set_vis", vis: 1 });
  assert.equal(st.vis, 1);
  assert.equal(st.transparencyNote, LiveStreetMod.TRANSPARENCY_NOTE);
  st = LiveStreetMod.reduceStreetState(st, { type: "join_street", nid: 2, vis: 1 });
  assert.equal(st.activeNid, 2);
  st = LiveStreetMod.reduceStreetState(st, { type: "set_eyes_up", on: true });
  assert.equal(st.eyesUp, true);
  st = LiveStreetMod.reduceStreetState(st, { type: "set_quiet", target: "stu_1", on: true });
  assert.deepEqual(st.quietTargets, ["stu_1"]);
  st = LiveStreetMod.reduceStreetState(st, { type: "set_quiet", target: "stu_1", on: false });
  assert.deepEqual(st.quietTargets, []);

  // Presence filtering strips ghost staff and private fields
  const visPeople = LiveStreetMod.filterVisiblePresence([
    { id: "stu_1", role: "student", q_grade_math: 3 },
    { id: "staff_ghost", role: "staff", vis: 1 }
  ]);
  assert.equal(visPeople.length, 1);
  assert.equal("q_grade_math" in visPeople[0], false);

  // Student label honors projector hideNames
  const all = [{ id: "a", display_name: "Kid One" }, { id: "b", display_name: "Kid Two" }];
  assert.equal(LiveStreetMod.studentLabel(all[1], all, true), "Student 2");
  assert.equal(LiveStreetMod.studentLabel(all[1], all, false), "Kid Two");

  // Payload builders
  assert.deepEqual(LiveStreetMod.buildModPayload({ cid: "cls_1", act: "gather" }), { cid: "cls_1", all: true, act: "gather", ttl: 60 });
  assert.deepEqual(LiveStreetMod.buildModPayload({ cid: "cls_1", act: "quiet", target: "stu_9" }), { cid: "cls_1", target: "stu_9", act: "quiet", ttl: 300 });
  assert.throws(() => LiveStreetMod.buildModPayload({ cid: "cls_1", act: "invalid_cmd" }));
  assert.deepEqual(LiveStreetMod.buildMoveHousePayload({ nid: 2, lotNo: 5, maxLots: 10 }), { neighborhood_id: 2, lot_no: 5 });
  assert.throws(() => LiveStreetMod.buildMoveHousePayload({ nid: 2, lotNo: 11, maxLots: 10 }));
});
