#!/usr/bin/env python3
"""Sled Hill: is there something on the slope all the way down, and does nothing start before the child says Go?

Usage:  python3 tools/test_sled_slope.py [--only runs,hands] [--runs 3] [--root FOLDER]     about 4 minutes. Exit 1 = a check failed.
  runs    whole runs on a virtual clock at grades 1, 3 and 5 (one slope each), by a quick reader (Go after 2 s), a slow one
          (9 s) and one who thinks for half a minute. A moment is empty when nothing (tree, bump, ramp, flake, moving gate,
          finish) comes at the sled from the next 26 units, which is under 2 s of riding. A quick reader's run may have
          EMPTY_MOST seconds of that in all, and no stretch may be longer than GAP_MOST. The runs also count
          snowflakes and what they pay (20 for a coin) a child who steers for every one: fewer than FLAKES_MOST on average,
          where the third coin starts at 60. Before G-28 it was up to 108.
  hands   real taps and keys: the picker and a question wait for the child; a tapped gate is the answer from the far side
          of the slope and when it is tapped late; Go by button and key; a locked slope; the last slope; one switch
--root with an older version prints the same numbers for it (its autopilot answers after its fixed wait).
"""
import argparse, os, sys, time, types
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot, smoke, test_payouts

EMPTY_MOST, GAP_MOST, FLAKES_MOST = 15, 3, 65
OPEN = ("      const report = (extra) => { if (HOOK)", "      window.__slope={obs,fl,gates,finish,get gx(){return gx},get rowZ(){return rowZ},get rs(){return rs},get phase(){return phase},get v(){return v},get sx(){return sx},put(x){sx=tx=x;vx=0},set tx(x){tx=x;touched=true},get right(){return rightLane},get nAns(){return nAns},SZ,SIGN_Y};\n      const report = (extra) => { if (HOOK)")
test_payouts.PATCH = {"js/games/sled.js": [OPEN]}
SLOPE = {1: "bunny", 3: "pine", 5: "peak"}
WATCH = r"""(function(){let W=null;
 const busy=(S)=>S.rs==='gates'||(S.finish.on&&S.finish.z>S.SZ-40)||S.obs.concat(S.fl).some(o=>o.on&&o.z<=S.SZ+1&&o.z>S.SZ-26);
 window.__run=async function(g,slope,think,seed){let a=seed>>>0;const until=(f,s)=>new Promise(r=>{const t=__vt(),i=setInterval(()=>{if(f()||__vt()-t>s){clearInterval(i);r(!!f())}},100)});
  await until(()=>SD.App.mode==='hub',30);SD.save.player.grade=g;SD.save.player.pendingRemediation=null;SD.save.player.haste=undefined;SD.save.player.skillStreaks={};
  Math.random=()=>{a=(a+0x6d2b79f5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};
  window.__slope=null;const H=window.SD_SLED_TEST={tier:slope,steer:'right',think};SD.App.startGame('sled');await until(()=>window.__slope,30);
  const w={empty:0,gap:0,gapAt:'',ride:0,seen:0},ids=new Set();let last=__vt(),cur=0,t0=0;
  const i=setInterval(()=>{const S=window.__slope,t=__vt(),d=t-last;last=t;if(!S||S.phase!=='run'||SD.E.paused)return;if(!t0)t0=t;w.ride+=d;S.fl.forEach((f,k)=>{if(f.on&&!f._n){f._n=1;w.seen++}else if(!f.on)f._n=0});
   if(S.rs!=='gates'&&!(S.rs==='ask'&&SD_SLED_TEST.go)){let n=null;S.fl.forEach(f=>{if(f.on&&f.z<S.SZ-.5&&f.z>S.SZ-45&&!(S.rs==='ask'&&f.z<S.SZ-28)&&(!n||f.z>n.z))n=f});if(n)S.tx=n.x}      // goes after every flake, all the way down
   if(busy(S))cur=0;else{w.empty+=d;cur+=d;if(cur>w.gap){w.gap=cur;w.gapAt=S.rs+' at '+Math.round(t-t0)+' s'}}},33);
  const ok=await until(()=>H.state&&H.state.extra==='finish'||!SD.Games.running(),400);clearInterval(i);w.ok=ok;w.flakes=H.state.flakes;w.right=H.state.right;
  SD.Games.quit();window.SD_SLED_TEST=undefined;return w};
 window.__setup=function(){SD.E.renderer.render=function(){}}})();"""
fails = []

def check(ok, name, info=""):
    print(("ok    " if ok else "FAIL  ") + name + (f"  {info}" if info != "" else ""), flush=True)
    if not ok: fails.append(name)

