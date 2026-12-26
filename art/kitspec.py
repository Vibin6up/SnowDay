"""The model contract as data. art/CONTRACT.md explains it; tools/art_check/contract.py enforces it; the build
writes it into assets/kit/manifest.json so the game reads data, not code.

Pure Python (no Blender, no numpy). Everything a model file must obey is a number or a name in this file.
Game axes: Y up, +Z is the front (toward the camera when a kid faces you), X to the kid's left. 1 unit = 1 game unit.
"""
import math

CONTRACT_VERSION = "1.4.0"          # major.minor.patch: the game loads any file with the same major number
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
    "head":       dict(tris=(2800, 1300, 320), kb=260, size=0.8, base="frame", rigged=("head", "eyeL", "eyeR"), note="head, neck, ears, eyes, brows, teeth; expression shapes"),
    "hair":       dict(tris=(1500, 700, 200), kb=60, size=1.3, base="frame", rigged_opt=("head", "tail", "hairL", "hairR"), note="one fitted variant of one style; may name the sway bones"),
    "hat":        dict(tris=(900, 450, 150), kb=40, size=1.3, base="frame", note="head_top items"),
    "ear_item":   dict(tris=(700, 350, 120), kb=30, size=0.8, base="frame", note="headphones, earmuffs"),
    "device":     dict(tris=(400, 200, 60), kb=16, size=0.5, base="frame", note="glasses, hearing aids, cochlear implants, face items"),
    "coat":       dict(tris=(1800, 900, 250), kb=80, size=1.6, base="frame", rigged=True, note="torso items"),
    "pack":       dict(tris=(900, 450, 150), kb=40, size=1.2, base="frame", note="back items"),
    "legwear":    dict(tris=(900, 450, 150), kb=40, size=1.4, base="frame", rigged=True, note="trousers, boots, mittens, scarves (each)"),
    "pet":        dict(tris=(2500, 1000, 300), kb=110, size=1.6, base="ground", note="twelve pets on two shared skeletons"),
    "ride":       dict(tris=(3500, 1500, 500), kb=150, size=4.0, base="ground", note="rides and wheelchairs"),
    "prop_small": dict(tris=(800, 400, 150), kb=40, size=2.6, base="ground", note="lanterns, benches, yard decorations"),
    "tree":       dict(tris=(1500, 600, 200), kb=70, size=7.0, base="ground", note="trees and big plants"),
    "building":   dict(tris=(6000, 2500, 800), kb=260, size=14.0, base="ground", rigged_opt=("base", "move1", "move2", "move3"), note="houses, the Lodge, game entrances; a whole themed home"),
    "house_part": dict(tris=(2600, 1300, 400), kb=120, size=17.0, base="frame", rigged_opt=("base", "move1", "move2", "move3"), note="one module of a home (body, porch, roof, trim, fence); an assembled home obeys the building budget"),
}
# A dressed kid on screen (your own kid, near): head 2,800 + body 3,000 + hair 1,500 + one hat or pack 900 = 8,200,
# trimmed to the plan's 8,000 by the assembler dropping hidden parts. Classmates use lod1 (about 4,000), far kids lod2.
# The figure covers the kid as most are seen: body or its full winter outfit, head, hair and ONE item on the head
# (a hat, or headphones). Every further item (headphones under a hat, glasses, a pack) may add its own class budget:
# kid_budget() is the number the viewer's check holds a dressed kid to.
KID_DRESSED_TRIS = (8800, 4200, 900)       # near and mid raised with round two (fingers, modelled outfit forms): art/DIRECTION.md 16; far unchanged
KID_EXTRA_SLOTS = ("head_top", "ears", "eyes", "back")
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
    ("tail", "head"), ("scarf", "chest"), ("pack", "chest"),          # sway bones: hair at the back, scarf end, pack
    ("hairL", "head"), ("hairR", "head"),                             # sway bones: a puff, braid or lock on each side (contract 1.2; added at the end, so older joint numbers stay true)
]
SWAY_BONES = dict(                  # how a sway bone follows its parent when the game runs it as a spring (clips carry the same motion baked in)
    # dir = the way the thing hangs from the bone at rest (parent frame); hang = how much it follows the pull of gravity
    # and of the parent's own speeding up and slowing down (0 = stiff, 1 = a free pendulum)
    tail=dict(stiff=38.0, damp=5.0, max_deg=22.0, dir=(0.0, -0.70, -0.71), hang=0.50), scarf=dict(stiff=30.0, damp=4.0, max_deg=32.0, dir=(0.0, -1.0, 0.0), hang=0.60),
    pack=dict(stiff=70.0, damp=9.0, max_deg=8.0, dir=(0.0, -1.0, 0.0), hang=0.12),
    hairL=dict(stiff=34.0, damp=4.5, max_deg=26.0, dir=(0.30, -0.954, 0.0), hang=0.60), hairR=dict(stiff=34.0, damp=4.5, max_deg=26.0, dir=(-0.30, -0.954, 0.0), hang=0.60),
)
PET_BONES_FOUR = [("root", None), ("hips", "root"), ("spine", "hips"), ("neck", "spine"), ("head", "neck"), ("earL", "head"), ("earR", "head"),
                  ("legFL", "spine"), ("legFR", "spine"), ("legBL", "hips"), ("legBR", "hips"), ("tail", "hips"), ("tail2", "tail")]
