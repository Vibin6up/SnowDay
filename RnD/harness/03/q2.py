from run import *
import copy
ids="m1_add20@1 m1_tensones@1 m1_time@1 m1_coins@1 m1_shapes@1 m2_skip@2 m2_placevalue@2 m2_arrays@2 m3_round@3 m3_fractions@3 m3_area@3 m4_fracEquiv@5 m4_fracCompare@4 m4_angles@4 m5_volume@5".split()
P2=copy.deepcopy(P); P2.update(grade=1,coins=200)
st=list(HUB)+[{"eval":"window.__show=function(id,g){SD.Q.cancel();SD.Q.next=()=>SD.Q.fromSkill(id,g);void SD.Q.round({count:3})}"}]
for x in ids:
    i,g=x.split('@'); st+=[{"eval":f"__show('{i}',{g})"},{"wait":1300},{"shot":f"50-q-{i}.jpg"}]
st+=[{"log":"[...document.querySelectorAll('.ans')].map(b=>{const r=b.getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height)+' '+getComputedStyle(b).fontSize})"},
{"eval":"__show('m1_add20',1)"},{"wait":900},{"eval":"(function(){const q=1;const a=[...document.querySelectorAll('.ans')];a[0].click()})()"},{"wait":900},{"shot":"51-q-answered-a.jpg"},{"wait":2500},{"shot":"51-q-answered-a2.jpg"},
{"eval":"__show('m1_add20',1)"},{"wait":900},{"eval":"document.querySelectorAll('.ans')[1].click()"},{"wait":900},{"shot":"51-q-answered-b.jpg"},
{"eval":"__show('m1_add20',1)"},{"wait":900},{"eval":"document.querySelectorAll('.ans')[2].click()"},{"wait":900},{"shot":"51-q-answered-c.jpg"},
{"eval":"SD.save.player.grade=3;__show('m3_area',3)"},{"wait":1200},{"eval":"document.querySelector('#qBoardBtn').click()"},{"wait":1500},{"shot":"52-whiteboard.jpg"},{"log":"document.querySelector('#qBoardBtn').hidden"}]
run('q2',st,players=[P2])
st=list(HUB)+[{"eval":"SD.save.player.grade=4;window.__show=function(id,g){SD.Q.cancel();SD.Q.next=()=>SD.Q.fromSkill(id,g);void SD.Q.round({count:3})}"},{"log":"SD.Q.skills.filter(s=>/^e/.test(s.id)).map(s=>s.id+'@'+s.grades).join(' ')"}]
run('q3',st,players=[P2])
