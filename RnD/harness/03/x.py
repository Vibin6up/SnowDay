from run import *
import copy
P2=copy.deepcopy(P); P2.update(grade=1,coins=200)
R=lambda c:{"eval":f"__q.answers.find(a=>!!a.correct==={c}).el.click()"}
Q={"eval":"SD.Q.next=()=>{const q=SD.Q.fromSkill('m1_add20',1);window.__q=q;return q};SD.Q.cancel();void SD.Q.round({count:3})"}
st=list(HUB)+[Q,{"wait":1200},R("true"),{"wait":300},{"shot":"51-q-correct.jpg"},{"eval":"SD.Q.cancel()"},
{"eval":"SD.Town.test.place(-24,-14,0)"},{"wait":1200},{"eval":"void SD.Town.test.walkTo([-34,-14])"},{"wait":6000},{"shot":"15-walk-behind-lodge.jpg"},{"log":"JSON.stringify(SD.Town.test.state())"},
{"eval":"void SD.Town.test.walkTo('cocoa')"},{"wait":16000},{"shot":"16-town-card.jpg"},{"wait":3000},{"shot":"16-town-card2.jpg"}]
run('x',st,players=[P2])