PET_BONES_TWO = [("root", None), ("hips", "root"), ("spine", "hips"), ("head", "spine"), ("wingL", "spine"), ("wingR", "spine"),
                 ("legL", "hips"), ("legR", "hips"), ("tail", "hips")]
BONE_BUDGET = dict(kid=28, pet=16, ride=6, prop=0, building=4)
# A building's bones are not a skeleton: `base` stands still and each `move` bone is ONE rigid piece with one small idle
# motion (a tail, a flag, a gear, a ring of fish). Every vertex follows exactly one of them. The motion is data in the
# file's manifest entry (`motion`): kind spin | sway | bob, a pivot, an axis, an amount and a period (contract 1.3).
BUILDING_BONES = ("base", "move1", "move2", "move3")
MOTION_KINDS = ("spin", "sway", "bob")          # spin: turns round the axis once per period · sway: rocks +-deg · bob: slides +-amount along the axis

# Rest positions of the 25 kid bones for the middle band (grades 2-3), in root space. A bone is a named point; its rest
# rotation is identity. The eye bones sit BEHIND the face, at the centre of a large virtual eyeball (EYE_BALL): a
# small turn of the bone slides the flat iris across the eye, which is how these designed eyes look left and right.
EYE_BALL = dict(pivot=(0.064, 0.085, 0.078), yaw_max=12.0, pitch_max=9.0)   # the left eyeball's centre in head space; degrees a clip may turn an eye bone
KID_REST = {
    "root": (0.0, 0.0, 0.0), "hips": (0.0, 0.84, 0.0), "spine": (0.0, 0.96, 0.0), "chest": (0.0, 1.10, 0.0),
    "neck": (0.0, 1.33, -0.005), "head": (0.0, 1.485, 0.025),
    "eyeL": (0.064, 1.570, 0.103), "eyeR": (-0.064, 1.570, 0.103),                # head + EYE_BALL pivot
    "shoulderL": (0.06, 1.27, 0.0), "armL": (0.178, 1.265, 0.0), "foreL": (0.2838, 1.0275, 0.0), "handL": (0.3733, 0.8265, 0.0),
    "shoulderR": (-0.06, 1.27, 0.0), "armR": (-0.178, 1.265, 0.0), "foreR": (-0.2838, 1.0275, 0.0), "handR": (-0.3733, 0.8265, 0.0),
    "thighL": (0.094, 0.81, 0.0), "shinL": (0.094, 0.45, 0.0), "footL": (0.094, 0.09, 0.0),
    "thighR": (-0.094, 0.81, 0.0), "shinR": (-0.094, 0.45, 0.0), "footR": (-0.094, 0.09, 0.0),
    "tail": (0.0, 1.740, -0.18), "scarf": (0.085, 1.30, 0.105), "pack": (0.0, 1.16, -0.15),
    "hairL": (0.175, 1.645, -0.060), "hairR": (-0.175, 1.645, -0.060),             # head + (0.175, 0.160, -0.085): where a side puff or braid is tied
}
# Which bone a body socket rides on (a socket in a rigged file is a rest position in root space).
KID_SOCKET_BONE = dict(collar="chest", back="chest", seat="hips", lap="hips", handL="handL", handR="handR", footL="footL", footR="footR",
                       petShoulder="chest", hipL="hips", hipR="hips", hood="chest")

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
    "crown": (0.0, 0.395, -0.015), "brow": (0.0, 0.168, 0.223), "noseBridge": (0.0, 0.092, 0.217),
    "eyeL": (0.096, 0.088, 0.182), "eyeR": (-0.096, 0.088, 0.182),
    "earL": (0.222, 0.085, -0.020), "earR": (-0.222, 0.085, -0.020),
    "cheekL": (0.135, 0.020, 0.181), "cheekR": (-0.135, 0.020, 0.181),
    "nape": (0.0, 0.020, -0.215), "mouth": (0.0, -0.034, 0.215),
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
    # A hat and headphones together (contract 1.2): THE BAND GOES UNDER THE HAT, THE CUPS STAY OUTSIDE, BELOW ITS EDGE.
    # Under a cap the band cannot be seen, so an ear item's `.cap` variant has no band, and its cups sit just under the
    # hat's edge. Two numbers keep the two apart on every head: no cap hangs lower than cap_ear_drop below the hat line
    # where the cups are, and no `.cap` ear item comes higher than cup_cap_top below the hat line.
    cap_ear_drop=0.004, cup_cap_top=0.008,
    device_zone=dict(centre=(0.205, 0.120, -0.060), radius=0.060, max_thick=0.022),   # behind and above the ear (mirrored for R)
    glasses_box=dict(lo=(-0.235, 0.030, 0.020), hi=(0.235, 0.165, 0.275)),            # glasses and their arms stay inside this box
    head_top_max=dict(radius=0.62, top=1.05),       # tallest and widest any head-top item may be, from the head origin
    hair_max=dict(radius=0.52, top=0.72, bottom=-0.75),
)
HAIR_VARIANTS = ("open", "band", "cap", "perch")       # every hair style ships all four
HAT_FITS = ("cap", "band", "perch", "float")           # every head-top or ear item declares one
HAT_NEEDS_HAIR = dict(cap="cap", band="band", perch="perch", float="open", none="open")
EAR_VARIANTS = ("band", "cap")                         # every ear item with a band ships both: <id> (band over the hair) and <id>.cap (worn with a cap hat)
HAT_NEEDS_EAR = dict(cap="cap", band=None, perch="band", float="band", none="band")   # which ear-item variant goes with a hat fit; None = the two cannot be worn together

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
    "neck":       dict(frame="root", cls="legwear", note="scarves: rigged; the tail swings on the scarf bone"),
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
                     allowed=["lights", "yard", "fence", "chimney", "smoke", "sign", "mailbox", "theme", "window", "lamp"]),
    "house_part": dict(required=[], allowed=["door", "mat", "wreath", "lanternL", "lanternR", "roof", "ramp", "landRoof", "landYard",
                                             "lights", "yard", "fence", "chimney", "smoke", "sign", "mailbox", "theme", "window", "lamp"]),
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
    "lamp": "a home's own lit lamp (porch posts, gate posts): where a scene puts a glow, and which three may be real lamps",
    "window": "the middle of a lit window pane: where a scene puts its pool of light on the snow",
    "lights": "points along the eaves for string lights, in order", "yard": "decoration spots; bigger house steps add more",
    "fence": "corner points of the yard fence; Snow Castle Trim turns the fence into fort walls along the same points (D99)",
    "theme": "anchors a big house theme may animate or light (D96): themes must leave yard and lights sockets free",
}

