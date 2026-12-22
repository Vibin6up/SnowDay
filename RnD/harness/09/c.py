from mk import *
js1="""(async()=>{const o=[];for(const [n,a] of [['emote',['dance']],['land',['ice']],['jump',[true]],['pet',['reindeer']]])for(let i=0;i<3;i++){await __sfx(n,a);const L=__lastBuf.getChannelData(0);let pk=0,at=0;for(let k=0;k<L.length;k++)if(Math.abs(L[k])>pk){pk=Math.abs(L[k]);at=k;}o.push(n+' t='+(at/44100-0.05).toFixed(5)+' '+Array.from(L.slice(at-4,at+8)).map(x=>x.toFixed(3)).join(' '));}return o.join('\\n')})()"""
# which primitive: record params of each node, replay each noise burst alone
js2="""(async()=>{const o=[];const T=async(lab,fn)=>{const m=[];for(let i=0;i<12;i++){const r=await __sfx('x',[],fn);m.push(r.pk);}m.sort((a,b)=>a-b);o.push(lab+' med '+m[6]+' max '+m[11]);};
await T('A.noise highpass 5200 delay .07 short .035',A=>A.noise(.035,.025,'highpass',5200,0,.07));
await T('A.noise highpass 5200 delay 0',A=>A.noise(.035,.025,'highpass',5200,0,0));
await T('A.noise highpass 4800 delay .02 dur .08',A=>A.noise(.08,.028,'highpass',4800,0,.02));
await T('A.noise bandpass 1500 delay .07',A=>A.noise(.035,.05,'bandpass',1500,0,.07));
await T('A.noise lowpass 600 delay .07',A=>A.noise(.035,.05,'lowpass',600,0,.07));
await T('A.tone sine delay .07',A=>A.tone('sine',800,0,.1,.05,.07));
await T('A.tone tri f1 delay .07',A=>A.tone('triangle',800,300,.1,.05,.07));
return o.join('\\n')})()"""
cfg([{"log":x} for x in(js1,js2)],'c')
