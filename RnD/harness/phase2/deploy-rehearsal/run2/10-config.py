#!/usr/bin/env python3
"""Fills lines of a site's config.php the way the owner does in the File Manager (RELEASE.md part 1, step 10): only the value between
the quote marks changes.   10-config.py CONFIG dbname=u000_practice user=... password=... migrate_user=... migrate_password=...
owner_email=... google_client_id=... [env=...] [origins=https://...]"""
import re, sys
f = sys.argv[1]; s = open(f).read()
for pair in sys.argv[2:]:
    k, v = pair.split("=", 1)
    if k == "dbname": s, n = re.subn(r"dbname=[^;']*", "dbname=" + v, s)
    elif k == "origins": s, n = re.subn(r"'origins' => \['[^']*'\]", f"'origins' => ['{v}']", s)
    else: s, n = re.subn(rf"('{k}' => ')[^']*(')", lambda m: m.group(1) + v + m.group(2), s, count=1)
    assert n == 1, (k, n)
open(f, "w").write(s)
