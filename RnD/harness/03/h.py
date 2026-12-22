from run import *
from aud import AUD
import copy,sys
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
for grp in (["snowball","sled","fishing"],["cocoa","skating","snowman"],["delivery","bakery","studio"]):
    st=list(HUB)+[{"eval":AUD}]
    for g in grp:
        st+=[{"eval":f"SD.App.startGame('{g}')"},{"waitFor":"SD.Games.running()","timeout":15000}]
        for k,w in enumerate([2500,5000,8000,10000,12000]):
            st+=[{"wait":w},{"shot":f"40-{g}-{k}.jpg"}]
            if k==2: st+=[{"log":"[SD.E.renderer.info.render.calls,SD.E.renderer.info.render.triangles,SD.Q.isOpen()]"},{"eval":f"'{g} '+JSON.stringify(__aud())","print":True}]
        st+=[{"eval":"void SD.Games.finish({title:'Great job!',lines:['You did it!'],coins:12,right:4,total:5})"},{"wait":3000},{"shot":f"41-results-{g}.jpg"},{"eval":"document.querySelector('#resGo').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":1500}]
    run('h_'+grp[0],st,players=[P2])
