#!/usr/bin/env python3
"""No child can tell the level of their questions (D60, D73, package L-06). Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_level_hidden.py [cards|games|lessons]     Exit code 0 = pass, 1 = fail. Pictures: shots/review/L-06/

The idea: the same child gets the same questions twice. The first time they carry their real level, set by the teacher; the
second time they are marked as questions of the child's own grade and no level is set. Everything around them must then be
the same, thing by thing: tags, ids, classes, data and aria attributes, texts, font sizes, colours, sizes on the screen, and
every spoken line with its speed, pitch and loudness. Whatever differs gives the level away.

  cards    every skill at every grade it has, on the card, for children shown as grade 1, 3 and 5; the picture questions too;
           a few of them also in the workspace; and against real questions of the child's own grade: the same card style
  games    all nine games to their results card on the virtual clock of tools/playbot.py: shown as grade 5 with ELA at 2 and
           math at 4, and shown as grade 1 with both at K
  lessons  the refresher: all 80 texts hold no level word, code or "easier"; the practice question on it; "Not now"; never at K
Not looked at: the pictures drawn in 3D (the games' own signs), and what a real voice sounds like.
"""
import json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot

GAMES = ["sled", "skating", "delivery", "fishing", "snowball", "cocoa", "bakery", "snowman", "studio"]
OUT = os.path.join(shot.ROOT, "shots", "review", "L-06")
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
# words, codes and ids that name a level: "grade 2", "2nd grade", "level", "IN 3.CA.5", "K.NS.1", the skill ids "m2_add100"
TELLS = r"\bgrades?\b|\blevel\b|kinder|\b(IN )?[K1-5]\.(NS|CA|CC|G|M|DA|RF|RC|RL|RI|RN|RV|W|L)\.\d|\b[me][0-5]_\w+|\b(easier|remedial|review)\b"
fails, found = [], {}
def check(ok, what):
    if not ok: fails.append(what); print("  FAIL", what[:400], flush=True)
def need(b, expr, secs, what):
    if not b.wait_for(expr, secs): print("\n".join(b.errors())); sys.exit(f"FAIL: {what} did not come within {secs} s")
def code(name):
    h = 0x811c9dc5
    for c in name: h = ((h ^ ord(c)) * 0x01000193) & 0xffffffff
    return f"{h:08x}"

VOICE = r"""(function(){window.__said=[];window.SpeechSynthesisUtterance=function(t){this.text=t};
 Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{speaking:false,paused:false,pending:false,cancel(){},pause(){},resume(){},addEventListener(){},getVoices:()=>[],
  speak(u){__said.push([u.text,u.rate,u.pitch,u.volume].join(' | '));setTimeout(()=>{if(u.onstart)u.onstart();setTimeout(()=>{if(u.onend)u.onend()},60)},5)}}})})();"""
