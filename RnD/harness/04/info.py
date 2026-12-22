from mk import *
own=["ride:skates","ride:skis","ride:snowboard","ride:snowmobile"]
S=[{"eval":"""window.I=()=>{const r=SD.E.renderer.info;return [r.render.calls,r.render.triangles,r.memory.geometries,r.memory.textures].join('/')+' b:'+['actions','banner'].map(i=>{const b=document.getElementById(i).getBoundingClientRect();return i+' '+[b.left,b.top,b.width,b.height].map(Math.round)}).join(' ')};
window.pq=(g)=>{const p=SD.save.player,og=p.grade;const o={};p.grade=g;['math','ela'].forEach(s=>{p.subject=s;o[s]=SD.Q.pool({inWorld:true}).length+'of'+SD.Q.pool({}).length;const w=[],n=[];for(let i=0;i<150;i++){const q=SD.Q.next({inWorld:true});w.push(q.title.split(/\\s+/).length);n.push(q.answers.length);}w.sort((a,b)=>a-b);o[s]+=' words med '+w[75]+' p90 '+w[135]+' max '+w[149]+' ans '+(n.reduce((a,b)=>a+b)/150).toFixed(1);});p.grade=og;p.subject='both';return JSON.stringify(o)};SD.Remediation.maybeShow=()=>Promise.resolve(false);setInterval(()=>SD.App.resetRoam(),500);1"""}]
for g in range(1,6): S.append({"log":f"pq({g})"})
for g,w in [("sled",14000),("snowball",9000),("skating",7000),("delivery",13000),("fishing",7000)]:
    if g=="snowball": S+= [{"eval":"SD.App.startGame('snowball')"},{"waitFor":"document.querySelector('#actions button')"},{"wait":2500},{"eval":"document.querySelector('#actions button').click()"},{"wait":12000}]
    else: S+=[{"eval":f"SD.App.startGame('{g}')"},{"wait":w}]
    S+=[{"log":"I()"},{"eval":"SD.Games.quit()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":2500}]
# touch taps + keyboard-only fishing
S+=[{"eval":"window.QQ=null;const n0=SD.Q.next;SD.Q.next=function(o){return window.QQ=n0.call(SD.Q,o)};window.RC=[];const r0=SD.Q.record;SD.Q.record=function(a,b,c,d){RC.push(b);return r0.call(SD.Q,a,b,c,d)};SD.App.startGame('fishing')"},{"waitFor":"window.QQ","timeout":30000},{"wait":2000},{"eval":"document.body.focus()"}]
for k in ["Tab","Tab","Tab","Tab","Enter","ArrowLeft","ArrowRight"," ","Enter"]: S.append({"key":k})
S+=[{"wait":2500},{"log":"'active '+(document.activeElement.id||document.activeElement.textContent)+' actions '+document.querySelector('#actions').textContent+' recs '+RC.length+' confirm '+!document.getElementById('confirm').hidden+' mode '+SD.App.mode"},{"shot":"fish-4-keys.jpg"}]
run("info",S,w=1366,h=768,owned=own,timeout=900)
