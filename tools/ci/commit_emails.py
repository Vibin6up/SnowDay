#!/usr/bin/env python3
"""Report only: how many commits carry a personal email address as author or committer.

Usage:  python3 tools/ci/commit_emails.py [BASE [HEAD]]     the commits after BASE up to HEAD (default: all of HEAD)

It prints counts and domains, never an address. It never fails: history cannot be changed by a build.
"""
import collections, subprocess, sys

def git(*args): return subprocess.run(["git", *args], capture_output=True, text=True, errors="replace")

# The project's own domain (the site's public address): the owner chose to sign commits with it.
PROJECT_DOMAINS = {"6uplabs.com"}

def private(address):
    a = address.lower()
    return (a == "noreply@anthropic.com" or a.endswith("@users.noreply.github.com")
            or a.rpartition("@")[2] in PROJECT_DOMAINS)

def main(args):
    base, head = (args + ["", ""])[:2]
    head = head or "HEAD"
    # no base on a new branch or after a forced push: then every commit is looked at
    known = base.strip("0") and git("cat-file", "-e", base + "^{commit}").returncode == 0
    r = git("log", "--format=%ae%x09%ce", f"{base}..{head}" if known else head, "--")
    if r.returncode: print("commit emails: could not read the history: " + r.stderr.strip()); return
    count, domains = 0, collections.Counter()
    lines = r.stdout.splitlines()
    for line in lines:
        bad = {a for a in line.split("\t") if not private(a)}
        count += bool(bad)
        for d in {a.rpartition("@")[2].lower() if "@" in a else "(no domain)" for a in bad}: domains[d] += 1
    print(f"commit emails: {count} of {len(lines)} commit(s) {'in this push' if known else 'in the history'} carry an address outside the project's own")
    for d, n in domains.most_common(): print(f"  {d}: {n}")

if __name__ == "__main__":
    main(sys.argv[1:])
