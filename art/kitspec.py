"""The model contract as data. art/CONTRACT.md explains it; tools/art_check/contract.py enforces it; the build
writes it into assets/kit/manifest.json so the game reads data, not code.

Pure Python (no Blender, no numpy). Everything a model file must obey is a number or a name in this file.
Game axes: Y up, +Z is the front (toward the camera when a kid faces you), X to the kid's left. 1 unit = 1 game unit.
"""
import math

CONTRACT_VERSION = "1.0.0"          # major.minor.patch: the game loads any file with the same major number
GENERATOR = "snowday-art-kit"

# ----------------------------------------------------------------------------------------------------------------
# File format (what three.js r128's GLTFLoader reads with no decoder): GLB 2.0, one buffer, KHR_mesh_quantization.
# ----------------------------------------------------------------------------------------------------------------
VERTEX = dict(                      # 20 bytes a vertex, 28 when skinned; one plain block per attribute (not interleaved)
    POSITION=("int16 x3, normalized, +2 pad", 8),
    NORMAL=("int8 x3, normalized, +1 pad", 4),
    COLOR_0=("uint8 x4, normalized: RGB = colour (linear), A = baked shade (1 open, 0 hidden)", 4),
    _SD=("uint8 x4: slot A, slot B, mix A->B (0-255), surface family", 4),
    JOINTS_0=("uint8 x4 (rigged files only)", 4),
    WEIGHTS_0=("uint8 x4, normalized, sum 255 (rigged files only)", 4),
)
MAX_VERTS = 65535                   # indices are 16-bit
MATERIAL_NAME = "sd_clay"           # the one material every file names; the game swaps in its shared shader
LOD_COUNT = 3                       # lod0 near, lod1 mid, lod2 far. Node names <id>_lod0 .. <id>_lod2
LOD_RATIO_MAX = (1.0, 0.62, 0.30)   # lod1 at most 62 % of lod0's triangles, lod2 at most 30 %: a real step each time
MORPH_LIVE_MAX = 8                  # r128 blends at most 8 morph targets at once in the shader

# ----------------------------------------------------------------------------------------------------------------
# Budgets. Triangles per detail level and kilobytes of GLB (all LODs together, before gzip) per class.
# Reasoning in art/DIRECTION.md "Budgets". size = largest allowed side of the bounding box, in units.
# ----------------------------------------------------------------------------------------------------------------
CLASSES = {
    #  class          near   mid   far   kb   size  base rule   what it is
    "kid_body":   dict(tris=(3000, 1500, 400), kb=150, size=2.4, base="ground", rigged=True, note="body with hands and feet, no head"),
    "head":       dict(tris=(2800, 1300, 320), kb=260, size=0.8, base="frame", note="head, neck, ears, eyes, brows, teeth; expression shapes"),
    "hair":       dict(tris=(1500, 700, 200), kb=60, size=1.3, base="frame", note="one fitted variant of one style"),
    "hat":        dict(tris=(900, 450, 150), kb=40, size=1.3, base="frame", note="head_top items"),
    "ear_item":   dict(tris=(700, 350, 120), kb=30, size=0.8, base="frame", note="headphones, earmuffs"),
    "device":     dict(tris=(400, 200, 60), kb=16, size=0.5, base="frame", note="glasses, hearing aids, cochlear implants, face items"),
    "coat":       dict(tris=(1800, 900, 250), kb=80, size=1.6, base="frame", note="torso items"),
    "pack":       dict(tris=(900, 450, 150), kb=40, size=1.2, base="frame", note="back items"),
    "legwear":    dict(tris=(900, 450, 150), kb=40, size=1.4, base="frame", note="trousers, boots, mittens, scarves (each)"),
    "pet":        dict(tris=(2500, 1000, 300), kb=110, size=1.6, base="ground", note="twelve pets on two shared skeletons"),
    "ride":       dict(tris=(3500, 1500, 500), kb=150, size=4.0, base="ground", note="rides and wheelchairs"),
    "prop_small": dict(tris=(800, 400, 150), kb=40, size=2.6, base="ground", note="lanterns, benches, yard decorations"),
    "tree":       dict(tris=(1500, 600, 200), kb=70, size=7.0, base="ground", note="trees and big plants"),
    "building":   dict(tris=(6000, 2500, 800), kb=260, size=14.0, base="ground", note="houses, the Lodge, game entrances"),
}
# A dressed kid on screen (your own kid, near): head 2,800 + body 3,000 + hair 1,500 + one hat or pack 900 = 8,200,
# trimmed to the plan's 8,000 by the assembler dropping hidden parts. Classmates use lod1 (about 4,000), far kids lod2.
KID_DRESSED_TRIS = (8000, 4000, 900)
KID_DRAW_CALLS = 2                  # one skinned mesh for the body and everything worn, one for the head
SCENE_BUDGET = dict(town=dict(draws=90, draws_with_kids=130, tris=160000), town_low=dict(draws=45, draws_with_kids=75, tris=90000),
                    game=dict(draws=70, tris=120000))