# ----------------------------------------------------------------------------------------------------------------
# Homes (contract 1.3). A home is ASSEMBLED from modules (class house_part) by the steps of the house ladder a child
# owns (decision D49: a set of steps, because badge steps can be earned out of order), or it is ONE themed building
# file (the big house themes, D96 / D101) with the fence the ladder gives. The lot, the door and every decoration spot
# are the same for every home: HOUSE_SPOTS. The first five yard spots are today's game's five, at today's places.
# Home space: origin on the ground under the middle of the house body, +Z out of the front door, Y up.
# ----------------------------------------------------------------------------------------------------------------
HOUSE_FOOTPRINT = dict(half_x=5.0, half_z=2.5, deck_y=0.30, deck_half_x=3.2, deck_z=(2.5, 5.6))    # the body never grows: lots, collisions and cost stay fixed
HOUSE_WALL_TOP = dict(s1=4.0, s2=7.0)                         # where a roof module's origin goes on each body
HOUSE_YARD_NAMES = ("porchLeft", "porchRight", "lawnLeft", "lawnCenter", "lawnRight", "walkRight", "cornerLeft", "cornerRight")
HOUSE_YARD_COUNT = dict(start=5, big_porch=8)                 # Big Porch and Yard opens yard_5 .. yard_7
HOUSE_SPOTS = {       # socket: (x, y, z), the same in every home and every theme (the checker allows 0.02)
    "door": (0.0, 0.30, 2.5), "mat": (0.0, 0.31, 3.65), "wreath": (0.0, 1.85, 2.7), "lanternL": (-1.3, 2.5, 2.8), "lanternR": (1.3, 2.5, 2.8),
    "ramp": (0.0, 0.30, 5.6), "landYard": (0.0, 0.0, 10.6), "mailbox": (2.3, 0.0, 13.8),      # landYard: on the walk, which is always clear (1.4: it was on what is now the wrap-around porch)
    "yard_0": (-1.95, 0.30, 4.05), "yard_1": (1.95, 0.30, 4.05), "yard_2": (-4.6, 0.0, 8.8), "yard_3": (-2.6, 0.0, 11.6), "yard_4": (4.6, 0.0, 9.2),
    "yard_5": (2.75, 0.0, 11.4), "yard_6": (-6.0, 0.0, 12.2), "yard_7": (6.1, 0.0, 12.3),
    "fence_0": (-1.8, 0.0, 13.5), "fence_1": (-7.4, 0.0, 13.5), "fence_2": (-7.4, 0.0, 6.1),
    "fence_3": (1.8, 0.0, 13.5), "fence_4": (7.4, 0.0, 13.5), "fence_5": (7.4, 0.0, 6.1),
}
HOUSE_SPOT_TOL = 0.02
HOUSE_STEPS = ("cabin", "porch_lights", "big_porch", "star_roof", "two_storey", "castle_trim")      # D49, in ladder order
HOUSE_ROOFS = ("plain", "star", "candy", "rainbow", "toadstool", "aurora", "icecrown", "woolhat")     # star comes with the Star Roof step; the six after it are bought (D99)
HOUSE_THEMES = ("cat", "dog", "snowfort", "icecastle", "workshop", "aquarium", "gingerbread", "loglodge", "observatory", "treehouse")  # D101
HOUSE_PARTS = dict(   # which module a set of owned steps asks for: SDKit.house() in art/viewer/homes.js is the reference reading
    body=dict(two_storey="home_body.s2", otherwise="home_body.s1"),
    porch=dict(big_porch="home_porch.big", porch_lights="home_porch.lit", otherwise="home_porch.stoop"),
    roof=dict(chosen="home_roof.<roof>", star_roof="home_roof.star", otherwise="home_roof.plain"),
    trim=dict(castle_trim="home_castle.<body>"),
    lights=dict(porch_lights="home_lights.eave and home_lights.<porch> (lit or big)"),
    dress="home_dress.wreath, .lantern, .mat and .mailbox: the classic door things every home starts with; the game leaves one out when the child has chosen another",
    smoke="home_smoke on a roof that has a chimney, while somebody is home (M-09)",
    fence=dict(castle_trim="home_fence.fort", big_porch="home_fence.picket", otherwise="home_fence.rail"),
    theme="theme_<theme> replaces body, porch, roof, trim, lights and smoke; the dress and the fence stay",
)
HOUSE_LIFTED = ("home_roof.", "home_lights.eave", "home_smoke")     # modules built in roof space: their origin goes on the wall top of the body
HOUSE_DRESS = ("wreath", "lantern", "mat", "mailbox")         # the classic things at the door sockets (today's game has a default of each)
HOUSE_CHIMNEY_ROOFS = ("plain", "star", "rainbow", "aurora")  # roofs with a chimney, so with smoke
HOUSE_COLOURS = {     # six calm colour sets (A-37): walls (slot main), trim, roof (slot legs), door (slot accent)
    "barn_red": dict(main="#C1443F", trim="#FFF0D8", legs="#4B5A80", accent="#1F5A48"),
    "navy": dict(main="#3B5B9A", trim="#FFF0D8", legs="#5C3A28", accent="#C1443F"),
    "sage": dict(main="#7FA88A", trim="#FFF3E4", legs="#6B4A5E", accent="#8A5A3A"),
    "mustard": dict(main="#E0A93B", trim="#FFF0D8", legs="#3F6E68", accent="#3B5B9A"),
    "cream": dict(main="#F1E2C6", trim="#B07A4E", legs="#C1443F", accent="#3FA7A0"),
    "slate": dict(main="#6E7A9C", trim="#EEF4FB", legs="#2D3556", accent="#FFC54D"),
}
HOUSE_MOVERS_MAX = 5                      # moving pieces in one assembled home (each is one small extra draw call)
HOUSE_HOME_TRIS = (7000, 2500, 800)       # an ASSEMBLED home (body + porch + roof + castle trim). Mid and far are the building's; near is 7,000: the top step alone needs it, and at most three homes are near at once (art/DIRECTION.md 20)
HOUSE_FENCE_TRIS = (1600, 800, 250)       # the fence round the yard is 42 units of posts and rails: its own budget, beside the building's
HOUSE_DRESS_TRIS = (1500, 700, 220)        # string lights, the four door things and the smoke together: decorations, counted beside the building as today's game counts them


