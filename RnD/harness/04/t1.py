from mk import *
run("t1",[{"eval":H,"print":True},{"eval":"HX.fast(true)"},
 {"eval":"(async()=>{const t=performance.now();const r=await HX.play('sled',HX.runner(HX.SK.strong,'sled'));r.real=Math.round(performance.now()-t);return JSON.stringify(r)})()","print":True},
 {"eval":"(async()=>{const r=await HX.play('delivery',HX.runner(HX.SK.strong,'delivery'));return JSON.stringify(r)})()","print":True}])
