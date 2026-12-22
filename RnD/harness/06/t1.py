import json; from mk import base
c=base(); c['steps']+=[{"eval":"SD.Town.exit();SD.Hub.exit();window.__botOn=true;window.__turbo=true;window.__R={};window.__D=0;(async()=>{for(const g of ['sled','delivery','skating','snowball','cocoa','bakery','studio','fishing','snowman']){__R[g]=await __runGames(g,'avg',1);await __post('t1',{R:__R,E:__errs.slice(0,20)})}window.__D=1})();0"},{"waitFor":"window.__D","timeout":150000},{"log":"[__vt(),__steps]"},{"log":"__errs.slice(0,6)"}]
json.dump(c,open('t1.json','w'))
