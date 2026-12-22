import json,sys
js=open(sys.argv[1]).read()
var=sys.argv[2]; nlines=int(sys.argv[3]); extra=json.loads(sys.argv[4]) if len(sys.argv)>4 else {}
steps=[{"waitFor":"window.SD&&SD.App"},{"wait":800},{"eval":"window.SD_TOWN_TEST={noIntro:true}"},
 {"eval":"document.querySelector('#playerGrid button').click()"},
 {"waitFor":"SD.App.mode==='hub'","timeout":15000},{"wait":1500},
 {"eval":js,"print":True},{"eval":"window.__s=btoa(unescape(encodeURIComponent(JSON.stringify(%s))));window.__s.length"%var,"print":True}]
for i in range(nlines): steps.append({"log":"__s.slice(%d,%d)"%(i*340,(i+1)*340)})
cfg={"w":1366,"h":768,"outDir":"shots/review/audit-07",
 "seed":{"players":[{"id":"p1","name":"Maya","grade":3,"subject":"both","coins":500,"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}],"settings":{}},
 "steps":steps}
cfg.update(extra)
json.dump(cfg,open(sys.argv[1]+".json","w"))
