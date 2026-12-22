import json
def seed(grade=3,coins=500,owned=None,settings=None,**kw):
    p={"id":"p1","name":"Maya","grade":grade,"subject":"both","coins":coins,"owned":owned or [],"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}
    p.update(kw); s={"v":3}; s.update(settings or {})
    return {"players":[p],"settings":s}
INIT="window.SD_TOWN_TEST={noIntro:true};window.gt=0;SD.E.onUpdate(d=>{window.gt+=d});window.toasts=[];const ot=SD.UI.toast;SD.UI.toast=function(t){toasts.push([Math.round(gt*10)/10,t]);return ot.apply(this,arguments)};window.vis=id=>{const e=document.getElementById(id);return !!e&&!e.hidden}"
NOR="SD.E.renderer.render=function(){}"
def run(name,steps,sd=None,nor=True,w=1366,h=768,enter=True):
    st=[{"waitFor":"window.SD&&SD.App"},{"wait":800},{"eval":INIT}]
    if nor: st.append({"eval":NOR})
    if enter: st+=[{"eval":"document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1800}]
    json.dump({"w":w,"h":h,"outDir":"shots/review/audit-10","seed":sd or seed(),"steps":st+steps},open(f"/tmp/claude-1000/s/487352783984/scratchpad/10/{name}.json","w"))
