#!/usr/bin/env python3
"""The workspace (js/core/workspace/): the full-screen page to work a question out, in the real game, with real key presses,
mouse and touch. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_workspace.py [part ...]      Exit code 0 = pass, 1 = fail. Pictures: shots/review/L-10/

  games   in each of the nine games: the Board button is there and can be pressed, the page opens over the stopped game with
          the question and its choices, and an answer picked there pays, records and goes on as one given in the game does
  town    Santa's question and the refresher lesson
  card    typing, drawing, undo, redo, eraser, clear, keeping the work, a wrong and a right answer against the plain card (first
          try, second try, explanation, Next), the card's own waits, keyboard only, ELA, picture questions, no set-up drawn
  sums    948 - 915, 34 x 27, 1,368 / 4 and 3.4 + 0.75 in the typed grids, by keyboard only and by touch only
  sizes   Chromebook, touch tablet both ways, phone both ways: nothing cut off or covered, targets big enough, room to work
  lost    the file cannot be loaded: a word to the child, the game goes on, the next try works
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot

WORLD, CARD = ["sled", "skating", "delivery", "fishing", "cocoa"], ["snowball", "bakery", "snowman", "studio"]
OUT = os.path.join(shot.ROOT, "shots", "review", "L-10")
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
with open(os.path.join(shot.ROOT, "tests", "payouts.json"), encoding="utf-8") as fh: PINS = json.load(fh)
FIRST, RETRY = {g: v["answers"][0] for g, v in PINS["games"].items()}, PINS["rates"]["retry"]

asked, blocked = [], set()
class Handler(shot.Handler):
    def do_GET(self):
        p = self.path.split("?")[0].lstrip("/"); asked.append(p)
        if p in blocked: return self.send_error(404)
        return super().do_GET()
shot.Handler = Handler

fails = []
def check(ok, what):
    if not ok: fails.append(what); print("  FAIL", what, flush=True)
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
  SD.Q.record=function(q,first,ms){__recs.push([q.skill,!!first,Math.round(ms)]);window.__turbo=false;return r.apply(this,arguments)}};"""
def code(name):       # the scrambled name of a question level, as in tools/test_k_level.py
    h = 0x811c9dc5
    for c in name: h = ((h ^ ord(c)) * 0x01000193) & 0xffffffff
    return f"{h:08x}"
def seed(grade=4, subject="math", **st):
    return {"players": [{"id": "p1", "name": "Maya", "grade": grade, "subject": subject, "coins": 0, "owned": [], "equip": {}, "look": LOOK}],
            "settings": dict({"v": 3, "sound": False, "music": False, "readAloud": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}, **st)}
def browser(w=1366, h=768, s=None, clock=False):
    return shot.Browser({"w": w, "h": h, "seed": s or seed(), "inject": playbot.INJECT if clock else "", "outDir": OUT})
