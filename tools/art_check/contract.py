#!/usr/bin/env python3
"""contract.py: checks model files against the model contract (art/CONTRACT.md, numbers in art/kitspec.py).

    python3 tools/art_check/contract.py assets/kit            every .glb in the folder + the manifest
    python3 tools/art_check/contract.py some/file.glb         one file (class and id are read from the file)
    python3 tools/art_check/contract.py --selftest            build broken copies of a good file; each MUST fail

Plain Python 3, no packages. Exit code 0 = every file passes; 1 = at least one rule broken (each printed as
`FAIL <file>: <rule>: <what is wrong and what to do>`); 2 = the checker itself could not run.
"""
import hashlib
import json
import math
import os
import re
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "art"))
import kitspec as K
import palette as P
from glbfile import Glb, GlbError

EXPECT = {  # attribute: (componentType, type, normalized)
    "POSITION": (5122, "VEC3", True), "NORMAL": (5120, "VEC3", True), "COLOR_0": (5121, "VEC4", True), "_SD": (5121, "VEC4", False),
}
SLOT_DEFAULT_LIN = {i: (P.to_linear(c) if c else None) for i, c in P.SLOT_DEFAULT.items()}
HEAD_CLASSES = ("hair", "hat", "ear_item", "device")


def socket_base(name):
    return re.sub(r"_\d+$", "", name)


def check_clips(g, root, sd, fail):
    """A clip pack (contract 11): the bones at rest, a list of clips, and their keys in one block. Returns its report."""
    j = g.json
    names = [n for n, _ in K.KID_BONES]
    if [n.get("name") for n in j.get("nodes", [])] != names:
        fail("clips", f"the nodes must be the {len(names)} kid bones in the contract's order ({', '.join(names[:4])}, ...).")
    sc = (root.get("extras") or {}).get("sd_clips") or {}
    if sc.get("bones") != names or not isinstance(sc.get("clips"), list) or not sc["clips"]:
        fail("clips", "extras.sd_clips must carry `bones` (the contract's bone names in order) and a non-empty list `clips`. Build with tools/art.sh build clips.")
        return None
    if j.get("meshes") or j.get("animations"):
        fail("clips", "a clip pack carries no meshes and no glTF animations: its keys are in the binary block, listed by extras.sd_clips.")
    data = g.bin
    known = set(K.EXPRESSION_CHANNELS) | set(K.HAND_SHAPES)
    seen = set()
    for e in sc["clips"]:
        nm = e.get("name", "?")
        tell = lambda msg: fail("clips", f"clip {nm}: {msg}")
        if not re.match(r"^[a-z][a-z0-9]*(_[a-z0-9]+)*$", str(nm)) or nm in seen:
            tell("names are lower case with underscores, and each is used once.")
        seen.add(nm)
        n, fps = e.get("keys", 0), e.get("fps")
        if fps not in K.CLIP_KEY_FPS or n < 2 or abs((n - 1) / fps - e.get("dur", -1)) > 2e-4:
            tell(f"keys are on a fixed grid of {K.CLIP_KEY_FPS} a second, at least two, and `dur` is (keys - 1) / fps.")
            continue
        still, moving = e.get("still", []), e.get("moving", [])
        both = still + moving
        if len(set(both)) != len(both) or any(not isinstance(b, int) or b < 1 or b >= len(names) for b in both):
            tell("`still` and `moving` list bone numbers 1..26, each once. The root (0) never moves: the game moves the kid.")
            continue
        shapes = e.get("shapes", [])
        if any(s not in known for s in shapes):
            tell(f"shapes must be expression channels or hand shapes; unknown: {[s for s in shapes if s not in known]}.")
        need = 8 * len(still) + 8 * len(moving) * n + (6 * n if e.get("hips") else 0) + len(shapes) * n
        off, ln = e.get("off", -1), e.get("len", 0)
        if off < 0 or off % 4 or off + ln > len(data) or need > ln:
            tell(f"its keys need {need} bytes but its share of the block is {ln} at {off} (block {len(data)}).")
            continue
        if ln + len(json.dumps(e, separators=(",", ":"))) > K.CLIP_MAX_BYTES:
            tell(f"{ln} bytes of keys; a clip may take {K.CLIP_MAX_BYTES} with its list entry. Fewer keys a second, or split it.")
        quats = [struct.unpack_from("<4h", data, off + 8 * i) for i in range(len(still) + len(moving) * n)]
        blocks = [("", moving, off + 8 * len(still))]
        for band, bd in (e.get("bands") or {}).items():
            bb = bd.get("bones", [])
            if band not in K.BANDS or any(b not in both for b in bb) or bd.get("off", -1) < off or bd["off"] + 8 * len(bb) * n > off + ln:
                tell(f"the keys for band {band!r} must name bones the clip drives and lie inside the clip's share of the block.")
                continue
            quats += [struct.unpack_from("<4h", data, bd["off"] + 8 * i) for i in range(len(bb) * n)]
            blocks.append((band, bb, bd["off"]))
        worst = max((abs(math.sqrt(sum(c * c for c in q)) / 32767 - 1) for q in quats), default=0)
        if worst > 0.004:
            tell(f"a rotation is not a unit quaternion (off by {worst:.3f}); the keys are damaged or written in another layout.")
        if e.get("hips"):
            ho = off + 8 * len(still) + 8 * len(moving) * n
            for k in range(n):
                h = [c / 32767 for c in struct.unpack_from("<3h", data, ho + 6 * k)]
                if any(abs(h[i]) > K.CLIP_HIPS_MOVE[i] + 1e-4 for i in range(3)):
                    tell(f"the hips move {h} at key {k}; the limit is {K.CLIP_HIPS_MOVE} (a clip moves the body on the spot; the game moves the kid).")
                    break
        if e.get("loop"):
            open_ = [band or "g23" for band, bb, bo in blocks if data[bo: bo + 8 * len(bb)] != data[bo + 8 * len(bb) * (n - 1): bo + 8 * len(bb) * n]]
            if open_:
                tell(f"it is a loop but its last key is not a copy of its first ({', '.join(open_)}): it would jump each time round.")
        if e.get("travel") is not None and len(e["travel"]) != n:
            tell("`travel` must have one distance per key.")
    return {"id": sd.get("id"), "cls": "clips", "tris": [0, 0, 0], "bytes": g.size, "sockets": [], "shapes": [], "sd": sd, "clips": [e.get("name") for e in sc["clips"]]}


