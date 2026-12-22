import json,subprocess,sys
REPO="/run/media/superinodez/SSD1/snow-day/snow-day"
LOOK={"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}
def seed(access=None,grade=3,name="Maya",**settings):
    p={"id":"p1","name":name,"grade":grade,"subject":"both","coins":5000,"look":LOOK,"access":access or {}}
    return {"players":[p],"settings":settings}
def run(name,steps,sd=None,w=1366,h=600,timeout=600,**kw):
    d={"w":w,"h":h,"outDir":"shots/review/audit-14","steps":steps}
    if sd is not None: d["seed"]=sd
    d.update(kw)
    f=f"/tmp/claude-1000/s/487352783984/scratchpad/14/{name}.json"
    json.dump(d,open(f,"w"))
    r=subprocess.run(["timeout",str(timeout),"python3","tools/shot.py",f],cwd=REPO,capture_output=True,text=True)
    return r.stdout+r.stderr
START=[{"waitFor":"window.SD&&SD.App"},{"wait":800},{"eval":"window.SD_TOWN_TEST={noIntro:true}"}]
ENTER=START+[{"eval":"document.querySelector('#playerGrid button').click()"},{"waitFor":"SD.App.mode==='hub'","timeout":30000},{"wait":1500}]
PROBE=r"""window.P=(tag)=>{const W=innerWidth,H=innerHeight;const vis=e=>{if(!e.offsetParent&&getComputedStyle(e).position!=='fixed')return false;const s=getComputedStyle(e);const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&s.visibility!=='hidden'&&+s.opacity>0.05&&!e.closest('[hidden]')};
 const els=[...document.querySelectorAll('button,input,select')].filter(vis).filter(e=>{let p=e;while(p){if(p.id==='qCard'&&!p.classList.contains('open'))return false;p=p.parentElement}return true});
 const off=[],small=[];for(const e of els){const r=e.getBoundingClientRect();const n=(e.id||e.getAttribute('aria-label')||e.textContent||e.className).trim().slice(0,22);
  let sc=false,p=e.parentElement;while(p&&p!==document.body){const s=getComputedStyle(p);if(/auto|scroll/.test(s.overflowY+s.overflowX)&&(p.scrollHeight>p.clientHeight+2||p.scrollWidth>p.clientWidth+2)){sc=true;break}p=p.parentElement}
  if(r.right>W+2||r.bottom>H+2||r.left<-2||r.top<-2)off.push(n+(sc?'(scroll)':'(CUT)'));
  if(r.width<44||r.height<44)small.push(n+' '+Math.round(r.width)+'x'+Math.round(r.height));}
 const scr=[...document.querySelectorAll('.card,.settings-scroll,.cpages,#qCard,.q-body,.q-answers')].filter(vis).filter(e=>e.id!=='qCard'||e.classList.contains('open')).filter(e=>e.scrollHeight>e.clientHeight+4||e.scrollWidth>e.clientWidth+4).map(e=>(e.id||e.className.split(' ').join('.')).slice(0,30)+' '+e.scrollWidth+'/'+e.clientWidth+'x'+e.scrollHeight+'/'+e.clientHeight);
 const fs=s=>{const e=[...document.querySelectorAll(s)].find(vis);return e?Math.round(parseFloat(getComputedStyle(e).fontSize)):null};
 return tag+' | n='+els.length+' off=['+off.slice(0,8).join('; ')+'] small='+small.length+'['+small.slice(0,4).join('; ')+'] scroll=['+scr.slice(0,4).join('; ')+'] font q='+fs('#qTitle')+' ans='+fs('.ans')+' chip='+fs('.chip')+' town='+fs('.town-btn')+' banner='+fs('#bannerText')};"""
def L(tag): return {"eval":f"P('{tag}')","print":True}
def card(skill,g=3): return [{"eval":f"window.__n=window.__n||SD.Q.next;SD.Q.next=()=>SD.Q.fromSkill('{skill}',{g});SD.Q.round({{count:1}});1"},{"wait":900}]
CLOSE=[{"eval":"SD.Q.cancel();SD.Q.next=window.__n;SD.Access.stopScan();1"},{"wait":500}]
