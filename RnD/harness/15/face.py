import json,base64,re
sys=__import__('sys');fd=sys.argv[2];sys.argv=['x','1'];exec(open('/tmp/claude-1000/s/487352783984/scratchpad/15/base.py').read().split('run(st)')[0].replace('int(sys.argv[1])','1'))
J="""(function(){var out={};var B={type:'girl',skin:3,hair:1,hairStyle:'puffs',eyeStyle:'round',mouth:'smile',jacket:5};
var L={a:Object.assign({},B),b:Object.assign({},B,{type:'boy',skin:6,hair:0,mouth:'grin',eyeStyle:'sparkle'}),c:Object.assign({},B,{skin:1,hair:3,mouth:'smile',eyeStyle:'sparkle',type:'boy'}),d:Object.assign({},B,{skin:7,hair:0,mouth:'laugh'})};
for(var k in L){var kid=new SD.Kid.Kid(L[k],{shadow:false});out[k]=kid.faceCv.toDataURL();out[k+'_skin']=SD.Kid.skinTone?0:0;}
out.keys=Object.keys(SD.Kid);out.sk=(SD.Kid.LOOK||{}).skin||(SD.Kid.LOOK||{}).skins;out.st=SD.Kid.LOOK;return JSON.stringify(out)})()"""
s=[{"cdp":["Runtime.evaluate",{"expression":J}],"save":S+"/faces.json"}]
run(s)
v=json.load(open(S+'/faces.json'))['result'].get('value');o=json.loads(v)
for k in 'abcd': open(f'{fd}/face_{k}.png','wb').write(base64.b64decode(o[k].split(',')[1]))
st=o['st'];print({k:([hex(x) for x in st[k]] if isinstance(st[k],list) and isinstance(st[k][0],int) else st[k]) for k in st if k in('skins','skin','skinTones','hairColors','jackets','shirts','pants','boots','mittens','eyeStyles','mouths')})
