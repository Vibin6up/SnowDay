/* Audit tests for ALL 13 emotes, ALL 36 GLB clips, character ride/game/wheelchair states, and pet emote reactions. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const bridgeSrc = fs.readFileSync(new URL("../js/core/kit_bridge.js", import.meta.url), "utf8");
const petsSrc = fs.readFileSync(new URL("../js/core/pets.js", import.meta.url), "utf8");
const kidSrc = fs.readFileSync(new URL("../js/core/kid.js", import.meta.url), "utf8");

const ALL_13_EMOTES = [
  "wave", "cheer", "clap", "dance", "thumbsup", "hop", "snowangel",
  "backflip", "juggle", "waddle", "robot", "spin", "frostcomet"
];

function loadGLBClipMap() {
  const clips = {};
  const packs = ["clips_core.glb", "clips_emote.glb", "clips_game.glb"];
  for (const name of packs) {
    const buf = fs.readFileSync(new URL(`../assets/kit/${name}`, import.meta.url));
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
    const sc = gltf.nodes[0].extras.sd_clips;
    for (const c of sc.clips) {
      clips[c.name] = { pack: name, dur: c.dur, loop: c.loop, layer: c.layer || null, moving: c.moving.length };
    }
  }
  return clips;
}

function makeFakeBones() {
  const names = [
    "hips", "spine", "chest", "neck", "head",
    "armL", "foreL", "handL", "armR", "foreR", "handR",
    "thighL", "shinL", "footL", "thighR", "shinR", "footR"
  ];
  const bones = {};
  for (const n of names) {
    const b = {
      name: n,
      rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      position: { x: 0, y: 0, z: 0, copy(o) { this.x = o.x; this.y = o.y; this.z = o.z; } },
      quaternion: { x: 0, y: 0, z: 0, w: 1, set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } },
      userData: { rest: { x: 0, y: 0.7, z: 0 } },
      updated: 0,
      updateMatrix() { this.updated += 1; }
    };
    bones[n] = b;
  }
  return bones;
}

function loadBridge(clips) {
  const window = {
    SD: {
      Kit: { enabled: true, clips, load: () => Promise.resolve(), loadClips: () => Promise.resolve() },
      E: { reduceMotion: false, scene: null },
      Kid: { LOOK: {} }
    },
    THREE: { Color: class { setHSL() { return this; } getHex() { return 0; } } }
  };
  const ctx = vm.createContext({ window, document: undefined, Math, console });
  vm.runInContext(bridgeSrc, ctx);
  return window.SD.KitBridge;
}

test("all 36 GLB clips exist across clips_core, clips_emote, clips_game with valid metadata", () => {
  const clips = loadGLBClipMap();
  const names = Object.keys(clips);
  assert.equal(names.length, 36, "Expected exactly 36 clips across all 3 GLB packs");
  for (const [k, v] of Object.entries(clips)) {
    assert.ok(v.dur > 0, `clip ${k} has positive duration`);
    assert.ok(v.moving > 0, `clip ${k} drives at least one bone`);
  }
  assert.equal(clips.face_wrong.layer, "face", "face_wrong is confirmed as face-only layer clip");
  assert.equal(clips.carry.layer, "arms");
  assert.equal(clips.hold_tray.layer, "arms");
  assert.equal(clips.hold_mug.layer, "armR");
});

test("every single one of the 13 emotes + oops/sad/throw maps to a full-body base clip (never a face-only clip)", () => {
  const clips = loadGLBClipMap();
  const B = loadBridge(clips);

  for (const id of [...ALL_13_EMOTES, "oops", "sad", "throw"]) {
    assert.ok(B.ACT_CLIP[id], `ACT_CLIP missing entry for ${id}`);
    const clipName = B.ACT_CLIP[id];
    assert.ok(clips[clipName], `clip ${clipName} for ${id} exists in GLBs`);
    assert.equal(clips[clipName].layer, null, `base clip ${clipName} for ${id} must be full-body, not layer=${clips[clipName].layer}`);
  }

  // Verify oops layers face_wrong over full-body idle
  const oopsWant = B.desiredClip({ act: { type: "oops", p: 0.5 } });
  assert.equal(oopsWant.name, "idle");
  assert.equal(oopsWant.layer, "face_wrong");
});

test("all 10 procedural-augmented emotes produce distinct, non-zero bone poses and respect wheelchair seating", () => {
  const clips = loadGLBClipMap();
  const B = loadBridge(clips);

  const signatures = new Map();
  const procEmotes = ["clap", "dance", "thumbsup", "snowangel", "backflip", "juggle", "waddle", "robot", "spin", "frostcomet"];

  for (const id of procEmotes) {
    const bones = makeFakeBones();
    const st = { grp: { userData: { bones, skeleton: { sdDirty: false } } }, wheelchair: false };
    B.applyEmotePose({ act: { type: id, p: 0.45 }, t: 0.9 }, st);
    assert.equal(st.grp.userData.skeleton.sdDirty, true, `${id} must mark skeleton dirty`);

    const sig = ["armL", "armR", "foreL", "foreR", "thighL", "thighR", "chest", "spine", "head"]
      .map((b) => `${b}:${bones[b].rotation.x.toFixed(2)},${bones[b].rotation.y.toFixed(2)},${bones[b].rotation.z.toFixed(2)}`)
      .join("|");
    assert.ok(Object.values(bones).some((b) => b.updated > 0), `${id} updates at least one bone`);
    assert.equal(signatures.has(sig), false, `${id} bone pose collided with ${signatures.get(sig)}`);
    signatures.set(sig, id);

    // Wheelchair safety: leg bones must NOT be modified when st.wheelchair is true
    const wcBones = makeFakeBones();
    const wcSt = { grp: { userData: { bones: wcBones, skeleton: { sdDirty: false } } }, wheelchair: true };
    B.applyEmotePose({ act: { type: id, p: 0.45 }, t: 0.9 }, wcSt);
    for (const leg of ["thighL", "thighR", "shinL", "shinR", "footL", "footR"]) {
      assert.equal(wcBones[leg].updated, 0, `${id} must not overwrite ${leg} when seated in wheelchair`);
    }
  }
});

test("rides, airborne jumps, shivering, and held carry/tray/mug states map to valid clips", () => {
  const clips = loadGLBClipMap();
  const B = loadBridge(clips);

  assert.equal(B.desiredClip({ ride: "sled", walk: 0 }).name, "sled_sit");
  assert.equal(B.desiredClip({ ride: "snowmobile", walk: 0.8 }).name, "sled_sit");
  assert.equal(B.desiredClip({ ride: "reindeer", walk: 0.8 }).name, "sled_sit");
  assert.equal(B.desiredClip({ ride: "skates", walk: 0 }).name, "skate_glide");
  assert.equal(B.desiredClip({ ride: "skates", walk: 0.8 }).name, "skate_push");
  assert.equal(B.desiredClip({ ride: "skis", walk: 0.5 }).name, "skate_glide");
  assert.equal(B.desiredClip({ ride: "snowboard", walk: 0.5 }).name, "skate_glide");
  assert.equal(B.desiredClip({ airY: 0.5, ride: null }).name, "jump");
  assert.equal(B.desiredClip({ shivering: true, walk: 0 }).name, "shiver");
  assert.equal(B.desiredClip({ held: "armsUp", walk: 0 }).name, "cheer");
  assert.equal(B.desiredClip({ held: "carry", walk: 0.5 }).layer, "carry");
  assert.equal(B.desiredClip({ held: "tray", walk: 0 }).layer, "hold_tray");
  assert.equal(B.desiredClip({ held: "mug", walk: 0 }).layer, "hold_mug");
  assert.equal(B.desiredClip({ walk: 0 }).name, "idle");
  assert.equal(B.desiredClip({ walk: 0.8, speed: 3.5 }).name, "walk");
  assert.equal(B.desiredClip({ walk: 0.8, speed: 6.5 }).name, "run");
});

test("SD.Kid DUR covers all 13 emotes and pets.js EMOTE_KIND covers all 13 emotes", () => {
  const durMatch = kidSrc.match(/const DUR = \{([^}]+)\};/);
  assert.ok(durMatch, "DUR found in kid.js");
  for (const id of ALL_13_EMOTES) {
    assert.match(durMatch[1], new RegExp(`\\b${id}\\s*:`), `DUR missing ${id}`);
  }

  const ekMatch = petsSrc.match(/const EMOTE_KIND = \{([\s\S]*?)\};/);
  assert.ok(ekMatch, "EMOTE_KIND found in pets.js");
  for (const id of [...ALL_13_EMOTES, "sad", "oops"]) {
    assert.match(ekMatch[1], new RegExp(`\\b${id}\\s*:`), `pets.js EMOTE_KIND missing ${id}`);
  }
});

test("Round 2: wheelchair flip guard in kid.js, YXZ clap adduction, distinct cheer/juggle/robot/oops, duplicate voice guard", () => {
  const clips = loadGLBClipMap();
  const B = loadBridge(clips);

  // kid.js guards pose.rx=0 for wheelchair during snowangel & backflip, and tracks _lastEmoteVoiceAt
  assert.match(kidSrc, /inChair[\s\S]{0,400}pose\.rx = 0;/);
  assert.match(kidSrc, /_lastEmoteVoiceAt/);

  // CLAP uses YXZ Euler order and symmetric inward adduction on arms & forearms
  const clapBones = makeFakeBones();
  const clapSt = { grp: { userData: { bones: clapBones, skeleton: { sdDirty: false } } }, wheelchair: false };
  B.applyEmotePose({ act: { type: "clap", p: 0.45 }, t: Math.PI / 15 }, clapSt);
  assert.ok(clapBones.armL.rotation.y < -0.3, "clap armL adducts inward (-Y in YXZ)");
  assert.ok(clapBones.armR.rotation.y > 0.3, "clap armR adducts inward (+Y in YXZ)");

  // OOPS raises hands near head with forward hunch & bent knees (no T-pose!)
  const oopsBones = makeFakeBones();
  const oopsSt = { grp: { userData: { bones: oopsBones, skeleton: { sdDirty: false } } }, wheelchair: false };
  B.applyEmotePose({ act: { type: "oops", p: 0.45 }, t: 0.5 }, oopsSt);
  assert.ok(oopsBones.foreL.rotation.x < -1.2 && oopsBones.foreR.rotation.x < -1.2, "oops elbows sharply bent near cheeks");
  assert.ok(oopsBones.spine.rotation.x > 0.1 && oopsBones.chest.rotation.x > 0.1, "oops hunches forward");
  assert.ok(oopsBones.shinL.rotation.x > 0.25, "oops slightly bends knees");

  // WADDLE keeps flippers tucked close to sides (no airplane arms!)
  const wadBones = makeFakeBones();
  const wadSt = { grp: { userData: { bones: wadBones, skeleton: { sdDirty: false } } }, wheelchair: false };
  B.applyEmotePose({ act: { type: "waddle", p: 0.45 }, t: 0.5 }, wadSt);
  assert.ok(Math.abs(wadBones.armL.rotation.z) < 0.55 && Math.abs(wadBones.armR.rotation.z) < 0.55, "waddle flippers stay tucked low");

  // CHEER is symmetric overhead V
  const chBones = makeFakeBones();
  const chSt = { grp: { userData: { bones: chBones, skeleton: { sdDirty: false } } }, wheelchair: false };
  B.applyEmotePose({ act: { type: "cheer", p: 0.40 }, t: 0.5 }, chSt);
  assert.ok(Math.abs(chBones.armL.rotation.x - chBones.armR.rotation.x) < 1e-4, "cheer arms match symmetrically");
  assert.ok(chBones.armL.rotation.x < -2.0, "cheer arms reach high overhead");

  // Round 3/4: kid.js guards ALL inChair emote branches (backflip, snowangel, waddle, frostcomet, cheer, hop, spin, dance)
  // so pose.y === 0, pose.spin === 0, pose.rx === 0, pose.roll === 0, pose.sq === 1!
  for (const emName of ["backflip", "snowangel", "waddle", "frostcomet", "cheer", "hop", "spin", "dance"]) {
    const startIdx = kidSrc.indexOf(`A.type === "${emName}"`);
    assert.ok(startIdx >= 0, `kid.js contains ${emName} handler`);
    const nextIdx = kidSrc.indexOf("else if (A.type ===", startIdx + 10);
    const endIdx = nextIdx >= 0 ? Math.min(nextIdx, startIdx + 900) : startIdx + 900;
    const block = kidSrc.slice(startIdx, endIdx);
    assert.match(block, /if \(inChair\)/, `${emName} checks inChair`);
    assert.match(block, /pose\.y = 0; pose\.spin = 0; pose\.rx = 0; pose\.roll = 0; pose\.sq = 1;/, `${emName} locks wheelchair upright, grounded, un-rotated, un-squashed`);
  }
  assert.match(kidSrc, /0\.30 \* \(this\._hs \|\| 1\)/, "snowangel raises clearance above snow plane");
  assert.match(kidSrc, /_lastClapSfxAt/, "kid.js records clap SFX timestamp to deduplicate audio");

  // Round 4: DANCE is unmistakably asymmetric disco across active beat phases, with smooth transition
  for (const tVal of [0.25, 0.45, 0.60, 1.20, 1.95]) {
    const dBones = makeFakeBones();
    const dSt = { grp: { userData: { bones: dBones, skeleton: { sdDirty: false } } }, wheelchair: false };
    B.applyEmotePose({ act: { type: "dance", p: 0.45 }, t: tVal }, dSt);
    const armDiff = Math.abs(dBones.armL.rotation.x - dBones.armR.rotation.x);
    assert.ok(armDiff > 1.2, `dance arms stay strongly asymmetric at t=${tVal} (diff=${armDiff.toFixed(2)})`);
  }
  const midBonesA = makeFakeBones(), midBonesB = makeFakeBones();
  B.applyEmotePose({ act: { type: "dance", p: 0.45 }, t: -0.002 }, { grp: { userData: { bones: midBonesA, skeleton: { sdDirty: false } } }, wheelchair: false });
  B.applyEmotePose({ act: { type: "dance", p: 0.45 }, t: 0.002 }, { grp: { userData: { bones: midBonesB, skeleton: { sdDirty: false } } }, wheelchair: false });
  assert.ok(Math.abs(midBonesA.armR.rotation.x - midBonesB.armR.rotation.x) < 0.2, "dance beat swap is smooth (no 1-frame snap)");

  // Round 4/5: global SFX.clap() debounce prevents 2x-3x claps on Town/Lodge/UI paths
  const audioSrc = fs.readFileSync(new URL("../js/core/audio.js", import.meta.url), "utf8");
  assert.match(audioSrc, /SFX\._lastClapAt/, "audio.js debounces SFX.clap() globally");

  // Round 4: no shadowed var sc in kit_bridge.js updateKid
  const updStart = bridgeSrc.indexOf("Bridge.updateKid =");
  const updEnd = bridgeSrc.indexOf("Bridge.detachKid =", updStart);
  const updBody = bridgeSrc.slice(updStart, updEnd);
  assert.equal((updBody.match(/\bvar sc\b/g) || []).length, 0, "updateKid has no shadowed var sc");
});
