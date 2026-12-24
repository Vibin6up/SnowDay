#!/usr/bin/env python3
"""Proves what every game round really pays: plays the real games with a virtual clock and a bot, and compares the wallet
with the rule worked out again below. The rates come from tests/payouts.json, and the page must hold the same ones.
Needs what tools/shot.py needs (headless Chrome). About 9 minutes with a graphics card, two browsers.

Usage:  python3 tools/test_payouts.py [--before COMMIT] [--only play,extra,bots,personas] [--games sled,cocoa]
--before COMMIT also plays an older commit with the same bot and prints coins per game, old against new
(a2f7a74 = the last one before G-01; two browsers). Exit code 0 = pass, 1 = fail. SHOW=1 prints every round.

  play      every game at grades 1, 3 and 5: nothing right with endless pickups, all right with endless pickups, a mix
            with the pickups the bot really gets (and coins arriving from elsewhere mid-game), and leaving halfway
  extra     every skill off, rushed taps, second tries, star farming on the rink, the daily jingle, audio (blind) rounds
  bots      every game at grades 1, 3 and 5: a child who does nothing earns 0, and no way of guessing earns more than
            GUESS_MOST of what careful play earns a minute. In the games that reach their questions quickly (SPREE) the
            guessers play on for minutes: fast, just slowly enough, by turns, leaving and coming back, reloading the
            page after every round, in two tabs, and composing a tune as fast as it counts
  personas  strong, typical, struggling, struggling with a few quick right answers, a bell after two questions, Untimed,
            read-aloud and blind children, at a normal and a quick pace. Every right answer must pay at once, leaving
            must keep it, every "+coins" on screen must be true, and a smaller bonus must be explained. Then whole
            sessions: a typical child near the owner's target, a struggling one not far behind.
  pace      (with --before) a typical child, a perfect one and one who gets nothing right, old code and new

The clock is tools/playbot.py's. The bot is its own: this test needs a child who gives a fixed row of right and wrong
answers, takes time to think, chases pickups and can leave halfway.
"""
import argparse, concurrent.futures, itertools, json, math, os, random, statistics, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clocks, playbot, shot
from qa import driver

with open(os.path.join(shot.ROOT, "tests", "payouts.json"), encoding="utf-8") as fh: PINS = json.load(fh)
RATES, PINNED = PINS["rates"], PINS["games"]
MOST = {g: v["most"] for g, v in PINNED.items()}
ANSWERS = {g: v["answers"] for g, v in PINNED.items()}
SLOPE = {1: "bunny", 3: "pine", 5: "peak"}
GAMES = ["sled", "skating", "delivery", "fishing", "snowball", "cocoa", "bakery", "snowman", "studio"]
GRADES = [1, 3, 5]
KEPT = "You keep the coins you’ve already earned."
LUCK = {}    # grade -> in the game's world / on the card -> chance that a guess is right
GUESS_MOST = 0.9          # the best way of guessing may earn this share of careful play's coins a minute
STRUGGLING_LEAST = 0.65   # a 45% child's session against a 75% child's. Even a full finish bonus for everybody would give 0.69: what is
                          # missing is right answers (and Santa's question). The owner wants skill to matter, so 0.65 is the floor
SPREE = ("sled", "skating", "bakery", "snowman", "studio")
# how a guesser taps and what they do then: "slow" = just past the "fast wrong" limit; "sly" = fast until one more fast wrong
# answer would close the answers for a while, then slow; "tune" = work on the tune until its bonus is full; "reload" = answer
# everything, then reload the page and come back. "mixed" = careful on every second question: not guessing, only reported
WAYS = [("fast", ""), ("fast", "end"), ("fast", "wrong"), ("slow", ""), ("slow", "end"), ("turns", ""), ("turns", "wrong"), ("sly", ""), ("sly", "end"), ("sly", "wrong"), ("fast", "reload"), ("sly", "reload"), ("mixed", "")]
MESSAGE = "Play the whole round for the full bonus!"
MORE_MUSIC = "Make more music for the full bonus!"
CARD = ("snowball", "bakery", "snowman", "studio")     # questions on the card

def finish_of(g, slope="bunny"):
    f = RATES["games"][g]["finish"]
    return f[slope] if isinstance(f, dict) else f

def bonus_secs(right, total):
    """The snowball fight's bonus round: 2 minutes times the share right, 20 s at least (bonusSeconds in snowball.js)."""
    return max(20, 120 * right / total)

def pickup_coins(g, got):
    n = 0
    for kind, p in RATES["games"][g]["pickups"].items():
        lots = got.get(kind, 0) / p["per"]
        n += p["pay"] * (math.ceil(lots) if p.get("up") else math.floor(lots))
    return n

def rule(g, right, tried, pickups, slope="bunny", total=None, secs=1e9, audio=False, second=0, tune=False):
    """Coins of a finished round, and whether playing longer (or working more) would have paid more. tune = with the day's jingle."""
    T = RATES["games"][g]; total = total or T["questions"]
    share, half_up = right / total, lambda x: math.floor(x + 0.5 + 1e-9)
    time = 1 if audio or share >= RATES["care"]["full"] or "minSecs" not in T else min(1, secs / T["minSecs"]) ** RATES["ramp"]
    work = 1 if audio or "work" not in T else min(1, pickups.get("work", 0) / T["work"])
    care = min(1, max(RATES["care"]["least"], share / RATES["care"]["full"]))
    bonus = 0
    if tried and tried >= total * RATES["finishShare"]:
        bonus = min(finish_of(g, slope), RATES["audioFinish"]) if audio else finish_of(g, slope)
        bonus *= min(1, tried / total) * care
    got = min(pickup_coins(g, pickups), T["pickupCap"], right + second)
    end = half_up(bonus * time * work) + half_up(got * time)
    daily = half_up(T["daily"]["jingle"]["pay"] * care) if tune and "daily" in T and work == 1 and right else 0
    return RATES["first"] * right + RATES["retry"] * second + end + daily, end < half_up(bonus) + got

def stars_of(right, total, grade):
    return 1 + sum(right / total >= x for x in RATES["stars"]["3" if grade <= 2 else "5"])

