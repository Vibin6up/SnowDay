"""Which utterance is which item. Certain only when the counts fit the plan; otherwise a best guess, marked as a guess."""
import bisect, functools, re
from dsp import median, unlike
from plan import ITEMS, TAKES, parse_codes, per_item

# ---------------------------------------------------------------- the fix file

class FixError(Exception): pass
VERBS = ("drop", "keep", "join", "contains", "skip", "accept", "gap", "utterance", "utterances")

def key(text):
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\.wav$", "", text.strip().lower()))

def numbers(text):
    out = []
    text = re.sub(r"\s*(?:-|\bto\b)\s*", "-", re.sub(r"\band\b", ",", text))
    for t in re.findall(r"[^\s,]+", text):
        m = re.fullmatch(r"(\d+)(?:-(\d+))?", t)
        if not m or int(m[2] or m[1]) < int(m[1]): raise ValueError(f'"{t}" is not an utterance number')
        out += range(int(m[1]), int(m[2] or m[1]) + 1)
    if not out: raise ValueError("no utterance number on this line")
    return out

def parse_fixes(text):
    """Plain text -> {file key: instructions}. See tools/audio/README.md for the words it knows."""
    fixes, cur = {}, None
    for no, raw in enumerate(text.lstrip("\ufeff").splitlines(), 1):
        line = raw.split("#")[0].strip()
        if not line: continue
        head = re.fullmatch(r"\[(.+)\]|file:?\s+(.+?)\s*:?", line, re.I) or re.match(r"([\w .()-]+?)\s*:\s*", line)
        try:
            if head:
                cur = key(next(g for g in head.groups() if g))
                line = line[head.end():].strip()
                fixes.setdefault(cur, new_fix())
                if not line: continue
            if cur is None: raise ValueError('say which file first, for example "[partA]"')
            f, low = fixes[cur], line.lower()
            verb, _, rest = low.partition(" ")
            rest = re.sub(r"^(utterances?|items?|only)\s+", "", rest)
            pin = re.fullmatch(r"(?:utterances?\s+)?([\d\s,\-]+|[\d\s,\-]*(?:and|to)[\d\s,\-]*)\s*(?:is|are|=)\s*(?:items?\s+)?([a-d]\d+)", low)
            if pin: f["pins"][parse_codes(pin[2])[0]] = numbers(pin[1])
            elif verb == "drop": f["drop"] |= set(numbers(rest))
            elif verb == "keep": f["keep"] |= set(numbers(rest))
            elif verb == "join": f["join"].append(numbers(rest))
            elif verb == "contains": f["contains"] = (f["contains"] or []) + parse_codes(rest)
            elif verb == "skip": f["skip"] |= set(parse_codes(rest))
            elif low == "accept": f["accept"] = True
            elif verb == "gap": f["gap"] = max(.12, min(1.5, float(rest)))
            else: raise ValueError("I do not know this instruction")
        except ValueError as e:
            raise FixError(f'Fix file, line {no}: "{raw.strip()}": {e}')
    return fixes

def new_fix():
    return {"drop": set(), "keep": set(), "join": [], "pins": {}, "contains": None, "skip": set(), "accept": False, "gap": None}

# ---------------------------------------------------------------- guessing, when the count is off

def guess(codes, utts):
    """Cheapest story that explains the recording: extra noises, missing or extra takes, 'again' and a fresh start,
    items left out. Works on how alike neighbouring utterances sound. Returns (cost, {code: takes}, dropped)."""
    n, k = len(utts), len(codes)
    dist = functools.lru_cache(None)(lambda i, j: unlike(utts[i], utts[j]))
    mid = median([u["gap"] for u in utts[1:]])
    big = [i > 0 and u["gap"] > max(1.5 * mid, mid + .8) for i, u in enumerate(utts)]
    spaced = sum(big) >= .5 * max(1, k - 1) and k > 1       # does he leave longer pauses between items?

    @functools.lru_cache(None)
    def alike(t):
        ds = [dist(a, b) for i, a in enumerate(t) for b in t[i + 1:]]
        return sum(ds) / len(ds) if ds else .5
    def shape(idx, lead):
        """idx = the utterances of one clean go at an item, in order."""
        takes = idx[lead:]
        c = alike(takes) * 1.5
        if lead: c += .8 * max(0.0, 1.0 - dist(idx[lead - 1], takes[0]))
        return c
    def options(lead, j):
        full = lead + TAKES
        for ld, lc in ((lead, 0), (lead - 1, 2.0), (lead + 1, 2.0)):
            if ld < 0: continue
            for t, tc in ((3, 0), (2, 2.0), (4, 2.0), (5, 3.5), (1, 4.0)):
                if j + ld + t <= n:
                    idx = tuple(range(j, j + ld + t)); yield ld + t, lc + tc + shape(idx, ld), idx[ld:], ()
        if j + full + 1 <= n:                               # one stray noise somewhere inside
            for d in range(j, j + full):
                idx = tuple(i for i in range(j, j + full + 1) if i != d)
                yield full + 1, 1.5 + shape(idx, lead), idx[lead:], (d,)
        for said in range(1, full + 1):                     # a false start, "again", and the whole item once more
            for again, ac in ((1, 2.0), (0, 2.6)):
                for ld, lc in ((lead, 0), (lead - 1, .8)):
                    s = j + said + again
                    if ld < 0 or s + ld + TAKES > n: continue
                    idx = tuple(range(s, s + ld + TAKES))
                    yield s + ld + TAKES - j, ac + lc + shape(idx, ld), idx[ld:], tuple(range(j, s))
    INF = float("inf")
    best = [[(INF, None)] * (n + 1) for _ in range(k + 1)]
    best[0][0] = (0.0, None)
    for i in range(k + 1):
        for j in range(n + 1):
            c = best[i][j][0]
            if c == INF: continue
            def relax(ii, jj, cost, how):
                if cost < best[ii][jj][0]: best[ii][jj] = (cost, how)
            if j < n: relax(i, j + 1, c + 1.5, (i, j, None, (j,)))
            if i == k: continue
            relax(i + 1, j, c + (1.0 if j == n else 4.0), (i, j, (), ()))
            for used, cost, takes, lost in options(ITEMS[codes[i]]["lead"], j):
                if spaced: cost += .8 * (j > 0 and not big[j]) + 1.2 * sum(big[j + 1:j + used])
                relax(i + 1, j + used, c + cost, (i, j, takes, lost))
    i, j, out, lost = k, n, {}, []
    while i or j:
        pi, pj, takes, gone = best[i][j][1]
        lost += [utts[x] for x in gone]
        if takes: out[codes[pi]] = [utts[x] for x in takes]
        i, j = pi, pj
    return best[k][n][0], out, lost

