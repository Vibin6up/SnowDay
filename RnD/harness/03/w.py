from run import *
from aud import AUD
import copy
click=lambda s:{"eval":f"document.querySelector('{s}').click()"}
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
S=lambda i,g:{"eval":f"SD.Q.cancel();SD.Q.next=()=>{{const q=SD.Q.fromSkill('{i}',{g});window.__q=q;return q}};void SD.Q.round({{count:3}})"}
W={"eval":"__q.answers.find(a=>!a.correct).el.click()"}
st=[{"shot":"00-load-early.jpg"}]+HUB+[{"eval":AUD},S('m1_add20',1),{"wait":1200},{"shot":"61-q-1366x625.jpg"},W,{"wait":900},{"shot":"61-q-wrong-1366x625.jpg"},
{"log":"(function(){const c=document.querySelector('#qCard').getBoundingClientRect(),f=document.querySelector('#qFeed').getBoundingClientRect(),n=document.querySelector('#qNext').getBoundingClientRect(),b=document.querySelector('#qBody');return [innerHeight,c.top,c.bottom,f.top,f.bottom,n.top,n.bottom,b.clientHeight,b.scrollHeight].map(Math.round)})()"},
S('m3_area',3),{"wait":1000},click('#qBoardBtn'),{"wait":1200},{"shot":"61-board-1366x625.jpg"},{"log":"(function(){const r=document.querySelector('#mbCanvas').getBoundingClientRect();return [r.width,r.height].map(Math.round)})()"},
{"eval":"SD.Whiteboard.close();SD.Q.cancel()"},{"eval":"void SD.Town.test.walkTo('rideshop')"},{"waitFor":"SD.Town.test.state().card","timeout":25000},{"wait":1500},{"shot":"16-town-card.jpg"},{"eval":"document.querySelector('#tcNo').click()"},
{"size":[1366,768]},{"wait":800},{"eval":"void SD.Town.test.walkTo('rideshop')"},{"wait":3000},{"shot":"16-town-card-768.jpg"}]
run('w',st,h=625,players=[P2],loadWait=150)
