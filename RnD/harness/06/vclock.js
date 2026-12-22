(function(){
 var L=window.__errs=[];window.addEventListener('error',function(e){L.push(String(e.message)+' '+e.filename+':'+e.lineno)});
 var oe=console.error;console.error=function(){try{L.push([].map.call(arguments,function(x){return x&&x.stack||String(x)}).join(' ').slice(0,300))}catch(e){}oe.apply(console,arguments)};
 var rST=window.setTimeout.bind(window),vt=0,base=Date.now(),id=1e6,T=new Map(),R=[],D=Date;
 performance.now=function(){return vt};
 var VD=function(){if(!(this instanceof VD))return new D(base+vt).toString();var a=arguments;return a.length?new D(...a):new D(base+vt)};
 VD.prototype=D.prototype;VD.now=function(){return Math.floor(base+vt)};VD.parse=D.parse;VD.UTC=D.UTC;window.Date=VD;
 window.setTimeout=function(f,d){var a=[].slice.call(arguments,2);T.set(++id,{at:vt+Math.max(0,+d||0),f:f,a:a});return id};
 window.setInterval=function(f,d){var a=[].slice.call(arguments,2);d=Math.max(4,+d||0);T.set(++id,{at:vt+d,f:f,a:a,iv:d});return id};
 window.clearTimeout=window.clearInterval=function(i){T.delete(i)};
 window.requestAnimationFrame=function(f){R.push([++id,f]);return id};
 window.cancelAnimationFrame=function(i){R=R.filter(function(r){return r[0]!==i})};
 window.__STEP=33;window.__steps=0;window.__turbo=false;window.__addDays=function(n){base+=n*864e5};
 function call(f,a){try{typeof f==='function'?f.apply(window,a||[]):(0,eval)(f)}catch(e){L.push('CB '+(e&&e.stack||e).toString().slice(0,300))}}
 function step(){vt+=window.__STEP;window.__steps++;var due=[];T.forEach(function(t,i){if(t.at<=vt)due.push([t.at,i,t])});due.sort(function(a,b){return a[0]-b[0]});
  due.forEach(function(x){var t=x[2];if(!T.has(x[1]))return;if(t.iv)t.at=vt+t.iv;else T.delete(x[1]);call(t.f,t.a)});
  var r=R;R=[];r.forEach(function(x){call(x[1],[vt])});if(window.__tick)call(window.__tick,[vt]);}
 var mc=new MessageChannel();mc.port1.onmessage=function(){step();next()};
 function next(){if(window.__turbo)mc.port2.postMessage(0);else rST(function(){step();next()},33)}
 next();window.__vt=function(){return vt/1000};
})();
