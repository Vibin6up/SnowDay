#!/usr/bin/env python3
"""Does everything a kid can wear fit every hair style and every grade size?

Usage:  python3 tools/test_fit.py                  the check, at grade 1 and 5 size (half a minute): exit 1 when something no longer fits
        python3 tools/test_fit.py --all            the same at all five sizes
        python3 tools/test_fit.py --sheets DIR     draws the contact sheets into DIR (or --only hats3,faces1,moves,packs,...)
        CELLS="[{look:{hairStyle:'afro',hat:'cat'},turn:0.6}]" python3 tools/test_fit.py --sheets DIR --only try      cells of your own

It measures (tools/fitcheck.js has the page side): how much of each hat the hair hides, daylight under a hat, scalp showing
through hair, eyebrows behind a hat, backpacks buried by long hair, and hands on the grips of the two rides with handlebars or reins.
It does NOT judge: face items, coats, scarves, suits, emotes, pets and the simpler far-away kids (look at the sheets for those),
colours, or whether a pair looks good. The numbers are limits, not taste: a new hat may pass and still need a look."""
import argparse, base64, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot
from qa import driver
ROOT = shot.ROOT
GRADES = [1, 2, 3, 4, 5]
F, B, S = 0.5, 2.7, 1.57

def sheets(b):
    """name -> (JavaScript that builds the cells, columns, cell width, cell height, title)"""
    out = {}
    for g in GRADES:
        for view, turn in (("f", F), ("b", B), ("s", S)):
            for part, cut in (("1", "0,12"), ("2", "12")):
                out[f"hats{g}{view}{part}"] = (f"[].concat.apply([],FIT.HATS.map(t=>FIT.HAIR.slice({cut}).map(h=>({{look:{{hairStyle:h,hat:t,grade:{g}}},turn:{turn},label:h+'+'+t}}))))", 12, 110, 110, f"Hats on every hair style, grade {g} size")
        out[f"faces{g}"] = (f"[].concat.apply([],FIT.FACE.map(t=>FIT.HAIR.map(h=>({{look:{{hairStyle:h,faceItem:t,grade:{g}}},turn:0.75,label:h+'+'+t}}))))", 24, 90, 90, f"Face items on every hair style, grade {g} size")
        out[f"facehat{g}"] = (f"[].concat.apply([],FIT.FACE.map(t=>FIT.HATS.map(h=>({{look:{{hat:h,faceItem:t,grade:{g}}},turn:0.5,label:h+'+'+t}}))))", 15, 110, 110, f"Face items under every hat, grade {g} size")
    # everything else that is worn: one row per item, the five sizes from the front and from the back
    big = "hairStyle:'long',scarf:'striped'"
    for name, key, ids, more in (("jackets", "jacketStyle", "SD.Kid.LOOK.jacketStyles", "hairStyle:'short',scarf:'striped'"), ("packs", "backpack", "SD.Kid.LOOK.backpacks", big), ("suits", "suit", "SD.Kid.LOOK.suits", "faceItem:'goggles',scarf:'plain'")):
        out[name] = (f"[].concat.apply([],{ids}.map(x=>x[0]).filter(x=>x!=='none').map(id=>[[.5,1],[.5,2],[.5,3],[.5,4],[.5,5],[2.6,1],[2.6,2],[2.6,3],[2.6,4],[2.6,5]].map(q=>({{look:{{{more},{key}:id,grade:q[1]}},turn:q[0],view:'body',label:id+' '+q[1]}}))))", 10, 110, 150, f"{name}, grades 1 to 5")
    acts = "[['idle',{}],['walk',{walk:2.4,frame:6}],['run',{walk:5,frame:3}],['wave',{act:['wave',.5]}],['cheer',{act:['cheer',.45]}],['arms up',{held:'armsUp'}],['clap',{act:['clap',.4]}],['dance',{act:['dance',.35]}],['skates',{ride:'skates',view:'ride'}],['skates moving',{ride:'skates',walk:5,view:'ride'}],['skis',{ride:'skis',view:'ride'}],['snowboard',{ride:'snowboard',view:'ride'}],['snowmobile',{ride:'snowmobile',view:'ride'}],['reindeer',{ride:'reindeer',view:'ride'}]]"
    for name, look in (("moves1", "hat:'earmuffs',hairStyle:'puffs',faceItem:'glasses',scarf:'striped',backpack:'classic',jacketStyle:'parka'"), ("moves2", "hat:'ushanka',hairStyle:'long',faceItem:'goggles',scarf:'plain',backpack:'wings',jacketStyle:'cape'")):
        out[name] = (f"[].concat.apply([],{acts}.map(a=>[[.6,1],[.6,2],[.6,3],[.6,4],[.6,5],[1.57,1],[1.57,2],[1.57,3],[1.57,4],[1.57,5]].map(q=>Object.assign({{look:{{{look},grade:q[1]}},turn:q[0],view:'body',label:a[0]+' '+q[1]}},a[1]))))", 10, 130, 130, "Moves and rides, grades 1 to 5, everything worn")
    out["pets"] = ("[].concat.apply([],['owl','cardinal','penguin','cat'].map(s=>[1,2,3,4,5].map(g=>({look:{grade:g},pet:s,turn:0,view:'ride',label:s+' '+g}))))", 5, 170, 170, "Pets beside each size")
    out["far"] = ("[].concat.apply([],['earmuffs','cat','antlers','crown','tophat','halo','beanie','ushanka'].map(t=>[1,2].map(l=>FIT.HAIR.slice(0,24).map(h=>({look:{hairStyle:h,hat:t,faceItem:'goggles',grade:3},lod:l,turn:.6,label:h+'+'+t+' '+l})))).reduce((a,b)=>a.concat(b),[]))", 24, 80, 80, "The simpler kids drawn far away")
    # the owner's pages: every hair style with every hat on one sheet, and the ten pairs that were worst before A-05
    for g in GRADES: out[f"full{g}"] = (f"[].concat.apply([],FIT.HATS.map(t=>FIT.HAIR.map(h=>({{look:{{hairStyle:h,hat:t,grade:{g}}},turn:0.5,label:h+'+'+t}}))))", 24, 96, 96, f"Every hair style with every hat, grade {g} size")
    out["worst"] = ("[].concat.apply([],[['puffs','earmuffs',.6],['afro','cat',.6],['fade','crown',.6],['fade','antlers',.6],['spiky','cat',.6],['afro','icecrown',.6],['puffs','tophat',2.6],['afro','beanie',2.6],['afro','goggles',1.3],['undercut','none',3.14]].map(c=>({look:Object.assign({hairStyle:c[0],grade:3},c[1]==='goggles'?{faceItem:c[1]}:{hat:c[1]}),turn:c[2],label:c[0]+' + '+c[1]})))", 5, 260, 260, "The ten worst pairs")
    out["try"] = (os.environ.get("CELLS", "[]"), 8, 165, 165, "try")
    return out

