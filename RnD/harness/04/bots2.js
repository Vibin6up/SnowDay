(function(){
 const key=(k,t)=>window.dispatchEvent(new KeyboardEvent(t,{key:k,code:k===' '?'Space':'Key'+k.toUpperCase()}));
 const ammo=()=>document.querySelectorAll('#gameChips .sb-ammo i.on,#gameChips .sb-ammo i.mega').length;
 const W3=new THREE.Vector3(),scr={};
 HX.snow=function(kind){return function(){let duck=false,cd=0,seen=0;return function(t,dt){
   if(kind==='idle')return; cd-=dt; if(!document.querySelector('#gameChips .sb-ammo'))return;
   const a=ammo(); if(a===0&&!duck){duck=true;key('s','keydown');} else if(duck&&a>=(kind==='weak'?3:6)){duck=false;key('s','keyup');}
   if(duck||cd>0)return;
   if(kind==='mash'){key(' ','keydown');key(' ','keyup');cd=0.25;return;}
   const up=[];SD.E.world.children.forEach(o=>{if(o.visible&&o.position.z<-4.4&&o.position.z>-5.4&&o.position.y>-0.3&&o.position.y<1&&Math.abs(o.position.x)<3.6)up.push(o);});
   if(!up.length)return; if(kind==='space'){if(true){key(' ','keydown');key(' ','keyup');cd=0.55;}return;}
   const o=up[Math.floor(Math.random()*up.length)]; SD.E.toScreen(W3.set(o.position.x,o.position.y+1.9,o.position.z),scr);
   const e=kind==='avg'?0.05:kind==='strong'?0.02:0.14; const x=scr.x+(Math.random()*2-1)*e*innerHeight*1.4,y=scr.y+(Math.random()*2-1)*e*innerHeight; const kk=SD.save.player;
   SD_SNOW_TEST.api.throwAt(x,y); cd=kind==='strong'?0.6+Math.random()*0.3:kind==='avg'?1.1+Math.random()*0.8:2+Math.random()*1.5; };};};
 HX.snowRun=async function(kind,correct,n){const r0=SD.Q.round;SD.Q.round=async(o)=>({correct:Math.min(correct,o.count),total:o.count,results:[]});const out=[];for(let i=0;i<n;i++){window.SD_SNOW_TEST={};const r=await HX.play('snowball',HX.snow(kind),{max:500});const S=SD_SNOW_TEST.state;if(r.timeout||!S)continue;out.push({c:r.coins,t:r.t,h:S.hits,b:S.bonusPts,tg:S.targetsHit,tk:S.taken,bl:S.blocked,st:r.stars,to:r.timeout});}SD.Q.round=r0;const f=k=>+(out.reduce((s,x)=>s+(+x[k]||0),0)/out.length).toFixed(1);const o={kind,n:out.length,correct};['c','t','h','b','tg','tk','bl','st'].forEach(k=>o[k]=f(k));o.cpmQ=+(o.c/(o.t+70)*60).toFixed(1);return JSON.stringify(o);};
 HX.skate=function(sk){return function(){let dec=0,qq=null,ready=0;return function(t,dt){dec-=dt;const a=window.SD_SKATE_TEST&&SD_SKATE_TEST.api;if(!a)return;if(HX.q&&HX.q!==qq){qq=HX.q;ready=t+sk.read;qq._r=Math.random()<sk.acc;}
   if(!HX.q)return; const s=a.stars(); if(sk.farm||(sk.greed&&t<ready)){ if(dec>0)return;dec=0.1; const k=SD.App.kid.root.position;let b=null,bd=1e9;s.forEach(p=>{const d=Math.hypot(p.x-k.x,p.z-k.z);if(d<bd){bd=d;b=p;}}); if(b)a.skateTo(b.x,b.z);return;}
   if(t>=ready)a.hitGate(qq._r);};};};
 HX.skateRun=async function(sk,n,max){const out=[];for(let i=0;i<n;i++){window.SD_SKATE_TEST={};out.push(await HX.play('skating',HX.skate(sk),{max:max||400}));}const o=n===1?out[0]:HX.sum(out);return JSON.stringify(o)+(SD_SKATE_TEST.state?JSON.stringify(SD_SKATE_TEST.state):'');};
 return 1;
})()
