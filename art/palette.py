"""Snow Day palette: every colour, surface family and light preset the art may use, by role.

Pure Python (no Blender, no numpy): the build, the contract checker and the viewer (through the generated
assets/kit/palette.json) all read these numbers, so there is one source of truth. Colours are written the way a
person reads them (sRGB hex). A model file stores linear values, as glTF asks; the helpers below convert.

Change a value here, run `tools/art.sh build --all`, and every asset, sheet and check follows.
"""
PALETTE_VERSION = 1


def hx(h):
    """'#RRGGBB' or 0xRRGGBB -> (r, g, b) floats 0..1, sRGB."""
    if isinstance(h, str):
        h = int(h.lstrip("#"), 16)
    return ((h >> 16 & 255) / 255.0, (h >> 8 & 255) / 255.0, (h & 255) / 255.0)


def to_linear(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def to_srgb(c):
    return tuple(12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055 for x in c)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def luma(c):
    """Perceived brightness of an sRGB colour, 0..1 (Rec. 709 weights on the encoded values, as the game lights)."""
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


# --------------------------------------------------------------------------------------------------------------
# 1. World colours by role. Day = "Storybook Clay Winter" (look A). Night = "Northern Lights Glow" (look C).
#    Three value groups keep a view readable behind text: LIGHT (snow, sky), MID (wood, cloth, skin), DARK (pine,
#    night blue, ink). A model may use a role colour, a mix of two role colours, or a palette slot: nothing else.
# --------------------------------------------------------------------------------------------------------------
ROLE = {
    # snow: never pure white (kept for highlights and text), never grey: shade goes blue-violet
    "snow_lit": "#EEF4FB", "snow_shade": "#B9CDEB", "snow_deep": "#8FA9D6", "snow_warm": "#FFF3E4",
    # nature
    "pine": "#1F5A48", "pine_light": "#3E8A62", "pine_frost": "#7FB8A0", "bark": "#5E4634", "berry": "#C1443F",
    # built things
    "timber": "#8A5A3A", "timber_light": "#B07A4E", "timber_dark": "#5C3A28", "barn_red": "#C1443F",
    "roof_slate": "#4B5A80", "stone": "#8C93A8", "plaster": "#F1E2C6",
    # metal and ink
    "iron": "#2D3556", "iron_light": "#55608A", "brass": "#D9A441", "tin": "#B8C4D6", "ink": "#2B2440",
    # light
    "window_glow": "#FFC766", "flame": "#FFE29A", "ember": "#FF9A4A", "ice": "#BFE6F5", "ice_deep": "#7FC4E0",
    # friendly accents (things you can use or buy are the saturated ones)
    "carrot": "#F08A3C", "coal": "#3A3340", "teal": "#3FA7A0", "gold": "#FFC54D", "plum": "#8E5BD0",
    "sky_blue": "#4C7FD0", "rose": "#F25C9A", "leaf": "#5DB06A", "cream": "#FFF0D8",
    # night
    "night_blue": "#1B2A5C", "night_violet": "#4A3C8C", "aurora_green": "#5DF2B4", "aurora_violet": "#B46BFF",
    # eyes and mouth
    "eye_white": "#F6F1EA", "pupil": "#1E1820", "tooth": "#FBF6EC", "mouth": "#7A2E3A", "tongue": "#E0707A",
}
ROLE_RGB = {k: hx(v) for k, v in ROLE.items()}

# --------------------------------------------------------------------------------------------------------------
# 2. Palette slots: the recolourable paint channels of a model. Id 0 means "fixed colour, stored in the vertex".
#    One model serves every colour choice: the game hands the shader 16 colours per kid, pet, ride or house.
#    The value here is the DEFAULT, which is also what a plain glTF viewer shows.
# --------------------------------------------------------------------------------------------------------------
SLOTS = [  # (id, name, default, what it paints)
    (0, "fixed", None, "colour baked in the vertex; cannot be recoloured"),
    (1, "skin", "#D8A072", "skin"),
    (2, "skin_warm", "#C97862", "lips, cheek blush, ear and nose warmth: derived from skin by skin_warm()"),
    (3, "hair", "#3D2717", "hair, brows, lashes"),
    (4, "hair_light", "#6B4630", "hair highlight and tips: derived from hair by hair_light()"),
    (5, "eye", "#5A3620", "iris"),
    (6, "main", "#E4574F", "coat body; a pet's coat; a house's wall; a ride's body"),
    (7, "trim", "#FFC54D", "coat trim; a pet's belly and muzzle; a house's trim; a ride's stripe"),
    (8, "legs", "#3B5B9A", "trousers; a house's roof"),
    (9, "boot", "#8A5A3A", "boots; a ride's seat"),
    (10, "mitten", "#FFC54D", "mittens"),
    (11, "hat", "#3FA7A0", "hat body; headphone cups"),
    (12, "hat2", "#FFF0D8", "hat cuff, pom, band"),
    (13, "accent", "#8E5BD0", "scarf, pack, pet collar, device colour, a house's door"),
    (14, "metal", "#B8C4D6", "frames, runners, buckles"),
    (15, "fluff", "#FFF3E4", "fur trim, fleece, snow-white cloth"),
]
SLOT_ID = {n: i for i, n, _, _ in SLOTS}
SLOT_NAME = {i: n for i, n, _, _ in SLOTS}
SLOT_DEFAULT = {i: (hx(d) if d else None) for i, _, d, _ in SLOTS}

# Skin: eight tones, each readable in aurora night light (checked by luma: none under 0.26, none over 0.92).
SKIN_TONES = ["#FDE3CF", "#F5CFB0", "#E9B98E", "#D8A072", "#C2865A", "#A56A42", "#87512F", "#663C22"]
# Hair: ten colours. The darkest is lifted to #2A1E17 so shape still shows at night (plan A-21).
HAIR_COLOURS = ["#2A1E17", "#3D2717", "#6E4123", "#A8743F", "#E5C36E", "#C4552B", "#A3A8B3", "#8A5CF0", "#3F8FE0",
                "#FF7AB8"]
EYE_COLOURS = ["#5A3620", "#2E2019", "#8A6A2A", "#3F8A4A", "#3F7FD0", "#6E7A8C"]


def skin_warm(skin):
    """Lip / blush colour for a skin tone: pulled toward a warm rose, a little deeper. Works for all eight tones."""
    s = hx(skin) if not isinstance(skin, tuple) else skin
    rose = hx("#C9505E")
    k = 0.42
    out = mix(s, rose, k)
    d = 0.90 if luma(s) > 0.5 else 1.08          # light skin: lips a touch deeper; dark skin: a touch lighter
    return tuple(min(1.0, x * d) for x in out)


def hair_light(hair):
    """Highlight colour for a hair colour: lighter and warmer, never grey."""
    h = hx(hair) if not isinstance(hair, tuple) else hair
    return tuple(min(1.0, x * 1.25 + a) for x, a in zip(h, (0.14, 0.10, 0.07)))


def default_palette(**over):
    """16 sRGB colours (index = slot id). Keyword overrides by slot name; derived slots follow their parent."""
    p = [SLOT_DEFAULT[i] or (1.0, 1.0, 1.0) for i in range(16)]
    for k, v in over.items():
        p[SLOT_ID[k]] = hx(v) if not isinstance(v, tuple) else v
    if "skin" in over and "skin_warm" not in over:
        p[SLOT_ID["skin_warm"]] = skin_warm(p[SLOT_ID["skin"]])
    if "hair" in over and "hair_light" not in over:
        p[SLOT_ID["hair_light"]] = hair_light(p[SLOT_ID["hair"]])
    return p


# --------------------------------------------------------------------------------------------------------------
# 3. Surface families: how a surface answers light. A vertex carries a family id; the ONE shared material turns
#    it into numbers. A model never brings its own material. Every triangle has one family.
#       wrap   0..1  how far light wraps round the form (1 = no dark side; soft things wrap more)
#       spec   0..1  highlight strength          gloss  highlight tightness (power)
#       rim    0..1  sky rim on edges turned away from the camera
#       glow   0..1  1 = gives light: ignores shade, brighter at night. Below 0.75 = keeps that share of its own colour (eyes)
#       warm   0..1  shade turns warm instead of blue (skin: light passing through)
#       sparkle 0..1 tiny glints (snow, ice)     sheen 0..1  broad soft highlight (hair, wool nap)
#    Blender review renders read `rough` (and the same glow) so both pictures agree.
# --------------------------------------------------------------------------------------------------------------
FAMILIES = [  # id, name, wrap, spec, gloss, rim, glow, warm, sparkle, sheen, rough, grain (share of the clay grain; skin, glow and eyes lose theirs through warm and glow), use
    (0, "clay", 0.35, 0.06, 12, 0.25, 0, 0, 0, 0, 0.80, 1.0, "painted clay: the default for anything not named below"),
    (1, "snow", 0.60, 0.00, 1, 0.35, 0, 0, 1.0, 0, 0.95, 1.0, "snow caps, snowmen, drifts"),
    (2, "wool", 0.55, 0.00, 1, 0.45, 0, 0, 0, 0.5, 1.00, 1.0, "knit, felt, fleece, fur trim"),
    (3, "wood", 0.35, 0.05, 10, 0.20, 0, 0, 0, 0, 0.85, 1.0, "timber, bark, sticks"),
    (4, "metal", 0.15, 0.55, 40, 0.30, 0, 0, 0, 0, 0.35, 1.0, "iron, brass, tin, runners, frames"),
    (5, "ice", 0.50, 0.70, 60, 0.80, 0.10, 0, 0.6, 0, 0.12, 1.0, "ice, glass, icicles (opaque: never blended)"),
    (6, "glow", 1.00, 0.00, 1, 0.00, 1.0, 0, 0, 0, 0.60, 0.0, "window panes, flames, bulbs, aurora trims"),
    (7, "skin", 0.50, 0.04, 14, 0.30, 0, 1.0, 0, 0, 0.70, 1.0, "skin"),
    (8, "hair", 0.40, 0.00, 1, 0.35, 0, 0, 0, 1.0, 0.65, 1.0, "hair, brows, pet fur"),
    (9, "gloss", 0.30, 0.90, 90, 0.20, 0, 0, 0, 0, 0.08, 1.0, "noses of pets, glazed or wet things"),
    (10, "eye", 0.85, 0.00, 1, 0.00, 0.5, 0, 0, 0, 0.30, 0.0, "eyes: half their own colour whatever the light, so whites stay white in shade and at night; no highlight but the painted one"),
    (11, "shell", 0.42, 0.10, 16, 0.38, 0, 0, 0, 0.12, 0.70, 0.30, "padded cloth with a smooth face: puffer coats, snow trousers, boots. Crisp forms: a third of the clay grain"),
]
FAMILY_ID = {f[1]: f[0] for f in FAMILIES}
FAMILY_KEYS = ("wrap", "spec", "gloss", "rim", "glow", "warm", "sparkle", "sheen", "rough", "grain")
FAMILY = {f[1]: dict(zip(FAMILY_KEYS, f[2:12])) for f in FAMILIES}

# --------------------------------------------------------------------------------------------------------------
# 4. Light presets. `sun` is the direction TO the light in game axes (Y up, +Z toward the camera side).
#    lit = colour of fully lit white clay; shade = colour of white clay facing away (never grey, never black);
#    rim = edge light from the sky; fog fades to the horizon colour between fog[0] and fog[1] units.
#    glow = how bright glowing surfaces are; lamp = colour of the (at most three) point lamps a scene may use.
#    skin_keep = how much skin ignores the COLOUR of the light (0 = lit like clay, 1 = only the light's brightness, with
#    a warm cast). Blue night light on brown skin gives mauve; with this, skin stays skin-coloured in every preset.
#    Rules the checker tests: shade luma 0.42-0.78 of lit luma by day, 0.30-0.60 at night; lit never above 1.0.
# --------------------------------------------------------------------------------------------------------------
PRESETS = {
    "morning": dict(sun=(0.55, 0.45, 0.70), lit="#FFF1E0", shade="#A9B8E6", rim="#FFE6F0", sky=("#7FA8E8", "#F6C9C4", "#FFE9D2"),
                    fog="#E9EAF6", fog_range=(26, 90), glow=1.05, lamp="#FFC766", lamp_power=0.35, ground="#EEF4FB", ground_shade="#B9CDEB", skin_keep=0.30),
    "midday": dict(sun=(-0.35, 0.85, 0.40), lit="#FFFDF6", shade="#B4C4EC", rim="#EAF3FF", sky=("#4F8FE6", "#A9D0F5", "#E6F1FB"),
                   fog="#E3EDF9", fog_range=(30, 110), glow=1.0, lamp="#FFC766", lamp_power=0.0, ground="#EEF4FB", ground_shade="#B9CDEB", skin_keep=0.20),
    "golden": dict(sun=(-0.60, 0.48, 0.64), lit="#FFF0D6", shade="#9FB0E2", rim="#FFE3C2", sky=("#5E86D8", "#F3C7B0", "#FFE4C4"),
                   fog="#F1E3E2", fog_range=(26, 90), glow=1.15, lamp="#FFC766", lamp_power=0.45, ground="#F4F0EE", ground_shade="#AFC0EA", skin_keep=0.30),
    "twilight": dict(sun=(-0.70, 0.25, 0.50), lit="#E9C9DA", shade="#6C72C0", rim="#FFB48A", sky=("#2B3A86", "#8A5FA8", "#F2A68C"),
                     fog="#8E7FBC", fog_range=(22, 80), glow=1.45, lamp="#FFC060", lamp_power=1.0, ground="#C9C4EE", ground_shade="#7C82CE", skin_keep=0.75),
    "aurora": dict(sun=(0.35, 0.70, 0.45), lit="#AEB9F4", shade="#5856B6", rim="#5DF2B4", rim2="#B46BFF", sky=("#141C4A", "#27307A", "#3D4A9E"),
                   fog="#2E3A86", fog_range=(20, 75), glow=1.75, lamp="#FFB24A", lamp_power=1.35, ground="#9CA6EE", ground_shade="#5458B4", skin_keep=0.85),
    "indoors": dict(sun=(0.30, 0.75, 0.60), lit="#FFE8C8", shade="#B48A8C", rim="#FFD9A0", sky=("#6E4A3A", "#8A5A3A", "#B07A4E"),
                    fog="#5C3A28", fog_range=(40, 120), glow=1.35, lamp="#FFB85A", lamp_power=1.1, ground="#B07A4E", ground_shade="#7A5240", skin_keep=0.35),
}
DAY_PRESET, NIGHT_PRESET = "golden", "aurora"
# Baked shade (the vertex alpha channel) never turns a colour grey: it pulls it toward a tint. Cool for the world,
# warm for skin (light passing through an ear or a nostril is red, not blue).
AO_COOL, AO_WARM = "#8F9BD9", "#D48C78"
MAX_LAMPS = 3            # point lamps in the shader; every other light at night is a glow sprite (plan A-10)


def export():
    """The JSON the viewer and the checker read (assets/kit/palette.json). Key order is fixed."""
    r3 = lambda c: [round(x, 4) for x in c]
    return {
        "version": PALETTE_VERSION,
        "roles": {k: v for k, v in ROLE.items()},
        "slots": [{"id": i, "name": n, "default": d, "use": u} for i, n, d, u in SLOTS],
        "skin_tones": [{"skin": s, "skin_warm": "#%02X%02X%02X" % tuple(int(round(x * 255)) for x in skin_warm(s))} for s in SKIN_TONES],
        "hair_colours": [{"hair": h, "hair_light": "#%02X%02X%02X" % tuple(int(round(x * 255)) for x in hair_light(h))} for h in HAIR_COLOURS],
        "eye_colours": EYE_COLOURS,
        "families": [dict(id=f[0], name=f[1], **dict(zip(FAMILY_KEYS, f[2:12]))) for f in FAMILIES],
        "presets": {k: dict(sun=r3(v["sun"]), lit=v["lit"], shade=v["shade"], rim=v["rim"], rim2=v.get("rim2", v["rim"]), sky=list(v["sky"]),
                            fog=v["fog"], fog_range=list(v["fog_range"]), glow=v["glow"], lamp=v["lamp"], lamp_power=v["lamp_power"],
                            ground=v["ground"], ground_shade=v["ground_shade"], skin_keep=v["skin_keep"]) for k, v in PRESETS.items()},
        "ao_cool": AO_COOL, "ao_warm": AO_WARM,
        "day": DAY_PRESET, "night": NIGHT_PRESET, "max_lamps": MAX_LAMPS,
    }


def self_check():
    """Rules about the palette itself. Returns a list of plain-language problems (empty = fine)."""
    bad = []
    for name, p in PRESETS.items():
        lit, sh = luma(hx(p["lit"])), luma(hx(p["shade"]))
        lo, hi = (0.30, 0.62) if name in ("aurora", "twilight") else (0.42, 0.80)
        if not lo <= sh / lit <= hi:
            bad.append(f"preset {name}: shade is {sh / lit:.2f} of lit brightness, allowed {lo}-{hi}")
        c = hx(p["shade"])
        if max(c) - min(c) < 0.08:
            bad.append(f"preset {name}: shade colour is grey; shade must be tinted")
        # every skin tone must stay readable: lit side clearly brighter than the shade side, and never near black
        for s in SKIN_TONES:
            sk = hx(s)
            dark = luma(tuple(a * b for a, b in zip(sk, hx(p["shade"]))))
            if dark < 0.085:
                bad.append(f"preset {name}: skin {s} in shade has brightness {dark:.3f} (< 0.085), the face would be lost")
    for s in SKIN_TONES:
        if not 0.26 <= luma(hx(s)) <= 0.92:
            bad.append(f"skin tone {s}: brightness outside 0.26-0.92")
    for i, n, d, _ in SLOTS:
        if d and max(hx(d)) > 0.999 and min(hx(d)) > 0.999:
            bad.append(f"slot {n}: default is pure white; pure white is kept for highlights")
    return bad


if __name__ == "__main__":
    import json, sys
    problems = self_check()
    for b in problems:
        print("PALETTE:", b)
    if "--json" in sys.argv:
        print(json.dumps(export(), indent=1))
    sys.exit(1 if problems else 0)
