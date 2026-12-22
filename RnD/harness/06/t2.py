import json; from mk import base
c=base(); js="""SD.Town.exit();SD.Hub.exit();window.__STEP=66;window.__botOn=true;window.__turbo=true;window.__R={};window.__D=0;(async()=>{
const G=[['sled','bunny'],['sled','peak'],['delivery'],['skating'],['snowball'],['cocoa'],['bakery'],['studio'],['fishing'],['snowman'],['sled','pine']];
for(const pr of ['farmer','strong','weak'])for(const [g,t] of G){if(t==='pine'&&pr!=='avg')continue;__R[pr+'|'+g+(t?':'+t:'')]=await __runGames(g,pr,3,t,420);await __post('t2',{wb:window.__wbN,R:__R,E:__errs.slice(0,20)})}
window.__D=1})();0"""
c['steps']+=[{"eval":js},{"waitFor":"window.__D","timeout":5400000},{"log":"[__vt(),__steps]"},{"log":"__errs.slice(0,6)"}]
json.dump(c,open('t2.json','w'))