def runs(n, judge):
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": 0, "look": look}], "settings": {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}}
    shot.Handler = test_payouts.Handler
    with shot.Browser({"w": 1366, "h": 600, "seed": seed, "inject": playbot.CLOCK + "\n" + WATCH}) as b:
        def need(e, s):
            if not b.wait_for(e, s): sys.exit("FAIL: did not come: " + e)
        need("window.SD&&SD.App&&SD.Games&&window.__setup&&document.querySelector('#playerGrid button')", 60)
        b.ev("window.SD_TOWN_TEST={noIntro:true};__setup();window.__turbo=true;document.querySelector('#playerGrid button').click()")
        need("SD.App.mode==='hub'", 90)
        print("grade slope  Go after   ride s   empty s, average / most   longest stretch            snowflakes: on the slope / caught by a child after every one / coins")
        for think in (2, 9, 30):
            for g, slope in SLOPE.items():
                got = []
                for i in range(n):
                    b.ev(f"window.__r=null;__run({g},'{slope}',{think},{100 * g + i}).then(r=>{{window.__r=r}});0"); need("window.__r", 300); got.append(b.ev("__r"))
                avg = lambda k: sum(x[k] for x in got) / n
                w = max(got, key=lambda x: x["gap"])
                print(f"{g:5} {slope:6} {think:4} s     {avg('ride'):6.0f}   {avg('empty'):6.1f} / {max(x['empty'] for x in got):4.1f}            {w['gap']:4.1f} s ({w['gapAt']})      {avg('seen'):5.0f} / {avg('flakes'):.0f} / {sum(min(3, x['flakes'] // 20) for x in got) / n:.1f}", flush=True)
                if judge:
                    check(avg("flakes") < FLAKES_MOST, f"grade {g}, Go after {think} s: fewer than {FLAKES_MOST} snowflakes caught on average", f"{avg('flakes'):.0f}")
                    check(all(x["ok"] and x["right"] == 5 for x in got), f"grade {g}, Go after {think} s: every run ends with 5 of 5")
                    if think == 2: check(max(x["empty"] for x in got) <= EMPTY_MOST, f"grade {g}: a quick reader has at most {EMPTY_MOST} s of empty slope")
                    check(w["gap"] <= GAP_MOST, f"grade {g}, Go after {think} s: no empty stretch over {GAP_MOST} s")
        for e in b.errors(): check(False, "no page errors", e[:300])

