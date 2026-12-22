from run import *
import copy
H="document.querySelectorAll('#hud,#dock,#soundBtn,.town-pin').forEach(e=>e.style.visibility='hidden')"
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
st=list(HUB)+[{"eval":H},{"eval":"SD.Town.test.cameraLook([1,2.6,-33],[0,2.2,-42])"}]
for d in ["holly","gold","starry","candy"]:
    st+=[{"eval":f"(function(){{const p=SD.save.player;p.porch=Object.assign({{}},p.porch,{{door:'{d}'}});SD.Town.refreshPorch(p)}})()"},{"wait":1500},{"shot":f"13-door-{d}.jpg"}]
st+=[{"eval":"SD.E.applyQuality('low')"},{"eval":"SD.Town.test.cameraLook([-14,3,-22],[-22,3,-30])"},{"wait":1500},{"shot":"14-quality-low.jpg"},{"eval":"SD.E.applyQuality('high')"},{"wait":4000},{"shot":"14-quality-high.jpg"},{"log":"[SD.E.shadows,SD.E.renderer.info.render.calls,SD.E.renderer.info.render.triangles]"},{"eval":"SD.E.applyQuality('auto');SD.E.env('twilight')"},{"wait":2500},{"shot":"14-twilight-street.jpg"},{"eval":"SD.Town.test.cameraLook([0,2,-8],[0,12,40])"},{"wait":2500},{"shot":"14-twilight-sky.jpg"}]
st+=[{"eval":"document.querySelectorAll('#hud,#dock,#soundBtn').forEach(e=>e.style.visibility='')"},{"eval":"SD.Town.test.resetCamera();SD.E.env('midday');SD.Q.next=()=>{const q=SD.Q.fromSkill('m1_add20',1);window.__q=q;return q};void SD.Q.round({count:3})"},{"wait":1500},{"eval":"JSON.stringify(Object.keys(__q))+' '+JSON.stringify(__q.answers).slice(0,200)","print":True},{"eval":"(function(){const m=__q.title.match(/(\\d+) (.) (\\d+)/),v=m[2]==='+'?+m[1]+ +m[3]:m[1]-m[3];const b=[...document.querySelectorAll('.ans')].find(x=>parseInt(x.textContent)===v);b.click();return v})()","print":True},{"wait":350},{"shot":"51-q-correct.jpg"},
{"eval":"SD.Q.cancel();document.querySelector('#homeBtn')&&SD.UI.confirm&&void SD.UI.confirm('Leave this game?','You keep the coins you’ve already earned.','Leave')"},{"wait":700},{"shot":"20-confirm.jpg"},{"eval":"document.querySelector('#cfNo').click();document.querySelector('#accessModal').hidden=false"},{"wait":600},{"shot":"20-access-shell.jpg"}]
run('y',st,players=[P2])
sheet('y1.jpg',["13-door-holly.jpg","13-door-candy.jpg","14-quality-low.jpg","14-quality-high.jpg","14-twilight-street.jpg","14-twilight-sky.jpg","51-q-correct.jpg","20-confirm.jpg"])
