from mk import *
own=["ride:skates","ride:skis","ride:snowboard","ride:snowmobile"]
B=open("bots2.js").read()
steps=[{"eval":H},{"eval":B},{"eval":"HX.fast(true)"},{"wait":1500}]
for k,c in [("idle",0),("idle",5),("weak",2),("avg",4),("strong",5),("space",5),("mash",5),("mash",0)]:
    steps.append({"eval":f"HX.snowRun('{k}',{c},3)","print":True})
for n,s in [("weak","{acc:.45,read:9}"),("avg","{acc:.72,read:7,greed:1}"),("strong","{acc:.95,read:5,greed:1}")]:
    steps.append({"eval":f"HX.skateRun({s},4)","print":True})
steps.append({"eval":"HX.skateRun({farm:1,read:1,acc:1},1,300)","print":True})
run("sim2",steps,owned=own,timeout=3000)