def house_parts(steps, roof=None, theme=None, dress=HOUSE_DRESS, smoke=True):
    """The module ids for a set of owned ladder steps: the rule the game follows (W-21, W-41). The fence is last;
    the decorations (lights, dress, smoke) stand just before it."""
    st = set(steps)
    fence = "home_fence.fort" if "castle_trim" in st else "home_fence.picket" if "big_porch" in st else "home_fence.rail"
    deco = ["home_dress." + d for d in HOUSE_DRESS if d in dress]
    if theme:
        return ["theme_" + theme] + deco + [fence]
    body = "s2" if "two_storey" in st else "s1"
    porch = "big" if "big_porch" in st else "lit" if "porch_lights" in st else "stoop"
    rf = roof if roof and roof not in ("plain", "star") and "star_roof" in st else "star" if "star_roof" in st else "plain"
    out = ["home_body." + body, "home_porch." + porch, "home_roof." + rf]
    if "castle_trim" in st:
        out.append("home_castle." + body)
    if "porch_lights" in st:
        deco[:0] = ["home_lights.eave", "home_lights." + ("big" if porch == "big" else "lit")]
    if smoke and rf in HOUSE_CHIMNEY_ROOFS:
        deco.append("home_smoke")
    return out + deco + [fence]


def house_split(parts):
    """(the building's own modules, the decorations, the fence) of a list from house_parts."""
    deco = [q for q in parts if q.startswith(("home_dress.", "home_lights", "home_smoke"))]
    return [q for q in parts[:-1] if q not in deco], deco, parts[-1]