def plain_cost(codes, utts):
    """What `guess` would charge for simply following the plan."""
    total, j = 0.0, 0
    for c in codes:
        ld = ITEMS[c]["lead"]; t = utts[j + ld:j + ld + TAKES]
        total += 1.5 * sum(unlike(a, b) for a, b in ((t[0], t[1]), (t[0], t[2]), (t[1], t[2]))) / 3
        total += .8 * max(0.0, 1.0 - unlike(utts[j + ld - 1], t[0]))
        j += ld + TAKES
    return total

# ---------------------------------------------------------------- one recording

class Result:
    def __init__(self):
        self.takes, self.unsure, self.notes = {}, {}, []       # code -> utterances; code -> why it is only a guess
        self.lost, self.trouble = [], False

def follow(codes, utts):
    out, j = {}, 0
    for c in codes:
        ld = ITEMS[c]["lead"]; out[c] = utts[j + ld:j + ld + TAKES]; j += ld + TAKES
    return out

def by_pauses(codes, utts, tail):
    """If he left clearly longer pauses between items, those pauses are the best guide there is."""
    groups = len(codes) + (1 if tail else 0)
    if groups < 2 or len(utts) < groups: return None
    gaps = sorted((u["gap"] for u in utts[1:]), reverse=True)
    if len(gaps) < groups: return None
    small, large = gaps[groups - 1], gaps[groups - 2]
    if large < 1.4 * small or large < small + .7: return None
    out = [[]]
    for i, u in enumerate(utts):
        if i and u["gap"] >= large: out.append([])
        out[-1].append(u)
    return out

def section(res, codes, utts, tail, where):
    """Items `codes`, then `tail` spoken lead-ins of an item the fix file has already placed."""
    want = sum(map(per_item, codes)) + tail
    solid = [u for u in utts if not u["tiny"]]
    if not codes:
        res.lost += utts[:len(utts) - tail] if tail else utts
        return
    if len(solid) != want and len(utts) == want:
        res.notes.append(f"{where}: the count fits only if very faint sounds are counted, so they were; please listen")
        solid = utts
    groups = by_pauses(codes, solid, tail)
    if groups:
        bad = []
        for c, g in zip(codes, groups):
            if len(g) == per_item(c): res.takes.update(follow([c], g)); continue
            _, got, lost = guess([c], g)
            res.takes.update(got); res.lost += lost; bad.append(c)
            res.unsure[c] = f"{len(g)} utterances where the plan has {per_item(c)} (utterances {g[0]['n']} to {g[-1]['n']})"
        if bad:
            res.trouble = True
            res.notes.append(f"{where}: the long pauses between items made this easy to follow; only {', '.join(bad)} did not fit")
        return
    body = solid[:len(solid) - tail] if tail else solid
    if len(solid) == want:
        plain = follow(codes, body)
        cost, got, lost = guess(codes, body)
        res.takes.update(plain)
        odd = [c for c in codes if [u["n"] for u in got.get(c, [])] != [u["n"] for u in plain[c]]]
        if odd and plain_cost(codes, body) - cost > 3.0:
            res.trouble = True
            for c in odd:
                res.unsure[c] = "the count is right, but the sounds look shifted here (one missing and one extra?)"
                if c in got: res.takes[c] = got[c]
                else: del res.takes[c]
            res.lost += lost
            res.notes.append(f"{where}: right number of utterances, but the order looks wrong from {odd[0]} to {odd[-1]}")
        return
    res.trouble = True
    cost, got, lost = guess(codes, body)
    res.takes.update(got); res.lost += lost
    diff = len(solid) - want
    why = f"{abs(diff)} utterance{'s' if abs(diff) != 1 else ''} too {'many' if diff > 0 else 'few'}"
    first = next((c for c in codes if not regular(got, codes, body, c)), codes[0])
    for c in codes: res.unsure[c] = f"this stretch has {why}, so the matching is a guess"
    at = (got.get(first) or [None])[0]
    res.notes.append(f"{where}: found {len(solid)} utterances, the plan has {want} ({why}). The first place that looks "
                     f"wrong is {first}" + (f", around utterance {at['n']} ({clock(at['start'])})" if at else ""))

