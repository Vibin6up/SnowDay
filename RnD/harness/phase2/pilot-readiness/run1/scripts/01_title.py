import sys, time; from lib import *
for size in sys.argv[1:] or ["laptop"]:
    with Page(size) as b:
        b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 60, "title"); time.sleep(2)
        b.dump("title " + size); print(b.vis()); print("said", b.said(), "con", b.con()); b.pic("t-title-" + size)
