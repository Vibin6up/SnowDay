(function(){
var F=window.__F={on:false,n:0,ft:0,rt:0,rtt:0,rc:0,max:0,s:[]};
var raf=window.requestAnimationFrame.bind(window);
window.requestAnimationFrame=function(cb){return raf(function(t){var r0=F.rt,c0=F.rc,a=performance.now();cb(t);var d=performance.now()-a;if(F.on&&F.rc>c0){F.n++;F.ft+=d;F.rtt+=F.rt-r0;if(d>F.max)F.max=d;F.s.push(d)}})};
var M=window.M={};
M.hook=function(){if(M._h)return;M._h=1;var r=SD.E.renderer,orig=r.render.bind(r);r.render=function(a,b){var t=performance.now();orig(a,b);F.rt+=performance.now()-t;F.rc++}};
M.pin=function(q){SD.E.applyQuality(q||'auto');if(!q||q==='auto')SD.E.quality='pinned';return SD.E.renderer.getPixelRatio()};
M.heap=function(){try{if(window.gc)gc()}catch(e){}return performance.memory?Math.round(performance.memory.usedJSHeapSize/10485.76)/100:-1};
M.info=function(){var i=SD.E.renderer.info;return {calls:i.render.calls,tris:i.render.triangles,points:i.render.points,geos:i.memory.geometries,texs:i.memory.textures,progs:i.programs?i.programs.length:-1}};
M.time=function(ms){M.hook();return new Promise(function(res){var h0=M.heap();F.n=0;F.ft=0;F.rtt=0;F.max=0;F.s=[];F.on=true;var t0=performance.now();setTimeout(function(){F.on=false;var wall=performance.now()-t0;var s=F.s.slice().sort(function(a,b){return a-b});var h1=performance.memory?Math.round(performance.memory.usedJSHeapSize/10485.76)/100:-1;
 res({frames:F.n,fpsSw:Math.round(F.n/wall*1000),frame:+(F.ft/F.n).toFixed(2),render:+(F.rtt/F.n).toFixed(2),update:+((F.ft-F.rtt)/F.n).toFixed(2),p95:+(s[Math.floor(s.length*0.95)]||0).toFixed(1),max:+F.max.toFixed(1),heapStart:h0,heapEnd:h1,allocKBperFrame:Math.round((h1-h0)*1024/Math.max(1,F.n))})},ms)})};
M.scene=function(topN){
 var T=THREE,E=SD.E,cam=E.camera;cam.updateMatrixWorld();
 var fr=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
 var st={objs:0,draw:0,vis:0,inFr:0,tris:0,frTris:0,inst:0,instCount:0,skinned:0,points:0,sprites:0,lines:0,transp:0,transpFr:0,cast:0,lights:0,dbl:0,matTypes:{},frMatTypes:{}};
 var mats=new Set(),geos=new Set(),frMats=new Set(),frGeos=new Set(),list=[],texs=new Set();
 function vis(o){for(var p=o;p;p=p.parent)if(!p.visible)return false;return true}
 E.scene.traverse(function(o){st.objs++;if(o.isLight)st.lights++;
  if(!(o.isMesh||o.isPoints||o.isLine||o.isSprite))return;st.draw++;if(!vis(o))return;st.vis++;
  var g=o.geometry,n=0;if(g&&g.attributes&&g.attributes.position){n=(g.index?g.index.count:g.attributes.position.count)/3;if(g.drawRange&&isFinite(g.drawRange.count))n=Math.min(n,g.drawRange.count/3)}
  if(o.isPoints)n=0;
  if(o.isInstancedMesh){n*=o.count;st.inst++;st.instCount+=o.count}
  if(o.isSkinnedMesh)st.skinned++;if(o.isPoints)st.points++;if(o.isSprite)st.sprites++;if(o.isLine)st.lines++;
  var ml=Array.isArray(o.material)?o.material:[o.material];var m=ml[0];
  ml.forEach(function(m){if(!m)return;mats.add(m);st.matTypes[m.type]=(st.matTypes[m.type]||0)+1;for(var k in m){var v=m[k];if(v&&v.isTexture)texs.add(v)}if(m.uniforms)for(var u in m.uniforms){var uv=m.uniforms[u]&&m.uniforms[u].value;if(uv&&uv.isTexture)texs.add(uv)}});
  if(m&&m.transparent)st.transp++;if(o.castShadow)st.cast++;if(m&&m.side===2)st.dbl++;
  if(g)geos.add(g);st.tris+=n;
  var inF=true;try{if(o.frustumCulled&&!o.isSprite)inF=fr.intersectsObject(o)}catch(e){}
  if(inF){st.inFr++;st.frTris+=n;if(m){frMats.add(m);st.frMatTypes[m.type]=(st.frMatTypes[m.type]||0)+1;if(m.transparent)st.transpFr++}if(g)frGeos.add(g);list.push([Math.round(n),o,m])}
 });
 st.mats=mats.size;st.geos=geos.size;st.frMats=frMats.size;st.frGeos=frGeos.size;st.tris=Math.round(st.tris);st.frTris=Math.round(st.frTris);
 var gb=0;geos.forEach(function(g){for(var k in g.attributes){var a=g.attributes[k];gb+=(a.array?a.array.byteLength:0)}if(g.index)gb+=g.index.array.byteLength});st.geoMB=+(gb/1048576).toFixed(2);
 var tb=0,tl=[];texs.forEach(function(t){var im=t.image;if(!im)return;var w=im.width||im.videoWidth||0,h=im.height||0;var b=w*h*4*(t.generateMipmaps!==false?1.333:1);tb+=b;tl.push([w+'x'+h,Math.round(b/1024)])});
 st.texN=texs.size;st.texMB=+(tb/1048576).toFixed(2);tl.sort(function(a,b){return b[1]-a[1]});st.texTop=tl.slice(0,6).map(function(x){return x[0]}).join(' ');
 st.pr=SD.E.renderer.getPixelRatio();st.fx=SD.E.fx;st.q=SD.E.quality;st.shadows=SD.E.shadows;
 if(topN){list.sort(function(a,b){return b[0]-a[0]});st.top=list.slice(0,topN).map(function(x){var o=x[1],m=x[2],names=[];for(var p=o;p;p=p.parent)if(p.name)names.push(p.name);var wp=new T.Vector3();o.getWorldPosition(wp);
   return x[0]+' '+(o.isInstancedMesh?'I'+o.count+' ':'')+(o.isSkinnedMesh?'SK ':'')+(m?m.type.replace('Mesh','').replace('Material','')+(m.color?'#'+m.color.getHexString():'')+(m.transparent?' T':'')+(m.vertexColors?' vc':''):'')+' ['+names.join('<')+'] @'+Math.round(wp.x)+','+Math.round(wp.y)+','+Math.round(wp.z)});
  var small=0,smallTris=0;list.forEach(function(x){if(x[0]<200){small++;smallTris+=x[0]}});st.smallDraws=small;st.smallTris=smallTris;
  var byMat={};list.forEach(function(x){var m=x[2];if(!m)return;var k=m.uuid;byMat[k]=byMat[k]||[0,0,m];byMat[k][0]++;byMat[k][1]+=x[0]});
  st.byMat=Object.keys(byMat).map(function(k){return byMat[k]}).sort(function(a,b){return b[0]-a[0]}).slice(0,10).map(function(x){var m=x[2];return x[0]+'x '+x[1]+'t '+m.type.replace('Mesh','').replace('Material','')+(m.color?'#'+m.color.getHexString():'')+(m.transparent?' T':'')+(m.vertexColors?' vc':'')+(m.map?' map':'')});
 }
 return st};
M.progs=function(){var p=SD.E.renderer.info.programs||[];var o={};p.forEach(function(x){var k=(x.name||'?');o[k]=(o[k]||0)+1});return o};
})();
(function(){window.__lt=[];try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){__lt.push(Math.round(e.duration))})}).observe({entryTypes:['longtask']})}catch(e){}
M.lt=function(){var l=__lt.splice(0);return {n:l.length,sum:l.reduce(function(a,b){return a+b},0),max:l.length?Math.max.apply(null,l):0}};
M.mem=function(){var i=SD.E.renderer.info;var n=0;SD.E.scene.traverse(function(){n++});return {geos:i.memory.geometries,texs:i.memory.textures,progs:i.programs.length,heap:M.heap(),dom:document.getElementsByTagName('*').length,sceneObjs:n}};
})();
