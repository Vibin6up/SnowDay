#!/usr/bin/env python3
"""Turn the long voice recordings into game-ready clips, plus a page to listen and mark them. Standard library only.

  python3 tools/audio/cut_clips.py --check test.wav      is the set-up good? (writes nothing)
  python3 tools/audio/cut_clips.py                       cut everything in the audio inbox
  python3 tools/audio/cut_clips.py --marks marks.json    apply the marks saved from the review page

Raw recordings and clips never go into the repository: it is public. The tool refuses to write there.
Exit code: 0 all good, 1 could not run, 2 finished but something needs a person. See tools/audio/README.md.
"""
import argparse, array, json, os, re, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check, dsp, mapping, review_page
from mapping import FixError, clock, key
from plan import ITEMS, ORDER, PARTS, TAKES, UH, routine
from wavio import HOW_TO_EXPORT, AudioError, Wav, write16

INBOX = "/run/media/superinodez/SSD1/snow-day/audio-inbox"
OTHER_AUDIO = (".flac", ".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wma", ".aif", ".aiff")
OURS = re.compile(r"[A-D]\d{1,2}(-\d+)?\.wav(\.part)?$")

def inside_repo(path):
    p = os.path.realpath(path)
    while True:
        if os.path.exists(os.path.join(p, ".git")): return p
        up = os.path.dirname(p)
        if up == p: return None
        p = up

def find_files(folder, out):
    """Every recording under the inbox, except our own output."""
    wavs, other = [], []
    for d, subs, names in os.walk(folder):
        subs[:] = sorted(s for s in subs if os.path.realpath(os.path.join(d, s)) != os.path.realpath(out)
                         and not s.startswith(".") and not s.endswith("_data"))
        for n in sorted(names):
            if n.startswith("."): continue
            low = n.lower()
            if low.endswith((".wav", ".wave")): wavs.append(os.path.join(d, n))
            elif low.endswith(OTHER_AUDIO): other.append(os.path.join(d, n))
    stems = {os.path.splitext(os.path.basename(w))[0].lower() for w in wavs}
    other = [o for o in other if os.path.splitext(os.path.basename(o))[0].lower() not in stems]
    if other:
        raise AudioError("I can only read WAV. These are something else: " + ", ".join(map(os.path.basename, other)) +
                         ".\n" + HOW_TO_EXPORT)
    return wavs

def fix_for(fixes, name):
    k = key(name)
    hits = [f for f in fixes if k == f] or [f for f in fixes if k.startswith(f)]
    return max(hits, key=len) if hits else None

def plan_files(wavs, fixes):
    """What each file is: [(path, kind, codes)], in the order they apply (later ones replace earlier ones)."""
    jobs, notes, seen, bad = [], [], {}, []
    for w in wavs:
        name = os.path.basename(w); stem = os.path.splitext(name)[0]
        f = fix_for(fixes, name); has = fixes[f]["contains"] if f else None
        part = re.match(r"part[\s_-]*([a-d])(?![a-z])", stem, re.I)
        one = re.match(r"([a-d]\d{1,2})(?!\d)", stem, re.I)
        if key(stem).startswith("roomtone"): jobs.append((0, w, "room", []))
        elif has: jobs.append((1 if part else 3, w, "list", has))
        elif part:
            seen.setdefault(part[1].upper(), []).append(w); jobs.append((1, w, "list", PARTS[part[1].upper()]))
        elif one and one[1].upper() in ITEMS: jobs.append((2, w, "one", [one[1].upper()]))
        else:
            notes.append(f'{name}: not used. If it holds items, say which in the fix file: "[{stem}]" and then '
                         '"contains A4 A9" (in the order they were spoken).')
            if "redo" in stem.lower(): bad.append(name)
    for p, ws in seen.items():
        if len(ws) > 1:
            names = [os.path.relpath(w, os.path.commonpath([os.path.dirname(x) for x in ws])) for w in ws]
            notes.append(f"Part {p} is there more than once ({', '.join(names)}), so I cut none of them. Remove the old one, or "
                         f'say in the fix file what each holds, for example "contains {p}1-{p}13".')
            bad += names; jobs = [j for j in jobs if j[1] not in ws]
    return [j[1:] for j in sorted(jobs, key=lambda j: j[0])], notes, bad