def check_file(path, problems=None):
    """Returns (report dict or None, [problem strings])."""
    bad = [] if problems is None else problems
    fail = lambda rule, msg: bad.append(f"{rule}: {msg}")
    try:
        g = Glb(path)
        root = g.root()
    except (GlbError, ValueError, KeyError, struct.error) as e:
        fail("file", f"cannot be read: {e}")
        return None, bad
    j = g.json
    if ((root.get("extras") or {}).get("sd") or {}).get("class") == "clips":
        sd = root["extras"]["sd"]
        if str(sd.get("contract", "")).split(".")[0] != K.CONTRACT_VERSION.split(".")[0]:
            fail("header", f"contract version {sd.get('contract')!r}; this checker knows {K.CONTRACT_VERSION}. Rebuild the clips.")
        if sd.get("id") not in K.CLIP_PACKS or os.path.basename(path) != f"{sd.get('id')}.glb":
            fail("header", f"a clip pack is one of {', '.join(K.CLIP_PACKS)} and its file is named after it.")
        try:
            return check_clips(g, root, sd, fail), bad
        except (struct.error, KeyError, TypeError, ValueError) as e:
            fail("clips", f"its list or its keys cannot be read: {e!r}")
            return None, bad
    # ---- file level ------------------------------------------------------------------------------------------
    sd = (root.get("extras") or {}).get("sd")
    if not sd:
        fail("header", "the root node has no extras.sd block (contract, id, class). Export through tools/art.sh, or run tools/art.sh import.")
        return None, bad
    cls, aid = sd.get("class"), sd.get("id")
    if str(sd.get("contract", "")).split(".")[0] != K.CONTRACT_VERSION.split(".")[0]:
        fail("header", f"contract version {sd.get('contract')!r}; this checker knows {K.CONTRACT_VERSION}. Rebuild the asset.")
    if cls not in K.CLASSES:
        fail("header", f"class {cls!r} is not a contract class. Use one of: {', '.join(K.CLASSES)}.")
        return None, bad
    C = K.CLASSES[cls]
    bone_names = [b for b, _ in K.KID_BONES]
    for b in (sd.get("covers") or []) if C.get("rigged") else []:      # on a rigged item `covers` = the bones whose body skin it hides
        if b not in bone_names:
            fail("covers", f"covers {b!r}, which is not a kid bone. On a {cls}, `covers` lists the bones whose body skin the item hides ({', '.join(bone_names[1:])}).")
    if not re.match(K.ID_PATTERN, aid or ""):
        fail("name", f"asset id {aid!r} must be lower case slot_item or slot_item.variant (for example hair_puffs.band).")
    if os.path.basename(path) != f"{aid}.glb":
        fail("name", f"file is called {os.path.basename(path)} but its id is {aid}; the file name must be <id>.glb.")
    if root.get("name") != aid:
        fail("name", f"root node is called {root.get('name')!r}; it must be the asset id {aid!r}.")
    for k in ("translation", "rotation", "scale", "matrix"):
        if k in root:
            fail("origin", f"the root node has a {k}; the root must have no transform (origin at the base, Y up, facing +Z).")
    used = set(j.get("extensionsUsed", [])) | set(j.get("extensionsRequired", []))
    if used - {"KHR_mesh_quantization"}:
        fail("format", f"extension {sorted(used - {'KHR_mesh_quantization'})} is not allowed: the game's three.js r128 loader has no decoder for it. Only KHR_mesh_quantization.")
    for k in ("textures", "images", "samplers", "cameras", "animations" if cls not in ("clip",) else "_"):
        if j.get(k):
            fail("format", f"the file contains {k}; kit model files carry geometry only (colour is in the vertices, clips are separate files).")
    mats = j.get("materials", [])
    if len(mats) != 1 or mats[0].get("name") != K.MATERIAL_NAME:
        fail("material", f"materials are {[m.get('name') for m in mats]}; a file names exactly one material, {K.MATERIAL_NAME!r}. A model never brings its own.")
    if len(j.get("buffers", [])) != 1 or "uri" in j["buffers"][0]:
        fail("format", "the file must hold exactly one buffer, inside the GLB.")
    # ---- nodes: detail levels and sockets ----------------------------------------------------------------------
    kids = g.children(root)
    lods, socks = [], {}
    for n in kids:
        nm = n.get("name", "")
        if "mesh" in n:
            lods.append(n)
        elif nm.startswith(K.SOCKET_PREFIX):
            socks[nm[len(K.SOCKET_PREFIX):]] = n
        else:
            fail("nodes", f"node {nm!r} is neither a detail level (<id>_lodN) nor a socket (sock_<name>). Remove it or rename it.")
    if [n.get("name") for n in lods] != [f"{aid}_lod{i}" for i in range(K.LOD_COUNT)]:
        fail("lod", f"detail-level nodes are {[n.get('name') for n in lods]}; expected {K.LOD_COUNT} named {aid}_lod0 .. {aid}_lod{K.LOD_COUNT - 1}, in that order.")
        return None, bad
    rule = K.SOCKETS.get(cls, dict(required=[], allowed=[]))
    for s in rule["required"]:
        if s not in socks and not any(socket_base(x) == s for x in socks):
            fail("socket", f"socket sock_{s} is missing; every {cls} needs: {', '.join(rule['required'])}.")
    for s, n in socks.items():
        if socket_base(s) not in rule["required"] + rule["allowed"]:
            fail("socket", f"socket sock_{s} is not a {cls} socket (allowed: {', '.join(rule['required'] + rule['allowed']) or 'none'}). A renamed socket breaks every item that attaches to it.")
        if "scale" in n and any(abs(x - 1) > 1e-6 for x in n["scale"]):
            fail("socket", f"socket sock_{s} has a scale; sockets are unit size.")
        q = n.get("rotation")
        if q and abs(math.sqrt(sum(x * x for x in q)) - 1) > 1e-3:
            fail("socket", f"socket sock_{s} has a rotation that is not a unit quaternion.")
    if cls == "head":
        for s, want in K.HEAD_ANCHORS.items():
            if s in socks:
                got = socks[s].get("translation", [0, 0, 0])
                if max(abs(a - b) for a, b in zip(got, want)) > 0.002:
                    fail("anchor", f"sock_{s} is at {got} but the contract fixes it at {list(want)}; hats, glasses and devices are made for that point. Move the feature, not the socket.")
    if cls == "house_part" or (cls == "building" and (aid or "").startswith(("theme_", "home_"))):
        # a home's lot, door and decoration spots are the same in every home and every theme (kitspec.HOUSE_SPOTS)
        for s, want in K.HOUSE_SPOTS.items():
            if s in socks:
                got = socks[s].get("translation", [0, 0, 0])
                if max(abs(a - b) for a, b in zip(got, want)) > K.HOUSE_SPOT_TOL:
                    fail("spot", f"sock_{s} is at {[round(x, 3) for x in got]} but every home has it at {list(want)}: the child's decorations, the fence and the path are placed there. Move the house's shapes, not the spot.")
            elif cls == "building":
                fail("spot", f"sock_{s} is missing: a themed home carries every spot of kitspec.HOUSE_SPOTS, so a theme never takes a decoration place away (D96).")
        if cls == "building" and not any(socket_base(x) == "lights" for x in socks):
            fail("spot", "a themed home has no sock_lights_n: string lights need points along its eaves.")
    # ---- meshes ------------------------------------------------------------------------------------------------
    tris_all, verts_all, lo, hi = [], [], [1e9] * 3, [-1e9] * 3
    shapes0 = None
    fams, slots, bones_used = set(), set(), set()
    for li, n in enumerate(lods):
        tag = f"lod{li}"
        mesh = j["meshes"][n["mesh"]]
        if len(mesh.get("primitives", [])) != 1:
            fail("draw", f"{tag} has {len(mesh.get('primitives', []))} primitives; each detail level is ONE primitive (one draw call).")
            continue
        prim = mesh["primitives"][0]
        at = prim.get("attributes", {})
        if prim.get("mode", 4) != 4 or "indices" not in prim:
            fail("format", f"{tag} must be indexed triangles.")
            continue
        okattr = True
        for name, (ct, ty, norm) in EXPECT.items():
            if name not in at:
                fail("vertex", f"{tag} has no {name} attribute; the vertex layout is POSITION, NORMAL, COLOR_0, _SD (art/CONTRACT.md 'Vertex').")
                okattr = False
                continue
            a = g.info(at[name])
            if (a["componentType"], a["type"], bool(a.get("normalized"))) != (ct, ty, norm):
                fail("vertex", f"{tag} {name} is stored as componentType {a['componentType']} {a['type']} normalized={bool(a.get('normalized'))}; the contract packs it as {K.VERTEX[name][0]}.")
                okattr = False
        extra = set(at) - set(EXPECT) - {"JOINTS_0", "WEIGHTS_0"}
        if extra:
            fail("vertex", f"{tag} carries extra attributes {sorted(extra)} (UVs and tangents are not used: the kit has no textures). Remove them.")
        if g.info(prim["indices"])["componentType"] != 5123:
            fail("vertex", f"{tag} indices must be 16-bit (at most {K.MAX_VERTS} vertices).")
        if not okattr:
            continue
        s = n.get("scale", [1, 1, 1])
        if abs(s[0] - s[1]) > 1e-9 or abs(s[1] - s[2]) > 1e-9 or "rotation" in n:
            fail("format", f"{tag} node must carry one uniform scale and an offset only (they unpack the 16-bit positions).")
        try:
            m = g.lod_mesh(n)
        except (GlbError, struct.error, IndexError) as e:
            fail("file", f"{tag} cannot be decoded: {e}")
            continue
        V, T = m["v"], m["t"]
        nv = len(V)
        tris_all.append(len(T))
        verts_all.append(nv)
        if not T:
            fail("mesh", f"{tag} is empty.")
            continue
        if li < len(C["tris"]) and len(T) > C["tris"][li]:
            fail("budget", f"{tag} has {len(T)} triangles; a {cls} may have {C['tris'][li]} at this level (near / mid / far = {C['tris']}). Simplify the form: a Chromebook draws every one of them.")
        if any(i >= nv for t in T for i in t):
            fail("mesh", f"{tag} has a triangle that points at a vertex that does not exist.")
            continue
        degenerate = sum(1 for a, b, c in T if a == b or b == c or a == c)
        if degenerate:
            fail("mesh", f"{tag} has {degenerate} triangles with no area.")
        for p in V:
            for k in range(3):
                lo[k], hi[k] = min(lo[k], p[k]), max(hi[k], p[k])
        short = sum(1 for nx, ny, nz in m["n"] if abs(math.sqrt(nx * nx + ny * ny + nz * nz) - 1) > 0.06)
        if short:
            fail("normal", f"{tag} has {short} normals that are not unit length.")
        # triangles must face the way their normals point (catches inside-out parts, which the shader would light wrongly)
        flipped = 0
        for a, b, c in T:
            pa, pb, pc = V[a], V[b], V[c]
            ux, uy, uz = pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]
            wx, wy, wz = pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]
            fx, fy, fz = uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx
            na, nb, nc = m["n"][a], m["n"][b], m["n"][c]
            if fx * (na[0] + nb[0] + nc[0]) + fy * (na[1] + nb[1] + nc[1]) + fz * (na[2] + nb[2] + nc[2]) < 0:
                flipped += 1
        if flipped > 0.02 * len(T):
            fail("normal", f"{tag}: {flipped} of {len(T)} triangles face away from their normals (inside-out part). Flip them.")
        # paint: slots, families, default colours
        badslot = badfam = badcol = 0
        for (r, gg, b, _a), (sa, sb, mx, fam) in zip(m["c"], m["sd"]):
            if sa > 15 or sb > 15 or (sa == 0 and (sb != 0 or mx != 0)) or (sa > 0 and sb == 0):
                badslot += 1
                continue
            if fam >= len(P.FAMILIES):
                badfam += 1
                continue
            fams.add(fam)
            if sa:
                slots.add(sa)
                slots.add(sb)
                want = P.to_linear(P.mix(P.SLOT_DEFAULT[sa], P.SLOT_DEFAULT[sb], mx / 255.0))
                if max(abs(want[0] - r), abs(want[1] - gg), abs(want[2] - b)) > 0.012:
                    badcol += 1
        if badslot:
            fail("paint", f"{tag}: {badslot} vertices name a palette slot that does not exist (slots are 1-15; 0 = fixed colour; see art/palette.py SLOTS).")
        if badfam:
            fail("paint", f"{tag}: {badfam} vertices name a surface family that does not exist (0-{len(P.FAMILIES) - 1}; see art/palette.py FAMILIES).")
        if badcol:
            fail("paint", f"{tag}: {badcol} slot vertices do not carry the slot's default colour, so a plain viewer and the fallback would show the wrong colours. Re-export through the toolkit.")
        mixed = sum(1 for a, b, c in T if not (m["sd"][a][3] == m["sd"][b][3] == m["sd"][c][3]))
        if mixed:
            fail("paint", f"{tag}: {mixed} triangles mix two surface families; every triangle has one (split the vertices on the border).")
        # shapes
        names = sorted(m["shapes"])
        if li == 0:
            shapes0 = names
            for nm in names:
                if nm not in K.EXPRESSION_CHANNELS + K.VARIETY_SHAPES + K.HAND_SHAPES:
                    fail("shape", f"shape {nm!r} is not a contract name. Expression channels: {', '.join(K.EXPRESSION_CHANNELS)}. Variety shapes: {', '.join(K.VARIETY_SHAPES)}. Hand shapes: {', '.join(K.HAND_SHAPES)}.")
            face = [nm for nm in names if nm not in K.HAND_SHAPES]
            if face and cls != "head":
                fail("shape", f"a {cls} carries shapes {face}; only heads have face shapes in contract {K.CONTRACT_VERSION}.")
            hands = [nm for nm in names if nm in K.HAND_SHAPES]
            if hands and cls not in ("kid_body", "legwear"):
                fail("shape", f"a {cls} carries hand shapes {hands}; only the body and what is worn on the hands close a hand.")
            if cls == "head":
                for nm in K.HEAD_REQUIRED_SHAPES:
                    if nm not in names:
                        fail("shape", f"head has no shape {nm!r}; every head needs {', '.join(K.HEAD_REQUIRED_SHAPES)} (blink, smile, open mouth and the two other grade bands).")
        elif li == 1 and shapes0 is not None and names != shapes0:
            fail("shape", f"lod1 shapes {names} differ from lod0 {shapes0}; near and mid heads must answer the same channels.")
        # bones: a rigged class names up to four of the 25 kid bones per vertex, weights that add up to 1
        rig = C.get("rigged")
        if m.get("joints") is None:
            if rig:
                fail("skin", f"{tag} has no bone weights (JOINTS_0 / WEIGHTS_0); a {cls} bends with the kid skeleton, so every vertex names its bones. Build it with clay.weights() or clay.rigid(), or pass bones through tools/art.sh import.")
        elif not rig and not C.get("rigged_opt"):
            fail("skin", f"{tag} carries bone weights; a {cls} is not a rigged class in contract {K.CONTRACT_VERSION}.")
        else:
            rig = rig or C["rigged_opt"]                                # hair MAY name the head and the sway bones; hair without weights sits on the head
            names_b = [b for b, _ in K.KID_BONES]
            if cls in ("building", "house_part"):                       # a building's bones are rigid moving pieces, not the kid skeleton (contract 1.3)
                names_b = list(K.BUILDING_BONES)
                soft = sum(1 for wt in m["weights"] if max(wt) != 255)
                if soft:
                    fail("skin", f"{tag}: {soft} vertices are shared between two bones; every vertex of a {cls} follows exactly ONE of {', '.join(K.BUILDING_BONES)} (a moving piece is rigid).")
            allowed = set(range(len(names_b))) if rig is True else {names_b.index(b) for b in rig}
            off = wrong = 0
            if li < 2:
                bones_used.update(j for jn, wt in zip(m["joints"], m["weights"]) for j, w in zip(jn, wt) if w)
            for jn, wt in zip(m["joints"], m["weights"]):
                if sum(wt) != 255:
                    off += 1
                if any(w and (j >= len(names_b) or j not in allowed) for j, w in zip(jn, wt)):
                    wrong += 1
            if off:
                fail("skin", f"{tag}: the weights of {off} vertices do not add up to 1 (255 as stored). Normalise them.")
            if wrong:
                fail("skin", f"{tag}: {wrong} vertices name a bone this class may not use ({'any of the %d kid bones' % len(names_b) if rig is True else ', '.join(rig)}; the bone list is kitspec.{'BUILDING_BONES' if cls in ('building', 'house_part') else 'KID_BONES'}, a joint number is a place in that list).")
        # head-space fit rules
        if cls in HEAD_CLASSES or cls == "head":
            fit_rules(cls, sd, tag, V, T, fail)
    if len(tris_all) == K.LOD_COUNT:
        for i in (1, 2):
            if tris_all[i] > tris_all[0] * K.LOD_RATIO_MAX[i]:
                fail("lod", f"lod{i} has {tris_all[i]} triangles, more than {int(K.LOD_RATIO_MAX[i] * 100)} % of lod0 ({tris_all[0]}): each level must be a real saving.")
    # ---- size, origin, bytes ------------------------------------------------------------------------------------
    if tris_all and hi[0] > lo[0]:
        size = max(hi[k] - lo[k] for k in range(3))
        if size > C["size"]:
            fail("scale", f"the model is {size:.2f} units across; a {cls} is at most {C['size']} (1 unit = 1 game unit; a grade 2-3 kid is 1.80 tall). Wrong export scale?")
        if size < 0.02:
            fail("scale", f"the model is only {size:.4f} units across. Wrong export scale?")
        if C["base"] == "ground":
            if abs(lo[1]) > 0.012:
                fail("origin", f"the lowest point is at y = {lo[1]:.3f}; a {cls} stands on y = 0 (origin at the base).")
            cx, cz = (lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2
            if abs(cx) > 0.25 * max(hi[0] - lo[0], 0.2) or abs(cz) > 0.35 * max(hi[2] - lo[2], 0.2):
                fail("origin", f"the model's middle is {cx:.2f}, {cz:.2f} away from the origin; the origin sits under the middle of the base.")
    if g.size > C["kb"] * 1024:
        fail("budget", f"the file is {g.size / 1024:.1f} KB; a {cls} may be {C['kb']} KB.")
    rep = dict(id=aid, cls=cls, tris=tris_all, verts=verts_all, bytes=g.size, sockets=sorted(socks), families=sorted(fams), slots=sorted(slots), bones=sorted(bones_used),
               shapes=shapes0 or [], lo=[round(x, 4) for x in lo], hi=[round(x, 4) for x in hi], sd=sd)
    return rep, bad


def fit_rules(cls, sd, tag, V, T, fail):
    """Rules in head space that keep head, hair, hats, bands, glasses and devices out of each other at every grade."""
    F = K.FIT
    dist = [K.fit_skull_sd(p) for p in V]
    if cls == "head":
        # the cranium above the hat line must follow the fit skull: everything worn is made for that surface
        off = [d for p, d in zip(V, dist) if p[1] > K.hat_line_y(p[2]) + 0.03]
        if off:
            worst = max(off, key=abs)
            out = sum(1 for d in off if abs(d) > K.FIT_SKULL_TOL)
            if out > 0.01 * len(off):
                fail("fit", f"{tag}: {out} of {len(off)} cranium vertices are more than {K.FIT_SKULL_TOL} from the fit skull (worst {worst:+.4f}). Hats and hair are made for the fit skull; keep the cranium on it and put the character below the hat line.")
        return
    deep = sum(1 for d in dist if d < -0.03)
    if deep > 0.02 * len(V):
        fail("fit", f"{tag}: {deep} vertices are deep inside the head (hidden triangles cost drawing time). Remove what cannot be seen.")
    if cls == "hat":
        mx = F["head_top_max"]
        if any(math.hypot(p[0], p[2]) > mx["radius"] or p[1] > mx["top"] for p in V):
            fail("fit", f"{tag}: the hat reaches outside the head-top envelope (radius {mx['radius']}, top {mx['top']}); it would leave the closet frame and hide the name tag.")
        close = sum(1 for d in dist if d < F["skin_gap"] - 0.0015)
        if close:
            fail("fit", f"{tag}: {close} vertices are closer than {F['skin_gap']} to the fit skull (or inside it): the head would show through. Push them out.")
        front = math.cos(math.radians(F["front_deg"]))
        low = [p for p in V if p[2] > 0 and p[2] / max(math.hypot(p[0], p[2]), 1e-9) > front and p[1] < F["brow_clear_y"] - 0.0015]
        if low and sd.get("fit") != "float":
            fail("fit", f"{tag}: {len(low)} vertices hang below y = {F['brow_clear_y']} in front of the face (lowest {min(p[1] for p in low):.3f}); brows must stay visible under every hat.")
        if sd.get("fit") == "cap":
            thin = sum(1 for p, d in zip(V, dist) if p[1] > K.hat_line_y(p[2]) + F["cap_rim"] and d < F["cap_outer_min"] - 0.0015)
            if thin:
                fail("fit", f"{tag}: {thin} vertices above the rim are closer than {F['cap_outer_min']} to the fit skull; hair pressed under a cap is up to {F['cap_hair_max']} thick and would poke through. Make the cap fuller there.")
            # the cap must reach the hat line all the way round (16 directions)
            # measured along the triangle edges, so a far level with 8 sides is judged as fairly as a near one
            az = [math.atan2(p[0], p[2] + 0.015) for p in V]
            gp = [p[1] - K.hat_line_y(p[2]) for p in V]
            lowest = [9.0] * 16
            for tri in T:
                for i, j in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])):
                    a0, a1 = az[i], az[j]
                    if abs(a0 - a1) > math.pi:                      # the edge crosses the back seam
                        a1 += 2 * math.pi if a1 < a0 else -2 * math.pi
                    lo_, hi_ = min(a0, a1), max(a0, a1)
                    for k in range(16):
                        for c in ((k + 0.5) * math.pi / 8 - math.pi, (k + 0.5) * math.pi / 8 + math.pi, (k + 0.5) * math.pi / 8 - 3 * math.pi):
                            if lo_ <= c <= hi_:
                                t_ = 0.0 if hi_ == lo_ else (c - a0) / (a1 - a0)
                                lowest[k] = min(lowest[k], gp[i] + (gp[j] - gp[i]) * t_)
            gaps = [k for k in range(16) if lowest[k] > F["cap_reach"]]
            if gaps:
                fail("fit", f"{tag}: the cap does not come down to the hat line in {len(gaps)} of 16 directions; cap hair above the line would show. Lower the rim there.")
            # a cap never hangs low over the ear cups: headphones worn with it sit just under its edge
            e = K.HEAD_ANCHORS["earL"]
            low = sum(1 for p in V if abs(p[0]) > 0.11 and math.hypot(p[1] - e[1], p[2] - e[2]) < F["ear_cup_radius"] and p[1] < K.hat_line_y(p[2]) - F["cap_ear_drop"] - 0.0015)
            if low:
                fail("fit", f"{tag}: {low} vertices hang more than {F['cap_ear_drop']} below the hat line where ear cups sit; headphones are worn with a cap (cups just under its edge). Raise the edge there, or make the hat fit 'band' if it covers the ears.")
        if sd.get("fit") not in K.HAT_FITS:
            fail("fit", f"a hat must declare fit = one of {K.HAT_FITS} in its ASSET block (got {sd.get('fit')!r}).")
    if cls == "hair":
        var = sd.get("variant")
        if var not in K.HAIR_VARIANTS:
            fail("fit", f"hair must be one of the variants {K.HAIR_VARIANTS} (file name hair_<style>.<variant>); got {var!r}.")
        mx = F["hair_max"]
        if any(math.hypot(p[0], p[2]) > mx["radius"] or p[1] > mx["top"] or p[1] < mx["bottom"] for p in V):
            fail("fit", f"{tag}: hair reaches outside the hair envelope (radius {mx['radius']}, top {mx['top']}, bottom {mx['bottom']}).")
        if var == "cap":
            out = sum(1 for p, d in zip(V, dist) if p[1] > K.hat_line_y(p[2]) + F["cap_rim"] and d > F["cap_hair_max"] + 0.0015)
            if out:
                fail("fit", f"{tag}: {out} vertices above the hat line are more than {F['cap_hair_max']} from the fit skull; under a cap, hair is pressed flat or it pokes through the hat. Cut or press it.")
        if var in ("cap", "band"):                                  # both leave room for ear cups: headphones go with a hat too
            e = K.HEAD_ANCHORS["earL"]
            out = sum(1 for p, d in zip(V, dist) if abs(p[0]) > 0.11 and math.hypot(p[1] - e[1], p[2] - e[2]) < F["ear_cup_radius"] - 0.012 and d > F["band_hair_max"] + 0.004)
            if out > 0.004 * len(V):
                fail("fit", f"{tag}: {out} vertices stand more than {F['band_hair_max']} off the head where an ear cup sits; a cup would sink into the hair. Press the hair there (art/hair/_hair.py zone()).")
        if var == "band":
            out = sum(1 for p, d in zip(V, dist) if abs(p[2] - F["band_plane_z"]) < F["band_half_width"] and p[1] > K.HEAD_ANCHORS["earL"][1] and d > F["band_hair_max"] + 0.0015)
            if out:
                fail("fit", f"{tag}: {out} vertices lie in the headphone band's path and stand more than {F['band_hair_max']} off the head. Big hair goes BEHIND the band (owner's rule): move the volume back or press it.")
    if cls == "ear_item":
        cz, hw = F["band_plane_z"], F["band_half_width"]
        ears = (K.HEAD_ANCHORS["earL"], K.HEAD_ANCHORS["earR"])
        out = 0
        var = sd.get("variant")
        if var is not None and var not in K.EAR_VARIANTS:
            fail("fit", f"an ear item's variant must be one of {K.EAR_VARIANTS} (file name <id>.cap); got {var!r}.")
        if var == "cap":                                            # worn with a cap hat: no band, cups under the hat's edge
            high = sum(1 for p in V if p[1] > K.hat_line_y(p[2]) - F["cup_cap_top"] + 0.0015)
            if high:
                fail("fit", f"{tag}: {high} vertices come higher than {F['cup_cap_top']} below the hat line; with a cap hat the band is under the hat (not drawn) and the cups sit under its edge.")
        for p, d in zip(V, dist):
            in_cup = any(math.dist(p, e) <= F["ear_cup_radius"] for e in ears)
            in_band = var != "cap" and abs(p[2] - cz) <= hw and F["band_inner"] - 0.0015 <= d <= F["band_outer"] + 0.0015
            in_rear_band = var == "cap" and p[2] <= cz + 0.004 and p[1] <= K.hat_line_y(p[2]) - F["cup_cap_top"] + 0.0015 and 0.004 <= d <= 0.135
            if not (in_cup or in_band or in_rear_band):
                out += 1
        if out:
            fail("fit", f"{tag}: {out} vertices are outside the band path and the ear-cup zones; hair leaves exactly that room free and nothing more.")
    if cls == "device" and sd.get("slot") == "eyes":
        b = F["glasses_box"]
        out = sum(1 for p in V if any(p[k] < b["lo"][k] or p[k] > b["hi"][k] for k in range(3)))
        if out:
            fail("fit", f"{tag}: {out} vertices are outside the glasses box {b['lo']} .. {b['hi']}.")