TEXTURES = dict(kit_textures=0, shared=("grain 64x64 (off on low)", "matcap atlas 256x256 (plan A-11)", "face detail atlas 256x256 per visible kid, optional"),
                kit_bytes=0)

# ----------------------------------------------------------------------------------------------------------------
# Skeletons. Fixed names and ORDER (the index is the joint number in every clip and every skinned file).
# Rest pose: every bone's rest rotation is identity (bones are named points; children sit at offsets), arms 24 degrees
# from straight down (A-pose), feet at y = 0, facing +Z. Clips are rotation-only except `root` (may move).
# ----------------------------------------------------------------------------------------------------------------
KID_BONES = [  # name, parent
    ("root", None), ("hips", "root"), ("spine", "hips"), ("chest", "spine"), ("neck", "chest"), ("head", "neck"),
    ("eyeL", "head"), ("eyeR", "head"),
    ("shoulderL", "chest"), ("armL", "shoulderL"), ("foreL", "armL"), ("handL", "foreL"),
    ("shoulderR", "chest"), ("armR", "shoulderR"), ("foreR", "armR"), ("handR", "foreR"),
    ("thighL", "hips"), ("shinL", "thighL"), ("footL", "shinL"),
    ("thighR", "hips"), ("shinR", "thighR"), ("footR", "shinR"),
    ("tail", "head"), ("scarf", "chest"), ("pack", "chest"),          # spring bones: hair tail, scarf end, pack sway
]
PET_BONES_FOUR = [("root", None), ("hips", "root"), ("spine", "hips"), ("neck", "spine"), ("head", "neck"), ("earL", "head"), ("earR", "head"),
                  ("legFL", "spine"), ("legFR", "spine"), ("legBL", "hips"), ("legBR", "hips"), ("tail", "hips"), ("tail2", "tail")]
PET_BONES_TWO = [("root", None), ("hips", "root"), ("spine", "hips"), ("head", "spine"), ("wingL", "spine"), ("wingR", "spine"),
                 ("legL", "hips"), ("legR", "hips"), ("tail", "hips")]
BONE_BUDGET = dict(kid=28, pet=16, ride=6, prop=0, building=4)

