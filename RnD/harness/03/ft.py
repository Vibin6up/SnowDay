from run import *
import copy
P2=copy.deepcopy(P); P2.update(grade=3,coins=200)
st=list(HUB)+[{"eval":"void SD.UI.showResults({title:'x'})"}]
# close-ups of props, hud hidden
H="document.querySelectorAll('#hud,#dock,#soundBtn,.town-pin').forEach(e=>e.style.visibility='hidden')"
st=list(HUB)+[{"eval":H}]
for n,p,l in [("tree","[4,3,-6]","[0,5,4]"),("pathedge","[0,2.2,-26]","[5,0,-18]"),("creek","[26,3,36]","[34,0,30]"),("mountains","[0,8,0]","[60,16,40]"),("lamp","[8,3.2,-8]","[12,2.6,-2]"),("lodge","[-20,3,8]","[-26,3,-4]"),("housefront","[4,3,-30]","[0,3,-42]"),("pines","[-14,3,-22]","[-22,3,-30]")]:
    st+=[{"eval":f"SD.Town.test.cameraLook({p},{l})"},{"wait":1500},{"shot":f"12-close-{n}.jpg"}]
run('ft',st,players=[P2])
sheet('ft.jpg',["12-close-%s.jpg"%n for n in "tree pathedge creek mountains lamp lodge housefront pines".split()])
