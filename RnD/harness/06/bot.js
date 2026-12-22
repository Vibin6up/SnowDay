(function(){
const PRO={weak:{p:.5,th:14,chase:0,ramps:0,slow:2.2,jit:3,deco:15,compose:60,roll:10,balls:3,read:5,res:4},
 avg:{p:.75,th:9,chase:.5,ramps:0,slow:1.4,jit:2,deco:15,compose:60,roll:9,balls:3,read:4,res:4},
 strong:{p:.95,th:5.5,chase:1,ramps:1,slow:1,jit:1,deco:15,compose:60,roll:7,balls:3,read:3,res:3},
 farmer:{p:.33,th:1,chase:1,ramps:1,slow:1,jit:1,deco:.5,compose:.6,roll:5,balls:2,read:.6,res:1},
 idle:{p:.33,th:1e9,noAns:1,chase:1,ramps:1,slow:1,jit:1,deco:.5,compose:.6,roll:5,balls:2,read:.6,res:1},
 rusher:{p:.95,th:4,chase:1,ramps:1,slow:1,jit:1,deco:.5,compose:.6,roll:5,balls:3,read:1,res:1}};
let P=PRO.avg,log=[],qNew=null,qAt=0,right=true,lastRec=-9,recN=0,recR=0,cardQ=null,done=new WeakSet(),t0=0,seen={};
window.__log=log;
const now=()=>__vt(),vis=(id)=>{const e=document.getElementById(id);return e&&!e.hidden};
const H={sled:'SD_SLED_TEST',delivery:'SD_DELIVERY_TEST',skating:'SD_SKATE_TEST',snowball:'SD_SNOW_TEST',cocoa:'SD_COCOA_TEST',bakery:'SD_BAKERY_TEST',studio:'SD_STUDIO_TEST',fishing:'SD_FISH_TEST',snowman:'SD_SNOWMAN_TEST'};
window.__hook=function(){
 const oa=SD.save.addCoins;SD.save.addCoins=function(n){const st=new Error().stack;const g=SD.Games.current();
  let src=g||(/collectGift/.test(st)?'santa':/updateSquall/.test(st)?(n===20?'goldflake_squall':'squall_warm'):/flakeFound/.test(st)?'daily_flake':/finish/.test(st)?'finish':'other');
  let kind=/Games\.finish|finish \(/.test(st)&&!/ctx\.coins|coins \(/.test(st)?'end':now()-lastRec<.06?'answer':'live';
  if(g==='fishing'&&window.SD_FISH_TEST&&SD_FISH_TEST.state&&SD_FISH_TEST.state.phase==='goldreel')kind='bonusfish';
  log.push([+now().toFixed(1),src,kind,n]);return oa.apply(this,arguments)};
 const on=SD.Q.next;SD.Q.next=function(){const q=on.apply(this,arguments);qNew=q;qAt=now();right=Math.random()<P.p;setH(q);return q};
 const or=SD.Q.record;SD.Q.record=function(q,ok){lastRec=now();recN++;if(ok)recR++;return or.apply(this,arguments)};
 SD.E.renderer.render=function(){};
};
function setH(){const s=right?'right':'wrong';[H.sled,H.delivery].forEach(k=>{if(window[k])window[k].steer=s});if(window[H.skating])SD_SKATE_TEST.steer=null;if(window[H.cocoa])SD_COCOA_TEST.auto=right?true:'wrong';}
function setup(id,tier){Object.values(H).forEach(k=>{window[k]=undefined});
 const h={};if(id==='sled')h.tier=tier||'bunny';if(id==='snowball'){h.auto=true;h.slow=P.slow;h.jit=P.jit}
 if(id==='cocoa'){h.auto=true;h.th=P.th}if(id==='bakery'){h.auto=true;h.deco=P.deco}if(id==='studio'){h.auto=true;h.compose=P.compose}
 window[H[id]]=h;seen={};}
let nextRoll=0,decoT=0;
function chaser(o){if(!o||o.phase!=='run')return;let best=null;
 if(o.rs==='gates'||o.rs==='deliver')return;
 o.fl.forEach(f=>{if(!f.on){f._c=undefined;return}if(f._c===undefined)f._c=Math.random()<P.chase;if(!f._c||f.z>o.SZ-.5||f.z<o.SZ-45)return;if(o.rs==='ask'&&f.z<o.SZ-20)return;if(!best||f.z>best.z)best=f});
 if(P.ramps)o.obs.forEach(b=>{if(b.on&&b.kind==='ramp'&&!b.hit&&b.z<o.SZ-.5&&b.z>o.SZ-40&&(!best||b.z>best.z-6))best=b});
 if(best)o.tx=best.x;}
window.__tick=function(){
 if(!window.__botOn)return;const t=now();
 if(SD.Whiteboard&&SD.Whiteboard.isOpen&&SD.Whiteboard.isOpen()){if(!seen.wb)seen.wb=t;else if(t-seen.wb>P.read){window.__wbN=(window.__wbN||0)+1;SD.Whiteboard.close();seen.wb=0}}else seen.wb=0;
 // question card
 const c=document.getElementById('qCard');
 if(c&&c.classList.contains('open')&&qNew&&qNew.answers&&qNew.answers[0].el){
  const nb=document.getElementById('qNext');
  if(!done.has(qNew)){if(t-qAt>P.th){const a=qNew.answers.filter(x=>!!x.correct===right)[0]||qNew.answers[0];done.add(qNew);cardQ=t;a.el.click()}}
  else if(!nb.hidden&&t-cardQ>P.read)nb.click();}
 if(vis('results')&&document.getElementById('resGo')){if(!seen.res)seen.res=t;else if(t-seen.res>P.res){document.getElementById('resGo').click();seen.res=0}}else seen.res=0;
 const g=SD.Games.current();if(!g)return;
 if(g==='sled')chaser(window.__sled);if(g==='delivery')chaser(window.__del);
 if(g==='skating'&&SD_SKATE_TEST.api){const h=SD_SKATE_TEST;if(!P.noAns&&t-qAt>P.th)h.steer=right?'right':'wrong';else{h.steer=null;const s=h.api.stars();if(s.length&&P.chase&&(!seen.st||t-seen.st>(P.chase<1?4:P.noAns?.3:1.2))){seen.st=t;h.api.skateTo(s[0].x,s[0].z)}}}
 if(g==='fishing'){const h=SD_FISH_TEST,ph=h.state&&h.state.phase;if(ph==='choose'&&t-qAt>P.th)h.pick(right);if(ph==='bite'){if(!seen.b)seen.b=t;else if(t-seen.b>.6){h.reel();seen.b=0}}else seen.b=0;
  if(ph==='gold'){if(!seen.g){seen.g=t}else if(t-seen.g>1.2){h.pick('gold')}}else seen.g=0;}
 if(g==='snowman'){const h=SD_SNOWMAN_TEST;if(h.phase==='roll'){if(!nextRoll)nextRoll=t+P.roll;if(t>nextRoll){if(h.nballs()>=P.balls){h.endRoll();nextRoll=0}else if(h.stack([.95,.8,.65,.6,.56][h.nballs()]))nextRoll=t+P.roll}}
  else nextRoll=0;
  if(h.phase==='decorate'){if(!decoT){decoT=t+2;seen.i=0}else if(t>decoT){decoT=t+(P.deco<1?.8:3);const left=+document.querySelector('.sm-picks .n').textContent;
    const B=[...document.querySelectorAll('.sm-opt')],req=h.req();let b=null;
    for(const r of req){if(!B.some(x=>x.classList.contains('on')&&x.dataset.k===r.k)){b=B.find(x=>x.dataset.k===r.k&&(r.s==='*'||x.dataset.s===r.s));if(b)break}}
    if(!b)b=B.find(x=>!B.some(y=>y.classList.contains('on')&&y.dataset.k===x.dataset.k));
    if(left>0&&b)b.click();else{const a=[...document.querySelectorAll('#actions button')].find(x=>/photo/i.test(x.textContent));if(a)a.click();decoT=t+5}}}else decoT=0;
  const pb=document.querySelector('.sm-photo button');if(pb&&!seen.ph){seen.ph=1;setTimeout(()=>pb.click(),P.res*1000)}}
};
window.__runGames=async function(id,prof,n,tier,maxT){maxT=maxT||900;P=PRO[prof];const out=[];
 for(let i=0;i<n;i++){setup(id,tier);const i0=log.length,r0=recR,n0=recN,t0=now();
  let done0=false;SD.Games.start(id,SD.App.kid,()=>{done0=true});
  await new Promise(r=>{const iv=setInterval(()=>{if(done0||now()-t0>maxT){clearInterval(iv);r()}},100)});
  if(!done0){try{SD.Games.quit()}catch(e){}}
  const L=log.slice(i0),s={};L.forEach(x=>{s[x[2]]=(s[x[2]]||0)+x[3]});
  const ps=SD.save.player.pendingSync.slice(-1)[0];
  out.push({x:window[H[id]]&&window[H[id]].state&&(({flakes,tricks,round,hits,parcels,targetsHit})=>({flakes,tricks,round,hits,parcels,targetsHit}))(window[H[id]].state),ok:done0,t:+(now()-t0).toFixed(1),coins:L.reduce((a,x)=>a+x[3],0),s,right:recR-r0,n:recN-n0,stars:ps&&ps.stars});}
 return out;};
window.__setP=(k)=>{P=PRO[k]};
window.__hookSetup=setup;
window.__post=(name,o)=>fetch('/__result?'+name,{method:'POST',body:JSON.stringify(o)});
})();
(function(){
let mode=null,last={},mv=0,runTok=0;
const old=window.__tick,now=()=>__vt();
window.__visits=[];
window.__tick=function(){
 old();
 if(!mode)return;const t=now();
 if(SD.save.player.pendingRemediation)SD.save.player.pendingRemediation=null;
 const m=SD.App.mode;
 if(mode.exploit&&m==='hub'&&SD.App.roamState().sec>mode.exploit&&!last.q){last.q=1;__hookSetup('sled');SD.App.startGame('sled');mode.nq=(mode.nq||0)+1;last.qt=t;return}
 if(last.q&&m==='game'&&t-last.qt>1.5&&SD.Games.current()){SD.Games.quit();return}
 if(m==='hub')last.q=(last.q&&t-last.qt<4)?1:0;
 const rm=document.getElementById('roamModal');
 if(rm&&!rm.hidden){if(!last.rm)last.rm=t;else if(t-last.rm>4){last.rm=0;const B=[...rm.querySelectorAll('.roam-game-btn')],names=B.map(b=>b.querySelector('.rg-name').textContent),i=Math.floor(Math.random()*B.length),g=SD.Games.list().find(x=>x.name===names[i]);__hookSetup(g.id,'bunny');mode.games=(mode.games||0)+1;B[i].click()}return}
 if(m!=='hub'||!SD.Town.test.st)return;const s=SD.Town.test.st();if(!s)return;
 mode.hubT=(mode.hubT||0)+__STEP/1000;
 const no=document.getElementById('tcNo'),tc=document.getElementById('townCard');if(tc&&!tc.hidden&&no)no.click();
 if(t-mv<1)return;mv=t;let g=null;const p=s.kid.root.position,near=(a)=>a.sort((u,v)=>Math.hypot(u[0]-p.x,u[1]-p.z)-Math.hypot(v[0]-p.x,v[1]-p.z))[0];
 if(mode.chase){const c=s.gifts.map(x=>[x.x,x.z]);if(s.squall)s.squall.flakes.forEach(f=>{if(!f.collected)c.push([f.x,f.z])});
  if(!c.length&&s.squall&&!s.squall.warmed)c.push([SD.Town.PLACES.home.ent[0],SD.Town.PLACES.home.ent[1]]);
  if(!c.length)s.secrets.forEach(o=>{if(!o.found&&o.obj)c.push(o.sec.pos.slice())});if(c.length)g=near(c)}
 if(!g){if(!last.w||t-last.wt>12){last.w=[p.x+(Math.random()-.5)*50,p.z+(Math.random()-.5)*50];last.wt=t;g=last.w}}
 if(g){const k=g[0].toFixed(1)+','+g[1].toFixed(1);if(k!==last.k||t-last.kt>6){last.k=k;last.kt=t;SD.Town.test.tap(g[0],g[1])}}
};
window.__runTown=async function(o,min){mode=o;last={};const i0=__log.length,t0=now(),n=++runTok;__setP(o.prof||'avg');window.__botOn=true;SD.App.resetRoam();
 await new Promise(r=>{const iv=setInterval(()=>{if(now()-t0>min*60){clearInterval(iv);r()}},500)});
 mode=null;const L=__log.slice(i0),s={};L.forEach(x=>{const k=x[1]+(SD.Games.get(x[1])?':'+(x[2]):'');s[k]=s[k]||[0,0];s[k][0]++;s[k][1]+=x[3]});
 return {min,coins:L.reduce((a,x)=>a+x[3],0),s,games:o.games,quits:o.nq,hubMin:+((o.hubT||0)/60).toFixed(1),first:L.slice(0,8)}};
})();
