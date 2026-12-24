#!/usr/bin/env python3
"""Sled Hill: the gate a child chooses is the answer, and nothing else ever is. (For the rink: tools/test_skate_gates.py.)

Usage:  python3 tools/test_sled_gates.py [--only none,early,...] [--root FOLDER]     about 6 minutes. Exit 1 = a check failed.
  none     Go by key and by button without choosing, on five questions in a row at grades 1, 3 and 5, with the sled right in
           front of a gate: the gates wave, nothing starts, nothing is recorded. With 3 answers, too
  early    a tap on a gate in the first moments of a question (nothing) and before it can have been read (marks it), a finger that was down before it, a key held since before it
  line     a tap on the coloured line on the snow or on the snow itself: marks a gate at most
  choose   each way to choose, from the far side of the slope: exactly one record, and the last choice counts
  twice    double and triple taps on the same spot, 80, 250 and 500 ms apart, at full speed, with every picture 130 ms
           late, and with a freeze of 0.4 s after each tap: on the gate of this question, and across the
           moment the next question comes. One record for each question, and only of a gate that was chosen. The same for
           Enter, a switch button and a Board pick followed by a tap
  late     another gate while the gates come, and in the last moment (then the first choice stands)
  board    an answer picked on the Board, without Go: once, right or wrong, also after a tap on another gate, while the gates
           come, and in the last moment (the Board then offers no answers)
"""
import argparse, os, sys, time, types
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, smoke, test_payouts

OPEN = ("      const report = (extra) => { if (HOOK)", "      window.__slope={gates,get gx(){return gx},get T(){return T},get askT(){return askT},get readT(){return readT},get rowZ(){return rowZ},get rs(){return rs},get phase(){return phase},get aim(){return aim},get go(){return goReq},get sx(){return sx},put(x){sx=tx=x;vx=0},get right(){return rightLane},get nAns(){return nAns},get round(){return roundI},get nextAskT(){return nextAskT},SZ,SIGN_Y,cv:E.renderer.domElement};\n      const report = (extra) => { if (HOOK)")
GATE = "(function(i){const S=__slope,v=new THREE.Vector3();S.gates[i].grp.getWorldPosition(v);v.y+=S.SIGN_Y*S.gates[i].grp.scale.y;const p=SD.E.toScreen(v);return[p.x,p.y]})"
LINE = "(function(i,u){const v=new THREE.Vector3(0,(.4+14*u)*.33+.03,.4+14*u);__slope.gates[i].grp.localToWorld(v);const p=SD.E.toScreen(v);return[p.x,p.y]})"
# a finger on the picture, sent by the page's own clock: when() then what
HELP = "window.__pt=(t,x,y)=>__slope.cv.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,pointerId:1,pointerType:'touch',isPrimary:true,bubbles:true,button:0,buttons:t==='pointerup'?0:1}));window.__when=(f,g)=>{window.__done=false;const i=()=>{if(window.__slope&&f(__slope)){g(__slope);window.__done=true}else requestAnimationFrame(i)};i()};window.__gate=" + GATE + ";window.__tapGate=(i)=>{const p=__gate(i);__pt('pointerdown',p[0],p[1]);__pt('pointerup',p[0],p[1])};"
fails, seen = [], set()
def check(ok, name, info=""):
    print(("ok    " if ok else "FAIL  ") + name + (f"  {info}" if info != "" else ""), flush=True)
    if not ok: fails.append(name)

