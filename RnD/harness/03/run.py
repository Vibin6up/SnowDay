import json,sys,subprocess,os
S='/tmp/claude-1000/s/487352783984/scratchpad/03/'
P={"id":"p1","name":"Maya","grade":1,"subject":"both","coins":500,"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}
def run(name,steps,w=1366,h=768,players=None,settings=None,**k):
    players=[P] if players is None else players
    st={"roamLimit":0,"unlockAllGames":True,"timeOfDay":"midday","v":3}; st.update(settings or {})
    c={"w":w,"h":h,"outDir":"shots/review/audit-03","seed":{"players":players,"settings":st},"steps":steps}; c.update(k)
    f=S+name+'.json'; json.dump(c,open(f,'w'))
    r=subprocess.run(['python3','tools/shot.py',f],capture_output=True,text=True,cwd='/run/media/superinodez/SSD1/snow-day/snow-day')
    print((r.stdout+r.stderr)[-5000:])
HUB=[{"waitFor":"window.SD&&SD.App"},{"wait":1000},{"eval":"window.SD_TOWN_TEST={noIntro:true}"},{"eval":"document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":20000},{"wait":3000}]
def sheet(out,names,cols=2,w=900):
    from PIL import Image
    d='/run/media/superinodez/SSD1/snow-day/snow-day/shots/review/audit-03/'
    ims=[Image.open(d+n) for n in names]
    ims=[i.resize((w,int(i.height*w/i.width))) for i in ims]
    hh=max(i.height for i in ims); rows=-(-len(ims)//cols)
    o=Image.new('RGB',(w*cols,hh*rows))
    for k,i in enumerate(ims): o.paste(i,((k%cols)*w,(k//cols)*hh))
    o.save(S+out,quality=85)
