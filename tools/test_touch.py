#!/usr/bin/env python3
"""Phones, tablets and a touch Chromebook: does everything fit, can a finger reach it, and does the "turn your phone" card behave?
Headless Chrome with a phone's or tablet's name (user agent), touch and no hover. It proves OUR layout, not Safari's:
what only a real iPad or iPhone shows is in docs/testing/touch-status.md.

Usage:  python3 tools/test_touch.py [snowball sled ... screens turn pets]   [--jobs N] [--shots]     Exit code 0 = pass, 1 = fail

  a game   at several moments of a play, at every size, without and with a message on the banner: no two boxes of the top bar, the banner and the buttons lie on
           each other, every button is on the screen (or can be scrolled to), under no other box, and at least 44 px
  screens  the same for the title, the town, its map, the Lodge, every closet page, a question, the board and the results card
  turn     the card: only on an upright phone, never on the title, a tablet or for a keyboard; the game waits behind it
  pets     naming a pet from the list: by touch, by keyboard and by switch; nothing to type in
--shots writes a picture of every moment to shots/review/touch/.
"""
import argparse, json, os, sys, threading, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, smoke

OUT = os.path.join(shot.ROOT, "shots", "review", "touch")
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"   # an iPad says it is a Mac
CROS = "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
SIZES = [(375, 812, IPHONE), (390, 844, IPHONE), (360, 640, IPHONE), (812, 375, IPHONE), (768, 1024, IPAD), (1024, 768, IPAD), (1366, 768, CROS)]
GAMES = ["snowball", "snowman", "sled", "fishing", "cocoa", "skating", "studio", "delivery", "bakery"]
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
SEED = {"players": [{"id": "p1", "name": "Maya", "grade": 2, "subject": "both", "coins": 1240, "owned": ["pet:fox"], "equip": {"pet": "fox"}, "look": LOOK, "townSeen": {"tour": {"v": 1, "step": 9, "done": 1}}}],
        "settings": {"v": 3, "sound": False, "music": False, "readAloud": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}}

