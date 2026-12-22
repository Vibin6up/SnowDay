(async function(){
SD.A.on=false; try{SD.E.renderer.setPixelRatio(0.25)}catch(e){}; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); const out=[];
const sk=SD.Q.realSkills().filter(s=>s.subject==='math');
for(const s of sk){ for(const g of s.grades){ if(g<2) continue;
  let hs=[],cs=[],ov=0;
  for(let k=0;k<1;k++){
    SD.Q.cancel(); SD.save.player.grade=g; SD.save.settings.skills={}; SD.Q.realSkills().forEach(x=>SD.save.settings.skills[x.id]=(x.id===s.id));
    SD.Q.round({count:1}); await sleep(380);
    const b=document.getElementById('qBoardBtn'); if(b.hidden){continue;} b.click(); await sleep(420);
    const card=document.getElementById('qCard').getBoundingClientRect(), cv=document.getElementById('mbCanvas').getBoundingClientRect(), bd=document.getElementById('mathBoard').getBoundingClientRect();
    hs.push(Math.round(card.height)); cs.push(Math.round(cv.height)); if(bd.bottom>card.top+2) ov=Math.max(ov,Math.round(bd.bottom-card.top));
    SD.Whiteboard.close();
  }
  out.push([s.id,g,Math.max.apply(null,hs),Math.min.apply(null,cs),ov]);
}}
SD.Q.cancel(); window.__h3=out; return out.length; })()