class Sled:
    def __init__(self):
        self.run = smoke.Run(types.SimpleNamespace(root="", browser=None, play=5), lambda stage, text: check(False, f"{stage}: {text}"))
        self.run.stage = "sled"; self.run.town(); self.b = self.run.b
        self.b.ev(HELP + "SD.save.settings.sound=false;SD.save.settings.unlockAllGames=true;window.__recs=[];(r=>{SD.Q.record=function(q,ok,ms){__recs.push([!!ok,ms]);return r.apply(this,arguments)}})(SD.Q.record);0")
    def start(self, grade=3, slope="pine", ask=True):
        self.b.ev(f"SD.save.player.grade={grade};SD.save.player.haste=undefined;SD.save.player.skillStreaks={{}};SD.save.player.pendingRemediation=null;__recs.length=0;window.__slope=null;0")
        self.run.start("sled"); self.run.need("window.__slope&&document.getElementById('sledPick')", 40, "the slope picker"); time.sleep(.4)
        self.b.ev(f"document.querySelectorAll('#sledPick .sl-card')[{('bunny', 'pine', 'peak').index(slope)}].click();document.querySelector('#sledPick .btn').click();0")
        if ask: self.ready()
    def ready(self):
        self.run.need("__slope.rs==='ask'&&!document.querySelector('#actions').hidden", 60, "a question"); time.sleep(.8); seen.add(self.b.ev("__slope.nAns"))
    def recs(self, n=1, secs=12): self.b.wait_for(f"__recs.length>={n}", secs); time.sleep(.6); return self.b.ev("__recs.slice()")
    def quiet(self, secs=2):
        """How many answers are recorded after a while; -1 when the gates no longer wait."""
        time.sleep(secs); return self.b.ev("__slope.rs==='ask'&&!__slope.go?__recs.length:-1")
    def lanes(self):
        """The right lane and the wrong one farthest from it. The sled is put in front of the wrong one, and the picture comes after it."""
        r, n = self.b.ev("[__slope.right,__slope.nAns]"); w = 0 if r * 2 >= n else n - 1; self.b.ev(f"__slope.put(__slope.gx[{w}]);0"); time.sleep(1); return r, (w if w != r else (r + 1) % n)
    def tap(self, i): self.b.click(*self.b.ev(f"__gate({i})"))
    def button(self):
        at = self.b.ev("(()=>{const x=document.querySelector('#actions button'),r=x&&x.getBoundingClientRect();return x&&[r.x+r.width/2,r.y+r.height/2]})()")
        if at: self.b.click(*at)
    def leave(self): self.b.ev("SD.Games.quit();0"); self.run.in_town()

def none(s):
    for grade, slope in ((1, "bunny"), (3, "pine"), (5, "peak")):
        held, three = 0, 0
        s.start(grade, slope)
        for i in range(5):
            if i: s.ready()
            n = s.b.ev("__slope.nAns"); three += n == 3
            if i % 2 == 0: s.b.ev("__slope.put(__slope.gx[__slope.nAns>>1]);0")      # else: it stands where the last answer left it
            s.b.key("ArrowUp", 50); s.b.key("Enter", 50); s.button(); held += s.quiet(1.2) == i and s.b.ev("__slope.rs==='ask'&&__slope.aim===-1")
            s.b.wait_for("__slope.rs==='ask'", 40); s.tap(s.b.ev("__slope.right")); s.b.wait_for(f"__recs.length>={i + 1}", 12)
        r = s.recs(5); check(held == 5 and len(r) == 5 and all(x[0] for x in r), f"grade {grade}: Go without a choice does nothing, five questions in a row", f"{held} of 5, {three} with 3 answers, records {len(r)}"); s.leave()
    check(3 in seen, "3 answers were among them", str(sorted(seen)))

def early(s):
    for kind, js in (("a tap 0.25 s after the question came", "__when(S=>S.rs==='ask'&&S.T-S.askT>.25,S=>__tapGate(S.nAns-1))"),
                     ("a tap before the question can have been read", "__when(S=>S.rs==='ask'&&S.T-S.askT>1,S=>__tapGate(S.nAns-1))"),
                     ("a finger that was down before the question", "__when(S=>S.phase==='run',S=>{__pt('pointerdown',innerWidth*.6,innerHeight*.7);__when(S=>S.rs==='ask'&&S.T>S.readT+.3,S=>{const p=__gate(S.nAns-1);__pt('pointermove',innerWidth*.6+3,innerHeight*.7);__pt('pointerup',p[0],p[1])})})"),
                     ("a finger that has dragged since before the question", "__when(S=>S.phase==='run',S=>{__pt('pointerdown',innerWidth*.4,innerHeight*.7);__pt('pointermove',innerWidth*.5,innerHeight*.7);__when(S=>S.rs==='ask'&&S.T>S.readT+.3,S=>{__pt('pointermove',innerWidth*.6,innerHeight*.7);__pt('pointerup',innerWidth*.6,innerHeight*.7)})})")):
        good = 0
        for i in range(3):
            s.b.ev("window.__read=window.__read||SD.Q.minReadMs;SD.Q.minReadMs=" + ("()=>3000" if "read" in kind else "__read") + ";0")
            s.start(ask=False); s.b.ev(js + ";0"); s.ready(); marked = "read" in kind
            if marked: s.b.wait_for("__slope.T>__slope.readT", 9)
            good += s.quiet(2) == 0 and (s.b.ev("__slope.aim") >= 0) == marked
            if marked: s.button(); good -= len(s.recs()) != 1       # it is marked, and Go says yes to it
            s.leave()
        check(good == 3, kind + " is no answer", f"{good} of 3")
    s.start(ask=False); s.b.wait_for("__slope.phase==='run'", 9)
    s.b.ev("(()=>{const k=(r)=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',repeat:r,bubbles:true}));k(false);window.__k=setInterval(()=>k(true),40)})();0")
    s.ready(); s.b.key("ArrowUp", 50); check(s.quiet(1.5) == 0 and s.b.ev("__slope.aim") == -1, "a key held since before the question chooses nothing"); s.b.ev("clearInterval(__k);window.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight'}));0"); s.leave()

