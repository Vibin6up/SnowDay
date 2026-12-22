from run import *
from aud import AUD
import copy
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
st=list(HUB)+[{"eval":AUD},{"eval":"void SD.Remediation.openLesson('m3_area',3)"},{"wait":2500},{"shot":"20-remediation.jpg"},{"eval":"'x '+JSON.stringify(__aud())","print":True}]
run('t',st,players=[P2])
sheet('t.jpg',['16-town-card.jpg','20-remediation.jpg'],w=800)
