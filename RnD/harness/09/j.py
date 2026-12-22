from mk import *
js1="""(async()=>{const o=[];const P=BaseAudioContext.prototype,cv=P.createConvolver,cp=P.createDynamicsCompressor;const run=async(lab,m,s)=>{let b=1e9;for(let i=0;i<3;i++){const t=performance.now();await SD.A.renderMood(m,s);b=Math.min(b,performance.now()-t);}o.push(lab+' '+m+' '+s+' s: '+b.toFixed(0)+' ms = '+(b/10/(s+.5)).toFixed(1)+'% of one core');};
for(const s of [3,6,20])await run('full','sled',s);await run('full','cozy',6);
P.createConvolver=function(){const g=this.createGain();return {set buffer(b){},connect(d){return g.connect(d)},__g:g}};const oc=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){return oc.call(this,d&&d.__g?d.__g:d,...r)};await run('no reverb','sled',6);await run('no reverb','cozy',6);
P.createConvolver=cv;P.createDynamicsCompressor=function(){const g=this.createGain();['threshold','knee','ratio','attack','release'].forEach(k=>g[k]={value:0});return g};await run('no compressors','sled',6);P.createDynamicsCompressor=cp;
const t=performance.now();const c=new OfflineAudioContext(2,44100,44100);await SD.A.renderSfx('tap');o.push('one empty-ish 2.5 s render '+(performance.now()-t).toFixed(0)+' ms (includes reverb impulse + noise build)');return o.join('\\n')})()"""
js4=open('g.py').read().split('js4="""')[1].split('"""')[0].replace('\\\\','\\')
cfg([{"log":js1},{"log":js4+"/**/"}],'j')
