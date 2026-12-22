from lib import *
# collision sweep: simulate with real keyboard movement rules is slow; use grid analysis + actual pushes
grid="""(()=>{const T=SD.Town.test;let free=0,tot=0;const P=SD.Town.PLACES;for(let x=-111;x<112;x+=1)for(let z=-77;z<78;z+=1){tot++;if(!T.blocked(x+.5,z+.5,true))free++}
const f=(n,x,z)=>n+':'+(T.blocked(x,z,true)?'BLOCKED':'ok');
return JSON.stringify({tot,free,spots:SD.Town.HOME_SPOTS.map(s=>f(s.id,s.pos[0],-51.5+s.pos[2])),ents:Object.keys(P).map(k=>f(k,P[k].ent[0],P[k].ent[1])).filter(x=>/BLOCK/.test(x)),flakes:[[-90,-24],[86,44],[-38,60]].map(a=>f('fl',a[0],a[1])),wide:(()=>{const nf=T.nearestFree(68,48);return nf})()})})()"""
near="""(()=>{const T=SD.Town.test;const L=[[ -90,-24],[86,44],[-38,60]];return JSON.stringify(L.map(p=>{const a=T.findPath(0,-34.5,p[0],p[1]);let x=0,z=-34.5,d=0;a.forEach(q=>{d+=Math.hypot(q.x-x,q.z-z);x=q.x;z=q.z});return Math.round(d)}))})()"""
# random keyboard driving on each ride, detect stuck and out-of-bounds
drive="""window.stats={};window.tr=null;window.drive=(ride,secs)=>new Promise(res=>{SD.Town.setRide(ride,true);const ks=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];let cur=null,t0=gt,stuck=0,maxStuck=0,jumps=0,where=null,last=SD.Town.test.state(),lt=gt;const ev=(t,k)=>window.dispatchEvent(new KeyboardEvent(t,{code:k,key:k,bubbles:true}));
const iv=setInterval(()=>{const s=SD.Town.test.state();if(!s)return;if(vis('townCard')){document.getElementById('tcNo').click()}if(vis('yardSpotModal'))document.getElementById('ysClose').click();
const d=Math.hypot(s.x-last.x,s.z-last.z),dt=gt-lt;if(dt>0&&d/dt>40){jumps++;where=[last.x,last.z,s.x,s.z]}if(d<0.05&&cur){stuck+=dt;if(stuck>maxStuck){maxStuck=stuck}}else stuck=0;last=s;lt=gt;
if(stuck>0.7||Math.random()<0.02){if(cur)ev('keyup',cur);cur=ks[Math.floor(Math.random()*4)];ev('keydown',cur)}
if(gt-t0>secs){clearInterval(iv);if(cur)ev('keyup',cur);res(ride+' maxStuck '+maxStuck.toFixed(1)+' snaps '+jumps+' '+JSON.stringify(where)+' end '+s.x+','+s.z)}},60)})"""
st=[{"log":"window.R1="+grid},{"log":"window.R2="+near},{"eval":drive+";1"}]
for r in ["boots","skis","snowmobile","reindeer"]:
    st+=[{"eval":"window.dr=0;drive('%s',32).then(r=>{dr=r});1"%r},{"waitFor":"window.dr","timeout":60000},{"log":"dr"}]
run("sweep",st,seed(owned=["ride:skates","ride:skis","ride:snowboard","ride:snowmobile","ride:reindeer"],settings={"roamLimit":0}))
