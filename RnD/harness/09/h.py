from mk import *
js4=open('g.py').read().split('js4="""')[1].split('"""')[0].replace('\\\\','\\')
tap="""(()=>{const c=SD.A.ctx;window.__track={made:0,live:0,max:0};
 // record: replace limiter->destination path: capture everything connected to destination is already wired, so tap sfx bus + voice bus + master via AudioNode graph unreachable; use sfx out
 const sp=c.createScriptProcessor(4096,2,2);window.__R={on:false,L:[],R:[]};sp.onaudioprocess=e=>{if(__R.on){__R.L.push(e.inputBuffer.getChannelData(0).slice());__R.R.push(e.inputBuffer.getChannelData(1).slice());}};SD.A.out.connect(sp);const z=c.createGain();z.gain.value=0;sp.connect(z);z.connect(c.destination);window.__sp=sp;
 window.__cap=async(ms)=>{__R.L=[];__R.R=[];__R.on=true;await new Promise(r=>setTimeout(r,ms));__R.on=false;const n=__R.L.length*4096;if(!n)return null;const b=new AudioBuffer({length:n,numberOfChannels:2,sampleRate:c.sampleRate});__R.L.forEach((x,i)=>b.getChannelData(0).set(x,i*4096));__R.R.forEach((x,i)=>b.getChannelData(1).set(x,i*4096));return __an(b);};return 'tapped '+c.sampleRate})()"""
def cap(lab,pre,post,ms=4000): return {"log":"(async()=>{%s;await new Promise(r=>setTimeout(r,700));const r=await __cap(%d);%s;await new Promise(r=>setTimeout(r,900));return '%s (sfx bus, pre-master) '+JSON.stringify(r)})()"%(pre,ms,post,lab)}
P="{bpm:112,inst:'%s',root:72,steps:[0,null,2,[4,{d:3,inst:'perc',v:.85}],3,null,1,0]}"
steps=[{"eval":"document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":2500},{"eval":tap,"print":True},
{"log":"'home tests: music '+JSON.stringify(SD.A.musicStats())"},
cap('town idle','',''),
cap('wind .9',"SD.A.ambient('wind',.9)","SD.A.ambient('wind',0)"),
{"log":"(async()=>{const id=setInterval(()=>SD.A.ambient('fireplace',.65),200);await new Promise(r=>setTimeout(r,700));const r=await __cap(4000);clearInterval(id);SD.A.ambient('fireplace',0);return 'fireplace .65 '+JSON.stringify(r)})()"}]
steps+=[{"log":"(async()=>{const P=%s;let v=1;const f=SD.A.porchJingle;f(P,1);const id=setInterval(()=>f(P,1),30);SD.A.musicVolume();await new Promise(r=>setTimeout(r,600));const r=await __cap(4300);clearInterval(id);f(null);await new Promise(r=>setTimeout(r,700));return 'jingle %s '+JSON.stringify(r)+' '+JSON.stringify(P).length+' bytes'})()"%(P%i,i)} for i in('celesta','marimba','synth','bass','sleigh')]
steps+=[{"log":"JSON.stringify(__track)+' music '+JSON.stringify(SD.A.musicStats())"},
{"log":js4}]
for g in ('sled','skating','delivery','bakery'):
    steps+=[{"eval":"SD.App.startGame('%s')"%g},{"wait":9000},{"log":"'%s track '+JSON.stringify(__track)+' music '+JSON.stringify(SD.A.musicStats())"%g},{"eval":"SD.Games.quit()"},{"wait":2500}]
steps+=[{"wait":5000},{"log":"'after all '+JSON.stringify(__track)+' mode '+SD.App.mode+' heap '+(performance.memory.usedJSHeapSize/1e6).toFixed(0)"}]
cfg(steps,'h')
