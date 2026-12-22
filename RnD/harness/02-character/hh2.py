import json, sys
from run import run
HAIR = ["short","buzz","spiky","curly","long","ponytail","buns","braids","afro","bob","fluffy","wavy","puffs","curls","fade","spacebuns","halfup","locs","sidepart","crew","undercut","shaggy","pomp","cornrows"]
F, B, S = 0.5, 2.7, 1.57
GROUPS = {
 "band": [("earmuffs",F),("earmuffs",B),("cat",F),("cat",B),("antlers",F),("antlers",B)],
 "crownA": [("tophat",F),("tophat",B),("crown",F),("crown",B),("icecrown",F),("icecrown",B)],
 "crownB": [("aurora_crown",F),("aurora_crown",B),("halo",F),("halo",B),("none",F),("none",B)],
 "capA": [("beanie",F),("beanie",B),("beanie_muffs",F),("beanie_muffs",B),("bear",F),("bear",B)],
 "capB": [("ushanka",F),("ushanka",B),("santa",F),("santa",B),("elf",F),("elf",B)],
 "capC": [("wizard",F),("wizard",B),("earmuffs",S),("cat",S),("antlers",S),("none",S)],
}
TALL = {"wizard","elf","antlers","tophat","halo","santa","icecrown","aurora_crown"}
steps = []
for name in (sys.argv[1:] or list(GROUPS)):
    for half in range(2):
        hs = HAIR[half*12:(half+1)*12]
        cells = []
        for hat, turn in GROUPS[name]:
            for h in hs:
                dark = h in ("afro","puffs","locs","cornrows","fade","curls")
                tall = hat in TALL
                cells.append({"look": {"hairStyle": h, "hat": hat, "hair": 0 if dark else 3, "skin": 5 if dark else 2}, "turn": turn,
                              "view": {"frame": "head", "d": 2.55 if tall else 2.15, "y": None}, "tall": tall, "label": h + "+" + hat[:8]})
        js = "H.sheet(%s.map(function(c){c.view.y=undefined;c.view.yo=c.tall?0.17:0.06;return c}),{cols:12,rows:6,small:true}).length" % json.dumps(cells)
        steps += [{"eval": js, "print": True}, {"wait": 150}, {"shot": "hh-%s-%d.jpg" % (name, half+1)}]
run("hh2_" + "_".join(sys.argv[1:] or ["all"]), steps)