PAGE = r"""
window.SD_TOWN_TEST={noIntro:true};
(function(){var a=20261223;Math.random=function(){a=(a+0x6d2b79f5)|0;var t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}})();   // the same questions every time
/* What is on the screen, box by box. A box = something painted (a border or a ground) that stands on its own. */
window.__fit=function(){
  const W=innerWidth,H=innerHeight,bad=[],card=document.getElementById('qCard').classList.contains('open');
  const name=(e)=>e.id?'#'+e.id:'.'+String(e.className&&e.className.baseVal===undefined?e.className:'').trim().split(/\s+/).join('.')+(e.tagName==='BUTTON'?'['+(e.getAttribute('aria-label')||e.textContent).trim().slice(0,18)+']':'');
  const seen=(e)=>{if(!e.getClientRects().length)return false;for(let p=e;p&&p!==document.documentElement;p=p.parentElement){const s=getComputedStyle(p);if(s.visibility==='hidden'||+s.opacity<.35)return false}return true};
  const painted=(e)=>{const s=getComputedStyle(e);return parseFloat(s.borderTopWidth)>0||s.backgroundImage!=='none'||!/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor)||e.tagName==='BUTTON'};
  const skip='#stage,#fx,#fade,#toast,#srLive,#soundCue,#voiceBar,.town-pins,.sb-ring,.sm-hint,.co-hint,script,style,svg,canvas,.coin,'+(window.__passing||'.none');
  const top=[...document.querySelectorAll('.screen,.side')].filter(e=>!e.hidden&&seen(e)).pop(),boxes=[];
  const walk=(e)=>{for(const c of e.children){if(c.matches(skip)||c.hidden)continue;const s=getComputedStyle(c);if(s.display==='none'||!seen(c)&&!c.children.length)continue;if(seen(c)&&painted(c)&&c.getBoundingClientRect().width>8)boxes.push(c);else walk(c)}};
  const R=(e)=>{const r=e.getBoundingClientRect();return{l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
  const scrolls=(e,axis)=>{for(let p=e.parentElement;p;p=p.parentElement){const s=getComputedStyle(p);if(axis==='y'&&/auto|scroll/.test(s.overflowY)&&p.scrollHeight>p.clientHeight+1&&!/^(none|pan-x)$/.test(s.touchAction)||axis==='x'&&/auto|scroll/.test(s.overflowX)&&p.scrollWidth>p.clientWidth+1&&!/^(none|pan-y)$/.test(s.touchAction))return p}return null};
  const board=document.getElementById('mathBoard'),turn=document.getElementById('turnCard');
  if(turn&&!turn.hidden){const r=R(turn);return{bad:r.l||r.t||r.r<W||r.b<H?['the turn card leaves a gap']:[],small:{},n:0,boxes:['turn card']}}
  const root=window.__only?document.querySelector(__only):!board.hidden?board:card?document.getElementById('qCard'):top;
  if(root)walk(root);else walk(document.body);
  const B=boxes.map(e=>[e,R(e)]);
  if(!root)for(let i=0;i<B.length;i++)for(let j=i+1;j<B.length;j++){const a=B[i][1],b=B[j][1],x=Math.min(a.r,b.r)-Math.max(a.l,b.l),y=Math.min(a.b,b.b)-Math.max(a.t,b.t);if(x>2&&y>2)bad.push('overlap '+name(B[i][0])+' and '+name(B[j][0])+' ('+Math.round(x)+'x'+Math.round(y)+')')}
  if(!root)B.forEach(([e,r])=>{if((r.r<=0||r.l>=W)&&!e.querySelector('button'))return;   /* a closed drawer */
    if(r.l<-2||r.t<-2||r.r>W+2||r.b>H+2)if(!scrolls(e,'x')&&!scrolls(e,'y'))bad.push('off the screen '+name(e)+' '+[r.l,r.t,r.r,r.b].map(Math.round))});
  let n=0,small={};(root||document.body).querySelectorAll('button,select,input:not([type=hidden]):not([type=file]),[role=button]').forEach(e=>{
    if(e.disabled||!seen(e)||e.closest(skip)||getComputedStyle(e).pointerEvents==='none')return;const r=R(e);if(r.w<2)return;n++;
    const sx=scrolls(e,'x'),sy=scrolls(e,'y');
    if((r.l<-2||r.r>W+2)&&!sx||(r.t<-2||r.b>H+2)&&!sy)bad.push('out of reach '+name(e)+' '+[r.l,r.t,r.r,r.b].map(Math.round));
    else if(!sx&&!sy){const t=document.elementFromPoint((r.l+r.r)/2,(r.t+r.b)/2);if(t&&!e.contains(t)&&!t.contains(e))bad.push('covered '+name(e)+' by '+name(t))}
    if(Math.min(r.w,r.h)<43.5&&!(e.type==='range'))small[name(e)]=Math.round(r.w)+'x'+Math.round(r.h)});
  return {bad:[...new Set(bad)],small,root:!!root,n,boxes:B.map(([e,r])=>name(e)+' '+[r.l,r.t,r.r,r.b].map(Math.round))}};
"""

PAGE += r"""
/* The same look with a message in the banner, whatever the game is saying now. All in one go: no clock can take it away in between. */
window.__fitBanner=function(text){
  const b=document.getElementById('banner'),t=document.getElementById('bannerText'),h=document.getElementById('bannerHear'),was=[t.textContent,b.className,h.hidden,b.style.transition];
  b.style.transition='none';t.textContent=text;h.hidden=false;b.classList.add('show','can-hear');
  try{return __fit()}finally{t.textContent=was[0];b.className=was[1];h.hidden=was[2];void b.offsetWidth;b.style.transition=was[3]}};
"""
MESSAGE = "Tap the snow or drag the ball to roll it. It gets bigger!"      # as long as the longest a game says in passing
FLURRY = "Big snow flurry! Head to the Lodge or Home for a warm-up bonus — or find a Golden Snowflake!"

lock, fails, args = threading.Lock(), [], None
def say(text):
    with lock: print(text, flush=True)

