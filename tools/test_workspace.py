#!/usr/bin/env python3
"""The workspace (js/core/workspace/): the full-screen page to work a question out, in the real game, with real key presses,
mouse and touch. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_workspace.py [part ...]      Exit code 0 = pass, 1 = fail. Pictures: shots/review/L-10/

  games   in each of the nine games: the Board button is there and can be pressed, the page opens over the stopped game with
          the question and its choices, and an answer picked there pays, records and goes on as one given in the game does
  tasks   where the game wants something done (marshmallows in the mug) the board offers no answers; a pick made before the mugs
          are ready; the speed numbers (?perf=1), the first-time tour, the bakery and the studio on a phone on its side
  town    Santa's question and the refresher lesson
  card    typing, drawing, undo, redo, eraser, clear, keeping the work, a wrong and a right answer against the plain card (first
          try, second try, explanation, Next), the card's own waits, keyboard only, ELA, picture questions, no set-up drawn
  steps   the question's own steps: blanks before the answer, never a result; all of them after a miss, with the mistake named; its
          numbers put into a grid; no steps for a question without a model or for a picture question; the same words on the card
  sums    948 - 915, 34 x 27, 1,368 / 4 and 3.4 + 0.75 in the typed grids, by keyboard only and by touch only
  sizes   Chromebook, touch tablet both ways, phone both ways: nothing cut off or covered, targets big enough, room to work
  pics    every math skill with a picture, at grades 1, 3 and 5 and in seven window sizes, with normal and extra-large print and at
          150% zoom: labels as big as on the card or at least LABEL px, nothing cut off or covered; equations in one piece
  charts  both helper charts, on the plain card and on the board, in those sizes: question, answers and every row in sight
  switch  one-switch scanning: answers, second try, Next, the tools, number keys and Back, and on the card again afterwards
  press   a slow press chooses, the Cross out tool and a right click cross out, "tap to hear", print size, more to read
  lost    either file missing, a page in place of the script, or no reply: a word to the child, the game goes on, the next try works
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot
from qa import driver

WORLD, CARD = ["sled", "skating", "delivery", "fishing", "cocoa"], ["snowball", "bakery", "snowman", "studio"]
OUT = os.path.join(shot.ROOT, "shots", "review", "L-10")
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
with open(os.path.join(shot.ROOT, "tests", "payouts.json"), encoding="utf-8") as fh: PINS = json.load(fh)
FIRST, RETRY = {g: v["answers"][0] for g, v in PINS["games"].items()}, PINS["rates"]["retry"]

asked, blocked, slow, wrong = [], set(), set(), {}
class Handler(shot.Handler):
    def do_GET(self):
        p = self.path.split("?")[0].lstrip("/"); asked.append(p)
        if p in blocked: return self.send_error(404)
        if p in slow: time.sleep(11)
        if p in wrong: self.send_response(200); self.send_header("Content-Type", wrong[p]); self.send_header("Content-Length", "0"); self.end_headers(); return
        return super().do_GET()
shot.Handler = Handler

fails = []
def check(ok, what):
    if not driver.check(ok, what): fails.append(what); print("  FAIL", what, flush=True)
def need(b, expr, secs, what):
    if b.wait_for(expr, secs): return True
    print("\n".join(b.errors())); sys.exit(f"FAIL: {what} did not come within {secs} s")

HELP = r"""window.$i=(i)=>document.getElementById(i);window.__recs=[];
 window.__see=(e)=>{if(typeof e==='string')e=document.querySelector(e);if(!e)return 'missing';const r=e.getBoundingClientRect();if(!r.width||getComputedStyle(e).visibility==='hidden')return 'hidden';
  if(r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)return 'outside '+[r.left,r.top,r.right,r.bottom].map(Math.round);
  const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return t&&(t===e||e.contains(t)||t.contains(e)&&t.closest('button')===e)?'ok':'covered by '+(t&&(t.id||t.className))};
 window.__mid=(e)=>{if(typeof e==='string')e=document.querySelector(e);const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]};
 window.__board=()=>[...document.querySelectorAll('#qBoardBtn,#bannerBoard,.co-bub.show .co-board-btn,#remedQBoard')].filter(b=>__see(b)==='ok'&&(b.id!=='bannerBoard'||$i('banner').classList.contains('show')));
 window.__ws=()=>({open:SD.Whiteboard.isOpen(),title:$i('wsTitle')?$i('wsTitle').textContent:'',n:document.querySelectorAll('.ws-ans').length,texts:[...document.querySelectorAll('.ws-text')].map(x=>x.textContent),ink:__ink(),grid:document.querySelectorAll('.ws-grid').length});
 window.__ink=()=>{const c=document.querySelector('.ws-sheet canvas');if(!c||!c.width)return 0;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n};
 window.__pick=(ok)=>{const l=__q.list||__q.q.answers;return [...document.querySelectorAll('.ws-ans')][l.findIndex(a=>!!a.correct===ok&&!(a.el&&a.el.disabled))]};
 window.__hook=()=>{window.__q={};const s=SD.Whiteboard.setQuestion,p=SD.Whiteboard.setPick,r=SD.Q.record;
  SD.Whiteboard.setQuestion=function(q,m){if(q&&q!==__q.q)window.__q={q,m};const z=s.apply(this,arguments);if(window.__arm)['SD_SLED_TEST','SD_DELIVERY_TEST','SD_SKATE_TEST','SD_COCOA_TEST'].forEach(k=>{if(window[k]){window[k].steer=null;window[k].auto=null;window[k].autoDeliver=false}});return z};SD.Whiteboard.setPick=function(q,l){__q.list=l;return p.apply(this,arguments)};
  SD.Q.record=function(q,first,ms){const say=(x)=>x&&typeof x==='object'?x.text||x.say:x,a=(q.answers||[]).find(a=>say(a)===say(q.picked));__recs.push([q.skill,!!first,Math.round(ms),a?!!a.correct:null]);   // the last: was what is logged as picked the right one?
  window.__turbo=false;return r.apply(this,arguments)}};"""
def code(name):       # the scrambled name of a question level, as in tools/test_k_level.py
    h = 0x811c9dc5
    for c in name: h = ((h ^ ord(c)) * 0x01000193) & 0xffffffff
    return f"{h:08x}"
def seed(grade=4, subject="math", **st):
    return {"players": [{"id": "p1", "name": "Maya", "grade": grade, "subject": subject, "coins": 0, "owned": [], "equip": {}, "look": LOOK}],
            "settings": dict({"v": 3, "sound": False, "music": False, "readAloud": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}, **st)}
# a voice that "speaks" at once: headless browsers have none
VOICE = """(function(){window.SpeechSynthesisUtterance=function(t){this.text=t};Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{speaking:false,paused:false,pending:false,cancel(){},pause(){},resume(){},addEventListener(){},getVoices:()=>[],
 speak(u){setTimeout(()=>{if(u.onstart)u.onstart();setTimeout(()=>{if(u.onend)u.onend()},60)},5)}}})})();"""
def browser(w=1366, h=768, s=None, clock=False, voice="", path="index.html"):
    return driver.Browser({"path": path, "w": w, "h": h, "seed": s or seed(), "inject": (playbot.INJECT if clock else "") + voice, "outDir": OUT})
def enter(b):
    need(b, "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60, "the title")
    b.ev("window.SD_TOWN_TEST={noIntro:true};" + HELP + "window.__setup&&__setup();__hook();document.querySelector('#playerGrid button').click();0")
    need(b, "SD.App.mode==='hub'", 60, "the town")
def tap(b, css, kind="mouse"):
    how = b.ev(f"__see({json.dumps(css)})"); check(how == "ok", f"{css} cannot be pressed: {how}")
    if how == "ok": b.click(*b.ev(f"__mid({json.dumps(css)})"), kind)
    time.sleep(0.12 if kind == "mouse" else 0.2)
def tool(b, t, kind="mouse"):
    b.ev(f"document.querySelector('.ws-tool[data-tool={t}]').scrollIntoView({{block:'nearest',inline:'nearest'}});0"); tap(b, f".ws-tool[data-tool={t}]", kind)
def typed(b, keys):
    for k in keys: b.key(k, 15)
    time.sleep(0.15)
def answer(b, ok, kind="mouse"):
    b.ev(f"document.querySelectorAll('.__t').forEach(x=>x.classList.remove('__t'));__pick({str(ok).lower()}).classList.add('__t');0")
    tap(b, ".ws-ans.__t", kind); need(b, "!document.querySelector('.ws-check').disabled", 8, "the Check button"); tap(b, ".ws-check", kind)
def hear(b):            # while the card must be heard first, the board shows its own big speaker over the answers, and a tap on it is enough
    for _ in range(3):
        if b.ev("!$i('qCard').classList.contains('need-tap')"): break
        check(b.ev("__see('.ws-tap')==='ok'&&__mid('.ws-tap')[1]>innerHeight*.5"), "no prompt to tap and hear"); tap(b, ".ws-tap"); time.sleep(0.8)
def quiet(b, where):
    for line in b.errors(): check(False, f"{where}: {line[:300]}")
MAKE = r"""window.__made=(t,a,o)=>Object.assign({skill:'m_test',subject:'math',grade:4,title:t,answers:a.map((x,i)=>({text:x,correct:i===1})),explain:'Because.'},o||{});"""
TWO = "__made('Mia has 7 mittens. She buys 4 packs with 3 mittens in each pack. How many mittens does she have now?',['14','19','33','25'])"
def card(b, q, retry=False, count=1):
    b.ev(f"SD.Q.cancel();{MAKE}window.__first=[];window.__res=null;window.__ques={q};SD.E.paused=true;SD.Q.round({{count:{count},retry:{str(retry).lower()},question:__ques,onAnswer:(f)=>__first.push(f)}}).then(r=>{{window.__res=r;SD.E.paused=false}});0")
    need(b, "$i('qCard').classList.contains('open')&&!$i('qAnswers').classList.contains('wait')", 15, "the card")
def open_ws(b, kind="mouse"):
    tap(b, "#qBoardBtn", kind); need(b, "SD.Whiteboard.isOpen()", 10, "the workspace"); time.sleep(0.25)

def games():
    print("\nthe nine games", flush=True); asked.clear()
    with browser(s=seed(cocoaBuild=False), clock=True) as b:       # orders to build by hand: see tasks
        enter(b); check(not any("workspace" in p for p in asked), "the workspace is fetched before it is wanted")
        for i, g in enumerate(WORLD + CARD):
            for ok in (True, False):
                b.ev(f"SD.save.player.grade={2 + (i + ok) % 4};SD.save.player.subject='{'ela' if i % 3 == 2 and ok else 'math'}';SD.save.player.haste=[];window.__botOff=false;window.__turbo=true;window.__p=null;__recs.length=0;window.__arm=true;__play('{g}',null,{{seed:{11 + i},right:true}}).then(r=>{{window.__p=r}});0")
                # the bot plays up to the first question; then it lets go
                b.ev("window.__at=null;(()=>{const i=setInterval(()=>{if(window.__at)return clearInterval(i);const c=SD.Q.isOpen();if(SD.Whiteboard.isOpen()||__recs.length)return;const x=__board();if(x.length&&(!c||!$i('qAnswers').classList.contains('wait'))){window.__at=x.map(e=>e.id||e.className);window.__botOff=true;window.__turbo=false;}},30)})();0")
                need(b, "window.__at", 200, f"a question with a Board button in {g}")
                b.ev("window.__draw=1;0"); at = b.ev("__at"); check(len(at) == 1, f"{g}: {len(at)} Board buttons at once: {at}")
                b.ev("document.querySelectorAll('.__b').forEach(x=>x.classList.remove('__b'));__board()[0].classList.add('__b');window.__c=SD.save.player.coins;0"); tap(b, ".__b"); need(b, "SD.Whiteboard.isOpen()", 15, f"the workspace in {g}")
                w = b.ev("__ws()"); T = b.ev("SD.E.time"); time.sleep(0.8)
                check(b.ev("SD.E.paused") and b.ev("SD.E.time") == T, f"{g}: the game runs on under the workspace")
                check(w["title"] == b.ev("__q.q.title") and w["n"] == b.ev("(__q.list||__q.q.answers).length") and w["n"] >= 2, f"{g}: question or choices are wrong: {w}")
                typed(b, "12"); b.key("Enter"); check(b.ev("__ws().texts.length") == 1, f"{g}: typing does nothing")
                if ok: b.shot(f"game-{g}.png")
                scene = b.ev("SD.Whiteboard.mode()") == "world"; check(scene == (g in WORLD), f"{g}: asked in the {'scene' if scene else 'card'}")
                # close and open again: the work is still there and the game goes on in between
                b.key("Escape"); b.key("Escape"); check(not b.ev("SD.Whiteboard.isOpen()"), f"{g}: Escape does not close"); check(b.ev("SD.E.paused") != scene, f"{g}: the pause is not as it was")
                b.ev("SD.Whiteboard.open();0"); check(b.ev("__ws().texts[0]") == "12", f"{g}: the work is gone after closing")
                answer(b, ok); b.ev("window.__turbo=" + ("true" if scene else "false") + ";0")
                if g == "fishing": b.ev("window.__reel=setInterval(()=>{const x=[...document.querySelectorAll('#actions button')].find(x=>/reel/i.test(x.textContent));if(x)x.click()},50);0")
                need(b, "__recs.length", 60, f"the answer in {g}"); time.sleep(0.3)
                rec, coins = b.ev("__recs[0]"), b.ev("SD.save.player.coins-__c")
                check(rec[1] == ok and b.ev("__recs.length") == 1, f"{g}: picked {ok}, recorded {b.ev('__recs')}"); check(rec[3] == ok, f"{g}: the answer log has another pick than the board: {rec}"); check(rec[2] >= 500, f"{g}: the time in the workspace is not counted: {rec[2]} ms")
                check(coins == (FIRST[g] if ok else 0), f"{g}: {'right' if ok else 'wrong'} answer paid {coins}")
                if not scene and not ok: check(b.ev("SD.Whiteboard.isOpen()&&!document.querySelector('.ws-next').hidden&&document.querySelectorAll('.ws-ans.reveal').length===1&&__ws().texts[0]==='12'"), f"{g}: no explanation beside the work")
                print(f"  {g:9}{'scene' if scene else 'card':6}{'right' if ok else 'wrong':6} coins {coins}  {rec[0]}", flush=True)
                b.ev("clearInterval(window.__reel);window.__arm=false;window.__draw=0;SD.Games.quit();window.__turbo=true;0"); need(b, "window.__p&&SD.App.mode==='hub'", 60, "the way back to town"); quiet(b, g)

def tasks():
    print("\ntasks, tour, speed numbers", flush=True)
    ask = MAKE + "SD.Q.next=()=>__made('What is 3 + 4?',['6','7','8'],{skill:'m1_add20',grade:1});0"
    for build in (True, False):
        with browser(s=seed(1, cocoaBuild=build)) as b:
            enter(b); b.ev(ask)
            if build:
                b.ev("SD.App.startGame('cocoa');0"); need(b, "SD.Whiteboard.mode()==='world'&&__board().length===1&&document.querySelector('#coLayer .co-mode')", 60, "a marshmallow order"); time.sleep(0.4)
                tap(b, ".co-bub.show .co-board-btn"); need(b, "SD.Whiteboard.isOpen()", 10, "the board"); time.sleep(0.4)
                check(b.ev("!document.querySelectorAll('.ws-ans').length&&!$i('mathBoard').querySelector('.ws-check').getClientRects().length&&__see('.ws-done')==='ok'&&__see('.ws-note')==='ok'&&/marshmallows in the mug/.test(document.querySelector('.ws-note').textContent)&&document.querySelector('.ws-done').textContent==='Back to the cocoa'"), "a marshmallow order offers answers, or no way back")
                typed(b, "3+4"); b.key("Escape"); b.shot("marshmallows.png")
                for w, h in ((390, 844), (844, 390), (1366, 768)): b.fit(w, h); time.sleep(0.3); check(b.ev("__see('.ws-done')==='ok'&&__see('.ws-note')==='ok'"), f"{w}x{h}: the way back to the cocoa")
                tap(b, ".ws-done"); check(b.ev("!SD.Whiteboard.isOpen()&&!SD.E.paused&&!__recs.length"), "back to the cocoa"); need(b, "document.querySelectorAll('#actions button').length>=4", 10, "the marshmallow buttons"); time.sleep(0.8)
                for t in ("Add 5", "Add 1", "Add 1", "Serve"): b.ev(f"[...document.querySelectorAll('#actions button')].find(x=>x.textContent.includes('{t}')).click();0"); time.sleep(0.15)
                need(b, "__recs.length===1&&__recs[0][1]", 5, "the marshmallows as the answer")
            else:       # opened, picked and checked in the same moment the order appears: the pick must not be lost
                b.ev("SD.Whiteboard.setQuestion(__made('x',['1','2']),'world');SD.Whiteboard.open();0"); need(b, "SD.Whiteboard.isOpen()", 10, "the board once"); b.ev("SD.Whiteboard.setQuestion(null);SD.App.startGame('cocoa');0")
                b.ev("window.__at=0;(()=>{const p=SD.Whiteboard.setPick;SD.Whiteboard.setPick=function(){p.apply(this,arguments);if(__at++)return;SD.Whiteboard.open();__pick(true).click();document.querySelector('.ws-check').click()}})();0"); need(b, "window.__at", 60, "an early pick"); need(b, "__recs.length===1&&__recs[0][1]", 10, "the early pick as the answer")
            quiet(b, "cocoa")
    with browser(path="index.html?perf=1") as b:
        enter(b); need(b, "$i('perfPanel')", 20, "the speed numbers"); b.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
        over = "(()=>{const p=$i('perfPanel').getBoundingClientRect();return [...document.querySelectorAll('.ws button,.ws h2,.ws-pic')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.left<p.right&&r.right>p.left&&r.top<p.bottom&&r.bottom>p.top}).map(e=>e.className)})()"
        for w, h in ((1366, 768), (1366, 600), (768, 1024), (390, 844), (844, 390)):
            b.fit(w, h); card(b, TWO); b.ev("SD.Whiteboard.open();0"); time.sleep(0.4); check(b.ev(over) == [], f"{w}x{h}: the speed numbers lie on {b.ev(over)}")
            tool(b, "pad", "touch"); time.sleep(0.3); check(b.ev(over) == [], f"{w}x{h}, number keys: the speed numbers lie on {b.ev(over)}")
            if h == 768: b.shot("speed-numbers.png")
        b.ev("SD.Q.cancel();0"); time.sleep(0.2); check(b.ev("Math.round($i('perfPanel').getBoundingClientRect().top)===96"), "the speed numbers do not go back"); quiet(b, "speed numbers")
    with browser(s=seed(1)) as b:       # a new child: the tour is on
        need(b, "window.SD&&SD.App&&document.querySelector('#playerGrid button')", 60, "the title"); b.ev(HELP + "__hook();document.querySelector('#playerGrid button').click();0"); need(b, "SD.App.mode==='hub'", 60, "town")
        need(b, "window.SD_TOUR&&document.querySelector('.fr-card')&&!document.querySelector('.fr-card').hidden", 60, "the tour"); card(b, TWO); time.sleep(0.8); check(b.ev("document.querySelector('.fr-card').hidden&&document.querySelector('.fr-ring').hidden"), "the tour lies over a question"); open_ws(b); time.sleep(0.6)
        check(b.ev("document.querySelector('.fr-card').hidden&&document.querySelector('.fr-ring').hidden&&!document.querySelector('#qBoardBtn.fr-target,.ws .fr-target')"), "the tour lies over the board, or points at it"); answer(b, True); need(b, "window.__res&&__res.correct===1", 6, "the answer"); need(b, "!document.querySelector('.fr-card').hidden", 15, "the tour again after the question"); quiet(b, "tour")
    with browser(844, 390) as b:
        enter(b); b.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
        for g in ("studio", "bakery"):
            b.ev(f"SD.App.startGame('{g}');0"); need(b, "SD.Q.isOpen()&&!$i('qAnswers').classList.contains('wait')", 90, f"a question in {g}"); check(b.ev("[...document.querySelectorAll('#qAnswers .ans,#qHear')].every(e=>__see(e)==='ok')"), f"{g}: the card on a phone on its side"); b.shot(f"{g}-card-side.png"); open_ws(b, "touch"); b.shot(f"{g}-board-side.png")
            answer(b, True, "touch"); need(b, "__recs.length", 6, "the answer"); b.ev("SD.Games.quit();__recs.length=0;0"); need(b, "SD.App.mode==='hub'", 30, "town")
        quiet(b, "phone on its side")

def town():
    print("\ntown", flush=True)
    with browser() as b:
        enter(b); b.ev(MAKE + "window.__b=null;SD.E.paused=true;SD.Q.bonus({question:SD.Q.next(),place:'santa',visit:'v',onAnswer(ok){window.__b=ok}}).then(()=>{SD.E.paused=false});0")
        need(b, "!$i('qAnswers').classList.contains('wait')&&SD.Q.isOpen()", 15, "Santa's question"); open_ws(b); answer(b, True)
        need(b, "window.__b===true", 5, "Santa's answer"); need(b, "!SD.Q.isOpen()&&!SD.Whiteboard.isOpen()", 8, "the end of Santa's card")
        check(b.ev("__recs.length===1&&__recs[0][1]&&SD.save.player.pendingSync.filter(x=>x.place==='santa').length===1"), "Santa's question is not recorded as before")
        sk = b.ev("SD.Q.realSkills().find(s=>s.id[0]==='m'&&s.grades.includes(4)).id")
        b.ev(f"SD.save.player.pendingRemediation={{skillId:'{sk}',grade:4}};0")
        b.ev("SD.Remediation.maybeShow();0")
        need(b, "!$i('remediationModal').hidden", 10, "the refresher"); b.ev("$i('remedTryBtn').click();0"); time.sleep(0.4)
        b.ev("$i('remedQBoard').scrollIntoView();0"); tap(b, "#remedQBoard"); need(b, "SD.Whiteboard.isOpen()", 5, "the workspace in the refresher"); typed(b, "5"); b.shot("refresher.png")
        answer(b, True); time.sleep(0.3); check(b.ev("!SD.Whiteboard.isOpen()&&!!document.querySelector('#remedQAnswers .right')"), "the refresher did not take the answer")
        need(b, "$i('remediationModal').hidden", 8, "the end of the refresher"); quiet(b, "town")

def card_():
    print("\non the card", flush=True)
    with browser() as b:
        enter(b); card(b, TWO); open_ws(b)
        check(b.ev("__ws()") == {"open": True, "title": b.ev("__ques.title"), "n": 4, "texts": [], "ink": 0, "grid": 0}, f"the board does not open empty: {b.ev('__ws()')}")
        # typing: click, words, signs, a new line; typing by itself; editing
        x, y = b.ev("__mid('.ws-board')"); b.click(x - 300, y - 100); typed(b, "4*3=12"); b.key("Enter"); typed(b, "12+7=19"); b.key("Enter"); typed(b, "a1"); b.key("Escape")
        check(b.ev("__ws().texts") == ["4×3=12", "12+7=19", "a1"], f"typed {b.ev('__ws().texts')}"); check(b.ev("!document.querySelector('#qAnswers .right,#qAnswers .wrong')&&!__recs.length"), "typing answered the question")
        tool(b, "undo"); check(b.ev("__ws().texts.length") == 2, "undo does not take the last text back"); tool(b, "redo"); check(b.ev("__ws().texts.length") == 3, "redo")
        # pen: a held drag, click to draw, undo, eraser, clear
        tool(b, "pen"); b.drag((x, y), (x + 200, y + 60)); one = b.ev("__ink()"); check(one > 500, f"the pen draws nothing ({one})")
        if b.ev("document.querySelector('.ws-tool[data-tool=click]').getAttribute('aria-pressed')") == "false": tool(b, "click")
        b.click(x, y + 100); b.pointer([{"type": "pointerMove", "duration": 20, "x": int(x + 15 * i), "y": int(y + 100 + (i % 3) * 5)} for i in range(1, 14)]); b.click(x + 195, y + 100); time.sleep(0.2)
        two = b.ev("__ink()"); check(two > one * 1.5, f"click to draw draws nothing ({one} -> {two})"); b.pointer([shot.MV(x + 300, y + 120)]); check(b.ev("__ink()") == two, "the pen is still down after the second click")
        tool(b, "undo"); check(abs(b.ev("__ink()") - one) < 40, "undo does not take the last line back"); b.shot("card-work.png")
        tool(b, "erase"); b.click(x + 100, y + 30); check(b.ev("__ink()") == 0 and b.ev("__ws().texts.length") == 3, "the eraser")
        tool(b, "clear"); check(b.ev("__ws().texts.length") == 0, "clear"); tool(b, "undo"); check(b.ev("__ws().texts.length") == 3, "clear cannot be undone")
        b.click(*b.ev("__mid('.ws-back')")); time.sleep(0.2); check(b.ev("!SD.Whiteboard.isOpen()&&SD.Q.isOpen()&&document.activeElement.id==='qBoardBtn'"), "Back does not lead back to the card"); open_ws(b); check(b.ev("__ws().texts.length") == 3, "the work is gone")
        # wrong with one try: the reason and Next on the page, then the right count
        answer(b, False); time.sleep(0.3); check(b.ev("__first[0]===false&&document.querySelectorAll('.ws-ans.wrong').length===1&&document.querySelectorAll('.ws-ans.reveal').length===1&&/Because/.test(document.querySelector('.ws-feed').textContent)"), "wrong answer"); b.shot("wrong-explained.png")
        time.sleep(0.9); tap(b, ".ws-next"); need(b, "window.__res", 5, "the end of the card"); check(b.ev("__res.correct===0&&!SD.Whiteboard.isOpen()"), "a wrong answer counts as right")
        # the same with a second try, beside the plain card: same records, same first-try reports
        got = []
        for ws in (False, True):
            b.ev("__recs.length=0;SD.save.player.haste=[];0"); card(b, TWO, retry=True)
            if ws:
                open_ws(b); answer(b, False); time.sleep(0.2); check(b.ev("SD.Whiteboard.isOpen()&&document.querySelectorAll('.ws-ans:disabled').length===1&&/again/.test(document.querySelector('.ws-feed').textContent)"), "no second try in the workspace"); b.shot("second-try.png"); need(b, "!$i('qAnswers').classList.contains('wait')", 8, "the answers"); answer(b, True)
            else: b.ev("__ques.answers[0].el.click();0"); time.sleep(0.2); need(b, "!$i('qAnswers').classList.contains('wait')", 8, "the answers"); b.ev("__ques.answers[1].el.click();0")
            need(b, "window.__res", 6, "the end of the card"); got.append(b.ev("[__recs.map(r=>r.slice(0,2)),__first,__res.correct,__res.total]"))
        check(got[0] == got[1] and got[0][2] == 0, f"the second try differs: card {got[0]}, workspace {got[1]}")
        # hurried: the card's wait holds here as well
        b.ev("window.__rw=SD.Q.rushWait;SD.Q.rushWait=()=>3;0")
        b.ev(f"SD.Q.cancel();window.__res=null;window.__ques={TWO};SD.Q.round({{count:1,question:__ques}}).then(r=>{{window.__res=r}});SD.Whiteboard.open();0"); time.sleep(0.9); b.click(*b.ev("__mid(__pick(true))")); check(b.ev("document.querySelector('.ws-check').disabled"), "an answer during the wait")
        need(b, "!document.querySelector('.ws-check').disabled", 6, "the end of the wait"); b.ev("SD.Q.rushWait=__rw;0"); tap(b, ".ws-check"); need(b, "window.__res&&__res.correct===1", 5, "the answer after the wait")
        # keyboard only: open, type, answer
        card(b, TWO); b.ev("$i('qBoardBtn').focus();0"); b.key("Enter"); need(b, "SD.Whiteboard.isOpen()", 5, "the workspace by key"); typed(b, "7+12"); b.key("Escape")
        for _ in range(60):
            if b.ev("document.activeElement===__pick(true)"): break
            b.key("Tab", 10); check(b.ev("$i('mathBoard').contains(document.activeElement)"), "Tab leaves the page")
        b.key("Enter"); 
        for _ in range(12):
            if b.ev("document.activeElement.classList.contains('ws-check')"): break
            b.key("Tab", 10)
        b.key("Enter"); need(b, "window.__res&&__res.correct===1", 5, "an answer by keyboard only")
        # ELA of every kind opens with its text; every math skill opens empty; no level or code anywhere on the page
        bad = b.ev(r"""(async()=>{const bad=[],wait=(ms)=>new Promise(r=>setTimeout(r,ms));for(const s of SD.Q.realSkills())for(const g of [s.grades[0]]){SD.Q.cancel();const q=SD.Q.fromSkill(s.id,g);SD.Q.round({count:1,question:q});if($i('qBoardBtn').hidden)bad.push(s.id+': no button');SD.Whiteboard.open();await wait(25);
          const m=$i('mathBoard'),w=__ws(),say=(h)=>{const d=document.createElement('div');d.innerHTML=h||'';d.querySelectorAll('svg').forEach(x=>x.remove());return d.textContent.toLowerCase().replace(/[^a-z0-9.,+×÷−]/g,'')},all=say(m.innerHTML);
          if(!w.open||w.n!==q.answers.length||w.ink||w.texts.length||w.grid)bad.push(s.id+': '+JSON.stringify(w));if(q.body&&!all.includes(say(q.body).slice(0,60))&&!say(q.title).includes(say(q.body).replace(/[.,]/g,''))&&!m.querySelector('.ws-pic svg'))bad.push(s.id+': the body is missing');
          if(/\bgrade\b|\blevel\b|\b[1-5]\.(NS|CA|G|M|DA|RC|RF)/i.test(m.textContent))bad.push(s.id+': shows a level');
          const a=document.querySelector('.ws-area').getBoundingClientRect();if(a.width<560||a.height<300)bad.push(s.id+': little room '+[a.width,a.height].map(Math.round))}SD.Q.cancel();return bad})()""")
        check(not bad, f"{len(bad)} skills: {bad[:8]}"); quiet(b, "card")
    # a game whose questions have a second try: wrong, then right, all in the workspace, pays the second-try coin once
    s = seed(1, "both"); s["players"][0]["qs"] = {"math": code("math:K"), "ela": code("ela:K")}
    with browser(s=s, clock=True) as b:
        enter(b); need(b, "SD.Q.byId.m0_count", 20, "the picture questions"); b.ev("window.__botOff=true;window.__turbo=true;SD.App.startGame('snowball');window.__c=SD.save.player.coins;0")
        need(b, "SD.Q.isOpen()&&__q.q&&__q.q.pics&&document.querySelectorAll('#qAnswers .ans').length===3&&!$i('qAnswers').classList.contains('wait')", 60, "the first card"); b.ev("window.__turbo=false;0"); time.sleep(0.4); open_ws(b); coins = []
        for ok in (False, True):
            hear(b); answer(b, ok); time.sleep(0.2); coins.append(b.ev("SD.save.player.coins-__c"))
        check(coins == [0, RETRY], f"second try in a game pays {coins}, not {[0, RETRY]}"); quiet(b, "second try"); b.ev("SD.Games.quit();0")
    with browser(s=seed(1)) as b:
        enter(b); b.ev("SD.Q.loadPictures().then(()=>{window.__pics=1});0"); need(b, "window.__pics", 20, "the picture questions")
        card(b, "SD.Q.fromSkill('m0_add')"); b.ev("$i('qCard').querySelectorAll('.q-tap').forEach(x=>x.click());0"); need(b, "!$i('qAnswers').classList.contains('wait')", 8, "the answers"); open_ws(b)
        check(b.ev("document.querySelectorAll('.ws-ans svg').length>=3&&document.querySelector('.ws-tool[data-tool=type]').hidden&&__see('.ws-hear')==='ok'"), "the picture question in the workspace")
        b.drag((500, 300), (560, 360)); check(b.ev("__ink()") > 100, "no drawing on a picture question"); b.shot("pictures.png")
        hear(b); answer(b, True); need(b, "window.__res&&__res.correct===1", 6, "the picture answer"); quiet(b, "pictures")

def steps():
    print("\nsteps", flush=True)
    find = lambda sk, g, cond: f"(()=>{{for(let i=0;i<5000;i++){{const q=SD.Q.fromSkill('{sk}',{g});if({cond})return q}}throw new Error('no such question')}})()"
    said = "[...document.querySelectorAll('.ws-steps li')].map(x=>{const c=x.cloneNode(true);c.querySelectorAll('span').forEach(f=>{if(f.children.length===3)f.replaceWith(f.children[0].textContent+'/'+f.children[2].textContent)});return c.textContent})"
    miss = "document.querySelectorAll('.ws-ans')[__ques.answers.findIndex(a=>a.why)].click();document.querySelector('.ws-check').click();0"
    with browser(1366, 600) as b:
        enter(b)
        for sk, g, cond in (("m5_order", 5, "/\\+ .*÷/.test(q.title)&&q.answers.some(a=>a.why)"), ("m3_perimeter", 3, "q.answers.some(a=>a.why)"), ("m2_sub100", 2, "q.model.steps.length>3&&q.answers.some(a=>a.why)"), ("m5_fracUnlike", 5, "q.answers.some(a=>a.why)"), ("m1_add20", 1, "q.answers.some(a=>a.why)"), ("m5_div", 5, "q.model.steps.length>6&&q.answers.some(a=>a.why)")):
            card(b, find(sk, g, cond)); open_ws(b); check(b.ev("document.querySelector('.ws-steps').hidden"), f"{sk}: steps nobody asked for"); room = b.ev("document.querySelector('.ws-board').clientHeight")
            tool(b, "steps"); b.ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"); check(b.ev("__see('.ws-steps')") == "ok", f"{sk}: no steps"); check(b.ev(said) == b.ev("__ques.model.steps.map(s=>s.ask)"), f"{sk}: before the answer: {b.ev(said)}")
            check(b.ev("(()=>{const s=document.querySelector('.ws-steps').getBoundingClientRect(),w=document.querySelector('.ws-board').getBoundingClientRect();return s.bottom<=w.top&&w.height>=150})()"), f"{sk}: the steps lie on the work")
            tool(b, "steps"); b.ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"); check(b.ev("document.querySelector('.ws-steps').hidden&&document.querySelector('.ws-board').clientHeight") == room, f"{sk}: the board does not get its room back")
            b.ev("__ques.answers.length;SD.Whiteboard.close();SD.Whiteboard.open();0"); card(b, find(sk, g, cond)); open_ws(b); b.ev(miss); time.sleep(0.4)
            check(b.ev(said) == b.ev("__ques.model.steps.map(s=>s.say)"), f"{sk}: after a miss: {b.ev(said)}")
            told = b.ev("__ques.answers.find(a=>a.why).feedback"); check(told in b.ev("document.querySelector('.ws-feed').innerText"), f"{sk}: the mistake is not named"); check(b.ev("!document.querySelector('.ws-feed .q-why').getClientRects().length"), f"{sk}: the steps are told twice")
            b.key("Escape"); check(b.ev("$i('qFeed').textContent") == "Not quite." + told + " " + b.ev("(()=>{const d=document.createElement('div');d.innerHTML=__ques.explain;return d.textContent})()"), f"{sk}: the card says {b.ev('$i(chr)'.replace('chr', chr(39) + 'qFeed' + chr(39)) + '.textContent')}")
            check(b.ev("__see('#qNext')==='ok'&&__see('#qFeed .fb-text')==='ok'"), f"{sk}: the reason does not fit the card"); b.shot(f"steps-{sk}.png")
        for sk, g, cond, want in (("m3_addsub", 3, "/−/.test(q.title)", 6), ("m5_div", 5, "true", 0), ("m5_decOps", 5, "/^What is \\d\\.\\d \\+ \\d\\.\\d\\d/.test(q.title)", 0)):
            card(b, find(sk, g, cond)); open_ws(b); tool(b, "steps"); tool(b, "grid"); tap(b, ".ws-own"); cells = b.ev(GRID); rows = ["".join(v for k, v in sorted(cells.items(), key=lambda x: int(x[0][2:])) if k[0] == r) for r in "12"]
            a, c = b.ev("__ques.model.setup.rows"); check((rows == [a, c]) if sk != "m5_div" else rows == [c + a, ""], f"{sk}: the grid holds {rows}"); check(b.ev("document.querySelectorAll('.ws-grid .on').length===1"), "no cell to type in")
            if sk == "m5_decOps": check(len({k[2:] for k, v in cells.items() if v == "."}) == 1, "the points are not in one column")
        card(b, TWO); open_ws(b); check(b.ev("document.querySelector('.ws-tool[data-tool=steps]').hidden"), "steps without a model"); tool(b, "grid"); check(b.ev("document.querySelector('.ws-own').hidden"), "numbers without a model")
        b.ev("SD.Q.loadPictures().then(()=>{window.__pics=1});0"); need(b, "window.__pics", 20, "the picture questions"); card(b, "SD.Q.fromSkill('m0_add')"); b.ev("SD.Whiteboard.open();0"); check(b.ev("!!__ques.model&&document.querySelector('.ws-tool[data-tool=steps]').hidden"), "steps to read on a picture question")
        quiet(b, "steps")

GRID = "Object.fromEntries([...document.querySelectorAll('.ws-cell')].filter(c=>c.textContent).map(c=>[c.dataset.r+','+c.dataset.c,c.textContent]))"
# op, keys on a keyboard, what must stand in which cell ("row,column")
SUMS = {"948-915": ("−", ["9", "4", "8", "Enter", "9", "1", "5", "Enter", "3", "3"], {"1,4": "9", "1,5": "4", "1,6": "8", "2,4": "9", "2,5": "1", "2,6": "5", "3,6": "3", "3,5": "3"}),
        "34x27": ("×", ["3", "4", "Enter", "2", "7", "Enter", "8", "carry", "2", "3", "2", "Enter", "0", "8", "6", "Enter", "8", "1", "9"], {"1,5": "3", "1,6": "4", "2,5": "2", "2,6": "7", "0,5": "2", "3,6": "8", "3,5": "3", "3,4": "2", "4,6": "0", "4,5": "8", "4,4": "6", "5,6": "8", "5,5": "1", "5,4": "9"}),
        "1368/4": ("÷", ["4", "Enter", "1", "3", "6", "8", "ArrowUp"] + ["ArrowLeft"] * 3 + ["3", "4", "2", "Enter"], {"1,1": "4", "1,2": "1", "1,3": "3", "1,4": "6", "1,5": "8", "0,3": "3", "0,4": "4", "0,5": "2"}),
        "3.4+0.75": ("+", ["3", ".", "4", "0", "Enter", "0", ".", "7", "5", "Enter", "5", "1", ".", "4"], {"1,3": "3", "1,4": ".", "1,5": "4", "1,6": "0", "2,3": "0", "2,4": ".", "2,5": "7", "2,6": "5", "3,6": "5", "3,5": "1", "3,4": ".", "3,3": "4"})}
def sums():
    print("\nsums in the grid", flush=True)
    for touch in (False, True):
        with browser(*((1024, 768) if touch else (1366, 600))) as b:
            if touch: b.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
            enter(b); kind = "touch" if touch else "mouse"
            for name, (op, keys, want) in SUMS.items():
                card(b, TWO)
                if touch:
                    open_ws(b, kind); tool(b, "grid", kind); tap(b, f".ws-op:nth-of-type({'+−×÷'.index(op) + 1})", kind)
                    for k in keys: tap(b, f'.ws-pad [data-k="{k}"]', kind)
                else:
                    b.ev("$i('qBoardBtn').focus();0"); b.key("Enter"); need(b, "SD.Whiteboard.isOpen()", 5, "the workspace")
                    for _ in range(20):
                        if b.ev("document.activeElement.dataset.tool==='grid'"): break
                        b.key("Tab", 10)
                    b.key("Enter")
                    for _ in range("+−×÷".index(op)): b.key("Tab", 10)
                    b.key("Enter")
                    for k in keys: b.key("c" if k == "carry" else k, 10)
                time.sleep(0.2); got = b.ev(GRID); check(got == want, f"{name} by {kind}: {got}, not {want}")
                b.shot(f"sum-{kind}-{list(SUMS).index(name)}.png")
                if touch: tap(b, '.ws-pad [data-k="done"]', kind)
                answer(b, True, kind); need(b, "window.__res&&__res.correct===1", 5, "the answer")
                print(f"  {name:9} {kind}", flush=True)
            quiet(b, "sums")

LONG = "__made('What is this story mostly about?',['A dog finds a warm place to sleep.','A girl learns to skate with help.','Ice is cold.','Skates cost a lot of money today.'],{subject:'ela',body:'<div style=\"font-size:24px;line-height:1.5;text-align:left\">'+'Lena wobbled on the ice. Her brother held her hand and told her to bend her knees. Soon she could glide on her own. '.repeat(3)+'</div>'})"
def sizes():
    print("\nsizes", flush=True)
    with browser() as b:
        enter(b); b.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
        for name, w, h, least in (("chromebook", 1366, 768, (1010, 420)), ("chromebook-low", 1366, 600, (1010, 380)), ("tablet", 1024, 768, (640, 400)), ("tablet-up", 768, 1024, (640, 400)), ("phone-up", 390, 844, (360, 260)), ("small-phone", 360, 640, (330, 130)), ("phone-side", 844, 390, (500, 200))):
            b.fit(w, h)
            for what, q in (("two", TWO), ("read", LONG), ("pic", "SD.Q.fromSkill(['m2_time','m3_area','m1_time'].find(i=>SD.Q.byId[i])||SD.Q.realSkills().find(s=>s.id[0]==='m'&&/svg/.test((SD.Q.fromSkill(s.id)||{}).body||'')).id)")):
                card(b, q); open_ws(b, "touch")
                out = b.ev("""(()=>{const bad=[];document.querySelectorAll('.ws-back,.ws-hear,.ws-check,.ws-ans').forEach(e=>{const s=__see(e),r=e.getBoundingClientRect();if(s!=='ok')bad.push([e.className,s]);if(r.height<44||r.width<44)bad.push([e.className,'small',r.width,r.height]);if(e.scrollWidth>e.clientWidth+2)bad.push([e.className,'cut off'])});
                  const t=$i('wsTitle').getBoundingClientRect(),m=document.querySelector('.ws-main').getBoundingClientRect();if(t.bottom>m.top+2||t.top<0||t.right>innerWidth)bad.push(['title',t.top,t.bottom,m.top]);document.querySelectorAll('.ws-tool').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&(r.height<44||r.width<44))bad.push([e.dataset.tool,'small'])});
                  const a=document.querySelector('.ws-area').getBoundingClientRect();return {bad,room:[Math.round(a.width),Math.round(a.height)]}})()""")
                check(not out["bad"], f"{name}, {what}: {out['bad'][:4]}")
                if what == "two": check(out["room"][0] >= least[0] and out["room"][1] >= least[1], f"{name}: room {out['room']}, wanted {least}")
                print(f"  {name:14} {what:5} room {out['room'][0]} x {out['room'][1]}", flush=True)
                a = b.ev("(()=>{const r=document.querySelector('.ws-board').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()"); X, Y = a[0] + a[2] * .4, a[1] + a[3] * .35
                tool(b, "pen", "touch"); M = lambda x, y, d=20: {"type": "pointerMove", "duration": d, "x": int(x), "y": int(y)}
                b.pointer([M(X, Y, 0), shot.DN] + [M(X + 8 * i, Y + 4 * i) for i in range(1, 9)] + [shot.UP], "touch"); check(b.ev("__ink()") > 100, f"{name}, {what}: a finger draws nothing")
                if what == "two":
                    tool(b, "type", "touch")
                    for k in "12+7=19": tap(b, f'.ws-pad [data-k="{k}"]', "touch")
                    r = b.ev("__see('.ws-typer')"); check(r == "ok", f"{name}: the text being typed is {r}"); b.shot(f"{name}-typing.png"); tap(b, '.ws-pad [data-k="done"]', "touch"); check(b.ev("__ws().texts[0]") == "12+7=19", f"{name}: typed {b.ev('__ws().texts')}")
                    # turned while working: nothing is lost
                    b.fit(h, w); time.sleep(0.2); b.fit(w, h); time.sleep(0.2); check(b.ev("__ws().texts.length===1&&__ink()>100"), f"{name}: turning the screen loses work")
                b.shot(f"{name}-{what}.png")
                if what == "two": answer(b, True, "touch"); need(b, "window.__res&&__res.correct===1", 5, "the answer by touch")
                b.ev("SD.Q.cancel();0")
        quiet(b, "sizes")

LABEL, SIZES = 11, [(1366, 768), (1366, 600), (1024, 768), (768, 1024), (390, 844), (844, 390), (911, 400)]
# smallest label in a picture, in px on the screen; what of a picture is cut off by its frame or the window
PIC = r"""window.__lab=(root)=>{const l=[...root.querySelectorAll('svg text')].filter(t=>/[\w?]/.test(t.textContent)).map(t=>{const s=t.ownerSVGElement,r=s.getBoundingClientRect(),v=s.viewBox.baseVal;return parseFloat(t.getAttribute('font-size'))*Math.min(r.height/v.height,r.width/v.width)});return l.length?Math.min(...l):0};
 window.__cut=(root,frame)=>{const f=frame.getBoundingClientRect(),bad=[];root.querySelectorAll('svg,svg text,img').forEach(x=>{const r=x.getBoundingClientRect();if(r.width&&(r.left<f.left-1||r.right>f.right+1||r.top<f.top-1||r.bottom>f.bottom+1))bad.push((x.textContent||x.tagName).slice(0,12))});return bad.slice(0,3)};
 window.__sweep=async(grade,smallest)=>{const out={bad:[],pics:0,eqs:0,least:99},wait=(ms)=>new Promise(r=>setTimeout(r,ms)),list=SD.Q.realSkills().filter(s=>s.grades.includes(grade));SD.Q.cancel();
  for(const s of list){let q=SD.Q.fromSkill(s.id,grade);if(!q)continue;const wd=(x)=>{const m=/viewBox="0 0 ([\d.]+) ([\d.]+)/.exec(x.body||'');return m?m[1]/m[2]:0};for(let i=0;i<25&&wd(q);i++){const n=SD.Q.fromSkill(s.id,grade);if(n&&wd(n)>wd(q))q=n}const pic=/<svg|<img/.test(q.body||'');if(!pic&&!q.body)continue;SD.Q.round({count:1,question:q});await wait(30);
   const card=__lab($i('qBody')),cw=(x=>x?x.getBoundingClientRect().width:0)($i('qBody').querySelector('svg,img'));SD.Whiteboard.open();await wait(40);const say=(t)=>out.bad.push([s.id,...[t].flat()].join(' '));
   const p=document.querySelector('.ws-pic'),e=document.querySelector('.ws-eq'),ei=document.querySelector('.ws-eqin'),a=document.querySelector('.ws-area').getBoundingClientRect();
   if(pic&&!p.hidden){out.pics++;const l=__lab(p),c=__cut(p,p);if(l){out.least=Math.min(out.least,l);if(l<Math.min(smallest,card*.98))say(['labels',l.toFixed(1),'card',card.toFixed(1)])}if(c.length&&p.classList.contains('small'))say(['cut',c]);
    const w=(x=>x?x.getBoundingClientRect().width:0)(p.querySelector('svg,img'));if(innerWidth>=1024&&p.classList.contains('small')&&w<cw*.9)say(['picture',Math.round(w),'card',Math.round(cw)])}
   if(!e.hidden){out.eqs++;const r=ei.getBoundingClientRect();if(r.left<-1||r.right>innerWidth+1||[...ei.querySelectorAll('*')].some(x=>{const z=x.getBoundingClientRect();return z.right>innerWidth+1||z.left<-1}))say(['equation cut',Math.round(r.left),Math.round(r.right)]);
    const px=Math.min(...[...ei.querySelectorAll('*'),ei].filter(x=>[...x.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(x=>parseFloat(getComputedStyle(x).fontSize)*(ei.style.zoom||1)));if(px<14)say(['equation',px.toFixed(1),'px'])}
   if(a.width<300||a.height<110)say(['room',Math.round(a.width),Math.round(a.height)]);
   [...document.querySelectorAll('.ws-back,.ws-hear,.ws-check,.ws-ans')].forEach(x=>{const m=__see(x);if(m!=='ok')say([x.className,m])});document.querySelectorAll('.ws-ans > span').forEach(x=>{if(x.scrollWidth>x.clientWidth+2)say(['answer cut',x.textContent])});
   const t=$i('wsTitle');if(t.scrollWidth>t.clientWidth+2||t.getBoundingClientRect().bottom>document.querySelector('.ws-main').getBoundingClientRect().top+3)say('title');SD.Q.cancel();await wait(5)}
  return out};"""
def print_size(b, big): b.ev(f"SD.save.player.access=Object.assign({{}},SD.save.player.access,{{largePrint:'{big}'}});SD.Access.apply(SD.save.player);0"); check(b.ev("document.body.classList.contains('a11y-xlarge')") == (big == "xlarge"), "print size not set")
def pics():
    print("\npictures and equations", flush=True)
    with browser() as b:
        enter(b); b.ev(PIC + "0")
        for big in ("normal", "xlarge"):
            print_size(b, big)
            for w, h in SIZES:
                b.fit(w, h); time.sleep(0.3); n, e, least, bad = 0, 0, 99, []
                for g in (1, 3, 5):
                    r = b.ev(f"__sweep({g},{LABEL if w < 1000 else 16})"); n += r["pics"]; e += r["eqs"]; least = min(least, r["least"]); bad += r["bad"]
                print(f"  {w}x{h} {big:7} {n} pictures, {e} equations, smallest label {least:.1f} px, {len(bad)} wrong", flush=True)
                check(n >= 10 and e >= 8, f"{w}x{h}: only {n} pictures, {e} equations"); check(least >= LABEL - 0.1, f"{w}x{h} {big}: a label of {least:.1f} px"); check(not bad, f"{w}x{h} {big}: {bad[:6]}")
        print_size(b, "normal"); b.fit(1366, 768)
        for sk in ("m3_round", "m3_fractions", "m1_coins", "m3_area"): card(b, f"SD.Q.fromSkill('{sk}',{sk[1]})"); open_ws(b); b.shot(f"pic-{sk}.png")
        quiet(b, "pics")

def charts():
    print("\nhelper charts", flush=True)
    look = r"""(()=>{const bad=[],see=(e,n)=>{const m=__see(e);if(m!=='ok')bad.push(n+' '+m)},ws=SD.Whiteboard.isOpen(),p=document.querySelector('#mathToolsDock .mt-panel'),r=p.getBoundingClientRect(),hit=(e,n)=>{const q=e.getBoundingClientRect();if(q.width&&q.left<r.right-2&&q.right>r.left+2&&q.top<r.bottom-2&&q.bottom>r.top+2)bad.push('chart over '+n)};
     see(p,'chart');see('#mtCloseBtn','close');if(ws){hit($i('wsTitle'),'question');hit(document.querySelector('.ws-hear'),'speaker');hit(document.querySelector('.ws-foot'),'answers');if(innerWidth>=640)hit(document.querySelector('.ws-board'),'board');document.querySelectorAll('.ws-ans').forEach(x=>see(x,'answer'))}
     else{hit($i('qTitle'),'question');document.querySelectorAll('#qAnswers .ans').forEach(x=>{see(x,'answer');hit(x,'answer')})}
     const cells=[...p.querySelectorAll('.hc-cell,.mt-cell')].filter(x=>x.getClientRects().length),b=p.querySelector('.mt-body:not([hidden])')||p,last=cells[cells.length-1].getBoundingClientRect();if(ws&&last.bottom>r.bottom+1)bad.push('rows cut '+Math.round(last.bottom-r.bottom));if(ws&&cells.some(x=>x.scrollWidth>x.clientWidth+3))bad.push('numbers cut');if(ws&&!document.querySelector('.ws').classList.contains('tall')){const a=document.querySelector('.ws-area').getBoundingClientRect(),q=document.querySelector('.ws-board').getBoundingClientRect();if(q.width<260||q.height<110)bad.push('board '+[q.width,q.height].map(Math.round))}
     return {bad,cell:[Math.round(cells[0].getBoundingClientRect().width),Math.round(cells[0].getBoundingClientRect().height)]}})()"""
    with browser() as b:
        enter(b); b.ev("SD.save.player.mathScaffold={forcedHundreds:true,forcedMult:true};SD.save.player.grade=3;0")
        for big in ("normal", "xlarge"):
            print_size(b, big)
            for w, h in SIZES:
                b.fit(w, h); time.sleep(0.2)
                for kind in ("hundreds", "mult"):
                    for board in (False, True):
                        if not board and w < 700: continue          # there the chart lies over the plain card, as before
                        card(b, TWO); b.ev("SD.MathTools.close();0"); 
                        if board: b.ev("SD.Whiteboard.open();0"); need(b, "SD.Whiteboard.isOpen()", 10, "the board")
                        b.ev(f"SD.MathTools.open('{kind}');0"); time.sleep(0.45); r = b.ev(look)
                        check(not r["bad"], f"{w}x{h} {big}, {kind} {'on the board' if board else 'on the card'}: {r['bad'][:4]}")
                        if board and big == "normal": b.shot(f"chart-{kind}-{w}x{h}.png")
                        if board: b.ev("SD.MathTools.close();0"); time.sleep(0.1); check(b.ev("document.querySelector('.ws-area').style.marginRight===''&&SD.Whiteboard.isOpen()"), "the board does not get its room back")
                print(f"  {w}x{h} {big}  cell {r['cell'][0]} x {r['cell'][1]}", flush=True)
        # a chart opened from a moving game opens beside the board, and both go away together
        print_size(b, "normal"); b.fit(1366, 768); b.ev("SD.Q.cancel();SD.App.startGame('sled');0"); need(b, "document.querySelector('#sledPick .btn')", 30, "the slope picker"); b.ev("document.querySelector('#sledPick .btn').click();0"); need(b, "SD.Whiteboard.mode()==='world'&&__board().length===1", 60, "a sled question")
        b.ev("SD.MathTools.close();SD.MathTools.toggle('mult');0"); need(b, "SD.Whiteboard.isOpen()", 10, "the board with a chart"); time.sleep(0.5); r = b.ev(look); check(not r["bad"], f"chart in a game: {r['bad'][:4]}")
        tap(b, ".ws-back"); time.sleep(0.2); check(b.ev("!SD.Whiteboard.isOpen()&&!SD.MathTools.isOpen()&&!SD.E.paused"), "chart and board do not close together"); quiet(b, "charts")

def switch():
    print("\none switch", flush=True)
    lit = "(document.querySelector('.ws .scan-focus')||{})"
    def hit(b, js, what, key="Space"):
        if not b.maybe(f"(e=>{js})({lit})", 45): check(False, f"the scan never reaches {what}"); return
        b.key(key, 15); time.sleep(0.12)
    s = seed(); s["players"][0]["access"] = {"switchScan": 1500}
    with browser(s=s) as b:
        enter(b); check(b.ev("SD.Access.current().switchScan") > 0, "scanning is not on")
        card(b, TWO, retry=True); b.ev("SD.Whiteboard.open();0"); need(b, "SD.Whiteboard.isOpen()", 10, "the board"); time.sleep(0.3)
        check(b.ev(f"__see({lit})==='ok'"), "nothing visible is lit"); b.shot("switch.png")
        hit(b, "e===__pick(false)", "a wrong answer"); check(b.ev(f"{lit}===document.querySelector('.ws-check')"), "the scan does not go on at Check"); hit(b, "e.classList&&e.classList.contains('ws-check')", "Check", "Enter")
        need(b, "document.querySelectorAll('.ws-ans.wrong').length===1", 5, "the wrong answer"); time.sleep(0.3); check(b.ev(f"__see({lit})==='ok'"), "the scan is lost after a wrong answer")
        # tools: a grid, digits, undo, back to the answers
        hit(b, "e.classList&&e.classList.contains('ws-rail')", "the tools"); hit(b, "e.dataset&&e.dataset.tool==='grid'", "Grid"); hit(b, "e.textContent==='+'", "the + grid"); hit(b, "e.dataset&&e.dataset.k==='7'", "the key 7"); check(b.ev(GRID) == {"1,6": "7"}, "a digit by switch"); hit(b, "e.dataset&&e.dataset.k==='done'", "OK")
        hit(b, "e.classList&&e.classList.contains('ws-back')", "Back"); check(b.ev("!SD.Whiteboard.isOpen()"), "Back by switch"); time.sleep(0.2)
        check(b.ev("!!document.querySelector('#qCard .scan-focus')"), "the card does not scan again"); b.ev("SD.Whiteboard.open();0"); time.sleep(0.3)
        hit(b, "e===__pick(true)", "the right answer"); hit(b, "e.classList&&e.classList.contains('ws-check')", "Check"); need(b, "window.__res&&__res.total===1", 6, "the end of the card")
        time.sleep(0.3); check(b.ev("!SD.Access.isScanning()"), "the scan goes on after the card")
        card(b, TWO); b.ev("SD.Whiteboard.open();0"); time.sleep(0.3); hit(b, "e===__pick(false)", "a wrong answer"); hit(b, "e.classList&&e.classList.contains('ws-check')", "Check"); time.sleep(1); hit(b, "e.classList&&e.classList.contains('ws-next')", "Next"); need(b, "window.__res&&__res.correct===0", 6, "the end after Next"); quiet(b, "switch")

def press():
    print("\npresses, prompts, print", flush=True)
    with browser(s=seed(1, questionVoice="tap"), voice=VOICE) as b:
        enter(b); b.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5}); card(b, TWO); open_ws(b, "touch")
        x, y = b.ev("__mid(__pick(true))"); b.pointer([shot.MV(x, y), shot.DN, {"type": "pause", "duration": 900}, shot.UP], "touch"); time.sleep(0.2)
        check(b.ev("__pick(true).getAttribute('aria-pressed')==='true'&&!document.querySelector('.ws-ans.no')&&!document.querySelector('.ws-check').disabled"), "a slow press does not choose")
        x, y = b.ev("__mid('.ws-tool[data-tool=erase]')"); b.pointer([shot.MV(x, y), shot.DN, {"type": "pause", "duration": 900}, shot.UP], "touch"); time.sleep(0.3); check(b.ev("document.querySelector('.ws-board').dataset.tool") == "erase", "a slow press on a tool does nothing")
        tool(b, "cross", "touch"); tap(b, ".ws-ans:nth-child(3)", "touch"); check(b.ev("/crossed out/.test(document.querySelector('.ws-ans.no').getAttribute('aria-label'))&&__pick(true).getAttribute('aria-pressed')==='true'"), "Cross out"); tap(b, ".ws-ans:nth-child(3)", "touch"); check(b.ev("!document.querySelector('.ws-ans.no')&&document.querySelectorAll('.ws-ans')[2].getAttribute('aria-pressed')==='true'"), "a crossed-out answer cannot be chosen")
        x, y = b.ev("__mid('.ws-ans:nth-child(1)')"); b.pointer([shot.MV(x, y), {"type": "pointerDown", "button": 2}, {"type": "pointerUp", "button": 2}]); time.sleep(0.2); check(b.ev("document.querySelectorAll('.ws-ans')[0].classList.contains('no')"), "a right click does not cross out")
        # must be heard first
        b.ev("SD.Q.loadPictures().then(()=>{window.__pics=1});0"); need(b, "window.__pics", 20, "the picture questions"); b.ev("SD.Q.cancel();window.__res=null;window.__ques=SD.Q.fromSkill('m0_add');SD.Q.round({count:1,question:__ques}).then(r=>{window.__res=r});0"); need(b, "$i('qCard').classList.contains('need-tap')", 5, "tap to hear on the card"); time.sleep(0.8)
        b.ev("SD.Whiteboard.open();0"); time.sleep(0.4); b.shot("tap-to-hear.png"); hear(b); time.sleep(0.8); check(b.ev("document.querySelector('.ws-tap').hidden"), "the prompt stays"); answer(b, True, "touch"); need(b, "window.__res&&__res.correct===1", 6, "the answer after hearing")
        # print size, and a sign that there is more to read
        size = "parseFloat(getComputedStyle($i('wsTitle')).fontSize)"; q = "__made('What is 7 + 5?',['11','12','13'])"
        # shown as grade 4, like the question: the card's words are bigger for a child shown as grade 1 or 2 (L-06), the workspace's are not yet
        b.ev("SD.save.player.grade=4;0")
        print_size(b, "normal"); card(b, q); b.ev("SD.Whiteboard.open();0"); time.sleep(0.2); one = b.ev(size); check(one >= b.ev("parseFloat(getComputedStyle($i('qTitle')).fontSize)") * 0.95, "the question is smaller than on the card"); print_size(b, "xlarge"); card(b, q); b.ev("SD.Whiteboard.open();0"); time.sleep(0.2); check(b.ev(size) > one * 1.25, "extra-large print does not enlarge the question"); print_size(b, "normal")
        b.fit(390, 844); card(b, LONG); b.ev("SD.Whiteboard.open();0"); time.sleep(0.3); check(b.ev("__see('.ws-more')==='ok'"), "nothing says there is more to read"); b.shot("more.png"); b.ev("document.querySelector('.ws-pic').scrollTo(0,9999);0"); time.sleep(0.2); check(b.ev("document.querySelector('.ws-more').hidden"), "the sign stays at the end")
        # upright: answers and number keys together on a tablet, a clear way back on a small phone
        for w, h, both in ((768, 1024, True), (390, 844, True), (360, 640, False)):
            b.fit(w, h); card(b, TWO); b.ev("SD.Whiteboard.open();0"); time.sleep(0.2); tool(b, "type", "touch"); time.sleep(0.2); check(b.ev("__see('.ws-pad [data-k=\"5\"]')") == "ok", f"{w}x{h}: no number keys"); check((b.ev("__see('.ws-ans')") == "ok") == both, f"{w}x{h}: answers with the number keys"); check(b.ev("document.querySelector('.ws-area').clientHeight") >= 150, f"{w}x{h}: no room to work with the keys")
            if not both: tap(b, ".ws-toans", "touch"); check(b.ev("__see('.ws-ans')") == "ok", f"{w}x{h}: the way back to the answers")
        quiet(b, "press")

def lost():
    print("\nfiles not there", flush=True); js, css = "js/core/workspace/workspace.js", "css/workspace.css"
    for what, file in (("no script", js), ("no styles", css), ("empty script", js), ("empty styles", css), ("no reply", js), ("no reply for the styles", css)):
        for early in (False, True) if what[:2] == "no" and "reply" not in what else (False,):          # early: the quiet fetch ahead has failed already
            blocked.clear(); slow.clear(); wrong.clear()
            if "reply" in what: slow.add(file)
            elif "empty" in what: wrong[file] = "text/javascript" if file == js else "text/css"
            else: blocked.add(file)
            with browser() as b:
                if file in blocked: b.expect(r"\[request\] 404 .*/" + file.replace(".", r"\."), "taken away to see what the child is told")
                enter(b); b.ev("SD.App.startGame('sled');0"); need(b, "document.querySelector('#sledPick .btn')", 30, "the slope picker"); b.ev("document.querySelector('#sledPick .btn').click();0"); need(b, "SD.Whiteboard.mode()==='world'&&__board().length===1", 60, "a sled question")
                if early: time.sleep(2.2)
                b.ev("__board()[0].click();0"); time.sleep(0.05)
                if "reply" in what: time.sleep(0.4); check(b.ev("__see('#boardWait')==='ok'&&SD.E.paused"), f"{what}: no sign while it is on its way"); b.shot("opening.png")
                need(b, "/did not open/.test($i('toast').textContent)", 12, f"{what}: a word to the child"); check(b.ev("!SD.Whiteboard.isOpen()&&!$i('boardWait')&&!SD.E.paused&&$i('mathBoard').hidden"), f"{what}: the game does not go on")
                b.ev("SD.Games.quit();0"); need(b, "SD.App.mode==='hub'", 30, "town"); card(b, TWO); b.ev("$i('toast').textContent='';0")
                if "reply" not in what: tap(b, "#qBoardBtn"); need(b, "/did not open/.test($i('toast').textContent)", 12, f"{what}: a word on the card"); b.ev("__ques.answers[1].el.click();0"); need(b, "window.__res&&__res.correct===1", 6, f"{what}: an answer on the plain card"); card(b, TWO)
                blocked.clear(); slow.clear(); wrong.clear(); b.errors(); open_ws(b); check(b.ev("getComputedStyle($i('mathBoard')).position==='fixed'&&__see('.ws-check')==='ok'"), f"{what}: the next try does not open"); answer(b, True); need(b, "window.__res&&__res.correct===1", 6, "the answer"); quiet(b, what)
            print(f"  {what}{', fetched ahead' if early else ''}", flush=True)

def main():
    parts = {"games": games, "tasks": tasks, "town": town, "card": card_, "steps": steps, "sums": sums, "sizes": sizes, "pics": pics, "charts": charts, "switch": switch, "press": press, "lost": lost}
    for n in sys.argv[1:] or parts: parts[n]()
    print("\n" + ("FAIL" if fails else "PASS"))
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)

if __name__ == "__main__": driver.main(main)
