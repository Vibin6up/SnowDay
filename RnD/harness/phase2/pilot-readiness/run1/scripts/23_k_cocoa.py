"""K level inside the cocoa game, no test hook: when do the picture answers open for a tap?"""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"; game = sys.argv[2] if len(sys.argv) > 2 else "cocoa"
with Page(size, "/?qs=math:K,ela:K", inject=SPY) as b:
    card_signin(b, "Acorn Ad."); print("town:", dress(b)); time.sleep(2)
    b.ev("SD.App.startGame(%s);0" % json.dumps(game)); t0 = time.time()
    for i in range(40):
        q = b.ev(QCARD)
        if q: break
        time.sleep(1)
    print("card after %ds" % i)
    for i in range(8):
        print("  +%4.1fs" % (time.time() - t0), b.ev("({cls:document.getElementById('qAnswers').className,hidden:document.hidden,vis:document.visibilityState,shown:Math.round(SD.Q.shownMs()),now:Math.round(performance.now()),speaking:window.speechSynthesis&&[speechSynthesis.speaking,speechSynthesis.pending,speechSynthesis.getVoices().length],feed:document.getElementById('qFeed').innerText})"))
        time.sleep(1.5)
