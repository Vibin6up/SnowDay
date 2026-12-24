#!/usr/bin/env python3
"""The first-time tour (js/core/firstrun.js) in a real browser: a new child does the whole of it with the keyboard only,
with the mouse only, by touch on two phone sizes, and with nothing but "Show me". Needs what tools/shot.py needs.

Usage:  python3 tools/test_firstrun.py [--only keyboard,reload] [--shots]
--shots also writes a picture of every step to shots/review/W-12/. Exit code 0 = pass, 1 = fail.

At every step it checks: the words on the card are the words that were sent to be spoken; the card is on the screen and
covers no button of the town and not the thing to press; the gold ring is around that thing, which is on the screen and
gets the tap (nothing lies over it).
"""
import argparse, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot
from qa import driver

LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
VIEWS = ["hello", "walk", "lodge", "map", "pick", "zoom", "yes", "gift", "place", "bye"]
HELPER = r"""
window.__said=[];
window.__hook=function(){const s=SD.A.say;SD.A.say=function(t){__said.push(Array.isArray(t)?t.join(' '):String(t));return s.apply(this,arguments)}};
window.__shown=function(){   // what is wrong with what is on the screen now
  const T=window.SD_TOUR,q=(x)=>document.querySelector(x),bad=[],W=innerWidth,H=innerHeight;if(!T)return {bad:['no tour']};
  const R=(e)=>{if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return r.width?r:null};
  const over=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
  const inside=(r)=>r.left>=-1&&r.top>=-1&&r.right<=W+1&&r.bottom<=H+1;
  const card=R(q('.fr-card')),ring=R(q('.fr-ring')),text=q('.fr-text').textContent,map=!q('#townMap').hidden;
  const line=SD.FirstRun.LINES[T.view==='hello'&&T.again?'again':T.view];
  if(!card)return {bad:['no card']};
  if(text!==line)bad.push('words: '+text);
  if(!__said.includes(line))bad.push('not spoken: '+line);
  if(!inside(card))bad.push('card off the screen');
  if(parseFloat(getComputedStyle(q('.fr-text')).fontSize)<20)bad.push('small print');
  if(!map)document.querySelectorAll('#hud button,#hud .chip,#soundBtn,#dock button,#townCard').forEach(e=>{const r=R(e);if(r&&over(r,card))bad.push('card over '+(e.id||e.className))});
  const goal=['walk','door','place'].includes(T.view),t={hello:'.fr-go',gift:'.fr-go',place:'.fr-ring',bye:'.fr-go',map:'#mapBtn',pick:'.tm-spot[data-id="cocoa"]',yes:'#tcPlay',walk:'.fr-ring',door:'.fr-ring'}[T.view];
  let at=null;
  if(t){const r=R(q(t));if(!r||!inside(r))bad.push('target off the screen');else{
    at=[r.left+r.width/2,r.top+r.height/2];const hit=document.elementFromPoint(at[0],at[1]);
    if(!hit||!hit.closest(t))bad.push('target covered by '+(hit&&(hit.id||hit.className)));
    if(!ring)bad.push('no ring');else if(ring.left>r.left+1||ring.right<r.right-1||ring.top>r.top+1||ring.bottom<r.bottom-1)bad.push('ring not around the target');
    if(!q('.fr-card').contains(q(t))&&over(r,card))bad.push('card over the target');
    if(goal)document.querySelectorAll('#hud button,#soundBtn,#dock button').forEach(e=>{const b=R(e);if(b&&over(b,r))bad.push('ring over '+e.id)});
    if(document.activeElement!==q(t))bad.push('keyboard is on '+(document.activeElement.id||document.activeElement.className||'nothing'))}}
  const sm=R(q('.fr-show'));return {bad,at,show:sm&&[sm.left+sm.width/2,sm.top+sm.height/2]}};
"""


