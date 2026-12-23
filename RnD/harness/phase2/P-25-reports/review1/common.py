"""Shared helpers for the P-25 reports security review (review 1).

Every script here runs against a local dev copy:
    export SNOWDAY_DEV_NAME=<name>; python3 server/dev.py up; python3 server/dev.py seed; python3 server/dev.py seed-reports
    SNOWDAY_REPO=<path of the clone> python3 <script>.py
Only made-up accounts ("rv-...") are created, and each script removes what it made.
"""
import json, os, re, subprocess, sys, time
import requests

REPO = os.environ.get("SNOWDAY_REPO") or os.getcwd()
DEV = os.path.join(REPO, "server/dev.py")


def dev(*args, **kw):
    return subprocess.run([sys.executable, DEV, *args], capture_output=True, text=True, check=True, **kw).stdout


def sql(text, table=False):
    """Run SQL in the dev database. Returns rows as lists of strings (tab separated output, no header)."""
    out = subprocess.run([sys.executable, DEV, "sql", "-N", "-B"], input=text, capture_output=True, text=True)
    if out.returncode:
        raise RuntimeError(out.stderr.strip() or out.stdout.strip())
    return [line.split("\t") for line in out.stdout.splitlines()]


def site():
    m = re.search(r"web\s+running\s+(http://\S+?)/?\s", dev("status"))
    if not m:
        sys.exit("The dev copy is not running.")
    return m.group(1)


SITE = site()
API = SITE + "/api/v1"


def flag(name, value):
    """Feature flags of the dev copy (server/bin/flags.php). The PHP tests leave accounts switched off."""
    home = os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"), "snowday-dev", os.environ.get("SNOWDAY_DEV_NAME") or "default")
    subprocess.run(["php", os.path.join(REPO, "server/bin/flags.php"), name, value], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(home, "config.php")), check=True, stdout=subprocess.DEVNULL)


flag("accounts_mode", "optional")


class Person:
    """Somebody signed in through the test sign-in. Calls never raise: they give (status, json-or-text, headers)."""

    def __init__(self, who=None):
        self.s, self.csrf, self.who = requests.Session(), "", who
        if who:
            r = self.s.post(API + "/auth/test", json={"google_id": who}, headers={"Origin": SITE}, timeout=30)
            self.sign_in = (r.status_code, r.text[:300])
            try:
                self.csrf = (r.json().get("me") or {}).get("csrf", "")
            except Exception:
                pass

    def raw(self, method, path, body=None, **kw):
        return self.s.request(method, API + path, json=None if method == "GET" else body or {},
                              headers={"Origin": SITE, "X-SD-CSRF": self.csrf}, timeout=120, **kw)

    def get(self, path):
        r = self.raw("GET", path)
        try:
            data = r.json()
        except Exception:
            data = r.text
        return r.status_code, data, r.headers

    def code(self, path):
        """'200' or '404 not_found': status and the error's code."""
        st, data, _ = self.get(path)
        err = data.get("error", {}).get("code", "") if isinstance(data, dict) else ""
        return f"{st} {err}".strip()


def forget_limits():
    sql("DELETE FROM rate_limits;")


def person_sql(sub, name, role="student", approval="none", public=None):
    """INSERT for a made-up account. Adults get an address at a made-up domain (D67), children none (D32)."""
    adult = role != "student"
    pid = public or ("rv" + re.sub(r"[^a-z0-9]", "", sub)[-10:]).ljust(12, "0")[:12]
    mail = f"'{sub}@school.example'" if adult else "NULL"
    return (f"INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES "
            f"('{pid}', '{sub}', '{role}', '{'question' if adult else 'domain'}', '{approval}', {mail}, 'school.example', '{name}', UTC_TIMESTAMP());")


bad = []


def ok(yes, what):
    print(("ok    " if yes else "FAIL  ") + what)
    if not yes:
        bad.append(what)
    return yes


def note(what):
    print("note  " + what)


def done():
    print("\n" + (f"{len(bad)} check(s) FAILED:\n  - " + "\n  - ".join(bad) if bad else "all checks passed"))
    sys.exit(1 if bad else 0)
