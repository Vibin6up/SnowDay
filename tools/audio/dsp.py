"""Sound maths by hand (no numpy on the build PC): find utterances, measure them, resample, level."""
import functools, math
from math import sumprod

HOP = 0.005            # seconds per measuring step
JOIN = 0.45            # pieces closer together than this are one utterance ("A ... thirteen", "k-s")
PAD, FADE = 0.050, 0.008
OUT_RATE = 44100
TARGET, CEILING = -20.0, -1.0      # dBFS: loudness of the sounding part, and the highest peak allowed
SHORT_BOOST, LONG_BOOST = 6.0, 18.0   # most a clip may be raised above the session's normal gain
HISS_LIMIT = -40.0     # room noise is never raised above this

def db(power): return 10 * math.log10(power) if power > 1e-14 else -140.0
def adb(amp): return 20 * math.log10(amp) if amp > 1e-7 else -140.0
def median(v):
    v = sorted(v); n = len(v)
    return 0.0 if not n else v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2
def pct(v, p):
    v = sorted(v); return v[min(len(v) - 1, int(p * len(v)))] if v else 0.0

def highpass(x, rate, fc=70.0, state=None):
    """Second-order Butterworth high-pass: takes out rumble and DC, leaves speech alone."""
    w = 2 * math.pi * fc / rate
    al, c = math.sin(w) / math.sqrt(2), math.cos(w)
    a0 = 1 + al
    b0, a1, a2 = (1 + c) / 2 / a0, -2 * c / a0, (1 - al) / a0
    z1, z2 = state or (0.0, 0.0)
    out = []; put = out.append
    b1 = -2 * b0
    for v in x:
        y = b0 * v + z1
        z1 = b1 * v - a1 * y + z2
        z2 = b0 * v - a2 * y
        put(y)
    return out, (z1, z2)

# ---------------------------------------------------------------- finding the utterances