def take_warnings(code, m, others):
    it, w, uh = ITEMS[code], [], UH.get(code)
    if m["flat"]: w.append("possible clipping in the raw take (too loud, may crackle)")
    if m["at_start"]: w.append("onset very close to the start of the recording, may be cut off")
    if m["at_end"]: w.append("ends right at the end of the recording, may be cut off")
    if it["longest"] and m["dur"] > it["longest"]:
        w.append(f"long for a short sound ({m['dur']:.2f} s): " + (f'a vowel may have been added, "{uh}"' if uh else "listen for something extra"))
    elif others and it["kind"] != "hold" and m["dur"] > 1.8 * dsp.median(others) and m["dur"] > .2:
        w.append("much longer than the others" + (f': a vowel may have been added, e.g. "{uh}"' if uh else ""))
    if it["whisper"] and m["voiced"] >= .06:
        w.append(f'a voice buzz of {m["voiced"]:.2f} s: this sound should be only breath' + (f' (not "{uh}")' if uh else ""))
    if it["kind"] == "hold" and m["dur"] < .45: w.append(f"short ({m['dur']:.2f} s): the plan asks to hold it about a second")
    if m["dirt"] > 9: w.append("some noise right before or after it")
    if m["rms"] - m["room"] < 12: w.append("hardly louder than the room noise")
    return w

def score(m, group):
    """Lower is better. Only things that can be measured: clean, complete, and typical of the set."""
    s = 100 * bool(m["flat"]) + 50 * (m["at_start"] or m["at_end"])
    s += 12 * abs(m["dur"] / max(.01, dsp.median([g["dur"] for g in group])) - 1)
    s += .5 * abs(m["rms"] - dsp.median([g["rms"] for g in group]))
    return s + .5 * m["dirt"]

def pick(items):
    for it in items.values():
        ms = [t["m"] for t in it["takes"]]
        for t in it["takes"]:
            t["warnings"] = take_warnings(it["code"], t["m"], [m["dur"] for m in ms if m is not t["m"]]) + t["u"]["notes"]
            t["score"] = score(t["m"], ms) + 25 * any("buzz" in w or "vowel" in w for w in t["warnings"])
        if len(ms) == 3:                                     # one take that sounds unlike the two others
            d = [[mapping.unlike(a["u"], b["u"]) for b in it["takes"]] for a in it["takes"]]
            for i in range(3):
                j, k = [x for x in range(3) if x != i]
                if min(d[i][j], d[i][k]) > 1.0 and d[j][k] < .6 * min(d[i][j], d[i][k]):
                    it["takes"][i]["warnings"].append("sounds different from the other two takes")
                    it["takes"][i]["score"] += 30
        it["best"] = it["chosen"] = min(range(len(ms)), key=lambda i: it["takes"][i]["score"])

def signature(it): return "|".join(t["id"] for t in it["takes"])

def read_marks(path):
    try:
        with open(path, encoding="utf-8") as f: d = json.load(f)
        items = d["items"]
        if not isinstance(items, dict): raise ValueError
        return {c: v for c, v in items.items() if c in ITEMS and isinstance(v, dict)}
    except OSError as e: raise AudioError(f"I cannot open the marks file {path}: {e.strerror}")
    except (ValueError, KeyError, TypeError): raise AudioError(f"{path} is not a marks file from the review page")

def apply_marks(items, marks, notes):
    for c, k in marks.items():
        it = items.get(c)
        if not it:
            if k.get("mark") == "redo": notes.append(f"{c}: marked redo, and there is no recording of it now")
            continue
        if k.get("sig") != signature(it):                    # recorded again, or matched differently, since the marks
            if k.get("mark") or k.get("note"):
                notes.append(f"{c}: its takes have changed since you marked it, so the old mark was set aside; please listen again")
            continue
        ids = [t["id"] for t in it["takes"]]
        if k.get("take") in ids: it["chosen"] = ids.index(k["take"])
        it["mark"] = k.get("mark") if k.get("mark") in ("ok", "redo") else ""
        it["note"] = str(k.get("note") or "")[:500]
        if it["mark"] == "ok": it["unsure"] = ""             # he heard it: that settles the matching

