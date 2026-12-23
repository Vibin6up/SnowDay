#!/usr/bin/env python3
"""Fail when a file holds something that looks like a secret or a real email address. This repository is public.

Usage:  python3 tools/ci/secret_scan.py             every file git tracks, and new files git does not ignore
        python3 tools/ci/secret_scan.py FILE ...    only these
        python3 tools/ci/secret_scan.py --selftest  prove that planted fakes are caught

Exit code 1 when something is found. The value itself is never printed: build logs are public too.
It looks at the files as they are now, not at older commits.
"""
import ipaddress, os, re, subprocess, sys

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
    ("Slack webhook", r"hooks\.slack\.com/(?:services|workflows|triggers)/[A-Za-z0-9_/-]{20,}"),
    ("Discord webhook", r"discord(?:app)?\.com/api/webhooks/\d{5,}/[A-Za-z0-9_-]{20,}"),
    ("npm token", r"\bnpm_[A-Za-z0-9]{36,}"),
    ("password inside an address", r"\b[a-z][a-z0-9+]*://[^\s/:'\"$<{]+:[^\s/@'\"$<{]{3,}@"),
]
SHAPES = [(name, re.compile(rx)) for name, rx in SHAPES]

WORD = r"(?:secret|token|pepper|api[_-]?key|csrf[_-]?key|private[_-]?key|client[_-]?secret|access[_-]?key)"
# name = "value"   name: 'value'   'name' => 'value'   $name = "value"
ASSIGN = re.compile(r"""([A-Za-z_][A-Za-z0-9_-]*)['"]?\]?\s*(?:=>|:=|=(?!=)|:)\s*(['"])((?:(?!\2).)*)\2""")
CHOICE = re.compile(r"""\?\s*['"]$""")
DEFINE = re.compile(r"""\bdefine\s*\(\s*(['"])([A-Za-z0-9_]+)\1\s*,\s*(['"])((?:(?!\3).)*)\3""")
# new PDO with the password written out as the third argument
PDO = re.compile(r"""\bnew\s+\\?PDO\s*\(\s*[^,]+,\s*[^,]+,\s*(['"])((?:(?!\1).)*)\1""")
# NAME=value, the .env way: capitals, no quotes needed
ENV_LINE = re.compile(r"^\s*(?:export\s+)?([A-Z0-9_]+)=([^\s#]+)")
# name: value in settings files, where quotes are optional
PLAIN = re.compile(r"^\s*-?\s*([A-Za-z0-9_-]+)\s*:\s*([^\s#'\"]+)\s*(?:#.*)?$")
SETTINGS = (".yml", ".yaml", ".env", ".ini", ".cfg", ".conf", ".toml", ".properties")
CONFIG_FILES = SETTINGS + (".sh", ".php", ".htaccess")
IPV4 = re.compile(r"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w]|\.\d)")
VERSION_WORDS = re.compile(r"(?i)version|chrome/|firefox/|mozilla|user-?agent")
BAD_NAMES = re.compile(r"(?i)^(?:\.env(?:\..*)?|config\.php|.*legal-values.*|values\.json|id_(?:rsa|dsa|ecdsa|ed25519)|.*\.(?:pem|key|p12|pfx|sql|sql\.gz))$")

