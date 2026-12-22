from run import *
import copy
click=lambda s:{"eval":f"document.querySelector('{s}').click()"}
P2=copy.deepcopy(P); P2.update(grade=3,coins=20000)
SH="window.__show=function(id,g){SD.Q.cancel();SD.Q.next=()=>SD.Q.fromSkill(id,g);void SD.Q.round({count:3})}"
st=[{"waitFor":"window.SD&&SD.App"},{"wait":2500}]
sz=[(1024,768,"1024x768"),(768,1024,"768x1024"),(1280,585,"1280x585"),(853,390,"853x390"),(1920,1080,"1920x1080")]
def alls(tag,steps=[],w=1200):
    global st
    for a,b,n in sz: st+=[{"size":[a,b]},{"wait":w}]+[{"shot":f"60-{tag}-{n}.jpg"}]
alls("title"); st+=[{"size":[1366,768]}]+HUB[2:]+[{"eval":SH}]
alls("hub")
st+=[click('#mapBtn')]; alls("map",w=700); st+=[click('#tmClose')]
st+=[{"eval":"__show('m1_add20',1)"}]; alls("q",w=700); st+=[{"eval":"SD.Q.cancel()"},{"size":[1366,768]}]
st+=[click('#closetBtn'),{"wait":3500}]; alls("closet",w=1000)
run('z',st,players=[P2])