class Test:
    def __init__(self, shots): self.b, self.fails, self.shots, self.name = None, [], shots, ""
    def ok(self, good, what, more=""):
        print(f"  {'ok  ' if good else 'FAIL'}  {what}{'' if good or not more else ': ' + str(more)}", flush=True)
        if not driver.check(good, what): self.fails.append(f"{self.name}: {what} {more}")
        return good
    def close(self):
        if self.b: self.errors(); self.b.close(); self.b = None
    def errors(self):
        bad = [e for e in self.b.errors() if e.startswith(("[PAGE ERROR]", "[console.error]"))] + ["missing " + m for m in self.b.srv.missing]
        self.ok(not bad, "no errors on the page", bad[:3])

    def open(self, name, w=1366, h=768, player=None, settings=None, touch=False, inject=""):
        self.close(); self.name = name; print("\n" + name, flush=True)
        p = {"id": "kid", "name": "Maya", "grade": 1, "subject": "both", "look": LOOK, **(player or {})}
        st = {"v": 3, "sound": True, "music": False, "roamLimit": 0, "quality": "low", **(settings or {})}
        self.b = driver.Browser({"w": w, "h": h, "outDir": os.path.join(shot.ROOT, "shots", "review", "W-12"), "seed": {"players": [p], "settings": st}, "inject": HELPER + inject,
                               "args": ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]})
        if touch: self.b.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
        self.title()
    def title(self):
        self.need("window.SD&&SD.App&&SD.App.mode==='title'&&document.querySelector('#playerGrid button')", "the title", 60)
        self.b.ev("__hook();document.querySelector('#playerGrid button').click();0")
        self.need("SD.App.mode==='hub'&&!document.getElementById('dock').hidden", "the town", 60)
    def reload(self): self.b.ev("window.__old=1;location.reload();0"); self.need("!window.__old", "a fresh page", 30); self.title()
    def need(self, expr, what, secs=30):
        if not self.b.wait_for(expr, secs): raise RuntimeError(f"{what} did not come within {secs} s; tour {self.b.ev('window.SD_TOUR')}, town {self.b.ev('SD.Town.test.state()')}")
    def view(self, w, secs=30): self.need(f"window.SD_TOUR&&SD_TOUR.view==='{w}'&&document.querySelector('.fr-card').getClientRects().length", f"the step '{w}'", secs)

    def look(self, w, pic=""):
        """Wait for a step, let it settle, and check everything about it."""
        self.view(w)
        if w in ("walk", "door", "place"): self.need("!document.querySelector('.fr-ring').hidden&&!document.querySelector('.fr-ring.soon')", "the ring in town")
        time.sleep(0.15 if w == "zoom" else 0.8)
        r = self.b.ev("__shown()")
        if w not in ("lodge", "zoom") or self.b.ev(f"window.SD_TOUR&&SD_TOUR.view==='{w}'"): self.ok(not r["bad"], f"step '{w}'", "; ".join(r["bad"]))
        if pic and self.shots: self.b.shot(f"{pic}-{VIEWS.index(w) + 1 if w in VIEWS else 9}-{w}.jpg", 88)
        return r

    def through(self, how, pic="", stop=None, leave=True):
        """The whole tour. how = keyboard, mouse, touch or show."""
        b = self.b; t0 = time.time()
        for w in ["hello", "walk", "lodge", "map", "pick", "zoom", "yes"]:
            r = self.look(w, pic)
            if w == stop: return
            if w in ("lodge", "zoom"): continue
            if how == "keyboard": b.key("Enter")
            elif how == "show":
                self.need("!document.querySelector('.fr-show').hidden", "the offer to help", 20)
                time.sleep(0.4); r = b.ev("__shown()")
                self.ok(not r["bad"] and r["show"], f"help is offered at '{w}'", "; ".join(r["bad"]))
                self.ok(b.ev("__said.includes(SD.FirstRun.LINES.help)"), "and said"); b.ev("__said=[...Object.values(SD.FirstRun.LINES)].filter(x=>x!==SD.FirstRun.LINES.help);0")
                b.click(*r["show"])
            else: b.click(*r["at"], how)
        self.need("SD.Games.running()&&SD.Games.current()==='cocoa'", "the game"); secs = time.time() - t0
        self.ok(b.ev("!SD.save.player.townSeen.tour||SD.save.player.townSeen.tour.got===15"), "a game was started at its door")
        self.ok(b.ev("!document.querySelector('.fr-card')&&!document.querySelector('.fr-ring')"), "nothing of the tour is left in the game")
        if leave: self.quit_game(); self.last(how, pic)
        return secs
    def quit_game(self):
        self.need("!document.getElementById('fade').classList.contains('on')", "the game's picture"); time.sleep(0.8)
        self.b.ev("document.getElementById('homeBtn').click();0"); self.need("!document.getElementById('confirm').hidden", "the leave question")
        self.b.ev("document.getElementById('cfYes').click();0"); self.need("SD.App.mode==='hub'", "the town again")
    def press(self, w, how, pic=""):
        r = self.look(w, pic)
        if how == "show": self.need("!document.querySelector('.fr-show').hidden", "the offer to help", 20); time.sleep(.4); self.b.click(*self.b.ev("__shown().show"))
        elif how == "keyboard": self.b.key("Enter")
        else: self.b.click(*r["at"], how)
    def last(self, how, pic="", steps=("gift", "place", "bye")):
        was = self.b.ev("JSON.stringify(SD.save.player.porch.spots)")
        for w in steps: self.press(w, how, pic)
        self.need("!window.SD_TOUR&&!document.querySelector('.fr-card')", "the end of the tour")
        if "place" in steps:
            self.ok(self.b.ev("SD.save.player.porch.spots.lawnLeft") == "mini_pine", "the child's first decoration stands in the yard", was)
            self.ok(self.b.ev("SD.save.player.townSeen.tour.done") == 1, "the tour is over and remembered")
        self.ok(self.b.ev("!document.querySelector('.fr-target')&&!document.body.classList.contains('fr-on')&&!SD.Town.tour"), "the screen is as always")

    def quiet(self, what, secs=9):
        """No tour comes, and its file is not even fetched."""
        time.sleep(secs)
        self.ok(self.b.ev("!window.SD_TOUR&&!SD.FirstRun&&!document.querySelector('script[src*=firstrun],link[href*=firstrun]')"), what)


