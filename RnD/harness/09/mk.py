import json,sys
S='/tmp/claude-1000/s/487352783984/scratchpad/09/'
def seed(**k):
    return {"players":[{"id":"p1","name":"Maya","grade":3,"subject":"both","coins":500,"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"},**k}],"settings":{}}
def cfg(steps,name,sd=None,**k):
    pre=[{"waitFor":"window.SD&&SD.App&&SD.A"},{"wait":1200},{"eval":open(S+'lib.js').read()},{"eval":"window.SD_TOWN_TEST={noIntro:true}"},{"eval":"SD.A.unlock()"}]
    json.dump({"w":1366,"h":768,"outDir":S,"args":["--autoplay-policy=no-user-gesture-required"],"seed":sd or seed(),"steps":pre+steps,**k},open(S+name+'.json','w'))