def redo_sheet(codes, items):
    if not codes: return ""
    out = ["RE-RECORDING SHEET", "",
           "Same microphone, distance, gain and room as before. Leave a full 2-second silence between pieces, and about",
           "5 seconds between items. Mistake? Say \"again\" and redo the item. Export as redo-1.wav (WAV, Mono, 48000 Hz,",
           "Signed 24-bit PCM) into the audio inbox. Then add these two lines to fix.txt in the audio inbox:", "",
           "    [redo-1]", "    contains " + " ".join(codes), ""]
    for c in codes:
        it, note = ITEMS[c], (items.get(c) or {}).get("note", "")
        out += [f"{c:<4} {it['title']}", f"     say:  {routine(c)}", f"     how:  {it['how']}"]
        if note: out.append(f"     note: {note}")
        out.append("")
    return "\n".join(out)

def clean(out):
    """Only files this tool makes, so clips from an earlier run cannot linger."""
    for d, rx in ((out, OURS), (os.path.join(out, "takes"), OURS), (os.path.join(out, "pieces"), re.compile(r".+-\d{3}\.wav(\.part)?$"))):
        for n in os.listdir(d) if os.path.isdir(d) else []:
            if rx.fullmatch(n): os.remove(os.path.join(d, n))
    for n in ("fix-suggested.txt", "redo-sheet.txt"):
        if os.path.exists(os.path.join(out, n)): os.remove(os.path.join(out, n))

def write_text(path, text):
    with open(path, "w", encoding="utf-8") as f: f.write(text)

def suggestion(name, res):
    lines = [f"[{key(name)}]"]
    if res.lost: lines.append("# left over, belongs to no item: " + ", ".join(str(u["n"]) for u in res.lost))
    for c in sorted(res.takes, key=ORDER.index):
        ns = [u["n"] for u in res.takes[c]]
        text = f"{ns[0]}-{ns[-1]}" if len(ns) > 1 and ns == list(range(ns[0], ns[-1] + 1)) else ", ".join(map(str, ns))
        lines.append(f"{text} are {c}" + ("     # <- guess: " + res.unsure[c] if c in res.unsure else ""))
    return "\n".join(lines) + "\n"

