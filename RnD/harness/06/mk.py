import json,sys
def base(grade=3,coins=0,owned=None,settings=None,ride=None):
    eq={'ride':ride} if ride else {}
    st={'v':3,'sound':False,'music':False,'roamLimit':0,'quality':'low'}; st.update(settings or {})
    return {"w":1000,"h":600,"outDir":".","loadWait":4000,"seed":{"players":[{"id":"p1","name":"Maya","grade":grade,"subject":"both","coins":coins,"owned":owned or [],"equip":eq,"look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}],"settings":st},
    "steps":[{"waitFor":"window.SD&&SD.App&&window.__runGames","timeout":20000},{"wait":1500},{"eval":"window.SD_TOWN_TEST={noIntro:true}"},{"eval":"__hook()"},{"eval":"document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":30000},{"wait":2500}]}
