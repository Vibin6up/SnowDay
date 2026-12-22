import json; from mk import base
c=base(); js="""SD.Town.exit();SD.Hub.exit();window.__STEP=50;window.__botOn=true;window.__turbo=true;window.__R=[];window.__D=0;(async()=>{
for(let i=0;i<14;i++){const p=__runGames('sled','farmer',1,'peak',200);const r=(await p)[0];r.dbg=window.__dbg;__R.push(r);if(r.t>199){break}}
window.__D=1})();setInterval(()=>{window.__dbg={paused:SD.E.paused,time:SD.E.time,wb:SD.Whiteboard.isOpen&&SD.Whiteboard.isOpen(),vis:[...document.querySelectorAll('.screen,.card,section')].filter(e=>e.id&&e.getClientRects().length).map(e=>e.id),st:window.SD_SLED_TEST&&SD_SLED_TEST.state,cur:SD.Games.current()}},5000);0"""
c['steps']+=[{"eval":js},{"waitFor":"window.__D","timeout":900000},{"log":"__R.map(r=>[r.t,r.coins,r.n])"},{"log":"__R[__R.length-1].dbg"},{"log":"__errs"},{"shot":"stall.jpg"}]
json.dump(c,open('t5.json','w'))
