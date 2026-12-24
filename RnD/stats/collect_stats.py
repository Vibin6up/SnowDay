#!/usr/bin/env python3
"""Snow Day overhaul: scorecard collector. Re-runnable; reads only. Measures from the sources:
the orchestrator session's transcript, its subagents' transcripts, and git. Writes stats-latest.json beside this file.
  python3 collect_stats.py [session folder] [repository]
Token weights for the cost index (an assumption: API price ratios): fresh input 1, cache write 1.25 (1-hour write 2),
cache read 0.1, output 5. A 'full re-write' is a turn after a gap of more than 330 s whose cache write is at least 80%
of a context over 60k tokens: the 5-minute prompt cache had expired and the whole context was sent again."""
import sys, os, json, glob, re, subprocess, collections, datetime
HOME = os.path.expanduser("~")
SESS = sys.argv[1] if len(sys.argv) > 1 else HOME + "/.claude/projects/-run-media-superinodez-SSD1-snow-day-snow-day/a2a25776-3ec2-4d0c-a8e3-b7ba729eb88e"
REPO = sys.argv[2] if len(sys.argv) > 2 else "/run/media/superinodez/SSD1/snow-day/snow-day"
HERE = os.path.dirname(os.path.abspath(__file__))
TRIAL = set()
tf = os.path.join(os.path.dirname(os.path.dirname(HERE)), "agent-tmp", "lean-ctx-trial", "trial-ids.txt")
if os.path.exists(tf): TRIAL = set(open(tf).read().split())
def ts(s): return datetime.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
def iso(t): return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime("%Y-%m-%d %H:%M") if t else None
def fam(m): return "fable" if "fable" in m else "opus" if "opus" in m else "sonnet" if "sonnet" in m else "haiku" if "haiku" in m else (m or "unknown")
def turns_of(path):
    """One record per model call (deduplicated by message id; the transcript repeats usage for each content block)."""
    seen = {}; order = []; tools = 0; compacts = 0; users = 0
    for line in open(path, errors="replace"):
        if '"usage"' not in line and '"compact_boundary"' not in line and '"type":"user"' not in line: continue
        try: d = json.loads(line)
        except Exception: continue
        if not isinstance(d, dict): continue
        if d.get("subtype") == "compact_boundary": compacts += 1; continue
        m = d.get("message") or {}
        if d.get("type") == "user":
            c = m.get("content") if isinstance(m, dict) else None
            if isinstance(c, str) and not c.startswith("<") and not d.get("isMeta") and not d.get("isCompactSummary") and "hand-back" not in c[:300] and not c.startswith(("This session is being continued", "[SYSTEM", "Another Claude session")): users += 1
            continue
        if d.get("type") != "assistant" or not isinstance(m, dict) or not m.get("usage"): continue
        mid = m.get("id") or d.get("uuid")
        if mid not in seen: order.append(mid)
        u = m["usage"]; cc = u.get("cache_creation") or {}
        seen[mid] = dict(t=ts(d["timestamp"]) if d.get("timestamp") else None, model=m.get("model") or "",
                         inp=u.get("input_tokens", 0) or 0, cw=u.get("cache_creation_input_tokens", 0) or 0,
                         cw1h=cc.get("ephemeral_1h_input_tokens", 0) or 0, cr=u.get("cache_read_input_tokens", 0) or 0, out=u.get("output_tokens", 0) or 0)
        tools += sum(1 for b in (m.get("content") or []) if isinstance(b, dict) and b.get("type") == "tool_use")
    return [seen[i] for i in order], tools, compacts, users
def summarise(turns):
    a = dict(turns=len(turns), inp=0, cw=0, cw1h=0, cr=0, out=0, max_ctx=0, rewrites=0, rewrite_tokens=0, over300=0, drops=0)
    prev = None; prevctx = 0
    for x in turns:
        ctx = x["inp"] + x["cw"] + x["cr"]
        for k in ("inp", "cw", "cw1h", "cr", "out"): a[k] += x[k]
        a["max_ctx"] = max(a["max_ctx"], ctx)
        if ctx > 300000: a["over300"] += 1
        if prevctx > 100000 and ctx < prevctx * 0.5: a["drops"] += 1
        if prev and x["t"] and x["t"] - prev > 330 and ctx > 60000 and x["cw"] >= 0.8 * ctx: a["rewrites"] += 1; a["rewrite_tokens"] += x["cw"]
        prev = x["t"] or prev; prevctx = ctx
    a["index"] = round(a["inp"] + 1.25 * (a["cw"] - a["cw1h"]) + 2 * a["cw1h"] + 0.1 * a["cr"] + 5 * a["out"])
    return a
