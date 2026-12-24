#!/usr/bin/env python3
"""Ice skating: a gate is an answer only when the child chose the way into it.

Usage:  python3 tools/test_skate_gates.py [rounds of each kind and frame length, 2]        about 3 minutes. Exit 1 when a check fails.
The skater starts where a wrong gate stands exactly in the way. Taps and keys are real ones, but the clock stands still between
them and this test makes every frame, so a busy computer changes nothing. "Just before" = the next frame leads into the gate.
Each kind runs with frames of 16, 50 and 100 ms, and with 16 ms and one of 300 ms at the crossing.
  tap      a tap on the right gate counts as right, though a wrong one is crossed on the way
  key      steering by key into a wrong gate is an answer, and a wrong one
  ice      so is a tap on the ice behind a wrong gate
  back     a gate that was only crossed counts when the child leaves it and steers back into it
Not an answer (nothing is recorded):
  change   tapped the right gate, and takes the keys inside the wrong one on the way
  late     the same just before the wrong one
  keytap   steers by key, and taps the ice elsewhere just before the gate
  brake    steers by key, and pushes the other way just before the gate
  drag     a finger on the pad of the right gate slides off it just before the wrong one
  glide    still gliding from before the question when the gate comes
"""
import os, sys, types
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, smoke, test_payouts
from qa import driver
from shot import MV, DN, UP

TIMES = int(sys.argv[1]) if len(sys.argv) > 1 else 2
FRAMES = [("16 ms", 16, 16), ("50 ms", 50, 50), ("100 ms", 100, 100), ("one of 300 ms", 16, 300)]      # usual frame, frame at the crossing
ANCHOR = "      function reportTestState() {"
# only the served copy: where the skater is, put them somewhere, and give them a push
test_payouts.PATCH = {"js/games/skating.js": [(ANCHOR, "      window.__skate=()=>({x:kx,z:kz,vx,vz,put(x,z,a,b){kx=prevKx=x;kz=prevKz=z;vx=a||0;vz=b||0;hasTarget=false}});\n" + ANCHOR)]}
shot.Handler = test_payouts.Handler
PAGE = r"""(function(){
 const api=()=>SD_SKATE_TEST.api,S=()=>window.__skate(),far=(p,g)=>Math.hypot(g.x-p.x,g.z-p.z),scr=(x,y,z)=>{const s=SD.E.toScreen(new THREE.Vector3(x,y,z));return[s.x,s.y]};
 const clear=(p,not)=>api().gates().every(g=>g.index===not||far(p,g)>2.9),onIce=(s)=>document.elementFromPoint(s[0],s[1])===SD.E.renderer.domElement;
 let w=null,r=null,d=null;
 /* r = the right gate, w = a wrong one, d = the way through it. The skater stands 3 steps before w: on the line to r, on a line
    along an arrow key, or on the line from the middle */
 window.__place=function(way){const G=api().gates();r=G.find(g=>g.correct);
  for(w of G.filter(g=>!g.correct)){const L=far(w,r),W=Math.hypot(w.x,w.z);
   for(d of way==='right'?[[(r.x-w.x)/L,(r.z-w.z)/L]]:way==='key'?[[1,0],[-1,0],[0,1],[0,-1]]:[[w.x/W,w.z/W]]){
    const p={x:w.x-3*d[0],z:w.z-3*d[1]};if(Math.hypot(p.x,p.z)<12.2&&clear(p)){S().put(p.x,p.z);return true}}}
  return false};
 window.__key=()=>Math.abs(d[0])>Math.abs(d[1])?(d[0]>0?'ArrowRight':'ArrowLeft'):(d[1]>0?'ArrowDown':'ArrowUp');
 window.__dist=()=>far(S(),w);
 // the same measure as the game's: is the skater in the opening of w, after t more seconds on this course (still gaining speed)?
 window.__inside=function(t){const s=S(),V=Math.hypot(s.vx,s.vz),f=V>1?Math.min(9.2,V+(9.2-V)*5.3*t)/V:1;s.vx*=f;s.vz*=f;const ry=Math.atan2(-w.x,-w.z+2.5),c=Math.cos(-ry),n=Math.sin(-ry),x=s.x+s.vx*t-w.x,z=s.z+s.vz*t-w.z;return Math.abs(x*c-z*n)<=1.4&&Math.abs(x*n+z*c)<=.95};
 window.__sign=function(pad){const s=scr(r.x,pad?.05:2.6,r.z),v=(g)=>Math.hypot(SD.E.camera.position.x-g.x,SD.E.camera.position.z-g.z);
  const hid=api().gates().some(g=>{if(g.correct||v(g)>v(r))return false;const o=scr(g.x,2.6,g.z);return Math.abs(o[0]-s[0])<150&&Math.abs(o[1]-s[1])<170});
  return hid||!onIce(s)?null:s};
 /* a free place on the ice, seen from w to the side of the way or back, that no sign covers */
 window.__ice=function(){const s=S();for(const a of [1.57,-1.57,2.2,-2.2,3.14])for(const R of [4,5.5,7]){const c=Math.cos(a),n=Math.sin(a),p={x:w.x+R*(d[0]*c-d[1]*n),z:w.z+R*(d[0]*n+d[1]*c)};
   if(Math.hypot(p.x,p.z)>11||!clear(p))continue;const q=scr(p.x,.02,p.z);if(!onIce(q))continue;
   if(api().gates().every(g=>{const o=scr(g.x,2.2,g.z);return Math.abs(o[0]-q[0])>130||Math.abs(o[1]-q[1])>170}))return q}
  return null};
 window.__push=()=>{S().put(S().x,S().z,d[0]*8,d[1]*8)};
 window.__recs=[];const rec=SD.Q.record;SD.Q.record=function(q,ok){__recs.push(!!ok);return rec.apply(this,arguments)}})();0"""
