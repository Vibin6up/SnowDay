from mk import *
js1="""(async()=>{const o=[];
for(const [n,a] of [['jump',[true]],['land',['ice']],['emote',['dance']],['pet',['reindeer']],['jingle',[]],['santaFlyover',[]],['step',['snow']],['crunch',[]],['cheer',[]],['lodgeDoor',[]],['tap',[]],['step',['ice']]]){const p=[];for(let i=0;i<16;i++){const r=await __sfx(n,a);p.push(r.pk);}p.sort((x,y)=>x-y);o.push(n+' '+a+' min '+p[0]+' med '+p[8]+' max '+p[15]+' n>-12: '+p.filter(x=>x>-12).length+'/16');}
return o.join('\\n')})()"""
# isolate: one highpass burst at odd offsets, old vs gain preset
js2="""(async()=>{const o=[];for(const pre of [0,1]){let mx=[],one=0;for(let i=0;i<24;i++){await __sfx('x',[],A=>{const c=A.ctx,t=c.currentTime+0.0137+i*0.00731,b=c.createBuffer(1,44100,44100),d=b.getChannelData(0);for(let k=0;k<d.length;k++)d[k]=Math.random()*2-1;const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;f.type='highpass';f.frequency.setValueAtTime(5200,t);if(pre)g.gain.value=0;g.gain.setValueAtTime(0.025,t);g.gain.exponentialRampToValueAtTime(0.0001,t+0.035);s.connect(f);f.connect(g);g.connect(A.out);s.start(t,0.3);s.stop(t+0.085);});const L=__lastBuf.getChannelData(0);let pk=0,at=0;for(let k=0;k<L.length;k++)if(Math.abs(L[k])>pk){pk=Math.abs(L[k]);at=k;}mx.push(+(20*Math.log10(pk)).toFixed(1));}mx.sort((a,b)=>a-b);o.push((pre?'gain preset 0: ':'as written: ')+mx.join(' '));}return o.join('\\n')})()"""
js3="""(async()=>{const o=[];const man=await (await fetch('assets/audio/voices/manifest.json')).json();const oc=new OfflineAudioContext(1,44100,44100);const res={};let tot=0,ch=0,n=0;
for(const k in man.clips)for(const g in man.clips[k]){const e=man.clips[k][g];const ab=await (await fetch(e.path)).arrayBuffer();const by=ab.byteLength;const b=await oc.decodeAudioData(ab);const r=__an(b);const cat=k.split(':')[0]+'/'+g;(res[cat]=res[cat]||[]).push([r.I,r.pk,b.duration,r.cen,by,k]);tot+=b.duration;ch+=e.text.length;n++;}
for(const c in res){const x=res[c],f=(i)=>{const v=x.map(y=>y[i]).sort((a,b)=>a-b);return v[0]+'..'+v[v.length>>1]+'..'+v[v.length-1];};o.push(c+' n='+x.length+' LUFS '+f(0)+' peak '+f(1)+' cen '+f(3));}
o.push('clips '+n+' secs '+tot.toFixed(1)+' chars '+ch);return o.join('\\n')})()"""
js4="""(async()=>{const o=[];const raw=await (await fetch('assets/audio/voices/ui/voice_test.mp3')).arrayBuffer();
const oc=new OfflineAudioContext(1,44100,44100),vb=await oc.decodeAudioData(raw);
await SD.A.renderMood('cozy',3);
const V=await __sfx('v',[],A=>{const s=A.ctx.createBufferSource();s.buffer=vb;s.connect(A.voiceOut);s.start(A.ctx.currentTime);});o.push('voice via bus '+JSON.stringify(V)+' srcdur '+vb.duration);
const C=await __sfx('v',[],A=>{const s=A.ctx.createBufferSource();s.buffer=vb;s.connect(A.voiceOut);s.start(A.ctx.currentTime);A.sfx.cheer();A.sfx.win();A.sfx.buy();A.sfx.right();});o.push('voice+cheer+win+buy+right '+JSON.stringify(C));
const D=await __sfx('v',[],A=>{A.sfx.cheer();A.sfx.win();A.sfx.buy();A.sfx.right();A.sfx.goldenFlake();A.sfx.combo(5);A.sfx.sparkle();});o.push('6 effects at once '+JSON.stringify(D));return o.join('\\n')})()"""
cfg([{"log":x} for x in(js1,js2,js3,js4)],'b')
