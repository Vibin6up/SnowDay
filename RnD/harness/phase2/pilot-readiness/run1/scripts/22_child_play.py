"""A child plays games and meets questions. argv: size name game[,game] [wrong card numbers]"""
import sys
from lib import *
size, who, games = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
wrong = [int(x) for x in sys.argv[4].split(",")] if len(sys.argv) > 4 else []
path = os.environ.get("QS", "/")
with Page(size, path, inject=SPY) as b:
    card_signin(b, who); print("town:", dress(b)); time.sleep(3)
    print(b.ev("({grade:SD.save.player.grade,levels:SD.Q.levels?SD.Q.levels():null,coins:SD.save.player.coins})"))
    for g in games:
        print("==== " + g); play(b, g, wrong=wrong, tag="c-%s-%s-" % (size, who.split()[0].lower()), gamepics=(7, 20))
        time.sleep(3); b.dump("town after " + g, "body", 500)
    print("rec", b.ev("window.__rec"))
