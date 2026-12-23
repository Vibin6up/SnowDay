#!/usr/bin/env python3
"""Tests for tools/audio/cut_clips.py. Makes its own fake recordings (no real voice in this repository), standard library only.

Usage: python3 tools/test_cut_clips.py          exit code 1 when anything fails
       python3 tools/test_cut_clips.py --demo DIR   write a small fake inbox to DIR and cut it, to look at the page
"""
import concurrent.futures, contextlib, functools, io, json, math, multiprocessing, os, random, re, shutil, struct, subprocess, sys, tempfile, time, traceback
from math import sumprod

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools", "audio"))
sys.dont_write_bytecode = True
import cut_clips, dsp, mapping, plan
from wavio import Wav

FAILS = []; COUNT = 0
def ok(cond, what):
    global COUNT
    COUNT += 1
    if not cond: FAILS.append(what); print("  FAIL " + what)

# ---------------------------------------------------------------- a fake voice

@functools.lru_cache(None)
def hiss(rate, seed, sec=2.0, soft=0.0):
    """White noise, or with soft > 0 a duller one."""
    rng = random.Random(seed); y, out = 0.0, []
    for _ in range(int(rate * sec)):
        y = soft * y + (1 - soft) * rng.gauss(0, 1); out.append(y)
    k = 1 / math.sqrt(sumprod(out, out) / len(out))
    return [v * k for v in out]

def envelope(n, up, down):
    return [min(1.0, i / max(1, up)) * min(1.0, (n - i) / max(1, down)) for i in range(n)]

