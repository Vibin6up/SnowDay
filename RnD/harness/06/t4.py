import json; from mk import base
c=base(); js="""SD.Town.exit();SD.Hub.exit();window.__STEP=66;window.__botOn=true;window.__turbo=true;window.__R={};window.__D=0;(async()=>{
const G=[['sled','avg',8,'bunny'],['sled','strong',6,'peak'],['sled','farmer',6,'peak'],['skating','idle',1,0,300],['studio','rusher',5],['studio','farmer',5],['bakery','rusher',5],['snowman','rusher',5],['cocoa','rusher',4],['snowball','strong',3]];
for(const [g,pr,n,t,m] of G){__R[pr+'|'+g+(t?':'+t:'')]=await __runGames(g,pr,n,t,m);await __post('t4',{R:__R,E:__errs.slice(0,20)})}
window.__D=1})();0"""
c['steps']+=[{"eval":js},{"waitFor":"window.__D","timeout":3000000}]
json.dump(c,open('t4.json','w'))
