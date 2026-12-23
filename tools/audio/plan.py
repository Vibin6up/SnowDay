"""The recording plan as data: every item code in order, its sound, its example word, and how to say it.
Must stay in step with RnD/23-phoneme-recording-plan.md (codes and order are fixed there)."""
import re

TAKES = 3

# kind: hold (about one second), stop (short, voice shut off at once), puff (short whisper, no voice), short,
#       glide, name (letter name), word.  whisper: the sound has no voice in it at all.  longest: seconds, a guess
#       at the point where a short sound has probably grown an "uh".
_A = """
A1|a|apple|vowel|short "a", crisp, about half a second
A2|b|bat|stop|quick lip pop, shut off at once: no "buh"
A3|c|cat|puff|whispered puff from the back of the mouth (same sound as k)
A4|d|dog|stop|quick tongue tap, stop the voice at once: no "duh"
A5|e|egg|vowel|short "e". Keep it clearly different from A9
A6|f|fish|hold|hold "ffff", breath only
A7|g|goat|stop|quick, back of the throat: no "guh"
A8|h|hat|short|a soft short breath, no voice: not "huh"
A9|i|itch|vowel|short "i". Keep it clearly different from A5
A10|j|jam|stop|quick: no "juh"
A11|k|kite|puff|whispered puff (same as A3)
A12|l|leaf|hold|hold "llll", tongue up behind the top teeth: not "ul", not "luh"
A13|m|moon|hold|hold "mmmm", lips closed
A14|n|nest|hold|hold "nnnn"
A15|o|octopus|vowel|short "o", mouth open ("ah")
A16|p|pig|puff|whispered puff of the lips, no voice
A17|qu|queen|short|quick "kw"
A18|r|rain|hold|hold "rrrr", lips slightly rounded: not "er", not "ruh"
A19|s|sun|hold|hold "ssss"
A20|t|top|puff|whispered tick of the tongue, no voice
A21|u|up|vowel|short "u"
A22|v|van|hold|hold "vvvv", buzzing
A23|w|web|short|short, lips rounded then opening: not "wuh"
A24|x|box|short|whispered "ks" (the END of box)
A25|y|yarn|short|short, the very start of "yes": not "yuh"
A26|z|zip|hold|hold "zzzz", buzzing
"""
_C = """
C1|sh|ship|hold|hold "shhh"
C2|ch|chip|stop|quick: no "chuh"
C3|th (quiet)|thin|hold|hold, tongue between the teeth, breath only
C4|th (buzzing)|this|hold|hold, same tongue place, with voice
C5|ng|ring|hold|hold the END of ring, through the nose
C6|long a|cake|glide|"ay", one smooth glide
C7|long e|feet|hold|hold "ee"
C8|long i|kite|glide|"eye", one smooth glide
C9|long o|boat|glide|"oh", one smooth glide
C10|long u|cube|glide|"yoo"
C11|oo (long)|moon|hold|hold "oo"
C12|oo (short)|book|vowel|short
C13|ow|cow|glide|one smooth glide
C14|oi|boy|glide|one smooth glide
C15|aw|saw|glide|hold briefly
C16|ar|car|glide|"ar" as one sound
C17|or|fork|glide|"or" as one sound
C18|er|her|glide|"er" as one sound
C19|air|chair|glide|"air" as one sound
C20|ear|deer|glide|"ear" as one sound
C21|zh|treasure|hold|hold the middle sound of treasure, buzzing "sh"
C22|schwa|about|vowel|the weak, relaxed "uh" at the start of about. Short
"""
_WORDS = ("apple bat cat dog egg fish goat hat itch jam kite leaf moon nest octopus pig queen rain sun top up van web "
          "box yarn zip").split()
_NUM = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
        "seventeen eighteen nineteen twenty").split()
WHISPER = {"A3", "A6", "A8", "A11", "A16", "A19", "A20", "A24", "C1", "C2", "C3"}
LONGEST = {"A2": .25, "A3": .25, "A4": .25, "A7": .25, "A10": .35, "A11": .25, "A16": .25, "A20": .25, "A8": .6,
           "A17": .4, "A23": .45, "A24": .6, "A25": .45, "C2": .4, "C22": .5}
UH = {"A2": "buh", "A3": "kuh", "A4": "duh", "A7": "guh", "A8": "huh", "A10": "juh", "A11": "kuh", "A16": "puh",
      "A17": "kwuh", "A20": "tuh", "A23": "wuh", "A25": "yuh", "C2": "chuh"}

ITEMS = {}
def _add(code, sound, word, kind, how, title, lead):
    ITEMS[code] = {"code": code, "part": code[0], "sound": sound, "word": word, "kind": kind, "how": how,
                   "title": title, "lead": lead, "whisper": code in WHISPER, "longest": LONGEST.get(code)}
for line in _A.split("\n") + _C.split("\n"):
    if line:
        c, s, w, k, h = line.split("|")
        _add(c, s, w, k, h, f"{'letter sound' if c[0] == 'A' else 'sound'}: {s}, as in {w}", 2)
for n in range(26):
    letter = chr(65 + n)
    _add(f"B{n+1}", letter, "", "name", 'say "zee"' if letter == "Z" else "flat and complete, like one item in a list",
         f"letter name: {letter}", 1)
    _add(f"D{n+1}", _WORDS[n], _WORDS[n], "word", "clearly, at normal speed", f"picture word: {_WORDS[n]}", 1)

PARTS = {p: [f"{p}{n}" for n in range(1, (22 if p == "C" else 26) + 1)] for p in "ABCD"}
ORDER = [c for p in "ABCD" for c in PARTS[p]]
ITEMS = {c: ITEMS[c] for c in ORDER}
PART_NAMES = {"A": "letter sounds", "B": "letter names", "C": "more sounds", "D": "picture words"}

def spoken(code):
    n = int(code[1:])
    return f"{code[0]} " + (_NUM[n] if n <= 20 else "twenty-" + _NUM[n - 20])

def routine(code):
    """What to say for one item, in the plan's own order."""
    it = ITEMS[code]
    bits = [f'"{spoken(code)}"'] + ([f'"{it["word"]}"'] if it["lead"] == 2 else [])
    what = {"A": f"the sound of {it['sound']}", "B": f"the name of the letter {it['sound']}",
            "C": f"the sound {it['sound']}", "D": f'"{it["word"]}"'}[it["part"]]
    return " ... ".join(bits + [what] * TAKES)

def per_item(code):
    return ITEMS[code]["lead"] + TAKES

def parse_codes(text):
    """'A1-A13, B2 b5' -> list of codes. Raises ValueError on an unknown code."""
    out = []
    for tok in re.findall(r"[^\s,;]+", re.sub(r"\s*-\s*", "-", text.upper())):
        ends = [t if t[:1].isalpha() else tok[0] + t for t in tok.split("-")]
        if len(ends) > 2 or any(e not in ITEMS for e in ends) or ends[0][0] != ends[-1][0]:
            raise ValueError(f'"{tok}" is not an item code I know')
        a, b = int(ends[0][1:]), int(ends[-1][1:])
        if b < a: raise ValueError(f'"{tok}" runs backwards')
        out += [f"{ends[0][0]}{n}" for n in range(a, b + 1)]
    return out