def role_of(desc, aid, atype):
    d = (desc or "").lower()
    if aid in TRIAL or "trial" in d or "lean-ctx" in d or "lean ctx" in d: return "efficiency trial"
    if atype in ("claude-code-guide", "Explore", "web-fetch", "Plan") or d.startswith("docs ") or "docs on" in d: return "research"
    if re.search(r"\b(re-?review|review|reviewer|audit|verify|second look|security check)\b", d): return "review"
    if re.search(r"\b(phase 1|survey|evaluate|evaluation|inventory|analy[sz]e|assess|study|research|plan\b|planning|synthesi)", d): return "phase 1 study"
    return "build"
agents = []
for f in sorted(glob.glob(SESS + "/subagents/agent-*.jsonl")):
    aid = os.path.basename(f)[6:-6]
    meta = {}
    try: meta = json.load(open(f[:-6] + ".meta.json"))
    except Exception: pass
    turns, tools, compacts, _ = turns_of(f)
    if not turns: continue
    s = summarise(turns); tl = [x["t"] for x in turns if x["t"]]
    model = collections.Counter(x["model"] for x in turns).most_common(1)[0][0]
    tl.sort(); segs = [[tl[0], tl[0]]]
    for t in tl[1:]:
        if t - segs[-1][1] > 1800: segs.append([t, t])
        else: segs[-1][1] = t
    s.update(id=aid, desc=meta.get("description", ""), type=meta.get("agentType", ""), model=model, family=fam(model), tools=tools,
             start=min(tl), end=max(tl), segs=segs, active_s=sum(e - b for b, e in segs), resumed=len(segs) - 1,
             role=role_of(meta.get("description"), aid, meta.get("agentType")))
    agents.append(s)
mt, mtools, mcompacts, musers = turns_of(SESS + ".jsonl")
main = summarise(mt); main.update(tools=mtools, compactions=mcompacts, owner_messages=musers, start=mt[0]["t"], end=mt[-1]["t"], model=collections.Counter(x["model"] for x in mt).most_common(1)[0][0])
ev = sorted([(b, 1) for a in agents for b, e in a["segs"]] + [(e + 1, -1) for a in agents for b, e in a["segs"]]); cur = peak = 0; peak_t = None
for t, dlt in ev:
    cur += dlt
    if cur > peak: peak, peak_t = cur, t
def agg(rows):
    o = collections.Counter()
    for r in rows:
        for k in ("turns", "inp", "cw", "cw1h", "cr", "out", "rewrites", "rewrite_tokens", "over300", "tools", "index"): o[k] += r.get(k, 0)
    o["agents"] = len(rows); o["hours"] = round(sum(r["active_s"] for r in rows) / 3600, 1); o["resumed_after_30_min"] = sum(1 for r in rows if r["resumed"])
    o["max_ctx"] = max((r["max_ctx"] for r in rows), default=0); o["over300_agents"] = sum(1 for r in rows if r["max_ctx"] > 300000)
    return dict(o)
by_family = {k: agg([a for a in agents if a["family"] == k]) for k in sorted({a["family"] for a in agents})}
by_role = {k: agg([a for a in agents if a["role"] == k]) for k in sorted({a["role"] for a in agents})}
by_role_family = {f"{r} / {m}": agg([a for a in agents if a["role"] == r and a["family"] == m]) for r in by_role for m in by_family if any(a["role"] == r and a["family"] == m for a in agents)}
by_day = {}
for a in agents: by_day.setdefault(iso(a["start"])[:10], []).append(a)
by_day = {k: agg(v) for k, v in sorted(by_day.items())}
def git(*a):
    return subprocess.run(["git", "-C", REPO] + list(a), capture_output=True, text=True).stdout.strip()
files = git("ls-files").splitlines(); ext = collections.Counter(); lines = collections.Counter()
for p in files:
    e = os.path.splitext(p)[1].lower() or "(none)"
    if e in (".js", ".php", ".py", ".html", ".css", ".md", ".json", ".sql", ".mjs", ".sh"):
        try: n = sum(1 for _ in open(os.path.join(REPO, p), "rb"))
        except OSError: n = 0
        ext[e] += 1; lines[e] += n
