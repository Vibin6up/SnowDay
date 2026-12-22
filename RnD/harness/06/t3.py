import json,sys; from mk import base
S={'free_boots':({},None,"{chase:1}",15),'free_mobile':({},'snowmobile',"{chase:1}",15),'free_wander':({},None,"{chase:0}",15),
'default_avg':({'roamLimit':180},None,"{chase:1,prof:'avg'}",40),'default_farmer':({'roamLimit':180},None,"{chase:1,prof:'farmer'}",30),'default_strong':({'roamLimit':180},None,"{chase:1,prof:'strong'}",30),'default_weak':({'roamLimit':180},None,"{chase:1,prof:'weak'}",30),'exploit':({'roamLimit':180},'snowmobile',"{chase:1,exploit:165}",30)}
n=sys.argv[1]; st,ride,o,m=S[n]
own=['ride:skates','ride:skis','ride:snowboard','ride:snowmobile'] if ride else []
c=base(owned=own,settings=st,ride=ride)
c['steps']+=[{"eval":f"window.__STEP=66;window.__turbo=true;window.__D=0;(async()=>{{const r=await __runTown({o},{m});r.err=__errs.slice(0,10);await __post('town_{n}',r);window.__D=1}})();0"},{"waitFor":"window.__D","timeout":3000000},{"log":"__errs.slice(0,3)"}]
json.dump(c,open(f't3_{n}.json','w'))
