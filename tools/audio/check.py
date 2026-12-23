"""--check: is the set-up good, before he records everything? Reads ten seconds, writes nothing."""
import math
from math import sumprod
from dsp import adb, db, median, pct

def hum(wav, scan):
    """Mains hum in the quietest second: 50 or 60 Hz and overtones, against the notes next to them."""
    r = wav.rate; k = max(1, r // 4000); sr = r / k
    steps = round(1 / scan.step)
    if scan.n < steps: return None
    acc = [0.0]
    for v in scan.full: acc.append(acc[-1] + v)
    at = min(range(0, scan.n - steps + 1, 10), key=lambda i: acc[i + steps] - acc[i])
    x = wav.read(at * scan.hop, r); x = [sum(x[i:i + k]) / k - wav.mean for i in range(0, len(x) - k + 1, k)]
    n = len(x); win = [.5 - .5 * math.cos(2 * math.pi * i / n) for i in range(n)]
    x = [a * b for a, b in zip(x, win)]
    def tone(f):
        c = sumprod(x, [math.cos(2 * math.pi * f * i / sr) for i in range(n)])
        s = sumprod(x, [math.sin(2 * math.pi * f * i / sr) for i in range(n)])
        return db((c * c + s * s) * 8 / n / n)               # power of a sine of that size
    found = []
    for base in (50, 60):
        peaks = [(tone(base * h), max(tone(base * h - 6.5), tone(base * h + 6.5))) for h in (1, 2, 3)]
        strong = [p for p, beside in peaks if p > beside + 12 and p > -75]
        if strong: found.append((max(strong), base))
    return max(found) if found else None

def echo(scan, utts):
    """Seconds for a sound to die away by 60 dB, from the sharpest ending found. A guess: voices do not stop dead."""
    p, best = scan.bands[0]["db"], None
    for u in utts:
        floor = scan.at_floor(u["b"] - 1)
        end = min(scan.n, u["b"] + 60)
        last = max((i for i in range(u["a"], u["b"]) if p[i] > u["level"] - 8), default=None)
        drop = min(25, u["level"] - 8 - floor - 6)
        if last is None or drop < 12: continue
        done = next((i for i in range(last, end) if p[i] < u["level"] - 8 - drop), None)
        if done is not None:
            t = max(0, done - last - 5) * scan.step * 60 / drop          # 5 steps: the measuring window itself
            best = t if best is None else min(best, t)
    return best

def judge(wav, scan, utts):
    """List of (ok, warn or bad; text)."""
    out = []
    say = lambda k, t: out.append((k, t))
    good = wav.rate == 48000 and wav.bits >= 24 and wav.channels == 1
    if good: say("ok", f"Format is right: {wav.describe()}.")
    elif wav.rate in (44100, 48000):
        say("warn", f"Format is {wav.describe()}. It will work, but the plan asks for 48000 Hz, 24-bit, mono.")
    else: say("bad", f"Format is {wav.describe()}. Set the Audacity project rate to 48000 Hz and export again.")
    if wav.seconds < 5: say("warn", f"Only {wav.seconds:.0f} seconds long. Ten seconds with 5 of silence tells more.")
    noise = scan.noise
    if scan.zero > .15 * scan.n or noise < -88:
        say("bad", "The silence is completely empty. That usually means noise suppression or a noise gate is ON; it eats "
                   "quiet sounds like h, f and th. Turn every microphone enhancement off.")
    elif noise > -50: say("bad", f"The room is too loud: background at {noise:.0f} dB, it should be below -50 (below -60 is great). "
                                 "Fans, heating, computer, open window?")
    elif noise > -56: say("warn", f"Background noise is at {noise:.0f} dB. Usable; quieter is better for h, f and th.")
    else: say("ok", f"The room is quiet: background at {noise:.0f} dB.")
    peak = adb(scan.peak)
    if scan.clipped >= 3 or peak > -.2:
        say("bad", "The sound is distorting (it hit the very top). Turn the microphone gain down and test again.")
    elif not utts: say("bad", "I hear nobody speaking. Is the right microphone chosen, and not muted?")
    elif peak > -5: say("warn", f"A bit too loud: peaks at {peak:.0f} dB. Turn the gain down a little; aim for -12 to -6.")
    elif peak < -24: say("bad", f"Much too quiet: peaks at {peak:.0f} dB. Turn the gain up; aim for -12 to -6.")
    elif peak < -13.5: say("warn", f"A little quiet: peaks at {peak:.0f} dB. Turn the gain up a bit; aim for -12 to -6.")
    else: say("ok", f"Loudness is right: peaks at {peak:.0f} dB.")
    if utts:
        soft = min(u["level"] for u in utts if not u["tiny"]) - noise if any(not u["tiny"] for u in utts) else 0
        if soft < 15: say("warn", f"The softest sound is only {soft:.0f} dB above the room noise. Come a little closer or quieten the room.")
    if abs(wav.mean) > .01: say("warn", "The recording sits off centre (DC offset). It gets repaired here; nothing to do.")
    h = hum(wav, scan)
    if h and h[0] > -58: say("bad", f"There is a {h[1]} Hz mains hum ({h[0]:.0f} dB). Try another USB port or socket, and move the cable away from chargers.")
    elif h: say("warn", f"A faint {h[1]} Hz mains hum ({h[0]:.0f} dB). Worth a quick try with another socket or cable.")
    else: say("ok", "No mains hum.")
    e = echo(scan, utts)
    if e is None: say("warn", 'I could not judge the echo. Say a sharp "BAT!" and then stay silent.')
    elif e > .6: say("warn", f"The room may echo (a sound takes about {e:.1f} s to die away; only a guess). Softer room, or closer to the microphone.")
    else: say("ok", "No clear echo (a guess, from how fast sounds die away).")
    return out
