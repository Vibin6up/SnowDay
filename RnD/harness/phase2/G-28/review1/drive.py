#!/usr/bin/env python3
"""G-28 review 1: hands-on cases for the sled. python3 drive.py CLONE case[,case] [--throttle N]
Opens sled.js read-only the way tools/test_sled_slope.py does (a served opening, files on disk untouched)."""
import sys, os, time, types, json
ROOT=os.path.abspath(sys.argv[1]); sys.path.insert(0, ROOT+"/tools")
import shot, smoke, test_payouts
THR=float(sys.argv[sys.argv.index("--throttle")+1]) if "--throttle" in sys.argv else 1
A="      const report = (extra) => { if (HOOK)"
OPEN=(A,"      window.__slope={obs,fl,gates,finish,cv:E.renderer.domElement,get gx(){return gx},get rowZ(){return rowZ},get rs(){return rs},get phase(){return phase},get v(){return v},get sx(){return sx},get tx(){return tx},get aim(){return aim},get goReq(){return goReq},get steered(){return steered},get T(){return T},get readT(){return readT},get askT(){return askT},get goAt(){return goAt},get nFlakes(){return nFlakes},get flLeft(){return flLeft},put(x){sx=tx=x;vx=0},get right(){return rightLane},get nAns(){return nAns},get round(){return roundI},SZ,SIGN_Y,rig:null};\n"+A)
test_payouts.PATCH={"js/games/sled.js":[OPEN]}; shot.Handler=test_payouts.Handler
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"shots"); os.makedirs(OUT,exist_ok=True)
run=smoke.Run(types.SimpleNamespace(root="",browser=None,play=5), lambda s,t: print("PROBLEM",s,t[:300],flush=True))
run.stage="sled"; run.town(); b=run.b
b.ev("SD.save.settings.sound=false;window.__recs=[];(r=>{SD.Q.record=function(q,ok,ms){__recs.push([!!ok,ms,window.__slope?+__slope.sx.toFixed(1):0]);return r.apply(this,arguments)}})(SD.Q.record);0")
if THR>1: b.cdp("Emulation.setCPUThrottlingRate",{"rate":THR})
recs=lambda:b.ev("__recs.slice()")
def start(grade=3,slope=None,go=True):
    own='["skis","ride:skis","snowboard","ride:snowboard"]'
    b.ev(f"SD.save.settings.unlockAllGames=false;SD.save.player.grade={json.dumps(grade)};SD.save.player.owned={own};SD.save.player.haste=undefined;SD.save.player.pendingRemediation=null;SD.save.player.skillStreaks={{}};__recs.length=0;window.__slope=null;0")
    run.start("sled"); run.need("window.__slope&&document.getElementById('sledPick')",60,"picker"); time.sleep(.6)
    if slope is not None: b.ev(f"document.querySelectorAll('#sledPick .sl-card')[{slope}].click();0")
    if go: b.ev("document.querySelector('#sledPick .btn').click();0")
def leave(): b.ev("SD.Games.quit();0"); run.in_town()
def ask(t=60): return b.wait_for("__slope.rs==='ask'",t)
def ready(t=60): return b.wait_for("__slope.rs==='ask'&&!document.querySelector('#actions').hidden",t)
GATE="(function(i){const S=__slope,v=new THREE.Vector3();S.gates[i].grp.getWorldPosition(v);v.y+=S.SIGN_Y*S.gates[i].sc;const p=SD.E.toScreen(v);return[p.x,p.y]})"
# a point of the coloured line on the snow in front of gate i, u = 0 near the gate .. 1 at its near end
LANE="(function(i,u){const S=__slope,G=S.gates[i],v=new THREE.Vector3(0,0,0);v.set(0,(0.4+14*u)*0.33+.03,0.4+14*u);G.grp.localToWorld(v);const p=SD.E.toScreen(v);return[p.x,p.y]})"
st=lambda:b.ev("({rs:__slope.rs,go:__slope.goReq,aim:__slope.aim,tx:+__slope.tx.toFixed(1),sx:+__slope.sx.toFixed(1),n:__slope.nAns,right:__slope.right,row:+__slope.rowZ.toFixed(0),round:__slope.round})")
def case_race():
    "a steering tap that lands in the first moments of a question"
    for i in range(6):
        start(); b.wait_for("__slope.phase==='run'",20)
        # finger goes down as steering just before the question and comes up right after it; real pointer events, in the page's own clock
        b.ev("""window.__hit=null;(()=>{const S=__slope,c=S.cv,ev=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,pointerId:1,pointerType:'touch',isPrimary:true,bubbles:true,button:0,buttons:t==='pointerup'?0:1}));
          const f=()=>{if(S.rs==='ask'&&S.T-S.askT>=.25){const p=%s(S.nAns-1);ev('pointerdown',p[0],p[1]);ev('pointerup',p[0],p[1]);__hit=[+(S.T-S.askT).toFixed(2),S.goReq,S.aim];return}requestAnimationFrame(f)};f()})();0"""%GATE)
        b.wait_for("__hit",30); print("race",b.ev("__hit"),"readT-askT",b.ev("+(__slope.readT-__slope.askT).toFixed(2)"),flush=True); b.wait_for("__recs.length",15); print("   recorded",recs()); leave()
