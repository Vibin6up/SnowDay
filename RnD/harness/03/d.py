from run import *
st=list(HUB)
n=[]
for t in ["morning","midday","afternoon","twilight"]:
    st+=[{"eval":f"SD.E.cycleTimeOfDay(false);SD.E.env('{t}')"}]
    for p,e in [("plaza","SD.Town.test.place(6,-16,-0.2)"),("street","SD.Town.test.place(-30,-14,-1.6)")]:
        st+=[{"eval":e},{"wait":2500},{"shot":f"11-tod-{t}-{p}.jpg"}]; n.append(f"11-tod-{t}-{p}.jpg")
st+=[{"log":"[SD.E.weather,SD.E.quality,SD.E.fx]"},{"eval":"SD.Town.lookUp(true)"},{"wait":2500},{"shot":"11-lookup-twilight.jpg"},{"eval":"SD.Town.lookUp(false)"},
{"eval":"SD.E.env('midday');SD.Town.test.squall()"},{"wait":6000},{"shot":"11-squall.jpg"},{"eval":"SD.Town.test.endSquall()"},{"wait":1500},{"eval":"SD.Town.test.santa()"},{"wait":3500},{"shot":"11-santa.jpg"}]
run('d',st)
sheet('d1.jpg',n); sheet('d2.jpg',["11-lookup-twilight.jpg","11-squall.jpg","11-santa.jpg","10-town-plaza-n.jpg"])
from PIL import Image
import glob,os
d='/run/media/superinodez/SSD1/snow-day/snow-day/shots/review/audit-03/'
for f in sorted(glob.glob(d+'1*.jpg'))+[d+'01-title-empty.jpg']:
    im=Image.open(f).convert('L').resize((342,192)); px=list(im.crop((0,25,342,170)).getdata()); print(os.path.basename(f), 'clip>=250: %d%%  >=235: %d%%'%(100*sum(p>=250 for p in px)/len(px),100*sum(p>=235 for p in px)/len(px)))
