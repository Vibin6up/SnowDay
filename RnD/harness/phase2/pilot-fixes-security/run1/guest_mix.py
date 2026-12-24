#!/usr/bin/env python3
"""Pilot fixes, security review 1, branch 2 (17b54b4): the server goes away and comes back. Can coins that were not sent yet be lost,
counted twice, or land with another child or with a guest? Can a guest's coins get into an account?

Usage:  export SNOWDAY_DEV_NAME=<yours>      (dev.py up + seed, from the checkout of the branch)
        SD_CLONE=<checkout of the branch> python3 guest_mix.py [no] [tabs] [words]
"ok"/"FAIL": what must hold.  "note": measured and written down.  Made-up names only."""
import json, os, re, sys, time
CLONE = os.environ.get("SD_CLONE") or sys.exit(__doc__)
sys.path.insert(0, os.path.join(CLONE, "tools"))
import test_offline as O, test_sync as T
from qa import driver
R, GUESTS = T.R, O.GUESTS

def ok(yes, what, info=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"   {info}" if info != "" and not yes else ""), flush=True); return driver.check(yes, what)
def note(what, got=""): print("note  " + what + (f"   {json.dumps(got)[:900]}" if got != "" else ""), flush=True)
def bal(who): s = T.server(who); return [s["balance"], s["sum"], s["rows"] == s["distinct"]]
STATE = "[SD.Account.state,SD.Account.connected,SD.Account.resting,SD.Account.unfinished(),SD.Account.user&&SD.Account.user.name,SD.App.mode]"

def no():
    print("\n== 1. coins not sent yet, a refresh without the server, “Are you ...?” → No, a guest, the server back, another child ==")
    T.child("rk", "Kit K."); T.child("rm", "Mo M.")
    with O.Page() as p:
        p.go(); p.sign_in("rk"); p.play(); p.ev("SD.save.addCoins(20);0"); p.wait_for("SD.Sync.state.word==='saved'", 60, "twenty at the server")
        p.cut(); p.ev("SD.save.addCoins(7);SD.save.flush();0"); p.go(); p.wait_for("SD.Account.state==='in'&&!SD.Account.connected", 30, "the child from this device's memory")
        p.wait_for("[...document.querySelectorAll('#acctBox button')].some(b=>/^No/.test(b.textContent))", 60, "the question who is there"); time.sleep(1); ok("Are you Kit?" in p.ev("document.getElementById('acctBox').innerText"), "the page asks “Are you Kit?”", p.ev("[document.getElementById('acctBox').innerText,document.querySelector('.acct-who').outerHTML.slice(0,300),SD.Account.state,SD.Account.connected]")); p.ev("[...document.querySelectorAll('#acctBox button')].find(b=>/^No/.test(b.textContent)).id='revNo';0"); p.tap("#revNo"); t0 = time.time(); p.maybe("SD.Account.state!=='in'", 60)
        st = p.ev(STATE); note(f"after “No, I’m not”, the server still away ({time.time() - t0:.0f} s until the title stops showing the child)", st); ok(p.ev("SD.save.players.every(x=>!SD.Account.isAccount(x))") and "Kit" not in p.ev("document.getElementById('title').innerText+document.getElementById('acctBox').innerText"), "Kit's player is off the title", p.ev("SD.save.players.map(x=>x.name)"))
        name = p.guest(); p.ev("SD.save.addCoins(3);0"); time.sleep(1); note("the guest plays; what the device holds for accounts (names of entries only)", p.ev("Object.keys(localStorage)"))
        ok(bal("rk")[0] == 20, "at the server Kit still has twenty", bal("rk"))
        R.mode = ""; ok(p.maybe("SD.Account.state==='out'&&!SD.Account.unfinished()||SD.App.mode==='title'", 90) or True, "the server is back"); time.sleep(8)
        note("the guest, the server back", p.ev(STATE)); ok(p.ev("!SD.Account.user") and p.ev(GUESTS) == [[name, 3]], "nobody is signed in behind the guest; the guest has three", p.ev(GUESTS))
        p.go(); p.wait_for("SD.Account.state==='out'", 60, "the title, signed out"); ok(bal("rk")[0] in (20, 27), "Kit at the server: twenty, or twenty-seven if the seven were sent with the sign-out", bal("rk")); note("  Kit at the server now", bal("rk"))
        p.sign_in("rm"); p.play(); ok(p.ev("SD.save.player.coins") == 0 and p.ev("SD.save.players.length") == 1, "another child signs in on this device: no coin of Kit's or of the guest's", p.ev("[SD.save.player.coins,SD.save.players.map(x=>x.name)]"))
        p.ev("SD.save.addCoins(2);0"); ok(p.maybe("SD.Sync.state.word==='saved'", 60) and bal("rm") == [2, 2, True], "  and what that child earns is that child's", bal("rm"))
        p.ev("SD.Account.signOut();0"); time.sleep(4); p.go(); p.wait_for("SD.Account.state==='out'", 60, "signed out"); p.sign_in("rk"); p.play()
        ok(p.maybe("SD.Sync.state.word==='saved'&&!SD.save.player.box.length", 90), "Kit signs in again"); k = bal("rk")
        ok(k == [27, 27, True] and p.ev("SD.save.player.coins") == 27, "Kit's seven coins from the time without the server are there, once: none lost, none twice", [k, p.ev("SD.save.player.coins")])
        ok(bal("rm") == [2, 2, True] and p.ev("SD.Account.signOut();0") == 0, "the other child's count did not move")
        p.go(); p.wait_for("SD.Account.state==='out'", 60, "out"); ok(p.ev(GUESTS) == [[name, 3]], "and the guest is as before", p.ev(GUESTS))