def line(s):
    for u in (.5, .95):
        s.start(); r, w = s.lanes(); s.b.click(*s.b.ev(f"{LINE}({r},{u})")); n = s.quiet(); check(n == 0, f"a tap on the coloured line ({u}) starts nothing"); s.button(); x = s.recs(); check(x[:1] == [[True, x[0][1]]] if x else False, "  it marked that gate, and Go takes it", str(x)); s.leave()
    s.start(); r, w = s.lanes(); s.b.click(1366 * (.95 if w == 0 else .05), 500); check(s.quiet() == 0 and s.b.ev("__slope.aim") == (1 if w == 0 else s.b.ev("__slope.nAns") - 2), "a tap on the snow marks the next gate on that side"); s.leave()

def choose(s):
    def key_to(goal, go):
        for _ in range(40):
            if s.b.ev("__slope.aim") == goal: break
            s.b.key("ArrowRight" if s.b.ev(f"__slope.gx[{goal}]>__slope.sx") else "ArrowLeft", 120)
        time.sleep(.2); s.b.key(go, 50) if go else s.button()
    def touch(r, w): s.b.click(*s.b.ev(f"__gate({r})"), kind="touch")
    def drag(r, w):
        far = s.b.ev(f"(__slope.gx[{r}]-__slope.gx[{w}])*.55*innerWidth/21.2"); x = 683 - far / 2; s.b.drag((x, 440), (x + far, 440), 8); s.button()
    ways = {"tap": lambda r, w: s.tap(r), "touch": touch, "arrow keys, then Up": lambda r, w: key_to(r, "ArrowUp"), "arrow keys, then the button": lambda r, w: key_to(r, None),
            "a drag, then the button": drag, "one gate, then another": lambda r, w: (s.tap(w), s.tap(r)), "a gate, then a key held to another": lambda r, w: (s.tap(w), s.b.key("ArrowRight" if r > w else "ArrowLeft", 1700))}
    for name, do in ways.items():
        got = []
        for i in range(2): s.start(); r, w = s.lanes(); do(r, w); got.append(s.recs()); s.leave()
        # held to another: any gate on the way may be the last one marked, so only the number is sure unless there are two
        check(all(len(x) == 1 and (x[0][0] or "held" in name) for x in got), f"{name}: one record, the choice", str(got))