def keyboard(t):
    t.open("Keyboard only, 1366x768"); secs = t.through("keyboard", "1366x768")
    print(f"        from the first word to the game: {secs:.0f} s without waiting for the words")
    t.reload(); time.sleep(9); t.ok(t.b.ev("!window.SD_TOUR&&!SD.FirstRun"), "it does not come again after a reload")
def arrows(t):
    """Walking to the lodge with the arrow keys instead of the ring."""
    t.open("Arrow keys"); t.look("hello"); t.b.key("Enter"); t.look("walk")
    a = t.b.ev("SD.Town.test.state()"); t.b.key("ArrowUp", 1500); c = t.b.ev("SD.Town.test.state()")
    t.ok(abs(a["x"] - c["x"]) + abs(a["z"] - c["z"]) > 3, "the arrow keys walk while the ring has the keyboard"); t.look("walk")
    t.b.ev("SD.Town.test.walkTo('rideshop');0"); t.look("lodge"); t.look("map")
def mouse(t): t.open("Mouse only, 1366x768"); t.through("mouse")
def small(t): t.open("Mouse, 1366x600"); t.through("mouse")
def phone(t):
    t.open("Touch, 390x844", 390, 844, touch=True); t.through("touch", "390x844")
    t.open("Touch, 844x390", 844, 390, touch=True); t.through("touch", "844x390")
    t.open("Touch, a tablet, 768x1024", 768, 1024, touch=True); t.through("touch", "768x1024")
    for w, h in ((640, 360), (667, 375), (844, 390), (932, 430), (360, 640), (390, 844), (768, 1024), (820, 1180), (1024, 768), (1366, 600)):
        t.b.fit(w, h); time.sleep(0.4)
        out = t.b.ev("[...document.querySelectorAll('#dock button')].filter(e=>e.offsetWidth).filter(e=>{const r=e.getBoundingClientRect();return r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight}).map(e=>e.id)")
        t.ok(not out, f"every button of the town is on a screen of {w}x{h}", out)