def key_kind(key):
    """"password" for a name that holds a password, "secret" for another secret, else None. "compass" is neither."""
    words = [w.lower() for w in re.findall(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+", key)]
    if words and (words[-1] in ("pass", "passwd", "password", "pwd") or "password" in words): return "password"
    return "secret" if re.search("(?i)" + WORD, key) else None

def fake_value(v):
    """A stand-in, a variable or a value read from somewhere else: not a secret."""
    low = v.strip().lower()
    if re.fullmatch(r"/[a-z0-9_]*(\|[a-z0-9_]*)+(/[a-z]*)?", low): return True     # a search pattern: /one|two/i
    if any(w in low for w in ("change_me", "changeme", "example", "placeholder", "dummy", "fake", "not-a-real", "xxxx", "****")): return True
    if low.startswith(("$", "<", "{", "%", "getenv", "process.env", "os.environ", "config")) or "${" in low: return True
    return len(low) == 1 or low in ("", "0", "1", "true", "false", "yes", "no", "null", "none") or (len(low) > 2 and len(set(low)) <= 2)

def secret_value(key, v):
    """Does this name with this value look like a real secret written down?"""
    kind = key_kind(key)
    if not kind or fake_value(v) or v.lower() == key.lower(): return False
    if kind == "password": return True                  # a password may be short or have spaces
    return len(v) >= 8 and " " not in v                 # elsewhere those are words and messages

# Addresses used as stand-ins everywhere (counting up, or a well-known public name service): nobody's own server.
STAND_IN_ADDRESSES = {"1.2.3.4", "5.6.7.8", "1.1.1.1", "8.8.8.8", "9.9.9.9"}

def public_addresses(line):
    """IPv4 addresses on the open internet: not this computer, a home network or the documentation ranges."""
    if VERSION_WORDS.search(line): return []
    out = []
    for m in IPV4.finditer(line):
        before, text = line[:m.start()], m.group(0)
        if before.endswith(("v", "V")) or text.endswith(".0.0") or text in STAND_IN_ADDRESSES: continue
        try: ip = ipaddress.ip_address(text)
        except ValueError: continue
        if ip.is_global and not ip.is_multicast: out.append(text)
    return out

def fake_address(address, domain):
    d = domain.lower()
    # Gmail names have six letters or more, so a shorter one belongs to nobody. The sign-in tests rely on this.
    if d == "gmail.com" and len(address.split("@")[0].replace(".", "")) < 6: return True
    return address.lower() in FAKE_ADDRESSES or d in FAKE_DOMAINS or d.endswith(FAKE_ENDINGS)

def redact(v): return f"({len(v)} characters)"

def scan_text(path, text):
    """[(line number, rule, redacted)] for one file."""
    found = []
    low, base = path.lower(), os.path.basename(path)
    settings = low.endswith(SETTINGS) or base.startswith(".env")
    config = low.endswith(CONFIG_FILES) or base.startswith(".env") or "deploy" in low
    for n, line in enumerate(text.split("\n"), 1):
        for name, rx in SHAPES:
            for m in rx.finditer(line):
                if not fake_value(m.group(0)) or name == "private key": found.append((n, name, redact(m.group(0))))
        for m in EMAIL.finditer(line):
            if m.group(2).lower() not in FILE_ENDINGS and not fake_address(m.group(0), m.group(1)):
                found.append((n, "email address", "...@" + m.group(1)))
        if config:
            found += [(n, "public IP address", redact(a)) for a in public_addresses(line)]
        # (a ? "pass" : "fail" is a choice between two words, not a name and its value)
        pairs = [(m.group(1), m.group(3)) for m in ASSIGN.finditer(line) if not CHOICE.search(line[:m.start()])]
        pairs += [(m.group(2), m.group(4)) for m in DEFINE.finditer(line)]
        pairs += [("password", m.group(2)) for m in PDO.finditer(line)]
        m = ENV_LINE.match(line)
        if m and m.group(2)[0] not in "'\"": pairs.append((m.group(1), m.group(2)))
        if settings:
            m = PLAIN.match(line)
            if m: pairs.append((m.group(1), m.group(2)))
        for v in dict.fromkeys(v for k, v in pairs if secret_value(k, v)):
            found.append((n, "value given to a secret", redact(v)))
    return found

# The owner's answers for the privacy pages (tools/release/legal_fill.py) belong outside the project. Should the file land here
# by mistake, git must not even offer to add it.
PRIVATE_NAMES = ["legal-values.json", "legal/legal-values.json", "legal/legal-values.json.new", "legal/values.json"]

def not_ignored():
    r = subprocess.run(["git", "-C", ROOT, "check-ignore", "--no-index", *PRIVATE_NAMES], capture_output=True, text=True)
    return [(".gitignore", 0, "a private file name that git does not ignore", n) for n in PRIVATE_NAMES if n not in r.stdout.split("\n")]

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
        "a password in quotes": ("a.php", "'pass" + "word' => '" + token[:14] + "',"),
        "a .env line": (".env", "DB_PASS" + "WORD=" + token[:14]),
        "a settings value": ("a.yml", "  api_" + "key: " + token[:14]),
        "a Slack webhook": ("a.js", "'https://hooks." + "slack.com/services/T0ABCDEF1/B0ABCDEF2/" + token[:24] + "'"),
        "a Discord webhook": ("a.js", "'https://discord" + ".com/api/webhooks/123456789012345678/" + token + "'"),
        "an npm token": ("a.txt", "np" + "m_" + token),
        "an FTP address with a password": ("a.txt", "ft" + "p://deploy:" + token[:9] + "@files.school.example"),
        "an SFTP address with a password": ("a.txt", "sft" + "p://deploy:" + token[:9] + "@files.school.example"),
        "a server address in a settings file": ("a.yml", "  host: " + ".".join(["93", "184", "216", "34"])),
        "a server address in a script": ("deploy.sh", "rsync site/ web@" + ".".join(["45", "33", "32", "156"]) + ":site/"),
        "an unquoted database pass line": (".env", "DB_PA" + "SS=" + token[:10]),
        "a 'pass' entry": ("a.php", "'pa" + "ss' => '" + token[:10] + "',"),
        "a short password": ("a.php", "'pass" + "word' => '" + token[:5] + "',"),
        "a password with spaces": ("a.php", "'pass" + "word' => 'blue " + "horse 42',"),
        "a $db_pass variable": ("a.php", "$db_pa" + "ss = '" + token[:10] + "';"),
        "a defined password": ("a.php", "define('DB_" + "PASSWORD', '" + token[:10] + "');"),
        "a password given to PDO": ("a.php", "$d = new " + "PDO($dsn, 'web', '" + token[:10] + "');"),
        "a real-looking address": ("a.md", "write to jordan.rivera" + "@" + "springfield-schools.org today"),
    }
    good = {
        "an example address": ("a.md", "owner@example.test teacher@school.example a@example.com " + "noreply@" + "anthropic.com"),
        "a stand-in": ("a.php", "'password' => 'CHANGE_ME_app', 'csrf_key' => 'CHANGE_ME',"),
        "empty passwords": ("a.php", "'password' => '', $db_pass = \"\"; define('DB_PASSWORD', '');"),
        "placeholders": ("a.php", "'pass' => 'changeme', 'password' => 'example', 'pwd' => '<password>', 'password' => '%DB_PASS%',"),
        "values read from elsewhere": ("a.php", "'password' => getenv('DB_PASS'), $db_pass = $config['db']['password']; new PDO($dsn, $user, $password);"),
        "placeholder settings": (".env", "DB_PASS=\nDB_PASSWORD=changeme\nAPI_TOKEN=<token>\nSMTP_PASS=%PASS%\nPASSWORD=$OTHER"),
        "words that only contain pass": ("a.js", "compass: 'north', bypass = 'yes please'"),
        "private and documentation addresses": ("a.yml", "a: 127.0.0.1\nb: 10.1.2.3\nc: 192.168.0.9\nd: 172.16.5.4\ne: 169.254.1.1\nf: 192.0.2.7\ng: 203.0.113.9\nh: 0.0.0.0"),
        "version numbers": ("a.sh", "chrome version 158.0.8127.88; tool v93.184.216.34; 159.0.0.0"),
        "stand-in addresses": ("a.php", "$net('1.2.3.4') !== $net('9.9.9.9')"),
        "a search pattern": ("a.php", "$sec" + "ret = '/grade|santa|skill|' . $more . '/i';"),
        "a choice of words": ("a.js", 'ok ? "pa' + 'ss" : "fail"'),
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
    hits = not_ignored() + [(p, *f) for p in paths for f in scan_file(p)]
    for path, line, rule, value in hits:
        print(f"{path}:{line}: {rule}: {value}")
    print(f"secret scan: {len(hits)} finding(s) in {len(paths)} files")
    return 1 if hits else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
