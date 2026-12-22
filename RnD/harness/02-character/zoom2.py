import json
from run import run
BULK = {"jacketStyle": "parka", "backpack": "present", "scarf": "striped", "hat": "beanie_muffs", "hairStyle": "long", "faceItem": "glasses"}
def cell(look, turn, label, view, **kw):
    d = {"look": look, "turn": turn, "view": view, "label": label}; d.update(kw); return d
C = [
 cell(dict(BULK, grade=1), 1.57, "g1 snowmobile side", {"frame":"body","y":0.95,"d":5.2}, ride="snowmobile"),
 cell(dict(BULK, grade=5), 1.57, "g5 snowmobile side", {"frame":"body","y":1.05,"d":5.6}, ride="snowmobile"),
 cell(dict(BULK, grade=1), 1.57, "g1 reindeer side", {"frame":"body","y":1.3,"d":6.4}, ride="reindeer"),
 cell(dict(BULK, grade=5), 1.57, "g5 reindeer side", {"frame":"body","y":1.4,"d":6.6}, ride="reindeer"),
 cell(dict(BULK, grade=1), 0.3, "g1 snowboard f", {"frame":"body","y":0.8,"d":5.6}, ride="snowboard"),
 cell(dict(BULK, grade=3), 1.57, "g3 skates idle side", {"frame":"body","y":0.95,"d":5.0}, ride="skates"),
 cell(dict(BULK, grade=3), 1.57, "g3 snowangel side .5", {"frame":"body","y":0.35,"d":5.0}, act=["snowangel",0.5], t=1.0),
 cell(dict(BULK, grade=1), 0.0, "g1 armsUp front", {"frame":"body","y":1.15,"d":4.2}, held="armsUp"),
 cell({"grade":1,"hairStyle":"long","jacketStyle":"parka","backpack":"classic"}, 3.14, "g1 long+parka+pack back", {"frame":"body","y":0.95,"d":3.6}),
 cell({"grade":5,"hairStyle":"long","jacketStyle":"santa_coat","scarf":"plain"}, 2.6, "g5 long+santa+scarf back", {"frame":"body","y":1.45,"d":3.6}),
 cell({"grade":1,"hairStyle":"braids","jacketStyle":"puffer","backpack":"classic","scarf":"striped"}, 0.6, "g1 braids+scarf+pack", {"frame":"body","y":0.95,"d":3.6}),
 cell({"grade":3,"hairStyle":"short","faceItem":"starglasses"}, 0.35, "starglasses", {"frame":"head","d":2.0,"yo":0.02}),
 cell({"grade":3,"hairStyle":"long","faceItem":"goggles","suit":"bear"}, 1.2, "bear+goggles", {"frame":"head","d":2.6,"yo":0.08}),
 cell({"grade":3,"hairStyle":"ponytail","faceItem":"beard","scarf":"striped","jacketStyle":"cape"}, 0.5, "beard+scarf+cape", {"frame":"body","y":1.35,"d":3.4}),
 cell(dict(BULK, grade=5), 1.57, "g5 sit legs-1.5", {"frame":"body","y":0.9,"d":4.6}, sit=True),
 cell(dict(BULK, grade=5, backpack="classic", hairStyle="short"), 2.4, "g5 classic pack 3/4 back", {"frame":"body","y":1.3,"d":3.4}),
]
pre = "window.__fix=function(c){if(c.sit){c.pose=function(k){k.legs[0].rotation.x=-1.5;k.legs[1].rotation.x=-1.5;k.solve()}}return c};1"
run("zoom2", [{"eval": pre}, {"eval": "H.sheet(%s.map(window.__fix),{cols:8,rows:2}).length" % json.dumps(C), "print": True}, {"wait": 150}, {"shot": "zoom-poses.jpg"}])
