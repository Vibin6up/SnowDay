#!/usr/bin/env python3
"""Does everything exist that the owner's pages tell him to press or type? Reads the two pilot sheets and docs/RELEASE.md, and server/RUNBOOK.md
for its commands. Every name in "quote marks" must stand in the game, the teacher pages, the tools or a page's own headings; every
command must be one that the tool knows. Needs no server.   python3 server/tests/gate/words_check.py [--selftest]

A name that is not ours (the host's panel, Google) or no name at all stands in ELSEWHERE, with where it comes from. One that no page uses
any more must go from there."""
import glob, html, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
read = lambda p: open(os.path.join(ROOT, p), encoding="utf-8").read()
PAGES = ["docs/testing/pilot/1-go-no-go.html", "docs/testing/pilot/2-practice-days.html", "docs/RELEASE.md"]
ELSEWHERE = {
    "the host's panel": ["Force HTTPS", "Password protect directories", "subdomain"],
    "Google": ["Authorized JavaScript origins", "In production", "Internal", "Personal", "access blocked", "client secret", "in review", "org_internal", "origin is not allowed", "origin_mismatch", "redirect URIs", "verification"],
    "GitHub": ["Required reviewers"],
    "the browser or the host's web server": ["403 Forbidden", "500 Internal Server Error", "Content Security Policy"],
    "a later version (the sheet says: If switched on)": ["Are you Acorn?"],
    "words about the page itself, or an answer": ["On the PC", "on the host", "If switched on", "Not sure", "muh", "Yes", "If not", "Hi"],
}
# Names with something of the moment in them: how the code writes them.
MADE = {"Saved for Acorn A.": "Saved for ${", "Add 3 students": "`Add ${plural(", "Show the 3 cards": "Show the ${", "Hi, Acorn!": "`Hi, ${", "Hi,": "`Hi, ${", "Mitten Room is ready": " is ready", "Approve as teacher": "Approve as ${",
        "This is the practice site": "This is the $KIND site", "the real site": "This is the $KIND site", "belongs to the practice site": "belongs to the $OTHER site"}

def plain(t): return re.sub(r"\s+", " ", html.unescape(t).replace("’", "'").replace("“", '"').replace("”", '"'))
def source():
    files = [f for pat in ("teach/js/**/*.js", "js/**/*.js", "index.html", "teach/tour/*.js", "teach/**/*.html", "legal/*.html", "tools/release/*.sh", "tools/release/*.py", "tools/release/*.php", "server/bin/**/*.*", "server/src/**/*.php") for f in glob.glob(f"{ROOT}/{pat}", recursive=True) if "/sample" not in f]
    return plain("\n".join(open(f, encoding="utf-8").read() for f in files))
def headings(): return plain("\n".join(re.findall(r"^#+ .*|\*\*[^*]+\*\*", read("docs/RELEASE.md") + "\n" + read("server/RUNBOOK.md"), re.M)) + " ".join(re.findall(r"<h\d.*?</h\d>|<b>.*?</b>", read("docs/testing/pilot/3-teacher-first-day.html"), re.S)))

def names(page, text):
    if page.endswith(".md"): text = re.sub(r"```.*?```|`[^`]*`", " ", text, flags=re.S)
    else: text = re.sub(r"<style.*?</style>|<head>.*?</head>|<code>.*?</code>", " ", text, flags=re.S)
    text = re.sub(r"<[^>]+>", "", text) if page.endswith(".html") else text
    return sorted(set(m.strip() for m in re.findall(r'"([^"]{2,90}?)"', plain(text))))

def missing_names(pages, code, heads):
    skip, out, seen = {w for v in ELSEWHERE.values() for w in v}, [], set()
    for page, text in pages.items():
        for name in names(page, text):
            seen.add(name)
            if name in skip: continue
            if name in MADE:
                if MADE[name] not in code: out.append(f'{page}: "{name}" (written as {MADE[name]} in the code) is nowhere')
                continue
            # NAME, ADDRESS and ... stand for something: every piece between them must be there, a word of three letters at least
            pieces = [p.strip(" .:,/") for p in re.split(r"\.\.\.|\bNAME\b|\bADDRESS\b|\bEXAMPLE\b", name)]
            if not all(p in code or p in heads for p in pieces if len(p) > 2): out.append(f'{page}: "{name}" is nowhere in the game, the teacher pages, the tools or a heading')
    return out, sorted((skip | set(MADE)) - seen)

def commands(text): return [plain(re.sub(r"<[^>]+>", "", c)) for c in re.findall(r"<code>(.*?)</code>", text, re.S) + re.findall(r"`([^`\n]+)`", re.sub(r"```.*?```", " ", text, flags=re.S)) + [l for b in re.findall(r"^ *```.*?\n(.*?)^ *```", text, re.S | re.M) for l in b.splitlines()]]