HELP = r"""(function(){const $=(i)=>document.getElementById(i);
 const st=document.createElement('style');st.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';document.head.appendChild(st);
 const ROOTS=['qCard','banner','hud','actions','toast','results','remediationModal','mathBoard','mathToolsDock'];
 const CSS=['fontSize','fontFamily','fontWeight','lineHeight','color','backgroundColor','backgroundImage','borderTopColor','borderTopWidth','borderTopLeftRadius','boxShadow'];
 const on=(e)=>{const r=e.getClientRects();return r.length>0&&getComputedStyle(e).visibility!=='hidden'};
 // one line for everything on the screen: what it is, what it says, how it looks
 window.__snap=(ids)=>{const out=[];(ids||ROOTS).forEach(id=>{const root=$(id);if(!root||!on(root)||id==='qCard'&&!root.classList.contains('open')||id==='banner'&&!root.classList.contains('show')||id==='toast'&&!root.classList.contains('show'))return;
  [root,...root.querySelectorAll('*')].forEach(e=>{if(!on(e))return;const s=getComputedStyle(e),r=e.getBoundingClientRect(),own=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data.trim()).filter(Boolean).join(' ');
   const at=[...e.attributes].filter(a=>/^(id|class|role|title|alt|name|data-.*|aria-.*)$/.test(a.name)).map(a=>a.name+'='+a.value).join(' ');
   const v=id==='qCard'&&e===root?['--t','--a','--am','--al','--f','--ah','--lp','--k','--bz'].map(k=>k+s.getPropertyValue(k)).join(' '):'';
   out.push(id+' <'+e.tagName.toLowerCase()+' '+at+'> "'+own+'" '+v+' '+CSS.map(k=>s[k]).join(';')+' '+Math.round(r.width)+'x'+Math.round(r.height))})});return out};
 window.__words=(ids)=>{const out=[];(ids||ROOTS).forEach(id=>{const root=$(id);if(!root||!on(root))return;[root,...root.querySelectorAll('*')].forEach(e=>{if(!on(e))return;
   [...e.attributes].forEach(a=>{if(/^(id|class|title|alt|name|data-.*|aria-.*)$/.test(a.name))out.push(a.name+'='+a.value)});[...e.childNodes].forEach(n=>{if(n.nodeType===3&&n.data.trim())out.push(n.data.trim())})})});return out};
 let a=1;window.__reseed=(n)=>{a=n>>>0;Math.random=()=>{a=(a+0x6d2b79f5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}};
 const copy=(q)=>q==null?q:JSON.parse(JSON.stringify(q));
 window.__as=(look,math,ela)=>{const p=SD.save.player;p.grade=look;p.subject='both';delete p.practice;p.haste=undefined;p.skillStreaks={};p.pendingRemediation=null;p.mathScaffold={};SD.Remediation.clearPending();SD.Q.setLevels({math,ela});SD.UI.setCoins(p.coins)};
 // tape: the first time every question is written down, the second time it is played back as one of the child's own grade
 window.__tape={mode:'',list:[],at:0,look:5};
 const next=SD.Q.next;SD.Q.next=function(o){const T=__tape;if(!T.mode)return next.apply(this,arguments);let q;
  if(T.mode==='write'){q=next.apply(this,arguments);T.list.push(copy(q))}
  else{q=copy(T.list[T.at++]);if(q){q.grade=T.look;delete q.standard;q.shownAt=performance.now()}}
  __reseed(1000+(T.mode==='write'?T.list.length:T.at));return q};
 window.__snaps=[];window.__asks=[];
 // what the voice is asked to say, with its pauses and any speed of its own (whether another line cuts it short is chance)
 window.__told=[];window.__watch=()=>{const say=SD.A.say;SD.A.say=function(...a){if(__tape.mode)__told.push(JSON.stringify(a));return say.apply(this,a)};const w=SD.Whiteboard.setQuestion;let was=null;SD.Whiteboard.setQuestion=function(q,m){if(q&&__tape.mode)[q.speak||q.title,...(q.parts||[]).map(x=>x.say)].forEach(x=>{if(x)__asks.push(x)});if(q&&q!==was&&__tape.mode)setTimeout(()=>{if(SD.Phone&&SD.Phone.fit)SD.Phone.fit();requestAnimationFrame(()=>requestAnimationFrame(()=>__snaps.push([q.title,m,__snap(),__words()])))},700);was=q;return w.apply(this,arguments)};
  const r=SD.UI.showResults;SD.UI.showResults=function(){const p=r.apply(this,arguments);if(__tape.mode){if(SD.Phone&&SD.Phone.fit)SD.Phone.fit();__snaps.push(['results','results',__snap(),__words()])}return p}};
})();"""