class Scan:
    """Loudness of a whole recording in 5 ms steps, in two bands: everything, and the hissy top (soft f, th, h, s
    stand out there long before they do in the full band)."""
    def __init__(self, wav, progress=None):
        self.wav, self.hop = wav, max(1, round(wav.rate * HOP))
        self.step = self.hop / wav.rate
        r, hop = wav.rate, self.hop
        full, top = [], []
        self.peak = 0.0; self.clipped = 0; self.zero = 0
        probe = wav.read(0, r * 5)
        wav.mean = sum(probe) / max(1, min(len(probe), wav.frames or 1))
        total, state, last, at = 0.0, None, 0.0, 0
        size = hop * 2000                    # ten seconds at a time keeps memory small
        while at < wav.frames:
            n = min(size, wav.frames - at)
            x = wav.read(at, n)
            total += sum(x)
            hi, lo = max(x), min(x)
            self.peak = max(self.peak, hi, -lo)
            if hi >= 0.9995 or lo <= -0.9995: self.clipped += sum(1 for v in x if v >= 0.9995 or v <= -0.9995)
            m = wav.mean
            y, state = highpass([v - m for v in x], r, state=state)
            d = [b - a for a, b in zip([last] + y, y)]
            last = y[-1]
            for i in range(0, n, hop):
                s = y[i:i + hop]; k = len(s)
                p = sumprod(s, s) / k
                full.append(p)
                t = d[i:i + hop]; top.append(sumprod(t, t) / k)
                if p < 1e-13: self.zero += 1
            at += n
            if progress: progress(at / wav.frames)
        wav.mean = total / max(1, wav.frames)
        self.full, self.top, self.n = full, top, len(full)
        self.bands = [self._band(full), self._band(top)]
        self.floor_db = self.bands[0]["floor"]        # one value per second of recording
        self.noise = median(self.floor_db)

    @staticmethod
    def _smooth(p, k):
        """Centred moving average, k steps."""
        acc, run = [0.0], 0.0
        for v in p: run += v; acc.append(run)
        n, h = len(p), k // 2
        return [(acc[min(n, i + k - h)] - acc[max(0, i - h)]) / (min(n, i + k - h) - max(0, i - h)) for i in range(n)]

    def _band(self, p):
        """The room's own noise, measured where nobody speaks, second by second: a heater that starts half-way must
        not turn into speech. Thresholds follow how much that noise wobbles."""
        s25 = [max(db(v), -96.0) for v in self._smooth(p, 5)]
        sec = max(1, round(1 / self.step)); half = 6 * sec
        whole10, whole30 = pct(s25, .10), pct(s25, .30)
        floor, wob = [], []
        for c in range(0, max(1, self.n), sec):
            w = sorted(s25[max(0, c - half):c + half + sec:2])
            if not w: break
            lo, mid = w[int(.05 * len(w))], w[int(.30 * len(w))]
            mid = min(mid, max(whole10, lo) + 12, whole30 + 15)
            floor.append(mid); wob.append(min(6.0, max(0.0, mid - lo)))
        return {"db": s25, "fast": [max(db(v), -96.0) for v in p], "floor": floor, "wob": wob, "sec": sec}

    def at_floor(self, i, band=0):
        f = self.bands[band]["floor"]
        return f[min(len(f) - 1, i // self.bands[band]["sec"])] if f else -96.0

    def pieces(self):
        """Runs of sound: a run needs one clearly loud moment (enter), and then reaches out both ways for as long as
        anything at all is above the room (stay). That is what keeps quiet starts and slow fades."""
        n = self.n
        stay, enter = bytearray(n), bytearray(n)
        for b in self.bands:
            sec, s, fast = b["sec"], b["db"], b["fast"]
            for j, (f, w) in enumerate(zip(b["floor"], b["wob"])):
                lo, hi, burst = f + max(3.0, 1.1 * w), f + max(8.0, 2.2 * w), f + max(14.0, 3.5 * w)
                for i in range(j * sec, min(n, (j + 1) * sec)):
                    v = s[i]
                    if v > lo:
                        stay[i] = 1
                        if v > hi or fast[i] > burst: enter[i] = 1
        runs, i = [], 0
        while True:
            i = stay.find(1, i)
            if i < 0: break
            e = stay.find(0, i); e = n if e < 0 else e
            runs.append([i, e, enter.find(1, i, e) >= 0]); i = e
        # A soft start flickers around the threshold: a faint run that nearly touches a real one belongs to it.
        near, least = round(.06 / self.step), round(.02 / self.step)
        changed = True
        while changed:
            changed, out = False, []
            for r in runs:
                if out and r[0] - out[-1][1] <= near and (out[-1][2] or r[2]) and \
                        (out[-1][2] and r[2] or min(r[1] - r[0], out[-1][1] - out[-1][0]) >= least):
                    out[-1] = [out[-1][0], r[1], True]; changed = True
                else: out.append(r)
            runs = out
        return [(a, b) for a, b, real in runs if real]

    def loud(self, a, b):
        """Loudest 25 ms inside a run, dBFS."""
        return max(self.bands[0]["db"][a:b], default=-96.0)

    def utterances(self, join=JOIN):
        gap = join / self.step
        groups = []
        for p in self.pieces():
            if groups and p[0] - groups[-1][-1][1] < gap: groups[-1].append(p)
            else: groups.append([p])
        out = []
        for g in groups:
            notes, top = [], max(self.loud(*p) for p in g)
            # A breath just before the sound is not the sound. Only a much weaker piece with a real pause after it goes.
            while len(g) > 1 and self.loud(*g[0]) < top - 18 and (g[1][0] - g[0][1]) * self.step >= .10:
                g = g[1:]; notes.append("a soft noise just before it (a breath?) was left out")
            # After the sound be much more careful: the t of "bat" is a faint tick after a pause.
            while len(g) > 1 and self.loud(*g[-1]) < top - 18 and (g[-1][0] - g[-2][1]) * self.step >= .25:
                g = g[:-1]; notes.append("a soft noise just after it was left out")
            a, b = g[0][0], g[-1][1]
            out.append({"a": a, "b": b, "start": a * self.step, "end": min(b * self.step, self.wav.seconds),
                        "level": top, "notes": notes, "pieces": len(g)})
        typical = median([u["level"] for u in out])
        for i, u in enumerate(out):
            u["n"], u["dur"] = i + 1, u["end"] - u["start"]
            u["gap"] = u["start"] - (out[i - 1]["end"] if i else 0.0)
            # Lip smacks: over in an instant AND far below everything else. A spoken p or t is short but not that faint.
            u["tiny"] = u["dur"] < .075 and u["level"] < typical - 28
        return out

    def excess(self, a, b):
        """How far the steps a..b sit above the room noise, dB (0 = as quiet as the room)."""
        a, b = max(0, a), min(self.n, b)
        if b - a < 4: return 0.0
        return max(0.0, db(sum(self.full[a:b]) / (b - a)) - self.at_floor(a))

# ---------------------------------------------------------------- fingerprints, to tell whether two takes are alike

@functools.lru_cache(None)
def _tables(rate, n=256):
    win = [.5 - .5 * math.cos(2 * math.pi * i / n) for i in range(n)]
    bands, top = [], min(12000, rate * .45)
    edges = [150 * (top / 150) ** (i / 11) for i in range(12)]
    for lo, hi in zip(edges, edges[1:]):
        fs = [lo + (hi - lo) * (k + .5) / 4 for k in range(4)]
        bands.append([([w * math.cos(2 * math.pi * f * i / rate) for i, w in enumerate(win)],
                       [w * math.sin(2 * math.pi * f * i / rate) for i, w in enumerate(win)]) for f in fs])
    return bands

def colour(wav, start, dur):
    """Average tone colour of an utterance: eleven bands, dB, with the overall level taken out."""
    bands, p = _tables(wav.rate), [1e-12] * 11
    for k in range(16):
        x = wav.read(int((start + dur * (k + .5) / 16) * wav.rate) - 128, 256)
        m = sum(x) / 256; x = [v - m for v in x]
        for i, b in enumerate(bands):
            for c, s in b: p[i] += sumprod(x, c) ** 2 + sumprod(x, s) ** 2
    v = [max(db(q), db(max(p)) - 45) for q in p]
    m = sum(v) / len(v)
    return [q - m for q in v]

def unlike(a, b):
    """0 = the same sound twice, about 1 = different, 3 = nothing in common."""
    d = sum(abs(p - q) for p, q in zip(a["colour"], b["colour"])) / 11 / 7
    d += .7 * max(0.0, abs(math.log2(max(a["dur"], .02) / max(b["dur"], .02))) - .25)
    d += max(0.0, abs(a["level"] - b["level"]) - 3) / 14
    return min(3.0, d)

# ---------------------------------------------------------------- measuring and cutting one take

def active_level(y, rate):
    """RMS over the sounding part only (10 ms blocks within 15 dB of the loudest), and how long that part is."""
    k = max(1, rate // 100)
    p = [sumprod(s, s) / len(s) for s in (y[i:i + k] for i in range(0, len(y), k)) if len(s) == k] or [1e-14]
    keep = [v for v in p if v > max(p) / 31.6]
    return db(sum(keep) / max(1, len(keep))), len(keep) * .01

def voiced_seconds(y, rate, lead):
    """How long a voice buzzes (70-350 Hz pitch). `lead` samples at the front are room noise, used as the yardstick."""
    k = max(1, rate // 4000); r = rate / k
    x = [sum(y[i:i + k]) / k for i in range(0, len(y) - k + 1, k)]
    q = x[:max(8, int(lead / k * .8))]
    room = sumprod(q, q) / len(q)
    w, hop, lags = int(.04 * r), int(.01 * r), range(int(r / 350), int(r / 70) + 1)
    frames = [(i, sumprod(x[i:i + w], x[i:i + w]) / w) for i in range(0, len(x) - w - lags[-1], hop)]
    top, n = max((p for _, p in frames), default=0.0), 0
    for i, p in frames:
        if p < room * 8 or p < top / 200 or p < 1e-9: continue
        a = x[i:i + w]
        for lag in lags:
            b = x[i + lag:i + lag + w]; e = sumprod(b, b)
            if e > 0 and sumprod(a, b) > .6 * math.sqrt(p * w * e): n += 1; break
    return n * .01

def flat_tops(x):
    """Samples stuck at the top or bottom: the sign of clipping."""
    top = max(max(x), -min(x))
    if top < .5: return 0
    lim, run, n, prev = top * .9985, 0, 0, 0
    for v in x:
        s = 1 if v >= lim else -1 if v <= -lim else 0
        run = run + 1 if s and s == prev else (1 if s else 0)
        prev = s
        if run == 4: n += 4
        elif run > 4: n += 1
    return n

@functools.lru_cache(None)
def _kernel(rate, taps=48):
    g = math.gcd(rate, OUT_RATE); up, down = OUT_RATE // g, rate // g
    fc = .5 * min(1.0, OUT_RATE / rate) * .94
    half, rows = taps // 2, []
    def bessel(z):
        s = t = 1.0
        for k in range(1, 25): t *= (z / 2 / k) ** 2; s += t
        return s
    b0 = bessel(8.0)
    for ph in range(up):
        row = []
        for i in range(taps):
            t = i - half + 1 - ph / up
            u = t / half
            w = bessel(8.0 * math.sqrt(1 - u * u)) / b0 if abs(u) < 1 else 0.0
            row.append(w * (2 * fc if abs(t) < 1e-12 else math.sin(2 * math.pi * fc * t) / (math.pi * t)))
        s = sum(row); rows.append([v / s for v in row])
    return up, down, rows

def resample(x, rate):
    if rate == OUT_RATE: return x
    up, down, rows = _kernel(rate); taps = len(rows[0]); half = taps // 2
    pad = [0.0] * half; x = pad + x + pad + [0.0] * 2
    out = []
    for n in range((len(x) - taps - 1) * up // down):
        q, ph = divmod(n * down, up)
        s = x[q + 1:q + 1 + taps]
        if len(s) < taps: break
        out.append(sumprod(rows[ph], s))
    return out

def cut(scan, u):
    """One utterance -> clean samples at 44.1 kHz with 50 ms pads (no gain or fades yet), and its measurements."""
    wav, r = scan.wav, scan.wav.rate
    ctx = round(.3 * r)                                  # run-in for the filter, thrown away again
    a, b = u["a"] * scan.hop, min(u["b"] * scan.hop, wav.frames)
    x = wav.read(a - ctx, b - a + 2 * ctx)
    flat = flat_tops(x[ctx:len(x) - ctx] or [0.0])
    y, _ = highpass([v - wav.mean for v in x], r)
    pad = round(PAD * r)
    lead = y[ctx - pad:ctx]
    core = y[ctx:len(y) - ctx]
    voiced = voiced_seconds(y[ctx - pad:len(y) - ctx + pad], r, len(lead))
    p = round(PAD * OUT_RATE)
    z = resample(y, r)
    i = round(ctx * OUT_RATE / r) - p
    z = z[i:i + round((b - a) * OUT_RATE / r) + 2 * p]
    rms, active = active_level(z[p:len(z) - p] or [0.0], OUT_RATE)
    s250, s60 = round(.25 / scan.step), round(.06 / scan.step)
    m = {"dur": (b - a) / r, "rms": rms, "active": active, "peak": adb(max(max(z), -min(z))), "flat": flat, "voiced": voiced,
         "raw_peak": adb(max(map(abs, x[ctx:len(x) - ctx] or [0.0]))), "room": scan.at_floor(u["a"]),
         "dirt": max(scan.excess(u["a"] - s250, u["a"] - s60), scan.excess(u["b"] + s60, u["b"] + s250)),
         "at_start": a < pad, "at_end": wav.frames - b < pad}
    return z, m

def gain_for(m, usual):
    """Gain in dB towards the target, and why it stopped short if it did."""
    want, why = TARGET - m["rms"], ""
    g = want
    cap = usual + (SHORT_BOOST if m["active"] < .15 else LONG_BOOST)
    for limit, text in ((cap, "left a little quieter than the others (boost cap): more could sound harsh"),
                        (HISS_LIMIT - m["room"], "left a little quieter than the others (boost cap): more would bring up the room noise"),
                        (CEILING - .05 - m["peak"], "held back so its loudest moment does not distort")):
        if g > limit: g, why = limit, text
    return g, why if want - g > .5 else ""

def finish(z, gain):
    k, n = 10 ** (gain / 20), round(FADE * OUT_RATE)
    z = [v * k for v in z]
    n = min(n, len(z) // 2)
    for i in range(n):
        f = .5 - .5 * math.cos(math.pi * i / n)
        z[i] *= f; z[-1 - i] *= f
    return z