OTHER = {"ArrowLeft": "ArrowRight", "ArrowRight": "ArrowLeft", "ArrowUp": "ArrowDown", "ArrowDown": "ArrowUp"}
bad = []

class NoWay(Exception): """This question's gates do not stand as the check needs them."""

def main():
    run = smoke.Run(types.SimpleNamespace(root="", browser=None, play=5), lambda stage, text: bad.append(f"{stage}: {text}"))
    run.stage = "skating"; run.town(); b = run.b; b.ev("SD.save.settings.sound=false;0"); b.ev(PAGE)
    def key(name, down): b.call("POST", "/actions", {"actions": [{"type": "key", "id": "kb", "actions": [{"type": "keyDown" if down else "keyUp", "value": shot.KEYS[name]}]}]})
    def tap(at):
        if not at: raise NoWay
        b.click(*at)
    def go(ms, until, most=6000):
        """Frames of that length until something is true (or an answer is recorded). False when it never was."""
        return b.ev(f"(function(){{for(let t=0;t<{most};t+={ms}){{if(__recs.length)return false;if({until})return true;__step({ms})}}return false}})()")
    def one(kind, ms, slow):
        # playbot.py would switch the autopilot on with every question: here nobody steers but this test
        b.ev("window.__turbo=true;window.__frozen=false;window.SD_SKATE_TEST={get steer(){return null},set steer(v){}};SD.save.player.haste=undefined;SD.save.player.pendingRemediation=null;0")
        b.ev("SD.App.startGame('skating');(function f(){if(SD.Games.current()==='skating'&&SD_SKATE_TEST.api&&SD_SKATE_TEST.api.gates().length>1&&!document.getElementById('fade').classList.contains('on'))window.__frozen=true;else setTimeout(f,30)})();0")
        run.need("window.__frozen", 60, "the first gates")
        b.ev("window.__turbo=false;for(let i=0;i<30;i++)__step(33);__recs.length=0;0")
        held = None; before, inside, past = f"__inside({min(slow, 100) / 1000})", "__inside(0)", "__dist()>2.3"
        try:
            if not b.ev("__place('%s')" % {"key": "key", "brake": "key", "keytap": "key", "ice": "out"}.get(kind, "right")): raise NoWay
            b.ev("for(let i=0;i<40;i++)__step(33);0")      # the camera comes after
            k = b.ev("__key()")
            if kind in ("tap", "change", "late", "back"): tap(b.ev("__sign()"))
            elif kind in ("key", "brake", "keytap"): key(k, True); held = k
            elif kind == "ice": b.ev("(s=>{const G=SD_SKATE_TEST.api.gates(),w=G.reduce((a,g)=>Math.hypot(g.x-s.x,g.z-s.z)<Math.hypot(a.x-s.x,a.z-s.z)?g:a),L=Math.hypot(w.x,w.z);SD_SKATE_TEST.api.skateTo(w.x*(1+2/L),w.z*(1+2/L))})(__skate());0")
            elif kind == "drag":
                at = b.ev("__sign(true)")
                if not at: raise NoWay
                b.pointer([MV(*at), DN]); held = "finger"
            elif kind == "glide": b.ev("__push();0")
            if not go(ms, inside if kind in ("change", "back") else before):
                got = b.ev("__recs.slice()")
                if got and kind not in ("key", "ice", "brake", "keytap"): return got      # an answer nobody gave
                raise NoWay      # by key or on the ice, one long frame led right into the gate: that is a real answer
            if kind in ("change", "late", "back"): key(k, True); held = k
            elif kind == "brake": key(k, False); held = OTHER[k]; key(held, True)
            elif kind == "keytap": key(k, False); held = None; tap(b.ev("__ice()"))
            elif kind == "drag":
                at = b.ev("__ice()")
                if not at: raise NoWay
                b.pointer([MV(*at)])
            b.ev(f"__step({slow});0")
            if kind in ("tap", "key", "ice"): go(ms, "false")
            else: go(ms, past, 2500)
            if kind == "back" and not b.ev("__recs.length"):
                key(held, False); held = OTHER[k]; key(held, True); go(ms, "false", 2500)
            return b.ev("__recs.slice()")
        except NoWay: return None
        finally:
            if held == "finger": b.pointer([UP])
            elif held: key(held, False)
            b.ev("window.__turbo=true;window.__frozen=false;SD.Games.quit();0")
            run.need("SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&!document.getElementById('fade').classList.contains('on')", 60, "the town")
    for kind, want in (("tap", [True]), ("key", [False]), ("ice", [False]), ("back", [False]), ("change", []), ("late", []), ("keytap", []), ("brake", []), ("drag", []), ("glide", [])):
        for name, ms, slow in FRAMES:
            got, tries = [], 0
            while len(got) < TIMES and tries < TIMES * 12:
                tries += 1; x = one(kind, ms, slow)
                if x is not None: got.append(x)
            good = len(got) == TIMES and all(x == want for x in got)
            print(("ok    " if good else "FAIL  ") + f"{kind}, frames of {name}: wanted {want} each time, got {got}", flush=True)
            if not good: bad.append(f"{kind} ({name})")
    run.check(); run.close()
    if test_payouts.MISSED: bad.append("the opening in skating.js is gone: " + test_payouts.MISSED[0])
    print("FAIL: " + "; ".join(bad) if bad else "PASS"); sys.exit(1 if bad else 0)

if __name__ == "__main__": driver.main(main)
