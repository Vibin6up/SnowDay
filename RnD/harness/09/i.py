from mk import *
js4=open('g.py').read().split('js4="""')[1].split('"""')[0].replace('\\\\','\\')
js1="""(async()=>{const o=[];const PP=[0,2,4,7,9],insts=['celesta','marimba','synth','bass','sleigh'];
// play n jingles through the same formulas as pjPlayStep, all C-root vs mixed bpm
const play=(A,n,bpms,vol)=>{const c=A.ctx,t0=c.currentTime+.1;for(let j=0;j<n;j++){const inst=insts[j%4],bpm=bpms[j%bpms.length],sd=60/bpm/2,out=c.createGain();out.gain.value=vol;out.connect(A.out);for(let i=0;t0+i*sd<2.3;i++){if(Math.random()<.55){const d=(Math.random()*5)|0,f=440*Math.pow(2,(72+PP[d]-69)/12)*(inst==='bass'?.5:1),t=t0+i*sd,O=c.createOscillator(),g=c.createGain();O.type=inst==='celesta'||inst==='marimba'?'sine':'triangle';O.frequency.value=f;g.gain.value=0;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.176,t+.005);g.gain.exponentialRampToValueAtTime(.0001,t+.4);O.connect(g);g.connect(out);O.start(t);O.stop(t+.45);}}}};
for(const [n,b,v] of [[1,[112],1],[10,[112],1],[10,[88,112,136],1],[10,[88,112,136],.3]]){await __sfx('x',[],A=>play(A,n,b,v));const r=__an(__lastBuf,.15);o.push(n+' jingles bpm '+b+' vol '+v+': '+JSON.stringify(r));}return o.join('\\n')})()"""
js2="""(async()=>{const o=[];for(const m of ['cozy','sled']){const t=performance.now();await SD.A.renderMood(m,60);o.push(m+' 60 s offline render '+Math.round(performance.now()-t)+' ms');}
const c=SD.A.ctx;for(const p of ['ui/pick_clothes','games/adv_sled_intro']){const t=performance.now();const ab=await (await fetch('assets/audio/voices/'+p+'.mp3',{cache:'reload'})).arrayBuffer();const t1=performance.now();const b=await c.decodeAudioData(ab);o.push(p+' '+ab.byteLength+' B fetch '+(t1-t).toFixed(0)+' decode '+(performance.now()-t1).toFixed(0)+' ms, '+b.duration.toFixed(1)+' s = '+(b.length*4/1e6).toFixed(2)+' MB decoded');}
const ids=SD.A.sfx;return o.join('\\n')})()"""
js3="""(async()=>{const o=[];const said=[];const f=SD.A.say;const S=['pick','What is 2 plus 4?'];
const m=SD.TTS.findPhrase('Not quite. Try again!');o.push('match '+JSON.stringify(m));
const q=SD.Q.fromSkill('m4_mult',4);o.push(q.speak+' | '+q.answers.map(SD.Q.choiceSay)+' | norm: '+SD.G2P.normalize(SD.Q.choiceSay(q.answers[0])));
// every string literal in A.say is it covered? manifest text used
o.push('stats '+JSON.stringify(SD.TTS.status()));return o.join('\\n')})()"""
cfg([{"log":js1},{"log":js2},{"log":js3},{"log":js4}],'i')
