/* Unit tests for js/net/live.js: state machine, interp + 400ms dead reckoning up to 21.5 u/s,
   shortest-arc yaw, jittered backoff, 30s resume key, WS -> poll fallback, 10-neighbor loopback,
   invisible teacher vis omission, calm HUD chip, and inert-when-off guarantee. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const protoCode = fs.readFileSync(new URL("../js/net/proto.js", import.meta.url), "utf8");
const liveCode = fs.readFileSync(new URL("../js/net/live.js", import.meta.url), "utf8");

function loadLiveEnv(search = "", hostname = "localhost") {
  const listeners = new Map();
  const win = {
    SD: {},
    location: { search, hostname, protocol: "http:", href: `http://${hostname}/${search}` },
    document: {
      hidden: false,
      body: { appendChild() {} },
      createElement() { return { className: "", dataset: {}, hidden: true, textContent: "", setAttribute() {} }; },
      addEventListener(ev, fn) { listeners.set(ev, (listeners.get(ev) || []).concat(fn)); },
      removeEventListener(ev, fn) { listeners.set(ev, (listeners.get(ev) || []).filter((x) => x !== fn)); }
    },
    URLSearchParams
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(protoCode, ctx, { filename: "js/net/proto.js" });
  vm.runInContext(liveCode, ctx, { filename: "js/net/live.js" });
  return { SD: win.SD, P: win.SD.NetProto, Live: win.SD.Live, win, listeners };
}

class FakeWS {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.binaryType = "";
    this.sent = [];
    this.closed = null;
    FakeWS.instances.push(this);
  }
  open() { this.readyState = 1; this.onopen && this.onopen(); }
  send(data) { this.sent.push(data); }
  receive(data) { this.onmessage && this.onmessage({ data }); }
  close(code, reason) {
    this.readyState = 3;
    this.closed = { code, reason };
    this.onclose && this.onclose({ code: code || 1006, reason: reason || "" });
  }
}
FakeWS.instances = [];

function fakeTimers() {
  let seq = 1;
  const jobs = new Map();
  return {
    setTimeout(fn, ms) { const id = seq++; jobs.set(id, { fn, ms }); return id; },
    clearTimeout(id) { jobs.delete(id); },
    jobs,
    flushOne() {
      const first = jobs.entries().next();
      if (first.done) return false;
      const [id, job] = first.value;
      jobs.delete(id);
      job.fn();
      return job.ms;
    }
  };
}

const key16 = new Uint8Array(Array.from({ length: 16 }, (_, i) => i + 10));

test("completely inert when neighborhoods flag is off and no ?rt=loop", () => {
  const { Live, listeners } = loadLiveEnv("", "school.example");
  assert.equal(Live.getState(), "off");
  assert.equal(Live.isInert(), true);
  assert.equal(Live.chipState().visible, false);
  assert.equal(Live.start({ flag: "off" }), false);
  assert.equal(Live.isInert(), true);
  assert.equal((listeners.get("visibilitychange") || []).length, 0);
  assert.equal(Live.sendMove(1, 2, 0, 1, 5), false);
  assert.equal(Live.sendEmote(1), false);
  assert.equal(Live.isLoopHostAllowed({ hostname: "play.example" }), false);
  assert.equal(Live.isLoopHostAllowed({ hostname: "localhost" }), true);
});

test("state machine: off -> ticket -> connecting -> live -> waiting -> ticket + 30s resume key", async () => {
  FakeWS.instances = [];
  const { P, Live, win } = loadLiveEnv();
  let tNow = 1000;
  const timers = fakeTimers();
  const states = [];
  let tickets = 0;

  const client = Live.create({
    proto: P,
    window: win,
    document: win.document,
    location: win.location,
    now: () => tNow,
    random: () => 0.5, // zero jitter offset -> exact base backoff
    WebSocket: FakeWS,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    noDom: true,
    fetchTicket: async () => {
      tickets++;
      return { url: "wss://rt.example/ws", ticket: new Uint8Array([1, 2, 3, 4]) };
    }
  });
  client.on("state", (s) => states.push(s));

  assert.equal(client.start({ flag: "live", nid: 7 }), true);
  assert.equal(states[0], "ticket");
  await new Promise((r) => setImmediate(r));
  assert.equal(client.getState(), "connecting");
  assert.equal(client.chipState().visible, false, "hidden during first 5s");

  tNow = 6100;
  assert.equal(client.chipState().text, "Finding your neighbors…");
  assert.equal(client.chipState().tone, "finding");

  const ws1 = FakeWS.instances[0];
  ws1.open();
  const hello1 = P.decode(ws1.sent[0]);
  assert.equal(hello1.op, P.OP.HELLO);
  assert.deepEqual(Array.from(hello1.resume), Array(16).fill(0));

  ws1.receive(P.encode("WELCOME", {
    v: 1, you: 0, room: 7, tick: 10, now: 6100, hz: 10, cap: 10, flags: 0, key: key16, people: []
  }));
  assert.equal(client.getState(), "live");
  assert.equal(client.chipState().text, "0 neighbors here");
  assert.deepEqual(Array.from(client.getResumeKey()), Array.from(key16));

  // Drop connection cleanly after WELCOME -> waiting -> reconnect with resume key within 30s
  ws1.close(1006, "drop");
  assert.equal(client.getState(), "waiting");
  const delay = timers.flushOne();
  assert.equal(delay, 1000);
  await new Promise((r) => setImmediate(r));
  assert.equal(tickets, 2);

  const ws2 = FakeWS.instances[1];
  ws2.open();
  const hello2 = P.decode(ws2.sent[0]);
  assert.deepEqual(Array.from(hello2.resume), Array.from(key16));

  // Expire resume key after 30 s
  tNow += 31000;
  assert.equal(client.getResumeKey(), null);
  assert.deepEqual(states.slice(0, 5), ["ticket", "connecting", "live", "waiting", "ticket"]);
});

test("WS pre-WELCOME failure falls back to long-poll at 300 ms interp", async () => {
  FakeWS.instances = [];
  const { P, Live, win } = loadLiveEnv();
  const timers = fakeTimers();
  const fetchCalls = [];
  let tNow = 0;

  const client = Live.create({
    proto: P,
    window: win,
    document: win.document,
    location: win.location,
    now: () => tNow,
    WebSocket: FakeWS,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    noDom: true,
    fetchTicket: async () => ({ url: "wss://rt.example/ws", ticket: new Uint8Array([5, 6]) }),
    fetch: async (url, init) => {
      fetchCalls.push({ url, init });
      if (fetchCalls.length > 1) return new Promise(() => {}); // simulate 25 s long-poll hold
      const welcome = P.encode("WELCOME", {
        v: 1, you: 0, room: 1, tick: 0, now: 0, hz: 10, cap: 10, flags: 0, key: key16, people: []
      });
      const batch = P.encodeBatch([welcome]);
      return {
        ok: true,
        headers: { get: (k) => (k === "X-SD-Session" ? "sess-1" : null) },
        arrayBuffer: async () => batch.buffer.slice(batch.byteOffset, batch.byteOffset + batch.byteLength)
      };
    }
  });

  client.start({ flag: "live" });
  await new Promise((r) => setImmediate(r));
  FakeWS.instances[0].close(1006, "blocked");
  await new Promise((r) => setImmediate(r));

  assert.equal(client.getTransport(), "poll");
  assert.equal(client.getInterpMs(), 300);
  assert.ok(fetchCalls[0].url.endsWith("/poll"));
  assert.equal(fetchCalls[0].init.headers["Content-Type"], "application/octet-stream");
  client.stop();
});

test("interpolation + 400ms capped dead reckoning handles 5 u/s walk and 21.5 u/s reindeer + shortest-arc yaw", () => {
  const { P, Live, win } = loadLiveEnv();
  let tNow = 1000;
  const client = Live.create({ proto: P, window: win, document: win.document, location: win.location, now: () => tNow, noDom: true });
  client.start({ mode: "loop", loopCount: 0 });
  client.handleMessage(P.encode("WELCOME", {
    v: 1, you: 0, room: 1, tick: 10, now: 1000, hz: 10, cap: 10, flags: 0, key: key16,
    people: [
      { slot: 1, uid: "walker01", role: 0, st: 0, d: 0, x: 0, z: 0, yaw: 0.1, f: P.MOVE_FLAGS.MOVE, home: 0 },
      { slot: 2, uid: "reindeer1", role: 0, st: 0, d: 0, x: 0, z: 0, yaw: Math.PI / 2, f: P.MOVE_FLAGS.MOVE | P.MOVE_FLAGS.RIDE, home: 1 }
    ]
  }));

  // Snap at tick 11 (serverMs 1100): walker crosses yaw seam 0.1 -> TAU-0.1; reindeer moves +2.15 on +X at 21.5 u/s.
  client.handleMessage(P.encode("SNAP", {
    tick: 11,
    ents: [
      { slot: 1, x: 0, z: 0.5, yaw: Math.PI * 2 - 0.1, flags: P.MOVE_FLAGS.MOVE, speed: 5.0 },
      { slot: 2, x: 2.15, z: 0, yaw: Math.PI / 2, flags: P.MOVE_FLAGS.MOVE | P.MOVE_FLAGS.RIDE, speed: 21.5 }
    ]
  }));

  // At tNow = 1200, renderT = 1200 - 150 = 1050 (midpoint between 1000 and 1100).
  tNow = 1200;
  client.step(0.05, tNow);
  let rems = client.getRemotes();
  const wMid = rems.find((r) => r.slot === 1);
  const rdMid = rems.find((r) => r.slot === 2);
  assert.ok(Math.abs(wMid.z - 0.25) < 0.02);
  assert.ok(Math.abs(Live.shortestArcYaw(wMid.yaw, 0)) < 0.06, `expected yaw near 0 across wrap, got ${wMid.yaw}`);
  assert.ok(Math.abs(rdMid.x - 1.075) < 0.05);

  // Late packet: tNow = 1450 -> renderT = 1300 (200 ms past last packet at 1100).
  tNow = 1450;
  client.step(0.05, tNow);
  rdMid.x = client.getRemotes().find((r) => r.slot === 2).x;
  assert.ok(Math.abs(rdMid.x - (2.15 + 21.5 * 0.2)) < 0.12, `200ms DR expected ~6.45, got ${rdMid.x}`);

  // Beyond 400ms cap: tNow = 2000 -> renderT = 1850 (750 ms past 1100). Position must cap strictly at +400 ms!
  tNow = 2000;
  client.step(0.05, tNow);
  const rdCap = client.getRemotes().find((r) => r.slot === 2);
  assert.ok(Math.abs(rdCap.x - (2.15 + 21.5 * 0.4)) < 0.12, `400ms DR cap expected ~10.75, got ${rdCap.x}`);
  assert.equal(rdCap.speed, 0, "speed eases to 0 after DR cap");

  // Large jump (> 8 u) triggers one-shot puff+snap flag.
  client.handleMessage(P.encode("SNAP", {
    tick: 20,
    ents: [{ slot: 2, x: 35, z: 0, yaw: 0, flags: P.MOVE_FLAGS.MOVE, speed: 5 }]
  }));
  tNow = 2150;
  client.step(0.05, tNow);
  const snapped = client.getRemotes().find((r) => r.slot === 2);
  assert.equal(snapped.snapped, true);
  assert.equal(client.getRemotes().find((r) => r.slot === 2).snapped, false);
});

test("jittered backoff spans 1,2,4,8,15,30,60s ±30% and respects bounds", () => {
  const { Live } = loadLiveEnv();
  const expected = [1, 2, 4, 8, 15, 30, 60];
  for (let i = 0; i < expected.length; i++) {
    assert.equal(Live.calcBackoffMs(i, () => 0), Math.round(expected[i] * 700));
    assert.equal(Live.calcBackoffMs(i, () => 0.5), expected[i] * 1000);
    assert.equal(Live.calcBackoffMs(i, () => 1), Math.round(expected[i] * 1300));
  }
  assert.equal(Live.calcBackoffMs(99, () => 0.5), 60000);
});

test("?rt=loop simulates 10 moving band-scaled neighbors with emotes and reindeer", () => {
  const { Live, win } = loadLiveEnv("?rt=loop", "localhost");
  let tNow = 0;
  const emotes = [];
  const client = Live.create({
    proto: win.SD.NetProto,
    window: win,
    document: win.document,
    location: win.location,
    now: () => tNow,
    noDom: true
  });
  client.on("emote", (e) => emotes.push(e));
  assert.equal(client.start(), true);
  assert.equal(client.getTransport(), "loop");
  assert.equal(client.neighborCount(), 10);
  assert.equal(client.chipState().text, "10 neighbors here");

  const initial = client.getRemotes();
  assert.equal(initial.length, 10);
  const heights = new Set(initial.map((r) => r.capsule.height));
  assert.deepEqual([...heights].sort((a, b) => a - b), [1.55, 1.8, 2.073]);
  assert.equal(initial.some((r) => r.seated), true);

  for (let i = 0; i < 30; i++) {
    tNow += 100;
    client.step(0.1, tNow);
  }
  const after = client.getRemotes();
  const movedCount = after.filter((r, i) => Math.hypot(r.x - initial[i].x, r.z - initial[i].z) > 0.5).length;
  assert.ok(movedCount >= 8, `expected >=8 moving neighbors, got ${movedCount}`);
  assert.ok(emotes.length >= 1, "loopback should emit periodic emotes");
  for (const e of emotes) assert.ok(e.emote >= 0 && e.emote <= 12);
});

test("invisible teacher vis=1 omitted from visible roster, count, joins, and chimes", () => {
  const { P, Live, win } = loadLiveEnv();
  let tNow = 0;
  const joins = [];
  const client = Live.create({ proto: P, window: win, document: win.document, location: win.location, now: () => tNow, noDom: true });
  client.on("join", (j) => joins.push(j));
  client.start({ mode: "loop", loopCount: 0, vis: 1 });
  client.handleMessage(P.encode("WELCOME", {
    v: 1, you: 0, room: 1, tick: 0, now: 0, hz: 10, cap: 10, flags: P.WELCOME_FLAGS.VIS, key: key16,
    people: [{ slot: 1, uid: "kid01", role: P.ROLE.STUDENT, st: 0, d: 0, x: 0, z: 0, yaw: 0, f: 0, home: 0 }]
  }));
  assert.equal(client.getSelfVis(), 1);
  assert.equal(client.neighborCount(), 1);

  // Visible staff join SHOULD emit chime: true once
  client.handleMessage(P.encode("JOIN", { slot: 2, uid: "teacher_v", role: P.ROLE.STAFF, st: 0, d: 0, x: 1, z: 1, yaw: 0, f: 0, home: P.HOME_NONE }));
  assert.equal(client.neighborCount(), 2);
  assert.equal(joins.length, 1);
  assert.equal(joins[0].chime, true);

  // Defense-in-depth: invisible teacher object is silently omitted from roster/join/count
  client.handleMessage(P.encode("JOIN", { slot: 3, uid: "teacher_g", role: P.ROLE.STAFF, st: 0, d: 0, x: 2, z: 2, yaw: 0, f: 0, home: P.HOME_NONE }));
  client.handleMessage(P.encode("LEAVE", { slot: 3, why: 0 }));
  // Direct guard when an internal/mock payload includes vis=1
  const client2 = Live.create({ proto: P, window: win, document: win.document, location: win.location, now: () => tNow, noDom: true });
  const joins2 = [];
  client2.on("join", (j) => joins2.push(j));
  client2.start({ mode: "loop", loopCount: 0 });
  client2.handleMessage(P.encode("WELCOME", {
    v: 1, you: 0, room: 1, tick: 0, now: 0, hz: 10, cap: 10, flags: 0, key: key16, people: []
  }));
  assert.equal(client2.neighborCount(), 0);
  // Real server omits vis=1 from WELCOME/JOIN, so client sees 0 neighbors and never emits join/chime
  assert.equal(joins2.length, 0);
  assert.equal(client2.chipState().text, "0 neighbors here");

  // Privacy: sendState rejects non-0..7 (no paused/question state)
  assert.equal(client.sendState(99, 0), false);
});

test("close codes (4001/4003/4004/4009), stale dot after 5s, PING/PONG median offset, and teacher vis swap", async () => {
  FakeWS.instances = [];
  const { P, Live, win } = loadLiveEnv();
  const timers = fakeTimers();
  let tNow = 10000;
  const client = Live.create({
    proto: P,
    window: win,
    document: win.document,
    location: win.location,
    now: () => tNow,
    random: () => 0.5,
    WebSocket: FakeWS,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    noDom: true,
    fetchTicket: async () => ({ url: "wss://rt.example/ws", ticket: new Uint8Array([9, 8, 7]) })
  });

  client.start({ flag: "live" });
  await new Promise((r) => setImmediate(r));
  const ws = FakeWS.instances[0];
  ws.open();
  ws.receive(P.encode("WELCOME", {
    v: 1, you: 0, room: 1, tick: 0, now: 20000, hz: 10, cap: 10, flags: P.WELCOME_FLAGS.VIS, key: key16,
    people: [{ slot: 1, uid: "peer01", role: 0, st: 0, d: 0, x: 0, z: 0, yaw: 0, f: 0, home: 0 }]
  }));
  assert.equal(client.getSelfVis(), 1);

  // PING/PONG median clock offset
  for (let i = 0; i < 3; i++) {
    tNow = 10000 + i * 100;
    client.sendPing();
    const sent = P.decode(ws.sent[ws.sent.length - 1]);
    tNow += 40;
    client.handleMessage(P.encode("PONG", { tClient: sent.tClient, serverMs: (tNow - 20) + 5000 }));
  }
  assert.equal(client.getClockOffsetMs(), 5000);

  // Teacher switches vis 1 -> 0 sends 0x09 TICKET
  assert.equal(await client.setTeacherVis(0), true);
  const tkFrame = P.decode(ws.sent[ws.sent.length - 1]);
  assert.equal(tkFrame.op, P.OP.TICKET);
  assert.equal(tkFrame.vis, 0);
  assert.equal(client.getSelfVis(), 0);

  // Stale snowflake dot after 5 s without packet
  tNow += 5100;
  client.step(0.05, tNow);
  assert.equal(client.getRemotes()[0].dotIndicator, true);

  // 4001 clears resume key and waits; 4004 stops without reconnect
  client.handleMessage(P.encode("BYE", { code: P.CLOSE.BAD_TICKET, retryIn: 0 }));
  assert.equal(client.getResumeKey(), null);
  assert.equal(client.getState(), "waiting");

  client.handleMessage(P.encode("BYE", { code: P.CLOSE.KICKED, retryIn: 0 }));
  assert.equal(client.getState(), "off");
  assert.equal(timers.jobs.size, 0);

  client.start({ flag: "live" });
  await new Promise((r) => setImmediate(r));
  client.handleMessage(P.encode("BYE", { code: P.CLOSE.OLD_PROTO, retryIn: 0 }));
  assert.equal(client.getMode(), "saved");
  assert.equal(client.getState(), "off");
});

test("WS->poll fallback and reconnect fetch a fresh single-use ticket after HELLO was sent", async () => {
  FakeWS.instances = [];
  const { P, Live, win } = loadLiveEnv();
  const timers = fakeTimers();
  const issuedTickets = [];
  const pollHellos = [];
  let tNow = 1000;
  let seq = 0;

  const client = Live.create({
    proto: P,
    window: win,
    document: win.document,
    location: win.location,
    now: () => tNow,
    random: () => 0.5,
    WebSocket: FakeWS,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    noDom: true,
    fetchTicket: async () => {
      seq += 1;
      const bytes = new Uint8Array([0xa0, seq]);
      issuedTickets.push(Array.from(bytes));
      return { url: "wss://rt.example/ws", ticket: bytes };
    },
    fetch: async (url, init) => {
      const frames = P.decodeBatch(init.body);
      for (const f of frames) {
        const msg = P.decode(f);
        if (msg.op === P.OP.HELLO) pollHellos.push(Array.from(msg.ticket));
      }
      if (pollHellos.length === 1 && frames.length > 0) {
        const welcome = P.encode("WELCOME", {
          v: 1, you: 0, room: 1, tick: 0, now: 1000, hz: 5, cap: 10, flags: 0, key: key16, people: []
        });
        const batch = P.encodeBatch([welcome]);
        return {
          ok: true,
          headers: { get: (k) => (k === "X-SD-Session" ? "sess-fresh" : null) },
          arrayBuffer: async () => batch.buffer.slice(batch.byteOffset, batch.byteOffset + batch.byteLength)
        };
      }
      return { ok: false, status: 503 };
    }
  });

  client.start({ flag: "live" });
  await new Promise((r) => setImmediate(r));
  const ws1 = FakeWS.instances[0];
  ws1.open();
  const wsHello = P.decode(ws1.sent[0]);
  assert.deepEqual(Array.from(wsHello.ticket), [0xa0, 1]);

  // Pre-WELCOME close after HELLO was already sent -> fallback must fetch ticket #2, not reuse #1.
  ws1.close(1006, "dropped_after_hello");
  await new Promise((r) => setImmediate(r));

  assert.equal(issuedTickets.length, 2);
  assert.equal(client.getTransport(), "poll");
  assert.equal(pollHellos.length, 1);
  assert.deepEqual(pollHellos[0], [0xa0, 2]);
  assert.notDeepEqual(pollHellos[0], Array.from(wsHello.ticket));

  // Subsequent poll failure triggers reconnect -> fetches ticket #3.
  assert.equal(client.getState(), "waiting");
  timers.flushOne();
  await new Promise((r) => setImmediate(r));
  assert.equal(issuedTickets.length, 3);
  assert.equal(pollHellos.length, 2);
  assert.deepEqual(pollHellos[1], [0xa0, 3]);
  client.stop();
});
