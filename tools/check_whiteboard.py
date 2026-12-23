#!/usr/bin/env python3
"""Checks the math whiteboard and the helper charts in the real game. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/check_whiteboard.py [math] [layout] [games] [--draws 300] [--cards 40] [--root DIR]
No part named = all three. Exit code 0 = pass, 1 = fail.

math    every math skill at every grade: the set-up the board draws, worked out here, must give the right answer; compare
        questions get no set-up; two-step word problems get a correct set-up or the plain question; no chart or board
        demo runs while a question is up.
layout  question cards at grades 2-5 in several window sizes, with the board, each chart, and both: title, answers, tools
        and Next must be fully inside the window with nothing over them. Prints the canvas sizes.
games   opens the board (and a chart) at a real question in each of the nine games.
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot
from test_skill_switches import CLOCK, BOT

# name, width, height, print size, canvas (w, h) every card must reach
SIZES = [("1366x600", 1366, 600, "normal", (922, 220)), ("1280x585", 1280, 585, "normal", None), ("1024x768", 1024, 768, "normal", None),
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
 window.__math=function(N){const out=[];
  SD.Q.realSkills().filter(s=>s.subject==='math').forEach(s=>s.grades.forEach(g=>{const r={id:s.id,g,n:0,sets:0,bad:[]};
   for(let i=0;i<N;i++){const q=s.make(g);q.skill=s.id;q.subject='math';q.grade=g;r.n++;const p=WB().parseVerticalMath(q);if(p.kind==='prompt')continue;r.sets++;
    if(/compare/i.test(s.id)||!agrees(p,q))r.bad.push(plain(q.title)+' | '+plain(q.body)+' | '+p.text)}
   r.nbad=r.bad.length;r.bad=r.bad.slice(0,2);out.push(r)}));
  const two=TWO.map(([g,title,a])=>{const q={title,speak:title.replace('+','plus').replace('÷','divided by').replace('×','times'),answers:[{text:String(a),correct:true},{text:'1'}],subject:'math',grade:g},p=WB().parseVerticalMath(q);
   return [title,p.text,p.kind==='prompt'?p.text===title:agrees(p,q)]});
  return {out,two}};
 const mk=(s,g)=>{const q=s.make(g);q.skill=s.id;q.subject='math';q.grade=g;q.standard='';return q};
 window.__demos=async function(){window.__tick=null;const bad=[];let n=0;
  for(const g of [2,3,4,5]){SD.save.player.grade=g;for(const s of SD.Q.realSkills().filter(s=>s.subject==='math'&&s.grades.includes(g)))for(const k of ['a','b']){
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
 window.__cards=async function(g,n,big){window.__tick=null;const skills=SD.Q.realSkills().filter(s=>s.subject==='math'&&s.grades.includes(g)),out={cards:0,checks:0,bad:[],canvas:[],lines2:0,pics:0};
  SD.save.player.grade=g;SD.save.player.mathScaffold={};SD.save.player.access=Object.assign({},SD.save.player.access,{largePrint:big});if(SD.Access.apply)SD.Access.apply();
  document.body.classList.toggle('a11y-xlarge',big==='xlarge');const MT=SD.MathTools;
  for(let i=0;i<n;i++){const q=mk(skills[i%skills.length],g);SD.Q.cancel();SD.Q.round({count:1,question:q});await sleep(900);out.cards++;
   for(const [board,tool] of [[1,''],[0,'hundreds'],[0,'mult'],[1,'hundreds'],[1,'mult']]){
    if(!!board!==WB().isOpen())WB().toggle();MT.close();if(tool)MT.open(tool);await frame();await sleep(700);out.checks++;
    const t=$('qTitle'),say=(w,m)=>{if(m)out.bad.push([q.skill,(board?'board ':'')+tool,w,m,plain(q.title).slice(0,50)].join(' | '))};
    say('title',seen(t)||(t.scrollWidth>t.clientWidth+1||t.scrollHeight>t.clientHeight+3?'cut off':''));
    if($('qCard').classList.contains('work-wrap'))out.lines2++;
    document.querySelectorAll('#qAnswers .ans').forEach(b=>{say('answer',seen(b)||([...b.querySelectorAll('.ans-t')].some(x=>x.scrollWidth>x.clientWidth+1)?'text cut off':''))});
    if(board){say('board Done',seen($('mbDone')));say('Type',seen($('mbType')));say('canvas',seen($('mbCanvas')));if(!tool){const c=box($('mbCanvas'));out.canvas.push([c[2],c[3]]);if(!$('mbPic').hidden)out.pics++}}
    if(tool){say('chart',seen(document.querySelector('#mathToolsDock .mt-panel')));say('chart close',seen($('mtCloseBtn')))}
   }
   MT.close();if(!WB().isOpen())WB().open();await sleep(700);        // a wrong answer with the board open
   const w=q.answers.find(a=>!a.correct);w.el.click();await sleep(700);
   [['title after',$('qTitle')],['Next',$('qNext')],['reason',$('qFeed')],['board Done after',$('mbDone')]].concat([...document.querySelectorAll('#qAnswers .ans')].map(b=>['answer after',b])).forEach(([k,e])=>{const m=seen(e);if(m)out.bad.push([q.skill,'after a wrong answer',k,m].join(' | '))});
   if($('qFeed').scrollHeight>$('qFeed').clientHeight+4)out.bad.push(q.skill+' | reason cut off');
  }
  SD.Q.cancel();return out};
 window.__game=async function(g){window.__turbo=true;window.__play(g);const world=()=>{const b=$('bannerBoard'),c=document.querySelector('.co-bub.show .co-board-btn');return WB().mode()==='world'&&(c||(b&&!b.hidden&&$('banner').classList.contains('show')&&b))};
  const card=()=>SD.Q.isOpen()&&!$('qBoardBtn').hidden&&!document.querySelector('#qAnswers .right,#qAnswers .wrong')&&$('qBoardBtn');let btn=null;const t0=performance.now(),inW=['sled','skating','fishing','delivery','cocoa'].includes(g);
  await new Promise(r=>{const i=setInterval(()=>{btn=inW?world():card();if(btn||performance.now()-t0>600000){clearInterval(i);r()}},30)});
  const tick=window.__tick;window.__tick=null;if(!btn)return{g,error:'no question with a Board button'};
  await sleep(500);const boards=[...document.querySelectorAll('#bannerBoard,.co-board-btn,#qBoardBtn')].filter(b=>b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden'&&(b.id!=='bannerBoard'||$('banner').classList.contains('show'))&&(b.id!=='qBoardBtn'||SD.Q.isOpen())).length;
  btn.click();await sleep(800);const onCard=SD.Q.isOpen(),T0=SD.E.time;await sleep(1500);window.__resume=async function(){
   const r2={};SD.MathTools.toggle('mult');await sleep(700);r2.chart=seen(document.querySelector('#mathToolsDock .mt-panel'))||'ok';r2.doneWithChart=seen($('mbDone'))||'ok';$('mbDone').click();await sleep(300);r2.closed=!WB().isOpen();r2.running=onCard||!SD.E.paused;
   window.__turbo=true;SD.Games.quit();window.__tick=tick;await new Promise(r=>setTimeout(r,3000));for(let i=0;i<300&&SD.App.mode!=='hub';i++)await sleep(100);return r2};
  window.__turbo=false;      // __play gives up after 900 s of its fast clock
  const ask=$('mbAsk').textContent,shown=onCard?$('qTitle').textContent:(getComputedStyle($('banner')).visibility!=='hidden'&&$('banner').classList.contains('show')?$('bannerText').textContent+' ':'')+ask;
  return{g,where:onCard?'card':'scene',boards,open:WB().isOpen(),paused:SD.E.paused&&SD.E.time===T0,done:seen($('mbDone'))||'ok',canvas:box($('mbCanvas')).slice(2),question:shown.slice(0,90)}};
})();"""


