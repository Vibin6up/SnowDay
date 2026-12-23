#!/usr/bin/env python3
"""Fill the yellow blanks of the pages in legal/ from the owner's private file, in the built copy only.

Usage:  python3 tools/release/legal_fill.py start FILE    make the private file, or add lines that are new. Keeps what is typed
        python3 tools/release/legal_fill.py check FILE    say what is still missing for a real release
        python3 tools/release/legal_fill.py example       rewrite legal/values.example.json (builders, after a new blank)

The file lies OUTSIDE the project, which is public: ~/snowday-private/legal-values.json. docs/RELEASE.md, part 2A, explains
it to the owner. This script prints names of blanks and pages, never what was typed.

A new blank on a page needs a line in BLANKS below, a line in docs/RELEASE.md, and "example". The tests say so.
A new "[OWNER TO APPROVE]" needs only "example": its name is made from its words. So when approved words change, the old
approval no longer counts, and the owner is asked again.
"""
import datetime, hashlib, html, json, os, re, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EXAMPLE = os.path.join(ROOT, "legal", "values.example.json")
DEFAULT = os.path.join(os.path.expanduser("~"), "snowday-private", "legal-values.json")
SITE = ["privacy.html", "terms.html", "retention.html", "data-list.html", "security.html"]   # in the order of the owner's sheet 7
PAPER = ["it-sheet.html", "school-letter-optional.html"]     # handed to a school by a person, never on the site
APPROVE = "OWNER TO APPROVE"
NOTHING = "-"
EXAMPLE_DAY = "2000-01-01"

# name, the words in the yellow brackets, (only when the line also holds these words), a made-up value for the example
BLANKS = [
    ("date_on_pages", "DATE", None, "January 32, 2000"),
    ("operator_name", "OPERATOR NAME", None, "Pat Sample & Co. (example)"),
    ("operator_address", "OPERATOR MAILING ADDRESS", None, "1 Made-Up Lane, Sampleton (example)"),
    ("operator_phone", "OPERATOR PHONE", None, "555-0100 (example)"),
    ("privacy_email", "PRIVACY CONTACT EMAIL", None, "privacy@snowday.example"),
    ("parents_agree", "OWNER TO CONFIRM: WHO AGREES FOR PARENTS, AND HOW FAMILIES ARE TOLD", None, "the school says how, and a note goes home (example)"),
    ("backup_place", 'OFF-SITE BACKUP LOCATION, OR "NONE YET"', None, "a locked drawer in Sampleton (example)"),
    ("state", "STATE", None, "Example State"),
    ("licence_words", "OWNER TO CONFIRM: LICENCE WORDING", None, "All rights reserved (example)."),
    ("limits_words", "LAWYER TO REVIEW: LIMITS OF RESPONSIBILITY", None, "These are made-up words about limits (example)."),
    ("teacher_code_record_kept", "OWNER TO CONFIRM: SUGGEST 2 YEARS", "Teacher codes", "11 years (example)"),
    ("invitations_kept", "OWNER TO CONFIRM: SUGGEST UNTIL THE CLASS IS DELETED", None, "12 years (example)"),
    ("request_notes_kept", "OWNER TO CONFIRM: SUGGEST 2 YEARS", "Notes of copy and deletion requests", "13 years (example)"),
    ("second_contact", "SECOND CONTACT", None, "Sam Sample (example)"),
    ("host_encrypts_data", "CONFIRM WITH HOSTING COMPANY", None, "yes, it does (example)"),
    ("host_logs", "CONFIRM WHAT THE HOSTING COMPANY LOGS, AND FOR HOW LONG", None, "page addresses, for 14 days (example)"),
    ("google_client_id", "GOOGLE CLIENT ID", None, "made-up.apps.google.example"),
    ("game_address", "GAME WEB ADDRESS", None, "https://game.example"),
    ("letter_principal", "PRINCIPAL NAME", None, "Principal Sample (example)"),
    ("letter_school", "SCHOOL NAME", None, "Sample School (example)"),
    ("letter_district_contact", "DISTRICT TECHNOLOGY OR PRIVACY CONTACT", None, "Alex Sample (example)"),
    ("letter_district", "DISTRICT NAME", None, "Sample District (example)"),
    ("letter_start", "START DATE", None, "January 33, 2000"),
    ("letter_end", "END DATE", None, "January 34, 2000"),
    ("letter_classes", "TEACHERS, CLASSES AND GRADES", None, "Teacher Sample, class 3S, grade 3 (example)"),
    ("letter_your_name", "YOUR NAME", None, "Robin Sample (example)"),
    ("letter_your_role", "YOUR ROLE", None, "teacher (example)"),
    ("letter_your_contact", "YOUR PHONE OR EMAIL", None, "555-0101 (example)"),
]
MAY_BE_NOTHING = {"licence_words", "limits_words"}   # the sentence before these can stand alone: "-" adds nothing to it
MARK = re.compile(r"(\s*)<mark>\[([^\]]+)\]</mark>")
BOX = re.compile(r'(?:<!-- Remove this box[^\n]*-->\n)?<p class="draft">.*?</p>\n', re.S)

