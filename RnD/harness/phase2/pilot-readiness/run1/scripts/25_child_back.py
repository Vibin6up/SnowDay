"""The Google child again: the title when signed in, another class's code (a move), play, reload ("Are you ...?"), sign out, what is left, a sibling with a card on the same device."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"
GOOGLE.on()
def code(b, c):
    for ch in c.replace("-", ""): b.press(ch, exact=True, sel="#acctScreen button")
    time.sleep(.4); b.press("Go", sel="#acctScreen button"); time.sleep(2)
def card(b, what): b.dump(what, ".acct-card", 600); print("   buttons:", [v[1] for v in b.vis("#acctScreen button,#acctScreen a")][:30], "| said:", [x[:200] for x in b.said()[-1:]])
def title(b, what): b.dump(what, "#title", 500); print("   buttons:", [v[1] for v in b.vis()], "| said:", [x[:160] for x in b.said()[-1:]])
with Page(size, "/", inject=GIS) as b:
    b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 60, "title"); time.sleep(2)
    google(b, "g-stu-birch", "birch.baker@student.school.example", "Birch", "Baker", "student.school.example"); time.sleep(2.5)
    title(b, "signed in, in a class"); b.pic("g-%s-title-in" % size)
    if b.press("Type my class code"):
        time.sleep(1.5); code(b, "DVDWWF"); card(b, "another class's code"); b.pic("g-%s-move" % size)
        b.press("No", sel="#acctScreen button"); time.sleep(1.5); title(b, "after No")
    print("town:", dress(b)); time.sleep(4)
    print("in town:", re.sub(r"\s+", " ", b.text("body"))[:300], "|", b.ev("[SD.save.player.name,SD.save.player.grade,SD.save.player.id]"))
    b.ev("SD.save.addCoins&&SD.save.addCoins(37);SD.save.persist(true);0"); time.sleep(1)
    b.pic("g-%s-town" % size)
    run(b, "reload"); time.sleep(4)
    title(b, "after a reload"); b.dump("anything over the title", ".acct-card", 400); b.pic("g-%s-reload" % size)
    print(b.ev("[SD.App.mode,SD.Account.state,SD.Account.user&&SD.Account.user.name,SD.AccountUI&&SD.AccountUI.screen]"))