def enter(b):
    need(b, "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60, "the title")
    b.ev("window.SD_TOWN_TEST={noIntro:true};" + HELP + "window.__setup&&__setup();__hook();document.querySelector('#playerGrid button').click();0")
    need(b, "SD.App.mode==='hub'", 60, "the town")
def tap(b, css, kind="mouse"):
    how = b.ev(f"__see({json.dumps(css)})"); check(how == "ok", f"{css} cannot be pressed: {how}")
    if how == "ok": b.click(*b.ev(f"__mid({json.dumps(css)})"), kind)
    time.sleep(0.12)
def tool(b, t, kind="mouse"):
    b.ev(f"document.querySelector('.ws-tool[data-tool={t}]').scrollIntoView({{block:'nearest',inline:'nearest'}});0"); tap(b, f".ws-tool[data-tool={t}]", kind)
def typed(b, keys):
    for k in keys: b.key(k, 15)
    time.sleep(0.15)
def answer(b, ok, kind="mouse"):
    b.ev(f"document.querySelectorAll('.__t').forEach(x=>x.classList.remove('__t'));__pick({str(ok).lower()}).classList.add('__t');0")
    tap(b, ".ws-ans.__t", kind); need(b, "!document.querySelector('.ws-check').disabled", 8, "the Check button"); tap(b, ".ws-check", kind)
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
    print("\nthe nine games", flush=True)
    with browser(clock=True) as b:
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
                check(rec[1] == ok, f"{g}: picked {ok}, recorded {rec}"); check(rec[2] >= 500, f"{g}: the time in the workspace is not counted: {rec[2]} ms")
                check(coins == (FIRST[g] if ok else 0), f"{g}: {'right' if ok else 'wrong'} answer paid {coins}")
                if not scene and not ok: check(b.ev("SD.Whiteboard.isOpen()&&!document.querySelector('.ws-next').hidden&&document.querySelectorAll('.ws-ans.reveal').length===1&&__ws().texts[0]==='12'"), f"{g}: no explanation beside the work")
                print(f"  {g:9}{'scene' if scene else 'card':6}{'right' if ok else 'wrong':6} coins {coins}  {rec[0]}", flush=True)
                b.ev("clearInterval(window.__reel);window.__arm=false;window.__draw=0;SD.Games.quit();window.__turbo=true;0"); need(b, "window.__p&&SD.App.mode==='hub'", 60, "the way back to town"); quiet(b, g)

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
            for _ in range(3):
                if b.ev("!$i('qCard').classList.contains('need-tap')"): break
                tap(b, ".ws-hear"); time.sleep(0.8)
            answer(b, ok); time.sleep(0.2); coins.append(b.ev("SD.save.player.coins-__c"))
        check(coins == [0, RETRY], f"second try in a game pays {coins}, not {[0, RETRY]}"); quiet(b, "second try"); b.ev("SD.Games.quit();0")
    with browser(s=seed(1)) as b:
        enter(b); b.ev("SD.Q.loadPictures().then(()=>{window.__pics=1});0"); need(b, "window.__pics", 20, "the picture questions")
        card(b, "SD.Q.fromSkill('m0_add')"); b.ev("$i('qCard').querySelectorAll('.q-tap').forEach(x=>x.click());0"); need(b, "!$i('qAnswers').classList.contains('wait')", 8, "the answers"); open_ws(b)
        check(b.ev("document.querySelectorAll('.ws-ans svg').length>=3&&document.querySelector('.ws-tool[data-tool=type]').hidden&&__see('.ws-hear')==='ok'"), "the picture question in the workspace")
        b.drag((500, 300), (560, 360)); check(b.ev("__ink()") > 100, "no drawing on a picture question"); b.shot("pictures.png")
        for _ in range(3):
            if b.ev("!$i('qCard').classList.contains('need-tap')"): break
            tap(b, ".ws-hear"); time.sleep(0.8)
        answer(b, True); need(b, "window.__res&&__res.correct===1", 6, "the picture answer"); quiet(b, "pictures")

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

def lost():
    print("\nfile not there", flush=True); blocked.add("js/core/workspace/workspace.js")
    with browser() as b:
        enter(b); card(b, TWO); tap(b, "#qBoardBtn"); need(b, "$i('toast').classList.contains('show')&&/did not open/.test($i('toast').textContent)", 8, "a word to the child"); check(b.ev("SD.Q.isOpen()&&!SD.Whiteboard.isOpen()"), "the card is gone")
        blocked.clear(); b.errors(); open_ws(b); check(b.ev("SD.Whiteboard.isOpen()"), "the second try does not open"); quiet(b, "lost")

if __name__ == "__main__":
    parts = {"games": games, "town": town, "card": card_, "sums": sums, "sizes": sizes, "lost": lost}
    for n in sys.argv[1:] or parts: parts[n]()
    print("\n" + ("FAIL" if fails else "PASS"))
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)