def save(url, path):
    with open(path, "wb") as fh: fh.write(base64.b64decode(url.split(",", 1)[1]))

# The most of a hat that hair may hide, in percent (the worst of front, side, back and above). An open crown always hides its own far side.
MOST = {"earmuffs": 33, "cat": 33, "antlers": 33, "tophat": 30, "crown": 45, "icecrown": 60, "aurora_crown": 60, "halo": 15}
CAP = 15            # any hat not named above
TWINS = ("puffs", "buns", "spacebuns")      # a band goes in FRONT of these (the owner's decision), so from behind they rightly hide it
DAYLIGHT = 0.05     # the tallest gap between a hat and the hair, as a share of the head's height
THIN = 0.006        # the thinnest hair over the scalp, head units (the head is 0.6 high)
GRIP = 0.03
LONG = ("long", "wavy", "halfup", "spacebuns", "bob")

def check(b, grades):
    """Prints and returns every problem."""
    bad, hair, hats, n = [], b.ev("FIT.HAIR"), b.ev("FIT.HATS"), 0
    def no(what): bad.append(what); print("  WRONG", what)
    for g in grades:
        for h in hair:
            for hat, r in zip(hats, b.ev(f"FIT.HATS.map(t=>FIT.look({{hairStyle:'{h}',hat:t,grade:{g}}}))")):
                n += 1; hide = [v for i, v in enumerate(r["hide"]) if not (i == 2 and h in TWINS and hat in ("earmuffs", "cat", "antlers"))]
                why = ([f"{max(hide)}% of it is hidden by hair"] if max(hide) > MOST.get(hat, CAP) else []) + ([f"it floats ({r['gap']:.2f} of the head)"] if r["gap"] > DAYLIGHT and hat != "halo" else [])
                if why: no(f"{hat} on {h}, grade {g}: " + ", ".join(why))
        for h in LONG:
            for pack, r in zip(b.ev("SD.Kid.LOOK.backpacks.map(x=>x[0]).filter(x=>x!=='none')"), b.ev(f"SD.Kid.LOOK.backpacks.map(x=>x[0]).filter(x=>x!=='none').map(p=>FIT.look({{hairStyle:'{h}',backpack:p,grade:{g}}},1))")):
                n += 1
                if min(r["hide"]) > 45: no(f"{pack} pack under {h} hair, grade {g}: {min(r['hide'])}% of it is hidden")
    for h in hair:
        t = min(b.ev(f"[FIT.thinnest('{h}','girl'),FIT.thinnest('{h}','boy')]")); n += 1
        if t < THIN: no(f"{h}: scalp shows through (hair is {t} thick)")
    for hat in hats:
        n += 1
        if b.ev(f"FIT.browsHidden('{hat}')"): no(f"{hat} covers the eyebrows")
    for ride in ("snowmobile", "reindeer"):
        for g in GRADES:
            for side in (0, 0.13):
                if side and ride == "reindeer": continue
                n += 1; d = b.ev(f"FIT.grip('{ride}',{g},{side})")
                if d > GRIP: no(f"{ride}, grade {g}: a hand is {d} away from its grip")
    print(f"fit: {n} cases, {len(bad)} wrong"); return bad

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--sheets"); ap.add_argument("--only", default=""); ap.add_argument("--all", action="store_true")
    a = ap.parse_args(); bad = []
    with driver.Browser({"w": 1000, "h": 700}) as b:
        if not b.wait_for("window.SD&&SD.App&&SD.Kid&&SD.Pets&&SD.Rides", 60): sys.exit("the game did not load")
        b.ev(open(os.path.join(ROOT, "tools/fitcheck.js"), encoding="utf-8").read() + ";1")
        if a.sheets:
            os.makedirs(a.sheets, exist_ok=True); only = [x for x in a.only.split(",") if x]
            for name, (js, cols, cw, ch, title) in sheets(b).items():
                if (only and not any(name.startswith(o) for o in only)) or (name == "try" and not only): continue
                save(b.ev(f"FIT.sheet({js},{cols},{cw},{ch},{json.dumps(title)})"), os.path.join(a.sheets, name + ".jpg"))
        else: bad = check(b, GRADES if a.all else [1, 5])
        for e in b.errors(): print(e); bad.append(e)
    for x in bad: driver.RUN.fail(x)
    driver.check(True)
    sys.exit(1 if bad else 0)
driver.main(main)
