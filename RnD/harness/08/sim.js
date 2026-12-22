(async()=>{const S=SD.save,out={};S.player=S.players[0];const p=S.player;const set=(g,s)=>{p.grade=g;p.subject=s};
const ids=(o)=>SD.Q.pool(o).map(s=>s.id);
set(3,"math");const all=SD.Q.realSkills();const off=k=>{S.settings.skills={};all.forEach(s=>{if(!k(s))S.settings.skills[s.id]=false})};
off(s=>s.id=="m3_area");out.onlyArea_card=ids({});out.onlyArea_inWorld=ids({inWorld:true});
off(s=>s.id=="m3_fractions"||s.id=="e3_mainidea");set(3,"both");out.two_inWorld=ids({inWorld:true});
off(s=>s.id=="m1_add20"||s.id=="m3_area");set(3,"math");out.areaAndG1Add_inWorld=ids({inWorld:true});
off(s=>false);out.allOff_count=ids({}).length;
off(s=>s.id=="m5_mult");set(3,"math");out.g5onlyForG3=ids({});out.g5q=SD.Q.next({}).title;
S.settings.skills={};
const key=q=>{const c=q.answers.find(a=>a.correct);return q.skill+"|"+(q.title+"|"+(q.body||"").replace(/<[^>]*>/g," ")).replace(/\b[A-Z][a-z]+\b/g,"N").replace(/\b(she|he|her|his|him)\b/gi,"H").replace(/[\p{Extended_Pictographic}\uFE0F]/gu,"")+"|"+c.text.replace(/^[A-Z][a-z]+\b/,"N")};
out.repeat={};for(const g of[1,2,3,4,5])for(const iw of[false,true]){set(g,"both");const seen=new Set();const r=[];const T=20,per=30;for(let d=0;d<T;d++){let rep=0;for(let i=0;i<per;i++){const q=SD.Q.next({inWorld:iw});const k=key(q);if(seen.has(k))rep++;seen.add(k)}r.push(Math.round(100*rep/per))}out.repeat["g"+g+(iw?" inWorld":" card")]=r.join(",")+" pool"+SD.Q.pool({inWorld:iw}).length;await new Promise(r=>setTimeout(r,10))}
// weighting
set(5,"both");const sh=()=>{const n=6000,c={};for(let i=0;i<n;i++){const q=SD.Q.next({});c[q.skill]=(c[q.skill]||0)+1}return c};
p.stats.skills={};p.stats.daily={};let c=sh();out.base=(100*c.m5_mult/6000).toFixed(1);
all.forEach(s=>p.stats.skills[s.id]=[200,200]);p.stats.skills.m5_mult=[0,20];p.stats.skills.m5_order=[200,200];S.settings.skills={x:false};SD.Q.pool({});c=sh();out.weak=(100*c.m5_mult/6000).toFixed(1);out.mastered=(100*c.m5_order/6000).toFixed(1);
p.stats.skills={};
out.gradeOpt=(()=>{set(5,"math");const g={};for(let i=0;i<50;i++){const q=SD.Q.next({grade:1});g[q.grade]=(g[q.grade]||0)+1}return g})();
// whiteboard parser on multi-step
const wb={};const tryS=(id,g,f)=>{for(let i=0;i<400;i++){const q=SD.Q.fromSkill(id,g);if(f&&!f(q))continue;const r=SD.Whiteboard.parseVerticalMath(q);const k=q.title.replace(/\d[\d,.]*/g,"#");if(!wb[k]&&Object.keys(wb).length<60)wb[k]=q.title+" => "+(r?JSON.stringify(r).slice(0,130):"null")}};
["m5_order","m5_fracWhole"].forEach(i=>tryS(i,5));["m2_placevalue"].forEach(i=>tryS(i,2,q=>q.title.includes("+")));["m3_perimeter","m3_area"].forEach(i=>tryS(i,4));tryS("m4_fracAddLike",4);tryS("m3_div",3);
out.wb=wb;
out.keys=Object.keys(SD.Q.fromSkill("m5_order",5));out.akeys=SD.Q.fromSkill("m5_order",5).answers;
const les=SD.Lessons.ALL;out.lesStd=Object.keys(les).filter(k=>SD.Q.byId[k]&&SD.Q.byId[k].standard!=les[k].standard);out.les=Object.keys(les).map(k=>k+": "+(les[k].example.prompt||"")+" => "+les[k].example.answer+" ["+(les[k].example.highlight||"")+"]");
await fetch("/sim.json",{method:"POST",body:JSON.stringify(out)});window.__done=1})().catch(e=>{console.error(e);window.__done=1})