def run(root, w, h, steps):
    """One browser run; returns the results of the steps marked RES, and problems."""
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "math", "coins": 0, "owned": [], "equip": {}, "look": look}],
            "settings": {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}}
    pre = [{"waitFor": "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", "timeout": 60000},
           {"eval": "window.SD_TOWN_TEST={noIntro:true};__setup();document.querySelector('#playerGrid button').click()"},
           {"waitFor": "SD.App.mode==='hub'", "timeout": 90000}, {"eval": "window.__turbo=true"}]
    cfg = {"w": w, "h": h, "loadWait": 3000, "seed": seed, "steps": pre + steps}
    path = os.path.join(root if os.access(root, os.W_OK) else ".", f".check_whiteboard_{os.getpid()}.json")
    lines = []
    def out(s):
        lines.append(str(s))
        if VERBOSE: print("   .", str(s)[:300], file=sys.stderr, flush=True)
    shot.out = out
    with open(path, "w") as f: json.dump(cfg, f)
    try:
        sys.argv = ["shot.py", path]
        try: shot.main()
        except SystemExit: pass
    finally: os.remove(path)
    res, bad = [], []
    for l in lines:
        if l.startswith("eval: \"RES "): res.append(json.loads(json.loads(l[6:])[4:]))
        elif not l.startswith("shot: "): bad.append(l[:400])
    return res, bad


