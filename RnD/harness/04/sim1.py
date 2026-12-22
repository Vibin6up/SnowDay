from mk import *
import sys
own=["ride:skates","ride:skis","ride:snowboard","ride:snowmobile"]
steps=[{"eval":H},{"eval":"HX.fast(true)"},{"wait":1500}]
for tier in ["bunny","pine","peak"]:
    steps.append({"eval":"window.SD_SLED_TEST={tier:'%s'}"%tier})
    for sk in ["idle","weak","avg","strong"]:
        for i in range(2): steps.append({"eval":f"HX.acc('{tier}/{sk}','sled','{sk}',2)"})
        steps.append({"eval":f"'{tier}/{sk} '+JSON.stringify(HX.sum(HX.store['{tier}/{sk}']))","print":True})
for sk in ["idle","weak","avg","strong"]:
    for i in range(2): steps.append({"eval":f"HX.acc('del/{sk}','delivery','{sk}',2)"})
    steps.append({"eval":f"'delivery/{sk} '+JSON.stringify(HX.sum(HX.store['del/{sk}']))","print":True})
run("sim1",steps,owned=own,timeout=3000)