# ----------------------------------------------------------------------------------------------------------------
# Shapes (morph targets). x_ = expression channel, blended live. v_ = variety shape, added once when a look is built.
# A head may leave a channel out (it then does nothing); it may not rename one.
# ----------------------------------------------------------------------------------------------------------------
EXPRESSION_CHANNELS = ["x_blinkL", "x_blinkR", "x_smile", "x_open", "x_ooh", "x_frown", "x_wide", "x_squint", "x_browUp", "x_browDown",
                       "x_browSad", "x_cheek"]
VARIETY_SHAPES = ["v_bandK1", "v_band45", "v_chinRound", "v_chinPoint", "v_chinSquare", "v_cheekFull", "v_noseWide", "v_noseButton",
                  "v_eyeWide", "v_earOut"]
HAND_SHAPES = ["h_gripL", "h_gripR", "h_pointL", "h_pointR"]   # on anything that draws a hand: grip closes round what is held; point curls all but the first finger (bare hands only)
HEAD_REQUIRED_SHAPES = ["x_blinkL", "x_blinkR", "x_smile", "x_open", "v_bandK1", "v_band45"]
# The expressions as channel weights: data, so a new head can retune them. At most 6 channels each (+ 2 blinks = 8 live).
EXPRESSIONS = {
    "neutral": {"x_smile": 0.25},
    "smile": {"x_smile": 0.65, "x_cheek": 0.6},
    "happy": {"x_smile": 1.0, "x_cheek": 1.0, "x_squint": 0.15, "x_browUp": 0.30},
    "laugh": {"x_smile": 0.85, "x_open": 1.0, "x_cheek": 1.0, "x_squint": 0.20, "x_browUp": 0.55},
    "surprised": {"x_open": 0.40, "x_ooh": 1.0, "x_wide": 1.0, "x_browUp": 1.0},
    "thinking": {"x_smile": 0.15, "x_ooh": 0.30, "x_browDown": 0.30, "x_squint": 0.15},
    "worried": {"x_browSad": 0.8, "x_frown": 0.45, "x_wide": 0.3},
    "sad": {"x_browSad": 1.0, "x_frown": 1.0, "x_squint": 0.10},
    "determined": {"x_browDown": 0.9, "x_smile": 0.35, "x_squint": 0.25},
}
EXPRESSION_GAZE = {"thinking": (10.0, 8.0), "sad": (0.0, -6.0)}      # eye-bone yaw, pitch in degrees that belong to an expression (looking up and aside to think)