def case_lane():
    "a tap on the snow just ahead of the sled, on a gate's coloured line, while reading"
    for u in (.5,.95):
        start(); ready(); time.sleep(.5); i=b.ev("__slope.nAns-1"); x,y=b.ev(f"{LANE}({i},{u})"); s=b.ev("(()=>{const p=SD.E.toScreen(new THREE.Vector3(__slope.sx,SD.E.camera.position.y-6,__slope.SZ));return[innerWidth,innerHeight,p.x,p.y]})()")
        if u==.5: b.shot(OUT+"/ask_lane.jpg")
        b.click(x,y); time.sleep(.15); print("lane tap u",u,"at",[round(x),round(y)],"screen/sled",s,st(),flush=True); b.wait_for("__recs.length",10); print("   recorded",recs()); leave()
def case_go():
    "Go pressed on every question without ever steering or choosing"
    for g in (1,3,5):
        start(g); 
        for q in range(3):
            if not ready(): print("no question"); break
            time.sleep(.3); s0=st(); b.key("ArrowUp",50); time.sleep(.3); s1=st(); print("go, never steered: grade",g,"question",q+1,"answers",s0["n"],"sled at",s0["sx"],"->",s1["rs"],s1["go"],"aim",s1["aim"],flush=True)
            if s1["rs"]=="ask" and not s1["go"]: b.ev(f"0"); x=b.ev(f"{GATE}(0)"); b.click(*x)
            n=q+1; b.wait_for(f"__recs.length>={n}",15)
        print("   recorded",recs()); leave()
def case_multi():
    "double tap; tap A then B; tap A then key; tap after the choice"
    for kind in ("double","AB","key-after","snow-after"):
        for i in range(2):
            start(); ready(); time.sleep(.4); r=b.ev("__slope.right"); n=b.ev("__slope.nAns"); w=0 if r else n-1
            if kind=="double": p=b.ev(f"{GATE}({r})"); b.click(*p); b.click(*p)
            if kind=="AB": b.click(*b.ev(f"{GATE}({w})")); b.click(*b.ev(f"{GATE}({r})"))
            if kind=="key-after": b.click(*b.ev(f"{GATE}({r})")); b.key("ArrowLeft",30)
            if kind=="snow-after": b.click(*b.ev(f"{GATE}({r})")); time.sleep(.1); b.click(b.ev("innerWidth")*.05,b.ev("innerHeight")*.8)
            b.wait_for("__recs.length",12); time.sleep(.5); print(kind,"right lane",r,"wrong first",w,"recorded",recs(),flush=True); leave()
def case_early():
    "Go by key at once, then steer to the right gate while the gates come"
    for i in range(3):
        start(); ask(); r=b.ev("__slope.right"); b.ev("__slope.put(__slope.gx[0]);0"); b.key("ArrowRight",20); b.key("Enter",30); g=b.ev("__slope.goReq")
        # steer by key toward the right gate
        t=time.time()
        b.wait_for("__recs.length",12); print("early Go",g,"right",r,"read time s",b.ev("+(__slope.readT-__slope.askT).toFixed(2)"),"recorded [ok, ms, x]",recs(),"hasty list",b.ev("JSON.stringify(SD.save.hasteOf())"),flush=True); leave()
