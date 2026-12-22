#!/usr/bin/env python3
"""Proves the teacher's skill switches hold: plays the real games with most skills switched off and fails if a
switched-off skill is ever asked. Needs what tools/shot.py needs (headless Chrome).

Usage:  python3 tools/test_skill_switches.py [--plays 3] [--root DIR]
--root tests another copy of the game (for example an older commit). Exit code 0 = pass, 1 = fail.

How: a virtual clock (runs game time as fast as the computer can) and a small bot are added to the page. The bot answers
right and wrong in turn. A question counts as asked when it goes on the whiteboard's "current question" (every game and
the card do that) or is recorded.
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot

INWORLD = ["sled", "skating", "fishing", "delivery", "cocoa"]
CARD = ["snowball", "snowman", "bakery", "studio"]
# name, grade, skills left on, games, times each in-world game is played (None = --plays), refresher left waiting
# (a skill id: the lesson and practice question that open back in town after five misses)
CASES = [
    ("only Area (no in-world form)", 3, ["m3_area"], INWORLD + CARD, None, None),
    ("only Multiplication (in-world form)", 3, ["m3_mult"], INWORLD, None, None),
    ("only Commas (no in-world form)", 4, ["e4_commas"], INWORLD, None, None),
    ("only Rhyming words (in-world form)", 1, ["e1_rhyme"], INWORLD, None, None),
    ("only a grade 3 skill, grade 1 player", 1, ["e3_mainidea"], INWORLD, None, None),
    ("Area and Multiplication", 3, ["m3_area", "m3_mult"], INWORLD, None, None),
    ("every skill off", 3, [], INWORLD + CARD, 1, None),
    ("refresher waiting for a skill now off", 3, ["m3_area"], ["sled"], 1, "m3_mult"),
    ("refresher waiting for a skill still on", 3, ["m3_area"], ["sled"], 1, "m3_area"),
]

CLOCK = r"""(function(){
 var rST=window.setTimeout.bind(window),vt=0,base=Date.now(),id=1e6,T=new Map(),R=[],D=Date;
 performance.now=function(){return vt};
 var V=function(){if(!(this instanceof V))return new D(base+vt).toString();var a=arguments;return a.length?new D(...a):new D(base+vt)};
 V.prototype=D.prototype;V.now=function(){return Math.floor(base+vt)};V.parse=D.parse;V.UTC=D.UTC;window.Date=V;
 window.setTimeout=function(f,d){var a=[].slice.call(arguments,2);T.set(++id,{at:vt+Math.max(0,+d||0),f:f,a:a});return id};
 window.setInterval=function(f,d){var a=[].slice.call(arguments,2);d=Math.max(4,+d||0);T.set(++id,{at:vt+d,f:f,a:a,iv:d});return id};
 window.clearTimeout=window.clearInterval=function(i){T.delete(i)};
 window.requestAnimationFrame=function(f){R.push([++id,f]);return id};
 window.cancelAnimationFrame=function(i){R=R.filter(function(r){return r[0]!==i})};
 function call(f,a){try{typeof f==='function'?f.apply(window,a||[]):(0,eval)(f)}catch(e){console.error(e)}}
 function step(){vt+=33;var due=[];T.forEach(function(t,i){if(t.at<=vt)due.push([t.at,i,t])});due.sort(function(a,b){return a[0]-b[0]});
  due.forEach(function(x){var t=x[2];if(!T.has(x[1]))return;if(t.iv)t.at=vt+t.iv;else T.delete(x[1]);call(t.f,t.a)});
  var r=R;R=[];r.forEach(function(x){call(x[1],[vt])});if(window.__tick)call(window.__tick)}
 var mc=new MessageChannel();mc.port1.onmessage=function(){step();next()};
 function next(){if(window.__turbo)mc.port2.postMessage(0);else rST(function(){step();next()},33)}
 next();window.__vt=function(){return vt/1000};
})();"""

BOT = r"""(function(){
 const $=(i)=>document.getElementById(i),HK={sled:'SD_SLED_TEST',delivery:'SD_DELIVERY_TEST',skating:'SD_SKATE_TEST',snowball:'SD_SNOW_TEST',cocoa:'SD_COCOA_TEST',bakery:'SD_BAKERY_TEST',studio:'SD_STUDIO_TEST',fishing:'SD_FISH_TEST',snowman:'SD_SNOWMAN_TEST'};
 let seen=new Set(),asked={},last=0,n=0,cardAt=0,notes=0,noteOpen=false,refreshers=0,practice=null,curQ=null,allRight=false;
 const ask=(q)=>{if(q&&q.skill&&!seen.has(q)){seen.add(q);curQ=q;asked[q.skill]=(asked[q.skill]||0)+1;n++;
  const s=n%3===0?'wrong':'right';['sled','delivery','skating'].forEach(g=>{if(window[HK[g]])window[HK[g]].steer=s});if(window.SD_COCOA_TEST)SD_COCOA_TEST.auto=n%3===0?'wrong':true}};
 window.__setup=function(){
  const w=SD.Whiteboard.setQuestion;SD.Whiteboard.setQuestion=function(q){ask(q);return w.apply(this,arguments)};
  const r=SD.Q.record;SD.Q.record=function(q){ask(q);return r.apply(this,arguments)};
  const f=SD.Q.fromSkill;SD.Q.fromSkill=function(){const q=f.apply(this,arguments);if(lesson()){practice=q;ask(q)}return q};
  SD.E.renderer.render=function(){}};
 const lesson=()=>{const m=$('remediationModal');return !!m&&!m.hidden};
 const down=(x,y,t)=>SD.E.pointerHandler&&SD.E.pointerHandler({type:t||'down',x,y,ground:()=>null,hit:()=>null});
 window.__tick=function(){
  if(!window.SD||!SD.Games||!SD.App||!SD.Whiteboard||!SD.Q)return;   // the page is still loading its scripts
  const t=__vt();if(t-last<.25)return;last=t;
  if(lesson()){const y=$('remedTryBtn'),d=$('remedDoneBtn');   // the refresher in town: try the problem, get it right, close
   if(!y.hidden){refreshers++;y.click()}else if(!d.hidden)d.click();else if(practice){const b=document.querySelectorAll('#remedQAnswers .ans')[practice.answers.findIndex(a=>a.correct)];practice=null;if(b)b.click()}
   return}
  const none=/teacher is picking/i.test(($('qCard').classList.contains('open')?$('qTitle').textContent:'')+(!$('results').hidden?$('resHead').textContent:''));
  if(none&&!noteOpen)notes++;noteOpen=none;
  if(SD.Whiteboard.isOpen&&SD.Whiteboard.isOpen()){SD.Whiteboard.close();return}   // the board opens itself after misses and pauses the game
  if($('qCard').classList.contains('open')){if(!cardAt)cardAt=t;else if(t-cardAt>1){
    const nb=$('qNext');if(!nb.hidden)nb.click();else{const b=[...document.querySelectorAll('#qAnswers .ans:not(:disabled)')];if(b.length&&!document.querySelector('#qAnswers .right')){const a=allRight&&curQ&&curQ.answers.find(x=>x.correct);(a&&a.el||b[n%b.length]).click();cardAt=t}}}return}
  cardAt=0;
  if(!$('results').hidden){$('resGo').click();return}
  const g=SD.Games.current();
  if(g==='fishing'){const h=SD_FISH_TEST,p=h.state&&h.state.phase;
   if(p==='bite')down(0,0);else if(p==='choose'||p==='gold'){const w=h.where(p==='gold'?'gold':n%3!==0);if(w)down(w.x,w.y)}}
  if(g==='snowman'){const h=SD_SNOWMAN_TEST;if(h.phase==='roll'&&h.grow){h.grow([.95,.8,.65][h.info().balls.length]||.6);const b=[...document.querySelectorAll('#actions button')],a=b.find(x=>/ready to decorate/i.test(x.textContent))||b.find(x=>/stack it/i.test(x.textContent));if(a)a.click()}
   else if(h.phase==='decorate'){SD.Games.finish({title:'done',coins:0})}}
 };
 /* one play through SD.App.startGame, back to town */
 window.__play=async function(g,refresher){
  const mine=window[HK[g]]={auto:true,time:1,tier:'bunny',steer:'right'};asked={};notes=0;n=0;refreshers=0;const t0=__vt();
  SD.Remediation.clearPending();SD.save.player.skillStreaks={};allRight=!!refresher;   // five misses would replace the waiting refresher
  if(refresher)SD.save.player.pendingRemediation={skillId:refresher,grade:SD.save.player.grade};
  const until=(f,s)=>new Promise(r=>{const a=__vt(),i=setInterval(()=>{if(f()||__vt()-a>s){clearInterval(i);r(!!f())}},100)});
  await until(()=>SD.App.mode==='hub',30);SD.App.startGame(g);await until(()=>SD.Games.running(),30);
  const ok=await until(()=>!SD.Games.running()&&SD.App.mode==='hub',900);
  if(!ok)SD.Games.quit();
  await new Promise(r=>setTimeout(r,4000));const free=await until(()=>!lesson(),60);   // a waiting refresher opens after the fade
  window[HK[g]]=undefined;return{ok:ok&&free&&!SD.save.player.pendingRemediation,asked,notes,refreshers,secs:Math.round(__vt()-t0)}};
 window.__set=function(grade,on){const S=SD.save.settings;S.skills={};SD.Q.realSkills().forEach(s=>{if(!on.includes(s.id))S.skills[s.id]=false});SD.save.player.grade=grade;SD.save.player.subject='both'};
 /* every skill alone, at each of its grades: what do the pickers draw? */
 window.__sweep=function(k){let bad=[],draws=0,combos=0;SD.Q.realSkills().forEach(s=>s.grades.forEach(g=>{__set(g,[s.id]);combos++;
  [true,false].forEach(w=>{for(let i=0;i<k;i++){const q=SD.Q.next({inWorld:w});if(!q)continue;draws++;if(q.skill!==s.id&&!bad.includes(s.id))bad.push(s.id)}})}));
  return{combos,draws,leaking:bad.length}};
})();"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plays", type=int, default=3)
    ap.add_argument("--root", default=shot.ROOT)
    a = ap.parse_args()
    shot.ROOT = os.path.abspath(a.root)
    shot.HOOK += "<script>" + CLOCK + "</script><script>" + BOT + "</script>"
    st = {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low"}
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    steps = [{"waitFor": "window.SD&&SD.App&&SD.Games&&document.querySelector('#playerGrid button')", "timeout": 30000},
             {"eval": "window.SD_TOWN_TEST={noIntro:true};__setup();document.querySelector('#playerGrid button').click()"},
             {"waitFor": "SD.App.mode==='hub'", "timeout": 40000}, {"eval": "window.__turbo=true"},
             {"eval": "'SWEEP '+JSON.stringify(__sweep(40))", "print": True}]
    want = 1
    for i, (_, grade, on, games, plays, wait) in enumerate(CASES):
        for g in games:
            for _ in range(1 if g in CARD else plays or a.plays):
                want += 1
                steps += [{"eval": f"window.__r=null;__set({grade},{json.dumps(on)});__play('{g}',{json.dumps(wait)}).then(r=>{{window.__r=r}});0"},
                          {"waitFor": "window.__r", "timeout": 240000},
                          {"eval": f"'PLAY '+JSON.stringify([{i},'{g}',__r])", "print": True}]
    cfg = {"w": 1366, "h": 600, "outDir": "shots/review/L-01", "loadWait": 3000, "steps": steps,
           "seed": {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": look}], "settings": st}}
    path = os.path.join(shot.ROOT if os.access(shot.ROOT, os.W_OK) else ".", ".skill_switch_steps.json")
    lines = []
    def out(s): lines.append(str(s))   # shot.out cuts long output, and this run prints a line per play
    shot.out = out
    with open(path, "w") as f: json.dump(cfg, f)
    try:
        sys.argv = ["shot.py", path]
        try: shot.main()
        except SystemExit: pass
    finally: os.remove(path)

    fails, got, table = [], 0, {}
    for l in lines:
        body = json.loads(l[6:]) if l.startswith("eval: ") else None
        if not isinstance(body, str) or body.split(" ")[0] not in ("SWEEP", "PLAY"):
            if body is None and not l.startswith("shot"): fails.append(l[:300])
            continue
        got += 1
        kind, data = body.split(" ", 1); data = json.loads(data)
        if kind == "SWEEP":
            print(f"each skill alone: {data['combos']} skill-grade pairs, {data['draws']} draws, {data['leaking']} skills leaked others")
            if data["leaking"]: fails.append("the pickers drew switched-off skills")
            continue
        i, g, r = data
        row = table.setdefault((i, g), {"plays": 0, "on": 0, "off": {}, "notes": 0, "refreshers": 0})
        row["plays"] += 1; row["notes"] += r["notes"]; row["refreshers"] += r["refreshers"]
        for k, v in r["asked"].items():
            if k in CASES[i][2]: row["on"] += v
            else: row["off"][k] = row["off"].get(k, 0) + v
        if not r["ok"]: fails.append(f"{g} did not finish ({CASES[i][0]})")
    if got != want: fails.append(f"only {got} of {want} results came back")
    for i, (name, grade, on, games, _, wait) in enumerate(CASES):
        print(f"\n{name}, grade {grade}")
        for g in games:
            r = table.get((i, g))
            if not r: continue
            print(f"  {g:9} plays {r['plays']}  allowed asked {r['on']:3}  switched-off asked {sum(r['off'].values()):3}"
                  + (f"  refreshers {r['refreshers']}" if wait else "")
                  + (f"  teacher note {r['notes']}" if r["notes"] else "") + (f"  {sorted(r['off'])}" if r["off"] else ""))
            if r["off"]: fails.append(f"{g}: switched-off skills asked ({name})")
            if on and not r["on"]: fails.append(f"{g}: asked nothing ({name})")
            if wait and r["refreshers"] != int(wait in on): fails.append(f"{g}: refresher shown {r['refreshers']} times ({name})")
            if not on and not r["notes"]: fails.append(f"{g}: no teacher note with every skill off")
    print("\n" + ("PASS" if not fails else "FAIL"))
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
