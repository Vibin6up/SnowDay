from run import *
from aud import AUD
import copy
click=lambda s:{"eval":f"document.querySelector('{s}').click()"}
P2=copy.deepcopy(P); P2.update(grade=3,coins=20000)
st=list(HUB)+[{"eval":AUD},click('#closetBtn'),{"wait":3500}]
def s(n,*a,w=1200,aud=False):
    global st
    st+=list(a)+[{"wait":w},{"shot":n}]
    if aud: st+=[{"eval":f"'{n} '+JSON.stringify(__aud())","print":True}]
for i in (8,9): s(f"30-closet-{i}.jpg",{"eval":f"document.querySelectorAll('#ctabs button')[{i}].click()"},w=1300)
st+=[click('#createBack'),{"waitFor":"SD.App.mode==='hub'","timeout":9000},{"wait":1500},{"eval":"SD.App.enterLodge()"},{"wait":4000}]
for i in ["suits","pets","emotes","rides","porch","cocoa","jingle","lounge"]:
    s(f"31-lodge-{i}.jpg",{"eval":f"void SD.Lodge.test.go('{i}')"},w=4500)
    st+=[{"eval":"(function(){const c=document.querySelector('#create');if(c&&!c.hidden)document.querySelector('#createBack').click();return !c.hidden})()","print":True},{"wait":900}]
run('g',st,players=[P2])