# ----------------------------------------------------------------------------------------------------------------
# Head space and the FIT SKULL.
# Head space = the `head` bone's frame: origin at the pivot where the skull sits on the neck, Y up, +Z out of the face.
# The fit skull is a plain ellipsoid. Any head model must keep its cranium (everything above the hat line) within
# FIT_SKULL_TOL of it, and keep the anchors below where they are. Hair, hats, bands, glasses and devices are made
# against the fit skull and the anchors ONLY, never against a particular head mesh. That is what lets a head be
# re-sculpted, and a hat be swapped, without either one knowing about the other.
# The head keeps ONE size at every grade band (children's heads grow little from 5 to 11; their bodies grow a lot),
# so anything that fits the fit skull fits every band. Bands differ below the eye line only (jaw, chin, cheeks, neck).
# ----------------------------------------------------------------------------------------------------------------
FIT_SKULL = dict(centre=(0.0, 0.195, -0.015), radii=(0.215, 0.200, 0.235))
FIT_SKULL_TOL = 0.006
HEAD_ANCHORS = {     # socket name: position in head space. Fixed for every head, every band.
    "crown": (0.0, 0.395, -0.015), "brow": (0.0, 0.168, 0.214), "noseBridge": (0.0, 0.108, 0.200),
    "eyeL": (0.088, 0.105, 0.128), "eyeR": (-0.088, 0.105, 0.128),
    "earL": (0.222, 0.085, -0.020), "earR": (-0.222, 0.085, -0.020),
    "cheekL": (0.135, 0.020, 0.150), "cheekR": (-0.135, 0.020, 0.150),
    "nape": (0.0, 0.020, -0.215), "mouth": (0.0, -0.022, 0.222),
}
HEAD_BAND_ANCHORS = {   # these move with the grade band (and with face variety): read them from the head's manifest entry
    "chin": {"k1": (0.0, -0.072, 0.158), "g23": (0.0, -0.085, 0.165), "g45": (0.0, -0.100, 0.170)},
}
EYE_RADIUS = 0.060                  # eyeball radius; glasses and lids are made for this
# The hat line: a tilted plane. Above it is hat country; below it are the face, ears and nape.
#   y = HAT_LINE_Y0 + HAT_LINE_SLOPE * z     (front of the forehead 0.235, above the ear tops 0.147, low at the back 0.06)
HAT_LINE_Y0, HAT_LINE_SLOPE = 0.153, 0.389
FIT = dict(
    skin_gap=0.004,        # nothing worn comes closer than this to the fit skull (no flicker against the skin)
    hair_min=0.006,        # hair that lies on the head is at least this thick
    cap_hair_max=0.030,    # under a cap, hair above the hat line is pressed to at most this
    cap_outer_min=0.040,   # above the hat line (+ rim) a cap's surface is at least this far out: pressed hair never shows through
    cap_rim=0.020,         # height of the rim zone above the hat line where a cap may close in toward the skin
    cap_reach=0.030,       # a cap must come down to within this of the hat line all the way round
    brow_clear_y=0.212,    # in front (within 55 degrees of straight ahead) nothing on the head top hangs below this: brows stay visible
    front_deg=55.0,
    band_plane_z=-0.020,   # headphone and earmuff bands live in a slab around this plane (through both ears, over the crown)
    band_half_width=0.040, # half thickness of that slab
    band_inner=0.034, band_outer=0.085,      # the band sits between these distances from the fit skull
    band_hair_max=0.030,   # inside the slab and inside the ear-cup zones, hair is pressed to at most this (D83: poofs sit BEHIND the band)
    ear_cup_radius=0.105,  # ear cups stay inside a ball of this radius round each ear anchor
    device_zone=dict(centre=(0.205, 0.120, -0.060), radius=0.060, max_thick=0.022),   # behind and above the ear (mirrored for R)
    glasses_box=dict(lo=(-0.235, 0.050, 0.020), hi=(0.235, 0.165, 0.275)),            # glasses and their arms stay inside this box
    head_top_max=dict(radius=0.62, top=1.05),       # tallest and widest any head-top item may be, from the head origin
    hair_max=dict(radius=0.52, top=0.72, bottom=-0.75),
)
HAIR_VARIANTS = ("open", "band", "cap", "perch")       # every hair style ships all four
HAT_FITS = ("cap", "band", "perch", "float")           # every head-top or ear item declares one
HAT_NEEDS_HAIR = dict(cap="cap", band="band", perch="perch", float="open", none="open")

