"""A non-reader spends coins and changes clothes: the Map to the lodge, a counter, a buy; then Change clothes. argv: size [step labels to press in order, separated by |]"""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"; steps = sys.argv[2].split("|") if len(sys.argv) > 2 else []
def look(b, what, pic=None):
    print("--", what, "::", re.sub(r"\s+", " ", b.text("body") or "")[:650]); print("   buttons:", [v[1][:26] for v in b.vis()][:34], "| said:", [x[:150] for x in b.said()[-2:]])
    if pic: b.pic("lodge-%s-%s" % (size, pic))
with Page(size, "/") as b:
    card_signin(b, "Otter O."); print("town:", dress(b)); time.sleep(3)
    b.ev("SD.save.player.coins=300;SD.save.persist(true);0")
    time.sleep(2); x = [v for v in b.vis() if "press and hold" in v[1] and "Grown" in v[1]]; print(x[:1])
    if x:
        cx, cy = x[0][2] + x[0][4] / 2, x[0][3] + x[0][5] / 2
        b.cdp("Input.dispatchMouseEvent", {"type": "mousePressed", "x": cx, "y": cy, "button": "left", "clickCount": 1}); time.sleep(2.5)
        b.cdp("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": cx, "y": cy, "button": "left", "clickCount": 1}); time.sleep(1.5)
        print("tour after an adult held the cross:", b.ev("window.SD_TOUR"), "| said:", [t[:100] for t in b.said()[-1:]])
    b.press("🗺️ Map") or b.press("Map"); time.sleep(2); b.press("🏔️ Winter Lodge"); time.sleep(9); look(b, "after Map > Winter Lodge", "in")
    for i, s in enumerate(steps):
        if s.startswith("@"): x, y = s[1:].split(","); b.tap(int(x), int(y))
        elif s.startswith("key:"): b.key(s[4:], 600)
        else: b.press(s)
        time.sleep(3); look(b, "after " + s, "s%d" % i)
    print("coins:", b.ev("SD.save.player.coins"), "| console:", [str(c)[:120] for c in b.con()[-3:]])
