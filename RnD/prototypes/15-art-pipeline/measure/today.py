import json,base64,sys
exec(open('/tmp/claude-1000/s/487352783984/scratchpad/15/base.py').read().split('run(st)')[0].replace('int(sys.argv[1])','1'))
J="""(function(){var R=SD.E.renderer,S=new THREE.Scene(),cam=new THREE.PerspectiveCamera(8.6,1500/620,.1,80);SD.E.scene.traverse(function(o){if(o.isLight){var l=o.clone();l.position.copy(o.position);S.add(l)}});
var B={type:'girl',skin:3,hair:0,hairStyle:'puffs',eyeStyle:'round',mouth:'smile',jacket:0,pants:1,boots:0,mittens:2};
var L=[[1,Object.assign({},B,{hat:'earmuffs'})],[1,Object.assign({},B,{type:'boy',hairStyle:'fluffy',skin:1,hair:2,jacket:5})],[3,Object.assign({},B,{hairStyle:'afro',hat:'earmuffs',skin:6,jacket:4})],[5,Object.assign({},B,{type:'boy',hairStyle:'fluffy',hat:'beanie',skin:1,hair:2,jacket:5})],[5,Object.assign({},B,{skin:7,jacket:2,pants:7,mittens:6})]];
var info=[];L.forEach(function(a,i){var k=new SD.Kid.Kid(Object.assign({grade:a[0]},a[1]),{parent:S,shadow:false});k.setGrade(a[0]);k.act=null;k.blinkT=99;k.place((i-2)*1.12,0,.35);k.update(0)});
cam.position.set(0,1.3,16);cam.lookAt(0,1.12,0);var w=1500,h=620,rt=new THREE.WebGLRenderTarget(w,h),buf=new Uint8Array(w*h*4);R.setRenderTarget(rt);R.setClearColor(0xdce7f3,1);R.clear();R.info.reset();R.render(S,cam);R.info.reset();R.clear();R.render(S,cam);var out={calls:R.info.render.calls,tris:R.info.render.triangles};R.readRenderTargetPixels(rt,0,0,w,h,buf);R.setRenderTarget(null);
var c=document.createElement('canvas');c.width=w;c.height=h;var g=c.getContext('2d'),d=g.createImageData(w,h);for(var y=0;y<h;y++)d.data.set(buf.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);g.putImageData(d,0,0);out.png=c.toDataURL();return JSON.stringify(out)})()"""
run([{"cdp":["Runtime.evaluate",{"expression":J}],"save":S+"/today.json"}])
r=json.load(open(S+'/today.json'))['result'];o=json.loads(r['value']) if 'value' in r else print(r);open(S+'/today.png','wb').write(base64.b64decode(o['png'].split(',')[1]));print(o['calls'],o['tris'])
