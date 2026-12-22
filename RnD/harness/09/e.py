from mk import *
# small speaker sim + voice/jingle/music relative; ambience via live capture
js0="""window.__hp=function(b,fc){const fs=b.sampleRate,o=new OfflineAudioContext(b.numberOfChannels,b.length,fs);const s=o.createBufferSource();s.buffer=b;const a=o.createBiquadFilter(),c=o.createBiquadFilter();a.type=c.type='highpass';a.frequency.value=c.frequency.value=fc;a.Q.value=-2.3;c.Q.value=2.3;s.connect(a);a.connect(c);c.connect(o.destination);s.start();return OfflineAudioContext.prototype.startRendering.call(o);}"""
js1="""(async()=>{const o=[];for(const m of ['cozy','sled','cocoa','fishing','snowball','snowman']){await SD.A.renderMood(m,24);const b=__lastBuf,x=__an(b,1),h=__an(await __hp(b,400),1);o.push(m+' full '+x.I+' LUFS, through 400 Hz high-pass '+h.I+' LUFS');}return o.join('\\n')})()"""
js2="""(async()=>{const o=[];for(const [n,a] of [['right',[]],['coin',[]],['tap',[]],['wrong',[]],['step',['snow']],['bump',[]],['land',['snow']],['pet',['bear']],['buzzer',[]]]){await __sfx(n,a);const b=__lastBuf,x=__an(b),h=__an(await __hp(b,400));o.push(n+' full M '+x.M+' small-speaker M '+h.M);}
const raw=await (await fetch('assets/audio/voices/ui/voice_test.mp3')).arrayBuffer();const vb=await new OfflineAudioContext(1,44100,44100).decodeAudioData(raw);
await __sfx('v',[],A=>{const s=A.ctx.createBufferSource();s.buffer=vb;s.connect(A.voiceOut);s.start(A.ctx.currentTime);});let b=__lastBuf,x=__an(b),h=__an(await __hp(b,400));o.push('voice full I '+x.I+' M '+x.M+' small I '+h.I+' M '+h.M);return o.join('\\n')})()"""
# live capture tap
js3="""(()=>{const c=SD.A.ctx;const o=AudioNode.prototype.connect;/* limiter already connected: tap master via voiceOut's downstream not reachable; build tap on sfx bus */ window.__rec=null;return c.state+' sr '+c.sampleRate+' base '+c.baseLatency+' out '+c.outputLatency})()"""
cfg([{"eval":js0},{"log":js1},{"log":js2},{"log":js3}],'e')