def run(a):
    out = os.path.abspath(a.out or os.path.join(a.input, "cut"))
    if inside_repo(out): raise AudioError(f"{out} is inside a git repository. Recordings must not go there: it is public. Choose another --out folder.")
    if not os.path.isdir(a.input): raise AudioError(f"There is no folder {a.input}")
    fix_path = a.fix or os.path.join(a.input, "fix.txt")
    fixes = {}
    if a.fix or os.path.exists(fix_path):
        try:
            with open(fix_path, encoding="utf-8") as f: fixes = mapping.parse_fixes(f.read())
        except OSError as e: raise AudioError(f"I cannot open the fix file {fix_path}: {e.strerror}")
        print(f"Using the fix file {fix_path}")
    marks = read_marks(a.marks) if a.marks else {}
    wavs = find_files(a.input, out)
    jobs, notes, bad = plan_files(wavs, fixes)
    unused = [f for f in fixes if not any(fix_for(fixes, os.path.basename(w)) == f for w in wavs)]
    if unused: raise FixError(f'The fix file talks about "{unused[0]}", but no recording has that name')
    if not any(j[1] != "room" for j in jobs) and not bad:
        raise AudioError(f"No recordings found in {a.input}. I look for partA-letter-sounds.wav and so on." +
                         ("\n" + "\n".join(notes) if notes else ""))

    items, files, suggest = {}, [], []
    for path, kind, codes in jobs:
        wav = Wav(path); t0 = time.time()
        if not wav.frames: raise AudioError(f"{wav.name} is empty. {HOW_TO_EXPORT}")
        print(f"{wav.name}: {clock(wav.seconds)} long, {wav.describe()}. Listening ...", flush=True)
        side = wav.pick_channels()
        scan = dsp.Scan(wav)
        info = {"name": wav.name, "kind": kind, "seconds": wav.seconds, "format": wav.describe(), "noise": scan.noise,
                "peak": dsp.adb(scan.peak), "notes": [side] if side else [], "utterances": [], "expected": 0, "trouble": False}
        files.append(info)
        if scan.noise > -50: info["notes"].append(f"{wav.name}: the room noise is high ({scan.noise:.0f} dB)")
        if kind == "room": wav.close(); continue
        fix = fixes.get(fix_for(fixes, wav.name)) or mapping.new_fix()
        utts = scan.utterances(fix["gap"] or a.join_gap)
        for u in utts: u["colour"] = dsp.colour(wav, u["start"], u["dur"])
        listed = [dict(u) for u in utts]
        res = (mapping.match_single(codes[0], utts, fix, wav.name) if kind == "one" else mapping.match(codes, utts, fix, wav.name))
        info["expected"] = sum(TAKES + ITEMS[c]["lead"] for c in codes) if kind == "list" else 0
        info["trouble"] = res.trouble
        info["notes"] += res.notes
        if res.missing: info["notes"].append(f"{wav.name}: nothing found for {', '.join(res.missing)}")
        role = {u["n"]: "left out" for u in res.lost}
        for c, us in res.takes.items():
            for i, u in enumerate(us): role[u["n"]] = f"{c} take {i + 1}" + (" ?" if c in res.unsure else "")
        for u in listed:
            info["utterances"].append({"n": u["n"], "start": u["start"], "dur": u["dur"], "gap": u["gap"], "level": u["level"],
                                       "role": role.get(u["n"], "code or word") + (" (very faint)" if u["tiny"] else "")})
        for c, us in res.takes.items():
            old = items.get(c) if kind == "one" and items.get(c, {}).get("kind") == "one" else None
            it = old or {"code": c, "kind": kind, "takes": [], "unsure": "", "mark": "", "note": ""}
            it["unsure"] = it["unsure"] or res.unsure.get(c, "")
            for u in us:
                z, m = dsp.cut(scan, u)
                it["takes"].append({"id": f"{key(wav.name)}@{round(u['start'] * 1000)}", "u": u, "m": m, "z": array.array("f", z),
                                    "from": wav.name})
            items[c] = it
        if res.trouble:
            suggest.append(suggestion(wav.name, res)); info["scan"] = scan      # its pieces are written below
        else: wav.close()
        print(f"  {len(utts)} utterances, {len(res.takes)} items{', NEEDS A LOOK' if res.trouble else ''} ({time.time() - t0:.0f} s)", flush=True)

    items = {c: items[c] for c in ORDER if c in items}
    pick(items)
    apply_marks(items, marks, notes)
    usual = dsp.TARGET - dsp.median([it["takes"][it["chosen"]]["m"]["rms"] for it in items.values()]) if items else 0.0
    if usual > 30: notes.append("Everything was recorded very quietly and had to be raised a lot; more microphone gain next time.")

    os.makedirs(os.path.join(out, "takes"), exist_ok=True)
    clean(out)
    print("Writing the clips ...", flush=True)
    for c, it in items.items():
        for i, t in enumerate(it["takes"]):
            g, why = dsp.gain_for(t["m"], usual)
            z = dsp.finish(t.pop("z"), g)
            t.update(gain=g, file=f"takes/{c}-{i + 1}.wav", out_rms=t["m"]["rms"] + g, out_peak=dsp.adb(max(map(abs, z))), length=len(z) / dsp.OUT_RATE)
            if why: t["warnings"].append(why)
            write16(os.path.join(out, t["file"]), z, dsp.OUT_RATE)
            if i == it["chosen"] and not it["unsure"]: write16(os.path.join(out, c + ".wav"), z, dsp.OUT_RATE)
        if len(it["takes"]) != TAKES: it["count"] = f"{len(it['takes'])} takes instead of {TAKES}"
    for info in files:                                       # troubled files: every utterance, to find the culprit by ear
        scan = info.pop("scan", None)
        if not scan: continue
        os.makedirs(os.path.join(out, "pieces"), exist_ok=True)
        lift = min(24.0, max(0.0, -3 - info["peak"]))
        for u in info["utterances"]:
            r = scan.wav.rate
            x = scan.wav.read(int((u["start"] - .05) * r), int((u["dur"] + .1) * r))
            u["file"] = f"pieces/{key(info['name'])}-{u['n']:03d}.wav"
            write16(os.path.join(out, u["file"]), [(v - scan.wav.mean) * 10 ** (lift / 20) for v in x], r)
        scan.wav.close()

    redo = [c for c in ORDER if (items.get(c) or marks.get(c) or {}).get("mark") == "redo"]
    rows = []
    for c, it in items.items():
        p, ch = ITEMS[c], it["takes"][it["chosen"]]
        status = "not sure" if it["unsure"] else {"ok": "approved", "redo": "redo"}.get(it["mark"], "not reviewed")
        rows.append({"code": c, "part": p["part"], "title": p["title"], "word": p["word"], "how": p["how"], "status": status,
                     "unsure": it["unsure"], "mark": it["mark"], "note": it["note"], "sig": signature(it),
                     "clip": None if it["unsure"] else c + ".wav", "chosen": it["chosen"] + 1, "suggested": it["best"] + 1,
                     "count": it.get("count", ""), "warnings": ch["warnings"],
                     "takes": [{"id": t["id"], "file": t["file"], "from": t["from"], "utterance": t["u"]["n"], "at": round(t["u"]["start"], 3),
                                "sound_seconds": round(t["m"]["dur"], 3), "clip_seconds": round(t["length"], 3), "peak_db": round(t["out_peak"], 2),
                                "rms_db": round(t["out_rms"], 2), "gain_db": round(t["gain"], 2), "raw_peak_db": round(t["m"]["raw_peak"], 2),
                                "voiced_seconds": round(t["m"]["voiced"], 2), "warnings": t["warnings"]} for t in it["takes"]]})
    wanted = {c for _, _, codes in jobs for c in codes}
    missing = [c for c in ORDER if c in wanted and c not in items]
    trouble = bool(bad or missing or any(r["unsure"] for r in rows))
    report = {"made": time.strftime("%Y-%m-%d %H:%M"), "target_rms_db": dsp.TARGET, "ceiling_db": dsp.CEILING, "needs_attention": trouble,
              "items": rows, "missing": missing, "redo": redo, "files": files, "notes": notes}
    write_text(os.path.join(out, "report.json"), json.dumps(report, indent=1, ensure_ascii=False))
    write_text(os.path.join(out, "report.txt"), report_text(report))
    write_text(os.path.join(out, "review.html"), review_page.build(report))
    if suggest:
        write_text(os.path.join(out, "fix-suggested.txt"), "# My best guess. Listen, correct the wrong lines, and save it as fix.txt in the audio inbox.\n\n" + "\n".join(suggest))
    sheet = redo_sheet(redo, items)
    if sheet: write_text(os.path.join(out, "redo-sheet.txt"), sheet); print("\n" + sheet)

    unsure = [r["code"] for r in rows if r["unsure"]]
    print(f"\n{len(rows)} items cut, {len(rows) - len(unsure)} matched to their code without doubt.")
    if missing: print(f"No clip for: {', '.join(missing)}")
    for n in notes + [n for f in files for n in f["notes"]]: print("- " + n)
    if unsure:
        print(f"NOT SURE about: {', '.join(unsure)}\n  Easiest: open the review page, listen, press OK where the guess is right, and run again with --marks.\n"
              f"  Or correct {os.path.join(out, 'fix-suggested.txt')} and save it as {os.path.join(a.input, 'fix.txt')}")
    print(f"Listen here (double-click): {os.path.join(out, 'review.html')}\nDetails: {os.path.join(out, 'report.txt')}")
    return 2 if trouble else 0

