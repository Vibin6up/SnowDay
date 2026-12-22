from lib import *
P="""window.OUT=(()=>{const T=SD.Town.test,P=SD.Town.PLACES,ids=['rideshop','cocoa','studio','snowman','snowball','skating','fishing','sled','delivery','bakery'];
window.LEN=(a,b)=>{const p=T.findPath(P[a].ent[0],P[a].ent[1],P[b].ent[0],P[b].ent[1]);let x=P[a].ent[0],z=P[a].ent[1],d=0;p.forEach(q=>{d+=Math.hypot(q.x-x,q.z-z);x=q.x;z=q.z});return d};
let n=0,t=0,far=0,o=[];ids.forEach(a=>{let b=1e9,bi='';ids.forEach(c=>{if(a!==c){const l=LEN(a,c);n++;t+=l;if(l>54)far++;if(l<b){b=l;bi=c}}});o.push(a+'>'+bi+' '+b.toFixed(0))});
return [ids.map(i=>i+':'+LEN('home',i).toFixed(0)).join(' '),'mean '+(t/n).toFixed(0)+' far '+far+'/'+n,o.join(', ')]})();1"""
porch={"door":"candy","wreath":"lights","lights":"rainbow","icicles":"rainbow","lantern":"berry","mat":"star","mailbox":"rocket","yardProp":"inf_snowman","spots":{"porchLeft":"snow_lantern","porchRight":"gift_stack","lawnLeft":"inf_snowman","lawnCenter":"snowdog","lawnRight":"inf_santa"},"jingle":{"bpm":100,"inst":"celesta","steps":[0,2,4,2,0,2,4,2]}}
st=[{"eval":P},{"log":"OUT[0]"},{"log":"OUT[1]"},{"log":"OUT[2]"},
{"eval":"window.jl=[];const oj=SD.A.porchJingle;SD.A.porchJingle=function(p,l){jl.push(p?+(l||0).toFixed(2):0);return oj.apply(this,arguments)}"},
{"eval":"SD.Town.test.place(0,-31.5,3.14)"},{"wait":1500},{"shot":"t01-home-from-road.jpg"},{"log":"'jingle on road '+JSON.stringify(jl)"},
{"eval":"SD.Town.test.place(0,-36.5,3.14)"},{"wait":1500},{"shot":"t02-home-from-gate.jpg"},{"log":"'jingle in gate '+JSON.stringify(jl.slice(-2))"},
{"eval":"SD.Town.test.place(-14,-31.5,2.4)"},{"wait":1500},{"shot":"t03-home-side-road.jpg"},
{"eval":"SD.Town.test.teleport('rideshop')"},{"wait":2000},{"eval":"SD.Town.test.squall()"},{"wait":9000},{"shot":"t04-squall.jpg"},{"log":"'warm '+SD.save.player.coins+JSON.stringify(toasts.slice(-2))"},{"eval":"SD.Town.test.endSquall()"},
{"eval":"SD.Town.test.place(0,10,0);SD.Town.test.santa({fixed:true})"},{"wait":3500},{"shot":"t05-santa.jpg"},
{"eval":"SD.UI.openGoals()"},{"wait":600},{"shot":"t06-goals.jpg"},{"eval":"document.getElementById('goalsClose').click()"},
{"eval":"SD.App.triggerRoamModal()"},{"wait":600},{"shot":"t07-roam.jpg"}]
run("vis",st,seed(coins=500,porch=porch),nor=False)