def house_rules(ents, reports):
    """Homes (contract 1.3): the motion table of every building, and every home the ladder can ask for stays inside the
    building budget, the mover limit and one spot table."""
    bad = []
    for aid, e in ents.items():
        if e.get("class") not in ("building", "house_part"):
            continue
        used = set(reports[aid].get("bones", [])) - {0} if aid in reports else set()
        mo = e.get("motion") or {}
        for bone, d in mo.items():
            if bone not in K.BUILDING_BONES[1:]:
                bad.append(f"{aid}: motion names {bone!r}; a building's moving bones are {', '.join(K.BUILDING_BONES[1:])}.")
            elif d.get("kind") not in K.MOTION_KINDS or len(d.get("pivot", [])) != 3 or len(d.get("axis", [])) != 3 or not d.get("period", 0) > 0:
                bad.append(f"{aid}: motion of {bone} needs kind (one of {', '.join(K.MOTION_KINDS)}), pivot [x, y, z], axis [x, y, z] and period in seconds.")
            elif d["kind"] != "spin" and not (d.get("deg") or d.get("amount")):
                bad.append(f"{aid}: motion of {bone} is a {d['kind']} with no size (deg for sway, amount for bob).")
        for j in sorted(used):
            if K.BUILDING_BONES[j] not in mo:
                bad.append(f"{aid}: vertices follow {K.BUILDING_BONES[j]} but the manifest gives it no motion; add it to the script's motion().")
        for bone in mo:
            if bone in K.BUILDING_BONES and K.BUILDING_BONES.index(bone) not in used:
                bad.append(f"{aid}: motion is given for {bone} but no vertex follows it.")
    if not any(a.startswith("home_body") for a in ents):
        return bad
    budget = K.CLASSES["building"]["tris"]
    combos = []
    for coin in range(4):                                        # coin steps come in order; the two badge steps at any time (D49, W-21)
        for star in (0, 1):
            for castle in (0, 1):
                st = list(K.HOUSE_STEPS[:coin + 1][:3]) + (["two_storey"] if coin == 3 else []) + (["star_roof"] if star else []) + (["castle_trim"] if castle else [])
                for roof in ([None] + list(K.HOUSE_ROOFS[2:]) if star else [None]):
                    combos.append((st, roof, None))
    for th in K.HOUSE_THEMES:
        for castle in (0, 1):
            combos.append((["cabin"] + (["castle_trim"] if castle else []), None, th))
    worst, fences_told, deco_told = [0, 0, 0], set(), set()
    for st, roof, th in combos:
        parts = K.house_parts(st, roof, th)
        miss = [q for q in parts if q not in ents]
        if miss:
            bad.append(f"a home with steps {st}{' roof ' + roof if roof else ''}{' theme ' + th if th else ''} needs {miss[0]}, which is not in the kit.")
            continue
        own, deco, _fence = K.house_split(parts)                  # the fence and the decorations have their own budgets
        tr = [sum(ents[q]["tris"][i] for q in own) for i in range(3)]
        dt = [sum(ents[q]["tris"][i] for q in deco) for i in range(3)]
        worst = [max(a, b) for a, b in zip(worst, tr)]
        lim = budget if th else K.HOUSE_HOME_TRIS                # a theme is one building file; an assembled home has its own near budget
        if any(t > b for t, b in zip(tr, lim)):
            bad.append(f"the home {' + '.join(own)} is {tr} triangles; {'a themed home' if th else 'an assembled home'} may be {list(lim)}. Thin the heaviest module.")
        if any(t > b for t, b in zip(dt, K.HOUSE_DRESS_TRIS)):
            bad.append(f"the decorations {' + '.join(deco)} are {dt} triangles; lights, door things and smoke together may be {list(K.HOUSE_DRESS_TRIS)}.") if tuple(deco) not in deco_told else None
            deco_told.add(tuple(deco))
        if any(t > b for t, b in zip(ents[parts[-1]]["tris"], K.HOUSE_FENCE_TRIS)):
            bad.append(f"{parts[-1]} is {ents[parts[-1]]['tris']} triangles; a fence may be {list(K.HOUSE_FENCE_TRIS)}.") if parts[-1] not in fences_told else None
            fences_told.add(parts[-1])
        movers = sum(len(ents[q].get("motion") or {}) for q in parts)
        if movers > K.HOUSE_MOVERS_MAX:
            bad.append(f"the home {' + '.join(parts)} has {movers} moving pieces; at most {K.HOUSE_MOVERS_MAX} (each is one more draw call).")
        seen = {}
        for q in parts:                                          # two modules of one home never claim the same socket
            for sname in ents[q].get("sockets", []):
                if sname in seen and sname not in K.HOUSE_SPOTS:
                    bad.append(f"{q} and {seen[sname]} both carry sock_{sname}; in one home a socket comes from one module.")
                seen.setdefault(sname, q)
        need = [k for k in list(K.SOCKETS["building"]["required"]) + [f"yard_{i}" for i in range(8)] + ["mailbox"] if k not in seen and not any(x.split("_")[0] == k for x in seen)]
        if need:
            bad.append(f"the home {' + '.join(parts)} has no sock_{need[0]}: an assembled home carries every building socket.")
    if not bad:
        print(f"homes: {len(combos)} homes the ladder and the themes can ask for; the heaviest levels are {worst} triangles of {list(K.HOUSE_HOME_TRIS)}")
    return bad