# ----------------------------------------------------------------------------------------------------------------
# Grade bands: three body shapes on ONE skeleton and ONE set of model files. Kids never see a grade; the game picks a
# band from `appearanceGrade`. A band is a table: for every bone a rest position and a 3x3 matrix (how the clay that
# belongs to that bone is stretched). A vertex of any rigged file moves to
#       v' = sum over its bones of  weight * ( M_bone * (v - rest_g23_bone) + rest_band_bone )
# once, when a look is built; after that the band's rest positions are the skeleton. So every coat, boot and mitten
# made for the middle band fits all three with no extra file. The head keeps ONE size (its matrix is the identity):
# bands change the face through the head's two shapes (v_bandK1, v_band45).
# height = top of the bare head. heads = height / head height (0.48). legs = share of height below the hip joint.
# Limb bones stretch along their own length (`len`) and across it (`rad`); trunk bones by axis (x width, y height, z depth).
# ----------------------------------------------------------------------------------------------------------------
HEAD_HEIGHT = 0.48
BAND_SCALES = {
    # K-1: a little kid. Short legs under a long round tummy, narrow shoulders, short chubby limbs, small hands and feet.
    "k1": dict(hips=(1.00, 0.93, 1.07), spine=(1.02, 0.90, 1.12), chest=(0.92, 0.90, 1.02), neck=(0.95, 0.88, 0.95), shoulder=(0.89, 1.0, 1.0),
               arm=dict(len=0.82, rad=1.02), fore=dict(len=0.82, rad=1.03), hand=0.90, thigh=dict(len=0.749, rad=1.04), shin=dict(len=0.749, rad=1.03), foot=0.92),
    "g23": dict(),
    # 4-5: a ten-year-old, not a taller 2-3. Legs are over half the body below the neck, shoulders wider than the hips,
    # a waist, lean lower arms and shins, hands and feet a size ahead of the rest (they grow first).
    "g45": dict(hips=(0.99, 1.08, 0.95), spine=(0.96, 1.10, 0.92), chest=(1.09, 1.10, 0.97), neck=(1.04, 1.12, 1.04), shoulder=(1.17, 1.0, 1.0),
                arm=dict(len=1.22, rad=1.00), fore=dict(len=1.22, rad=0.96), hand=1.12, thigh=dict(len=1.264, rad=1.03), shin=dict(len=1.264, rad=0.97), foot=1.14),
}
BANDS = {
    "k1":  dict(grades=("K", 1), head_shape="v_bandK1", neck=0.040),
    "g23": dict(grades=(2, 3), head_shape=None, neck=0.055),
    "g45": dict(grades=(4, 5), head_shape="v_band45", neck=0.068),
}