def regular(got, codes, body, c):
    i = codes.index(c); s = sum(map(per_item, codes[:i])) + ITEMS[c]["lead"]
    return [u["n"] for u in got.get(c, [])] == [u["n"] for u in body[s:s + TAKES]]

def clock(t): return f"{int(t) // 60}:{t % 60:04.1f}"

def apply_edits(utts, fix):
    """drop, keep and join. The numbers never change, so a fix file stays right from run to run."""
    known = {u["n"] for u in utts}
    used = set(fix["drop"]) | fix["keep"] | {n for j in fix["join"] for n in j} | {n for p in fix["pins"].values() for n in p}
    if used - known: raise FixError(f"The fix file names utterance {min(used - known)}, but there are only {len(utts)}")
    by = {u["n"]: u for u in utts}
    for group in fix["join"]:
        g = [by[n] for n in sorted(group)]
        g[0].update(b=g[-1]["b"], end=g[-1]["end"], level=max(u["level"] for u in g))
        g[0]["dur"] = g[0]["end"] - g[0]["start"]
        for u in g[1:]: by.pop(u["n"], None)
    for n in fix["keep"]: by[n]["tiny"] = False
    out = [u for n, u in sorted(by.items()) if n not in fix["drop"]]
    for a, b in zip(out, out[1:]): b["gap"] = b["start"] - a["end"]
    return out

def match(codes, utts, fix, name):
    res = Result()
    dropped = [u for u in utts if u["n"] in fix["drop"]]
    codes = [c for c in codes if c not in fix["skip"]]
    utts = apply_edits(utts, fix)
    by = {u["n"]: u for u in utts}
    pins = {c: [by[n] for n in ns if n in by] for c, ns in fix["pins"].items()}
    pinned = {u["n"] for us in pins.values() for u in us}
    # Placed items that run in plan order split the recording into stretches. A placed item out of order (an item
    # redone at the very end) is simply lifted out.
    inorder = sorted((c for c in pins if c in codes and pins[c]), key=codes.index)
    tails = []                                              # longest increasing run
    for c in inorder:
        v = min(u["n"] for u in pins[c]); i = bisect.bisect_left([t[0] for t in tails], v)
        tails[i:i + 1] = [(v, (tails[i - 1][1] if i else []) + [c])]
    anchors = tails[-1][1] if tails else []
    loose = [c for c in pins if c not in anchors]
    def solve(codes):
        r, i0, n0 = Result(), 0, 0
        for a in anchors + [None]:
            i1 = codes.index(a) if a else len(codes)
            lo = min(u["n"] for u in pins[a]) if a else 10 ** 9
            part = [u for u in utts if n0 < u["n"] < lo and u["n"] not in pinned]
            section(r, codes[i0:i1], part, ITEMS[a]["lead"] if a else 0, name)
            if a: i0, n0 = i1 + 1, max(u["n"] for u in pins[a])
        return r
    res = solve(codes)
    if loose and res.trouble:                                # the redone item may have no first go in the sequence
        other = solve([c for c in codes if c not in loose])
        if not other.trouble: res = other
    res.takes.update({c: us for c, us in pins.items() if us})
    for c in pins: res.unsure.pop(c, None)
    if fix["accept"] and res.unsure:
        res.notes.append(f'{name}: the fix file says "accept", so the guesses count as confirmed')
        res.unsure, res.trouble = {}, False
    if res.trouble and not res.unsure: res.trouble = False
    res.missing = [c for c in codes if not res.takes.get(c)]
    res.lost = sorted({u["n"]: u for u in res.lost + dropped + [u for u in utts if u["tiny"] and u["n"] not in
                       {x["n"] for t in res.takes.values() for x in t}]}.values(), key=lambda u: u["n"])
    return res

def match_single(code, utts, fix, name):
    """A file that holds one item only: just the takes, or the full spoken routine."""
    res = Result(); utts = apply_edits(utts, fix); res.missing = []
    if code in fix["pins"]: res.takes[code] = [u for u in utts if u["n"] in fix["pins"][code]]; return res
    solid = [u for u in utts if not u["tiny"]] or utts
    if not solid: res.missing = [code]
    elif len(solid) <= TAKES: res.takes[code] = solid
    elif len(solid) == per_item(code): res.takes[code] = solid[-TAKES:]
    else:
        res.takes[code] = solid[-TAKES:]
        if not fix["accept"]:
            res.unsure[code] = f"{len(solid)} utterances in this file; the last {TAKES} were used"; res.trouble = True
    return res