def gz_size(path):
    return len(zlib.compress(open(path, "rb").read(), 9))


def check_folder(folder):
    total_bad = 0
    files = sorted(f for f in os.listdir(folder) if f.endswith(".glb"))
    reports = {}
    for f in files:
        rep, bad = check_file(os.path.join(folder, f))
        for b in bad:
            print(f"FAIL {f}: {b}")
        total_bad += len(bad)
        if rep:
            reports[rep["id"]] = rep
            if rep["cls"] == "clips":
                print(f"{'ok  ' if not bad else 'BAD '} {f:30s} {'clips':11s} {len(rep['clips'])} clips {rep['bytes']:21d} B  gzip {gz_size(os.path.join(folder, f)):6d} B")
                continue
            print(f"{'ok  ' if not bad else 'BAD '} {f:30s} {rep['cls']:11s} tris {'/'.join(map(str, rep['tris'])):16s} {rep['bytes']:7d} B  gzip {gz_size(os.path.join(folder, f)):6d} B  sockets {len(rep['sockets'])}  shapes {len(rep['shapes'])}")
    # ---- manifest ------------------------------------------------------------------------------------------------
    mp = os.path.join(folder, "manifest.json")
    mbad = []
    if not os.path.exists(mp):
        mbad.append("manifest.json is missing; run tools/art.sh build --all.")
    else:
        man = json.load(open(mp))
        if str(man.get("contract", {}).get("version", "")).split(".")[0] != K.CONTRACT_VERSION.split(".")[0]:
            mbad.append(f"manifest contract version {man.get('contract', {}).get('version')!r} does not match {K.CONTRACT_VERSION}.")
        if man.get("contract") != json.loads(json.dumps(K.export())):
            mbad.append("the contract block in the manifest is not what art/kitspec.py says; rebuild so the game reads the current numbers.")
        ents = man.get("assets", {})
        packs = man.get("clips", {})
        for aid in [a for a, r in reports.items() if r["cls"] == "clips"]:
            rep = reports.pop(aid)
            e = packs.get(aid)
            if not e or e.get("sha256") != hashlib.sha256(open(os.path.join(folder, aid + ".glb"), "rb").read()).hexdigest() or sorted(e.get("clips", {})) != sorted(rep["clips"]):
                mbad.append(f"{aid}.glb is not the clip pack the manifest describes; run tools/art.sh build clips.")
        for aid in packs:
            if not os.path.exists(os.path.join(folder, aid + ".glb")):
                mbad.append(f"the manifest lists the clip pack {aid} but {aid}.glb is missing.")
        for aid, rep in reports.items():
            e = ents.get(aid)
            if not e:
                mbad.append(f"{aid}.glb is in the folder but not in the manifest; run tools/art.sh build --all.")
                continue
            sha = hashlib.sha256(open(os.path.join(folder, aid + ".glb"), "rb").read()).hexdigest()
            if e.get("sha256") != sha:
                mbad.append(f"{aid}: the file's hash is not the one in the manifest (file changed without a rebuild, or a stale manifest).")
            if e.get("tris") != rep["tris"] or e.get("class") != rep["cls"]:
                mbad.append(f"{aid}: the manifest's triangle counts or class differ from the file.")
            for k in ("slot", "fit", "variant"):
                if e.get(k) != rep["sd"].get(k):
                    mbad.append(f"{aid}: manifest {k} = {e.get(k)!r} but the file says {rep['sd'].get(k)!r}.")
            if e.get("slot") and e["slot"] not in K.WEAR_SLOTS:
                mbad.append(f"{aid}: wearable slot {e['slot']!r} is not a contract slot ({', '.join(K.WEAR_SLOTS)}).")
            elif e.get("slot") and K.WEAR_SLOTS[e["slot"]]["cls"] != rep["cls"]:
                mbad.append(f"{aid}: slot {e['slot']} takes class {K.WEAR_SLOTS[e['slot']]['cls']}, but the file is a {rep['cls']}.")
        for aid in ents:
            if aid not in reports:
                mbad.append(f"the manifest lists {aid} but {aid}.glb is missing or unreadable.")
        mbad += house_rules(ents, reports)
        # hair styles must ship every variant a hat can ask for
        styles = {}
        for aid, rep in reports.items():
            if rep["cls"] == "hair" and "." in aid:
                styles.setdefault(aid.split(".")[0], set()).add(aid.split(".")[1])
        for st, have in styles.items():
            need = set(man.get("hair_variants_required", K.HAIR_VARIANTS))
            if need - have:
                mbad.append(f"hair style {st} lacks variants {sorted(need - have)}: a hat that needs one would have nothing to sit on.")
    pp = os.path.join(folder, "palette.json")
    if not os.path.exists(pp) or json.load(open(pp)) != json.loads(json.dumps(P.export())):
        mbad.append("palette.json is missing or is not what art/palette.py says; run tools/art.sh build --all.")
    for b in P.self_check():
        mbad.append("palette: " + b)
    for b in mbad:
        print(f"FAIL manifest: {b}")
    total_bad += len(mbad)
    print(f"{len(files)} files, {sum(r['bytes'] for r in reports.values())} bytes, {total_bad} problems")
    return total_bad


