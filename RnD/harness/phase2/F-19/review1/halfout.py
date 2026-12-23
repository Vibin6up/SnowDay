#!/usr/bin/env python3
"""F-19 security review 1: the child presses "Yes, sign out" on a slow network and the tab is closed while the last coins are being sent.
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 halfout.py"""
import atexit, json, os, sys, time
ROOT = os.environ.get("F19_ROOT") or sys.exit("set F19_ROOT")
sys.path.insert(0, os.path.join(ROOT, "tools")); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_sync as T
from test_sync import Page, R, sql, value, flags, server, child, clean, ok
from shared_device import dump, has, keys, note, uid, GUEST
was = dict(line.split(None, 1) for line in flags().splitlines())
def back():
    clean()
    for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
atexit.register(back); clean(); flags("accounts_mode", "optional"); flags("answers_upload", "on")
child("a", "Zinnia Q."); a = uid("a")
for label, mode, wait in (("the server answers slowly", "before", 3), ("no hold-up at all, killed 0.15 s after the press", "", .15)):
    print(f"\n== sign-out, {label}, tab killed ==")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync(); p.ev("SD.save.addCoins(5);SD.save.flush();0"); p.ev("SD.App.goTitle(true);0"); time.sleep(1)
        R.mode = mode; p.ev("void SD.Account.signOut();0"); time.sleep(wait)
        note("at the moment the tab dies: the mark", p.ev("localStorage.getItem('snowDay.account.v1')")); p.crash(); R.mode = ""
        p.go(); time.sleep(1.5); d = dump(p)
        note("the next child opens the game and sees", d["mem"]["title"][:110].replace("\n", " | "))
        ok(not d["mem"]["user"], "after pressing 'Yes, sign out' nobody is signed in for the next child, even if the tab died while sending", d["mem"]["user"])
        if d["mem"]["user"]: p.ev("SD.Account.signOut();0"); time.sleep(3)
    sql("DELETE FROM rate_limits")
print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)
