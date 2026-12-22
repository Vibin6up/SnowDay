from run import *
import copy
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
st=list(HUB)+[{"eval":"SD.Town.test.teleport('cocoa',8)"},{"wait":800},{"eval":"void SD.Town.test.walkTo('cocoa')"},{"wait":9000},{"shot":"16-town-card.jpg"},{"log":"[SD.Town.test.state().card,document.querySelector('#townCard').hidden]"},{"eval":"document.querySelector('#tcNo').click()"},
{"eval":"void (SD.Remediation.open||SD.Remediation.openModal||SD.Remediation.show||(()=>0))('m3_area',3)","print":True},{"wait":1500},{"shot":"20-remediation.jpg"},{"log":"Object.keys(SD.Remediation)"}]
run('u',st,players=[P2])
st=list(HUB)+[{"eval":"window.__q=null;SD.Q.next=()=>{const q=SD.Q.fromSkill('m1_add20',1);__q=q;return q};void SD.Q.round({count:3})"},{"wait":900},{"eval":"__q.answers.find(a=>!a.correct).el.click()"},{"wait":800},{"log":"['qCard','qFeed','qNext','qBody'].map(i=>{const r=document.getElementById(i).getBoundingClientRect();return i+' '+Math.round(r.top)+'-'+Math.round(r.bottom)}).join(', ')+' vh '+innerHeight"}]
for h in (585,625,657,700): run('u2',st,h=h,players=[P2])
