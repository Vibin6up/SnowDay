#!/usr/bin/env python3
"""Check the documents in legal/.

  python3 legal/check_legal.py                          documents and links only
  python3 legal/check_legal.py server/migrations/*.sql  also: every stored column is in the data list, and the reverse
  python3 legal/check_legal.py --final ...              also fail while blanks, draft boxes or noindex remain on the public pages

data-columns.csv ties each database column to a numbered line of data-list.html. When a migration adds a column,
add a row there, and a line on the page if it is a new kind of information. A .md file with ```sql blocks also works.
"""
import csv
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PUBLIC = {"privacy.html", "terms.html", "retention.html", "security.html", "data-list.html"}
NO_DRAFT_NOTICE = {"accessibility.html"}
# Not created in the pilot (P plan, P-04). When they are, remove them here and add them to the data list.
LATER = {"neighborhoods", "houses", "matches", "match_players"}
NOT_COLUMNS = {"PRIMARY", "UNIQUE", "KEY", "INDEX", "CONSTRAINT", "FOREIGN", "CHECK", "FULLTEXT"}
# The migration runner (server/bin/migrate.php) makes this table itself, so no migration file shows it.
RUNNER = {("schema_migrations", c) for c in ("version", "name", "sha256", "applied_at")}


def sql_columns(text):
    """(table, column) for every CREATE TABLE and ALTER TABLE ... ADD [COLUMN]."""
    if "```sql" in text:
        text = "\n".join(re.findall(r"```sql\n(.*?)```", text, re.S))
    text = re.sub(r"--[^\n]*", "", text)
    out = []
    for m in re.finditer(r"CREATE TABLE\s+(?:IF NOT EXISTS\s+)?`?(\w+)`?\s*\((.*?)\n\s*\)[^;]*;", text, re.S | re.I):
        if m[1] in LATER:
            continue
        for line in m[2].splitlines():
            w = re.match(r"\s*`?([A-Za-z_]\w*)`?\s+\w", line)
            if w and w[1].upper() not in NOT_COLUMNS:
                out.append((m[1], w[1]))
    for m in re.finditer(r"ALTER TABLE\s+`?(\w+)`?(.*?);", text, re.S | re.I):
        # COLUMN is optional in MySQL: "ADD x INT" adds a column too. "ADD KEY ..." and the like do not.
        for c in re.findall(r"\bADD\s+(?:COLUMN\s+)?(?:IF NOT EXISTS\s+)?`?(\w+)", m[2], re.I):
            if c.upper() not in NOT_COLUMNS | {"SPATIAL", "PARTITION"}:
                out.append((m[1], c))
    return out


def home_class(pages):
    """Classes at home (PLAT-80): the server is open for them exactly when the privacy page has the part that parents agree to."""
    code = HERE.parent / "server/src/Classes/Agreement.php"
    if not code.exists():                    # a copy of legal/ alone, as on the site
        return []
    text = code.read_text(encoding="utf-8")
    says = re.search(r"const IN_POLICY = (true|false);", text)
    version = re.search(r"const VERSION = (\d+);", text)
    if not says or not version:
        return ["Agreement.php: IN_POLICY or VERSION is not where this check looks for it"]
    part = 'id="home-class"' in pages["privacy.html"]
    page = re.search(r"Version (\d+)", pages["privacy.html"])
    bad = []
    if part != (says[1] == "true"):
        bad.append("privacy.html " + ("has" if part else "has not") + f' the part id="home-class", but Agreement::IN_POLICY is {says[1]}')
    if part and (not page or page[1] != version[1]):
        bad.append(f"privacy.html has the part for classes at home, but is version {page[1] if page else '?'} and Agreement::VERSION is {version[1]}")
    if not part and page and int(version[1]) <= int(page[1]):
        bad.append(f"Agreement::VERSION must be higher than the page's {page[1]}, which does not speak of classes at home")
    if part and 'id="agreement-record"' not in pages["retention.html"]:
        bad.append('retention.html has no line id="agreement-record" for the record of the agreements (docs/legal-home-class.html has it)')
    return bad


def main(args):
    final = "--final" in args
    sql = [a for a in args if a != "--final"]
    bad = []
    pages = {p.name: p.read_text(encoding="utf-8") for p in sorted(HERE.glob("*.html"))}
    ids = {n: set(re.findall(r'\bid="([^"]+)"', t)) for n, t in pages.items()}
    for name, t in pages.items():
        drafted = "DRAFT. Not legal advice." in t
        blanks = re.findall(r"<mark>\[[^\]]+\]</mark>", t)
        if final and name in PUBLIC and (drafted or blanks):
            bad.append(f"{name}: still a draft ({len(blanks)} blanks)")
        if final and name in PUBLIC and "noindex" in t:
            bad.append(f"{name}: still hidden from search engines (noindex)")
        if not final and not drafted and name not in NO_DRAFT_NOTICE:
            bad.append(f"{name}: draft notice missing")
        if re.search(r"\[[A-Z]", re.sub(r"<mark>.*?</mark>", "", t)):
            bad.append(f"{name}: a blank is not highlighted")
        # The repo is public: real addresses are added on the server only.
        for mail in re.findall(r"[\w.+-]+@[\w-]+\.[\w.]+", t):
            if not final and not mail.endswith("example.org"):
                bad.append(f"{name}: email address in the page: {mail}")
        for link in re.findall(r'href="([^"]+)"', t):
            if re.match(r"https?:|mailto:", link):
                continue
            f, _, frag = link.partition("#")
            if (f and not (HERE / f).exists()) or (frag and frag not in ids.get(f or name, ())):
                bad.append(f"{name}: broken link {link}")

    bad += home_class(pages)
    with (HERE / "data-columns.csv").open(encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    mapped = {(r["table"], r["column"]) for r in rows}
    used = {r["data_list_item"] for r in rows}
    items = {i for i in ids.get("data-list.html", ()) if re.fullmatch(r"[A-F]\d+", i)}
    bad += [f"data-list.html: no line {i}" for i in sorted(used - items)]
    bad += [f"data-list.html: line {i} has no stored column" for i in sorted(items - used)]
    if sql:
        real = {c for f in sql for c in sql_columns(Path(f).read_text(encoding="utf-8"))} | RUNNER
        gone = mapped - real
        if any(f.endswith(".md") for f in sql):  # a plan file cannot show the columns P-04 adds later
            gone -= {(r["table"], r["column"]) for r in rows if r["source"] == "P-04 plan"}
        bad += [f"stored but not listed: {t}.{c}" for t, c in sorted(real - mapped)]
        bad += [f"listed but not stored: {t}.{c}" for t, c in sorted(gone)]
        print(f"{len(real)} stored columns read; {len(mapped)} mapped to {len(items)} lines")
    print("\n".join(bad) if bad else f"OK: {len(pages)} pages")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