class Page(shot.Browser):
    def __init__(self, part, inject="", size=SIZES[3], seed=SEED):
        self.part, self.told, self.said, self.count = part, set(), set(), 0
        super().__init__({"w": 900, "h": 900, "seed": seed, "inject": PAGE + inject, "outDir": OUT, "args": ["--touch-events=enabled", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]})
        self.device(*size); self.need("window.SD&&SD.App&&SD.App.mode==='title'&&document.querySelector('#playerGrid button')", 60, "the title")
    def device(self, w, h, ua, wait=.45):
        self.at = f"{w}x{h}"; phone = "iPhone" in ua or ua is IPAD
        self.cdp("Emulation.setUserAgentOverride", {"userAgent": ua, "platform": "iPhone" if "iPhone" in ua else "MacIntel" if ua is IPAD else "Linux x86_64"})
        self.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
        self.cdp("Emulation.setEmulatedMedia", {"features": [{"name": "hover", "value": "none"}, {"name": "pointer", "value": "coarse"}]})
        o = {"type": "portraitPrimary", "angle": 0} if h > w else {"type": "landscapePrimary", "angle": 90}
        self.cdp("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": phone, "screenWidth": w, "screenHeight": h, "screenOrientation": o})
        time.sleep(wait)
    def ok(self, good, what, more=""):
        if good: say(f"  ok    {self.part}: {what}")
        else:
            with lock: fails.append(f"{self.part}: {what}"); print(f"  FAIL  {self.part}: {what} {more}", flush=True)
        return good
    def need(self, expr, secs, what):
        if not self.wait_for(expr, secs): raise RuntimeError(f"{what} did not come within {secs} s")
    def town(self):
        self.ev("document.querySelector('#playerGrid button').click();0"); self.need("SD.App.mode==='hub'&&!document.getElementById('fade').classList.contains('on')&&!document.getElementById('dock').hidden", 60, "the town")
    def tap(self, sel):
        el = sel if sel.startswith("[") else f"document.querySelector({json.dumps(sel)})"
        x, y = self.ev(f"(()=>{{const r={el}.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]}})()"); self.click(x, y, "touch"); time.sleep(.3)
    def measure(self, moment, only=None, passing=None):
        """Measure the present size. The same fault is told once per size."""
        self.ev(f"window.__only={json.dumps(only)};window.__passing={json.dumps(passing)};0")
        # a banner that is just sliding in is measured where it comes to rest
        r = self.ev("(()=>{const b=document.getElementById('banner'),t=b.style.transition;b.style.transition='none';void b.offsetWidth;try{return __fit()}finally{b.style.transition=t}})()"); self.count += 1
        for b in r["bad"] + [f"small {k} {v}" for k, v in r["small"].items()]:
            if (self.at, b.split("(")[0]) in self.told: continue
            self.told.add((self.at, b.split("(")[0])); self.ok(False, f"{self.at} {moment}: {b}")
        if args.shots: self.shot(f"{self.part}-{moment}-{self.at}.jpg".replace(" ", "-"))
        return r
    def message(self, moment, text):
        """The same place with a message on the banner: it may cover nothing. Not under a card, the board or a page, which cover it."""
        r = self.ev(f"__fitBanner({json.dumps(text)})")
        if r["root"] or r["boxes"] == ["turn card"]: return
        self.count += 1; self.said.add(self.at)
        for b in r["bad"]:
            if "#banner" not in b or (self.at, b.split("(")[0]) in self.told: continue
            self.told.add((self.at, b.split("(")[0])); self.ok(False, f"{self.at} {moment}, with a message: {b}")
    def tour(self, moment, only=None, passing=None, message=None):
        """One moment at every size, with game time held still."""
        self.ev("window.__was=SD.E.paused;SD.E.paused=true;0")
        for s in SIZES:
            self.device(*s); time.sleep(0.26); self.measure(moment, only, passing)
            if message:
                self.ev("(()=>{const c=document.getElementById('turnCard');if(c&&!c.hidden)c.querySelector('button').click()})();0")   # "Play like this": the message may cover nothing there either
                self.message(moment, message)
                if args.shots and self.wait_for("(()=>{const c=document.getElementById('turnCard');return !c||c.hidden})()", 2): self.shot(f"{self.part}-{moment}-{self.at}-play.jpg".replace(" ", "-"))
        self.device(*SIZES[3]); self.ev("SD.E.paused=window.__was;0")
    def finish(self):
        for line in self.errors(): self.ok(False, line[:300])
        if not any(f.startswith(self.part + ":") for f in fails): say(f"  ok    {self.part}: {self.count} looks, nothing on top of anything, everything in reach")

