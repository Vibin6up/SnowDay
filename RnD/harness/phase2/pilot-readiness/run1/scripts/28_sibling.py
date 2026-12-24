"""A shared family tablet: one child is signed in; the sibling opens the game, says "Not you?", signs in with their own card. What is left on the device of the first child?"""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "tablet"
def flat(b, sel="body", n=500): return re.sub(r"\s+", " ", b.text(sel) or "")[:n]
LS = "(function(){var o={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i),v=localStorage.getItem(k);o[k]=v.length+(/Heron/.test(v)?' HAS-NAME-HERON':'')+(/Marten/.test(v)?' HAS-NAME-MARTEN':'')}return o})()"
with Page(size, "/") as b:
    card_signin(b, "Heron H."); print("town:", dress(b)); time.sleep(3)
    b.ev("SD.save.persist(true);location.reload();0"); time.sleep(5)
    print("-- the sibling opens the game ::", flat(b, "#title", 300), "| said:", [x[:120] for x in b.said()[-1:]]); b.pic("sib-%s-hi" % size)
    b.press("Not you? Sign out"); time.sleep(2); print("-- after 'Not you?' ::", flat(b, "body", 400), "| said:", [x[:160] for x in b.said()[-1:]]); b.pic("sib-%s-notyou" % size)
    for lab in ("Yes, sign out", "Sign out", "Yes"):
        if [v for v in b.vis("button") if v[1].strip() == lab]: b.press(lab, exact=True); time.sleep(3); break
    print("-- signed out ::", flat(b, "#title", 400), "| account:", b.ev("SD.Account.state"))
    print("   left on the device:", b.ev(LS))
    card_signin(b, "Marten M."); time.sleep(1); print("-- sibling signed in ::", b.ev("[SD.App.mode,SD.Account.user&&SD.Account.user.name]"), flat(b, "body", 200))
    print("   on the device now:", b.ev(LS))
