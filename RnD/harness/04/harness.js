(function(){
 const Hx = window.HX = {}; const sleep0=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>r();c.port2.postMessage(0);});
 let q=[]; let fake=null; const realRAF=window.requestAnimationFrame.bind(window);
 const realRender=SD.E.renderer.render.bind(SD.E.renderer);
 Hx.fast=function(on){ if(on){ setTimeout(()=>{},0); window.requestAnimationFrame=(cb)=>{q.push(cb);return q.length;}; SD.E.renderer.render=()=>{}; } else { window.requestAnimationFrame=realRAF; SD.E.renderer.render=realRender; const l=q;q=[];l.forEach(f=>realRAF(f)); } };
 Hx.step=async function(ms){ if(fake==null) fake=performance.now(); fake+=ms; const l=q; q=[]; for(const f of l) f(fake); };
 const next0=SD.Q.next, rec0=SD.Q.record; Hx.q=null;
 SD.Q.next=function(o){const r=next0.call(SD.Q,o);Hx.q=r;Hx.asks=(Hx.asks||0)+1;return r;};
 SD.Q.record=function(a,b,c,d){Hx.q=null;Hx.recs=(Hx.recs||0)+1;return rec0.call(SD.Q,a,b,c,d);};
 const fin0=SD.UI.showResults; Hx.res=null;
 SD.UI.showResults=function(r){Hx.res=r;return Promise.resolve();};
 Hx.play=async function(id,bot,o){ o=o||{}; const p=SD.save.player; const c0=p.coins; Hx.res=null;Hx.q=null;Hx.asks=0;Hx.recs=0; let t=0,done=false; let stats=null;
   const f0=SD.Games.finish; 
   const st0=SD.Games.start; SD.Games.start=function(a,k,oe){SD.Games.start=st0; return st0.call(SD.Games,a,k,function(r){done=true;stats=r;return oe&&oe(r);});}; SD.App.startGame(id); let gg=0; while(!SD.Games.running()&&gg++<900){await Hx.step(33.33);await sleep0();if(gg%10===0)await new Promise(r=>setTimeout(r,5));} const B=bot(); const max=o.max||400;
   while(!done&&t<max){ if(!SD.E.paused||true){} await Hx.step(33.33); t+=0.03333; B(t,0.03333); for(let i=0;i<(o.slow||1);i++) await sleep0(); }
   const r={spawned:Hx.spawned||0,t:+t.toFixed(1),coins:p.coins-c0,asks:Hx.asks,recs:Hx.recs,title:Hx.res&&Hx.res.title,lines:Hx.res&&Hx.res.lines.join(' | '),stars:Hx.res&&Hx.res.stars}; if(!done){r.timeout=true;r.pausedAt=SD.E.paused;r.qlen=q.length;r.dlg=[...document.querySelectorAll("[role=dialog],.modal,.panel,.overlay")].filter(e=>e.offsetParent!==null||(!e.hidden&&getComputedStyle(e).display!=="none"&&e.getBoundingClientRect().width>50)).map(e=>e.id||e.className).slice(0,6);r.mode=SD.App.mode;SD.Games.quit();} for(let i=0;i<40;i++){await Hx.step(33.33);await sleep0();} let hg=0; while(SD.App.mode!=='hub'&&hg++<400){await Hx.step(33.33);await new Promise(r=>setTimeout(r,5));} for(let i=0;i<120;i++){await Hx.step(33.33);await new Promise(r=>setTimeout(r,15));} return r; };
 const m=new THREE.Matrix4(),v=new THREE.Vector3();
 Hx.inst=function(n,pred){let r=null;SD.E.world.traverse(o=>{if(o.isInstancedMesh&&o.instanceMatrix.count===n&&(!pred||pred(o))&&!r)r=o;});return r;};
 Hx.pts=function(im){const out=[];if(!im)return out;for(let i=0;i<im.instanceMatrix.count;i++){im.getMatrixAt(i,m);const e=m.elements;if(e[13]<-900)continue;if(Math.abs(e[0])+Math.abs(e[2])+Math.abs(e[5])<0.05)continue;out.push([e[12],e[13],e[14]]);}return out;};
 // drag steering: command absolute tx
 Hx.steerer=function(xmax){let tx=0;return{get:()=>tx,set:(x)=>{x=Math.max(-xmax,Math.min(xmax,x));const P=SD.E.pointerHandler;if(!P)return;P({type:'down',x:500,y:300,hit:()=>null,ground:()=>null});const d=(x-tx)*0.55*innerWidth/(2*xmax);P({type:'move',x:500+d,y:300,hit:()=>null,ground:()=>null});tx=x;}};};
 // runner bot for sled + delivery
 Hx.runner=function(skill,game){return function(){ const S=Hx.steerer(game==='sled'?10.6:9.0),SZ=4; let dec=0,tgt=0,im=null,plan=null,qq=null,flk=0; const kid=SD.App.kid;
   return function(t,dt){ if(!kid.root.parent)return; const x=kid.root.parent.position?kid.root.parent.position.x:0; dec-=dt; if(!im){im=Hx.inst(game==='sled'?34:8);Hx.spawned=0;S.pv={};} if(im){for(let i=0;i<im.instanceMatrix.count;i++){im.getMatrixAt(i,m);const e=m.elements;const on=e[13]>-900&&(Math.abs(e[0])+Math.abs(e[2]))>0.05;const pz=S.pv[i];if(on&&(pz==null||e[14]<pz-5))Hx.spawned++;S.pv[i]=on?e[14]:null;}}
     if(Hx.q&&Hx.q!==qq){qq=Hx.q;const n=Math.min(4,qq.answers.length);let ri=qq.answers.findIndex(a=>a.correct);let lane=Math.random()<skill.acc?ri:(ri+1+Math.floor(Math.random()*(n-1)))%n;const sp=game==='sled'?(n>=4?6.55:n===3?8.6:10.4):(n>=4?5.2:n===3?7.4:9.6);plan=(lane-(n-1)/2)*sp;flk=t+(skill.read||4);}
     if(!Hx.q){plan=null;}
     if(plan!=null&&(skill.greed<0.9||t>flk)){ const d=plan-x; S.set(x+Math.max(-3,Math.min(3,d))); if(Math.abs(d)<3)S.set(plan); return; }
     if(dec>0)return; dec=skill.dec;
     if(Math.random()>skill.greed){ if(Math.random()<0.3) S.set((Math.random()*2-1)*7); return; }
     let best=null,bz=-1e9; for(const p of Hx.pts(im)){ if(p[2]>SZ-1.5||p[2]<SZ-skill.look)continue; if(Math.abs(p[0]-x)>11*((SZ-p[2])/22)+1.2)continue; if(p[2]>bz){bz=p[2];best=p;} }
     if(best)S.set(best[0]); }; };};
 Hx.multi=async function(id,skill,n,setup){const out=[];for(let i=0;i<n;i++){out.push(await Hx.play(id,Hx.runner(skill,id)));}return out;};
 Hx.sum=function(a0){const a=a0.filter(r=>!r.timeout);const bad=a0.length-a.length;if(!a.length)return{bad};const f=k=>a.reduce((s,r)=>s+r[k],0)/a.length;return {n:a.length,bad,coins:+f('coins').toFixed(1),min:Math.min(...a.map(r=>r.coins)),max:Math.max(...a.map(r=>r.coins)),t:+f('t').toFixed(0),offered:+f('spawned').toFixed(0),cpm:+(f('coins')/f('t')*60).toFixed(1),flakes:+(a.reduce((s,r)=>{const m=/(Snowflakes caught|parcels grabbed|Ice Stars collected): (\d+)/.exec(r.lines||'');return s+(m?+m[2]:0);},0)/a.length).toFixed(1),tricks:+(a.reduce((s,r)=>{const m=/Jump tricks: (\d+)/.exec(r.lines||'');return s+(m?+m[1]:0);},0)/a.length).toFixed(1),right:+(a.reduce((s,r)=>{const m=/(?:Right gates|Right answers|Fish caught): (\d+)/.exec(r.lines||'');return s+(m?+m[1]:0);},0)/a.length).toFixed(1)};};
 Hx.acc=async function(key,id,sk,n){const S=Hx.store=Hx.store||{};const a=S[key]=S[key]||[];for(let i=0;i<n;i++)a.push(await Hx.play(id,Hx.runner(Hx.SK[sk],id)));return a.length;};
 Hx.SK={idle:{acc:.33,greed:0,look:0,dec:999},weak:{acc:.45,greed:.25,look:20,dec:.7},avg:{acc:.72,greed:.65,look:32,dec:.45,read:6},strong:{acc:.95,greed:1,look:60,dec:.12,read:3}};
 SD.Remediation.maybeShow=()=>Promise.resolve(false); setInterval(()=>{try{SD.App.resetRoam();}catch(e){}},500);
 return 'ok';
})()