@functools.lru_cache(None)
def buzz(rate, sec, colour, up=.02, down=.06, f0=118):
    """A voiced sound: harmonics with a bump that moves with `colour`."""
    n = int(rate * sec); mid = 250 + 233 * (colour % 13); per = round(rate / f0); one = [0.0] * per
    for h in range(1, 26):                                   # one whole period, then repeated: much faster
        a = 1 / h ** .7 * (.15 + math.exp(-((f0 * h - mid) / 260) ** 2) * 3)
        one = [o + a * math.sin(2 * math.pi * h * i / per + h) for i, o in enumerate(one)]
    out = (one * (n // per + 1))[:n]
    k = 1 / math.sqrt(sumprod(out, out) / n)
    return [v * e * k for v, e in zip(out, envelope(n, up * rate, down * rate))]

@functools.lru_cache(None)
def breathy(rate, sec, seed, up, down, bright=True):
    x = hiss(rate, seed)[:int(rate * sec) + 1]
    x = [(b - a) * .7 if bright else b for a, b in zip(x, x[1:])]
    return [v * e for v, e in zip(x, envelope(len(x), up * rate, down * rate))]

def item_sound(code, rate, take):
    """(samples at RMS about 1, level in dBFS). Loudness and length wobble a little from take to take."""
    s = plan.ITEMS[code]["sound"]; long = 1 + .06 * (take - 1); n = int(code[1:])
    if code[0] in "BD": return buzz(rate, round(.45 * long, 3), n * 5 + (code[0] == "D")), -24
    if s in ("f", "h", "th (quiet)"): return breathy(rate, round((.3 if s == "h" else .8) * long, 3), n, .12, .15), -43
    if s in ("s", "sh"): return breathy(rate, round(.8 * long, 3), n, .1, .1), -32
    if s in ("p", "t", "k", "c", "x"): return breathy(rate, .010 if s != "x" else .12, n + take * 40, .0005, .004), -26
    if s in ("b", "d", "g", "j", "ch"): return buzz(rate, round(.05 * long, 3), n, .001, .03), -26
    if s in ("m", "n"): return buzz(rate, round(1.0 * long, 3), n, .05, .5), -27
    if plan.ITEMS[code]["kind"] == "hold": return buzz(rate, round(.8 * long, 3), n), -26
    return buzz(rate, round(.32 * long, 3), n), -24

def lead_sounds(code, rate):
    n = int(code[1:])
    out = [("code", buzz(rate, .25, 3) + [0.0] * int(.14 * rate) + buzz(rate, .33, n + 4), -23)]
    if plan.ITEMS[code]["lead"] == 2: out.append(("word", buzz(rate, .42, n + 9, .01) + [0.0] * int(.09 * rate) + [v * .1 for v in breathy(rate, .03, n, .001, .02)], -22))
    return out

def script(codes, rate, takes=3):
    ev = []
    for c in codes:
        ev += lead_sounds(c, rate) + [(f"{c}/{t + 1}",) + item_sound(c, rate, t) for t in range(takes)]
    return ev

def cough(rate): return ("cough", breathy(rate, .28, 77, .005, .2, False), -20)
def again(rate): return ("again", buzz(rate, .5, 40), -23)

def record(events, rate, room=-62, gap=.75, item_gap=None, seed=1, dull=.6, lead_in=1.0, dc=0.0, hum=None, clip=None):
    """Lay the events on room noise. Returns (samples, truth) with truth = [(name, start, clean samples, amplitude)]."""
    rng = random.Random(seed); at, truth = int(lead_in * rate), []
    for i, (name, x, level) in enumerate(events):
        if i: at += int(rate * ((item_gap if item_gap and name == "code" else gap) + rng.uniform(-.06, .06)))
        truth.append((name, at, x, 10 ** ((level + rng.uniform(-1, 1)) / 20))); at += len(x)
    n = at + rate
    base = hiss(rate, 500, 2.0, dull); a = 10 ** (room / 20); out = []
    while len(out) < n: s = rng.randrange(rate); out += base[s:s + rate]
    out = [v * a for v in out[:n]]
    for name, s, x, amp in truth:
        if clip == name: amp *= 25
        out[s:s + len(x)] = [o + v * amp for o, v in zip(out[s:s + len(x)], x)]
    if hum: w = 2 * math.pi * hum[0] / rate; out = [o + hum[1] * math.sin(w * i) for i, o in enumerate(out)]
    if dc: out = [o + dc for o in out]
    return out, truth

def save(path, x, rate, bits=24, flt=False, stereo=None):
    """stereo: None, 'both' or 'left' (the right side then holds nothing but a whisper of noise)."""
    x = [max(-1.0, min(1.0, v)) for v in x]; ch = 1
    if stereo: ch = 2; y = x if stereo == "both" else [0.0] * len(x); x = [v for p in zip(x, y) for v in p]
    if flt: raw = struct.pack(f"<{len(x)}f", *x)
    elif bits == 16: raw = struct.pack(f"<{len(x)}h", *(int(v * 32767) for v in x))
    else:
        four = struct.pack(f"<{len(x)}i", *(int(v * 8388607) << 8 for v in x)); raw = bytearray(len(x) * 3)
        for b in range(3): raw[b::3] = four[b + 1::4]
        raw = bytes(raw)
    bl = ch * bits // 8
    with open(path, "wb") as f:                              # an odd extra chunk first, as real programs write
        f.write(b"RIFF" + struct.pack("<I", 36 + 12 + len(raw)) + b"WAVE" + b"LIST" + struct.pack("<I", 3) + b"abc\0" +
                b"fmt " + struct.pack("<IHHIIHH", 16, 3 if flt else 1, ch, rate, rate * bl, bl, bits) + b"data" + struct.pack("<I", len(raw)) + raw)

# ---------------------------------------------------------------- helpers

BASE = tempfile.mkdtemp(prefix="clipcut-test-")
def inbox(name):
    d = os.path.join(BASE, name); os.makedirs(d, exist_ok=True); return d

def cut(d, *args):
    """Run the tool; returns (exit code, printed text, report)."""
    o = io.StringIO()
    with contextlib.redirect_stdout(o), contextlib.redirect_stderr(o): code = cut_clips.main(["--input", d, *args])
    p = os.path.join(d, "cut", "report.json")
    return code, o.getvalue(), json.load(open(p)) if os.path.exists(p) else None

def fix(d, text):
    with open(os.path.join(d, "fix.txt"), "w") as f: f.write(text)

def by_code(rep): return {i["code"]: i for i in rep["items"]}

def right_places(tag, rep, truth, rate, codes=None):
    """Every take sits on the sound it is named after, and holds all of it."""
    where = {name: (s, x, amp) for name, s, x, amp in truth if "/" in name}
    got = by_code(rep)
    for c in codes or sorted({n.split("/")[0] for n in where}):
        if c not in got: ok(False, f"{tag}: {c} is missing"); continue
        for i, t in enumerate(got[c]["takes"]):
            s, x, amp = where[f"{c}/{i + 1}"]
            a, b = t["at"] - dsp.PAD, t["at"] + t["sound_seconds"] + dsp.PAD
            i0, i1 = round(a * rate) - s, round(b * rate) - s
            whole = sumprod(x, x); inside = x[max(0, i0):max(0, i1)]
            ok(sumprod(inside, inside) > .9995 * whole, f"{tag}: {c} take {i + 1} lost sound ({1 - sumprod(inside, inside) / whole:.4%})")
            ok(b - a < len(x) / rate + .32, f"{tag}: {c} take {i + 1} is too long, {b - a:.2f} s for {len(x) / rate:.2f} s of sound")

def edges_and_level(tag, d, rep):
    for it in rep["items"]:
        for t in it["takes"]:
            w = Wav(os.path.join(d, "cut", t["file"])); x = w.read(0, w.frames); w.close()
            ok((w.rate, w.bits, w.channels) == (44100, 16, 1), f"{tag}: {t['file']} format")
            top = max(map(abs, x)); n = round(dsp.FADE * 44100)
            ok(max(abs(x[0]), abs(x[-1])) < 1e-3 and max(map(abs, x[:n // 4] + x[-(n // 4):])) < .12 * top + .002, f"{tag}: {t['file']} clicks at an edge")
            ok(dsp.adb(top) <= dsp.CEILING + .01, f"{tag}: {t['file']} peak {dsp.adb(top):.2f}")
            ok(abs(sum(x) / len(x)) < .002, f"{tag}: {t['file']} DC offset")
            ok(abs(w.seconds - t["sound_seconds"] - 2 * dsp.PAD) < .003, f"{tag}: {t['file']} pads")
            p = round(dsp.PAD * 44100); rms, _ = dsp.active_level(x[p:-p], 44100)
            held = any("boost cap" in v or "held back" in v for v in t["warnings"])
            ok(abs(rms - dsp.TARGET) < .7 or held and rms < dsp.TARGET, f"{tag}: {t['file']} loudness {rms:.1f}")

# ---------------------------------------------------------------- the tests

HARD = ["A2", "A3", "A6", "A8", "A13", "A14", "A16", "A19", "A20"]
def test_rooms_and_formats():
    cases = [("48k 24-bit, normal room", 48000, dict(room=-62), dict(bits=24)),
             ("48k 16-bit stereo, very quiet room, hum", 48000, dict(room=-78, hum=(60, .0015)), dict(bits=16, stereo="both")),
             ("44.1k 32-bit float, noisier room, DC", 44100, dict(room=-55, dc=.03), dict(bits=32, flt=True)),
             ("48k 24-bit, only left side, rumble", 48000, dict(room=-60, dull=.97), dict(bits=24, stereo="left"))]
    for n, (tag, rate, how, fmt) in enumerate(cases):
        d = inbox(f"room{n}"); x, truth = record(script(HARD, rate), rate, seed=n + 3, **how)
        save(os.path.join(d, "partA-letter-sounds.wav"), x, rate, **fmt); fix(d, "[partA]\ncontains " + " ".join(HARD))
        code, text, rep = cut(d)
        ok(code == 0, f"{tag}: exit {code}\n{text}")
        if rep: right_places(tag, rep, truth, rate); edges_and_level(tag, d, rep)
        if rep: ok(all(os.path.exists(os.path.join(d, "cut", c + ".wav")) for c in HARD), f"{tag}: a clip is missing")
    d = inbox("room0"); rep = json.load(open(os.path.join(d, "cut", "report.json")))
    capped = [i["code"] for i in rep["items"] if any("boost cap" in w for w in i["warnings"])]
    levels = [i["takes"][i["chosen"] - 1]["rms_db"] for i in rep["items"] if i["code"] not in capped]
    ok(len(levels) >= 5 and max(levels) - min(levels) < 1.5, f"loudness spread {levels}, capped {capped}")

def test_whole_part_a():
    """The real thing: 26 items, 130 utterances, in order, by file name alone."""
    d = inbox("whole"); rate = 44100; codes = plan.PARTS["A"]
    x, truth = record(script(codes, rate), rate, seed=11, gap=.62)
    save(os.path.join(d, "partA-letter-sounds.wav"), x, rate, 16)
    save(os.path.join(d, "room-tone.wav"), record([], rate, lead_in=2)[0], rate, 16)
    code, text, rep = cut(d)
    ok(code == 0, f"whole part A: exit {code}\n{text}")
    right_places("whole part A", rep, truth, rate)
    ok(len(rep["files"][-1]["utterances"]) == 130, "whole part A: 130 utterances")
    page = open(os.path.join(d, "cut", "review.html"), encoding="utf-8").read()
    data = json.loads(re.search(r"const D = (\{.*\});\n", page)[1])
    ok([i["code"] for i in data["items"]] == codes, "the page holds every item")
    ok(not re.search(r"https?://|@import|<link[^>]+stylesheet|<script[^>]+src", page), "the page needs no network")
    ok("130 utterances" in open(os.path.join(d, "cut", "report.txt")).read(), "report.txt tells the count")

def test_mismatch_and_fix():
    rate = 44100; codes = plan.PARTS["A"][:7]; base = script(codes, rate)
    def go(name, ev, fixes="", item_gap=None, *more):
        d = inbox(name); x, truth = record(ev, rate, seed=21, item_gap=item_gap)
        save(os.path.join(d, "partA.wav"), x, rate, 16); fix(d, f"[partA]\ncontains A1-A7\n{fixes}")
        return d, truth, *cut(d, *more)
    ev = base[:13] + [cough(rate)] + base[13:]              # a cough before the last-but-one take of A3
    d, truth, code, text, rep = go("cough", ev)
    ok(code == 2 and rep["needs_attention"] and rep["files"][0]["trouble"], "a cough is reported")
    ok("1 utterance too many" in text and "NOT SURE" in text, "the cough report is clear")
    ok(not os.path.exists(os.path.join(d, "cut", "A3.wav")), "no final clip while unsure")
    ok(len(os.listdir(os.path.join(d, "cut", "pieces"))) == 36, "every utterance can be played")
    right_places("guess around a cough", rep, truth, rate)
    sug = open(os.path.join(d, "cut", "fix-suggested.txt")).read()
    ok(re.search(r"^13, 15, 16 are A3", sug, re.M), "the suggested fix file names the utterances")
    _, truth, code, text, rep = go("cough", ev, "drop utterance 14")
    ok(code == 0, f"drop utterance 14 settles it: {text}"); right_places("dropped", rep, truth, rate)
    ok(os.path.exists(os.path.join(d, "cut", "A3.wav")) and not os.path.exists(os.path.join(d, "cut", "pieces", "parta-001.wav")), "old pieces are cleared")
    _, truth, code, text, rep = go("cough", ev, "utterance 13, 15, 16 are item A3")
    ok(code == 0, f"naming the takes settles it: {text}"); right_places("named", rep, truth, rate)
    fix(d, sug); code, text, rep = cut(d)
    ok(code == 2 or code == 0, "the suggested file parses")
    fix(d, sug.replace("[parta]", "[parta]\ncontains A1-A7")); code, text, rep = cut(d)
    ok(code == 0, f"the suggested file settles it: {text}"); right_places("suggested", rep, truth, rate)
    _, _, code, _, rep = go("cough", ev, "accept"); ok(code == 0, "accept settles it")

    d, truth, code, text, rep = go("missing", base[:9] + base[10:])       # A2 has two takes
    ok(code == 2 and "1 utterance too few" in text, "a missing take is reported")
    ok(len(by_code(rep)["A2"]["takes"]) == 2, "the item with the missing take is found"); right_places("missing take", rep, [t for t in truth], rate, ["A1", "A3", "A6", "A7"])
    ev = base[:10] + [base[9]] + base[10:]
    d, truth, code, text, rep = go("fourth", ev, "", 2.2)                 # with long pauses between the items
    ok(code == 2 and [i["code"] for i in rep["items"] if i["unsure"]] == ["A2"], f"long pauses keep a fourth take inside A2: {text}")
    ev = base[:18] + [again(rate)] + base[15:]                            # A4 goes wrong, "again", A4 once more
    d, truth, code, text, rep = go("again", ev)
    ok(code == 2, '"again" is reported')
    t = {n: s for n, s, _, _ in truth}                                    # the later go wins in this dict
    ok(all(abs(k["at"] - t[f"A4/{i + 1}"] / rate) < .15 for i, k in enumerate(by_code(rep)["A4"]["takes"])), "the go after 'again' is used")
    ev = base[:9] + base[10:22] + [cough(rate)] + base[22:]               # one missing AND one extra: the count is right!
    d, truth, code, text, rep = go("shifted", ev)
    ok(code == 2 and by_code(rep)["A4"]["unsure"], f"a shifted stretch with the right count is noticed: {text}")

    fix(d, "[partA]\ncontains A1-A7\ndance 4"); code, text, _ = cut(d); ok(code == 1 and "line 3" in text, "a bad fix line is named")
    fix(d, "[partA]\ncontains A1-A7\ndrop 99"); code, text, _ = cut(d); ok(code == 1 and "99" in text, "an unknown utterance is named")
    f = mapping.parse_fixes("partA: drop 3, 5-6\nfile partB-letter-names.wav\nutterances 20-22 are item b5\nskip B7\njoin 7 and 8")
    ok(f["parta"]["drop"] == {3, 5, 6} and f["partblettersnames".replace("letters", "letter")]["pins"] == {"B5": [20, 21, 22]}, "the fix words are understood")

def test_takes_and_marks():
    rate = 44100; codes = ["A2", "A13", "B1", "D3"]; ev = script(codes, rate)
    ev[2] = ("A2/1", buzz(rate, .42, 2, .001, .05), -26)                  # "buh"
    d = inbox("marks"); x, truth = record(ev, rate, seed=31, clip="A13/2")
    save(os.path.join(d, "redo-1.wav"), x, rate, 16); fix(d, "[redo-1]\ncontains A2 A13 B1 D3")
    code, text, rep = cut(d); it = by_code(rep)
    ok(code == 0, f"marks: exit {code} {text}")
    ok(any("vowel" in w for w in it["A2"]["takes"][0]["warnings"]) and it["A2"]["chosen"] != 1, "'buh' is warned about and not chosen")
    ok(any("clipping" in w for w in it["A13"]["takes"][1]["warnings"]) and it["A13"]["chosen"] != 2, "the clipped take is not chosen")
    m = {c: {"sig": i["sig"], "take": i["takes"][2 if c == "B1" else i["chosen"] - 1]["id"], "mark": "redo" if c == "A2" else "ok",
             "note": "too long" if c == "A2" else ""} for c, i in it.items()}
    p = os.path.join(d, "marks.json"); json.dump({"version": 1, "items": m}, open(p, "w"))
    code, text, rep = cut(d, "--marks", p); it = by_code(rep)
    ok(code == 0 and it["B1"]["chosen"] == 3 and it["B1"]["status"] == "approved", "the marked take is used")
    same = lambda a, b: open(os.path.join(d, "cut", a), "rb").read() == open(os.path.join(d, "cut", b), "rb").read()
    ok(same("B1.wav", "takes/B1-3.wav"), "the final clip is the marked take")
    ok(rep["redo"] == ["A2"] and '"A two" ... "bat"' in text and "contains A2" in text and "too long" in text, "the re-recording sheet")
    m["A2"]["sig"] = "something else"; json.dump({"items": m}, open(p, "w")); code, text, rep = cut(d, "--marks", p)
    ok(rep["redo"] == [] and "set aside" in text, "a mark for old takes is set aside")
    open(p, "w").write("[]"); ok(cut(d, "--marks", p)[0] == 1, "a wrong marks file stops")

def test_single_files_and_refusals():
    rate = 44100; d = inbox("single")
    save(os.path.join(d, "A6.wav"), record([e for e in script(["A6"], rate) if "/" in e[0]], rate)[0], rate, 16)
    save(os.path.join(d, "a13_moon.wav"), record(script(["A13"], rate), rate)[0], rate, 16)
    code, text, rep = cut(d); ok(code == 0 and [len(i["takes"]) for i in rep["items"]] == [3, 3], f"one file per item: {text}")
    ok(cut(d, "--out", os.path.join(ROOT, "shots", "x"))[0] == 1 and not os.path.exists(os.path.join(ROOT, "shots", "x")), "refuses to write into the repository")
    open(os.path.join(d, "partB.mp3"), "wb").write(b"ID3"); code, text, _ = cut(d)
    ok(code == 1 and "export as WAV" in text, "MP3 stops with the way out")
    os.remove(os.path.join(d, "partB.mp3")); open(os.path.join(d, "partB.wav"), "wb").write(b"fLaC" + b"0" * 99); code, text, _ = cut(d)
    ok(code == 1 and "export as WAV" in text, "a renamed FLAC stops too")
    ok(cut(inbox("empty"))[0] == 1, "an empty inbox stops")
    d = inbox("early"); x, _ = record([e for e in script(["A1"], rate) if "/" in e[0]], rate, lead_in=.02)
    save(os.path.join(d, "A1.wav"), x, rate, 16); _, _, rep = cut(d)
    ok(any("onset very close" in w for w in by_code(rep)["A1"]["takes"][0]["warnings"]), "a cut-off start is warned about")

def test_check():
    rate = 48000; d = inbox("check"); p = os.path.join(d, "test.wav")
    ev = [("mmm", buzz(rate, .8, 4), -22), ("sss", breathy(rate, .7, 5, .05, .05), -28), ("bat", buzz(rate, .3, 8, .005, .01), -18)]
    def go(rate=rate, bits=24, **k):
        x, _ = record(ev, rate, **k); x += [v for v in x[:int(rate * .9)]] * 3
        save(p, x, rate, bits); t0 = time.time(); r = cut(d, "--check", p); ok(time.time() - t0 < 8, "the check is quick"); return r
    code, text, _ = go(room=-66); ok(code == 0 and "FIX" not in text, f"a good set-up passes: {text}")
    code, text, _ = go(room=-44); ok(code == 2 and "room is too loud" in text, f"a loud room: {text}")
    code, text, _ = go(room=-66, clip="bat"); ok(code == 2 and "distorting" in text, "distortion")
    code, text, _ = go(room=-66, hum=(50, .004)); ok("50 Hz" in text, f"hum: {text}")
    code, text, _ = go(room=-140); ok(code == 2 and "suppression" in text, f"noise suppression: {text}")
    ev[:] = [(n, x, l - 25) for n, x, l in ev]; code, text, _ = go(room=-72); ok(code == 2 and "too quiet" in text, f"too quiet: {text}")
    ok(os.listdir(d) == ["test.wav"], "the check writes nothing")

def test_plan_matches_document():
    doc = os.path.join(ROOT, "RnD", "23-phoneme-recording-plan.md")
    if not os.path.exists(doc): return
    rows = re.findall(r"^\| ([AC]\d+) \| (.+?) \| (.+?) \| (.+?) \|$", open(doc, encoding="utf-8").read(), re.M)
    ok(len(rows) == 48, f"48 table rows in the plan, found {len(rows)}")
    for c, s, w, how in rows:
        i = plan.ITEMS.get(c, {}); ok((i.get("sound"), i.get("word"), i.get("how")) == (s, w, how), f"{c} differs from the plan document")

def demo(d):
    os.makedirs(d, exist_ok=True); rate = 44100
    x, _ = record(script(["A1", "A2", "A6", "A13", "A20"], rate), rate); save(os.path.join(d, "partA.wav"), x, rate, 16)
    ev = script(["B1", "B2", "B3"], rate); x, _ = record(ev[:6] + [cough(rate)] + ev[6:], rate); save(os.path.join(d, "partB.wav"), x, rate, 16)
    fix(d, "[partA]\ncontains A1 A2 A6 A13 A20\n[partB]\ncontains B1-B3\n"); print(cut(d)[1])

def one_test(name):
    """Runs in its own process, so the tests share the cores."""
    t0, o = time.time(), io.StringIO()
    with contextlib.redirect_stdout(o):
        try: globals()[name]()
        except Exception: FAILS.append(name + " crashed"); print(traceback.format_exc())
    return time.time() - t0, COUNT, FAILS, o.getvalue().rstrip()

def repo_state(): return subprocess.run(["git", "status", "--porcelain", "--ignored"], cwd=ROOT, capture_output=True, text=True).stdout

if __name__ == "__main__":
    try:
        if sys.argv[1:2] == ["--demo"]: demo(sys.argv[2]); sys.exit(0)
        before = repo_state()
        names = [n for n in globals() if n.startswith("test_")]
        with concurrent.futures.ProcessPoolExecutor(6, multiprocessing.get_context("fork")) as pool:
            for name, (secs, count, fails, text) in zip(names, pool.map(one_test, names)):
                print(f"{name}: {count} checks, {secs:.1f} s" + ("\n" + text if text else ""), flush=True)
                COUNT += count; FAILS += fails
        ok(repo_state() == before, "nothing was written inside the repository")
    finally: shutil.rmtree(BASE, ignore_errors=True)
    print(f"{COUNT} checks, {len(FAILS)} failed"); sys.exit(1 if FAILS else 0)