def later(call, timeout=600):
    """Start an async page function and wait for its result (longer than WebDriver's script limit)."""
    return [{"eval": f"window.__r=null;{call}.then(r=>{{window.__r=r||{{}}}},e=>{{window.__r={{error:String(e&&e.stack||e)}}}});0"},
            {"waitFor": "window.__r", "timeout": timeout * 1000}, {"eval": "'RES '+JSON.stringify(window.__r)", "print": True}]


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
    parts = a.parts or ["math", "layout", "games"]
    shot.ROOT = root = os.path.abspath(a.root)
    shot.HOOK += "<script>" + CLOCK + "</script><script>" + BOT + "</script><script>" + JS + "</script>"
    fails = []

    if "math" in parts:
        res, bad = run(root, 1366, 600, [{"eval": f"'RES '+JSON.stringify(__math({a.draws}))", "print": True}] + later("__demos()"))
        fails += bad
        if len(res) == 2:
            rows, two, demos = res[0]["out"], res[0]["two"], res[1]
            print(f"math: {len(rows)} skill-grade pairs, {sum(r['n'] for r in rows)} questions, {sum(r['sets'] for r in rows)} set-ups drawn, "
                  f"{sum(r['nbad'] for r in rows)} that do not match the question")
            print("  always the plain question: " + ", ".join(f"{r['id']}/{r['g']}" for r in rows if not r["sets"]))
            fails += [f"wrong set-up {r['id']} grade {r['g']}: {r['nbad']} of {r['n']}, e.g. {r['bad'][0]}" for r in rows if r["nbad"]]
            if len(rows) != 54: fails.append(f"expected 54 skill-grade pairs, got {len(rows)}")
            for title, text, ok in two:
                print(f"  {'ok ' if ok else 'BAD'} {title}  ->  {text}")
                if not ok: fails.append("two-step: " + title)
            print(f"demos: {demos.get('n')} questions with a guided demo due, {len(demos.get('bad', ['?']))} that showed an answer")
            if demos.get("bad") or demos.get("error"): fails.append(f"a helper gave the answer away: {demos}")
        else: fails.append("the math part did not finish")

    if "layout" in parts:
        for name, w, h, big, least in SIZES:
            res, bad = run(root, w, h, sum((later(f"__cards({g},{a.cards},'{big}')") for g in (2, 3, 4, 5)), []))
            fails += [f"{name}: {b}" for b in bad]
            if len(res) != 4 or any("error" in r for r in res): fails.append(f"{name}: did not finish {[r.get('error') for r in res]}"); continue
            cv, wrong = sum((r["canvas"] for r in res), []), sum((r["bad"] for r in res), [])
            print(f"layout {name}: {sum(r['cards'] for r in res)} cards, {sum(r['checks'] for r in res)} layouts, {len(wrong)} problems; canvas width {min(c[0] for c in cv)}-{max(c[0] for c in cv)}, "
                  f"height {min(c[1] for c in cv)}-{max(c[1] for c in cv)}; picture beside the canvas on {sum(r['pics'] for r in res)}; title on 2 lines {sum(r['lines2'] for r in res)} times")
            for x in list(dict.fromkeys(wrong))[:12]: print("   -", x)
            if wrong: fails.append(f"{name}: {len(wrong)} things covered or cut off")
            small = [c for c in cv if least and (c[0] < least[0] or c[1] < least[1])]
            if small: fails.append(f"{name}: canvas under {least} on {len(small)} cards, smallest {min(small)}")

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