# ---- small openings in the served game files, for the bot only (the files on disk are not touched)
PATCH = {
    "js/games/sled.js": [("      const report = (extra) => { if (HOOK)", "      window.__chase={fl,get SZ(){return SZ},set tx(v){if(!goReq)tx=v},get rs(){return rs},get phase(){return phase}};\n      const report = (extra) => { if (HOOK)")],
    "js/games/delivery.js": [("      function syncInstanced() {", "      window.__chase={fl:parcelsPool,get SZ(){return PZ},set tx(v){tx=v},get rs(){return rs},get phase(){return phase}};\n      function syncInstanced() {")],
    "js/games/skating.js": [("      function reportTestState() {", "      window.__skate=()=>({x:kx,z:kz,v:Math.hypot(vx,vz),put(x,z){kx=prevKx=x;kz=prevKz=z;vx=vz=0;hasTarget=false}});\n      function reportTestState() {")],
    "js/games/snowball.js": [("autoT = U.rand(0.55, 1.0); autoAim();", "autoT = U.rand(0.55, 1.0) * 1.4; autoAim();"), ("aim.y += U.rand(-0.3, 0.3);", "aim.y += U.rand(-0.3, 0.3) * 2;")],
    "js/games/cocoa.js": [("wait(0.25).then(() => { if (cur && cur.waiting) HOOK.answer", "wait(HOOK.th).then(() => { if (cur && cur.waiting) HOOK.answer")],
    "js/games/bakery.js": [("        wait(0.25).then(() => {\n          if (!ctx.alive || phase !== \"decorate\")", "        wait(HOOK.deco).then(() => {\n          if (!ctx.alive || phase !== \"decorate\")")],
    "js/games/fishing.js": [("        TEST.where = (which) => {", "        TEST.reel = reel; TEST.pick = (w) => { const o = w === \"gold\" ? gold : pool.find((f) => f.ans && f.mode !== \"off\" && f.mode !== \"away\" && !!f.ans.correct === !!w); if (o) pick(o); };\n        TEST.where = (which) => {"), ("!TEST && ", "")],
    "js/games/studio.js": [("const ctxRunning = !!(A.ctx && A.ctx.state === \"running\");", "const ctxRunning = false;      // the sound card keeps real time, the bot does not"), ("      await ctx.wait(0.6);\n      if (ctx.alive) saveAndFinish();", "      if (HOOK.untouched && !loadPattern(saved)) { loadPattern({ steps: JSON.parse(startTune) }); setPlaying(false); }\n      await ctx.wait(HOOK.compose);\n      if (ctx.alive) saveAndFinish();")],
    "js/games/snowman.js": [("grow: (r) => {", "stack: (r) => { if (!cur || cur.busy) return; cur.r = r; cur.mesh.scale.setScalar(r); cur.holder.position.y = r * 0.95; tryStack(); }, endRoll, req: () => theme.req, nballs: () => balls.length, got: () => ({ allPicks: +(document.querySelector('.sm-picks .n').textContent === '0'), theme: +isThemeMatched() }), grow: (r) => {")],
}
MISSED = []