def seed(**settings):
    return {"players": [{"id": "p1", "name": "Maya", "grade": 5, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": LOOK}],
            "settings": dict({"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}, **settings)}
def browser(clock=False):
    return shot.Browser({"w": 1366, "h": 768, "seed": seed(), "inject": VOICE + (playbot.INJECT if clock else ""), "outDir": OUT})
def enter(b):
    need(b, "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", 60, "the title")
    b.ev("window.SD_TOWN_TEST={noIntro:true};" + HELP + "window.__setup&&__setup();__watch();document.querySelector('#playerGrid button').click();0")
    need(b, "SD.App.mode==='hub'", 60, "the town")
    b.ev("Promise.all([SD.Q.loadPictures(),...['400 20px Andika','700 20px Andika','600 20px Fredoka','700 20px SDDigits'].map(f=>document.fonts.load(f,'Aa1'))]).then(()=>{window.__loaded=1});0")
    need(b, "window.__loaded", 60, "fonts and picture questions")
def diff(a, z):
    """The lines that are not the same, as short pairs."""
    if a == z: return []
    if len(a) != len(z): return [f"{len(a)} things against {len(z)}: {sorted(set(a) ^ set(z))[:2]}"]
    return [f"{x} ### {y}" for x, y in zip(a, z) if x != y]
def around(snaps):
    """The rest of the screen during a whole game: every kind of thing and how it looks. Two plays never get the same
    coins, seconds and little chances, so texts, sizes, passing messages and the hop of the coin chip are left out here
    (the words are read by tells())."""
    seen = set()
    for _, _, lines, _ in snaps:
        asks = any(x.startswith("banner <div class=") and "can-hear" in x for x in lines)      # else the banner holds a passing message
        for x in lines:
            if x.startswith(("qCard ", "toast ")) or x.startswith("banner ") and not asks: continue
            x = re.sub(r"class=([^=>]*?)(?= [a-z-]+=|>)", lambda m: "class=" + " ".join(sorted(set(m[1].split()) - {"pop"})), x)
            seen.add(re.sub(r'(aria-label|title|data-num)=.*?(?= [a-z-]+=|>)|"[^"]*"(?=  )| \d+x\d+$', "", x, flags=re.S))
    return seen
def tells(words, look, ok=()):
    """Words that name a level. The child's own grade may be seen (the pill in the corner of the screen)."""
    bad = [w for w in words if re.search(TELLS, re.sub(rf"\bGrade {look}\b", "", w), re.I)]
    return [w for w in bad if w not in ok]

CARD = r"""(function(){const Q=SD.Q,out=[];
 // what is asked of the voice: the words and their pauses, whether they are forced, and any speed of their own
 const say=SD.A.say;let told=[];SD.A.say=function(){told.push(JSON.stringify([...arguments]));return say.apply(this,arguments)};
 const show=(q,n)=>{__reseed(n);Q.cancel();told=[];Q.round({count:1,question:q});const s=__snap(['qCard']),w=__words(['qCard']),f=getComputedStyle(document.getElementById('qCard')),v=['--t','--a','--am','--al','--f','--ah'].map(k=>f.getPropertyValue(k)).join(' ');const said=told;Q.cancel();return{s,w,v,said}};
 for(const look of [1,3,5]){__as(look);__reseed(7);const own=show(Q.next({}),1).v;
  for(const s of Q.skills)if(!s.fallback)for(const g of s.grades){__reseed(look*100+g);const q=Q.fromSkill(s.id,g);if(!q){out.push({look,id:s.id,g,none:1});continue}q.grade=g;const z=JSON.parse(JSON.stringify(q));z.grade=look;
   const a=show(q,3),b=show(z,3),d=[];for(let i=0;i<Math.max(a.s.length,b.s.length);i++)if(a.s[i]!==b.s[i])d.push([a.s[i],b.s[i]]);
   out.push({look,id:s.id,g,pics:!!q.pics,n:d.length,d:d.slice(0,2),style:a.v===own,said:a.said.length>0&&String(a.said)===String(b.said),w:a.w})}}
 SD.A.say=say;__as(5);return out})()"""

def cards():
    print("\nevery question on the card", flush=True)
    with browser() as b:
        enter(b); b.ev("SD.E.paused=true;0"); rows = b.ev(CARD); n = 0
        mute = {r["id"] for r in rows if "none" in r}; check(mute <= {"e0_sounds"}, f"these make no question: {mute}")     # letter sounds wait for their recordings
        rows = [r for r in rows if "none" not in r]
        for look in (1, 3, 5):
            mine = [r for r in rows if r["look"] == look]; n += len(mine)
            off = [r for r in mine if r.get("n")]; style = [r for r in mine if not r.get("style")]
            print(f"  shown as grade {look}: {len(mine)} cards, {len(off)} look different because of their level, {len(style)} without the card style of the child's own grade", flush=True)
            if off: r = off[0]; check(False, f"shown as grade {look}: {len(off)} of {len(mine)} cards give the level away, like {r['id']} at {r['g']}: {r['d'][0]}")
            check(not style, f"shown as grade {look}: {len(style)} cards have the text sizes of another grade, like {style and (style[0]['id'], style[0]['g'])}")
            check(all(r["said"] for r in mine), f"shown as grade {look}: spoken in another way, or not at all: {[(r['id'], r['g']) for r in mine if not r['said']][:4]}")
            for r in mine:
                t = tells(r["w"], look); found.update({w: r["id"] for w in t})
                check(not t, f"{r['id']} at {r['g']}: the card says {t[:3]}")
        check(n >= 300, f"only {n} cards")
        # the picture of it, and the workspace
        for look, sk, g in ((5, "e2_keydetail", 2), (5, "m4_mult", 4), (5, "m2_add100", 2), (1, "m0_count", "K"), (1, "e0_first", "K"), (5, "e0_first", "K")):
            seen = []
            b.ev(f"window.__q0=JSON.stringify(SD.Q.fromSkill('{sk}',{json.dumps(g)}));0")
            for mark in (g, look):
                b.ev(f"__as({look});window.__q=JSON.parse(__q0);__q.grade={json.dumps(mark)};SD.Q.cancel();SD.Q.round({{count:1,question:__q}});0")
                need(b, "!document.querySelector('#qAnswers.wait')&&document.querySelectorAll('#qAnswers .ans').length>1", 15, "the card"); time.sleep(0.3)
                if mark == g: b.shot(f"card-{sk}-shown-as-{look}.png")
                b.ev("SD.Whiteboard.open();0"); need(b, "SD.Whiteboard.isOpen()&&document.querySelectorAll('.ws-ans').length>1", 15, "the workspace"); time.sleep(0.4)
                seen.append([x.replace("ws-ans reading", "ws-ans") for x in b.ev("__snap(['mathBoard'])")]); w = b.ev("__words(['mathBoard'])"); check(not tells(w, look), f"the workspace says {tells(w, look)[:3]}")
                if mark == g: b.shot(f"workspace-{sk}-shown-as-{look}.png")
                b.ev("SD.Whiteboard.close();SD.Q.cancel();0"); time.sleep(0.2)
            d = diff(*seen); check(len(seen[0]) > 20 and not d, f"the workspace with {sk}: {d[:2]}")
        for line in b.errors(): check(False, line[:300])

def games():
    print("\nall nine games", flush=True)
    for look, math, ela in ((5, 4, 2), (1, "K", "K")):
        print(f"shown as grade {look}, math at {math}, ELA at {ela}", flush=True)
        with browser(True) as b:
            enter(b); b.ev("window.__turbo=true;0")
            for g in GAMES:
                runs = []
                for mode in ("write", "play"):
                    levels = f"{json.dumps(math)},{json.dumps(ela)}" if mode == "write" else "null,null"
                    b.ev(f"SD.save.player.coins=0;SD.save.player.stats={{plays:{{}},best:{{}},skills:{{}},daily:{{}},topStars:{{}}}};__as({look},{levels});__tape.mode='{mode}';__tape.at=0;__tape.look={look};{'__tape.list=[];' if mode == 'write' else ''}__snaps.length=__said.length=__asks.length=__told.length=0;__reseed(77);window.__r=null;__play('{g}').then(r=>{{__tape.mode='';window.__r=r}});0")
                    need(b, "window.__r", 300, "the end of " + g)
                    runs.append((b.ev("__r"), b.ev("__snaps"), b.ev("__said"), set(b.ev("__told"))))
                (ra, sa, va, ta), (rz, sz, vz, tz) = runs
                cards_ = sum(1 for s in sa if s[1] != "results"); check(ra["ok"] and rz["ok"], f"{g}: did not finish ({ra['stuck']}, {rz['stuck']})")
                check(cards_ >= 1 and any(s[1] == "results" for s in sa), f"{g}: no question or no results card was seen")
                bad = 0
                check([s[0] for s in sa] == [s[0] for s in sz], f"{g}: the two plays did not ask the same: {[s[0] for s in sa][:9]} {[s[0] for s in sz][:9]}")
                for a, z in zip(sa, sz):
                    d = diff(*([x for x in s[2] if x.startswith("qCard ")] for s in (a, z))); bad += bool(d)
                    if d and bad == 1: check(False, f"{g}, shown as {look}, “{a[0]}”: {len(d)} things differ, like {d[0]}")
                    t = tells(a[3], look); check(not t, f"{g}, “{a[0]}”: the screen says {t[:3]}")
                odd = around(sa) ^ around(sz); check(not odd, f"{g}, shown as {look}: something around the question is not the same: {sorted(odd)[:3]}")
                asks = b.ev("__asks"); a, z = ({x for x in v if any(json.dumps(k, ensure_ascii=False)[:-1 if len(k) > 15 else None] in x for k in asks)} for v in (ta, tz))
                check(a and a == z, f"{g}: the questions are spoken in another way: {sorted(a ^ z)[:3]}")
                check(not tells(va, look), f"{g}: said aloud: {tells(va, look)[:3]}"); check(len({x.split(' | ')[1] for x in va}) <= 1, f"{g}: more than one reading speed")
                print(f"  {g:9} questions {cards_:2}  screens compared {len(sa):2}  different {bad:2}  lines spoken {len(va)}", flush=True)
                for line in b.errors(): check(False, f"{g}: {line[:300]}")

def lessons():
    print("\nthe refresher", flush=True)
    with browser() as b:
        enter(b); b.ev("SD.E.paused=true;0")
        n = 0
        for sk in b.ev("SD.Q.realSkills().map(s=>s.id)"):
            b.ev(f"__as(5,4,2);__said.length=0;SD.Remediation.openLesson('{sk}');0"); w = b.ev("__words(['remediationModal'])"); said = b.ev("__said"); n += 1
            check(len(w) > 15 and not tells(w, 5), f"{sk}: the refresher says {tells(w, 5)[:3]}"); check(not tells(said, 5), f"{sk}: the refresher says aloud {tells(said, 5)[:2]}")
            check(not re.search(r"tricky|not be too sure|struggl|missed", " ".join(w + said), re.I), f"{sk}: the refresher is announced as help for a child who gets things wrong: {[x for x in w + said if re.search('tricky|too sure', x)][:2]}") if n == 1 else None
            b.ev("document.getElementById('remedDoneBtn').click();0")
        print(f"  {n} lessons read", flush=True); check(n >= 80, f"only {n} lessons")
        for sk, lv in (("e2_keydetail", 2), ("m4_mult", 4)):
            seen = []; b.ev(f"window.__f=window.__f||SD.Q.fromSkill;window.__q0=JSON.stringify(__f('{sk}',{lv}));0")
            for levels in ("4,2", "null,null"):
                b.ev(f"__as(5,{levels});SD.save.player.pendingRemediation={{skillId:'{sk}'}};window.__shown=null;SD.Q.fromSkill=function(s,g){{window.__asked=g;return JSON.parse(__q0)}};__said.length=0;SD.Remediation.maybeShow().then(r=>{{window.__shown=[r]}});0")
                need(b, "!document.getElementById('remediationModal').hidden", 10, "the refresher"); one = b.ev("__snap(['remediationModal'])"); b.shot(f"refresher-{sk}.png")
                b.ev("document.getElementById('remedTryBtn').click();0"); time.sleep(0.3)
                if levels == "4,2": check(b.ev("__asked") == lv, f"{sk}: the practice question is asked at {b.ev('__asked')}, not at the child's level {lv}")
                seen.append(one + b.ev("__snap(['remediationModal'])") + b.ev("__said")); b.shot(f"refresher-{sk}-try.png")
                b.ev("[...document.querySelectorAll('#remedQAnswers .ans')][0].click();0"); time.sleep(0.2); b.ev("document.getElementById('remedDoneBtn').click();0"); need(b, "window.__shown", 5, "the end of the refresher")
            d = diff(*seen); check(len(seen[0]) > 60 and not d, f"the refresher for {sk}: {d[:2]}")
        # "Not now": it goes away, comes back after the next questions, and nothing is lost on the way
        up, down = "!document.getElementById('remediationModal').hidden", "document.getElementById('remediationModal').hidden"
        miss = lambda sk, k: "".join(f"SD.Remediation.recordAnswer('{sk}',false,{{grade:4}});" for _ in range(k))
        if b.ev("!!document.getElementById('remedLater')"):
            b.ev("SD.Q.fromSkill=__f;__as(5,4,2);" + miss("m4_mult", 3) + miss("m4_angles", 3) + "SD.Remediation.maybeShow();0"); need(b, up, 5, "the first refresher")
            pill = "document.getElementById('remedBadges').textContent"; first = b.ev(pill); b.ev("document.getElementById('remedLater').click();0"); check(b.ev(down), "“Not now” does not close it")
            check(b.ev("SD.Remediation.maybeShow()") is False and b.ev(down), "“Not now” is asked again at once")
            b.ev("SD.Remediation.recordAnswer('m4_factors',true,{grade:4});SD.Remediation.maybeShow();0"); need(b, up, 5, "the refresher, next time"); check(b.ev(pill) == first, "another refresher came first")
            b.ev("document.getElementById('remedTryBtn').click();document.getElementById('remedQAnswers').querySelector('.ans').click();document.getElementById('remedDoneBtn').click();0"); need(b, down, 5, "the end")
            b.ev("SD.Remediation.maybeShow();0"); need(b, up, 5, "the second refresher that was waiting"); check(b.ev(pill) != first, "the same refresher twice")
            b.ev("document.getElementById('remedDoneBtn').click();0"); check(b.ev("!SD.Remediation.hasPending()"), "something is still waiting")
        else: check(False, "the refresher has no “Not now”")
        # at K nothing that must be read ever opens
        b.ev("__as(1,'K','K');for(let i=0;i<40;i++)SD.Q.record(SD.Q.next({}),false,6000);window.__k=null;SD.Remediation.maybeShow().then(r=>{window.__k=[r]});0"); need(b, "window.__k", 5, "no refresher at K")
        check(b.ev("__k[0]===false&&" + down), "a child at K gets a refresher to read")
        for line in b.errors(): check(False, line[:300])

if __name__ == "__main__":
    only = sys.argv[1:] or ["cards", "games", "lessons"]; os.makedirs(OUT, exist_ok=True)
    for f in (cards, games, lessons):
        if f.__name__ in only: f()
    print("\n" + ("FAIL" if fails else "PASS"))
    for f in fails[:60]: print("  -", f[:700])
    sys.exit(1 if fails else 0)