def missing_commands(pages):
    out, switch, flags = [], read("tools/release/switch.sh"), read("server/src/Core/Flags.php")
    verbs = set(re.findall(r"^  (\w+)\)$", switch, re.M))
    for page, text in pages.items():
        for c in commands(text):
            bad = None
            for verb in re.findall(r"switch\.sh ([a-z]+)", c): bad = bad or (None if verb in verbs else f"switch.sh has no {verb}")
            for script in re.findall(r"/bin/([\w]+\.(?:php|sh))", c): bad = bad or (None if os.path.exists(f"{ROOT}/server/bin/{script}") else f"server/bin/{script} is not there")
            for link in re.findall(r"~/([\w-]+)/bin/", c): bad = bad or (None if link in ("snowday-app", "practice-app") else f"there is no ~/{link}")
            for script in re.findall(r"\bsh (?!-)([\w./~-]*\.sh)", c): bad = bad or (None if script.endswith(("switch.sh",)) or "/bin/" in script else f"{script} is not ours")
            for job in re.findall(r"snowday-run\.php (?:NAME|\S+/\S+|v[\d.]+) (\w+)", c): bad = bad or (None if os.path.exists(f"{ROOT}/server/bin/{job}.php") else f"there is no job {job}")
            for script, options in re.findall(r"python3 (tools/\S+\.py)([^|]*)", c):
                if not os.path.exists(f"{ROOT}/{script}"): bad = bad or f"{script} is not there"
                else: bad = bad or next((f"{script} knows no {o}" for o in re.findall(r"(--[\w-]+)", options) if o not in read(script)), None)
            for script, options in re.findall(r"/bin/(\w+\.(?:php|sh))([^|]*)", c):
                if os.path.exists(f"{ROOT}/server/bin/{script}"): bad = bad or next((f"{script} knows no {o}" for o in re.findall(r"--([\w-]+)", options) if o not in read(f"server/bin/{script}")), None)
            for name, value in re.findall(r"flags\.php (\w+) (\w+)", c):
                rule = re.search(rf"'{name}' => \[(self::ON_OFF|\[[^\]]*\])", flags)
                span = rule and re.fullmatch(r"\[(\d+), (\d+)\]", rule[1])
                if span:
                    bad = bad or (None if value.isdigit() and int(span[1]) <= int(value) <= int(span[2]) else f"{name} cannot be {value}"); continue
                bad = bad or (f"there is no switch {name}" if not rule else None if (value in ("on", "off") if "ON_OFF" in rule[1] else f"'{value}'" in rule[1]) else f"{name} cannot be {value}")
            if bad: out.append(f"{page}: {c[:110]}: {bad}")
    return out

def controls():
    """The switches that a sheet tells him to press must be ones that the page may change, not only show."""
    changes, site, out = read("server/src/Owner/Switches.php"), read("teach/js/owner-site.js"), []
    labels = dict((b, a) for a, b in re.findall(r'\["(\w+)", "([^"]+)"', site[site.index("const GROUPS"):site.index("\n];", site.index("const GROUPS"))]))
    for page in PAGES[:2]:
        for name in names(page, read(page)):
            if name in labels and f"'{labels[name]}' =>" not in changes and page.endswith("2-practice-days.html"): out.append(f'{page}: "{name}" stands on the owner page, but it has no button there')
    # Every switch of the server has its part in the runbook, with the value it starts with; and a switch that the owner page only shows has a
    # heading with the name it has there, so that the page can send him to it.
    book = read("server/RUNBOOK.md"); part = book[book.index("## The switches of the site"):]; part = part[:part.index("\n## ", 5)]
    for name, start in re.findall(r"^        '(\w+)' => \[.*, '([^']*)'\],", read("server/src/Core/Flags.php"), re.M):
        start = start or "(none)"
        if f"`{name}`. Starts as: `{start}`" not in part and f"| `{name}` | `{start}` |" not in part: out.append(f"server/RUNBOOK.md: the switch {name}, which starts as {start}, is not (rightly) under \"The switches of the site\"")
    for label, name in labels.items():
        if f"\n### {label}\n`{name}`" not in part: out.append(f'server/RUNBOOK.md: no heading "{label}" for {name}, as the owner page calls it')
    return out

def main():
    pages = {p: read(p) for p in PAGES}; code, heads = source(), headings()
    if "--selftest" in sys.argv:
        fake = {"x.html": 'Press "Make a snow castle". Press "Add students". <code>php ~/snowday-app/bin/flags.php acounts_mode off</code> <code>sh switch.sh fly</code> <code>php ~/snowday-app/bin/nothing.php</code> <code>php ~/snowday-app/bin/flags.php accounts_mode maybe</code> <code>python3 tools/release/release.py --fast</code> <code>php ~/practise-app/bin/nightly.php</code> <code>sh tidy-everything.sh</code>'}
        a, b = missing_names(fake, code, heads)[0], missing_commands(fake)
        good = len(a) == 1 and "snow castle" in a[0] and len(b) == 7
        print("ok    a made-up button and seven made-up commands are found" if good else f"FAIL  the check is blind: {a} {b}"); return 0 if good else 1
    bad, unused = missing_names(pages, code, heads)
    bad += missing_commands({**pages, "server/RUNBOOK.md": read("server/RUNBOOK.md")}) + controls() + [f'words_check.py: "{n}" is in a list there, but on no page any more' for n in unused]
    for line in bad: print("FAIL  " + line)
    print(f"ok    {sum(len(names(p, t)) for p, t in pages.items())} names and {sum(len(commands(t)) for t in pages.values())} commands of the owner's pages exist" if not bad else f"{len(bad)} FAILED")
    return 1 if bad else 0

if __name__ == "__main__": sys.exit(main())