def game(g):
    with Page(g) as b:
        b.town(); b.ev(f"SD.App.startGame('{g}');0"); b.need(f"SD.Games.current()==='{g}'&&!document.getElementById('fade').classList.contains('on')", 60, "the game")
        for i, wait in enumerate((1.5, 5, 6, 7)):
            t0 = time.time(); n = i * 7
            while time.time() - t0 < wait:
                if i and b.ev("SD.Games.running()"): b.ev(smoke.TAP.replace("__N__", str(n)))
                n += 1; time.sleep(.4)
            if not b.ev("SD.Games.running()"): break
            b.tour(f"{i + 1}", message=MESSAGE)
        missed = [f"{w}x{h}" for w, h, _ in SIZES if f"{w}x{h}" not in b.said]; b.ok(not missed, "a message was looked at in every size", missed)
        b.finish()

def marshmallows():
    """Cocoa for the youngest: an order to build by hand, with a counter over the cup and four buttons."""
    player = dict(SEED["players"][0], grade=1, subject="math"); seed = {"players": [player], "settings": dict(SEED["settings"], cocoaBuild=True)}
    # Only sums: the answer to every one can be built. With clocks or shapes the first order may be a mug to pick, and it stands there until it is served.
    seed["settings"]["skills"] = {k: False for k in ("m1_coins", "m1_compare", "m1_shapes", "m1_tensones", "m1_time")}
    with Page("cocoa to build", "window.SD_COCOA_TEST={};", seed=seed) as b:
        b.town(); b.ev("SD.App.startGame('cocoa');0"); b.need("SD.Games.current()==='cocoa'&&!document.getElementById('fade').classList.contains('on')", 60, "the game")
        b.need("(SD_COCOA_TEST.state||{}).waiting", 60, "the first order")
        b.ok(b.ev("SD_COCOA_TEST.state.target>0&&document.querySelectorAll('#actions button').length===4"), "the first order is one to build", b.ev("document.querySelector('.co-say').textContent")); b.need("document.querySelector('.co-bub.show')&&getComputedStyle(document.querySelector('.co-bub')).opacity==='1'", 10, "the order on the screen"); b.tour("order", message=MESSAGE); b.finish()

def part(name):
    try:
        PARTS[name]() if name in PARTS else game(name)
        if name == "cocoa": marshmallows()
    except Exception as e:
        with lock: fails.append(f"{name}: {e}"); print(f"  FAIL  {name}: {e}", flush=True); traceback.print_exc()