def _mat_mul_vec(m, v):
    return tuple(m[3 * i] * v[0] + m[3 * i + 1] * v[1] + m[3 * i + 2] * v[2] for i in range(3))


def band_bones(band):
    """{bone: {"pos": (x, y, z), "m": 9 numbers row by row}} for one band. Children follow their parent's stretch."""
    sc = BAND_SCALES[band]
    kids = {}
    for n, p in KID_BONES:
        kids.setdefault(p, []).append(n)
    out = {}
    for name, parent in KID_BONES:
        key = name.rstrip("LR") if name[-1] in "LR" else name
        s = sc.get(key, 1.0)
        if isinstance(s, dict):                              # a limb: along and across its own direction
            a, b = KID_REST[name], KID_REST[kids[name][0]]
            d = [b[i] - a[i] for i in range(3)]
            ln = math.sqrt(sum(x * x for x in d))
            d = [x / ln for x in d]
            m = [s["rad"] * (1.0 if i == j else 0.0) + (s["len"] - s["rad"]) * d[i] * d[j] for i in range(3) for j in range(3)]
        elif isinstance(s, tuple):
            m = [s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]]
        else:
            m = [s, 0, 0, 0, s, 0, 0, 0, s]
        if name in ("head", "eyeL", "eyeR", "tail", "hairL", "hairR"):
            m = [1, 0, 0, 0, 1, 0, 0, 0, 1]                  # one head size
        if parent is None:
            pos = KID_REST[name]
        else:
            rel = [KID_REST[name][i] - KID_REST[parent][i] for i in range(3)]
            pp = out[parent]
            mv = _mat_mul_vec(pp["m"], rel)
            pos = tuple(pp["pos"][i] + mv[i] for i in range(3))
        out[name] = {"pos": tuple(round(x, 5) for x in pos), "m": [round(float(x), 5) for x in m]}
    drop = out["footL"]["pos"][1] - KID_REST["footL"][1] * out["footL"]["m"][4]      # soles stay on the ground
    for name in out:
        if name != "root":
            x, y, z = out[name]["pos"]
            out[name]["pos"] = (x, round(y - drop, 5), z)
    return out


def band_numbers(band):
    """The measurements a designer reads: height, heads tall, leg share, shoulder width (joint to joint), arm and leg length."""
    b = band_bones(band)
    crown = b["head"]["pos"][1] + HEAD_ANCHORS["crown"][1]
    hip = b["thighL"]["pos"][1]
    dist = lambda p, q: math.sqrt(sum((b[p]["pos"][i] - b[q]["pos"][i]) ** 2 for i in range(3)))
    return dict(height=round(crown, 3), heads=round(crown / HEAD_HEIGHT, 2), legs=round(hip / crown, 3), hip=round(hip, 3),
                shoulder=round(2 * b["armL"]["pos"][0], 3), arm=round(dist("armL", "foreL") + dist("foreL", "handL"), 3),
                leg=round(dist("thighL", "shinL") + dist("shinL", "footL"), 3), head_pivot=round(b["head"]["pos"][1], 3),
                hand=BAND_SCALES[band].get("hand", 1.0), foot=BAND_SCALES[band].get("foot", 1.0))

# ----------------------------------------------------------------------------------------------------------------
# Animation clips: separate rotation-only files `clip_<name>.glb`, so movement and models are replaced independently.
# ----------------------------------------------------------------------------------------------------------------
CLIPS_CORE = ["idle", "idle2", "walk", "run", "start", "stop", "turn", "jump", "land", "sit", "shiver"]
CLIPS_EMOTE_PREFIX, CLIPS_CHAIR_PREFIX, CLIPS_RIDE_PREFIX, CLIPS_GAME_PREFIX = "emote_", "chair_", "ride_", "game_"
CLIPS_FACE_PREFIX = "face_"            # face-only clips: expression channels and eye bones, no body bones; layered over any body clip
CLIPS_PET = ["idle", "walk", "run", "sit", "ride_sit", "perch", "happy", "fly"]
CLIP_PACKS = ("clips_core", "clips_emote", "clips_game")      # one file per pack: assets/kit/<pack>.glb (contract 11)
CLIP_KEY_FPS = (7.5, 15, 30)           # a clip is stored as keys on a fixed grid (slow clips 7.5 a second, most 15, the run 30) and played smoothly between them
CLIP_HIPS_MOVE = (0.30, 0.75, 0.45)    # the hips may move at most this far from rest in a clip (x, y, z; grade 2-3 units); the root never moves
CLIP_MAX_BYTES = 12000                 # one clip's share of its pack, with its keys for the other two bands
CLIP_FOOT_SLIDE_MAX = 0.05             # a planted foot slides at most this share of a step (plan A-27)
CLIP_INTERSECT_MAX = 0.030             # a mitten may press at most this deep into the default outfit (soft padded cloth gives that much)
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


