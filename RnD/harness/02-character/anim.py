import json, sys
from run import run
EM = ["wave","cheer","clap","dance","thumbsup","hop","snowangel","backflip","juggle","waddle","robot","spin","frostcomet","oops","sad","throw"]
BULK = {"jacketStyle": "parka", "backpack": "present", "scarf": "striped", "hat": "beanie_muffs", "hairStyle": "long", "faceItem": "glasses"}
BULK2 = {"jacketStyle": "star_cloak", "backpack": "wings", "scarf": "plain", "hat": "antlers", "hairStyle": "ponytail"}
def cell(look, turn, label, view, **kw):
    d = {"look": look, "turn": turn, "view": view, "label": label}; d.update(kw); return d
jobs = {}
V = {"frame": "body", "y": 1.45, "d": 8.6}
A = []
for g, ph in ((1,0.3),(1,0.62),(5,0.3),(5,0.62)):
    for e in EM: A.append(cell(dict(BULK, grade=g), 0.45, "g%d %s %.2f" % (g, e[:7], ph), V, act=[e, ph], t=1.0))
jobs["emotes"] = (A, {"cols": 16, "rows": 4, "small": True})
# same emotes from the back/side with cape+wings+ponytail at g1 and g5, phase 0.45
A2 = []
for g, t in ((1,2.6),(5,2.6),(1,1.57),(5,1.57)):
    for e in EM: A2.append(cell(dict(BULK2, grade=g), t, "g%d %s" % (g, e[:8]), V, act=[e, 0.45], t=1.3))
jobs["emotes2"] = (A2, {"cols": 16, "rows": 4, "small": True})
# locomotion and states
L = []
VF = {"frame": "fit"}
for g in (1, 5):
    for turn, tn in ((1.57, "side"), (0.5, "f34")):
        for wf in (50, 60, 71):
            L.append(cell(dict(BULK, grade=g), turn, "g%d walk%d %s" % (g, wf, tn), VF, walk=True, walkFrames=wf))
    L.append(cell(dict(BULK, grade=g), 0.5, "g%d idle t=0" % g, VF))
    L.append(cell(dict(BULK, grade=g), 0.5, "g%d idle rub t=8" % g, VF, t=8.1, keepHead=True))
    L.append(cell(dict(BULK, grade=g), 0.5, "g%d shiver" % g, VF, shiver=True, t=3.0))
    L.append(cell(dict(BULK, grade=g), 0.5, "g%d armsUp" % g, VF, held="armsUp"))
    L.append(cell(dict(BULK, grade=g), 1.57, "g%d sit(legs -1.5)" % g, VF, sit=True))
    L.append(cell(dict(BULK, grade=g), 0.5, "g%d air" % g, VF, air=True))
jobs["loco"] = (L, {"cols": 12, "rows": 2, "small": True})
# rides
R = []
VW = {"frame": "body", "y": 1.2, "d": 8.4}
for g in (1, 3, 5):
    for ride in ("skates", "skis", "snowboard", "snowmobile", "reindeer"):
        R.append(cell(dict(BULK, grade=g), 1.2, "g%d %s idle" % (g, ride), VW, ride=ride))
        R.append(cell(dict(BULK, grade=g), 1.2, "g%d %s moving" % (g, ride), VW, ride=ride, walk=True, walkFrames=70))
jobs["rides"] = (R, {"cols": 10, "rows": 3, "small": True})
R2 = []
for g in (1, 5):
    for ride in ("skates", "skis", "snowboard", "snowmobile", "reindeer"):
        R2.append(cell(dict(BULK2, grade=g), 0.0, "g%d %s front" % (g, ride), VW, ride=ride, walk=True, walkFrames=70))
        R2.append(cell(dict(BULK2, grade=g), 2.6, "g%d %s back" % (g, ride), VW, ride=ride, walk=True, walkFrames=70))
jobs["rides2"] = (R2, {"cols": 10, "rows": 2, "small": True})
PETS = ["penguin","fox","owl","husky","snowman","cardinal","yeti","cat","dog","bunny","bear","reindeer"]
P = []
VP = {"frame": "body", "y": 1.0, "d": 7.4, "ox": 0.45}
for g in (1, 5):
    for p in PETS: P.append(cell({"grade": g, "hairStyle": "ponytail"}, 0.3, "g%d + %s" % (g, p), VP, pet=p))
jobs["pets"] = (P, {"cols": 12, "rows": 2, "small": True})
pre = "window.__fix=function(c){if(c.sit){c.pose=function(k){k.legs[0].rotation.x=-1.5;k.legs[1].rotation.x=-1.5;k.solve()}}if(c.air){c.pose=function(k){k.airY=0.6;k.airVy=2;k.update(0)}}return c};1"
steps = [{"eval": pre}]
for name in (sys.argv[1:] or list(jobs)):
    cells, grid = jobs[name]
    steps += [{"eval": "H.sheet(%s.map(window.__fix),%s).length" % (json.dumps(cells), json.dumps(grid)), "print": True}, {"wait": 150}, {"shot": "anim-%s.jpg" % name}]
run("anim", steps)
