from mk import *
def js2(sr,part): return """(async()=>{const o=[];const OC=window.__OC0||(window.__OC0=window.OfflineAudioContext);const det=()=>{const L=__lastBuf.getChannelData(0);let c=0,mx=0;for(let k=3;k<L.length-3;k++){const v=Math.abs(L[k]);if(v>.05){const nb=Math.max(Math.abs(L[k-2]),Math.abs(L[k-1]),Math.abs(L[k+1]),Math.abs(L[k+2]),.004);if(v>5*nb){c++;if(v>mx)mx=v;}}}return [c,mx];};
const sr=%d,part=%d;window.OfflineAudioContext=function(ch,n){return new OC(ch,Math.round(n*sr/44100),sr)};const row=[];
let L=Object.keys(SD.A.sfx).filter(n=>n!=='__x'&&n!=='pet'&&n!=='emote'&&n!=='step'&&n!=='land'&&n!=='jump').map(n=>[n,[]]).concat([['step',['snow']],['step',['wood']],['step',['ice']],['step',['road']],['land',['snow']],['land',['wood']],['land',['ice']],['jump',[true]],['jump',[false]]],['wave','cheer','dance','hop','snowangel','shiver','thumbsup'].map(e=>['emote',[e]]),['penguin','fox','owl','husky','snowman','cardinal','yeti','cat','dog','bunny','bear','reindeer'].map(e=>['pet',[e]]));
const tot=L.length;L=L.filter((x,i)=>i%%4===part);
for(const [n,a] of L){let h=0,mx=0;for(let i=0;i<5;i++){await __sfx(n,a);const d=det();if(d[0]){h++;mx=Math.max(mx,d[1]);}}if(h)row.push(n+(a[0]!=null?':'+a[0]:'')+' '+h+'/5 '+(20*Math.log10(mx)).toFixed(1));}
window.OfflineAudioContext=OC;return 'sr '+sr+' of '+tot+' part '+part+': '+row.join('; ')})()"""%(sr,part)
cfg([{"log":js2(s,p)} for s in(44100,48000) for p in range(4)],'d')