def show(t):
    t.open("Only Show me, 1366x768"); t.need("SD.FirstRun", "the tour"); t.b.ev("SD.FirstRun.helpAfter=1.5;0"); t.through("show")

def reload(t):
    t.open("A reload at every step")
    for w, step in (("hello", 0), ("walk", 1), ("map", 2), ("door", 3), ("place", 4)):
        t.view(w, 40); t.ok(t.b.ev("SD_TOUR.step") == step, f"at '{w}'")
        t.reload(); t.view(w, 40); t.look(w); t.ok(t.b.ev("SD_TOUR.step") == step, f"'{w}' is there again after a reload")
        if w == "hello": t.b.key("Enter")
        elif w == "walk": t.b.key("Enter")
        elif w == "map":
            t.b.key("Enter"); t.view("pick"); t.reload(); t.look("map"); t.ok(True, "a reload with the Map open asks for the Map again")
            t.b.key("Enter"); t.view("pick"); t.b.key("Enter"); t.view("yes"); t.b.ev("document.getElementById('tcNo').click();0"); t.look("door")
        elif w == "door":
            t.b.key("Enter"); t.look("yes"); t.b.key("Enter"); t.need("SD.Games.running()", "the game"); t.reload()
        else: t.b.key("Enter")
    t.last("keyboard", steps=("bye",)); t.ok(t.b.ev("SD.save.player.porch.spots.lawnLeft") == "mini_pine" and t.b.ev("SD.save.player.townSeen.tour.done") == 1, "over, and the tree stands")

def tap(t, q):
    r = t.b.ev("(()=>{const r=document.querySelector(%s).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()" % json.dumps(q)); t.b.click(*r)