def report_text(r):
    o = [f"Snow Day voice clips, {r['made']}", "", f"{len(r['items'])} items. Loudness target {r['target_rms_db']:.0f} dB, peaks never above {r['ceiling_db']:.0f} dB.",
         "This checks what can be measured. Only ears can tell whether a sound is the RIGHT sound.", ""]
    if r["missing"]: o += ["No clip for: " + ", ".join(r["missing"]), ""]
    if r["redo"]: o += ["Marked for re-recording: " + ", ".join(r["redo"]), ""]
    if r["notes"]: o += ["- " + n for n in r["notes"]] + [""]
    for f in r["files"]:
        o.append(f"FILE {f['name']}: {clock(f['seconds'])} long, {f['format']}, room noise {f['noise']:.0f} dB, loudest peak {f['peak']:.0f} dB")
        if f["kind"] != "room":
            o.append(f"  found {len(f['utterances'])} utterances" + (f", the plan has {f['expected']}" if f["expected"] else "") +
                     ("   <<< DOES NOT FIT, see below" if f["trouble"] else ""))
        o += ["  - " + n for n in f["notes"]] + [""]
    o += ["CLIPS (seconds of sound, peak dB, loudness dB, gain dB)", ""]
    for i in r["items"]:
        t = i["takes"][i["chosen"] - 1]
        o.append(f"{i['code']:<4}{i['title']:<38} take {i['chosen']} of {len(i['takes'])}  {t['sound_seconds']:5.2f} s  peak {t['peak_db']:6.1f}  "
                 f"loudness {t['rms_db']:6.1f}  gain {t['gain_db']:+5.1f}  {i['status']}")
        for w in ([f"NOT SURE: {i['unsure']}"] if i["unsure"] else []) + ([i["count"]] if i["count"] else []) + i["warnings"]: o.append("      ! " + w)
        if i["note"]: o.append("      note: " + i["note"])
    for f in r["files"]:
        if not f["utterances"]: continue
        o += ["", f"EVERY UTTERANCE IN {f['name']}  (number, start, length, pause before, level, what I think it is)", ""]
        o += [f"{u['n']:>4}  {clock(u['start']):>7}  {u['dur']:5.2f} s  {u['gap']:5.2f} s  {u['level']:6.1f} dB  {u['role']}" for u in f["utterances"]]
    return "\n".join(o) + "\n"

