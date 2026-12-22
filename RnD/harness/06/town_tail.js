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