# ----------------------------------------------------------------------------------------------------------------
# Wearable slots: where an item attaches (its origin sits on that frame with no offset), its class and what it blocks.
# ----------------------------------------------------------------------------------------------------------------
WEAR_SLOTS = {
    "hair":       dict(frame="head", cls="hair", fits=HAIR_VARIANTS, note="or a head covering (hijab, turban, patka, kippah, bonnet)"),
    "head_top":   dict(frame="head", cls="hat", fits=HAT_FITS),
    "ears":       dict(frame="head", cls="ear_item", fits=("band", "float"), note="headphones, earmuffs: band in FRONT of big hair (D83)"),
    "ear_device": dict(frame="head", cls="device", fits=("left", "right", "both"), note="cochlear implant, hearing aid: always free, never blocked (D20)"),
    "eyes":       dict(frame="head", cls="device", note="glasses, their own slot: work with cheek stickers and every hat"),
    "lower_face": dict(frame="head", cls="device"),
    "face_fun":   dict(frame="head", cls="device", note="stickers, face paint"),
    "neck":       dict(frame="chest", cls="legwear", note="scarves"),
    "torso":      dict(frame="root", cls="coat", note="rigged to the kid skeleton"),
    "back":       dict(frame="chest", cls="pack"),
    "legs":       dict(frame="root", cls="legwear"),
    "feet":       dict(frame="root", cls="legwear"),
    "hands":      dict(frame="root", cls="legwear"),
    "held":       dict(frame="handR", cls="device"),
}
# Slot pairs that cannot be worn together, with the sentence the closet shows. Everything not listed combines.
BLOCKS = [
    ("torso:suit", "head_top", "Hat hidden while wearing a suit", ("crown", "halo", "ears")),   # last field: fit tags still allowed
]

# ----------------------------------------------------------------------------------------------------------------
# Sockets: named empty nodes `sock_<name>`. Unit scale. A socket's +Y is up and +Z points out of the surface it is on.
# required = must exist in every file of that class; allowed = may exist. Numbered sockets: name_0, name_1, ...
# ----------------------------------------------------------------------------------------------------------------
SOCKETS = {
    "head": dict(required=["crown", "brow", "noseBridge", "chin", "eyeL", "eyeR", "earL", "earR", "nape", "mouth", "cheekL", "cheekR"], allowed=[]),
    "kid_body": dict(required=["collar", "back", "seat", "lap", "handL", "handR", "footL", "footR", "petShoulder"], allowed=["hipL", "hipR"]),
    "pet": dict(required=["collar", "perch"], allowed=["mouth", "back"]),
    "ride": dict(required=["seat", "gripL", "gripR", "footL", "footR", "petSeat"], allowed=["lamp", "trail", "tow"]),
    "prop_small": dict(required=[], allowed=["light", "top", "hold"]),
    "tree": dict(required=[], allowed=["top", "light", "perch"]),
    "building": dict(required=["door", "mat", "wreath", "lanternL", "lanternR", "roof", "ramp", "landRoof", "landYard"],
                     allowed=["lights", "yard", "fence", "chimney", "smoke", "sign", "mailbox", "theme", "window"]),
    "hat": dict(required=[], allowed=["tip", "top"]), "hair": dict(required=[], allowed=["tail"]),
    "ear_item": dict(required=[], allowed=[]), "device": dict(required=[], allowed=[]), "coat": dict(required=[], allowed=["hood"]),
    "pack": dict(required=[], allowed=["charm"]), "legwear": dict(required=[], allowed=[]),
}
SOCKET_NOTES = {
    "petShoulder": "D71: where a small pet sits while the kid rides; on the chest bone above the left shoulder",
    "petSeat": "D71: where the pet sits behind the rider on every ride; the pet's origin goes here and it plays `ride_sit`",
    "perch": "D71: the point of a pet that rests on petShoulder (its feet for a bird, its belly for a cat)",
    "light": "where a scene may put a lamp or a glow sprite (at most three lamps light a scene; the rest are sprites)",
    "landRoof": "D77: a safe spot for a reindeer landing on the roof", "landYard": "D77: a safe landing spot in the yard",
    "ramp": "A-29: the top of the ramp at the door; every door has one",
    "lights": "points along the eaves for string lights, in order", "yard": "decoration spots; bigger house steps add more",
    "fence": "corner points of the yard fence; Snow Castle Trim turns the fence into fort walls along the same points (D99)",
    "theme": "anchors a big house theme may animate or light (D96): themes must leave yard and lights sockets free",
}