def kid_budget(lod, worn_slots):
    """Triangles a dressed kid may have at a detail level, given the wearable slots in use."""
    extra = [w for w in KID_EXTRA_SLOTS if w in worn_slots][1:]
    return KID_DRESSED_TRIS[lod] + sum(CLASSES[WEAR_SLOTS[w]["cls"]]["tris"][lod] for w in extra)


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
        "hat_needs_hair": dict(HAT_NEEDS_HAIR), "hat_needs_ear": dict(HAT_NEEDS_EAR), "ear_variants": list(EAR_VARIANTS), "sway_bones": {k: dict(v) for k, v in SWAY_BONES.items()}, "kid_dressed_tris": list(KID_DRESSED_TRIS), "kid_draw_calls": KID_DRAW_CALLS, "kid_extra_slots": list(KID_EXTRA_SLOTS),
        "wear_slots": {k: dict(frame=v["frame"], cls=v["cls"], fits=list(v.get("fits", ()))) for k, v in WEAR_SLOTS.items()},
        "blocks": [dict(a=a, b=b, say=s, still_allowed=list(x)) for a, b, s, x in BLOCKS],
        "sockets": {k: dict(required=list(v["required"]), allowed=list(v["allowed"])) for k, v in SOCKETS.items()},
        "expression_channels": list(EXPRESSION_CHANNELS), "variety_shapes": list(VARIETY_SHAPES),
        "expressions": {k: dict(v) for k, v in EXPRESSIONS.items()},
        "hand_shapes": list(HAND_SHAPES), "expression_gaze": {k: list(v) for k, v in EXPRESSION_GAZE.items()},
        "kid_rest": {k: list(v) for k, v in KID_REST.items()}, "kid_socket_bone": dict(KID_SOCKET_BONE), "eye_ball": dict(EYE_BALL),
        "bands": {k: dict({a: (list(b) if isinstance(b, tuple) else b) for a, b in v.items()}, **band_numbers(k),
                          bones={n: {"pos": list(d["pos"]), "m": d["m"]} for n, d in band_bones(k).items()}) for k, v in BANDS.items()},
        "building_bones": list(BUILDING_BONES), "motion_kinds": list(MOTION_KINDS),
        "house": dict(footprint=dict(HOUSE_FOOTPRINT, deck_z=list(HOUSE_FOOTPRINT["deck_z"])), wall_top=dict(HOUSE_WALL_TOP), yard_names=list(HOUSE_YARD_NAMES), yard_count=dict(HOUSE_YARD_COUNT),
                      spots={k: list(v) for k, v in HOUSE_SPOTS.items()}, spot_tol=HOUSE_SPOT_TOL, steps=list(HOUSE_STEPS), roofs=list(HOUSE_ROOFS), themes=list(HOUSE_THEMES), lifted=list(HOUSE_LIFTED), dress=list(HOUSE_DRESS), chimney_roofs=list(HOUSE_CHIMNEY_ROOFS), dress_tris=list(HOUSE_DRESS_TRIS),
                      parts={k: (dict(v) if isinstance(v, dict) else v) for k, v in HOUSE_PARTS.items()}, colours={k: dict(v) for k, v in HOUSE_COLOURS.items()}, movers_max=HOUSE_MOVERS_MAX, fence_tris=list(HOUSE_FENCE_TRIS), home_tris=list(HOUSE_HOME_TRIS)),
        "clips_core": list(CLIPS_CORE), "clips_pet": list(CLIPS_PET), "clip_fps": CLIP_FPS, "clip_packs": list(CLIP_PACKS), "clip_key_fps": CLIP_KEY_FPS,
    }
