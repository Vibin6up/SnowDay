#!/usr/bin/env python3
"""Pictures and measures of word problem cards. Usage: see_words.py <repo> <picture folder>
Every story at size 4, at 1366x768 and 390x844: font, characters a line, lines, breaks between a number and its unit, contrast, scrolling,
the same after a miss. Pictures: 13 cards at each size, a few after a miss, and the board with the steps open on four."""
import json, os, sys, time
repo, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
sys.path.insert(0, os.path.join(repo, "tools")); os.chdir(repo)
import test_workspace as t, test_words as w
from qa import driver
t.OUT = out
PICK = {1: ["cookies-and-pies", "soup-bowls", "icicles"], 2: ["team-points", "path-to-lodge", "star-cookies"], 3: ["candle-tables", "skates-and-pizza"], 4: ["snow-train", "ski-trip-vans", "laps-this-winter"], 5: ["rolls-left-over", "trail-left"]}
BOARD = [(1, "fewer-hats"), (2, "star-cookies"), (4, "skating-time-left"), (5, "boxes-for-all")]
MEAS = r"""(()=>{const lum=c=>{const v=c.match(/[\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
 const bgOf=e=>{while(e){const b=getComputedStyle(e).backgroundColor;if(b&&!/, 0\)$/.test(b)&&b!=='transparent')return b;e=e.parentElement}return 'rgb(255,255,255)'};
 const con=e=>{const a=lum(getComputedStyle(e).color),b=lum(bgOf(e));return +((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(1)};
 const lines=e=>{const tw=document.createTreeWalker(e,4),ws=[];let n;while(n=tw.nextNode()){const re=/\S+/g;let m;while(m=re.exec(n.data)){const r=document.createRange();r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);const b=r.getBoundingClientRect();ws.push([m[0],b.top+b.height/2,b.left])}}
  const L=[];ws.forEach(x=>{const l=L[L.length-1];if(l&&Math.abs(l.y-x[1])<8)l.w.push(x[0]);else L.push({y:x[1],w:[x[0]]})});return L.map(l=>l.w.join(' '))};
 const c=document.querySelector('#qBody .ela-card'),q=$i('qTitle'),s=getComputedStyle(c),n=c.querySelector('.wp-n'),ns=getComputedStyle(n),l=lines(c),ql=lines(q),fb=document.querySelector('#qFeed .fb-text'),fl=fb?lines(fb):[];
 const brk=l.slice(0,-1).filter(x=>/[\d][\d.,]*¢?$/.test(x)&&!/\.$/.test(x)).map((x,i)=>x.split(' ').slice(-1)[0]+' / '+(l[l.indexOf(x)+1]||'').split(' ')[0]);
 return {font:s.fontSize,lh:s.lineHeight,q:getComputedStyle(q).fontSize,lines:l.length,longest:Math.max(...l.map(x=>x.length)),qlines:ql.length,con:con(c),qcon:con(q),mark:ns.fontWeight+' '+ns.color+' '+ns.backgroundColor+' | text '+s.fontWeight+' '+s.color,brk,l,ql,scroll:$i('qBody').scrollHeight>$i('qBody').clientHeight+2,card:$i('qCard').scrollHeight>$i('qCard').clientHeight+2,fits:__fits(),fb:fb&&!$i('qNext').hidden?{font:getComputedStyle(fb).fontSize,lines:fl.length,l:fl}:null}})()"""
res = {}
for W, H in ((1366, 768), (390, 844)):
    with t.browser(W, H, t.seed(3)) as b:
        t.enter(b); t.need(b, w.READY, 20, "the stories"); b.ev("window.__fits=()=>" + w.FITS + ";0")
        for g in range(1, 6):
            b.ev(f"SD.save.player.grade={g};0")
            for tid in b.ev(f"SD.Words.list({g}).map(x=>x.id)"):
                b.ev(f"SD.Q.cancel();SD.E.paused=true;window.__ques={w.story(g, tid, 4)};SD.Q.round({{count:1,question:__ques}});0")
                t.need(b, "!$i('qAnswers').classList.contains('wait')", 15, "the answers"); m = b.ev(MEAS)
                if tid in PICK[g]: time.sleep(.5); b.shot(f"{W}-g{g}-{tid}.png")
                b.ev("SD.save.player.haste=[];__ques.answers.find(a=>a.why).el.click();0"); time.sleep(.15); m["miss"] = b.ev(MEAS)
                if tid in PICK[g][:1]: time.sleep(.6); b.shot(f"{W}-g{g}-{tid}-miss.png")
                res[f"{W} G{g} {tid}"] = m
        for e in b.errors(): print("CONSOLE", e[:300])
    with t.browser(W, H, t.seed(3)) as b:
        t.enter(b); t.need(b, w.READY, 20, "the stories")
        for g, tid in BOARD:
            b.ev(f"SD.save.player.grade={g};0"); t.card(b, w.story(g, tid, 4)); t.open_ws(b); t.tool(b, "steps"); time.sleep(.5); b.shot(f"{W}-board-{tid}.png")
            i = b.ev("__ques.answers.findIndex(a=>a.why)"); b.ev(f"document.querySelectorAll('.ws-ans')[{i}].click();document.querySelector('.ws-check').click();0"); time.sleep(.6); b.shot(f"{W}-board-{tid}-miss.png")
        for e in b.errors(): print("CONSOLE", e[:300])
    if t.fails: print("CHECKS", t.fails)
json.dump(res, open(os.path.join(out, "measures.json"), "w"), indent=0)
for W in ("1366", "390"):
    for g in "12345":
        r = [(k.split()[2], v) for k, v in res.items() if k.startswith(f"{W} G{g} ")]
        print(f"\n{W} G{g}: story font {sorted({v['font'] for _, v in r})} line {sorted({v['lh'] for _, v in r})} question {sorted({v['q'] for _, v in r})} longest line {max(v['longest'] for _, v in r)} chars, lines up to {max(v['lines'] for _, v in r)}, question lines up to {max(v['qlines'] for _, v in r)}, contrast {min(v['con'] for _, v in r)}/{min(v['qcon'] for _, v in r)}")
        print("  mark:", r[0][1]["mark"]); print("  after a miss: story font", sorted({v['miss']['font'] for _, v in r}), "reason font", sorted({v['miss']['fb']['font'] for _, v in r if v['miss']['fb']}), "reason lines up to", max(v['miss']['fb']['lines'] for _, v in r if v['miss']['fb']))
        for k, v in r:
            for when, x in (("", v), (" after a miss", v["miss"])):
                if x["scroll"] or x["card"] or x["fits"]: print(f"  {k}{when}: scroll {x['scroll']} card {x['card']} {x['fits']}")
        print("  number / unit breaks:", {k: v["brk"] for k, v in r if v["brk"]})
