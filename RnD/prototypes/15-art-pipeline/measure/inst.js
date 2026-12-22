(function(){
 var P=window.__P={cur:{},scenes:{},stack:0,long:0,longN:0,load:{}};
 function rec(k,ms){var o=P.cur[k]||(P.cur[k]=[0,0]);o[0]+=ms;o[1]++;}
 // outermost timer: total geometry work without double counting
 function wrap(o,n,k){var f=o[n];if(!f||f.__w)return;var w=function(){var t=performance.now();P.stack++;try{return f.apply(this,arguments)}finally{P.stack--;var d=performance.now()-t;rec(k,d);if(!P.stack)rec('GEOM_TOTAL',d)}};for(var q in f)try{w[q]=f[q]}catch(e){};w.__w=1;o[n]=w;}
 P.wrap=wrap;
 P.plain=function(o,n,k){var f=o&&o[n];if(!f)return;o[n]=function(){var t=performance.now();var r;try{r=f.apply(this,arguments);return r}finally{rec(k,performance.now()-t)}}};
 P.take=function(name){var c=P.cur;P.cur={};var i=window.SD&&SD.E&&SD.E.renderer?SD.E.renderer.info.memory:{};var out={};Object.keys(c).forEach(function(k){out[k]=[Math.round(c[k][0]*10)/10,c[k][1]]});out.longtask=[Math.round(P.long),P.longN];P.long=0;P.longN=0;out.mem=[i.geometries,i.textures];
   if(window.SD&&SD.E&&SD.E.scene){var s=new Set(),b=0;SD.E.scene.traverse(function(o){var g=o.geometry;if(g&&!s.has(g)){s.add(g);for(var a in g.attributes)b+=(g.attributes[a].array||{byteLength:0}).byteLength;if(g.index)b+=g.index.array.byteLength}});out.sceneGeoMB=Math.round(b/1e5)/10;}
   out.heapMB=Math.round(performance.memory.usedJSHeapSize/1e6);P.scenes[name]=out;return JSON.stringify(out)};
 try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){P.long+=e.duration;P.longN++})}).observe({entryTypes:['longtask']})}catch(e){}
 var last=performance.now();
 document.addEventListener('load',function(e){var s=e.target.src||'';if(!s)return;
  if(/three\.min/.test(s)){var T=THREE;Object.keys(T).forEach(function(k){if(/Geometry$/.test(k)&&!/^(Instanced)?BufferGeometry$/.test(k)&&typeof T[k]==='function'){var C=T[k];try{T[k]=new Proxy(C,{construct:function(c,a,nt){var t=performance.now();P.stack++;try{return Reflect.construct(c,a,nt)}finally{P.stack--;var d=performance.now()-t;rec('prim',d);if(!P.stack)rec('GEOM_TOTAL',d)}}})}catch(x){}}});
   ['computeVertexNormals','applyMatrix4','toNonIndexed','computeBoundingSphere'].forEach(function(n){wrap(T.BufferGeometry.prototype,n,n)});}
  if(/engine\.js/.test(s)){wrap(SD.E,'merge','merge');wrap(SD.E,'geo','geo');P.plain(SD.E,'canvasTex','canvasTex');}
  if(/assets\.js/.test(s)){wrap(SD.Assets,'tintGeo','tintGeo')}
  if(/kid\.js/.test(s)){var K=SD.Kid.Kid.prototype;P.plain(K,'colorize','Kid.colorize');P.plain(K,'redrawFace','Kid.redrawFace')}
  if(/town\.js/.test(s)){P.plain(SD.Town,'enter','Town.enter')} if(/lodge\.js/.test(s)){P.plain(SD.Lodge,'enter','Lodge.enter')} if(/games\.js/.test(s)){P.plain(SD.Games,'start','Games.start')}
 },true);
})();
