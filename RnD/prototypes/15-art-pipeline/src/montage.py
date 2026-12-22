"""montage.py IN_DIR OUT_DIR: stack the renders into labelled review sheets (system python + Pillow)"""
import sys; from PIL import Image,ImageDraw,ImageFont
I,O=sys.argv[1]+'/',sys.argv[2]+'/';F=lambda s:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
def stack(rows,out,W=1500):
    ims=[]
    for f,t in rows: im=Image.open(I+f).convert('RGB');ims.append((im.resize((W,int(im.height*W/im.width)),Image.LANCZOS),t))
    o=Image.new('RGB',(W,sum(i.height+44 for i,_ in ims)),'white');y=0;d=ImageDraw.Draw(o)
    for i,t in ims: d.text((14,y+9),t,fill='#23264a',font=F(20));y+=44;o.paste(i,(0,y));y+=i.height
    o.save(O+out,quality=88)
stack([('today.png','TODAY: kid.js, built in the browser (grades 1, 1, 3, 5, 5)'),('kids_lineup.png','PROTOTYPE: Blender-scripted GLB in the same three.js r128 (same grades)')],'compare-today-vs-prototype.jpg')
stack([('kids_push.png','chair_push clip, 4 moments, grades 1 / 3 / 5 / 4 (three.js r128)'),('kids_walk.png','walk clip, 5 moments, grades 1 to 5')],'animation-sheet.jpg')
stack([('heads.png','Fit sheet (Blender): 3 hair styles x cochlear implant / headphones / beanie, front and back'),('kids.png','Grades 1, 1, 3, 5, 5'),('chair.png','Wheelchair, grades 1 / 5 / 3 / 3'),('props.png','Fox pup, bench, lamp, pine')],'contact-sheet.jpg')
