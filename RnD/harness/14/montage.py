import sys
from PIL import Image, ImageDraw
out,cols,*files=sys.argv[1:]; cols=int(cols)
d="/run/media/superinodez/SSD1/snow-day/snow-day/shots/review/audit-14/"
ims=[Image.open(d+f).convert("RGB") for f in files]
w,h=ims[0].size; s=660/w; tw,th=660,int(h*s)
rows=(len(ims)+cols-1)//cols
M=Image.new("RGB",(tw*cols,(th+18)*rows),"black"); D=ImageDraw.Draw(M)
for i,(im,f) in enumerate(zip(ims,files)):
    x,y=(i%cols)*tw,(i//cols)*(th+18); M.paste(im.resize((tw,th)),(x,y+18)); D.text((x+4,y+4),f,fill="white")
M.save("/tmp/claude-1000/s/487352783984/scratchpad/14/"+out,quality=80)