# n taps on one spot, ms apart by the clock on the wall (the page's own clock is playbot's, which stands still while the page does);
# frozen = the page stands still for that long after each
TAPS = "window.__real=()=>new Event('x').timeStamp;window.__taps=(x,y,n,ms,frozen)=>{window.__left=n;let t=-1e9;const f=()=>{if(__real()-t<ms)return requestAnimationFrame(f);t=__real();__pt('pointerdown',x,y);__pt('pointerup',x,y);window.__left--;while(__real()-t<frozen);if(window.__left)requestAnimationFrame(f)};f()};0"
def twice(s):
    s.b.ev(TAPS + ";window.__burn=0;window.__rate=0;(()=>{let n=0,t=__real();const f=()=>{const a=__real();while(__real()-a<window.__burn);if(++n===20){__rate=Math.round(20000/(__real()-t));n=0;t=__real()}requestAnimationFrame(f)};f()})();0"); fps = []
    for slow, frozen in ((0, 0), (130, 0), (0, 400)):
        s.b.ev(f"window.__burn={slow};0"); name = f"every picture {slow} ms late" if slow else f"a freeze of {frozen} ms after each tap" if frozen else "full speed"
        for n, ms in ([(2, 80), (2, 250), (2, 500), (3, 80), (3, 250), (3, 500)] if slow else [(2, 500), (3, 80), (3, 250)]):
            s.start(); r, w = s.lanes(); x, y = s.b.ev(f"__gate({r})"); s.b.ev(f"__taps({x},{y},{n},{ms},{frozen});0")
            a = s.recs(1, 40); first = len(a) == 1 and a[0][0]
            # and on, across the moment the next question comes: the first tap just before it, or just after it, where its right-most gate will stand
            b4 = n == 2
            s.b.ev(("__when(S=>S.rs==='idle'&&S.T>S.nextAskT-.12" if b4 else "__when(S=>S.rs==='ask'&&S.round===1") + f",S=>__taps({x},{y},{n},{ms},{frozen}));0")
            s.b.wait_for("__slope.rs==='ask'&&__slope.round===1&&window.__done&&!window.__left", 60); s.b.wait_for("__slope.T>__slope.readT+1.2", 40); fps.append(s.b.ev("__rate"))
            left = s.b.ev("[__slope.rs,__slope.go,__slope.aim]"); k = len(s.b.ev("__recs"))
            q = s.b.ev("__slope.right"); s.tap(q); c = s.recs(2, 40)
            check(first and left == ["ask", False, -1] and k == 1 and len(c) == 2 and c[1][0], f"{name}: {n} taps, {ms} ms apart: one record, the choice; the next question takes none of them", "" if first and k == 1 and len(c) == 2 else f"{a} {left} {c}"); s.leave()
    s.b.ev("window.__burn=0;0"); print("      pictures a second in each:", fps)
    # real mouse: one double click
    s.start(); r, w = s.lanes(); x, y = s.b.ev(f"__gate({r})"); s.b.pointer([shot.MV(x, y), shot.DN, {"type": "pause", "duration": 50}, shot.UP, {"type": "pause", "duration": 200}, shot.DN, {"type": "pause", "duration": 50}, shot.UP]); c = s.recs(); check(len(c) == 1 and c[0][0], "a real double click: one record, the choice", str(c)); s.leave()
    # Enter three times, on the chosen gate and across the next question
    s.start(); s.b.ev("__slope.put(__slope.gx[0]);0"); s.b.key("ArrowLeft", 60); s.b.ev("window.__ent=(n)=>{window.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));if(n>1)setTimeout(()=>__ent(n-1),250)};__ent(3);0"); a = s.recs()
    s.b.ev("__when(S=>S.rs==='idle'&&S.T>S.nextAskT-.12,S=>{__ent(3);window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));setTimeout(()=>window.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight'})),400)});0"); s.b.wait_for("__slope.rs==='ask'&&__slope.round===1&&__slope.T>__slope.readT+1.5", 40)
    check(len(a) == 1 and len(s.b.ev("__recs")) == 1 and s.b.ev("__slope.rs==='ask'&&!__slope.go&&__slope.aim===-1"), "Enter three times and an arrow across the next question: one record, nothing chosen", str(a)); s.leave()
    # a switch button pressed twice, then a tap; a Board pick, then taps on another gate at once
    s.b.ev("SD.save.updateAccess(SD.save.player,{switchScan:1500});0"); s.start(); r, w = s.lanes(); x, y = s.b.ev(f"__gate({w})")
    s.b.ev(f"(()=>{{const x=document.querySelectorAll('#actions button')[{r}];x.click();x.click();setTimeout(()=>__taps({x},{y},2,250,0),80)}})();0"); a = s.recs(); check(len(a) == 1 and a[0][0], "a switch button twice, then taps on another gate: one record, the choice", str(a)); s.leave(); s.b.ev("SD.save.updateAccess(SD.save.player,{switchScan:0});0")
    s.start(); r, w = s.lanes(); s.b.ev("SD.Whiteboard.open();0"); s.run.need("SD.Whiteboard.isOpen()", 15, "the Board"); time.sleep(.6); x, y = s.b.ev(f"__gate({w})")
    s.b.ev(f"document.querySelectorAll('.ws-ans')[{r}].click();setTimeout(()=>{{document.querySelector('.ws-check').click();setTimeout(()=>__taps({x},{y},2,150,0),100)}},200);0"); a = s.recs(); check(len(a) == 1 and a[0][0], "a Board pick, then taps on another gate at once: one record, the pick", str(a)); s.leave()

