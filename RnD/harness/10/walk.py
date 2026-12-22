from lib import *
P="""(()=>{const T=SD.Town.test,P=SD.Town.PLACES,ids=['home','rideshop','cocoa','studio','snowman','snowball','skating','fishing','sled','delivery','bakery'];
const len=(a,b)=>{const p=T.findPath(P[a].ent[0],P[a].ent[1],P[b].ent[0],P[b].ent[1]);let x=P[a].ent[0],z=P[a].ent[1],d=0;p.forEach(q=>{d+=Math.hypot(q.x-x,q.z-z);x=q.x;z=q.z});return d};
window.LEN=len;return ids.slice(1).map(i=>i+':'+len('home',i).toFixed(0)).join(' ')})()"""
N="""(()=>{const ids=['rideshop','cocoa','studio','snowman','snowball','skating','fishing','sled','delivery','bakery'];let n=0,t=0,o=[],far=0;ids.forEach(a=>{let b=1e9,bi='';ids.forEach(c=>{if(a!==c){const l=LEN(a,c);n++;t+=l;if(l>54)far++;if(l<b){b=l;bi=c}}});o.push(a+'>'+bi+' '+b.toFixed(0))});return 'mean '+(t/n).toFixed(0)+' far>54 '+far+'/'+n+' | '+o.join(', ')})()"""
st=[{"log":P},{"log":N}]
for g in ["cocoa","snowball"]:
  for r in ["boots","snowmobile"]:
    st+=[{"eval":"SD.Town.setRide('%s',true);SD.Town.test.teleport('home');window.t0=gt;window.done=0;SD.Town.test.walkTo('%s').then(()=>{done=gt-t0})"%(r,g)},{"waitFor":"window.done>0||vis('townCard')","timeout":60000},{"log":"'%s %s '+(gt-t0).toFixed(1)+' card '+vis('townCard')"%(g,r)},{"eval":"document.getElementById('tcNo').click()"},{"wait":300}]
st+=[{"eval":"SD.Town.setRide('boots',true);SD.Town.test.teleport('home');window.t0=gt;SD.Town.goTo('bakery').then(()=>{done=gt-t0});done=0"},{"waitFor":"window.done>0","timeout":60000},{"log":"'fast travel bakery '+done.toFixed(1)"},{"eval":"document.getElementById('tcNo').click()"}]
run("walk",st,seed(owned=["ride:skates","ride:skis","ride:snowboard","ride:snowmobile","ride:reindeer"],settings={"roamLimit":0}))
