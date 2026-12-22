import json,sys,subprocess
def run(name,steps,w=480,h=270,grade=3,extra=None,owned=None,out="shots/review/audit-04",timeout=600):
    pl={"id":"p1","name":"Maya","grade":grade,"subject":"both","coins":500,"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}
    if owned: pl["owned"]=owned
    st={"v":3}; st.update(extra or {})
    base=[{"waitFor":"window.SD&&SD.App"},{"wait":1000},{"eval":"window.SD_TOWN_TEST={noIntro:true}"},{"eval":"document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":1500}]
    d={"w":w,"h":h,"outDir":out,"seed":{"players":[pl],"settings":st},"steps":base+steps}
    f=f"/tmp/claude-1000/s/487352783984/scratchpad/04/{name}.json"; json.dump(d,open(f,"w"))
    r=subprocess.run(["python3","tools/shot.py",f],cwd="/run/media/superinodez/SSD1/snow-day/snow-day",capture_output=True,text=True,timeout=timeout)
    print((r.stdout+r.stderr)[-9000:])
H=open("/tmp/claude-1000/s/487352783984/scratchpad/04/harness.js").read()
