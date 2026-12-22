(function(){
const N = window.__N || 300;
const WB = SD.Whiteboard, Q = SD.Q;
const cv = document.createElement('canvas'); const g2 = cv.getContext('2d');
function clean(html){ if(!html) return ''; let s=String(html).replace(/<svg[\s\S]*?<\/svg>/gi,' ');
  s=s.replace(/<span[^>]*flex-direction:column[^>]*>\s*<span[^>]*>([^<]+)<\/span>\s*<span[^>]*border-top[^>]*><\/span>\s*<span[^>]*>([^<]+)<\/span>\s*<\/span>/gi,' $1/$2 ');
  s=s.replace(/<[^>]+>/g,' ').replace(/&minus;|&#8722;/gi,'−').replace(/&times;/gi,'×').replace(/&divide;/gi,'÷').replace(/&nbsp;/gi,' ').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&amp;/gi,'&'); return s.replace(/\s+/g,' ').trim(); }
function num(s){ if(s==null) return NaN; s=String(s).replace(/[$,¢\s]/g,''); if(/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s); const m=/^(\d+)\/(\d+)$/.exec(s); if(m) return (+m[1])/(+m[2]); return NaN; }
function evalParsed(p){
  if(p.kind==='vertical'){ const a=num(p.a), b=num(p.b); if(p.op==='+') return {v:a+b}; if(p.op==='−') return {v:a-b}; if(p.op==='×') return {v:a*b}; }
  if(p.kind==='division'){ const a=num(p.dividend), b=num(p.divisor); return {v:a/b, q:Math.floor(a/b), r:a%b}; }
  if(p.kind==='fraction'){ const a=num(p.a), b=num(p.b); const v= p.op==='+'?a+b: p.op==='−'?a-b: p.op==='×'?a*b: a/b; return {v}; }
  return null; }
function truncated(text){ const w=936-8, h=230; const fs=Math.max(17,Math.min(24,Math.round(h*0.09))); g2.font='700 '+fs+'px "Andika", "Trebuchet MS", sans-serif';
  const words=String(text||'').split(/\s+/).filter(Boolean), maxW=w-32; let lines=0, cur=''; words.forEach(wd=>{const c=cur?cur+' '+wd:wd; if(g2.measureText(c).width<=maxW||!cur) cur=c; else {lines++; cur=wd;}}); if(cur) lines++; return lines>2; }
const out=[]; const pos={2:[0,0],3:[0,0,0],4:[0,0,0,0]}; 
Q.realSkills().filter(s=>s.subject==='math').forEach(sk=>{ sk.grades.forEach(gr=>{
  const st={id:sk.id,g:gr,n:0,canShow:0,prompt:0,trunc:0,match:0,mis:0,frac:0,fracMis:0,nonNum:0,ex:[],pex:[]};
  for(let i=0;i<N;i++){ let q; try{ q=sk.make(gr);}catch(e){continue;} if(!q||!q.answers) continue; q.skill=sk.id;q.subject='math';q.grade=gr; st.n++;
    if(WB.canShow(q)) st.canShow++;
    const ci=q.answers.findIndex(a=>a.correct); if(pos[q.answers.length]) pos[q.answers.length][ci]++;
    const ca=q.answers[ci]; const cText=ca.text!=null?String(ca.text):clean(ca.html||''); const cv2=typeof ca.value==='number'?ca.value:num(cText);
    const p=WB.parseVerticalMath(q);
    if(p.kind==='prompt'){ st.prompt++; if(truncated(p.text)) st.trunc++; if(st.pex.length<1) st.pex.push(clean(q.title)+' ¦ '+clean(q.body).slice(0,60)+' ¦ ans '+cText); continue; }
    const r=evalParsed(p); let ok=false;
    if(isNaN(cv2)){ const rt=/(\d+)\s*R\s*(\d+)/i.exec(cText); if(rt && p.kind==='division') ok=(r.q===+rt[1]&&r.r===+rt[2]); else st.nonNum++; }
    else ok=Math.abs(r.v-cv2)<1e-6;
    if(p.kind==='fraction'){ st.frac++; if(!ok) st.fracMis++; }
    if(ok) st.match++; else { st.mis++; if(st.ex.length<3) st.ex.push(clean(q.title)+' ¦ '+clean(q.body).slice(0,70)+' ⇒ board: '+p.text+' ['+p.kind+'] ¦ ans '+cText); }
  }
  out.push(st); }); });
window.__wb={out,pos}; return out.length; })()