def case_stall():
    "tapping the two outer gates by turns while they come: can the approach be held, what piles up, what is there to pick up"
    start(); ready(); f0=b.ev("__slope.nFlakes")
    b.ev("""window.__pile=0;window.__held=0;(()=>{const S=__slope,G=SD.E.pointerHandler;let i=0;const t0=S.T;window.__h=setInterval(()=>{if(S.rs==='after'||S.T-t0>25){clearInterval(__h);__held=S.T-t0;return}
      i^=1;const g=S.gates[i?0:S.nAns-1].grp,e=(type)=>({type,x:500,y:300,ground:()=>null,hit:()=>({object:g.children[0]})});G(e('down'));G(e('up'));
      const z={};S.obs.concat(S.fl).forEach(o=>{if(o.on){const k=Math.round(o.z);z[k]=(z[k]||0)+1}});__pile=Math.max(__pile,...Object.values(z))},350)})();0""")
    b.wait_for("__held",60); print("stall: approach held for",b.ev("+__held.toFixed(1)"),"s; most things at one distance",b.ev("__pile"),"state",st(),"flakes",f0,"->",b.ev("__slope.nFlakes"),"recorded",recs(),flush=True); leave()
def case_wait():
    "a child who reads for 60 s: bumps, flakes, coins; and what the slope does to them"
    start(); ready(); n0=b.ev("__slope.nFlakes"); x0=b.ev("__slope.sx"); time.sleep(40); print("waited 40 s:",st(),"sled moved",round(b.ev("__slope.sx")-x0,2),"flakes",n0,"->",b.ev("__slope.nFlakes"),"recorded",recs(),flush=True); b.shot(OUT+"/wait40.jpg"); leave()
def case_slow():
    "choose the right gate by tap, by key and by button when frames are few"
    for kind in ("tap","key"):
        good=tot=0; ms=[]
        for g,sl in ((1,0),(3,1),(5,2)):
            start(g,sl)
            for q in range(5):
                if not ready(120): print("no question",st()); break
                time.sleep(.4); r=b.ev("__slope.right")
                if kind=="tap": b.click(*b.ev(f"{GATE}({r})"))
                else: b.ev(f"__slope.put(__slope.gx[{r}]*.85);0"); b.key("Enter",60)
                b.wait_for(f"__recs.length>={q+1}",60)
            R=recs(); tot+=5; good+=sum(1 for x in R if x[0]); extra=len(R)-5; print(kind,"grade",g,"slope",sl,"right",sum(1 for x in R if x[0]),"of",len(R),"fps",b.ev("Math.round(SD.E.fps||0)"),flush=True); leave()
        print(kind,"total",good,"of",tot,flush=True)
def case_look():
    for g,sl in (("K",0),(0,0),(1,0),(3,1),(5,2)):
        start(g,sl,go=False); time.sleep(1.2); b.shot(f"{OUT}/pick_{g}_{sl}.jpg"); txt=b.ev("document.body.innerText"); b.ev("document.querySelector('#sledPick .btn').click();0"); ok=ready(); time.sleep(4); b.shot(f"{OUT}/ask_{g}_{sl}.jpg"); print("look",g,sl,ok,st(),b.ev("document.getElementById('bannerText').textContent"),"player grade",b.ev("SD.save.player.grade"),flush=True)
        import re; print("   grade words shown:",re.findall(r"(?i)grade ?\w*|kindergarten|\bK\.\w+",txt+b.ev("document.body.innerText"))[:5]); leave()
def case_calm():
    "calm mode (sensoryCalm) and normal: a jump, a Go, a wrong gate: how far the picture swings"
    for calm in (False,True):
        b.ev("SD.save.updateAccess(SD.save.player,{sensoryCalm:%s});0"%json.dumps(calm)); start(5,2); ready()
        b.ev("""window.__m={fov:[99,0],roll:0,spin:0,streak:0};window.__mi=setInterval(()=>{const c=SD.E.camera,r=__slope.rig,m=__m;m.fov=[Math.min(m.fov[0],c.fov),Math.max(m.fov[1],c.fov)];m.roll=Math.max(m.roll,Math.abs(c.up.x));},16);0""")
        for q in range(3):
            ready(); r=b.ev("__slope.right"); n=b.ev("__slope.nAns"); b.click(*b.ev(f"{GATE}({r if q!=1 else (r+1)%n})")); b.wait_for(f"__recs.length>={q+1}",20); time.sleep(.15)
            if q==0: b.shot(OUT+f"/right_calm{int(calm)}.jpg")
        print("calm",calm,"reduceMotion",b.ev("SD.E.reduceMotion"),b.ev("JSON.stringify(__m)"),recs(),flush=True); b.ev("clearInterval(__mi)"); leave()
    b.ev("SD.save.updateAccess(SD.save.player,{sensoryCalm:false});0")
