from run import *
from aud import AUD
import copy
click=lambda s:{"eval":f"document.querySelector('{s}').click()"}
P2=copy.deepcopy(P); P2.update(grade=3,coins=20000)
st=list(HUB)+[{"eval":AUD}]
def s(n,*a,w=1200,aud=False):
    global st
    st+=list(a)+[{"wait":w},{"shot":n}]
    if aud: st+=[{"eval":f"'{n} '+JSON.stringify(__aud())","print":True}]
s("20-hub.jpg",aud=1); 
s("30-closet-0.jpg",click('#closetBtn'),w=3500,aud=1)
st+=[{"log":"[...document.querySelectorAll('#ctabs button')].map(b=>b.textContent)"}]
for i in range(1,8): s(f"30-closet-{i}.jpg",{"eval":f"(document.querySelectorAll('#ctabs button')[{i}]||{{click(){{}}}}).click()"},w=1300,aud=1)
st+=[click('#createBack'),{"wait":500},{"eval":"SD.App.mode","print":True},{"waitFor":"SD.App.mode==='hub'","timeout":9000},{"wait":1500}]
s("31-lodge.jpg",{"eval":"SD.App.enterLodge()"},w=5000,aud=1)
st+=[{"log":"[SD.E.renderer.info.render.calls,SD.E.renderer.info.render.triangles]"},{"log":"Object.keys(SD.Lodge)"},{"log":"Object.keys(SD.Lodge.test||{})"}]
run('f',st,players=[P2])
