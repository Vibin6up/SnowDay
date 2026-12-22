import json, sys
from run import run
JK = ["puffer","parka","vest","hoodie","block","sporty","sweater","cape","snowflake_sweater","gingerbread","candy_coat","elf_tunic","santa_coat","star_cloak","aurora_cape"]
BP = ["classic","penguin","cat","cocoa","rocket","present","candycane","sleighbell","lollipop","gingerhouse","xmastree","snowglobe","wings","galaxy_pack"]
SU = ["cat","dog","penguin","fox","owl","husky","snowman","cardinal","yeti","bunny","bear","reindeer"]
FI = ["glasses","shades","starglasses","googly","goggles","monocle","mustache","beard","bandage","clown","stickers"]
F, B, S = 0.5, 2.7, 1.57
BODY = {"frame": "fit"}
def cell(look, turn, label, view=None, **kw):
    d = {"look": look, "turn": turn, "view": dict(view or BODY), "label": label}; d.update(kw); return d
jobs = {}
# A jackets x grade 1,3,5 front, + back at g1,g5
A = []
for g, t in ((1,F),(3,F),(5,F),(1,B)):
    for j in JK: A.append(cell({"jacketStyle": j, "grade": g, "type": "boy" if g==3 else "girl", "hairStyle": "long" if g!=3 else "short"}, t, "g%d %s" % (g, j[:10])))
jobs["A-jackets"] = (A, {"cols": 15, "rows": 4, "small": True})
# B backpacks x grade 1,5 back + side
Bc = []
for g, t in ((1,B),(5,B),(1,S),(5,S)):
    for b in BP: Bc.append(cell({"backpack": b, "grade": g, "hairStyle": "ponytail"}, t, "g%d %s" % (g, b[:10])))
jobs["B-packs"] = (Bc, {"cols": 14, "rows": 4, "small": True})
# C suits x grade 1,5 front/back
C = []
for g, t in ((1,F),(5,F),(1,B),(5,B)):
    for s in SU: C.append(cell({"suit": s, "grade": g, "hairStyle": "long"}, t, "g%d %s" % (g, s)))
jobs["C-suits"] = (C, {"cols": 12, "rows": 4, "small": True})
# D lineup grades both types front + side; then stacked outfits
D = []
for ty in ("boy","girl"):
    for g in range(1,6): D.append(cell({"type": ty, "grade": g, "hairStyle": "short" if ty=="boy" else "ponytail"}, 0, "%s g%d front" % (ty, g)))
for ty in ("boy","girl"):
    for g in range(1,6): D.append(cell({"type": ty, "grade": g, "hairStyle": "short" if ty=="boy" else "ponytail"}, S, "%s g%d side" % (ty, g)))
stack = {"hat": "wizard", "faceItem": "goggles", "scarf": "striped", "backpack": "wings", "jacketStyle": "parka", "hairStyle": "long"}
stack2 = {"hat": "ushanka", "faceItem": "beard", "scarf": "plain", "backpack": "xmastree", "jacketStyle": "star_cloak", "hairStyle": "braids"}
for g in range(1,6): D.append(cell(dict(stack, grade=g), F, "stackA g%d" % g))
for g in range(1,6): D.append(cell(dict(stack2, grade=g), B, "stackB g%d back" % g))
jobs["D-grades"] = (D, {"cols": 10, "rows": 3, "small": True})
# E face items x hats (head frame)
E = []
HV = {"frame": "head", "d": 2.3, "yo": 0.08}
for hat in ("none","beanie","earmuffs","ushanka","wizard","tophat"):
    for f in FI: E.append(cell({"faceItem": f, "hat": hat, "hairStyle": "fluffy" if hat in ("none","earmuffs") else "long"}, 0.35, "%s+%s" % (f[:8], hat[:6]), view=HV))
    E.append(cell({"faceItem": "glasses", "hat": hat, "hairStyle": "long"}, 1.57, "glasses side " + hat[:6], view=HV))
jobs["E-face"] = (E, {"cols": 12, "rows": 6, "small": True})
# F scarf x jacket g1,g5 ; G backpack classic x jacket back; suits + backpack/scarf/hat
Fc = []
TOP = {"frame": "top", "d": 4.4}
for g in (1,5):
    for j in JK: Fc.append(cell({"jacketStyle": j, "scarf": "striped", "grade": g, "hairStyle": "long", "faceItem": "beard" if j=="santa_coat" else "none"}, F, "g%d scarf %s" % (g, j[:8]), view=TOP))
for j in JK: Fc.append(cell({"jacketStyle": j, "backpack": "classic", "grade": 3, "hairStyle": "long", "scarf": "plain"}, B, "bp+%s" % j[:9], view=TOP))
for j in JK: Fc.append(cell({"jacketStyle": j, "backpack": "wings", "grade": 1, "hairStyle": "braids"}, S, "g1 wings+%s" % j[:7], view=TOP))
jobs["F-scarf-pack-jacket"] = (Fc, {"cols": 15, "rows": 4, "small": True})
G = []
for s in SU: G.append(cell({"suit": s, "backpack": "classic", "scarf": "striped", "hat": "beanie", "faceItem": "glasses", "grade": 3}, F, "%s+all" % s, view=TOP))
for s in SU: G.append(cell({"suit": s, "backpack": "rocket", "scarf": "striped", "grade": 3}, B, "%s+rocket bk" % s, view=TOP))
for s in SU: G.append(cell({"suit": s, "grade": 1}, 0, "%s g1 face" % s, view=HV))
for s in SU: G.append(cell({"suit": s, "grade": 5, "faceItem": "goggles"}, S, "%s g5 side" % s, view=HV))
jobs["G-suits-acc"] = (G, {"cols": 12, "rows": 4, "small": True})
steps = [{"log": "[1,2,3,4,5].map(function(g){var p=SD.Kid.gradeProfile(g);return [g,+p.height.toFixed(3),p.headsTall,+p.headY.toFixed(3),+p.hipY.toFixed(3),+p.shY.toFixed(3)]})"}]
for name in (sys.argv[1:] or list(jobs)):
    cells, grid = jobs[name]
    steps += [{"eval": "H.sheet(%s,%s).length" % (json.dumps(cells), json.dumps(grid)), "print": True}, {"wait": 150}, {"shot": "wg-%s.jpg" % name}]
run("wg", steps)
