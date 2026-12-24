"""A grade 3 child with a school Google account: sign in, class code, the question before joining, a wrong class, coming back."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"
GOOGLE.on()
K = json.load(open(os.path.join(HERE, "class.json")))
other = 'DVDWWF'
print("other class code:", other)
def code(b, c):
    for ch in c.replace("-", ""): b.press(ch, exact=True, sel="#acctScreen button")
    time.sleep(.4); b.press("Go", sel="#acctScreen button"); time.sleep(2)
def card(b, what): b.dump(what, ".acct-card", 700); print("   buttons:", [v[1] for v in b.vis("#acctScreen button,#acctScreen a")][:30], "| said:", [x[:200] for x in b.said()[-1:]])
with Page(size, "/", inject=GIS) as b:
    b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 60, "title"); time.sleep(2)
    google(b, "g-stu-birch", "birch.baker@student.school.example", "Birch", "Baker", "student.school.example"); time.sleep(2.5)
    b.dump("signed in with Google, no class", "#title", 500); print("   buttons:", [v[1] for v in b.vis()], "| said:", b.said()[-1:]); b.pic("g-%s-noclass" % size)
    b.press("Type my class code"); time.sleep(1.5)
    code(b, "CCC-CCC"); card(b, "a wrong code")
    b.ev("[].forEach.call(document.querySelectorAll('#acctScreen button'),function(e){if(/Erase/.test(e.innerText)){for(var i=0;i<6;i++)e.click()}});0"); time.sleep(.5)
    code(b, K["code"]); card(b, "the right code"); b.pic("g-%s-ask" % size)
    b.press("Yes", sel="#acctScreen button"); time.sleep(2.5); card(b, "after Yes"); b.dump("title", "#title", 400)
    print(b.ev("[SD.Account.state,SD.Account.user,SD.Account.klass]"))
    # the wrong class: another class's code
    lab = [v[1] for v in b.vis()]; print("   title buttons:", lab)
    for l in lab:
        if "class code" in l.lower(): b.press(l); time.sleep(1.5); break
    code(b, other); card(b, "another class's code"); b.pic("g-%s-move" % size)
    print(b.ev("[SD.Account.klass]"))
