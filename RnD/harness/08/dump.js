(async()=>{const N=500;const meta=[];const names="Mia Leo Ava Noah Zoe Sam Maya Eli Ruby Omar Lily Jack Nora Ben Aria Max Ella Luis Ivy Kai Grace Theo Hana Owen Sofia Jamal Priya Diego Chloe Finn Amara Ezra Rosa Milo Lena Caleb".split(" ");
const nre=new RegExp("\\b("+names.join("|")+")\\b","g");
const norm=s=>String(s).replace(nre,"N").replace(/\b(she|he)\b/gi,"HE").replace(/\b(her|his|him)\b/gi,"HIS").replace(/[\p{Extended_Pictographic}\uFE0F]/gu,"");
const d=document.createElement("div");const txt=h=>String(h||"").replace(/<[^>]*>/g," ");
for(const s of SD.Q.realSkills()){meta.push({id:s.id,name:s.name,subject:s.subject,grades:s.grades,standard:s.standard,group:s.group,inWorld:s.inWorld});
 for(const g of s.grades){await new Promise(r=>setTimeout(r,30));const out=[];const e0=(window.__sdlog||[]).length;for(let i=0;i<N;i++){let q;try{q=s.make(g)}catch(e){out.push({err:String(e)});continue}
  out.push({t:q.title,s:q.speak,sc:q.speakChoices,b:q.body||"",bt:txt(q.body),e:q.explain,es:q.explainSay,keys:Object.keys(q),a:q.answers.map(a=>({t:a.text,v:a.value,c:!!a.correct,h:a.html,say:a.say,cs:SD.Q.choiceSay(a)}))})}
  await fetch("/"+s.id+"_g"+g+".json",{method:"POST",body:JSON.stringify(out)});
  // uniqueness
  const cnt=new Map();const M=6000;for(let i=0;i<M;i++){const q=s.make(g);const c=q.answers.find(a=>a.correct);const k=norm(q.title+"|"+txt(q.body)+"|"+c.text);cnt.set(k,(cnt.get(k)||0)+1)}
  let sum2=0;cnt.forEach(v=>sum2+=(v/M)**2);
  // first repeat distance, simulated 300 runs in a fresh sequence
  let ds=[];for(let r=0;r<25;r++){const seen=new Set();let n=0;for(;;){const q=s.make(g);n++;const c=q.answers.find(a=>a.correct);const k=norm(q.title+"|"+txt(q.body)+"|"+c.text);if(seen.has(k)||n>=250)break;seen.add(k)}ds.push(n)}ds.sort((a,b)=>a-b);
  meta[meta.length-1]["u"+g]=[cnt.size,Math.round(1/sum2),ds[12]];
 }}
 await fetch("/meta.json",{method:"POST",body:JSON.stringify(meta)});
 window.__done=1})()
