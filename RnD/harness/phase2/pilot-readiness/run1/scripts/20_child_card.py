"""A grade 1 child with a picture card, day one. argv: size name"""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"; who = sys.argv[2] if len(sys.argv) > 2 else "Acorn Ad."
K = json.load(open(os.path.join(os.path.dirname(__file__), "class.json"))); cards = {c["display_name"]: c for c in json.load(open(os.path.join(os.path.dirname(__file__), "cards.json")))["cards"]}
WORD = {"cocoa": "cup of cocoa", "gift": "shovel"}
with Page(size, "/") as b:
    b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 60, "title"); time.sleep(2)
    run(b, """
    press I have a class code
    wait 2
    dump code .acct-card
    labels #acctScreen button,#acctScreen a,#acctScreen input
    said
    pic c-%s-code
    """ % size)
    for ch in K["code"].replace("-", ""): b.press(ch, exact=True, sel="#acctScreen button")
    run(b, """
    wait 1
    press Go
    wait 2
    dump names .acct-card
    said
    pic c-%s-names
    """ % size)
    b.press(who, sel="#acctScreen button")
    run(b, """
    wait 2
    dump pad .acct-card
    labels #acctScreen button
    said
    pic c-%s-pad
    """ % size)
    for p in cards[who]["pictures"]: b.press(WORD.get(p, p), sel="#acctScreen button"); time.sleep(.3)
    run(b, """
    press Go
    wait 3
    dump after .acct-card
    labels
    said
    con
    pic c-%s-hi
    ev [SD.App.mode, SD.Account.state, SD.Account.user, SD.Account.klass, SD.AccountUI&&SD.AccountUI.screen]
    press Play
    wait 3
    dump page
    labels
    said
    pic c-%s-create
    ev [SD.App.mode, SD.save.player&&{g:SD.save.player.grade,qs:SD.save.player.qs,name:SD.save.player.name}, SD.Q&&SD.Q.levels&&SD.Q.levels()]
    """ % (size, size))