# ----------------------------------------------------------------------------------------------------------------
# Shapes (morph targets). x_ = expression channel, blended live. v_ = variety shape, added once when a look is built.
# A head may leave a channel out (it then does nothing); it may not rename one.
# ----------------------------------------------------------------------------------------------------------------
EXPRESSION_CHANNELS = ["x_blinkL", "x_blinkR", "x_smile", "x_open", "x_ooh", "x_frown", "x_wide", "x_squint", "x_browUp", "x_browDown",
                       "x_browSad", "x_cheek"]
VARIETY_SHAPES = ["v_bandK1", "v_band45", "v_chinRound", "v_chinPoint", "v_chinSquare", "v_cheekFull", "v_noseWide", "v_noseButton",
                  "v_eyeWide", "v_earOut"]
HEAD_REQUIRED_SHAPES = ["x_blinkL", "x_blinkR", "x_smile", "x_open", "v_bandK1", "v_band45"]
# The eight expressions as channel weights: data, so a new head can retune them. At most 6 channels each (+ 2 blinks = 8 live).
EXPRESSIONS = {
    "neutral": {"x_smile": 0.30},
    "happy": {"x_smile": 0.85, "x_squint": 0.25, "x_browUp": 0.20},
    "laugh": {"x_smile": 1.0, "x_open": 0.85, "x_squint": 0.5, "x_browUp": 0.35},
    "surprised": {"x_open": 0.5, "x_ooh": 0.6, "x_wide": 1.0, "x_browUp": 1.0},
    "thinking": {"x_smile": 0.15, "x_browDown": 0.3, "x_squint": 0.2, "x_ooh": 0.2},
    "worried": {"x_browSad": 0.8, "x_frown": 0.3, "x_wide": 0.3},
    "sad": {"x_browSad": 1.0, "x_frown": 0.7},
    "determined": {"x_browDown": 0.8, "x_smile": 0.25, "x_squint": 0.3},
}

# ----------------------------------------------------------------------------------------------------------------
# Grade bands: three body shapes. Kids never see a grade; the game picks a band from `appearanceGrade`.
# height = top of the bare head. heads = height / head height (0.48). legs = share of height below the hip.
# shoulder = shoulder width in units. neck = visible neck length. hand, foot = scale against band g23.
# These numbers are the starting point for A-14, which owns them from then on (data, not code).
# ----------------------------------------------------------------------------------------------------------------
HEAD_HEIGHT = 0.48
BANDS = {
    "k1":  dict(grades=("K", 1), height=1.56, heads=3.25, legs=0.40, shoulder=0.40, neck=0.030, torso_w=0.96, hand=0.92, foot=0.94, head_shape="v_bandK1"),
    "g23": dict(grades=(2, 3), height=1.80, heads=3.75, legs=0.45, shoulder=0.44, neck=0.045, torso_w=1.00, hand=1.00, foot=1.00, head_shape=None),
    "g45": dict(grades=(4, 5), height=2.06, heads=4.30, legs=0.49, shoulder=0.50, neck=0.062, torso_w=1.05, hand=1.08, foot=1.10, head_shape="v_band45"),
}