def screens():
    with Page("screens") as b:
        b.tour("title"); b.town(); time.sleep(1); b.tour("town", message=FLURRY)
        for s in SIZES:   # the round signs over the town are drawn small when far away: the finger's area around them is not
            b.device(*s); small = b.ev("[...document.querySelectorAll('.town-pin.on')].map(e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,in_=(d)=>[[d,0],[-d,0],[0,d],[0,-d]].every(p=>{const t=document.elementFromPoint(x+p[0],y+p[1]);return !t||t.closest('.town-pin,.hud,.town-hud,#soundBtn')});return in_(21)?0:Math.round(r.width)}).filter(Boolean)")
            b.ok(not small, f"{b.at} every sign over the town takes a finger", small)
        b.device(*SIZES[3])
        for what, go, shut in (("map", "document.getElementById('mapBtn').click()", "document.getElementById('tmClose').click()"), ("goals", "document.getElementById('goalsBtn').click()", "document.getElementById('goalsClose').click()"),
                               ("emotes", "document.getElementById('emoteBtn').click()", "document.getElementById('emoteBtn').click()"), ("rides", "document.getElementById('rideBtn').click()", "document.getElementById('rideBtn').click()"),
                               ("leave", "SD.UI.confirm('Leave this game?','You keep the coins you’ve already earned.','Leave')&&0", "document.getElementById('cfNo').click()")):
            b.ev(go + ";0"); time.sleep(.7); b.tour(what); b.ev(shut + ";0"); time.sleep(.3)
        b.ev("window.__done=0;SD.Q.round({count:1,question:SD.Q.next({subject:'math'})}).then(()=>{__done=1});0"); b.need("document.querySelectorAll('#qCard.open #qAnswers .ans').length>1", 15, "a question"); time.sleep(1); b.tour("question")
        b.ev("document.getElementById('qBoardBtn').click();0"); b.need("SD.Whiteboard.isOpen()&&document.querySelectorAll('#mathBoard button').length>5", 15, "the board"); time.sleep(.6); b.tour("board"); b.ev("SD.Whiteboard.close();0"); time.sleep(.4)
        for i in range(12):
            if b.ev("__done"): break
            b.ev(smoke.TAP.replace("__N__", str(i))); time.sleep(.6)
        b.ev("SD.UI.showResults({title:'Great job!',lines:['You got 4 of 5 right!','Best streak: 3'],coins:12,stars:3,maxStars:5});0"); time.sleep(2.5); b.tour("results"); b.ev("document.getElementById('resGo').click();0")
        b.ev("SD.App.enterLodge();0"); b.need("SD.App.mode==='lodge'&&!document.getElementById('fade').classList.contains('on')&&!document.getElementById('lodgeDock').hidden", 60, "the Lodge"); time.sleep(1); b.tour("lodge")
        b.ev("document.getElementById('homeBtn').click();0"); b.need("SD.App.mode==='hub'&&!document.getElementById('fade').classList.contains('on')", 60, "the town")
        b.ev("document.getElementById('closetBtn').click();0"); b.need("!document.getElementById('create').hidden&&!document.getElementById('fade').classList.contains('on')", 60, "the closet")
        for i in range(b.ev("document.querySelectorAll('#ctabs button').length")):
            b.ev(f"document.querySelectorAll('#ctabs button')[{i}].click();0"); time.sleep(.6); b.tour("closet " + b.ev(f"document.querySelectorAll('#ctabs button')[{i}].textContent.trim()"))
        b.finish()

