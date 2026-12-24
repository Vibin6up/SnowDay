#!/usr/bin/env python3
"""Make a release: a folder with everything to upload, built from a tagged commit and nothing else.

Usage:  git tag v2027.01.1 && python3 tools/release/release.py     the real site: the commit must carry a version tag
        python3 tools/release/release.py --practice                the practice site: any committed state
        --legal-values FILE the owner's private file for the pages in legal/ (default: ~/snowday-private/legal-values.json)
        --legal-draft       practice only: the privacy pages may be unfinished, and carry a "DRAFT: not yet approved" banner
        --packed-models     see tools/make_web.py; for a host that does not compress 3D models itself
        --no-offline        see tools/make_web.py: without the copy for a start without wifi
        --report-only-csp   see tools/make_web.py: never with accounts on
        --index             let search engines in

Result: dist/release/<name>/ (what each file is for: docs/RELEASE.md). It contacts no server and holds no address,
name or password (the privacy pages hold what the owner typed for them). The build runs in a fresh copy of the commit, so a stray or changed file on this PC cannot get in.
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TAG = re.compile(r"v\d[\w.-]{0,14}")   # 16 at most: the server's "oldest build that may play" setting holds no more
# Everything git holds in server/ goes to the host, except these: the local tools, the tests, the fake school and the notes.
# A list of what to leave out, not of what to take: a forgotten data file breaks the server, a forgotten note does not.
SERVER_NOT = {"tests", "seed", "bin/seed.php", "bin/seed_reports.php", "dev.py", "dev-router.php", ".gitignore"}
SERVER_NOT_ENDINGS = (".md", ".gitkeep")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import legal_fill

def stop(why): sys.exit("release: " + why)

def git(*args):
    r = subprocess.run(["git", "-C", ROOT, *args], capture_output=True, text=True)
    if r.returncode: stop(f"git {args[0]} failed: {r.stderr.strip()}")
    return r.stdout.strip()

def name_it(practice):
    dirty = git("status", "--porcelain", "--untracked-files=all")
    if dirty: stop("there are changes that are not committed:\n" + "\n".join(dirty.split("\n")[:10]))
    if practice: return "p-" + git("rev-parse", "--short=10", "HEAD")[:14]
    tags = [t for t in git("tag", "--points-at", "HEAD").split("\n") if TAG.fullmatch(t)]
    if not tags: stop("this commit has no version tag. Tag it first, for example: git tag v2027.01.1   (or use --practice)")
    if len(tags) > 1: stop(f"this commit has several version tags ({', '.join(tags)}). Leave one.")
    return tags[0]

def files_in(folder):
    out = []
    for base, _, files in os.walk(folder):
        out += [os.path.relpath(os.path.join(base, f), folder).replace(os.sep, "/") for f in files]
    return sorted(out)

def sha(path):
    with open(path, "rb") as fh: return hashlib.sha256(fh.read()).hexdigest()

def seal(folder, info):
    """release.json says what this is; files.sha256 lists every file, so that a broken upload can be found out."""
    with open(os.path.join(folder, "release.json"), "w", encoding="utf-8", newline="\n") as fh: json.dump(info, fh); fh.write("\n")
    names = [f for f in files_in(folder) if f != "files.sha256"]
    bad = [f for f in names if not re.fullmatch(r"[\w./ -]+", f)]
    if bad: stop(f"file names the host may not take: {bad[:3]}")
    with open(os.path.join(folder, "files.sha256"), "w", encoding="utf-8", newline="\n") as fh:
        fh.writelines(f"{sha(os.path.join(folder, f))}  {f}\n" for f in names)

def pack(folder, inside, zip_path, when):
    """The same commit always gives the same zip. The files carry the commit's time: PHP's cache notices a new file by it."""
    with zipfile.ZipFile(zip_path, "w") as z:
        for f in files_in(folder):
            entry = zipfile.ZipInfo(f"{inside}/{f}" if inside else f, time.gmtime(when)[:6])
            entry.compress_type, entry.external_attr, entry.create_system = zipfile.ZIP_DEFLATED, 0o100644 << 16, 3
            with open(os.path.join(folder, f), "rb") as fh: z.writestr(entry, fh.read(), compresslevel=6)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--practice", action="store_true")
    ap.add_argument("--legal-values")
    for flag in ("--packed-models", "--enforce-csp", "--report-only-csp", "--index", "--legal-draft", "--no-offline"): ap.add_argument(flag, action="store_true")
    a = ap.parse_args()
    if a.legal_draft and not a.practice: stop("--legal-draft is for --practice only. The real site needs the finished privacy pages.")
    legal = os.path.abspath(os.path.expanduser(a.legal_values or legal_fill.DEFAULT))
    if a.legal_values and not os.path.isfile(legal): stop(f"there is no file {legal}")
    if not os.path.isfile(legal):
        if not a.legal_draft: stop(f"there is no {legal}, so the blanks in the privacy pages cannot be filled. docs/RELEASE.md, part 2A, says how to make it."
                                   + (" For practice you can also add --legal-draft." if a.practice else ""))
        legal = None
    if legal:
        if legal_fill.in_a_project(legal): stop(f"{legal} is inside a project folder, which can be published. Move it out: docs/RELEASE.md, part 2A.")
    if a.practice and a.index: stop("the practice site is never for search engines.")
    name = name_it(a.practice)
    commit, when = git("rev-parse", "HEAD"), int(git("log", "-1", "--format=%ct"))
    out = os.path.join(ROOT, "dist", "release", name)
    shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
    with tempfile.TemporaryDirectory(prefix="snowday-release-") as tmp:
        copy, site, app = (os.path.join(tmp, d) for d in ("copy", "site", "app"))
        os.makedirs(copy); tar = os.path.join(tmp, "copy.tar")
        git("archive", "--format=tar", "-o", tar, "HEAD")
        subprocess.run(["tar", "-xf", tar, "-C", copy], check=True)
        # The server drops every word of a save that is not in this list, so an old list would lose what children chose.
        if subprocess.run([sys.executable, os.path.join(copy, "tools/export_words.py"), "--check"]).returncode:
            shutil.rmtree(out); stop("server/words.json is out of date. Run python3 tools/export_words.py and commit the file.")
        flags = [f for f, on in (("--packed-models", a.packed_models), ("--report-only-csp", a.report_only_csp), ("--index", a.index), ("--legal-draft", a.legal_draft), ("--no-offline", a.no_offline)) if on]
        if legal: flags += ["--legal-values", legal]
        if subprocess.run([sys.executable, os.path.join(copy, "tools/make_web.py"), "--build", name, "--out", site, *flags]).returncode:
            shutil.rmtree(out); stop("the build failed.")
        # Each release uses its own server code, so one switch changes the game, the dashboard and the server together.
        index = os.path.join(site, "api", "index.php")
        with open(index, encoding="utf-8") as fh: s = fh.read()
        look, start = '"$dir/snowday-app"', "(static function (): void {\n"
        if s.count(look) != 1 or s.count(start) != 1: stop("api/index.php has changed: teach tools/release/release.py how it finds the server code now.")
        s = s.replace(look, f'"$dir/snowday-app-{name}"').replace(start, start +
            "    // Added by the release: only the live release may answer, not an older one asked for by its folder name.\n"
            "    if (!preg_match('~^/+api(?:[/?]|$)~', (string) ($_SERVER['REQUEST_URI'] ?? ''))) {\n"
            "        http_response_code(404);\n        return;\n    }\n")
        with open(index, "w", encoding="utf-8", newline="") as fh: fh.write(s)
        server = os.path.join(copy, "server")
        def leave(folder, names):
            rel = os.path.relpath(folder, server).replace(os.sep, "/")
            return [n for n in names if n.endswith(SERVER_NOT_ENDINGS) or (n if rel == "." else f"{rel}/{n}") in SERVER_NOT]
        shutil.copytree(server, app, ignore=leave)
        info = {"release": name, "commit": commit, "practice": a.practice}
        seal(site, info); seal(app, info)
        # The sheets for the school are not part of the upload. An unfinished one is not made, and stops nothing.
        paper = os.path.join(ROOT, "dist", "paper", name); shutil.rmtree(paper, ignore_errors=True)
        sheets, open_ = legal_fill.make_paper(os.path.join(copy, "legal"), legal, paper) if legal and not a.practice else ([], [])
        pack(site, f"releases/{name}", os.path.join(out, "1-site.zip"), when)
        # For the worst day: the game alone, for guests, for a host whose rewriting or server part has failed. No .htaccess, because a line of one may be
        # the trouble, and no server: the game finds none and lets everybody play.
        guests = os.path.join(tmp, "guests"); shutil.copytree(site, os.path.join(guests, "guests"), ignore=lambda d, names: ({"api", "teach"} if d == site else set()) & set(names) | {".htaccess"} & set(names))
        with open(os.path.join(guests, "index.html"), "w", encoding="utf-8", newline="\n") as fh:
            fh.write('<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=guests/"><title>Snow Day</title></head><body><a href="guests/">Snow Day</a></body></html>\n')
        pack(guests, "", os.path.join(out, "4-emergency-guests.zip"), when)
        pack(app, f"snowday-app-{name}", os.path.join(out, "2-server.zip"), when)
        shutil.copy2(os.path.join(site, "files.sha256"), os.path.join(out, "site-files.sha256"))
        here = os.path.join(copy, "tools", "release")
        shutil.copy2(os.path.join(here, "snowday-run.php"), out)
        with open(os.path.join(here, "pointer.txt"), encoding="utf-8") as fh: pointer = fh.read()
        with open(os.path.join(here, "switch.sh"), encoding="utf-8") as fh: script = fh.read()
        with open(os.path.join(here, "sw-off.js"), encoding="utf-8") as fh: sw_off = fh.read()
        with open(os.path.join(out, "switch.sh"), "w", encoding="utf-8", newline="\n") as fh: fh.write(script.replace("__POINTER__\n", pointer).replace("__SW_OFF__\n", sw_off))
        with open(os.path.join(out, "3-htaccess.txt"), "w", encoding="utf-8", newline="\n") as fh: fh.write(pointer.replace("__LIVE__", name).replace("__PREVIOUS__", "none"))
        with open(os.path.join(out, "release.json"), "w", encoding="utf-8", newline="\n") as fh: json.dump(info, fh); fh.write("\n")
        with open(os.path.join(out, "SHA256SUMS"), "w", encoding="utf-8", newline="\n") as fh:
            fh.writelines(f"{sha(os.path.join(out, f))}  {f}\n" for f in sorted(os.listdir(out)) if f != "SHA256SUMS")
    print(f"\nrelease {name} is ready in dist/release/{name}/  (commit {commit[:10]})")
    for f in sorted(os.listdir(out)): print(f"  {f:18} {os.path.getsize(os.path.join(out, f)) / 1e6:6.2f} MB")
    if a.legal_draft: print("NOTE: the privacy pages are DRAFTS, with a banner that says so.")
    if sheets: print(f"To print for the school: {', '.join(sheets)} in dist/paper/{name}/")
    if open_: print("Not made, because something is open (only needed on paper):\n  " + "\n  ".join(open_))
    print("Next: docs/RELEASE.md")

if __name__ == "__main__":
    main()