def run_check(a):
    path = a.check
    if not path:                                             # no name given: the newest recording in the inbox
        w = find_files(a.input, a.out or os.path.join(a.input, "cut")) if os.path.isdir(a.input) else []
        if not w: raise AudioError(f"No WAV found in {a.input}")
        path = max(w, key=os.path.getmtime)
    if not os.path.isfile(path): raise AudioError(f"There is no file {path}")
    if path.lower().endswith(OTHER_AUDIO): raise AudioError(f"{os.path.basename(path)} is not WAV. {HOW_TO_EXPORT}")
    wav = Wav(path)
    if wav.seconds < 1: raise AudioError(f"{wav.name} is less than a second long. Record about ten seconds.")
    side = wav.pick_channels(); scan = dsp.Scan(wav); utts = scan.utterances()
    print(f"Checking {wav.name} ({wav.seconds:.0f} s)\n")
    found = check.judge(wav, scan, utts)
    if side: found.append(("warn", side[0].upper() + side[1:] + "."))
    for k, t in found: print({"ok": "  good   ", "warn": "  hmm    ", "bad": "  FIX    "}[k] + t)
    kinds = [k for k, _ in found]
    print("\n" + ("Not ready yet: sort out the FIX lines, then test again." if "bad" in kinds else
                  "Good to go. The 'hmm' lines are worth a look but need not stop you." if "warn" in kinds else "All good. Record away!"))
    wav.close()
    return 2 if "bad" in kinds else 0

def main(argv=None):
    p = argparse.ArgumentParser(description="Cut the voice recordings into clips.", epilog="See tools/audio/README.md")
    p.add_argument("--input", default=INBOX, help="folder with the recordings (default: the audio inbox)")
    p.add_argument("--out", help="where the clips go (default: 'cut' inside the input folder)")
    p.add_argument("--fix", help="fix file (default: fix.txt in the input folder, when there is one)")
    p.add_argument("--marks", help="marks.json saved from the review page")
    p.add_argument("--check", nargs="?", const="", metavar="WAV", help="only judge the set-up from a short test recording")
    p.add_argument("--join-gap", type=float, default=dsp.JOIN, help="sounds closer together than this many seconds are one utterance")
    a = p.parse_args(argv)
    try: return run_check(a) if a.check is not None else run(a)
    except (AudioError, FixError) as e:
        print(f"STOPPED: {e}", file=sys.stderr); return 1

if __name__ == "__main__": sys.exit(main())