# ---------------------------------------------------------------------------------------------------------------
# Self test: break a good file in known ways; every broken copy must be refused.
# ---------------------------------------------------------------------------------------------------------------
def _rewrite(src, dst, edit_json=None, edit_bin=None, new_id=None):
    raw = open(src, "rb").read()
    n = struct.unpack_from("<I", raw, 12)[0]
    j = json.loads(raw[20:20 + n])
    m = struct.unpack_from("<I", raw, 20 + n)[0]
    b = bytearray(raw[28 + n: 28 + n + m])
    if edit_json:
        edit_json(j)
    if edit_bin:
        edit_bin(j, b)
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(b)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(b), b"BIN\0") + bytes(b)
    open(dst, "wb").write(out)


def selftest(kit, tmp):
    os.makedirs(tmp, exist_ok=True)
    good = sorted(f for f in os.listdir(kit) if f.endswith(".glb"))
    if not good:
        print("selftest: no .glb in", kit)
        return 2
    pick = lambda cls: next((f for f in good if Glb(os.path.join(kit, f)).root()["extras"]["sd"]["class"] == cls), None)
    prop, hat, head = pick("prop_small"), pick("hat"), pick("head")
    ears, pack = next((f for f in good if f.endswith(".cap.glb") and Glb(os.path.join(kit, f)).root()["extras"]["sd"]["class"] == "ear_item"), None), pick("clips")

    def clips_of(j):
        return j["nodes"][0]["extras"]["sd_clips"]["clips"]

    def open_loop(j, b):                       # a loop whose last key is not its first
        e = next(c for c in clips_of(j) if c["loop"] and c["moving"])
        o = e["off"] + 8 * len(e["still"]) + 8 * len(e["moving"]) * (e["keys"] - 1)
        b[o: o + 8] = struct.pack("<4h", 0, 23170, 0, 23170)

    def move_root(j):                          # a clip that drives the root
        clips_of(j)[0]["still"][0] = 0

    def squash_quat(j, b):                     # a rotation that is not a rotation
        e = clips_of(j)[0]
        b[e["off"]: e["off"] + 8] = struct.pack("<4h", 9000, 0, 0, 9000)

    def raise_cups(j):                         # headphone cups pushed up under the hat
        for n in j["nodes"]:
            if "mesh" in n:
                n["translation"] = [n["translation"][0], n["translation"][1] + 0.05, n["translation"][2]]

    def root_of(j):
        return j["nodes"][j["scenes"][0]["nodes"][0]]

    def scale_up(j):
        for n in j["nodes"]:
            if "mesh" in n:
                n["scale"] = [x * 100 for x in n["scale"]]

    def rename_socket(j):
        for n in j["nodes"]:
            if n.get("name", "").startswith("sock_"):
                n["name"] = "sock_renamed"
                return

    def drop_socket(j):
        r = root_of(j)
        for i in list(r["children"]):
            if j["nodes"][i].get("name") == "sock_crown":
                r["children"].remove(i)

    def lift(j):
        for n in j["nodes"]:
            if "mesh" in n:
                n["translation"][1] += 0.5

    def own_material(j):
        j["materials"][0]["name"] = "MyShinyPlastic"

    def add_texture(j):
        j["images"] = [{"uri": "wood.png"}]
        j["textures"] = [{"source": 0}]

    def draco(j):
        j["extensionsUsed"].append("KHR_draco_mesh_compression")

    def bad_slot(j, b):
        v = j["bufferViews"][j["accessors"][j["meshes"][0]["primitives"][0]["attributes"]["_SD"]]["bufferView"]]
        for k in range(0, 40):
            b[v["byteOffset"] + k * 4] = 77

    def same_lods(j):
        m0 = next(n["mesh"] for n in j["nodes"] if n.get("name", "").endswith("_lod0"))
        for n in j["nodes"]:
            if "mesh" in n:
                n["mesh"] = m0

    def shrink_hat(j):
        for n in j["nodes"]:
            if "mesh" in n:
                c = K.FIT_SKULL["centre"]
                n["translation"] = [c[i] + (n["translation"][i] - c[i]) * 0.86 for i in range(3)]
                n["scale"] = [x * 0.86 for x in n["scale"]]

    def drop_hat(j):
        for n in j["nodes"]:
            if "mesh" in n:
                n["translation"][1] -= 0.07

    def rename_shape(j):
        for m in j["meshes"]:
            if m.get("extras", {}).get("targetNames"):
                m["extras"]["targetNames"] = ["Smile_01" if x == "x_smile" else x for x in m["extras"]["targetNames"]]

    def move_anchor(j):
        for n in j["nodes"]:
            if n.get("name") == "sock_earL":
                n["translation"][1] += 0.03

    coat, body = pick("coat"), pick("kid_body")

    def drop_weights(j):
        for m in j["meshes"]:
            for pr in m["primitives"]:
                pr["attributes"].pop("JOINTS_0", None)
                pr["attributes"].pop("WEIGHTS_0", None)

    def _view(j, attr):
        a = j["accessors"][j["meshes"][0]["primitives"][0]["attributes"][attr]]
        return j["bufferViews"][a["bufferView"]]["byteOffset"] + a.get("byteOffset", 0), a["count"]

    def body_bone_on_head(j, b):                                    # a head may only name head, eyeL, eyeR
        o, n = _view(j, "JOINTS_0")
        for k in range(min(n, 30)):
            b[o + k * 4] = 12

    def weights_short(j, b):
        o, n = _view(j, "WEIGHTS_0")
        for k in range(min(n, 30)):
            b[o + k * 4:o + k * 4 + 4] = bytes([100, 0, 0, 0])

    def bone_past_end(j, b):
        o, n = _view(j, "JOINTS_0")
        for k in range(min(n, 30)):
            b[o + k * 4] = 200

    def hand_shape_on_head(j):
        for m in j["meshes"]:
            if m.get("extras", {}).get("targetNames"):
                m["extras"]["targetNames"] = ["h_gripL" if x == "x_cheek" else x for x in m["extras"]["targetNames"]]

    def bad_cover(j):
        root_of(j)["extras"]["sd"]["covers"] = ["elbowL"]

    home, themed = ("home_body.s1.glb" if "home_body.s1.glb" in good else None), next((f for f in good if f.startswith("theme_")), None)

    def move_door(j):                                               # the door is where the game puts the mat, the wreath and the path
        for n in j["nodes"]:
            if n.get("name") == "sock_door":
                n["translation"][0] += 0.4

    def drop_yard_spot(j):                                          # a theme that takes a decoration place away
        r = root_of(j)
        for i in list(r["children"]):
            if j["nodes"][i].get("name") == "sock_yard_3":
                r["children"].remove(i)

    def soft_mover(j, b):                                           # a moving piece is rigid: no vertex follows two bones
        o, n = _view(j, "WEIGHTS_0")
        o2, _n = _view(j, "JOINTS_0")
        for k in range(min(n, 30)):
            b[o + k * 4:o + k * 4 + 4] = bytes([128, 127, 0, 0])
            b[o2 + k * 4:o2 + k * 4 + 4] = bytes([0, 1, 0, 0])

    def fifth_bone(j, b):                                           # a building has base and three moving bones, no more
        o, n = _view(j, "JOINTS_0")
        for k in range(min(n, 30)):
            b[o + k * 4] = 4

    cases = [(home, "home whose door is not where every home has it", move_door, None, "spot"),
             (themed, "themed home that lost a decoration spot", drop_yard_spot, None, "spot"),
             (themed, "moving piece that bends (a vertex on two bones)", None, soft_mover, "skin"),
             (themed, "building bone that does not exist", None, fifth_bone, "skin"),
             (coat, "coat that lost its bone weights", drop_weights, None, "skin"),
             (head, "head that names a body bone", None, body_bone_on_head, "skin"),
             (body, "weights that do not add up to 1", None, weights_short, "skin"),
             (coat, "bone number past the end of the skeleton", None, bone_past_end, "skin"),
             (head, "hand shape on a head", hand_shape_on_head, None, "shape"),
             (coat, "covers a bone that does not exist", bad_cover, None, "covers"),
             (prop, "wrong scale (exported 100 times too big)", scale_up, None, "scale"),
             (prop, "renamed socket", rename_socket, None, "socket"),
             (prop, "origin not at the base", lift, None, "origin"),
             (prop, "brings its own material", own_material, None, "material"),
             (prop, "brings a texture", add_texture, None, "format"),
             (prop, "uses a compression the loader cannot read", draco, None, "format"),
             (prop, "palette slot that does not exist", None, bad_slot, "paint"),
             (prop, "detail levels that save nothing", same_lods, None, "lod"),
             (hat, "hat shrunk into the head", shrink_hat, None, "fit"),
             (hat, "hat pulled down over the brows", drop_hat, None, "fit"),
             (head, "missing socket (crown)", drop_socket, None, "socket"),
             (head, "renamed expression shape", rename_shape, None, "shape"),
             (head, "ear moved (anchor off its fixed point)", move_anchor, None, "anchor"),
             (ears, "headphone cups pushed up under the hat", raise_cups, None, "fit"),
             (pack, "a loop that does not close", None, open_loop, "clips"),
             (pack, "a clip that moves the root", move_root, None, "clips"),
             (pack, "a rotation that is not unit length", None, squash_quat, "clips")]
    wrong = 0
    for src, what, ej, eb, rule in cases:
        if not src:
            print(f"skip  {what}: no file of that class in {kit}")
            continue
        dst = os.path.join(tmp, src)
        _rewrite(os.path.join(kit, src), dst, ej, eb)
        rep, bad = check_file(dst)
        hit = [b for b in bad if b.startswith(rule + ":")]
        if hit:
            print(f"refused as it should be  [{what}] {src}: {hit[0][:150]}")
        else:
            print(f"NOT CAUGHT  [{what}] {src}: expected a '{rule}' failure, got {bad[:2]}")
            wrong += 1
        os.remove(dst)
    # and the good files must still pass
    for f in good:
        rep, bad = check_file(os.path.join(kit, f))
        if bad:
            print(f"NOT CLEAN  {f}: {bad[0]}")
            wrong += 1
    # the rules of an assembled home read the manifest: break a copy of it four ways, each must be told
    mp, more = os.path.join(kit, "manifest.json"), 0
    if themed and os.path.exists(mp):
        ents = json.load(open(mp))["assets"]
        reps = {}
        for f in good:
            if f.startswith(("home_", "theme_")):
                rep, _bad = check_file(os.path.join(kit, f))
                reps[rep["id"]] = rep
        tid = themed[:-4]

        def no_motion(e):
            e[tid].pop("motion", None)

        def fat_roof(e):
            e["home_roof.star"]["tris"] = [t * 4 for t in e["home_roof.star"]["tris"]]

        def fat_fence(e):
            e["home_fence.fort"]["tris"] = [t * 2 for t in e["home_fence.fort"]["tris"]]

        def lost_theme(e):
            e.pop(tid)

        def fat_lights(e):
            e["home_lights.eave"]["tris"] = [t * 5 for t in e["home_lights.eave"]["tris"]]

        for what, edit, word in (("moving piece without a motion in the manifest", no_motion, "no motion"), ("home over the building budget", fat_roof, "an assembled home may be"),
                                 ("fence over the fence budget", fat_fence, "a fence may be"), ("decorations over their budget", fat_lights, "together may be"), ("theme the contract names but the kit lacks", lost_theme, "not in the kit")):
            e2 = json.loads(json.dumps(ents))
            edit(e2)
            import io, contextlib
            with contextlib.redirect_stdout(io.StringIO()):
                told = house_rules(e2, reps)
            hit = [t for t in told if word in t]
            more += 1
            if hit:
                print(f"refused as it should be  [{what}] {hit[0][:150]}")
            else:
                print(f"NOT CAUGHT  [{what}]: expected a problem with '{word}', got {told[:2]}")
                wrong += 1
    print(f"selftest: {len(cases) + more} broken samples, {wrong} wrong results")
    return 1 if wrong else 0


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        print(__doc__)
        sys.exit(2)
    if a[0] == "--selftest":
        kit = a[1] if len(a) > 1 else os.path.join(ROOT, "assets", "kit")
        tmp = a[2] if len(a) > 2 else os.path.join(os.environ.get("TMPDIR", "/var/tmp"), "sd-art-selftest")
        sys.exit(selftest(kit, tmp))
    target = a[0]
    if os.path.isdir(target):
        sys.exit(1 if check_folder(target) else 0)
    rep, bad = check_file(target)
    for b in bad:
        print(f"FAIL {os.path.basename(target)}: {b}")
    if rep and not bad:
        print(f"ok   {os.path.basename(target)}: {rep['cls']} tris {rep['tris']} {rep['bytes']} bytes")
    sys.exit(1 if bad else 0)
