from mk import *
L=["tap","right","wrong","coin","clap","lodgeDoor","squallStart","snowPack","reelTick","pour","marshmallow","santaFlyover","giftOpen","goldenFlake","crunch","whoosh","splat","pop","cheer","win","jingle","tick","buzzer","splash","sparkle","bump","boost","ding","chime","buy","listenStart","listenHeard","scanTick"]
ext=[("step",a) for a in("snow","wood","ice","road")]+[("combo",1),("combo",5),("combo",12),("jump",False),("jump",True),("land","snow"),("land","wood"),("land","ice")]+[("emote",e) for e in("wave","cheer","dance","hop","snowangel","shiver","thumbsup")]+[("pet",p) for p in("penguin","fox","owl","husky","snowman","cardinal","yeti","cat","dog","bunny","bear","reindeer")]
arr=[[n,[]] for n in L]+[[n,[a]] for n,a in ext]
steps=[{"log":"(async()=>{const o=[];for(const [n,a] of %s){let r;try{r=await __sfx(n,a);}catch(e){o.push(n+' ERR '+e);continue;}o.push([n+(a.length?':'+a[0]:''),r.pk,r.M,r.dur,r.cen,r.lo+'/'+r.mid+'/'+r.hi,r.src,r.nodes,r.dc,r.clip].join(' | '));}return o.join('\\n');})()"%json.dumps(arr)},
{"log":"(async()=>{const o=[];for(const m of ['cozy','sled','cocoa','fishing','snowball','snowman']){const r=await SD.A.renderMood(m,40);const x=__an(__lastBuf,1);o.push(m+' '+JSON.stringify(x)+' notes/s '+(r.notes/40).toFixed(1)+' new/s '+(r.made/40).toFixed(1)+' pkv '+r.peakVoices);}return o.join('\\n')})()"},
]
cfg(steps,'a')