class Handler(shot.Handler):
    def do_GET(self):
        p = self.path.split("?")[0].lstrip("/")
        if p not in PATCH: return super().do_GET()
        with open(os.path.join(shot.ROOT, p), encoding="utf-8") as fh: s = fh.read()
        for a, b in PATCH[p]:
            if a not in s: MISSED.append(f"{p}: {a.strip()[:50]}")
            s = s.replace(a, b)
        b = s.encode()
        self.send_response(200); self.send_header("Content-Type", "text/javascript; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

BOT = r"""(function(){
 const $=(i)=>document.getElementById(i),HK={sled:'SD_SLED_TEST',delivery:'SD_DELIVERY_TEST',skating:'SD_SKATE_TEST',snowball:'SD_SNOW_TEST',cocoa:'SD_COCOA_TEST',bakery:'SD_BAKERY_TEST',studio:'SD_STUDIO_TEST',fishing:'SD_FISH_TEST',snowman:'SD_SNOWMAN_TEST'};
 let o=null,g='',rec=0,ok=0,ctx=null,q=null,qAt=0,tapped=0,s={},res=null,counts={},fed=false,confirmText='',endT=0;
 let log=[],paid=[],lies=[],allT=0;const now=()=>__vt(),want=()=>o.luck?!!s.want:o.seq[rec%o.seq.length]===1;let fastWrong=[],locks=0,kids=0;const haste={},RUSH=()=>(SD.Games.REWARDS||{}).rush||{of:6,some:9};      // an older version (--before) has no table
 
 window.__setup=function(){
  const n=SD.Q.next;SD.Q.next=function(){const x=n.apply(this,arguments);q=x;qAt=now();if(SD.Q.rushWait&&SD.Q.rushWait())s.lockAt=x;return x};
  const r=SD.Q.record;SD.Q.record=function(x,right){rec++;if(right)ok++;s.lastOk=!!right;fastWrong=fastWrong.concat(!right&&!s.slow).slice(-RUSH().of);const w=SD.save.player.coins,i=log.push([+!!right,0])-1,L=log;setTimeout(()=>{if(L===log)log[i][1]=SD.save.player.coins-w},60);return r.apply(this,arguments)};
  const sr=SD.UI.showResults;SD.UI.showResults=function(x){res={coins:x.coins,stars:x.stars,max:x.maxStars,lines:x.lines};endT=now();return sr.apply(this,arguments)};
  SD.Games.list().forEach(d=>{const e=d.enter;d.enter=function(c){ctx=c;
   if(o&&o.rushed){const R=c.Q.record;c.Q.record=(x,f,m)=>R(x,f,m,{rushed:true})}if(o&&o.retry){const A=c.ask;c.ask=(x)=>A(Object.assign({},x,{retry:true}))}
   return e.apply(this,arguments)}});
  const ac=SD.save.addCoins;SD.save.addCoins=function(n){paid.push(n);return ac.apply(this,arguments)};
  SD.E.renderer.render=function(){}};
 /* every "+coins" on the screen must be an amount that has just been paid (Beat Studio's "+30s" is time) */
 function truth(){document.querySelectorAll('#banner.show,.co-sub,.co-pop,.bk-pop').forEach(e=>{
  (e.textContent.match(/\+\$?\d[\d,.]*(?!s)\b/g)||[]).forEach(m=>{if(!paid.some(n=>SD.Currency.formatDelta(n)===m)&&!lies.includes(m))lies.push(m)})})}
 /* what the bot picked up, read from the games' own screens and counters, not from the payout code */
 function count(){const h=window[HK[g]],t=h&&h.state||{};
  if(g==='sled')counts={flake:t.flakes};if(g==='delivery')counts={parcel:t.parcels};if(g==='skating')counts={star:t.stars};
  if(g==='snowball')counts={hit:t.hits,decoy:t.targetsHit};if(g==='cocoa')counts={vip:t.vipServed,perfect:+(t.right===8)};
  if(g==='bakery')counts={cookie:t.boxedCount};if(g==='studio')counts={work:Math.round((t.work||0)*(SD.Games.REWARDS?SD.Games.REWARDS.games.studio.work:0))};if(g==='snowman'&&h&&h.phase==='decorate'&&document.querySelector('.sm-picks .n'))counts=h.got();
  // the results card is the last word: the state object can be a moment old when the game ends
  if(res){const l=res.lines.join('|'),n=(x)=>{const m=x.exec(l);return m?+m[1]:0};
   if(g==='sled')counts={flake:n(/Snowflakes caught: (\d+)/)};if(g==='delivery')counts={parcel:n(/parcels grabbed: (\d+)/)};if(g==='skating')counts={star:n(/Ice Stars collected: (\d+)/)};
   if(g==='snowball')counts={hit:n(/(?:Hits: |ribbon: )(\d+)/),decoy:n(/(\d+) bonus target/)}}
  if(g==='fishing'&&res){const l=res.lines.join('|');counts={trout:+/Golden Trout/.test(l),treasure:+/Sunken Treasure/.test(l)}}}
 function chase(){const c=window.__chase;if(!c||c.phase!=='run'||c.rs==='gates'||c.rs==='deliver')return;let b=null;
  c.fl.forEach(f=>{if(!f.on){f._c=undefined;return}if(f._c===undefined)f._c=(s.fi=(s.fi||0)+1)%2===0||o.chase>1;if(!f._c||f.z>c.SZ-.5||f.z<c.SZ-45||(c.rs==='ask'&&f.z<c.SZ-20))return;if(!b||f.z>b.z)b=f});if(b)c.tx=b.x}
 /* skate to a star only from a standstill (so the way there is straight) and when that way (and 2 units of coasting on) stays clear of every gate */
 function toStar(t){const h=SD_SKATE_TEST;if(!h.api||t-(s.st||0)<(o.farm?1.5:4)||!window.__skate)return;const p=window.__skate();if(p.v>.5)return;s.st=t;const G=h.api.gates();
  const clear=(x,z)=>G.every(k=>{const dx=x-p.x,dz=z-p.z,L=dx*dx+dz*dz||1,u=Math.max(0,Math.min(1+2/Math.sqrt(L),((k.x-p.x)*dx+(k.z-p.z)*dz)/L));return Math.hypot(p.x+u*dx-k.x,p.z+u*dz-k.z)>2.6});
  const v=h.api.stars().find(k=>clear(k.x,k.z));if(v){h.api.skateTo(v.x,v.z);return}
  if(o.farm)for(let i=0;i<40;i++){const a=Math.random()*6.283,r=Math.random()*11,x=Math.cos(a)*r,z=Math.sin(a)*r;if(clear(x,z)){h.api.skateTo(x,z);return}}}
 /* the bot's answer must be the one it was told to give: start each approach right in front of that gate, so no other gate is in the way */
 function lineUp(w){const k=SD_SKATE_TEST.api.gates().find(x=>x.correct===w);if(k){const L=Math.hypot(k.x,k.z)||1,f=Math.max(0,1-3.5/L);window.__skate().put(k.x*f,k.z*f)}}
 window.__tick=function(){
  if(!o||!window.SD||!SD.Games)return;const t=now();
  if(SD.save.player)SD.save.player.pendingRemediation=null;                    // the refresher lesson is not under test
  if(SD.Whiteboard.isOpen()){if(!s.wb)s.wb=t;else if(t-s.wb>4){SD.Whiteboard.close();s.wb=0}return}
  s.wb=0;count();if(SD.Games.current())truth();
  if(!$('results').hidden){if(!s.res)s.res=t;else if(t-s.res>4){s.res=0;$('resGo').click()}return}
  if(!SD.Games.current())return;
  if(g==='fishing'&&!o.idle){const f=(SD_FISH_TEST.state||{}),k=f.phase+f.round;if(s.fk!==k){s.fk=k;s.ft=t}else if(t-s.ft>60){s.stuck=dump();SD.Games.quit();return}}   // no stage takes a minute: a fish that never came to the hook once did (tall banner), so say at once where it stands
  if(q&&s.pq!==q){s.pq=q;s.openT=0;if(s.lockAt===q)locks++;s.lock=SD.Q.rushWait?SD.Q.rushWait():0;s.sure=o.way==='mixed'&&(s.turn=!s.turn);s.want=Math.random()<(s.sure?.75:o.luck);s.exp=(s.exp||0)+(s.sure?.75:o.luck||0);
   const R=RUSH();s.slow=o.way==='slow'||(o.way==='turns'&&(s.turn=!s.turn))||(o.way==='sly'&&fastWrong.filter(Boolean).length>=R.some-1)}
  if(o.leave==='reload'&&rec>=o.n){s.reload=1;return}
  if(o.leave&&o.leave!=='reload'&&rec>0&&(o.leave==='wrong'?!s.lastOk:rec>=o.n))o.quitAt=rec;
  if(o.idle){if(t-s.t0>o.idle)SD.Games.quit();return}
  if(rec>=1&&!fed){fed=true;
   if(o.feed&&ctx&&ctx.pickup)Object.keys(SD.Games.REWARDS.games[g].pickups).forEach(k=>ctx.pickup(k,1000));
   if(o.gift)SD.save.addCoins(o.gift)}
  if(o.quitAt&&rec>=o.quitAt){if(!s.home){s.home=1;$('homeBtn').click()}else if(!$('confirm').hidden){confirmText=$('cfText').textContent;$('cfYes').click()}return}
  if(o.farm&&t-s.t0>o.farm){SD.Games.quit();return}
  const w=want();['sled','delivery'].forEach(k=>{if(window[HK[k]])window[HK[k]].steer=w?'right':'wrong'});if(window[HK.cocoa])SD_COCOA_TEST.auto=w?true:'wrong';
  // fast = as fast as the honest-try rule (QUX-05) lets an answer count
  const think=s.sure?9:o.fast&&q?(SD.Q.minReadMs?SD.Q.minReadMs(q)/1000:1):o.thinks?o.thinks[rec%o.thinks.length]:o.think;if(window[HK.cocoa])SD_COCOA_TEST.th=think;if(window[HK.sled]&&!o.idle)SD_SLED_TEST.think=s.slow?Math.max(think,(s.lock||0)+RUSH().secs+.05):think;      // the sled goes when the child says Go: after thinking, or as soon as a guesser may
  const c=$('qCard');if(c.classList.contains('open')&&!s.openT&&!$('qAnswers').classList.contains('wait'))s.openT=t;
  if(c.classList.contains('open')){const nb=$('qNext');
   if(!nb.hidden){if(!s.nb)s.nb=t;else if(t-s.nb>o.read)nb.click()}
   else if(o.retry&&s.q===q){if(t-qAt>think+2){const a=q.answers.find(x=>x.correct);
     const b=o.retry>1&&s.again!==q&&q.answers.find(x=>!x.correct&&!x.el.disabled);
     if(b){s.again=q;b.el.click()}else if(!a.el.disabled){if(s.again!==q)s.second=(s.second||0)+1;a.el.click()}}}
   else if(q&&q.answers[0]&&q.answers[0].el&&s.q!==q&&t-qAt>think&&!$('qAnswers').classList.contains('wait')&&(!s.slow||t-s.openT>SD.Games.REWARDS.rush.secs+.05)){s.q=q;s.nb=0;(q.answers.find(a=>!!a.correct===w)||q.answers[0]).el.click()}
   return}
  if((g==='sled'||g==='delivery')&&o.chase)chase();
  if(g==='skating'&&SD_SKATE_TEST.api){const h=SD_SKATE_TEST;if(!o.farm&&t-qAt>(s.slow?s.lock+SD.Games.REWARDS.rush.secs+.05:think)){if(s.lined!==q){s.lined=q;if(!o.fast)lineUp(w)}h.steer=w?'right':'wrong'}else{h.steer=null;if(o.chase)toStar(t)}}
  if(g==='fishing'){const h=SD_FISH_TEST,p=h.state&&h.state.phase;if(p==='explain'){const b=document.querySelector('#actions button:not(:disabled)');if(b)b.click()}if(p==='choose'&&t-qAt>think)h.pick(w);if(p==='bite'){if(!s.b)s.b=t;else if(t-s.b>.6){h.reel();s.b=0}}else s.b=0;
   if(p==='gold'){if(!s.g)s.g=t;else if(t-s.g>1.2)h.pick('gold')}else s.g=0}
  // composing: a change to the tune every o.note seconds; a child in a hurry picks the fastest speed
  if(g==='studio'&&o.note&&(SD_STUDIO_TEST.state||{}).phase==='compose'){if(!s.nt){s.nt=t;s.tn=0;if(o.fast)SD_STUDIO_TEST.api.setBpm(136)}else if(t-s.nt>o.note){s.nt=t;s.tn++;SD_STUDIO_TEST.api.toggle(s.tn%5,s.tn%8)}}
  if(g==='snowball'&&o.ready!=null&&t-s.t0>o.ready&&SD_SNOW_TEST.state&&SD_SNOW_TEST.state.phase==='build'&&!s.rdy){s.rdy=1;SD_SNOW_TEST.api.ready()}
  if(g==='snowman'){const h=SD_SNOWMAN_TEST;
   if(h.phase==='roll'){if(!s.roll)s.roll=t+o.roll;if(t>s.roll){if(h.nballs()>=(o.fast?2:3))h.endRoll();else h.stack([.95,.75,.6][h.nballs()]);s.roll=t+o.roll}}
   if(h.phase==='decorate'&&document.querySelector('.sm-picks .n')){if(!s.d)s.d=t+(o.fast?.3:2);else if(t>s.d){s.d=t+(o.fast?.3:o.pick);const left=+document.querySelector('.sm-picks .n').textContent,B=[...document.querySelectorAll('.sm-opt')],on=(k)=>B.some(x=>x.classList.contains('on')&&x.dataset.k===k);
     let b=null;for(const r of h.req())if(!on(r.k)){b=B.find(x=>x.dataset.k===r.k&&(r.s==='*'||x.dataset.s===r.s));if(b)break}
     if(!b)b=B.find(x=>!on(x.dataset.k));if(left>0&&b)b.click();else{const a=[...document.querySelectorAll('#actions button')].find(x=>/photo/i.test(x.textContent));if(a)a.click();s.d=t+5}}}
   const pb=document.querySelector('.sm-photo button');if(pb){if(!s.ph)s.ph=t;else if(t-s.ph>(o.fast?.5:o.photo)){s.ph=0;pb.click()}}}
 };
 /* the share of answers a blind guess gets right at this grade */
 window.__luck=function(grade,inWorld){SD.save.player.grade=grade;SD.save.player.subject='both';SD.save.settings.skills={};let p=0,n=0;
  for(let i=0;i<4000;i++){const x=SD.Q.next({inWorld});if(x){n++;p+=1/Math.min(4,x.answers.length)}}return p/n};
 /* everything worth knowing about a round that does not go on */
 const dump=()=>JSON.stringify({state:(window[HK[g]]||{}).state,phase:(window[HK[g]]||{}).phase,question:q&&{title:q.title,answers:q.answers.map(a=>a.text)},paused:SD.E.paused,card:$('qCard').classList.contains('open'),
  board:SD.Whiteboard.isOpen(),banner:$('banner').textContent,tags:window.SD_FISH_TEST&&SD_FISH_TEST.tags?SD_FISH_TEST.tags():0}).slice(0,1500);
 /* one round through SD.App.startGame, back to town. opt = {grade, slope, seq, feed, gift, chase, quitAt, farm, off, blind, keepLog, note, idle, fast, luck, way, leave, n, who, thinks, deco, roll, pick, photo, ready, access, compose, untouched} */
 window.__play=async function(game,opt){
  const P=SD.save.player,until=(f,x)=>new Promise(r=>{const a=now(),i=setInterval(()=>{if(f()||now()-a>x){clearInterval(i);r(!!f())}},100)});
  g=game;rec=ok=0;res=null;counts={};fed=false;confirmText='';s={};q=null;endT=0;window.__chase=null;locks=0;
  const who=opt.who||'child'+(++kids);if(opt.leave!=='reload')P.haste=haste[who]||{last:[],open:0};fastWrong=opt.fw||(opt.who?fastWrong:[]);      // hasty answers are remembered from round to round, for one child
  P.grade=opt.grade;P.subject='both';P.skillStreaks={};SD.save.settings.skills={};SD.save.settings.qCount=5;
  if(opt.off)SD.Q.realSkills().forEach(k=>{SD.save.settings.skills[k.id]=false});
  if(!opt.keepLog){P.pendingSync=[];P.jingleDay=undefined;P.porch.jingle=null}
  Object.values(HK).forEach(k=>{window[k]=undefined});
  window[HK[g]]=opt.idle?{tier:opt.slope}:{auto:true,tier:opt.slope,th:opt.fast?1.5:9,deco:opt.deco!=null?opt.deco:opt.fast?.3:15,compose:opt.compose==null?60:opt.compose,untouched:opt.untouched};
  await until(()=>SD.App.mode==='hub'&&!$('fade').classList.contains('on'),30);     // as a child does: not before the town is on screen
  if(opt.blind)SD.save.updateAccess(P,{blind:true});if(opt.access)SD.save.updateAccess(P,opt.access);
  log=[];paid=[];lies=[];const tall=document.createElement('style');if(opt.tall){tall.textContent='#banner{min-height:230px!important}';document.head.appendChild(tall)}
  o=Object.assign({seq:[1],think:9,read:4,chase:0,roll:9,pick:3,photo:4,note:3},opt);const w0=P.coins,t0=s.t0=now();
  SD.App.startGame(g);await until(()=>SD.Games.running(),30);
  const done=await until(()=>!SD.Games.running()&&SD.App.mode==='hub'&&$('results').hidden||s.reload,1200);if(s.reload){SD.save.flush();return{done:true,reload:1,locks,fw:fastWrong,exp:s.exp||0,all:now()-t0,rec,right:ok,wallet:P.coins-w0}}
  const stuck=s.stuck||(done?'':dump());
  if(!done)SD.Games.quit();
  tall.remove();allT=now();if(opt.blind)SD.save.updateAccess(P,{blind:false});if(opt.access)SD.save.updateAccess(P,{untimed:false,dyslexia:false});
  /* the way back in: a child who has just left stands in the doorway, and the door opens again only after some steps away */
  let door=0,t1=0;
  if(opt.door){await until(()=>!$('fade').classList.contains('on'),10);const e=SD.Town.PLACES[g].ent,k=SD.App.kid.root.position,off=()=>Math.hypot(k.x-e[0],k.z-e[1]);
   for(let i=0;i<8&&off()<3.9;i++){t1=now();const a=i*Math.PI/4+.4;SD.Town.test.walkTo([e[0]+Math.sin(a)*4.6,e[1]+Math.cos(a)*4.6]);await until(()=>off()>3.9,3)}   // the first direction that is free
   SD.Town.test.walkTo([e[0],e[1]]);
   const open=await until(()=>!$('townCard').hidden,30);door=open?now()-t1+1:0;$('tcNo').click()}                    // and a second to tap the way, and Yes
  haste[who]=JSON.parse(JSON.stringify(P.haste||0))||undefined;
  o=null;window[HK[g]]=undefined;const l=P.pendingSync.slice(-1)[0]||{};
  return{done:done&&!stuck,locks,log2:log,exp:s.exp||0,fw:fastWrong,stuck,lies,door,all:allT-t0,rec,right:ok,wallet:P.coins-w0,res,log:{coins:l.coins,stars:l.stars,quit:l.quit,secs:l.secs},second:s.second||0,counts,confirmText,secs:Math.round((endT||now())-t0)}};
})();"""

def play(plays, root):
    """Run [(game, options)] in one browser. Returns (results, problems)."""
    shot.ROOT = os.path.abspath(root); shot.Handler = Handler
    st = {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}
    look = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
    seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": look}], "settings": st}
    got, bad = [], []
    with driver.Browser({"w": 1366, "h": 600, "seed": seed, "inject": playbot.CLOCK + "\n" + BOT}) as b:
        def need(expr, secs, what):
            if not b.wait_for(expr, secs): sys.exit(f"FAIL: {what} did not come within {secs} s")
        def enter():
            need("window.SD&&SD.App&&SD.Games&&window.__setup&&document.querySelector('#playerGrid button')", 60, "the title")
            b.ev("window.SD_TOWN_TEST={noIntro:true};__setup();window.__turbo=true;document.querySelector('#playerGrid button').click()")
            need("SD.App.mode==='hub'&&!document.getElementById('fade').classList.contains('on')", 90, "the town")
        enter(); page = b.ev("SD.Games.REWARDS||null")
        if page and page != RATES: bad.append("the page does not hold the rates of tests/payouts.json")
        for gr in GRADES:
            if gr not in LUCK: LUCK[gr] = {w: b.ev(f"__luck({gr},{json.dumps(w)})") for w in (True, False)}
        def one(g, o):
            b.ev(f"window.__r=null;__play({json.dumps(g)},{json.dumps(o)}).then(r=>{{window.__r=r}});0")
            need("window.__r", 400, f"the end of {g} {o}")
            return b.ev("__r")
        for g, o in plays:
            if "spree" in o:      # rounds of guessing one after the other, by one child, for that many seconds
                o = dict(o); secs = o.pop("spree"); o["luck"] = LUCK[o["grade"]][g not in CARD]; sums = {"coins": 0, "asked": 0, "right": 0, "time": 0, "rounds": 0, "locks": 0, "exp": 0}
                if o.get("leave") == "reload": o["fw"] = []; b.ev("SD.save.player.haste=undefined;SD.save.flush();0")
                while sums["time"] < secs:
                    x = one(g, o); sums["rounds"] += 1; sums["time"] += x["all"]
                    for k, v in (("coins", "wallet"), ("asked", "rec"), ("right", "right"), ("locks", "locks"), ("exp", "exp")): sums[k] += x[v]
                    if x.get("reload"):      # a real reload: what the page kept in memory is gone. The time until the town is there again counts
                        o["fw"] = x["fw"]; b.ev("location.reload();0"); enter(); sums["time"] += b.ev("__vt()")
                    if not x["done"]: bad.append(f"{g} {o}: a round of guessing got stuck {x['stuck']}"); break
                got.append(sums); continue
            got.append(one(g, o))
            if os.environ.get("SHOW"): print(len(got), g, o.get("grade"), got[-1]["secs"], got[-1]["done"], round(got[-1]["all"]), flush=True)
            bad += [f"{g}: {line[:300]}" for line in b.errors()]
    return got, bad + [f"bot opening not found: {m}" for m in sorted(set(MISSED))]

PACES = {"normal": {"deco": 10, "roll": 7, "pick": 3, "photo": 3, "compose": 60}, "quick": {"deco": 3, "roll": 3, "pick": 1.5, "photo": 2, "compose": 35, "ready": 3}}
def persona(name, rng):
    """Eight answers of a kind of child: right or wrong, and the seconds each one takes."""
    row = []
    for _ in range(8):
        if name == "strong": row.append((rng.random() < .95, rng.uniform(2, 3)))
        elif name == "typical": row.append((rng.random() < .75, rng.uniform(6, 10)))
        elif name == "struggling": row.append((rng.random() < .45, rng.uniform(12, 20)))
        elif rng.random() < .35: row.append((True, 3))                      # struggling, but some things are known at once
        else: row.append((rng.random() < .25, rng.uniform(12, 20)))
    return {"seq": [int(a) for a, _ in row], "thinks": [round(b, 1) for _, b in row]}
READ = {"strong": 2, "typical": 3, "struggling": 5, "quick rights": 4}

def persona_jobs(games):
    jobs = []        # one kind of child after the other, each playing all games in a row: what the card remembers of them goes along
    for i, g in enumerate(games):
        def add(kind, n, p, **kw):
            gr = GRADES[(i + n) % 3]
            jobs.append((kind, g, {"grade": gr, "slope": SLOPE[gr], "chase": 1, "who": kind, **PACES["normal"], **p, **kw}))
        for n, name in enumerate(READ):
            rng = random.Random(f"{g} {name}")
            add(name, n, persona(name, rng), read=READ[name])
            if g in CARD: add(name + ", quick hands", n + 1, persona(name, rng), read=READ[name], **PACES["quick"])
        for n, seq in enumerate(([0, 1], [1, 0])): add("bell after two", n, {"seq": seq, "thinks": [2.5, 2.5]}, read=2, quitAt=2)
        rng = random.Random(f"{g} access")
        add("untimed", 0, persona("struggling", rng), read=6, access={"untimed": True})
        add("read-aloud", 1, persona("typical", rng), read=4, access={"untimed": True, "dyslexia": True})
        for n, name in enumerate(("strong", "struggling")): add("blind", n, persona(name, rng), read=3, blind=1)
    return sorted(jobs, key=lambda j: j[0])

def two_tabs(root):
    """Two real Chrome tabs in real time: they share the record of hasty answers, and no wait runs out in the hidden one."""
    shot.ROOT = os.path.abspath(root); fails = []
    def ok(name, good, info=""):
        print("PASS" if good else "FAIL", "two tabs:", name, info, flush=True)
        if not driver.check(good, name): fails.append(f"two tabs: {name} {info}")
    seed = {"players": [{"id": "p1", "name": "Maya", "grade": 3, "coins": 0, "created": 1}], "settings": {"v": 3, "sound": False, "music": False, "roamLimit": 0, "quality": "low"}}
    with driver.Browser({"w": 1366, "h": 600, "seed": seed}) as b:
        to = lambda h: b.call("POST", "/window", {"handle": h})
        def ready():
            if not b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&SD.save.sync", 90): sys.exit("FAIL: the title did not come")
            b.ev("SD.save.player=SD.save.players[0];0")
        fast = "for(let i=0;i<%d;i++)SD.Q.record({skill:'m3_mult'},false,900);0"
        is_open = "!document.getElementById('qAnswers').classList.contains('wait')"
        ask = "(()=>{const t=window.T=(window.T||0)+1;window.R=null;SD.Q.round({count:1,nextLockMs:9000}).then(r=>{if(t===window.T)window.R=r})})();0"
        ready(); a = b.call("GET", "/window"); b.ev(fast % 2)
        c = b.call("POST", "/window/new", {"type": "tab"})["handle"]; to(c); b.call("POST", "/url", {"url": b.url}); ready()
        b.ev(fast % 1); ok("two hasty answers there and one here make this one wait", b.ev("SD.Q.rushWait()") == RATES["rush"]["wait"], str(b.ev("SD.Q.rushWait()")))
        to(a); ok("and the first tab too", b.ev("SD.Q.rushWait()") == RATES["rush"]["wait"])
        b.ev("location.reload();0"); time.sleep(1); ready(); ok("also after a reload", b.ev("SD.Q.rushWait()") == RATES["rush"]["wait"])
        b.ev(ask); time.sleep(1); to(c); time.sleep(6); hidden = b.ev("document.visibilityState") == "visible"; to(a)
        ok("the answers did not open while the tab was hidden", hidden and not b.ev(is_open))
        ok("they open after the rest of the wait", b.wait_for(is_open, 6))
        held, pick = "document.getElementById('qNext').getAttribute('aria-disabled')==='true'", "document.querySelector('#qAnswers .ans').click();0"
        b.ev(pick); time.sleep(.1)
        for _ in range(20):      # until an answer is wrong
            if b.ev(held): break
            b.wait_for("window.R", 10); b.ev(ask); b.wait_for(is_open, 10); b.ev(pick); time.sleep(.1)
        time.sleep(.5); s0 = b.ev("SD.Q.shownMs()"); to(c); time.sleep(6); to(a); gone = b.ev("SD.Q.shownMs()") - s0
        ok("the explanation kept its time", b.ev(held) and not b.ev("(document.getElementById('qNext').click(),!!window.R)"))
        ok("the clock of a round stood still", gone < 2000, f"{gone:.0f} ms")
        ok("Next works after the rest of it", b.wait_for("!(%s)" % held, 12) and b.wait_for("(document.getElementById('qNext').click(),!!window.R)", 5))
        fails += [f"two tabs: {x[:200]}" for x in b.errors() if "PAGE ERROR" in x or "console.error" in x]
    return fails

def main():
    clocks.pin()
    ap = argparse.ArgumentParser()
    ap.add_argument("--before"); ap.add_argument("--only", default="play,extra,bots,personas"); ap.add_argument("--games", default=",".join(GAMES))
    ap.add_argument("--root", default=shot.ROOT); ap.add_argument("--pace-json", help=argparse.SUPPRESS)
    a = ap.parse_args(); games = a.games.split(","); only = a.only.split(",")
    # the same scripted rounds for the old and the new code (no fed pickups: the old code cannot take them)
    PACE = [("typical", [1, 1, 0, 1]), ("all right", [1]), ("none right", [0])]
    rides = [(g, s) for g in games for s in (("bunny", "pine", "peak") if g == "sled" else (None,))]
    pace = [(g, {"grade": 3, "slope": s, "seq": seq, "chase": 1}) for _, seq in PACE for g, s in rides]
    if a.pace_json:
        got, bad = play(pace, a.root)
        with open(a.pace_json, "w") as fh: json.dump([got, bad], fh)
        return
    fails = []
    def check(ok, what):
        if not driver.check(ok, what): fails.append(what)

    old = None
    if a.before:
        tmp = tempfile.TemporaryDirectory(); src = os.path.join(tmp.name, "old"); os.mkdir(src)
        tar = subprocess.run(["git", "-C", a.root, "archive", a.before], capture_output=True, check=True).stdout
        subprocess.run(["tar", "-x", "-C", src], input=tar, check=True)
        old = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--root", src, "--games", a.games, "--pace-json", os.path.join(tmp.name, "old.json")])

    HALF = {g: (len(v) + 1) // 2 for g, v in ANSWERS.items()}
    jobs = []     # (kind, game, options)
    if "play" in only:
        for g in games:
            for gr in GRADES:
                base = {"grade": gr, "slope": SLOPE[gr], "think": 3, "read": 1}
                slow = {"think": 9, "read": 4}
                jobs += [("zero", g, dict(base | slow, seq=[0], feed=1, chase=2)), ("all", g, dict(base, seq=[1], feed=1)),
                         ("mix", g, dict(base | slow, seq=[1, 0], chase=2, gift=7)), ("quit", g, dict(base, seq=[1], feed=1, quitAt=HALF[g]))]
    if "extra" in only:
        jobs += [("off", g, {"grade": 3, "slope": "peak", "off": 1, "chase": 2}) for g in games]
        # the parts later packages will use: rushed taps (G-05) and a second try (G-19)
        if "sled" in games: jobs.append(("rushed", "sled", {"grade": 3, "seq": [1], "rushed": 1, "feed": 1, "think": 1, "read": 1}))
        if "bakery" in games:
            jobs += [("second try", "bakery", {"grade": 3, "seq": [0], "retry": 1, "think": 1, "read": 1}), ("third try", "bakery", {"grade": 3, "seq": [0], "retry": 2, "think": 1, "read": 1})]
        if "skating" in games: jobs.append(("farm", "skating", {"grade": 3, "farm": 300, "chase": 2}))
        if "fishing" in games: jobs.append(("tall banner", "fishing", {"grade": 3, "seq": [1, 1, 0, 1], "tall": 1}))     # a long question on a low screen
        if "studio" in games:
            s = {"grade": 3, "seq": [1, 0, 0], "think": 6, "read": 1, "compose": 62}
            jobs += [("jingle: half a tune", "studio", dict(s, compose=22)), ("jingle: nothing right", "studio", dict(s, seq=[0])), ("jingle: idea, then only listening", "studio", dict(s, note=0)),
                     ("jingle: nothing composed", "studio", dict(s, seq=[1], untouched=1, note=0)), ("jingle: first of the day", "studio", s), ("jingle: second of the day", "studio", dict(s, keepLog=1))]
    if "bots" in only:
        for g in games:
            for gr in GRADES:
                b = {"grade": gr, "slope": SLOPE[gr]}; fast = dict(b, fast=1, read=.1, roll=.5, compose=.6, note=0, ready=3)
                jobs += [("idle", g, dict(b, idle=240)), ("guess", g, dict(fast, seq=[1, 0, 0])), ("careful", g, dict(b, seq=[1, 1, 0, 1], chase=1)),
                         ("leave 1", g, dict(fast, seq=[1], quitAt=1, door=1)), ("leave all", g, dict(fast, seq=[1], quitAt=len(ANSWERS[g])))]
            if g in SPREE:
                for gr in GRADES:
                    for way, leave in WAYS + ([("fast", "tune"), ("sly", "tune"), ("mixed", "tune")] if g == "studio" else []):
                        o = {"grade": gr, "slope": SLOPE[gr], "fast": 1, "read": .1, "roll": .5, "compose": (60 if way == "mixed" else 46) if leave == "tune" else .6, "note": 3 if leave == "tune" else 0, "way": way, "spree": 320 if g == "bakery" else 220, "who": f"{g}{gr}{way}{leave}", "keepLog": 1}
                        if leave in ("end", "wrong", "reload"): o.update(leave=leave, n=len(ANSWERS[g]))
                        jobs.append((f"spree {way} {leave}", g, o))
    if "personas" in only: jobs += persona_jobs(games)
    n0 = len(jobs)
    # a fresh browser now and then (hundreds of rounds in one page fill its memory), two at a time. The personas stay
    # together: what the card remembers of a child goes from game to game
    plays, cuts = [(g, o) for _, g, o in jobs] + (pace if a.before else []), [0]
    first = next((i for i, j in enumerate(jobs) if "who" in j[2] and not j[0].startswith("spree")), len(jobs))
    while cuts[-1] < first: cuts.append(min(first, cuts[-1] + 80))
    if first < len(jobs): cuts.append(len(jobs))
    if len(plays) > cuts[-1]: cuts.append(len(plays))
    with concurrent.futures.ThreadPoolExecutor(1 if a.before else 2) as pool:
        parts = list(pool.map(lambda c: play(plays[c[0]:c[1]], a.root), zip(cuts, cuts[1:])))
    got, bad = [x for g, _ in parts for x in g], [x for _, b in parts for x in b]
    fails += bad
    if "bots" in only: fails += two_tabs(a.root)
    TABLE = ("zero", "all", "mix", "quit"); BOTS = ("idle", "guess", "careful", "leave 1", "leave all")
    row, bots, people, sprees = {}, {}, {}, {}
    for (kind, g, o), r in zip(jobs, got):
        if kind.startswith("spree"): sprees.setdefault((g, o["grade"]), []).append((kind[6:].strip(), r)); continue
        gr, slope, n, name = o["grade"], o.get("slope") or "bunny", len(ANSWERS[g]), f"{g}, grade {o['grade']}, {kind}"
        check(r["done"], f"{name}: did not finish {r['stuck']}")
        gift = o.get("gift", 0); paid = r["wallet"] - gift; res = r["res"] or {}; short = False
        if kind == "zero":
            want, short = rule(g, 0, n, r["counts"] if g == "studio" else {}, slope, tune=True)
            check(r["right"] == 0 and r["rec"] == n, f"{name}: bot got {r['right']} of {r['rec']}")
        elif kind == "all":
            want = MOST[g][slope] if g == "sled" else MOST[g]
            check(r["right"] == r["rec"] == n, f"{name}: bot got {r['right']} of {r['rec']}")
        elif o.get("quitAt"):
            want = RATES["first"] * r["right"]
            check(r["rec"] == o["quitAt"] and r["log"]["quit"] is True, f"{name}: left after {r['rec']}, log {r['log']}")
            check(r["confirmText"] == KEPT, f"{name}: Leave message was {r['confirmText']!r}")
        elif kind in ("off", "idle", "farm", "rushed"):
            want = RATES["first"] * r["right"] if kind == "idle" else 0       # an answer drifted into pays when it is right, nothing else does
            if kind in ("off", "farm"): check(r["rec"] == 0, f"{name}: {r['rec']} answers")
        elif kind in ("second try", "third try"):      # only the second try pays; a question with two answers has no third
            if kind == "second try": check(r["second"] == 5, f"{name}: {r['second']} second tries")
            want, short = rule(g, 0, n, r["counts"], slope, secs=r["log"]["secs"], second=r["second"])
        else:       # a round played to its end: the mix, the bots and the personas
            asked = min(5, n) if o.get("blind") else n
            # the log has whole seconds, the game counted exactly: half a second either way can round to another coin
            may = [rule(g, r["right"], asked, {} if o.get("blind") else r["counts"], "bunny" if o.get("blind") else slope, asked, r["log"]["secs"] + d, bool(o.get("blind")), tune=g == "studio" and not o.get("blind") and not any(x in kind for x in ("nothing composed", "second"))) for d in (0, -.5, .5)]
            want, short = next((x for x in may if x == (paid, bool({MESSAGE, MORE_MUSIC} & set(res.get("lines", []))))), may[0])
            check(r["rec"] == asked, f"{name}: {r['rec']} answers")
            check(res.get("stars") == stars_of(r["right"], asked, gr), f"{name}: stars {res.get('stars')}")
            if kind == "mix": check(0 < r["right"] < n, f"{name}: bot got {r['right']}")
        check(paid == want, f"{name}: paid {paid}, table says {want} (right {r['right']}, {r['log']['secs']} s, {r['counts']})")
        if kind == "all": check((res.get("stars"), res.get("max")) == ((3, 3) if gr <= 2 else (5, 5)), f"{name}: stars {res.get('stars')}")
        # for every round: right answers pay at once, wrong ones never; what the child is shown is what the wallet got
        if kind != "rushed":
            pays = [v - (gift if i == 0 else 0) if gift and v > RATES["first"] else v for i, (_, v) in enumerate(r["log2"])]
            due = [(RATES["first"] if ok else 0) for ok, _ in r["log2"]]
            if "try" not in kind: check(pays == due, f"{name}: answers paid {pays}, not {due}")
        check(not r["lies"], f"{name}: the screen said {r['lies']}, which was not paid")
        if res:
            check(res["coins"] == paid, f"{name}: results card said {res['coins']}, wallet got {paid}")
            check(bool({MESSAGE, MORE_MUSIC} & set(res["lines"])) == short, f"{name}: the line about the full bonus is {'missing' if short else 'wrong'}")
        check(r["log"]["coins"] in (paid, None), f"{name}: session log says {r['log']['coins']}, paid {paid}")
        if kind in TABLE:
            row.setdefault(g, {}).setdefault(kind, []).append(paid)
            if kind == "all": row[g].setdefault("stars", []).append(f"{res.get('stars')}/{res.get('max')}")
        elif kind in BOTS: bots[(g, gr, kind)] = r
        elif kind.split(",")[0] in ("strong", "typical", "struggling", "quick rights", "bell after two", "untimed", "read-aloud", "blind"): people.setdefault(kind, {}).setdefault(g, []).append((paid, r, short))
        else: row.setdefault(kind, {})[g] = (paid, r)
    if any(g in row for g in games): print("\ncoins paid (grade 1 / 3 / 5), stars for all right\ngame       none right  all right    mix          left halfway  stars")
    for g in games:
        if g in row:
            c = lambda k: " / ".join(map(str, row[g].get(k, [])))
            print(f"{g:10} {c('zero'):11} {c('all'):12} {c('mix'):12} {c('quit'):13} {' '.join(row[g].get('stars', []))}")
    for k, v in row.items():
        if k not in games: print(f"{k}: " + ", ".join(f"{g} {p}" for g, (p, _) in v.items()) + (f"  (300 s on the ice, {v['skating'][1]['counts'].get('star')} stars)" if k == "farm" else ""))

    # One round is luck, so what follows are averages over all rounds of that length: every row of right and wrong
    # answers, weighted by its chance.
    def average(g, slope, p, r, base_k, pickups, tune, wait=0, read=0.0):
        """(coins, seconds) of a round like r, for a child who is right with chance p."""
        n, coins, secs = len(ANSWERS[g]), 0, 0
        wrong = max(RATES["wrongSecs"], read) - 1.1 if g in CARD else 0      # a right answer moves on after 1.1 s
        for seq in itertools.product((0, 1), repeat=n):
            k = sum(seq); w = p ** k * (1 - p) ** (n - k)
            t = max(wait, r["secs"] + (base_k - k) * wrong + (bonus_secs(k, n) - bonus_secs(base_k, n) if g == "snowball" else 0))   # right answers make that game longer
            if g == "cocoa": pickups = {"vip": seq[2] + seq[5], "perfect": k == n}     # a VIP counts when served right; they come 2nd-4th and 6th-7th
            coins += w * rule(g, k, n, pickups, slope, secs=t, tune=tune)[0]; secs += w * t
        return coins, secs

    if bots:
        print("\ncoins a minute, with 4 s for the results card and the walk back in at the door (grade 1 / 3 / 5). Guessing as a share of careful play:"
              "\ngame              idle       careful 75%        best guessing       reload every round  two tabs, at most   half careful        the best way to guess (answers that had to wait)")
        for g in games:
            for tune in ((False, True) if g == "studio" else (False,)):       # like with like: both without the day's jingle, then both with it
                out = {k: [] for k in ("idle", "careful", "best", "reload", "tabs", "mixed", "way")}
                for gr in GRADES:
                    n, slope = len(ANSWERS[g]), SLOPE[gr]
                    b = {k: bots[(g, gr, k)] for k in BOTS}
                    p = LUCK[gr][g not in CARD]
                    door = b["leave 1"]["door"]; check(2 < door < 15, f"{g}, grade {gr}: the way back in took {door:.1f} s")
                    rate = lambda x, less=0: x[0] / (x[1] + 4 + door - less) * 60
                    calm = rate(average(g, slope, .75, b["careful"], b["careful"]["right"], b["careful"]["counts"], tune=tune, read=4))
                    # In two tabs only what runs on in a hidden page can overlap: the fades, 1.7 s a round. To use them the
                    # guesser has to change tabs twice (half a second each), so 0.7 s a round is the most there is to win.
                    ways, tabs = {}, {}
                    if g in SPREE:      # really played; the luck of the draw is taken out by paying each answer its average
                        for w, r in sprees[(g, gr)]:
                            # a lucky row of right answers is also quicker: the time, too, as with average luck
                            time = r["time"] + (r["right"] - r["exp"]) * (RATES["wrongSecs"] - 1.1 if g in CARD else 2)
                            c = r["coins"] + RATES["first"] * (r["exp"] - r["right"])
                            if w.split()[-1] not in ("end", "wrong", "reload") and "mixed" not in w:      # rounds played to their end: their bonuses, too, at their average
                                counts = {"work": RATES["games"][g]["work"]} if "tune" in w else b["guess"]["counts"]
                                c = r["rounds"] * average(g, slope, p, {"secs": time / r["rounds"] - 5}, p * n, counts, tune=tune)[0]
                            elif tune and "tune" in w: c += (r["rounds"] - 1) * RATES["games"][g]["daily"]["jingle"]["pay"]      # as if every round were the day's first
                            all_secs, name = time + door * r["rounds"], f"{w} ({r['locks']} of {r['asked']})"
                            ways[name] = c / all_secs * 60; tabs[name] = c / (all_secs - 0.7 * r["rounds"]) * 60
                    else:               # worked out from single rounds as if nothing ever made the guesser wait: a reload changes nothing
                        quick = average(g, slope, p, b["guess"], b["guess"]["right"], b["guess"]["counts"], tune=False)
                        one, last = b["leave 1"]["all"], b["leave all"]["all"]
                        for less, to in ((0, ways), (0.7, tabs)):
                            to["stay"] = rate(quick, less)
                            for m in range(1, n + 1): to[f"leave after {m}"] = 2 * p * m / (door + one + (last - one) * (m - 1) / (n - 1) - less) * 60
                    if os.environ.get("SHOW"): print(g, gr, tune, round(calm, 2), sorted(((round(v, 2), k) for k, v in ways.items()), reverse=True))
                    top = lambda d, f: max((v, k) for k, v in d.items() if f(k))
                    guess = lambda k: "mixed" not in k
                    best, way = top(ways, guess); two = top(tabs, guess)[0]
                    again = top(ways, lambda k: "reload" in k)[0] if g in SPREE else best
                    mixed = top(ways, lambda k: "mixed" in k)[0] if g in SPREE else float("nan")
                    for k, v in zip(out, (b["idle"]["wallet"], calm, best / calm, again / calm, two / calm, mixed / calm, way)): out[k].append(v)
                    for v, how in ((best, way), (two, "in two tabs")): check(v <= GUESS_MOST * calm, f"{g}, grade {gr}{', with the jingle' if tune else ''}: guessing ({how}) earns {v:.2f} a minute, careful play {calm:.2f}: {v / calm:.2f} of it, at most {GUESS_MOST}")
                f = lambda v, d=2: " / ".join("-" if x != x else f"{x:.{d}f}" for x in v)
                print(f"{g + (' + jingle' if tune else ''):17} {' / '.join(map(str, out['idle'])):10} {f(out['careful'], 1):18} {f(out['best']):19} {f(out['reload']):19} {f(out['tabs']):19} {f(out['mixed']):19} {' / '.join(out['way'])}")
        print("chance of a right guess: " + ", ".join(f"grade {gr} {v[True]:.0%} in the game's world, {v[False]:.0%} on the card" for gr, v in LUCK.items()))

    if people:
        print("\npersona                    rounds  right     coins a round  smaller bonus (always explained)  had to wait")
        for k, v in people.items():
            rs = [x for xs in v.values() for x in xs]
            print(f"{k:26} {len(rs):4}  {sum(r['right'] for _, r, _ in rs):3} of {sum(r['rec'] for _, r, _ in rs):3}  {statistics.mean(c for c, _, _ in rs):8.1f}       {sum(s for _, _, s in rs)}                                {sum(r['locks'] for _, r, _ in rs)}")
            if k.split(',')[0] in ("strong", "struggling", "typical", "untimed", "read-aloud", "quick rights"): check(not sum(r['locks'] for _, r, _ in rs), f"{k}: an honest child was made to wait")
        if len(games) == 9:
            # a session: games in turn by chance, 3 minutes in town between two of them, 12 s for the card and the door;
            # and two Santa visits (5, and 20 for a right answer) and a flurry (7)
            rng, total = random.Random(7), {}
            for name, p in (("strong", .95), ("typical", .75), ("struggling", .45)):
                def one(g):
                    r = people[name][g][0][1]; n = len(ANSWERS[g]); gr = GRADES[(games.index(g) + list(READ).index(name)) % 3]
                    seq = [rng.random() < p for _ in range(n)]; k = sum(seq); base = r["right"]
                    t = r["secs"] + (base - k) * (max(RATES["wrongSecs"], READ[name]) - 1.1 if g in CARD else 0) + (bonus_secs(k, n) - bonus_secs(base, n) if g == "snowball" else 0)
                    got = {"vip": seq[2] + seq[5], "perfect": k == n} if g == "cocoa" else r["counts"]
                    return rule(g, k, n, got, SLOPE[gr], secs=t)[0], t, rule(g, k, n, got, SLOPE[gr], secs=t, tune=g == "studio")[0]
                for mins in (15, 20):
                    sums = []
                    for _ in range(20000):
                        t = coins = 0; tuned = False
                        while True:
                            g = rng.choice(games); c, secs, first = one(g); t += 180 + secs + 12
                            if t > mins * 60: break
                            if g == "studio" and not tuned: c = first; tuned = True
                            coins += c
                        sums.append(coins)
                    total[(name, mins)] = statistics.mean(sums) + 2 * (5 + 20 * p) + 7
            print("a session of 15 / 20 minutes, with Santa and a flurry: " + ", ".join(f"{n} {total[(n, 15)]:.0f} / {total[(n, 20)]:.0f}" for n in ("strong", "typical", "struggling")) + "; struggling as a share of typical " + " / ".join(f"{total[('struggling', m)] / total[('typical', m)]:.1%}" for m in (15, 20)))
            for mins, aim in ((15, 78), (20, 90)):
                check(abs(total[("typical", mins)] - aim) <= 5, f"a typical child earns {total[('typical', mins)]:.0f} in {mins} minutes, not {aim} (5 more or less)")
                check(total[("struggling", mins)] >= STRUGGLING_LEAST * total[("typical", mins)], f"a struggling child earns {total[('struggling', mins)] / total[('typical', mins)]:.0%} of a typical one in {mins} minutes, not {STRUGGLING_LEAST:.0%}")

    if old:
        if old.wait() != 0: fails.append("the old version did not run")
        with open(os.path.join(tmp.name, "old.json")) as fh: was, bad = json.load(fh)
        fails += ["old: " + b for b in bad]
        new = got[n0:]
        def table(i): return list(zip(rides, was[i * len(rides):], new[i * len(rides):]))
        print(f"\nsame bot, {a.before} against now, grade 3 (coins a round; coins a minute with 4 s for the results card)")
        print("game            typical        a minute       all right      none right     seconds")
        pm = lambda r: r["wallet"] / ((r["secs"] + 4) / 60)
        T, A, N = table(0), table(1), table(2); rate = {0: [], 1: []}
        for i, ((g, s), w, n) in enumerate(T):
            rate[0].append(pm(w)); rate[1].append(pm(n))
            f = lambda x, y: f"{x:>4} -> {y:<4}"
            print(f"{(g + ' ' + (s or '')):15} {f(w['wallet'], n['wallet'])}   {pm(w):5.1f} -> {pm(n):<5.1f} {f(A[i][1]['wallet'], A[i][2]['wallet'])}   {f(N[i][1]['wallet'], N[i][2]['wallet'])}   {w['secs']} -> {n['secs']}")
            check(w["done"] and n["done"], f"pace: {g} did not finish")
        sp = [max(x) / max(.01, min(x)) for x in (rate[0], rate[1])]
        print(f"best / worst paid per minute, typical child: {sp[0]:.1f}x -> {sp[1]:.1f}x")
        check(len(games) < 9 or sp[1] <= 2.3, f"spread is {sp[1]:.2f}x, wanted about 2x")
        tmp.cleanup()

    print("\n" + ("PASS" if not fails else "FAIL"))
    fails = list(dict.fromkeys(fails))
    for f in fails[:40]: print("  -", f)
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    driver.main(main)
