from run import *
import copy
names=["Maya","Bartholomew","Li","Zoe","Christopher J","Ava","Noah","Eli","Ruby","Max","Ivy","Leo","Nora"]
pl=[]
for i,n in enumerate(names):
    q=copy.deepcopy(P); q["id"]="p%d"%i; q["name"]=n; q["grade"]=i%5+1; q["look"]["skin"]=i%8; q["look"]["type"]="girl" if i%2 else "boy"; q["look"]["jacket"]=i%10; q["updatedAt"]=1000-i; pl.append(q)
st=[{"waitFor":"window.SD&&SD.App"},{"wait":3500},{"shot":"01-title-13players.jpg"},{"eval":"document.querySelector('#playerGrid button').click()"},{"wait":1200},{"shot":"03-intro-1.jpg"},{"wait":2500},{"shot":"03-intro-2.jpg"},{"wait":3000},{"shot":"03-intro-3.jpg"},{"wait":3500},{"shot":"03-intro-4.jpg"},{"wait":6000},{"shot":"03-intro-5.jpg"},
 {"log":"SD.App.mode+JSON.stringify(SD.Town.dev.state())"}]
run('b',st,players=pl)
sheet('s.jpg',['01-title-13players.jpg']+['03-intro-%d.jpg'%i for i in range(1,6)])
