(function(){
const N=400, Q=SD.Q, WB=SD.Whiteboard;
function strip(h){const d=document.createElement('div'); d.innerHTML=String(h||''); d.querySelectorAll('svg').forEach(s=>s.remove()); return d.textContent.replace(/\s+/g,' ').trim();}
const res=[]; 
Q.realSkills().filter(s=>s.subject==='math').forEach(sk=>{ sk.grades.forEach(gr=>{
  const st={id:sk.id,g:gr,iw:sk.inWorld?1:0,n:0,pos:[0,0,0,0],na:{},tl:0,tlMax:0,al:0,alMax:0,el:0,elMin:999,noEx:0,exOnlyAns:0,svg:0,src:{b:0,t:0,s:0,w:0},multi:0,multiShown:0,multiWrong:0,uniq:{},exs:''};
  for(let i=0;i<N;i++){ let q; try{q=sk.make(gr);}catch(e){continue;} if(!q||!q.answers) continue; q.skill=sk.id;q.subject=sk.subject;q.grade=gr; st.n++;
    const ci=q.answers.findIndex(a=>a.correct); st.pos[ci]++; st.na[q.answers.length]=(st.na[q.answers.length]||0)+1;
    const t=String(q.title||''); st.tl+=t.length; st.tlMax=Math.max(st.tlMax,t.length);
    q.answers.forEach(a=>{const L=String(a.text!=null?a.text:strip(a.html)).length; st.al+=L; st.alMax=Math.max(st.alMax,L);});
    const ex=strip(q.explain||''); st.el+=ex.length; st.elMin=Math.min(st.elMin,ex.length); if(!ex) st.noEx++;
    if(/<svg/i.test(q.body||'')) st.svg++;
    st.uniq[t+'|'+strip(q.body).slice(0,40)]=1;
    if(i===0) st.exs=ex.slice(0,150);
    if(sk.subject==='math'){
      const p=WB.parseVerticalMath(q);
      const tt=strip(q.title); const ops=(tt.match(/[+−×÷]/g)||[]).length; const multi=ops>=2; if(multi) st.multi++;
      if(p.kind!=='prompt'){ 
        const pb=WB.parseVerticalMath({body:q.body}), pt=WB.parseVerticalMath({title:q.title});
        if(pb.kind!=='prompt'&&pb.text===p.text) st.src.b++; else if(pt.kind!=='prompt'&&pt.text===p.text) st.src.t++; else { const ps=WB.parseVerticalMath({speak:q.speak}); if(ps.kind!=='prompt'&&ps.text===p.text) st.src.s++; else st.src.w++; }
        if(multi) st.multiShown++;
      }
    }
  }
  st.uniq=Object.keys(st.uniq).length; st.tl=Math.round(st.tl/st.n); st.al=Math.round(st.al/st.n/3.5*10)/10; st.el=Math.round(st.el/st.n);
  res.push(st); });});
window.__h2=res; return res.length; })()
