#!/usr/bin/env python3
"""Fail when a file holds something that looks like a secret or a real email address. This repository is public.

Usage:  python3 tools/ci/secret_scan.py             every file git tracks, and new files git does not ignore
        python3 tools/ci/secret_scan.py FILE ...    only these
        python3 tools/ci/secret_scan.py --selftest  prove that planted fakes are caught

Exit code 1 when something is found. The value itself is never printed: build logs are public too.
It looks at the files as they are now, not at older commits.
"""
import os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Domains that cannot belong to a real person: the reserved example and test names (RFC 2606).
FAKE_DOMAINS = {"example.com", "example.org", "users.noreply.github.com"}
FAKE_ENDINGS = (".example", ".test", ".invalid")
FAKE_ADDRESSES = {"noreply@anthropic.com"}
# "name@2x.png" is a picture, not an address.
FILE_ENDINGS = {"png", "jpg", "jpeg", "gif", "webp", "svg", "js", "mjs", "css", "json", "py", "php", "md", "html"}
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.([A-Za-z]{2,}))(?![A-Za-z0-9-])")

SHAPES = [
    ("private key", r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----"),
    ("AWS key", r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
    ("GitHub token", r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})"),
    ("API secret key", r"\bsk-[A-Za-z0-9_-]{32,}|\b[sr]k_live_[A-Za-z0-9]{16,}"),
    ("Google key", r"\bAIza[0-9A-Za-z_-]{35}|\bGOCSPX-[0-9A-Za-z_-]{20,}|\bya29\.[0-9A-Za-z_-]{30,}"),
    ("Slack token", r"\bxox[abprs]-[0-9A-Za-z-]{20,}"),
    ("signed token", r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
    ("password inside an address", r"\b[a-z][a-z0-9+]*://[^\s/:'\"$<{]+:[^\s/@'\"$<{]{3,}@"),
]
SHAPES = [(name, re.compile(rx)) for name, rx in SHAPES]

WORD = r"(?:password|passwd|secret|token|pepper|api[_-]?key|csrf[_-]?key|private[_-]?key|client[_-]?secret|access[_-]?key)"
# name = "value"   name: 'value'   'name' => 'value'
QUOTED = re.compile(r"(?i)" + WORD + r"[A-Za-z0-9_]*['\"]?\]?\s*(?:=>|:=|=|:)\s*(['\"])([^'\"]{8,})\1")
# NAME=value, the .env way: capitals, no quotes needed
ENV_LINE = re.compile(r"^\s*(?:export\s+)?[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|PEPPER|API_?KEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*=\s*([^\s#]{6,})")
# name: value in settings files, where quotes are optional
PLAIN = re.compile(r"(?i)^\s*-?\s*[A-Za-z0-9_-]*" + WORD + r"[A-Za-z0-9_-]*\s*:\s*([^\s#'\"]{8,})\s*(?:#.*)?$")
SETTINGS = (".yml", ".yaml", ".env", ".ini", ".cfg", ".conf", ".toml", ".properties")
BAD_NAMES = re.compile(r"(?i)^(?:\.env(?:\..*)?|config\.php|id_(?:rsa|dsa|ecdsa|ed25519)|.*\.(?:pem|key|p12|pfx|sql|sql\.gz))$")

def fake_value(v):
    """A stand-in, a variable or a piece of code: not a secret."""
    low = v.lower()
    if any(w in low for w in ("change_me", "example", "placeholder", "dummy", "fake", "not-a-real", "xxxx", "****")): return True
    if v.startswith(("$", "<", "{", "%")) or "${" in v: return True
    if len(set(v)) <= 2: return True
    return " " in v            # a sentence, such as an error message

def fake_address(address, domain):
    d = domain.lower()
    # Gmail names have six letters or more, so a shorter one belongs to nobody. The sign-in tests rely on this.
    if d == "gmail.com" and len(address.split("@")[0].replace(".", "")) < 6: return True
    return address.lower() in FAKE_ADDRESSES or d in FAKE_DOMAINS or d.endswith(FAKE_ENDINGS)

def redact(v): return f"{v[:3]}... ({len(v)} characters)"

def scan_text(path, text):
    """[(line number, rule, redacted)] for one file."""
    found = []
    settings = path.lower().endswith(SETTINGS) or os.path.basename(path).startswith(".env")
    for n, line in enumerate(text.split("\n"), 1):
        for name, rx in SHAPES:
            for m in rx.finditer(line):
                if not fake_value(m.group(0)) or name == "private key": found.append((n, name, redact(m.group(0))))
        for m in EMAIL.finditer(line):
            if m.group(2).lower() not in FILE_ENDINGS and not fake_address(m.group(0), m.group(1)):
                found.append((n, "email address", "...@" + m.group(1)))
        values = [m.group(2) for m in QUOTED.finditer(line)]
        m = ENV_LINE.match(line)
        if m: values.append(m.group(1).strip("'\""))
        if settings:
            m = PLAIN.match(line)
            if m: values.append(m.group(1))
        for v in dict.fromkeys(values):
            if not fake_value(v): found.append((n, "value given to a secret", redact(v)))
    return found

def scan_file(path):
    name = os.path.basename(path)
    found = [(0, "file that must never be committed", name)] if BAD_NAMES.match(name) and not is_allowed_name(path) else []
    full = os.path.join(ROOT, path)
    if os.path.islink(full) or not os.path.isfile(full): return found
    with open(full, "rb") as fh: raw = fh.read()
    if b"\0" in raw[:8000]: return found          # pictures, sounds, models, fonts
    return found + scan_text(path, raw.decode("utf-8", "replace"))

def is_allowed_name(path):
    """The migrations are the one place SQL belongs (no data in them; .gitignore keeps other dumps out)."""
    return path.replace(os.sep, "/").startswith("server/migrations/") and path.endswith(".sql")

def project_files():
    r = subprocess.run(["git", "-C", ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], capture_output=True, check=True)
    return [p for p in r.stdout.decode("utf-8", "surrogateescape").split("\0") if p]

def selftest():
    # Put together here, so that this file never holds anything it would flag itself.
    token = "Q7" + "m2Lp9Zt4Kd8Wn3Rb6Vx1Hs5Jf0Gc7Ya2Ue4"
    bad = {
        "a token": ("a.js", "var k = '" + "gh" + "p_" + token + "';"),
        "a private key": ("a.txt", "-----BEGIN " + "RSA PRIVATE KEY-----"),
        "a password in quotes": ("a.php", "'password' => '" + token[:14] + "',"),
        "a .env line": (".env", "DB_PASS" + "WORD=" + token[:14]),
        "a settings value": ("a.yml", "  api_" + "key: " + token[:14]),
        "a real-looking address": ("a.md", "write to jordan.rivera" + "@" + "springfield-schools.org today"),
    }
    good = {
        "an example address": ("a.md", "owner@example.test teacher@school.example a@example.com " + "noreply@" + "anthropic.com"),
        "a stand-in": ("a.php", "'password' => 'CHANGE_ME_app', 'csrf_key' => 'CHANGE_ME',"),
        "a variable": ("a.yml", "  token: ${{ secrets.SOMETHING }}"),
        "a picture name": ("a.css", "url(star@2x.png)"),
        "a Gmail name too short to exist": ("a.php", "'email' => 'a.b" + "@" + "gmail.com'"),
    }
    failed = 0
    for what, (path, text) in bad.items():
        ok = bool(scan_text(path, text)); failed += not ok
        print(f"{'ok  ' if ok else 'FAIL'} caught: {what}")
    for what, (path, text) in good.items():
        ok = not scan_text(path, text); failed += not ok
        print(f"{'ok  ' if ok else 'FAIL'} passed: {what}")
    return 1 if failed else 0

def main(args):
    if args == ["--selftest"]: return selftest()
    paths = [os.path.relpath(os.path.abspath(a), ROOT) for a in args] if args else project_files()
    hits = [(p, *f) for p in paths for f in scan_file(p)]
    for path, line, rule, value in hits:
        print(f"{path}:{line}: {rule}: {value}")
    print(f"secret scan: {len(hits)} finding(s) in {len(paths)} files")
    return 1 if hits else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