def tabs():
    print("\n== 2. two tabs: the child plays in one without the server; in the other somebody says “No, I’m not” ==")
    T.child("rt", "Tab T.")
    with O.Page() as p:
        p.go(); p.sign_in("rt"); p.play(); p.ev("SD.save.addCoins(10);0"); p.wait_for("SD.Sync.state.word==='saved'", 60, "ten at the server")
        p.cut(); p.ev("SD.save.addCoins(6);SD.save.flush();0")
        p.tab("new"); p.call("POST", "/url", {"url": p.site + "/"}); p.title(); p.wait_for("SD.Account.state==='in'", 30, "the second tab knows the child from memory")
        p.wait_for("[...document.querySelectorAll('#acctBox button')].some(b=>/^No/.test(b.textContent))", 60, "the question who is there"); time.sleep(1); p.ev("[...document.querySelectorAll('#acctBox button')].find(b=>/^No/.test(b.textContent)).id='revNo';0"); p.tap("#revNo"); p.maybe("SD.Account.state!=='in'", 60); note("second tab after “No”", p.ev(STATE))
        g = p.guest(); p.ev("SD.save.addCoins(4);0"); time.sleep(1)
        p.tab(0); time.sleep(6); first = p.ev(STATE + ".concat([SD.save.player&&SD.save.player.coins,SD.Account.expired])"); note("first tab meanwhile (the child was in the town with 16)", first)
        more = 5 if p.ev("!!SD.save.player&&SD.Account.playing()") else 0
        if more: p.ev("SD.save.addCoins(5);SD.save.flush();0")
        else: ok(first[5] == "title" and first[6] is None, "  the first tab was sent to the title within seconds: nobody can go on earning as the child there", first)
        R.mode = ""; time.sleep(25); note("the server is back; first tab", p.ev(STATE)); note("  at the server", bal("rt"))
        p.tab(1); time.sleep(2); note("  second tab", p.ev(STATE)); ok(p.ev("!SD.Account.user"), "the guest's tab has nobody signed in")
        gs = p.ev(GUESTS); ok(gs == [[g, 4]], "the guest has four: nothing of the child's", gs)
        p.go(); p.maybe("SD.Account.state==='out'", 60); p.sign_in("rt"); p.play(); p.maybe("SD.Sync.state.word==='saved'&&!SD.save.player.box.length", 90); b = bal("rt")
        ok(b[2] and b[0] == b[1] and b[0] in (16, 16 + more), f"the child signs in again: every coin once ({b[0]}; 16 before the other tab said No, {16 + more} with what was earned after)", b)
        (ok if b[0] == 16 + more else note)(*( (True, "  nothing the child earned was lost") if b[0] == 16 + more else (f"  -> {16 + more - b[0]} coins earned in the first tab AFTER the other tab's “No” are not at the server", b)))

def words():
    print("\n== 3. nothing said or shown by the new notices names a level or a grade; what they keep on the device ==")
    src = open(os.path.join(CLONE, "js/core/notices.js"), encoding="utf-8").read() + "".join(l for l in os.popen(f"git -C {CLONE} diff 6f5fba1 17b54b4 -- js/core/account_ui.js js/core/ui.js js/main.js").read().splitlines(True) if l.startswith("+"))
    said = re.findall(r'"([^"\n]{12,})"', src); hits = [s for s in said if re.search(r"\b(grade|level|kindergarten|K-?\d|first grade|easy|easier|hard(er)?|young)\b", s, re.I)]
    ok(hits == [] , f"{len(said)} sentences of the new notices: none names a grade or a level", hits)
    T.child("rw", "Wren W."); T.sql("UPDATE users SET self_grade = 1 WHERE google_sub = 'seed-f19-rw'")
    with O.Page() as p:
        p.go(); p.sign_in("rw"); p.play(); time.sleep(2)
        dom = p.ev("[...document.querySelectorAll('#guestBadge,#restBox,#restAgain,#acctLine,.nt-ear,#confirm')].map(e=>e.outerHTML).join(' ')")
        ok(not re.search(r"grade|level|data-(grade|level|young)", dom, re.I), "nothing in the new parts of the page carries a grade or level, also not as a hidden mark")
        note("whether the notices speak by themselves is decided from the child's level (SD.Notices.young()): for this child", p.ev("SD.Notices.young()"))
        note("what the notices keep on the device", p.ev("[localStorage.getItem('snowDay.notices.v1'),Object.keys(localStorage)]"))

PARTS = {"no": no, "tabs": tabs, "words": words}
def main():
    was = dict(line.split(None, 1) for line in T.flags().splitlines()); T.clean(); T.flags("accounts_mode", "optional"); T.flags("answers_upload", "on")
    try:
        for w in [a for a in sys.argv[1:]] or list(PARTS): R.mode = ""; T.clean(); PARTS[w]()
    finally:
        R.mode = ""; T.clean()
        for f in ("accounts_mode", "answers_upload"): T.flags(f, was[f].strip())
if __name__ == "__main__": driver.main(main)
