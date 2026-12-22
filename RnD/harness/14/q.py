from lib import *
js=r"""(()=>{const out=[];const ids=SD.Q.realSkills?SD.Q.realSkills():[];let tot=0,svg=0,safeSvg=0,htmlNoSay=0,noRead=0;const ex={};
for(const s of ids){for(const g of s.grades){for(let k=0;k<15;k++){const q=SD.Q.fromSkill(s.id,g);if(!q)continue;tot++;
 const hasSvg=/<svg/i.test(q.body||'');const ans=q.answers.some(a=>a.html&&!a.say);
 if(q.speakChoices===false)noRead++;
 if(ans)htmlNoSay++;
 if(hasSvg){svg++;const safe=!ans&&typeof q.speak==='string'&&q.speak.length>22;if(safe){safeSvg++; if(!ex[s.id])ex[s.id]=[q.title,q.speak,q.answers.map(a=>a.text||a.say||'[html]').join('|'),(q.body.match(/aria-label="[^"]*"/)||['aria-hidden'])[0]];}}
}}}
window.__ex=Object.entries(ex).map(([i,v])=>i+" ~ "+v[1].slice(0,90)+" ~ "+v[2].slice(0,30));return "n="+window.__ex.length})()"""
print(run("q",START+[{"eval":js,"print":True},{"eval":"window.__ex.slice(0,7).join(' ## ')","print":True},{"eval":"window.__ex.slice(7,13).join(' ## ')","print":True},{"eval":"window.__ex.slice(13).join(' ## ')","print":True}],seed()))