def late(s):
    good = []
    for i in range(3):
        s.start(); r, w = s.lanes(); s.b.ev(f"__when(S=>S.rs==='gates'&&S.rowZ>S.SZ-20,S=>__tapGate({r}));0"); s.tap(w); x = s.recs(); good.append(len(x) == 1 and x[0][0] and x[0][1] > 900); s.leave()
    check(all(good), "another gate while they come: that one, with the time of that choice", str(good))
    s.start(); r, w = s.lanes(); s.b.ev(f"__when(S=>S.rs==='gates'&&S.rowZ>S.SZ-9.9,S=>__tapGate({r}));0"); s.tap(w); x = s.recs(); check(len(x) == 1 and not x[0][0], "in the last moment: the first choice stands", str(x)); s.leave()

def board(s):
    def pick(ok): s.b.ev("(()=>{const S=__slope,l=[...document.querySelectorAll('.ws-ans')];l[%s].click()})();0" % ("S.right" if ok else "(S.right+1)%S.nAns")); time.sleep(.2); s.b.click(*s.b.ev("(()=>{const r=document.querySelector('.ws-check').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()"))
    def opened(): s.run.need("SD.Whiteboard.isOpen()", 15, "the Board"); time.sleep(1.2)
    def by_hand(): s.b.click(*s.b.ev("(()=>{const r=document.getElementById('bannerBoard').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()")); opened()
    for ok in (True, False):
        s.start(); s.lanes(); by_hand(); n = s.b.ev("__recs.length"); pick(ok); x = s.recs()
        check(n == 0 and len(x) == 1 and x[0][0] == ok and x[0][1] > 1900 and s.b.wait_for("__slope.rs==='ask'&&__slope.round===1", 25), f"a {'right' if ok else 'wrong'} pick on the Board: one record, no Go needed, the time on the Board counts, the next question comes", str(x)); s.leave()
    s.start(); r, w = s.lanes(); by_hand(); s.b.key("Escape"); s.b.key("Escape"); time.sleep(.3); check(s.quiet() == 0 and not s.b.ev("SD.Whiteboard.isOpen()"), "the Board opened and closed again: the question goes on waiting"); s.leave()
    s.start(); r, w = s.lanes(); s.b.ev("__when(S=>S.rs==='gates'&&S.rowZ>S.SZ-22,S=>SD.Whiteboard.open());0"); s.tap(w); opened(); pick(True); x = s.recs(); check(len(x) == 1 and x[0][0], "a gate tapped, then another picked while they come: the pick, once", str(x)); s.leave()
    s.start(); r, w = s.lanes(); s.b.ev("__when(S=>S.rs==='gates'&&S.rowZ>S.SZ-9.9,S=>SD.Whiteboard.open());0"); s.tap(w); opened(); n = s.b.ev("document.querySelectorAll('.ws-ans').length"); s.b.ev("SD.Whiteboard.close();0"); x = s.recs()
    check(n == 0 and len(x) == 1 and not x[0][0], "the Board in the last moment offers no answers, the first choice stands", f"{n} {x}"); s.leave()

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only", default="none,early,line,choose,twice,late,board"); ap.add_argument("--root"); a = ap.parse_args()
    if a.root: shot.ROOT = os.path.abspath(a.root)
    test_payouts.PATCH = {"js/games/sled.js": [OPEN]}; shot.Handler = test_payouts.Handler; s = Sled()
    for name in a.only.split(","):
        print(name, flush=True)
        try: globals()[name](s)
        except (smoke.Fail, RuntimeError) as e: check(False, f"{name}: {str(e)[:200]}"); s.run.close(); s = Sled()
    s.run.check(); s.run.close()
    if test_payouts.MISSED: fails.append("the opening in sled.js is gone: " + test_payouts.MISSED[0])
    print("FAIL: " + "; ".join(fails) if fails else "PASS"); sys.exit(1 if fails else 0)

if __name__ == "__main__": main()