def stop(t, held=1.9):
    r = t.b.ev("(()=>{const r=document.querySelector('.fr-x').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
    t.b.pointer([shot.MV(*r), shot.DN, {"type": "pause", "duration": int(held * 1000)}, shot.UP])
def over(t, what): t.need("!window.SD_TOUR&&!SD.Town.tour&&SD.save.player.townSeen.tour.done===1", what); t.ok(True, what)

def replay(t):
    t.open("Again, from the Map", player={"coins": 40, "stats": {"plays": {"cocoa": 2}}}); t.quiet("a child who has played before is not sent through it")
    t.b.ev("document.getElementById('mapBtn').click();0"); time.sleep(.8)
    if t.shots: t.b.shot("1366x768-map-again.jpg", 88)
    t.ok("Show me around" in t.b.ev("document.getElementById('tmTour').textContent"), "the Map offers it"); tap(t, "#tmTour")
    t.through("mouse", leave=False); t.quit_game(); t.last("mouse", steps=("bye",))
    t.ok(t.b.ev("!SD.save.player.townSeen.tour&&SD.save.player.porch.spots.lawnLeft==='none'"), "a replay writes nothing in the save and gives no second tree")
    t.b.ev("document.getElementById('mapBtn').click();document.getElementById('tmTour').click();0"); t.look("hello")
    tap(t, ".fr-x"); t.need("!window.SD_TOUR&&!SD.Town.tour", "a stop in the middle"); t.ok(True, "a replay is stopped by one tap")
def middle(t):
    """"Show me around" in the middle of the first tour starts that one over; its end is the end."""
    t.open("Asked for in the middle of the first tour"); t.press("hello", "keyboard"); t.look("walk")
    t.b.ev("document.getElementById('mapBtn').click();0"); time.sleep(.5); tap(t, "#tmTour"); t.look("hello"); tap(t, ".fr-x"); over(t, "stopping it ends the first tour too")
    t.reload(); time.sleep(9); t.ok(t.b.ev("!window.SD_TOUR&&!SD.FirstRun"), "and it does not come back")

def grownup(t):
    t.open("A grown-up ends it"); t.look("hello"); tap(t, ".fr-x"); time.sleep(.3)
    t.ok(t.b.ev("!!window.SD_TOUR&&getComputedStyle(document.querySelector('.fr-x small')).visibility==='visible'"), "a short tap only says how")
    stop(t, 0.8); time.sleep(1.2); t.ok(t.b.ev("!!window.SD_TOUR"), "neither does a hold that is too short")
    if t.shots: t.b.shot("1366x768-hold-to-skip.jpg", 88)
    stop(t); over(t, "holding it ends the tour"); t.reload(); time.sleep(9); t.ok(t.b.ev("!window.SD_TOUR&&!SD.FirstRun"), "for good")
    t.open("A grown-up ends it with the keyboard"); t.look("hello"); t.b.ev("document.querySelector('.fr-x').focus();0"); t.b.key("Enter", 1900); over(t, "holding Enter ends the tour")

def own_game(t, g):
    t.b.ev(f"SD.App.startGame('{g}');0"); t.need(f"SD.Games.current()==='{g}'", g); t.quit_game()
def alone(t):
    """A child who goes off to play is not called back again and again."""
    t.open("Playing by oneself"); t.press("hello", "keyboard"); t.look("walk")
    own_game(t, "sled"); t.look("map"); t.ok(t.b.ev("SD.save.player.townSeen.tour.got") == 11, "after a game of their own the lodge and the game are learned, only the Map is left")
    own_game(t, "fishing"); t.look("map"); own_game(t, "sled"); time.sleep(4); over(t, "two more visits without it: the tour has ended quietly")
    t.reload(); time.sleep(9); t.ok(t.b.ev("!window.SD_TOUR"), "for good")
    t.open("Using the Map and the lodge by oneself"); t.press("hello", "keyboard"); t.look("walk")
    t.b.ev("document.getElementById('mapBtn').click();document.querySelector('.tm-spot[data-id=rideshop]').click();0"); t.look("lodge"); t.view("door"); t.ok(t.b.ev("SD.save.player.townSeen.tour.got") == 7, "the Map and the lodge are learned")
    t.open("Walking about"); t.press("hello", "keyboard"); t.look("walk")
    t.b.ev("(()=>{const w=()=>{if(window.SD_TOUR)SD.Town.test.walkTo([[0,-30],[14,-26]][(window.__n=(window.__n||0)+1)%2]).then(w)};w();return 0})()")
    t.need("!window.SD_TOUR", "the end after a while", 150); over(t, "a minute and a half of walking about ends it")

def switches(t):
    t.open("Switched off for the class (this computer's settings)", settings={"firstRunTutorial": False}); t.quiet("it never starts")
    t.open("Switched off for the class (signed in)", inject="window.__cfg=1;document.addEventListener('DOMContentLoaded',()=>{SD.Account={config:{settings:{firstRunTutorial:false}},user:null,onTitle:()=>true,isAccount:()=>false}});")
    t.quiet("it never starts")
    t.open("Switched off in the middle"); t.look("hello"); t.b.key("Enter"); t.view("walk"); t.b.ev("SD.save.settings.firstRunTutorial=false;SD.save.persist(true);0"); t.reload(); t.quiet("it does not go on")
    t.open("Switched off for the class while it shows (the settings come late)"); t.look("hello"); was = t.b.ev("JSON.stringify(SD.save.player.townSeen.tour)")
    t.b.ev("SD.Account={config:{settings:{firstRunTutorial:true}},onTitle:()=>true,isAccount:()=>false};0"); time.sleep(.5); t.ok(t.b.ev("!!window.SD_TOUR"), "true: it goes on")
    t.b.ev("SD.Account.config.settings={};0"); time.sleep(.5); t.ok(t.b.ev("!!window.SD_TOUR"), "absent: it goes on")
    t.b.ev("SD.Account.config.settings.firstRunTutorial=false;0"); t.need("!window.SD_TOUR&&!SD.Town.tour", "false: it stops"); t.ok(t.b.ev("JSON.stringify(SD.save.player.townSeen.tour)") == was, "false: it stops and marks nothing")

def free(t):
    """Nothing is locked: the closet, the lodge, a Brain Boost, another game and the title all work in the middle."""
    b = None; t.open("Free to do something else"); b = t.b; t.look("hello"); b.key("Enter"); t.look("walk")
    b.ev("SD.App.triggerRoamModal();0"); time.sleep(.4)
    t.ok(b.ev("!document.getElementById('roamModal').hidden&&!window.SD_TOUR&&document.querySelector('.fr-card').hidden"), "a Brain Boost has the screen, the tour waits")
    b.ev("document.querySelector('#roamGames button').click();0"); t.need("SD.Games.running()", "the Brain Boost game"); t.ok(True, "its game starts")
    # out of a Brain Boost early asks for another game: play that rule out by ending the game as finished
    b.ev("SD.Games.finish({title:'Done',coins:0});0"); t.need("!document.getElementById('results').hidden", "the results"); b.ev("document.getElementById('resGo').click();0")
    t.need("SD.App.mode==='hub'", "the town"); t.look("walk"); t.ok(b.ev("SD_TOUR.step") == 1, "and it goes on where it was: that game was not found at a door")
    b.ev("document.getElementById('closetBtn').click();0"); t.need("SD.App.mode==='closet'&&!document.getElementById('create').hidden", "the closet")
    t.ok(b.ev("!document.querySelector('.fr-card')"), "the closet opens, without the tour"); time.sleep(1); b.ev("document.getElementById('createBack').click();0"); t.need("SD.App.mode==='hub'", "the town"); t.look("walk")
    b.ev("document.getElementById('mapBtn').click();0"); time.sleep(.3); t.ok(b.ev("!window.SD_TOUR"), "the Map can be opened early"); b.ev("document.getElementById('tmClose').click();0"); t.look("walk")
    b.ev("SD.App.enterLodge();0"); t.need("SD.App.mode==='lodge'", "the lodge"); time.sleep(1.5); b.ev("document.getElementById('homeBtn').click();0"); t.need("SD.App.mode==='hub'", "the town"); t.look("map", ""); t.ok(True, "having been to the lodge counts")
    b.ev("document.getElementById('homeBtn').click();0"); t.need("SD.App.mode==='title'&&!document.getElementById('title').hidden", "the title"); t.ok(b.ev("!document.querySelector('.fr-card,.fr-ring')"), "back to the title, nothing is left")

def boost(t):
    """With the Brain Boost timer on, it does not cut into the first tour, but only for four minutes."""
    t.open("The Brain Boost timer", settings={"roamLimit": 120}); t.look("hello"); a = t.b.ev("SD.App.roamState().sec"); time.sleep(4)
    t.ok(t.b.ev("SD.App.roamState().sec") == a and t.b.ev("SD.Town.isIntro()"), "it waits while Fox is showing something")
    t.press("hello", "keyboard"); t.view("walk"); stop(t); over(t, "the end"); a = t.b.ev("SD.App.roamState().sec"); time.sleep(3); t.ok(t.b.ev("SD.App.roamState().sec") > a + 1, "then it runs")
def missing(t):
    """The tour's file does not arrive: the town works, and the child still gets the tour another day, even after a game."""
    t.open("No tour file", inject="const _a=Node.prototype.appendChild;window.__cut=!sessionStorage.cut;sessionStorage.cut=1;Node.prototype.appendChild=function(n){if(window.__cut&&n.tagName==='SCRIPT'&&/firstrun/.test(n.src))n.src='data:text/javascript;base64,!!';return _a.call(this,n)};")
    time.sleep(9); t.ok(t.b.ev("!window.SD_TOUR&&SD.App.mode==='hub'"), "the town works without it"); own_game(t, "sled"); t.b.ev("SD.save.addCoins(5);SD.save.persist(true);0"); t.b.errors(); t.reload(); t.look("hello")
def bar(t):
    """The top bar and the Map on a phone held upright."""
    t.open("The bar and the Map, 390x844", 390, 844, player={"coins": 1240, "name": "Maximiliana"}, touch=True); time.sleep(8)
    hits = "((q)=>{const l=[...document.querySelectorAll(q)].map(e=>[e.id||e.dataset.id||e.className,e.getBoundingClientRect()]).filter(x=>x[1].width),b=[];l.forEach((x,i)=>{const r=x[1];if(r.left<0||r.right>innerWidth)b.push(x[0]+' off');l.slice(i+1).forEach(y=>{const s=y[1];if(Math.min(r.right,s.right)-Math.max(r.left,s.left)>1&&Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>1)b.push(x[0]+' on '+y[0])})});return b})"
    for w, h in ((390, 844), (375, 667), (360, 740), (430, 932)):
        t.b.fit(w, h); time.sleep(.5); bad = t.b.ev(hits + "('#homeBtn,#nameChip,#gsPill,#coinChip,#soundBtn')"); t.ok(not bad, f"nothing in the top bar covers anything, {w}x{h}", bad)
        t.b.ev("document.getElementById('mapBtn').click();0"); time.sleep(.6); bad = t.b.ev(hits + "('.tm-spot,#tmClose,#tmTour')"); t.ok(not bad, f"no place on the Map covers another, {w}x{h}", bad)
        small = t.b.ev("[...document.querySelectorAll('.tm-spot,#tmClose,#tmTour')].filter(e=>e.offsetWidth<48||e.offsetHeight<48).map(e=>e.id||e.dataset.id)"); t.ok(not small, "all are at least 48 wide and high", small)
        if t.shots: t.b.shot(f"map-{w}x{h}.jpg", 88)
        t.b.ev("document.getElementById('tmClose').click();0"); time.sleep(.3)
        if t.shots: t.b.shot(f"bar-{w}x{h}.jpg", 88)

def coins(t):
    """The game of the tour is played to its end: the first coins are the game's own."""
    t.open("With the game played to its end", inject=playbot.INJECT if isinstance(playbot.INJECT, str) else "")
    b = t.b; b.ev("window.__botOff=true;window.__draw=1;__setup();window.SD_COCOA_TEST={auto:true,time:1};0"); t.through("mouse", leave=False)
    was = b.ev("SD.save.player.coins"); t0 = b.ev("__vt()"); b.ev("window.__botOff=false;window.__turbo=true;window.__draw=90;0")
    t.need("SD.App.mode==='hub'", "the end of the game", 240); b.ev("window.__botOff=true;window.__turbo=false;window.__draw=1;0")
    now = b.ev("SD.save.player.coins"); t.ok(now > was, f"the game paid {now - was} coins in {b.ev('__vt()') - t0:.0f} s of play"); t.last("mouse")
    t.ok(b.ev("SD.save.player.coins") == now, "the tour itself pays nothing")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only", default=""); ap.add_argument("--shots", action="store_true"); a = ap.parse_args()
    parts = {f.__name__: f for f in (keyboard, arrows, mouse, small, phone, show, reload, replay, middle, grownup, alone, switches, free, boost, missing, bar, coins)}
    want = a.only.split(",") if a.only else list(parts)
    if set(want) - set(parts): sys.exit("choose from " + ", ".join(parts))
    t = Test(a.shots)
    for n in want:
        try: parts[n](t)
        except Exception as e:
            t.ok(False, n, str(e)[:900])
            try: t.b.shot("failed-" + n + ".jpg")
            except Exception: pass
        finally:
            try: t.close()
            except Exception as e: t.ok(False, n + ": closing", e); t.b = None
    print("\n" + ("PASS" if not t.fails else "FAIL")); [print("  -", f) for f in t.fails]
    sys.exit(1 if t.fails else 0)


if __name__ == "__main__":
    driver.main(main)