GATE = "(function(i){const S=__slope,v=new THREE.Vector3();S.gates[i].grp.getWorldPosition(v);v.y+=S.SIGN_Y*S.gates[i].sc;const p=SD.E.toScreen(v);return[p.x,p.y]})"
def hands():
    shot.Handler = test_payouts.Handler
    run = smoke.Run(types.SimpleNamespace(root="", browser=None, play=5), lambda stage, text: check(False, f"{stage}: {text}"))
    run.stage = "sled"; run.town(); b = run.b
    b.ev("SD.save.settings.sound=false;window.__recs=[];(r=>{SD.Q.record=function(q,ok,ms){__recs.push([!!ok,ms]);return r.apply(this,arguments)}})(SD.Q.record);0")
    recs = lambda: b.ev("__recs.slice()")
    def start(owned="[]"):
        b.ev(f"SD.save.settings.unlockAllGames=false;SD.save.player.owned={owned};SD.save.player.haste=undefined;SD.save.player.pendingRemediation=null;__recs.length=0;window.__slope=null;0")
        run.start("sled"); run.need("window.__slope&&document.getElementById('sledPick')", 30, "the slope picker"); time.sleep(.8)
    def leave(): b.ev("SD.Games.quit();0"); run.in_town()
    def go(): b.ev("document.querySelector('#sledPick .btn').click();0")
    def question(): return b.wait_for("__slope.rs==='ask'&&!document.querySelector('#actions').hidden", 20)
    far = "(()=>{const S=__slope,x=S.gx[S.right];S.put(x>0?S.gx[0]:S.gx[S.nAns-1]);return S.right})()"
    # an idle child
    start(); b.ev("SD.save.updateAccess&&0"); time.sleep(9); check(b.ev("__slope.phase") == "intro", "the picker waits: nobody is launched after 9 s")
    check(b.ev("document.querySelectorAll('#sledPick .sl-card').length") == 3 and b.ev("document.querySelectorAll('#sledPick .locked').length") == 2, "three cards, two locked for a child with only a sled")
    x, y = b.ev("(()=>{const r=document.querySelectorAll('#sledPick .locked')[0].getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()"); b.click(x, y); time.sleep(.3)
    check("Skis" in b.ev("document.getElementById('bannerText').textContent") and b.ev("__slope.phase") == "intro", "a locked slope says what it needs", b.ev("document.getElementById('bannerText').textContent"))
    b.key("ArrowUp", 60); check(b.wait_for("__slope.phase==='run'", 3) and b.ev("!document.getElementById('sledPick')"), "Up starts the ride, the picker is gone")
    check(question(), "the Go! button comes with the question"); time.sleep(14)
    check(b.ev("__slope.rs") == "ask" and recs() == [], "a question waits: nothing starts after 14 s, nothing is recorded")
    if b.ev("__slope.nAns%2===0"):
        b.ev("__slope.put(0);0"); b.key("ArrowUp", 60); time.sleep(1.5); check(b.ev("__slope.rs") == "ask", "Go between two gates, never steered: the gates wave, nothing starts")
    leave()
    # real taps on a gate, from the other side of the slope
    for kind in ("tap", "late tap", "button", "key"):
        good = 0
        for i in range(3):
            start('["skis","ride:skis","snowboard","ride:snowboard"]'); go(); question(); lane = b.ev(far); time.sleep(.4)
            if kind == "tap": b.click(*b.ev(f"{GATE}({lane})"))
            elif kind == "late tap":      # Go for a wrong gate first, then the right one while they come
                wrong = b.ev("(()=>{const S=__slope;return S.right>0?0:S.nAns-1})()"); b.click(*b.ev(f"{GATE}({wrong})"))
                b.ev("(()=>{const S=__slope,G=SD.E.pointerHandler;window.__late=setInterval(()=>{if(S.rs==='gates'&&S.rowZ>S.SZ-22){clearInterval(__late);const g=S.gates[S.right].grp,e=(type)=>({type,x:500,y:300,ground:()=>null,hit:()=>({object:g.children[0]})});SD.E.pointerHandler(e('down'));SD.E.pointerHandler(e('up'))}},5)})();0")
            else:
                b.ev("__slope.put(__slope.gx[__slope.right]*.9);0")
                if kind == "button": b.click(*b.ev("(()=>{const r=document.querySelector('#actions button').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()"))
                else: b.key("Enter", 60)
            b.wait_for("__recs.length", 9); r = recs(); good += len(r) == 1 and r[0][0]; leave()
        check(good == 3, f"{kind}: the chosen gate is the answer", f"{good} of 3")
    # the last slope, and an arrow key on the picker
    b.ev("SD.save.player.owned=['skis','ride:skis','snowboard','ride:snowboard'];0"); start('["skis","ride:skis","snowboard","ride:snowboard"]')
    first = b.ev("document.querySelector('#sledPick .on .sl-name').textContent"); b.key("ArrowRight", 60); time.sleep(.2); leave()
    start('["skis","ride:skis","snowboard","ride:snowboard"]'); check(b.ev("document.querySelector('#sledPick .on .sl-name').textContent") == "Pine Run" and first == "Bunny Slope", "the easy slope first, then the last one chosen", first); leave()
    # one switch: Space picks what is lit
    b.ev("SD.save.updateAccess(SD.save.player,{switchScan:1500});0"); start()
    check(b.wait_for("SD.Access.isScanning()&&document.querySelector('#sledPick .btn.scan-focus')", 12), "one switch: the picker is scanned"); b.key(" ", 60)
    check(b.wait_for("__slope.phase==='run'", 3), "one switch: Go"); question()
    n = b.ev("__slope.nAns"); check(b.ev("document.querySelectorAll('#actions button').length") == n, "one switch: a button for each gate")
    check(b.wait_for("(()=>{const l=[...document.querySelectorAll('#actions button')];return l[__slope.right]&&l[__slope.right].classList.contains('scan-focus')})()", 15), "one switch: the right one is lit"); b.key(" ", 60)
    b.wait_for("__recs.length", 9); r = recs(); check(len(r) == 1 and r[0][0], "one switch: and it is the answer", str(r)); leave()
    b.ev("SD.save.updateAccess(SD.save.player,{switchScan:0});0")
    run.check(); run.close()

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only", default="runs,hands"); ap.add_argument("--runs", type=int, default=3); ap.add_argument("--root")
    a = ap.parse_args()
    if a.root: shot.ROOT = os.path.abspath(a.root)
    if "runs" in a.only: runs(a.runs, not a.root)
    if "hands" in a.only and not a.root: hands()
    if test_payouts.MISSED: fails.append("the opening in sled.js is gone: " + test_payouts.MISSED[0])
    print("FAIL: " + "; ".join(fails) if fails else "PASS"); sys.exit(1 if fails else 0)

if __name__ == "__main__": main()
