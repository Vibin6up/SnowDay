import json
from run import run
def c(h, hat, turn, label=None, dark=False, **kw):
    d = {"look": {"hairStyle": h, "hat": hat, "hair": 0 if dark else 3, "skin": 5 if dark else 2}, "turn": turn, "view": {"frame": "head", "d": 2.3, "yo": 0.10}, "label": label or (h + "+" + hat + " t=" + str(turn))}
    d["view"].update(kw.get("view", {})); d["look"].update(kw.get("look", {})); return d
cells = [c("puffs","earmuffs",0,dark=True), c("puffs","earmuffs",0.8,dark=True), c("puffs","earmuffs",1.57,dark=True), c("puffs","earmuffs",3.14,dark=True),
         c("puffs","earmuffs",0,dark=True,view={"tilt":1.1,"d":2.6},label="puffs+earmuffs from above"),
         c("buns","earmuffs",0), c("afro","earmuffs",0,dark=True), c("fade","earmuffs",0.6,dark=True),
         c("buzz","none",0,label="buzz front (forehead patch?)"), c("undercut","none",3.14,label="undercut back seam"), c("crew","none",3.14,label="crew nape"), c("pomp","none",0.9,label="pomp (Quiff)"),
         c("afro","none",0.5,dark=True,label="afro hair0"), c("afro","none",0.5,dark=False,label="afro hair3"), c("spacebuns","earmuffs",1.57), c("puffs","antlers",0,dark=True)]
steps = [{"eval": "H.sheet(%s,{cols:8,rows:2}).length" % json.dumps(cells), "print": True}, {"wait": 150}, {"shot": "zoom-earmuffs-puffs.jpg"}]
run("zoom1", steps)