# ----------------------------------------------------------------------------------------------------------------
# Animation clips: separate rotation-only files `clip_<name>.glb`, so movement and models are replaced independently.
# ----------------------------------------------------------------------------------------------------------------
CLIPS_CORE = ["idle", "idle2", "walk", "run", "start", "stop", "turn", "jump", "land", "sit", "shiver"]
CLIPS_EMOTE_PREFIX, CLIPS_CHAIR_PREFIX, CLIPS_RIDE_PREFIX, CLIPS_GAME_PREFIX = "emote_", "chair_", "ride_", "game_"
CLIPS_PET = ["idle", "walk", "run", "sit", "ride_sit", "perch", "happy", "fly"]
CLIP_FPS = 30

# ----------------------------------------------------------------------------------------------------------------
# Names.
# ----------------------------------------------------------------------------------------------------------------
ID_PATTERN = r"^[a-z][a-z0-9]*(_[a-z0-9]+)*(\.[a-z0-9]+)?$"   # slot_item or slot_item.variant, e.g. hair_puffs.band
SOCKET_PREFIX, RIGGED_MESH_PREFIX = "sock_", "m_"


def fit_skull_sd(p):
    """Signed distance (close enough near the surface) from a head-space point to the fit skull. Negative = inside."""
    c, r = FIT_SKULL["centre"], FIT_SKULL["radii"]
    q = [(p[i] - c[i]) for i in range(3)]
    k0 = math.sqrt(sum((q[i] / r[i]) ** 2 for i in range(3)))
    k1 = math.sqrt(sum((q[i] / (r[i] * r[i])) ** 2 for i in range(3)))
    return k0 * (k0 - 1.0) / k1 if k1 > 1e-9 else -min(r)


def hat_line_y(z):
    return HAT_LINE_Y0 + HAT_LINE_SLOPE * z


def export():
    """The contract as JSON for the manifest (the loader reads this; fixed key order)."""
    return {
        "version": CONTRACT_VERSION,
        "classes": {k: dict(tris=list(v["tris"]), kb=v["kb"], size=v["size"], base=v["base"]) for k, v in CLASSES.items()},
        "kid_bones": [[n, p] for n, p in KID_BONES], "pet_bones_four": [[n, p] for n, p in PET_BONES_FOUR], "pet_bones_two": [[n, p] for n, p in PET_BONES_TWO],
        "fit_skull": {"centre": list(FIT_SKULL["centre"]), "radii": list(FIT_SKULL["radii"]), "tol": FIT_SKULL_TOL},
        "head_anchors": {k: list(v) for k, v in HEAD_ANCHORS.items()},
        "head_band_anchors": {k: {b: list(v) for b, v in d.items()} for k, d in HEAD_BAND_ANCHORS.items()},
        "hat_line": [HAT_LINE_Y0, HAT_LINE_SLOPE],
        "fit": {k: v for k, v in FIT.items()},
        "hat_needs_hair": dict(HAT_NEEDS_HAIR),
        "wear_slots": {k: dict(frame=v["frame"], cls=v["cls"], fits=list(v.get("fits", ()))) for k, v in WEAR_SLOTS.items()},
        "blocks": [dict(a=a, b=b, say=s, still_allowed=list(x)) for a, b, s, x in BLOCKS],
        "sockets": {k: dict(required=list(v["required"]), allowed=list(v["allowed"])) for k, v in SOCKETS.items()},
        "expression_channels": list(EXPRESSION_CHANNELS), "variety_shapes": list(VARIETY_SHAPES),
        "expressions": {k: dict(v) for k, v in EXPRESSIONS.items()},
        "bands": {k: {a: (list(b) if isinstance(b, tuple) else b) for a, b in v.items()} for k, v in BANDS.items()},
        "clips_core": list(CLIPS_CORE), "clips_pet": list(CLIPS_PET), "clip_fps": CLIP_FPS,
    }
