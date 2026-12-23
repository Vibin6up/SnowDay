#!/usr/bin/env python3
"""Checks the math whiteboard and the helper charts in the real game. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/check_whiteboard.py [math] [layout] [typing] [games] [--draws 300] [--cards 40] [--root DIR]
No part named = all of them. Exit code 0 = pass, 1 = fail.

math    every math skill at every grade: the set-up the board draws, worked out here, must give the right answer; compare
        questions get no set-up; two-step word problems get a correct set-up or the plain question; no chart or board
        demo runs while a question is up.
layout  question cards at grades 1-5 in several window sizes, with the board, each chart, and both: title, answers, tools
        and Next must be fully inside the window with nothing over them, tools at least 44 px, the canvas at least 160 px
        high (the board fills the window when the card leaves less). Prints the canvas sizes.
typing  real key presses on the Type tool: they write on the board and never pick an answer.
games   opens the board (and a chart) at a real question in each of the nine games.
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import playbot, shot

# name, width, height, print size, canvas (w, h) every card must reach
SIZES = [("1366x600", 1366, 600, "normal", (922, 220)), ("1366x600, extra-large print", 1366, 600, "xlarge", None), ("1280x585", 1280, 585, "normal", None), ("1024x768", 1024, 768, "normal", None),
         ("150% zoom", 911, 400, "normal", None), ("150% zoom, extra-large print", 911, 400, "xlarge", None)]
GAMES = ["sled", "skating", "fishing", "delivery", "cocoa", "snowball", "snowman", "bakery", "studio"]

VERBOSE = False

JS = r"""(function(){
 const $=(i)=>document.getElementById(i),WB=()=>SD.Whiteboard,sleep=(ms)=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const plain=(h)=>{const d=document.createElement('div');d.innerHTML=String(h==null?'':h);d.querySelectorAll('svg').forEach(x=>x.remove());return d.textContent.replace(/\s+/g,' ').trim()};
 /* worked out apart from the game's own check: exact fractions, whole expression */
 const gcd=(a,b)=>b?gcd(b,a%b):a,F=(n,d)=>{const g=gcd(Math.abs(n),Math.abs(d))||1;return [n/g,d/g]};
 const rat=(s)=>{s=String(s).replace(/[$¢,]/g,'').trim();let m;if(m=/^(\d+) (\d+)\/(\d+)$/.exec(s))return F(+m[1]*+m[3]+ +m[2],+m[3]);if(m=/^(\d+)\/(\d+)$/.exec(s))return F(+m[1],+m[2]);
  if(m=/^(\d*)(?:\.(\d+))?(?: ?[a-z ]+)?$/i.exec(s)){const p=(m[2]||'').length;return (m[1]||m[2])?F(+((m[1]||'0')+(m[2]||'')),10**p):null}return null};
 const calc=(a,op,b)=>op==='+'?F(a[0]*b[1]+b[0]*a[1],a[1]*b[1]):op==='−'?F(a[0]*b[1]-b[0]*a[1],a[1]*b[1]):op==='×'?F(a[0]*b[0],a[1]*b[1]):F(a[0]*b[1],a[1]*b[0]);
 const agrees=(p,q)=>{const r=q.answers.find(a=>a.correct),frac=r.html&&/border-top/.test(r.html)?[...r.html.matchAll(/>\s*(\d+)\s*</g)].map(x=>x[1]):null;
  const said=r.text!=null&&r.text!==''?String(r.text):frac?(frac.length===3?frac[0]+' '+frac[1]+'/'+frac[2]:frac.join('/')):plain(r.html);
  const a=rat(p.kind==='division'?p.dividend:p.a),b=rat(p.kind==='division'?p.divisor:p.b);if(!a||!b)return false;
  const m=/^(\d+) ?(?:R|remainder) ?(\d+)$/i.exec(said);if(m)return p.op==='÷'&& +m[1]*b[0]+ +m[2]===a[0]&& +m[2]<b[0];
  const w=rat(said),g=calc(a,p.op,b);return !!w&&w[0]===g[0]&&w[1]===g[1]};
 const TWO=[ // grade, words, answer
  [2,"Sam has 12 shells. He finds 9 more, then gives 5 away. How many are left?",16],[2,"Ana has 3 rows of 4 stickers and 2 more. How many in all?",14],
  [3,"Lee buys 3 bags with 6 apples each and eats 4. How many apples are left?",14],[3,"There are 24 kids in 4 equal teams. 2 kids leave each team. How many are on a team now?",4],
  [4,"A box holds 125 pens. A school buys 4 boxes and gives out 60 pens. How many are left?",440],[4,"Mia read 36 pages on Monday and twice as many on Tuesday. How many pages in all?",108],
  [5,"Tickets cost $7.50 each. Joe buys 4 and pays with $50. How much change does he get?","$20.00"],[5,"What is 7 + 12 ÷ 3?",11],[5,"What is (9 + 6) × 6?",90],
  [1,"Kim has 5 hats. She gets 3 more and loses 2. How many now?",6],[3,"Compare 868 and 557.",">"]];
 /* title, body, answer, and what may be drawn ('' = only the words) */
 const HAND=[["Estimate 48 + 52 to the nearest ten.","",100,''],["Round 95 + 5 to the nearest ten.","",100,''],["About how much is 30 + 20?","",50,''],["What is 6 plus 4 times 1?","",10,''],
  ["What is 6 + 4 × 1?","6 + 4 × 1 = ?",10,''],["What is 10 − 4 − 0?","",6,''],["Compare 5 + 0 and 5.","",5,''],["Which is closest to 40 + 9?","",49,''],["What is 2 + 3 + 0?","",5,''],
  ["What is 12 + 30?","12 + 30 = ?",42,'12 + 30'],["What is 1,250 − 75?","",'1,175','1,250 − 75'],["What is 3 times 14?","",42,'3 × 14'],["18 cookies shared by 2 kids. How many each?","18 ÷ 2 = ?",9,'18 ÷ 2'],["What is 3/8 + 2/8?","",'5/8','3/8 + 2/8'],["What is 17 ÷ 5?","","3 R2",'17 ÷ 5']];
 /* every number the board's words show must be a number the child sees on the card */
 const onCard=(q)=>{const d=document.createElement('div');d.style.cssText='position:fixed;left:0;top:0;width:900px';d.innerHTML='<p></p>'+(q.body||'');d.firstChild.textContent=q.title;d.querySelectorAll('svg').forEach(x=>x.remove());document.body.appendChild(d);const t=d.innerText;d.remove();return t.match(/\d[\d,]*(?:\.\d+)?|\.\d+/g)||[]};
 window.__math=function(N){const out=[];
  SD.Q.realSkills().filter(s=>s.subject==='math').forEach(s=>s.grades.forEach(g=>{const r={id:s.id,g,n:0,sets:0,bad:[]};
   for(let i=0;i<N;i++){const q=s.make(g);q.skill=s.id;q.subject='math';q.grade=g;r.n++;const p=WB().parseVerticalMath(q);if(p.kind==='prompt'){if(i<60){const ok=onCard(q),b=(p.text.match(/\d[\d,]*(?:\.\d+)?|\.\d+/g)||[]).filter(n=>!ok.includes(n));if(b.length)r.bad.push('words show '+b+': '+p.text)}continue}r.sets++;
    if(/compare/i.test(s.id)||!agrees(p,q))r.bad.push(plain(q.title)+' | '+plain(q.body)+' | '+p.text)}
   r.nbad=r.bad.length;r.bad=r.bad.slice(0,2);out.push(r)}));
  const two=TWO.map(([g,title,a])=>{const q={title,speak:title.replace('+','plus').replace('÷','divided by').replace('×','times'),answers:[{text:String(a),correct:true},{text:'1'}],subject:'math',grade:g},p=WB().parseVerticalMath(q);
   return [title,p.text,p.kind==='prompt'?p.text===title:agrees(p,q)]});
  HAND.forEach(([title,body,a,want])=>{const p=WB().parseVerticalMath({title,body,speak:title,answers:[{text:String(a),correct:true},{text:'1'}],subject:'math',grade:4});two.push([title,p.text,want?p.kind!=='prompt'&&p.text===want:p.kind==='prompt'])});
  return {out,two}};
 /* where the digits really land: × on the last digit, + and − on the point */
 window.__columns=async function(){window.__botOff=true;const res=[];for(const [a,op,b,ans] of [['0.7','×','9','6.3'],['2.94','×','1,000','2,940'],['34','×','27','918'],['3.25','+','1.4','4.65'],['7','−','2.55','4.45']]){
  const q={title:`What is ${a} ${op} ${b}?`,speak:'',body:'',answers:[{text:ans,correct:true},{text:'1'}],subject:'math',grade:5,skill:'m5_decOps'},P=CanvasRenderingContext2D.prototype,F=P.fillText;SD.Q.cancel();SD.Q.round({count:1,question:q});WB().open();await settle();
  let g=[];P.fillText=function(t,x,y){if(/^[\d.]$/.test(t))g.push([t,Math.round(x),Math.round(y)]);return F.apply(this,arguments)};WB().close();g=[];WB().open();await settle();P.fillText=F;
  const ys=[...new Set(g.map(v=>v[2]))].sort((m,n)=>m-n),row=(y)=>{const m=new Map();g.filter(v=>v[2]===y).forEach(v=>m.set(v[1],v[0]));return [...m].sort((m,n)=>m[0]-n[0])},A=row(ys[0]),B=row(ys[1]||0),txt=(r)=>r.map(v=>v[1]).join(''),end=(r)=>r.length&&r[r.length-1][0],one=(r,t)=>{const i=t.replace(/,/g,'').split('.')[0].length-1;return r[i]&&r[i][0]};
  res.push([a+' '+op+' '+b,ys.length===2&&txt(A)===a&&txt(B)===b.replace(/,/g,'')&&(op==='×'?end(A)===end(B):one(A,a)===one(B,b))])}SD.Q.cancel();return res};
 const mk=(s,g)=>{const q=s.make(g);q.skill=s.id;q.subject='math';q.grade=g;q.standard='';return q};
 /* wait until fonts are in and nothing has moved for a while */
 const settle=async()=>{await document.fonts.ready;let was='',same=0;for(let i=0;i<60&&same<4;i++){await sleep(120);await frame();const now=['qCard','qTitle','qAnswers','mathBoard','mbCanvas','mathToolsDock'].map(k=>$(k)?box($(k)).join():'').join('|')+document.fonts.status;same=now===was&&document.fonts.status==='loaded'?same+1:0;was=now}};
 window.__demos=async function(){window.__botOff=true;const bad=[];let n=0;
  for(const g of [1,2,3,4,5]){SD.save.player.grade=g;for(const s of SD.Q.realSkills().filter(s=>s.subject==='math'&&s.grades.includes(g)))for(const k of ['a','b']){
   SD.save.player.mathScaffold={forcedHundreds:true,forcedMult:true,hundredsGuideLeft:3,multGuideLeft:3};
   const q=mk(s,g);SD.Q.cancel();SD.Q.round({count:1,question:q});await sleep(4000);n++;
   if(WB().isAnimating()||document.querySelector('.hc-cell.is-ans,.hc-cell.is-step,.mt-cell.is-ans,.mt-cell.is-step')||/=/.test($('mtChip')?$('mtChip').textContent:'')||(WB().isOpen()))bad.push(s.id);}}
  SD.Q.cancel();SD.save.player.mathScaffold={};return {n,bad}};
 const box=(e)=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]};
 /* fully inside the window, and the top thing at its middle and near its corners */
 const seen=(e)=>{if(!e||e.hidden)return 'missing';const r=e.getBoundingClientRect();if(r.width<2||r.height<2)return 'missing';
  if(r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)return 'off window';
  for(const [x,y] of [[.5,.5],[.12,.2],[.88,.2],[.12,.8],[.88,.8]]){const t=document.elementFromPoint(r.left+r.width*x,r.top+r.height*y);if(!t||!(t===e||e.contains(t)||(t.contains(e)&&$('qCard').contains(t))))return 'covered by '+(t?t.id||t.className||t.tagName:'nothing')}
  return ''};
 window.__one=async function(){window.__botOff=true;SD.save.player.grade=3;const q=mk(SD.Q.realSkills().find(s=>s.id==='m3_addsub'),3);SD.Q.cancel();SD.Q.round({count:1,question:q});await settle();$('qBoardBtn').focus();$('qBoardBtn').click();await settle();
  window.__words=[];const P=CanvasRenderingContext2D.prototype,F=P.fillText;P.fillText=function(t){if(/^(2|3|ar1|4)$/.test(t)&&this.textAlign==='left')__words.push(t);return F.apply(this,arguments)};return {}};
 window.__typed=()=>[...new Set(__words)];
 window.__cards=async function(g,n,big){window.__botOff=true;const skills=SD.Q.realSkills().filter(s=>s.subject==='math'&&s.grades.includes(g)),out={cards:0,checks:0,bad:[],canvas:[],both:[],full:0,kept:0,lines2:0,pics:0};
  SD.save.player.grade=g;SD.save.player.mathScaffold={};SD.save.player.access=Object.assign({},SD.save.player.access,{largePrint:big});if(SD.Access.apply)SD.Access.apply();
  document.body.classList.toggle('a11y-xlarge',big==='xlarge');const MT=SD.MathTools;
  for(let i=0;i<n;i++){const q=mk(skills[i%skills.length],g);SD.save.player.mathScaffold=(i+(i/skills.length|0))%2?{forcedHundreds:true,forcedMult:true}:{};SD.Q.cancel();        // half of them with both chart buttons in the title row, as after a few misses
   SD.Q.round({count:1,question:q});await settle();out.cards++;
   for(const [board,tool] of [[1,''],[0,'hundreds'],[0,'mult'],[1,'hundreds'],[1,'mult']]){
    if(!!board!==WB().isOpen())WB().toggle();MT.close();if(tool)MT.open(tool);await settle();out.checks++;
    const full=board&&$('mbAsk').querySelector('b'),t=full||$('qTitle'),say=(w,m)=>{if(m)out.bad.push([q.skill,(board?'board ':'')+tool,w,m,plain(q.title).slice(0,50)].join(' | '))};if(full)out.full++;
    say('title',seen(t)||(t.scrollWidth>t.clientWidth+1||t.scrollHeight>t.clientHeight+3?'cut off':''));
    if(!full&&$('qCard').classList.contains('work-wrap'))out.lines2++;
    if(!full)document.querySelectorAll('#qAnswers .ans').forEach(b=>{say('answer',seen(b)||([...b.querySelectorAll('.ans-t')].some(x=>x.scrollWidth>x.clientWidth+1)?'text cut off':''))});
    if(board){document.querySelectorAll('#mathBoard .mb-bar button').forEach(b=>{const r=box(b);say('tool '+(b.textContent||b.dataset.col),seen(b)||(r[2]<44||r[3]<44?'only '+r[2]+'x'+r[3]:''))});say('canvas',seen($('mbCanvas')));const c=box($('mbCanvas'));if(c[3]<160)say('canvas','only '+c[2]+'x'+c[3]);if(tool)out.both.push([c[2],c[3]]);else{out.canvas.push([c[2],c[3]]);if(!$('mbPic').hidden)out.pics++}}
    if(tool){say('chart',seen(document.querySelector('#mathToolsDock .mt-panel')));say('chart close',seen($('mtCloseBtn')))}
   }
   MT.close();if(!WB().isOpen())WB().open();if(i%2)MT.open('mult');await settle();        // a wrong answer with the board open, every other time with a chart too
   const w=q.answers.find(a=>!a.correct);w.el.click();await settle();const still=WB().isOpen();if(still)out.kept++;
   [['title after',$('qTitle')],['Next',$('qNext')],['reason',$('qFeed')],...(still?[['board Done after',$('mbDone')]]:[])].concat([...document.querySelectorAll('#qAnswers .ans')].map(b=>['answer after',b])).forEach(([k,e])=>{const m=seen(e);if(m)out.bad.push([q.skill,'after a wrong answer',k,m].join(' | '))});
   if($('qFeed').scrollHeight>$('qFeed').clientHeight+4)out.bad.push(q.skill+' | reason cut off');
  }
  SD.Q.cancel();return out};
 window.__game=async function(g){window.__botOff=false;window.__turbo=true;window.__play(g);const world=()=>{const b=$('bannerBoard'),c=document.querySelector('.co-bub.show .co-board-btn');return WB().mode()==='world'&&(c||(b&&!b.hidden&&$('banner').classList.contains('show')&&b))};
  const card=()=>SD.Q.isOpen()&&!$('qBoardBtn').hidden&&!document.querySelector('#qAnswers .right,#qAnswers .wrong')&&$('qBoardBtn');let btn=null;const t0=performance.now(),inW=['sled','skating','fishing','delivery','cocoa'].includes(g);
  await new Promise(r=>{const i=setInterval(()=>{btn=inW?world():card();if(btn||performance.now()-t0>600000){clearInterval(i);r()}},30)});
  window.__botOff=true;if(!btn)return{g,error:'no question with a Board button'};
  await sleep(500);const boards=[...document.querySelectorAll('#bannerBoard,.co-board-btn,#qBoardBtn')].filter(b=>b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden'&&(b.id!=='bannerBoard'||$('banner').classList.contains('show'))&&(b.id!=='qBoardBtn'||SD.Q.isOpen())).length;
  btn.click();await sleep(800);const onCard=SD.Q.isOpen(),T0=SD.E.time;await sleep(1500);window.__resume=async function(){
   const r2={};SD.MathTools.toggle('mult');await sleep(700);r2.chart=seen(document.querySelector('#mathToolsDock .mt-panel'))||'ok';r2.doneWithChart=seen($('mbDone'))||'ok';$('mbDone').click();await sleep(300);r2.closed=!WB().isOpen();r2.running=onCard||!SD.E.paused;
   window.__turbo=true;SD.Games.quit();await new Promise(r=>setTimeout(r,3000));for(let i=0;i<300&&SD.App.mode!=='hub';i++)await sleep(100);return r2};
  window.__turbo=false;      // __play gives up after 900 s of its fast clock
  const ask=$('mbAsk').textContent,shown=onCard?$('qTitle').textContent:(getComputedStyle($('banner')).visibility!=='hidden'&&$('banner').classList.contains('show')?$('bannerText').textContent+' ':'')+ask;
  return{g,where:onCard?'card':'scene',boards,open:WB().isOpen(),paused:SD.E.paused&&SD.E.time===T0,done:seen($('mbDone'))||'ok',canvas:box($('mbCanvas')).slice(2),question:shown.slice(0,90)}};
})();"""


def run(root, w, h, steps):
    """One browser run; returns the results of the steps marked "print", and problems (page errors, steps that failed)."""
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "math", "coins": 0, "owned": [], "equip": {}, "look": look}],
            "settings": {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}}
    pre = [{"waitFor": "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", "timeout": 60000},
           {"eval": "window.SD_TOWN_TEST={noIntro:true};__setup();document.querySelector('#playerGrid button').click()"},
           {"waitFor": "SD.App.mode==='hub'", "timeout": 90000}, {"eval": "window.__turbo=true;window.__botOff=true"}]
    shot.ROOT, res = root, []
    with shot.Browser({"w": w, "h": h, "seed": seed, "inject": playbot.INJECT + "\n" + JS}) as b:
        try:
            for s in pre + steps:
                if "waitFor" in s:
                    if not b.wait_for(s["waitFor"], s["timeout"] / 1000): return res, b.errors() + ["timed out: " + s["waitFor"]]
                elif s.get("print"):
                    res.append(b.ev(s["eval"]))
                    if VERBOSE: print("   .", str(res[-1])[:300], file=sys.stderr, flush=True)
                else: b.step(s)
        except Exception as e: return res, b.errors() + [f"stopped: {str(e)[:300]}"]
        return res, b.errors()


def later(call, timeout=600):
    """Start an async page function and wait for its result (longer than WebDriver's script limit)."""
    return [{"eval": f"window.__r=null;{call}.then(r=>{{window.__r=r||{{}}}},e=>{{window.__r={{error:String(e&&e.stack||e)}}}});0"},
            {"waitFor": "window.__r", "timeout": timeout * 1000}, {"eval": "window.__r", "print": True}]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("parts", nargs="*", default=[])
    ap.add_argument("--draws", type=int, default=300)
    ap.add_argument("--cards", type=int, default=40)
    ap.add_argument("--root", default=shot.ROOT)
    ap.add_argument("-v", action="store_true", help="show each step's output while it runs")
    a = ap.parse_args()
    global VERBOSE
    VERBOSE = a.v
    parts = a.parts or ["math", "layout", "typing", "games"]
    shot.ROOT = root = os.path.abspath(a.root)
    fails = []

    if "math" in parts:
        res, bad = run(root, 1366, 600, [{"eval": f"__math({a.draws})", "print": True}] + later("__columns()") + later("__demos()"))
        fails += bad
        if len(res) == 3:
            rows, two, demos = res[0]["out"], res[0]["two"] + [[c, "columns", ok] for c, ok in (res[1] if isinstance(res[1], list) else [["columns", False]])], res[2]
            print(f"math: {len(rows)} skill-grade pairs, {sum(r['n'] for r in rows)} questions, {sum(r['sets'] for r in rows)} set-ups drawn, "
                  f"{sum(r['nbad'] for r in rows)} that do not match the question")
            print("  always the plain question: " + ", ".join(f"{r['id']}/{r['g']}" for r in rows if not r["sets"]))
            fails += [f"wrong set-up {r['id']} grade {r['g']}: {r['nbad']} of {r['n']}, e.g. {r['bad'][0]}" for r in rows if r["nbad"]]
            if len(rows) != 54: fails.append(f"expected 54 skill-grade pairs, got {len(rows)}")
            for title, text, ok in two:
                print(f"  {'ok ' if ok else 'BAD'} {title}  ->  {text}")
                if not ok: fails.append("hand-written case: " + title)
            print(f"demos: {demos.get('n')} questions with a guided demo due, {len(demos.get('bad', ['?']))} that showed an answer")
            if demos.get("bad") or demos.get("error"): fails.append(f"a helper gave the answer away: {demos}")
        else: fails.append("the math part did not finish")

    if "layout" in parts:
        for name, w, h, big, least in SIZES:
            res, bad = run(root, w, h, sum((later(f"__cards({g},{a.cards},'{big}')") for g in (1, 2, 3, 4, 5)), []))
            fails += [f"{name}: {b}" for b in bad]
            if len(res) != 5 or any("error" in r for r in res): fails.append(f"{name}: did not finish {[r.get('error') for r in res]}"); continue
            cv, wrong = sum((r["canvas"] for r in res), []), sum((r["bad"] for r in res), [])
            print(f"layout {name}: {sum(r['cards'] for r in res)} cards, {sum(r['checks'] for r in res)} layouts, {len(wrong)} problems; canvas width {min(c[0] for c in cv)}-{max(c[0] for c in cv)}, "
                  f"height {min(c[1] for c in cv)}-{max(c[1] for c in cv)}; beside a chart at least {min(c[0] for r in res for c in r['both'])} x {min(c[1] for r in res for c in r['both'])}; full window {sum(r['full'] for r in res)} times; picture beside the canvas on {sum(r['pics'] for r in res)}; title on 2 lines {sum(r['lines2'] for r in res)} times")
            for x in list(dict.fromkeys(wrong))[:12]: print("   -", x)
            if wrong: fails.append(f"{name}: {len(wrong)} things covered or cut off")
            small = [c for c in cv if least and (c[0] < least[0] or c[1] < least[1])]
            if small: fails.append(f"{name}: canvas under {least} on {len(small)} cards, smallest {min(small)}")

    if "typing" in parts:
        state = {"eval": "([document.querySelectorAll('#qAnswers .right,#qAnswers .wrong').length,!!document.querySelector('.mb-typer'),SD.Whiteboard.isOpen(),SD.Q.isOpen()])", "print": True}
        keys = lambda *ks: [{"key": k} for k in ks] + [{"wait": 300}, state]
        for w, h in ((1366, 600), (911, 400)):
            steps = later("__one()") + [{"eval": "document.getElementById('mbType').focus();0"}]
            steps += keys("Enter") + keys("2", "Enter") + keys("Enter", "3", "Enter") + keys("a", "r", "1", "Enter", "Enter")
            steps += [{"eval": "document.getElementById('qTitle').focus();0"}] + keys("4", "Enter")          # focus elsewhere on the card
            steps += [{"eval": "__typed()", "print": True}] + keys("Escape") + keys("Escape")
            steps.append({"eval": "[document.activeElement.id,(()=>{const f=SD.Access.is;SD.Access.is=(k)=>k==='blind'||f(k);const v=SD.Whiteboard.canShow({subject:'math',grade:3});SD.Access.is=f;return v})()]", "print": True})
            res, bad = run(root, w, h, steps)
            fails += bad
            want = [[0, True, True, True]] * 5
            ok = len(res) == 10 and res[1:6] == want and res[6] == ["2", "3", "ar1", "4"] and res[7] == [0, False, True, True] and res[8] == [0, False, False, True] and res[9] == ["qBoardBtn", False]
            print(f"typing {w}x{h}: {'ok, wrote ' + ' / '.join(res[6]) if ok else res}")
            if not ok: fails.append(f"typing at {w}x{h} reached the card or was lost: {res}")

    if "games" in parts:
        steps = []
        for i, g in enumerate(GAMES):
            steps += [{"eval": f"SD.save.player.grade={3 + i % 3};0"}] + later(f"__game('{g}')")
            steps += later("(window.__resume||(async()=>({})))()")
        res, bad = run(root, 1366, 600, steps)
        fails += bad
        for g, r, after in zip(GAMES, res[::2], res[1::2]):
            print(f"game {g:9} {json.dumps({**r, **after}, ensure_ascii=False)}")
            ok = r.get("open") and r.get("paused") and r.get("done") == "ok" and r["canvas"][1] >= 200 and after.get("closed") and after.get("running") and after.get("chart") == "ok" and after.get("doneWithChart") == "ok"
            if not ok: fails.append(f"{g}: the board did not open, pause or close as it should")
            if r.get("boards", 1) != 1 : fails.append(f"{g}: {r['boards']} Board buttons at once")
        if len(res) != 2 * len(GAMES): fails.append("the games part did not finish")

    print("\n" + ("PASS" if not fails else "FAIL"))
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