def key_for(label, line):
    return next((k for k, words, also, _ in BLANKS if words == label and (also is None or also in line)), None)

def paragraph_name(page, line):
    """"privacy: A parent account does not show how … (3fa9c2)". The six signs change with any change of the words."""
    words = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", line.replace(f"[{APPROVE}]", " "))).split())
    start = words.split()
    return f"{page.removesuffix('.html')}: {' '.join(start[:7])}{' …' if len(start) > 7 else ''} ({hashlib.sha256(words.encode()).hexdigest()[:6]})"

def read_page(folder, page):
    with open(os.path.join(folder, page), encoding="utf-8", newline="") as fh: return fh.read()

def marks(page, text):
    """(heading, line, the words in the brackets) of every yellow mark."""
    heading = ""
    for line in text.split("\n"):
        h = re.search(r"<h[12][^>]*>(.*?)</h[12]>", line)
        if h: heading = html.unescape(re.sub(r"<[^>]+>", "", h[1]))
        for m in MARK.finditer(line): yield heading, line, m[2]

def needed(folder):
    """Everything the private file must hold: ({blank name: pages}, [pages], [paragraph names])."""
    blanks, paragraphs = {}, []
    for page in SITE + PAPER:
        for heading, line, label in marks(page, read_page(folder, page)):
            if label == APPROVE:
                name = paragraph_name(page, line)
                if name not in paragraphs: paragraphs.append(name)
                continue
            key = key_for(label, line)
            if key is None: raise ValueError(f'{page}, under "{heading}": the blank [{label}] has no name yet (BLANKS in tools/release/legal_fill.py)')
            blanks.setdefault(key, []).append(page)
    return blanks, SITE + PAPER, paragraphs

def load(path):
    try:
        with open(path, encoding="utf-8-sig") as fh: v = json.load(fh)
    except json.JSONDecodeError as e:
        raise ValueError(f"{path}, line {e.lineno}: this line or the one before it is not written right. Look for a missing quote mark or comma.") from None
    except (OSError, UnicodeDecodeError) as e: raise ValueError(f"{path} cannot be read ({type(e).__name__}).") from None
    if not isinstance(v, dict) or not all(isinstance(v.get(part), dict) for part in ("blanks", "approved_pages", "approved_words")):
        raise ValueError(f'{path} must have the three parts "blanks", "approved_pages" and "approved_words". Make a new one with: legal_fill.py start')
    return v

def value_of(values, key, example_ok=False):
    """(what to put on the page, None) or (None, what is wrong with it)."""
    v = values["blanks"].get(key, "")
    if not isinstance(v, str): return None, "must be words between quote marks"
    v = " ".join(v.split())
    if not v: return None, "is not filled in"
    if not example_ok and v == next(e for k, _, _, e in BLANKS if k == key): return None, "is still the made-up value of the example"
    if v == NOTHING: return ("", None) if key in MAY_BE_NOTHING else (None, f'cannot be "{NOTHING}"')
    if re.search(r"[\[\]\x00-\x1f\x7f]", v): return None, "may not have square brackets in it"
    if key == "privacy_email" and not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", v): return None, "is not an email address"
    return v, None

def day_of(values, part, name, example_ok=False):
    v = values[part].get(name, "")
    if not v or (v == EXAMPLE_DAY and not example_ok): return "is not approved yet"
    try: datetime.date.fromisoformat(v if re.fullmatch(r"\d{4}-\d\d-\d\d", v) else "")
    except (TypeError, ValueError): return "needs a date like 2026-12-30"
    return None

