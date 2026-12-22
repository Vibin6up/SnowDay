from run import *
from aud import AUD
import copy
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
st=list(HUB)+[{"eval":AUD},{"eval":"""(function(){window.__qs=[];const seen={};(SD.Q.skills||[]).forEach(s=>{const gs=s.grades||[3];for(const g of [gs[0],gs[gs.length-1]]){if(seen[s.id+g])continue;seen[s.id+g]=1;const q=SD.Q.fromSkill(s.id,g);if(!q)continue;const h=(q.body||'')+(q.answers||[]).map(a=>a&&a.html||'').join('');if(/<svg/.test(h))__qs.push([s.id,g])}});return __qs.map(x=>x.join('@')).join(' ')})()""","print":True},
{"eval":"window.__show=function(id,g){SD.Q.cancel();SD.Q.next=()=>SD.Q.fromSkill(id,g);void SD.Q.round({count:3})}"}]
run('q0',st,players=[P2])
