"""Plays the real games by itself, fast. Shared by tools/smoke.py and tools/test_skill_switches.py.

INJECT goes into the page before the game's scripts (shot.Browser cfg "inject"). It holds two things:
  a virtual clock   game time runs only through its own steps of 33 ms; with window.__turbo = true, as fast as the
                    computer can, and the frame rate no longer matters; otherwise in step with real frames.
  a bot             window.__play(game) resolves with what happened when the game reached its own end.
                    window.__botOff = true keeps its hands off.
window.__frozen = true stops the clock; then window.__step(ms) makes one frame of that length, when the test wants it.
Call window.__setup() once the title is up. The bot uses the test hooks the games offer (window.SD_*_TEST).
"""

CLOCK = r"""(function(){
 var rAF=window.requestAnimationFrame.bind(window),now=performance.now.bind(performance),was=0,vt=0,base=Date.now(),id=1e6,T=new Map(),R=[],D=Date;
 performance.now=function(){return vt};
 var V=function(){if(!(this instanceof V))return new D(base+vt).toString();var a=arguments;return a.length?new D(...a):new D(base+vt)};
 V.prototype=D.prototype;V.now=function(){return Math.floor(base+vt)};V.parse=D.parse;V.UTC=D.UTC;window.Date=V;
 window.setTimeout=function(f,d){var a=[].slice.call(arguments,2);T.set(++id,{at:vt+Math.max(0,+d||0),f:f,a:a});return id};
 window.setInterval=function(f,d){var a=[].slice.call(arguments,2);d=Math.max(4,+d||0);T.set(++id,{at:vt+d,f:f,a:a,iv:d});return id};
 window.clearTimeout=window.clearInterval=function(i){T.delete(i)};
 window.requestAnimationFrame=function(f){R.push([++id,f]);return id};
 window.cancelAnimationFrame=function(i){R=R.filter(function(r){return r[0]!==i})};
 function call(f,a){try{typeof f==='function'?f.apply(window,a||[]):(0,eval)(f)}catch(e){console.error(e)}}
 function step(ms){vt+=ms;var due=[];T.forEach(function(t,i){if(t.at<=vt)due.push([t.at,i,t])});due.sort(function(a,b){return a[0]-b[0]});
  due.forEach(function(x){var t=x[2];if(!T.has(x[1]))return;if(t.iv)t.at=vt+t.iv;else T.delete(x[1]);call(t.f,t.a)});
  var r=R;R=[];r.forEach(function(x){call(x[1],[vt])});if(window.__tick)call(window.__tick)}
 var mc=new MessageChannel();mc.port1.onmessage=function(){step(33);next()};
 window.__step=step;
 function next(){if(window.__frozen){rAF(next);return}if(window.__turbo)mc.port2.postMessage(0);else rAF(function(){var t=now();step(Math.max(5,Math.min(100,t-was)));was=t;next()})}   // real frames, so drawing never piles up
 next();window.__vt=function(){return vt/1000};
})();"""

