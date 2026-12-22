from mk import *
run("t2",[{"eval":H},{"eval":"HX.fast(true)"},{"wait":1500},{"eval":"window.SD_DELIVERY_TEST={}"}]+[
 {"eval":"(async()=>{const r=await HX.play('delivery',HX.runner(HX.SK.strong,'delivery'),{max:140});r.st=SD_DELIVERY_TEST.state;r.paused=SD.E.paused;delete r.lines;return JSON.stringify(r)})()","print":True}]*5+[{"eval":"delete window.SD_DELIVERY_TEST"}]+[
 {"eval":"(async()=>{const r=await HX.play('delivery',HX.runner(HX.SK.strong,'delivery'),{max:140});return JSON.stringify(r)})()","print":True}]*3)