BASE = git("rev-list", "-1", "--before=2026-12-22T19:48:00Z", "main")  # the last commit before this overhaul session began
merges = git("log", "--merges", "--format=%s", BASE + "..main").splitlines()
pk = sorted({m.group(0) for s in merges for m in [re.search(r"\b[A-Z]-\d+[a-z]?\b", s)] if m})
revdir = os.path.join(os.path.dirname(HERE), "reviews"); verdicts = collections.Counter(); nrev = 0
for f in glob.glob(revdir + "/*.md"):
    nrev += 1; txt = open(f, errors="replace").read()
    for m in re.finditer(r"verdict[^\n]{0,6}[:*]\s*\**\s*([A-Za-z ]{4,40})", txt, re.I):
        v = m.group(1).strip().upper()
        v = "PASS WITH FIXES" if ("WITH FIXES" in v or "AFTER FIXES" in v) else "FAIL" if ("FAIL" in v or "NOT READY" in v) else "PASS" if (v.startswith("PASS") or v.startswith("READY")) else None
        if v: verdicts[v] += 1
plan = os.path.join(os.path.dirname(HERE), "plan"); npk = sum(len(re.findall(r"^### [A-Z]-\d+", open(f, errors="replace").read(), re.M)) for f in glob.glob(plan + "/*.md"))
dec = open(os.path.join(os.path.dirname(HERE), "00-DECISIONS.md"), errors="replace").read().count("\n| D")
out = dict(generated=iso(datetime.datetime.now().timestamp()), session=os.path.basename(SESS), weights="input 1, cache write 1.25 (1h: 2), cache read 0.1, output 5",
    orchestrator=main, subagents_total=agg(agents), by_family=by_family, by_role=by_role, by_role_family=by_role_family, by_day=by_day,
    peak_agents_at_once=peak, peak_at=iso(peak_t), first_agent=iso(min(a["start"] for a in agents)), last_agent=iso(max(a["end"] for a in agents)),
    git=dict(base_commit=BASE[:7], base_date=git("log", "-1", "--format=%ad", "--date=short", BASE), commits_since_base=int(git("rev-list", "--count", BASE + "..main") or 0), change_since_base=git("diff", "--shortstat", BASE, "main"), commits=int(git("rev-list", "--count", "main") or 0), merges=len(merges), packages_merged=pk, first_commit=git("log", "--reverse", "--format=%ad", "--date=short", "main").splitlines()[0],
             last_commit=git("log", "-1", "--format=%ad", "--date=short", "main"), tracked_files=len(files), files_by_type=dict(ext), lines_by_type=dict(lines),
             test_files=sum(1 for p in files if re.search(r"(^|/)test_[^/]+\.py$|(^|/)tests?/|\.test\.", p)), worktrees=len(git("worktree", "list").splitlines())),
    reviews=dict(files=nrev, verdict_lines=dict(verdicts)), plan_packages=npk, decisions=dec,
    agents=[{k: (iso(v) if k in ("start", "end") else v) for k, v in a.items() if k != "segs"} for a in agents])
json.dump(out, open(os.path.join(HERE, "stats-latest.json"), "w"), indent=1)
M = lambda n: f"{n/1e6:.1f}M"
print("orchestrator:", main["model"], "turns", main["turns"], "write", M(main["cw"]), "read", M(main["cr"]), "out", M(main["out"]), "index", M(main["index"]), "compactions", mcompacts, "owner messages", musers)
print("subagents:", len(agents), "peak active at once", peak, "at", iso(peak_t), "| active hours", out["subagents_total"]["hours"], "| resumed after 30+ min idle:", out["subagents_total"]["resumed_after_30_min"], "| index", M(out["subagents_total"]["index"]))
for k, v in by_family.items(): print(f"  {k:7} agents {v['agents']:3} turns {v['turns']:6} write {M(v['cw']):>8} read {M(v['cr']):>9} out {M(v['out']):>7} index {M(v['index']):>8} rewrites {v['rewrites']:4} ({M(v['rewrite_tokens'])}) over300k agents {v['over300_agents']} max ctx {v['max_ctx']:,}")
for k, v in by_role_family.items(): print(f"  {k:28} agents {v['agents']:3} hours {v['hours']:6} index {M(v['index']):>8} resumed {v['resumed_after_30_min']}")
for k, v in by_day.items(): print(f"  {k} agents started {v['agents']:3} index {M(v['index']):>8}")
print("git:", {k: v for k, v in out["git"].items() if k not in ("packages_merged", "files_by_type", "lines_by_type")}, "packages merged:", len(pk)); print("lines:", dict(lines))
print("reviews:", out["reviews"], "plan packages:", npk, "decisions:", dec)