def fill(page, text, values, draft=False, example_ok=False):
    """(the finished page, [what is missing]). With draft=True what is missing stays yellow, under a banner.
    The made-up values of the example count as missing: they must never reach a real page. (example_ok: the tests.)"""
    missing, heading, out = [], "", []
    def say(what):
        line = f'{page}, under "{heading}": {what}'
        if line not in missing: missing.append(line)
    wrong = day_of(values, "approved_pages", page, example_ok)
    if wrong: missing.append(f"{page}, the whole page: {wrong}   (approved_pages)")
    for line in text.split("\n"):
        h = re.search(r"<h[12][^>]*>(.*?)</h[12]>", line)
        if h: heading = html.unescape(re.sub(r"<[^>]+>", "", h[1]))
        def one(m, line=line):
            space, label = m[1], m[2]
            if label == APPROVE:
                name = paragraph_name(page, line); wrong = day_of(values, "approved_words", name, example_ok)
                if wrong is None: return ""
                say(f'the words "{name}" {wrong.replace("is not", "are not").replace("needs", "need")}   (approved_words)'); return m[0]
            key = key_for(label, line)
            if key is None: say(f"the blank [{label}] has no name yet: ask the builder"); return m[0]
            v, wrong = value_of(values, key, example_ok)
            if wrong: say(f"{key} {wrong}"); return m[0]
            return space + html.escape(v, quote=True) if v else ""
        out.append(MARK.sub(one, line))
    s = "\n".join(out)
    if len(BOX.findall(s)) != 1: raise ValueError(f"{page}: the draft box was not found once")
    if draft:
        return BOX.sub(lambda m: '<p class="draft"><strong>DRAFT: not yet approved.</strong> This is a practice copy. Not legal advice. '
                                 "Yellow brackets are blanks to fill in.</p>\n", s), missing
    # approved: the draft box, "(draft)" and the page's own "keep out of search engines" go. The site's header still says that.
    s = BOX.sub("", s).replace("Version 1 (draft)", "Version 1").replace('<meta name="robots" content="noindex">\n', "")
    if not missing and re.search(r"<mark|\bDRAFT\b|\(draft\)", s): missing.append(f"{page}: a yellow or draft mark is left that this tool does not know: ask the builder")
    return s, missing

EMPTY = {"blanks": {}, "approved_pages": {}, "approved_words": {}}

def fill_site(folder, path=None, draft=False):
    """Fill the pages in folder. Returns what is missing; writes nothing when that stops the build."""
    values, done, missing = load(path) if path else EMPTY, {}, []
    for page in SITE:
        done[page], gaps = fill(page, read_page(folder, page), values, draft); missing += gaps
    if missing and not draft: return missing
    for page, s in done.items():
        with open(os.path.join(folder, page), "w", encoding="utf-8", newline="") as fh: fh.write(s)
    return missing

def make_paper(source, path, out):
    """The sheets for the school, filled, for printing: ([made], [what is missing on the others])."""
    values, made, missing = load(path), [], []
    for page in PAPER:
        s, gaps = fill(page, read_page(source, page), values)
        if gaps: missing += gaps; continue
        os.makedirs(out, exist_ok=True); shutil.copy2(os.path.join(source, "legal.css"), out)
        with open(os.path.join(out, page), "w", encoding="utf-8", newline="") as fh: fh.write(s)
        made.append(page)
    return made, missing

def in_a_project(path):
    """Is this file in a folder that git looks after? Then it could be published."""
    d = os.path.dirname(os.path.realpath(path))
    while True:
        if os.path.exists(os.path.join(d, ".git")): return True
        if os.path.dirname(d) == d: return False
        d = os.path.dirname(d)

def sheet(example=False, old=None):
    blanks, pages, words = needed(os.path.join(ROOT, "legal"))
    made_up = {k: v for k, _, _, v in BLANKS}
    want = {"blanks": {k: made_up[k] if example else "" for k in made_up if k in blanks},
            "approved_pages": {p: EXAMPLE_DAY if example else "" for p in pages}, "approved_words": {w: EXAMPLE_DAY if example else "" for w in words}}
    for part in want: want[part].update((old or {}).get(part, {}))
    return want

def write_json(path, data):
    tmp = path + ".new"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh: fh.write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    os.replace(tmp, path)

def main(args):
    if args == ["example"]:
        write_json(EXAMPLE, sheet(example=True)); os.chmod(EXAMPLE, 0o644); print("wrote legal/values.example.json"); return 0
    if len(args) != 2 or args[0] not in ("start", "check"): sys.exit(__doc__)
    path = os.path.abspath(os.path.expanduser(args[1]))
    if in_a_project(path): sys.exit(f"legal_fill: {path} is inside a project folder, which can be published. Use {DEFAULT}")
    if args[0] == "start":
        old = load(path) if os.path.exists(path) else None
        os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True); write_json(path, sheet(old=old))
        print(f"{'Added what was missing to' if old else 'Made'} {path}. Open it in a text editor: docs/RELEASE.md, part 2A."); return 0
    values, missing = load(path), []
    for page in SITE: missing += fill(page, read_page(os.path.join(ROOT, "legal"), page), values)[1]
    print("\n".join(missing + [f"{len(missing)} thing(s) to do before a real release."]) if missing else "Everything for the site is filled in and approved.")
    paper = [m for page in PAPER for m in fill(page, read_page(os.path.join(ROOT, "legal"), page), values)[1]]
    if paper: print("\nOnly if you want these sheets on paper (they never stop a release):\n" + "\n".join(paper))
    return 1 if missing else 0

if __name__ == "__main__":
    try: sys.exit(main(sys.argv[1:]))
    except ValueError as e: sys.exit(f"legal_fill: {e}")
