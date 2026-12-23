"""Reading and writing WAV with the standard library only (Python's own wave module cannot read float files)."""
import array, math, os, struct, sys

class AudioError(Exception):
    """A problem the person can fix; the message is written for them."""

HOW_TO_EXPORT = ("Please export as WAV: in Audacity choose File, Export Audio, format WAV, Mono, 48000 Hz, "
                 "encoding Signed 24-bit PCM.")

class Wav:
    """One WAV file, read in pieces. Samples come back as a list of floats, -1..1, mixed down to mono."""
    def __init__(self, path):
        self.path, self.name = path, os.path.basename(path)
        self.size = os.path.getsize(path)
        fmt = data = None
        with open(path, "rb") as f:
            head = f.read(12)
            if len(head) < 12 or head[:4] not in (b"RIFF", b"RF64") or head[8:12] != b"WAVE":
                raise AudioError(f"{self.name} is not a real WAV file. {HOW_TO_EXPORT}")
            big = None
            while True:
                h = f.read(8)
                if len(h) < 8: break
                cid, n = h[:4], struct.unpack("<I", h[4:])[0]
                at = f.tell()
                if cid == b"ds64": big = struct.unpack("<QQ", f.read(16))[1]
                elif cid == b"fmt ": fmt = f.read(min(n, 64))
                elif cid == b"data":
                    if n == 0xFFFFFFFF and big: n = big
                    # A recorder that crashed leaves 0 or a silly length: use what is really there.
                    data = (at, min(n, self.size - at) if n else self.size - at)
                    if fmt: break
                    n = data[1]
                f.seek(at + n + (n & 1))
        if not fmt or len(fmt) < 16 or not data:
            raise AudioError(f"{self.name} is damaged (parts of the file are missing). {HOW_TO_EXPORT}")
        tag, self.channels, self.rate, _, self.block, self.bits = struct.unpack("<HHIIHH", fmt[:16])
        if tag == 0xFFFE and len(fmt) >= 26: tag = struct.unpack("<H", fmt[24:26])[0]
        self.float = tag == 3
        ok = (tag == 1 and self.bits in (16, 24, 32)) or (tag == 3 and self.bits == 32)
        if not ok or not self.channels or not self.rate or self.block != self.channels * self.bits // 8:
            raise AudioError(f"{self.name} uses a kind of WAV I cannot read (type {tag}, {self.bits}-bit). {HOW_TO_EXPORT}")
        self.at, self.frames = data[0], data[1] // self.block
        self.seconds = self.frames / self.rate
        self.use = None                      # which channels to mix; None = all
        self.mean = 0.0                      # the recording's DC offset, filled in by the scan
        self._f = open(path, "rb")

    def close(self): self._f.close()

    def describe(self):
        ch = {1: "mono", 2: "stereo"}.get(self.channels, f"{self.channels} channels")
        return f"{self.rate} Hz, {self.bits}-bit{' float' if self.float else ''}, {ch}"

    def channel_lists(self, start, n):
        start = max(0, start); n = max(0, min(n, self.frames - start))
        self._f.seek(self.at + start * self.block)
        raw = self._f.read(n * self.block)
        raw = raw[:len(raw) // self.block * self.block]
        if self.float: a, k = array.array("f"), 1.0
        elif self.bits == 16: a, k = array.array("h"), 1 / 32768
        else: a, k = array.array("i"), 1 / 2147483648
        if self.bits == 24:                  # widen to 32 bits by moving each byte column, no loop
            wide = bytearray(len(raw) // 3 * 4)
            for b in range(3): wide[b + 1::4] = raw[b::3]
            raw = bytes(wide)
        a.frombytes(raw)
        if sys.byteorder == "big": a.byteswap()
        c = self.channels
        if self.float: return [[v if math.isfinite(v) else 0.0 for v in a[i::c]] for i in range(c)]
        return [[v * k for v in a[i::c]] for i in range(c)]

    def read(self, start, n):
        """n samples from start; anything outside the file is silence at the file's own zero line."""
        lead = max(0, -start)
        chans = self.channel_lists(max(0, start), max(0, n - lead))
        if self.use: chans = [chans[i] for i in self.use]
        x = chans[0] if len(chans) == 1 else [sum(v) / len(chans) for v in zip(*chans)]
        if lead: x = [self.mean] * min(lead, n) + x
        if len(x) < n: x = x + [self.mean] * (n - len(x))
        return x

    def pick_channels(self):
        """A mono microphone often fills only one side of a stereo file: then use that side, or half the level is lost."""
        if self.channels < 2: return ""
        power = [0.0] * self.channels
        for at in range(0, self.frames, self.rate * 10):          # three seconds out of every ten is plenty
            for i, ch in enumerate(self.channel_lists(at, self.rate * 3)):
                m = sum(ch) / max(1, len(ch)); power[i] += max(0.0, math.sumprod(ch, ch) - m * m * len(ch))
        top = max(power)
        live = [i for i, p in enumerate(power) if p > top / 300]
        if len(live) == self.channels: return ""
        self.use = live
        return "only one side of the stereo recording has sound, so only that side is used"

def write16(path, samples, rate):
    """Mono 16-bit WAV. Samples are floats, -1..1."""
    a = array.array("h", [max(-32768, min(32767, round(v * 32767))) for v in samples])
    if sys.byteorder == "big": a.byteswap()
    b = a.tobytes()
    tmp = path + ".part"
    with open(tmp, "wb") as f:
        f.write(b"RIFF" + struct.pack("<I", 36 + len(b)) + b"WAVEfmt " +
                struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16) + b"data" + struct.pack("<I", len(b)) + b)
    os.replace(tmp, path)
