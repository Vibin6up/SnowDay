from mk import *
mock="""(()=>{window.__log=[];const t0=performance.now(),T=()=>((performance.now()-t0)/1000).toFixed(2);let q=[],cur=null,to=null;const SS=SpeechSynthesis.prototype;
Object.defineProperty(SS,'speaking',{get:()=>!!cur,configurable:true});Object.defineProperty(SS,'paused',{get:()=>false,configurable:true});
const nx=()=>{if(cur||!q.length)return;const u=q.shift();cur=u;__log.push(T()+' START "'+u.text.slice(0,70)+'"');setTimeout(()=>u.onstart&&u.onstart({}),5);to=setTimeout(()=>{cur=null;__log.push(T()+' end');u.onend&&u.onend({});nx();},u.text.length*70);};
SS.speak=function(u){q.push(u);setTimeout(nx,20)};SS.cancel=function(){q=[];if(cur){clearTimeout(to);__log.push(T()+' CUT  "'+cur.text.slice(0,50)+'"');cur=null;}};
window.ort=undefined;return 'mocked, voices '+SD.A.voices().length})()"""
steps=[{"eval":mock,"print":True},{"eval":"document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":1500},
{"log":"(()=>{const A=SD.A;const o=[];A.setMusicMuted(true);o.push('music muted: on='+A.on+' say token '+A.say('Banner one test'));A.setSfxMuted(true);o.push('both muted: on='+A.on+' readAloud='+SD.save.settings.readAloud+' say token '+A.say('Banner two test'));A.setMusicMuted(false);A.setSfxMuted(false);A.hush();return o.join(' | ')})()"}]
for g,w in(('sled',22),('delivery',22),('skating',16),('fishing',12)):
    steps+=[{"eval":"__log.length=0"},{"eval":"SD.App.startGame('%s')"%g},{"wait":w*1000},{"log":"'%s: '+__log.join(' ;; ')"%g},{"eval":"SD.Games.quit()"},{"wait":2500}]
cfg(steps,'k')
