#!/usr/bin/env python3
"""Ice skating: the gate a child taps is the answer, also when the way there leads through another gate.

Usage:  python3 tools/test_skate_gates.py [rounds of each kind, 4]        about 3 minutes. Exit 1 when a check fails.
The skater is put where a wrong gate stands exactly in the way, then real taps and keys do the rest:
  tap      a tap on the right gate counts as right
  key      steering by key through a wrong gate is still an answer, and a wrong one
  ice      so is a tap on the ice behind a wrong gate
  change   a child who crosses a gate on the way to another and then takes the keys has not answered yet
"""
import os, sys, time, types
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, smoke, test_payouts
from qa import driver

TIMES = int(sys.argv[1]) if len(sys.argv) > 1 else 4
test_payouts.PATCH = {k: v for k, v in test_payouts.PATCH.items() if k.endswith("skating.js")}      # only its opening "__skate" (where the skater is)
shot.Handler = test_payouts.Handler
# r = the right gate, w = a wrong one, p = a free place 3 steps before w, with w exactly between p and the goal
PLACE = """(function(kind){const G=SD_SKATE_TEST.api.gates(),r=G.find(g=>g.correct),free=(p)=>Math.hypot(p.x,p.z)<RIM&&G.every(g=>Math.hypot(g.x-p.x,g.z-p.z)>2.6);
 for(const w of G.filter(g=>!g.correct)){
  const from=(dx,dz)=>({x:w.x-3*dx,z:w.z-3*dz}),L=Math.hypot(r.x-w.x,r.z-w.z),W=Math.hypot(w.x,w.z);
  const ways=kind==='tap'||kind==='change'?[[(r.x-w.x)/L,(r.z-w.z)/L]]:kind==='ice'?[[w.x/W,w.z/W]]:[[1,0,'ArrowRight'],[-1,0,'ArrowLeft'],[0,1,'ArrowDown'],[0,-1,'ArrowUp']];
  for(const d of ways){const p=from(d[0],d[1]);if(free(p)){window.__skate().put(p.x,p.z);return{key:d[2],w:[w.x,w.z],behind:[w.x+2*d[0],w.z+2*d[1]]}}}}
 return null})(%r)""".replace("RIM", "12.2")
# Where the sign of the right gate is on the screen now; null when another sign or a button is in front of it
SIGN = """(function(){const r=SD_SKATE_TEST.api.gates().find(g=>g.correct),v=new THREE.Vector3(r.x,2.6,r.z),s=Object.assign({},SD.E.toScreen(v)),d=(g)=>Math.hypot(SD.E.camera.position.x-g.x,SD.E.camera.position.z-g.z);
 const hidden=SD_SKATE_TEST.api.gates().some(g=>{if(g.correct||d(g)>d(r))return false;const o=SD.E.toScreen(new THREE.Vector3(g.x,2.6,g.z));return Math.abs(o.x-s.x)<150&&Math.abs(o.y-s.y)<150});
 return hidden||document.elementFromPoint(s.x,s.y)!==SD.E.renderer.domElement?null:[s.x,s.y]})()"""
bad = []

def main():
    run = smoke.Run(types.SimpleNamespace(root="", browser=None, play=5), lambda stage, text: bad.append(f"{stage}: {text}"))
    run.stage = "skating"; run.town(); b = run.b
    b.ev("SD.save.settings.sound=false;window.__recs=[];(r=>{SD.Q.record=function(q,ok){__recs.push(!!ok);return r.apply(this,arguments)}})(SD.Q.record);0")
    def one(kind):
        """One question. Gives back what was recorded, or None when no gate stood in the way or the right sign could not be tapped."""
        # playbot.py would switch the autopilot on with every question: here nobody steers but this test
        b.ev("window.SD_SKATE_TEST={get steer(){return null},set steer(v){}};SD.save.player.haste=undefined;SD.save.player.pendingRemediation=null;__recs.length=0;0")
        run.start("skating"); run.need("SD_SKATE_TEST.api&&SD_SKATE_TEST.api.gates().length>1", 30, "the first gates"); time.sleep(.8)
        at = b.ev(PLACE % kind)
        if at: time.sleep(1)      # the camera comes after
        tap = at and kind in ("tap", "change") and b.ev(SIGN)
        if at and kind in ("tap", "change") and not tap: at = None
        if at:
            if kind == "tap": b.click(*tap)
            elif kind == "key":
                for _ in range(4):      # few frames a second on a busy computer: a short way for one press
                    if not b.ev("__recs.length"): b.key(at["key"], 700)
            elif kind == "ice": b.ev("SD_SKATE_TEST.api.skateTo(%f,%f);0" % tuple(at["behind"]))
            else:
                b.click(*tap); b.ev("__skate().put(%f,%f);0" % tuple(at["w"])); time.sleep(.05)      # in the middle of the wrong gate
                (x, z), (x2, z2) = at["w"], at["behind"]; x, z = x2 - x, z2 - z      # then on by key, the way the skater was going: back would be a second crossing
                b.key(("ArrowRight" if x > 0 else "ArrowLeft") if abs(x) > abs(z) else ("ArrowDown" if z > 0 else "ArrowUp"), 200)
            if kind == "change": time.sleep(.1)
            else: b.maybe("__recs.length", 6)
        got = b.ev("__recs.slice()"); b.ev("SD.Games.quit();0"); run.in_town()
        return got if at else None
    for kind, want in (("tap", [True]), ("key", [False]), ("ice", [False]), ("change", [])):
        got, tries = [], 0
        while len(got) < TIMES and tries < TIMES * 6:
            tries += 1; x = one(kind)
            if x is not None: got.append(x)
        good = len(got) == TIMES and all(x == want for x in got)
        print(("ok    " if good else "FAIL  ") + f"{kind}: wanted {want} each time, got {got}", flush=True)
        if not good: bad.append(kind)
    run.check(); run.close()
    if test_payouts.MISSED: bad.append("the opening in skating.js is gone: " + test_payouts.MISSED[0])
    print("FAIL: " + "; ".join(bad) if bad else "PASS"); sys.exit(1 if bad else 0)

if __name__ == "__main__": driver.main(main)