def turn():
    up, side, card = SIZES[0], SIZES[3], "(()=>{const c=document.getElementById('turnCard');return !!c&&!c.hidden})()"
    with Page("turn", size=up) as b:
        b.ok(not b.ev(card), "no card on the title"); b.town(); time.sleep(1); b.ok(not b.ev(card), "no card in the town")
        b.ev("SD.App.startGame('snowball');0"); b.need("SD.Games.current()==='snowball'", 60, "the game"); b.ok(b.wait_for(card, 5), "a game that needs the width: the card is there")
        b.ok(b.ev("(()=>{const r=document.getElementById('turnCard').getBoundingClientRect();return r.width>=innerWidth&&r.height>=innerHeight})()"), "it covers the whole window")
        b.ok(b.ev("document.elementFromPoint(innerWidth/2,innerHeight-40).closest('#turnCard')!=null"), "nothing behind it can be tapped"); b.shot("turn-card.png")
        b.device(*side); b.ok(b.wait_for("!" + card, 1), "turned: it goes at once"); b.need("!document.getElementById('fade').classList.contains('on')", 20, "the game on the screen")
        # the clock of a running game
        clock = "(document.querySelector('#gameChips [data-id=time]')||{}).textContent"
        for i in range(60):
            if b.ev(clock + "") and b.ev("SD.E.time") > 12: break
            b.ev(smoke.TAP.replace("__N__", str(i))); time.sleep(.4)
        coins, t0 = b.ev("SD.save.player.coins"), b.ev("SD.E.time"); time.sleep(1); b.ok(b.ev("SD.E.time") > t0, "the game runs")
        b.device(*up); b.need(card, 3, "the card"); a = b.ev(f"[{clock},SD.E.time,SD.E.paused,SD.Games.current(),SD.E.worldClock.play,SD.Q.shownMs()]"); time.sleep(4)
        z = b.ev(f"[{clock},SD.E.time,SD.E.paused,SD.Games.current(),SD.E.worldClock.play,SD.Q.shownMs()]"); b.ok(a[:5] == z[:5] and abs(z[5] - a[5]) < 30, "4 seconds behind the card: clock, game time, play time and thinking time stand still", [a, z])
        b.device(*side); b.need("!" + card, 2, "no card"); time.sleep(1); n = b.ev("[SD.E.time,SD.Games.current(),SD.save.player.coins]")
        b.ok(a[1] < n[0] < a[1] + 4 and n[1] == "snowball" and n[2] == coins, "it goes on where it was", [a, n])
        # a question on the card stays as it was
        b.ev("SD.E.paused=false;window.__r=0;SD.Q.round({count:1}).then(()=>{__r=1});0"); b.need("document.querySelectorAll('#qCard.open .ans').length>1", 15, "a question"); q = b.ev("document.getElementById('qTitle').textContent")
        b.device(*up); b.ok(b.wait_for(card, 3), "also over a question"); b.device(*side); time.sleep(.5); b.ok(b.ev("SD.Q.isOpen()&&document.getElementById('qTitle').textContent") == q, "the same question is still there")
        # the keyboard: a low window, or an upright one while a field has the focus
        b.ev("SD.Q.cancel();var f=document.createElement('input');f.id='__f';document.body.appendChild(f);f.focus();0"); w, h, ua = side
        b.device(w, 170, ua); b.ok(not b.ev(card), "a keyboard on a phone held sideways brings no card"); b.device(*up); b.ok(not b.ev(card), "nor does typing"); b.ev("document.getElementById('__f').remove();0")
        b.ok(b.wait_for(card, 3), "after the typing it comes"); b.device(up[0], 330, ua); b.device(*up)
        for s in SIZES[4:]: b.device(*s); b.ok(not b.ev(card), f"{b.at}: never on a tablet or a Chromebook")
        b.cdp("Emulation.setDeviceMetricsOverride", {"width": 420, "height": 700, "deviceScaleFactor": 1, "mobile": False, "screenWidth": 1366, "screenHeight": 768}); time.sleep(.5); b.ok(not b.ev(card), "nor in a narrow window on a Chromebook")
        b.device(*up); b.need(card, 3, "the card"); b.cdp("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
        b.ok(b.ev("getComputedStyle(document.querySelector('#turnCard .tn-arrow')).animationName") == "none", "still when the device asks for less motion")
        b.ok(b.wait_for("!document.querySelector('#turnCard button').hidden", 15), "a phone that is locked upright: a way on after 8 seconds"); b.tap("#turnCard button"); b.ok(b.wait_for("!" + card, 2) and b.ev("SD.E.camera.zoom") < .6, "it opens the game with a wider view")
        b.measure("play like this"); b.ev("SD.Games.quit();0"); b.need("SD.App.mode==='hub'", 60, "the town"); b.ok(b.ev("SD.E.camera.zoom") == 1, "the view is normal again")
        for g in ("studio", "bakery"):
            b.need("!document.getElementById('fade').classList.contains('on')", 20, "the town"); b.ev(f"SD.App.startGame('{g}');0"); b.need(f"SD.Games.current()==='{g}'", 60, "the game"); time.sleep(1); b.ok(not b.ev(card), f"no card over the {g}: it fits upright")
            b.ev("SD.Games.quit();0"); b.need("SD.App.mode==='hub'", 60, "the town")
        b.finish()

def pets():
    with Page("pets", size=SIZES[0]) as b:
        def names():
            b.town(); b.ev("document.getElementById('closetBtn').click();0"); b.need("!document.getElementById('create').hidden&&!document.getElementById('fade').classList.contains('on')", 60, "the closet")
            b.ev("[...document.querySelectorAll('#ctabs button')].find(x=>/pet/i.test(x.textContent)).click();0"); b.need("document.querySelector('.pet-name-btn')", 10, "the pets")
        saved = "SD.save.petNameOf('fox',SD.save.players[0])"
        fox = "[...document.querySelectorAll('.pet-name-btn')].find(e=>/fox/i.test(e.getAttribute('aria-label')))"
        b.ev("SD.save.player=SD.save.players[0];SD.save.equipItem('petMeta',{fox:{name:'Sir Typed'}});0"); names()
        b.ok(b.ev("document.querySelectorAll('#cpages input:not([type=range])').length") == 0, "no field to type in, so nothing zooms")
        b.ok("Sir Typed" in b.ev(fox + ".textContent"), "a name typed before still shows")
        b.ev(fox + ".scrollIntoView({block:'center'});0"); b.tap(fox); b.need("SD.PetPicker&&SD.PetPicker.isOpen()", 10, "the names")
        b.ok(b.ev(saved) == "Sir Typed", "opening the card changes nothing"); b.tour("names", "#petNames"); b.device(*SIZES[0])
        b.tap(".pn-name:nth-child(5)"); n = b.ev("document.querySelector('.pn-name:nth-child(5)').textContent"); b.ok(b.ev(saved) == n and b.ev("document.getElementById('pnHead').textContent") == n, "a tap on a name keeps it", n); b.shot("pet-names.png")
        b.tap(".pn-mix"); m = b.ev(saved); b.ok(m != n and b.ev("SD.PET_NAMES.includes(" + json.dumps(m) + ")") and b.ev("document.querySelector('.pn-name[aria-pressed=true]').textContent") == m, "Surprise me! picks another and shows it", m)
        first = b.ev("document.querySelector('.pn-name').textContent"); b.tap(".pn-next"); b.ok(b.ev("document.querySelector('.pn-name').textContent") != first, "more names"); b.tap(".pn-prev"); b.ok(b.ev("document.querySelector('.pn-name').textContent") == first, "and back")
        b.tap(".pn-done"); b.ok(not b.ev("SD.PetPicker.isOpen()") and m in b.ev(fox + ".textContent"), "Done: the closet shows the name")
        # keyboard only
        b.device(*SIZES[6]); b.ev(fox + ".focus();0"); b.key("Enter"); b.need("SD.PetPicker.isOpen()", 5, "the names"); turnwas = b.ev("document.activeElement.className")
        b.key("Tab"); b.key("Tab"); b.key("Tab"); b.key("ArrowDown"); b.ok(b.ev("document.activeElement.classList.contains('pn-name')"), "the keyboard goes round inside the card", turnwas)
        k = b.ev("document.activeElement.textContent"); b.key("Enter"); b.ok(b.ev(saved) == k, "Enter keeps the name", [k, b.ev(saved)]); b.key("Escape"); b.ok(not b.ev("SD.PetPicker.isOpen()") and b.ev(f"document.activeElement==={fox}"), "Escape closes it, and the keyboard is back on the button")
        # one switch
        b.ev("SD.save.player.access=Object.assign({},SD.save.player.access,{switchScan:1500});SD.Access.apply(SD.save.player);0"); b.ev(fox + ".click();0"); b.need("SD.PetPicker.isOpen()", 5, "the names")
        if b.ok(b.ev("SD.Access.isScanning()"), "the switch scanner goes round the card"):
            b.need("document.querySelector('.pn-name.scan-focus')", 30, "the scanner on a name"); b.key("Space"); time.sleep(.2); b.ok(b.ev(saved) == b.ev("document.querySelector('.pn-name[aria-pressed=true]').textContent") != k, "the switch picks a name")
            b.need("document.querySelector('.pn-done.scan-focus')", 50, "the scanner on Done"); b.key("Space"); b.ok(b.wait_for("!SD.PetPicker.isOpen()", 3), "and closes the card")
        last = b.ev(saved); b.ev("location.reload();0"); time.sleep(1); b.need("window.SD&&SD.App&&SD.App.mode==='title'&&document.querySelector('#playerGrid button')", 60, "the title"); b.ok(b.ev(saved) == last, "the name is there after a reload")
        b.finish()

PARTS = {"screens": screens, "turn": turn, "pets": pets}
def main():
    global args
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument("only", nargs="*"); ap.add_argument("--jobs", type=int, default=2); ap.add_argument("--shots", action="store_true")
    args = ap.parse_args(); names = args.only or GAMES + list(PARTS); todo = list(names)
    if any(n not in GAMES and n not in PARTS for n in names): sys.exit(__doc__)
    def work():
        while True:
            with lock:
                if not todo: return
                n = todo.pop(0)
            part(n)
    ts = [threading.Thread(target=work) for _ in range(max(1, args.jobs))]
    [t.start() for t in ts]; [t.join() for t in ts]
    print("\n" + (f"FAIL: {len(fails)}" if fails else "ok: everything fits and can be reached")); sys.exit(1 if fails else 0)
if __name__ == "__main__": main()