def case_leak():
    "five rides one after the other: what the graphics card still holds in town after each"
    for i in range(6):
        start(3,1); ready(); b.click(*b.ev(f"{GATE}(0)")); b.wait_for("__recs.length",20); time.sleep(2); inside=b.ev("SD.E.renderer.info.memory.geometries"); leave(); time.sleep(2)
        print("ride",i+1,"in game geometries",inside,"back in town",b.ev("JSON.stringify([SD.E.renderer.info.memory.geometries,SD.E.renderer.info.memory.textures,SD.E.renderer.info.programs.length])"),flush=True)
def case_obst():
    "Go at once by key, then steer by hand: do trees knock the sled out of the gate it is steered at"
    miss=0;n=0
    for g,sl in ((1,0),(3,1),(5,2))*2:
        start(g,sl)
        for q in range(5):
            ask(); r=b.ev("__slope.right"); b.ev("__slope.put(__slope.gx[%d]);0"%r); b.wait_for("__slope.T>=__slope.readT",9); b.key("Enter",20); b.key("ArrowRight",15)      # own steering from here
            b.wait_for(f"__recs.length>={q+1}",40); n+=1
        R=recs(); miss+=sum(1 for x in R if not x[0]); print("grade",g,"slope",sl,"wrong",[x for x in R if not x[0]],flush=True); leave()
    print("missed",miss,"of",n)
def case_touch():
    "real touch taps: on the right gate, late, and which parts of the screen commit an answer while a question waits"
    good=0
    for i in range(4):
        start(3,1); ready(); time.sleep(.4); r=b.ev("__slope.right"); b.click(*b.ev(f"{GATE}({r})"),kind="touch"); b.wait_for("__recs.length",12); good+=recs()[:1]!=[] and recs()[0][0]; leave()
    print("touch on the right gate:",good,"of 4",flush=True)
    start(3,1); ready(); time.sleep(.5)
    print("share of a 40 x 20 grid of the snow (below the banner, y 215-600) that commits an answer:",b.ev("""(()=>{const S=__slope,R=new THREE.Raycaster(),gs=S.gates.filter(g=>g.grp.visible).map(g=>g.grp);let n=0,t=0,low=0;for(let i=0;i<40;i++)for(let j=0;j<20;j++){const x=(i+.5)/40*innerWidth,y=215+(j+.5)/20*(innerHeight-215);t++;R.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},SD.E.camera);if(R.intersectObjects(gs,true).length){n++;low=Math.max(low,y)}}return[n,t,'lowest y',Math.round(low)]})()"""),flush=True); leave()
def case_phone():
    "small phone screen"
    b.fit(667,375); start(3,1,go=False); time.sleep(1.5); b.shot(OUT+"/phone_pick.jpg"); b.ev("document.querySelector('#sledPick .btn').click();0"); ready(); time.sleep(2); b.shot(OUT+"/phone_ask.jpg"); r=b.ev("__slope.right"); b.click(*b.ev(f"{GATE}({r})"),kind="touch"); b.wait_for("__recs.length",12); print("phone",recs()); leave()
def case_pause():
    "whiteboard open while the question waits, keys pressed there"
    start(); ready(); b.ev("SD.Whiteboard.open();0"); time.sleep(.5); b.key("Enter",40); b.key("ArrowUp",40); time.sleep(.5); print("board open, Enter and Up pressed:",b.ev("SD.Whiteboard.isOpen()"),st(),recs()); b.ev("SD.Whiteboard.close();0"); time.sleep(1); print("  closed",st()); leave()
for c in sys.argv[2].split(","):
    print("==",c,(globals()["case_"+c].__doc__ or ""),flush=True)
    try: globals()["case_"+c]()
    except Exception as e:
        print("ERROR",repr(e)[:300],flush=True)
        try: leave()
        except Exception: pass
run.check(); run.close(); print("DRIVE DONE")