BOT = r"""(function(){
 const $=(i)=>document.getElementById(i),HK={sled:'SD_SLED_TEST',delivery:'SD_DELIVERY_TEST',skating:'SD_SKATE_TEST',snowball:'SD_SNOW_TEST',cocoa:'SD_COCOA_TEST',bakery:'SD_BAKERY_TEST',studio:'SD_STUDIO_TEST',fishing:'SD_FISH_TEST',snowman:'SD_SNOWMAN_TEST'};
 let seen=new Set(),asked={},last=0,n=0,cardAt=0,notes=0,noteOpen=false,refreshers=0,practice=null,curQ=null,allRight=false,paid=[],played=null,card=null,frames=0;
 const wrongNow=()=>!allRight&&n%3===0;
 const ask=(q)=>{if(q&&q.skill&&!seen.has(q)){seen.add(q);curQ=q;asked[q.skill]=(asked[q.skill]||0)+1;n++;
  const s=wrongNow()?'wrong':'right';['sled','delivery','skating'].forEach(g=>{if(window[HK[g]])window[HK[g]].steer=s});if(window.SD_COCOA_TEST)SD_COCOA_TEST.auto=wrongNow()?'wrong':true}};
 window.__setup=function(){
  const w=SD.Whiteboard.setQuestion;SD.Whiteboard.setQuestion=function(q){ask(q);return w.apply(this,arguments)};
  const r=SD.Q.record;SD.Q.record=function(q){ask(q);return r.apply(this,arguments)};
  const f=SD.Q.fromSkill;SD.Q.fromSkill=function(){const q=f.apply(this,arguments);if(lesson()){practice=q;ask(q)}return q};
  // what the wallet really gained, payment by payment; and what the results card says
  const c=SD.save.addCoins;SD.save.addCoins=function(){const p=SD.save.player,a=p?p.coins:0,r=c.apply(this,arguments);if(p&&p.coins!==a)paid.push(p.coins-a);return r};
  const e=SD.Games.finish;SD.Games.finish=function(){if(SD.Games.running())played=paid.length;return e.apply(this,arguments)};
  const s=SD.UI.showResults;SD.UI.showResults=function(r){card={title:r.title,coins:r.coins,stars:r.stars};return s.apply(this,arguments)};
  // __draw: 0 = no pictures (fastest), 1 = every frame, 90 = every 90th
  const d=SD.E.renderer.render;SD.E.renderer.render=function(){if(!window.__draw||frames++%window.__draw)return;
   d.apply(this,arguments);if(window.__turbo){const g=this.getContext();g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(4))}}};   // reading a pixel waits until it is drawn
 const lesson=()=>{const m=$('remediationModal');return !!m&&!m.hidden};
 const down=(x,y,t)=>SD.E.pointerHandler&&SD.E.pointerHandler({type:t||'down',x,y,ground:()=>null,hit:()=>null});
 window.__tick=function(){
  if(!window.SD||!SD.Games||!SD.App||!SD.Whiteboard||!SD.Q)return;   // the page is still loading its scripts
  const t=__vt();if(window.__botOff||t-last<.25)return;last=t;
  if(lesson()){const y=$('remedTryBtn'),d=$('remedDoneBtn');   // the refresher in town: try the problem, get it right, close
   if(!y.hidden){refreshers++;y.click()}else if(!d.hidden)d.click();else if(practice){const b=document.querySelectorAll('#remedQAnswers .ans')[practice.answers.findIndex(a=>a.correct)];practice=null;if(b)b.click()}
   return}
  const none=/teacher is picking/i.test(($('qCard').classList.contains('open')?$('qTitle').textContent:'')+(!$('results').hidden?$('resHead').textContent:''));
  if(none&&!noteOpen)notes++;noteOpen=none;
  if(SD.Whiteboard.isOpen&&SD.Whiteboard.isOpen()){SD.Whiteboard.close();return}   // the board opens itself after misses and pauses the game
  if($('qCard').classList.contains('open')){if(!cardAt)cardAt=t;else if(t-cardAt>1){
    const nb=$('qNext');if(!nb.hidden)nb.click();else{const b=[...document.querySelectorAll('#qAnswers .ans:not(:disabled)')];if(b.length&&!document.querySelector('#qAnswers .right')){const a=allRight&&curQ&&curQ.answers.find(x=>x.correct);(a&&a.el||b[n%b.length]).click();cardAt=t}}}return}
  cardAt=0;
  if(!$('results').hidden){if(!window.__holdResults)$('resGo').click();return}
  const g=SD.Games.current();
  if(g==='fishing'){const h=SD_FISH_TEST,p=h.state&&h.state.phase;
   if(p==='explain'){const b=document.querySelector('#actions button:not(:disabled)');if(b)b.click()}
   if(p==='bite')down(0,0);else if(p==='choose'||p==='gold'){const w=h.where(p==='gold'?'gold':!wrongNow());if(w)down(w.x,w.y)}}
  if(g==='snowman'){const h=SD_SNOWMAN_TEST;if(h.phase==='roll'&&h.grow){h.grow([.95,.8,.65][h.info().balls.length]||.6);const b=[...document.querySelectorAll('#actions button')],a=b.find(x=>/ready to decorate/i.test(x.textContent))||b.find(x=>/stack it/i.test(x.textContent));if(a)a.click()}
   else if(h.phase==='decorate'){   // one thing from each row until the picks are gone, then the photo
    const left=+(document.querySelector('.sm-picks .n')||{}).textContent,row=[...document.querySelectorAll('.sm-row')].find(r=>!r.querySelector('.sm-opt.on'));
    const b=left>0&&row?row.querySelector('.sm-opt'):[...document.querySelectorAll('#actions button')].find(x=>/photo/i.test(x.textContent));if(b)b.click()}
   else if(h.phase==='photo'){const b=document.querySelector('.sm-photo button');if(b)b.click()}}
 };
 /* One play through SD.App.startGame to the game's own end, back to town. refresher = a skill id left waiting for a lesson.
    o.right = answer everything right; o.seed = start of the random numbers, so a play can be repeated. */
 window.__play=async function(g,refresher,o){
  o=o||{};if(o.seed!=null){let a=o.seed>>>0;Math.random=()=>{a=(a+0x6d2b79f5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}
  const mine=window[HK[g]]={auto:true,time:1,tier:'bunny',steer:'right'};asked={};notes=0;n=0;refreshers=0;const t0=__vt();
  SD.Remediation.clearPending();SD.save.player.skillStreaks={};allRight=!!(refresher||o.right);paid=[];played=null;card=null;   // other misses would put more refreshers in line
  if(refresher)SD.save.player.pendingRemediation={skillId:refresher,grade:SD.save.player.grade};
  const until=(f,s)=>new Promise(r=>{const a=__vt(),i=setInterval(()=>{if(f()||__vt()-a>s){clearInterval(i);r(!!f())}},100)});
  await until(()=>SD.App.mode==='hub',30);SD.App.startGame(g);await until(()=>SD.Games.running(),30);
  const coins0=SD.save.player.coins,ok=await until(()=>!SD.Games.running()&&SD.App.mode==='hub',900);
  const stuck=ok?null:String((mine.state&&mine.state.phase)||mine.phase||'unknown');
  if(!ok)SD.Games.quit();
  const gained=SD.save.player.coins-coins0,early=paid.slice(0,played==null?paid.length:played),atEnd=paid.slice(early.length);
  await new Promise(r=>setTimeout(r,4000));const free=await until(()=>!lesson(),60);   // a waiting refresher opens after the fade
  window[HK[g]]=undefined;return{ok:ok&&free&&!SD.save.player.pendingRemediation,asked,notes,refreshers,secs:Math.round(__vt()-t0),stuck,gained,early,atEnd,card}};
 window.__set=function(grade,on){const S=SD.save.settings;S.skills={};SD.Q.realSkills().forEach(s=>{if(!on.includes(s.id))S.skills[s.id]=false});SD.save.player.grade=grade;SD.save.player.subject='both'};
 /* every skill alone, at each of its grades: what do the pickers draw? */
 window.__sweep=function(k){let bad=[],draws=0,combos=0;SD.Q.realSkills().forEach(s=>s.grades.forEach(g=>{__set(g,[s.id]);combos++;
  [true,false].forEach(w=>{for(let i=0;i<k;i++){const q=SD.Q.next({inWorld:w});if(!q)continue;draws++;if(q.skill!==s.id&&!bad.includes(s.id))bad.push(s.id)}})}));
  return{combos,draws,leaking:bad.length}};
})();"""

INJECT = CLOCK + "\n" + BOT
