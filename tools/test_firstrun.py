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

LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
VIEWS = ["hello", "walk", "lodge", "map", "pick", "zoom", "yes", "bye"]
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
  const goal=T.view==='walk'||T.view==='door',t={hello:'.fr-go',bye:'.fr-go',map:'#mapBtn',pick:'.tm-spot[data-id="cocoa"]',yes:'#tcPlay',walk:'.fr-ring',door:'.fr-ring'}[T.view];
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
        if not good: self.fails.append(f"{self.name}: {what} {more}")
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
        self.b = shot.Browser({"w": w, "h": h, "outDir": os.path.join(shot.ROOT, "shots", "review", "W-12"), "seed": {"players": [p], "settings": st}, "inject": HELPER + inject,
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
        if w in ("walk", "door"): self.need("!document.querySelector('.fr-ring').hidden", "the ring in town")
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
        self.ok(b.ev("!SD.save.player.townSeen.tour||SD.save.player.townSeen.tour.step===4"), "a game was started at its door")
        self.ok(b.ev("!document.querySelector('.fr-card')&&!document.querySelector('.fr-ring')"), "nothing of the tour is left in the game")
        if leave: self.quit_game(); self.last(how, pic)
        return secs
    def quit_game(self):
        self.need("!document.getElementById('fade').classList.contains('on')", "the game's picture"); time.sleep(0.8)
        self.b.ev("document.getElementById('homeBtn').click();0"); self.need("!document.getElementById('confirm').hidden", "the leave question")
        self.b.ev("document.getElementById('cfYes').click();0"); self.need("SD.App.mode==='hub'", "the town again")
    def last(self, how, pic=""):
        r = self.look("bye", pic)
        if how == "show": self.need("!document.querySelector('.fr-show').hidden", "the offer to help", 20); time.sleep(.3); self.b.click(*self.b.ev("__shown().show"))
        elif how == "keyboard": self.b.key("Enter")
        else: self.b.click(*r["at"], how)
        self.need("!window.SD_TOUR&&!document.querySelector('.fr-card')", "the end of the tour")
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
    for w, step in (("hello", 0), ("walk", 1), ("map", 2), ("door", 3)):
        t.view(w, 40); t.ok(t.b.ev("SD_TOUR.step") == step, f"at '{w}'")
        t.reload(); t.view(w, 40); t.look(w); t.ok(t.b.ev("SD_TOUR.step") == step, f"'{w}' is there again after a reload")
        if w == "hello": t.b.key("Enter")
        elif w == "walk": t.b.key("Enter"); t.view("map")
        elif w == "map":
            t.b.key("Enter"); t.view("pick"); t.reload(); t.look("map"); t.ok(True, "a reload with the Map open asks for the Map again")
            t.b.key("Enter"); t.view("pick"); t.b.key("Enter"); t.view("yes"); t.b.ev("document.getElementById('tcNo').click();0"); t.look("door")
        else:
            t.b.key("Enter"); t.look("yes"); t.b.key("Enter"); t.need("SD.Games.running()", "the game")
    t.reload(); t.last("keyboard")

def replay(t):
    t.open("Again, from the Map", player={"coins": 40, "stats": {"plays": {"cocoa": 2}}}); t.quiet("a child who has played before is not sent through it")
    t.b.ev("document.getElementById('mapBtn').click();0"); time.sleep(.8)
    if t.shots: t.b.shot("1366x768-map-again.jpg", 88)
    r = t.b.ev("(()=>{const e=document.getElementById('tmTour'),r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,t:e.textContent}})()")
    t.ok("Show me around" in r["t"], "the Map offers it", r["t"]); t.b.click(r["x"], r["y"])
    t.through("mouse", leave=False); t.quit_game(); r = t.look("bye"); t.b.click(*r["at"]); t.need("!window.SD_TOUR", "the end")
    t.ok(t.b.ev("!SD.save.player.townSeen.tour"), "a replay writes nothing in the save")
    t.b.ev("document.getElementById('mapBtn').click();document.getElementById('tmTour').click();0"); t.look("hello")
    t.b.ev("document.querySelector('.fr-x').click();0"); t.need("!window.SD_TOUR&&!SD.Town.tour", "a stop in the middle"); t.ok(True, "a replay can be stopped")

def switches(t):
    t.open("Switched off for the class (this computer's settings)", settings={"firstRunTutorial": False}); t.quiet("it never starts")
    t.open("Switched off for the class (signed in)", inject="window.__cfg=1;document.addEventListener('DOMContentLoaded',()=>{SD.Account={config:{settings:{firstRunTutorial:false}},user:null,onTitle:()=>true,isAccount:()=>false}});")
    t.quiet("it never starts")
    t.open("Switched off in the middle"); t.look("hello"); t.b.key("Enter"); t.view("walk"); t.b.ev("SD.save.settings.firstRunTutorial=false;SD.save.persist(true);0"); t.reload(); t.quiet("it does not go on")

def free(t):
    """Nothing is locked: the closet, the lodge, a Brain Boost, another game and the title all work in the middle."""
    b = None; t.open("Free to do something else"); b = t.b; t.look("hello"); b.key("Enter"); t.look("walk")
    b.ev("SD.App.triggerRoamModal();0"); time.sleep(.4)
    t.ok(b.ev("!document.getElementById('roamModal').hidden&&!window.SD_TOUR&&document.querySelector('.fr-card').hidden"), "a Brain Boost has the screen, the tour waits")
    b.ev("document.querySelector('#roamGames button').click();0"); t.need("SD.Games.running()", "the Brain Boost game"); t.ok(True, "its game starts")
    # out of a Brain Boost early asks for another game: play that rule out by ending the game as finished
    b.ev("SD.Games.finish({title:'Done',coins:0});0"); t.need("!document.getElementById('results').hidden", "the results"); b.ev("document.getElementById('resGo').click();0")
    t.need("SD.App.mode==='hub'", "the town"); t.look("walk"); t.ok(b.ev("SD_TOUR.step") == 1, "and it goes on where it was")
    b.ev("document.getElementById('closetBtn').click();0"); t.need("SD.App.mode==='closet'&&!document.getElementById('create').hidden", "the closet")
    t.ok(b.ev("!document.querySelector('.fr-card')"), "the closet opens, without the tour"); time.sleep(1); b.ev("document.getElementById('createBack').click();0"); t.need("SD.App.mode==='hub'", "the town"); t.look("walk")
    b.ev("document.getElementById('mapBtn').click();0"); time.sleep(.3); t.ok(b.ev("!window.SD_TOUR"), "the Map can be opened early"); b.ev("document.getElementById('tmClose').click();0"); t.look("walk")
    b.ev("SD.App.enterLodge();0"); t.need("SD.App.mode==='lodge'", "the lodge"); time.sleep(1.5); b.ev("document.getElementById('homeBtn').click();0"); t.need("SD.App.mode==='hub'", "the town"); t.look("map", ""); t.ok(True, "having been to the lodge counts")
    b.ev("document.getElementById('homeBtn').click();0"); t.need("SD.App.mode==='title'&&!document.getElementById('title').hidden", "the title"); t.ok(b.ev("!document.querySelector('.fr-card,.fr-ring')"), "back to the title, nothing is left")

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
    parts = {f.__name__: f for f in (keyboard, arrows, mouse, small, phone, show, reload, replay, switches, free, coins)}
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
    main()
