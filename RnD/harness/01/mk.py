import json,sys
OUT="/run/media/superinodez/SSD1/snow-day/snow-day/shots/review/audit-01"
SEED={"players":[{"id":"p1","name":"Maya","grade":3,"subject":"both","coins":500,
   "look":{"type":"girl","skin":3,"hair":1,"hairStyle":"buns","eyeStyle":"sparkle","jacket":5,"pants":0,"boots":2,"mouth":"smile"}}],"settings":{}}
INJ=r"""
window.__lt=[];try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){__lt.push([Math.round(e.startTime),Math.round(e.duration)])})}).observe({entryTypes:['longtask']})}catch(e){};
(function f(){if(window.SD&&SD.App&&SD.E&&SD.E.renderer&&SD.E.renderer.info.render.frame>0){window.__t1=Math.round(performance.now())}else requestAnimationFrame(f)})();
window.M={
 res:function(){var r=performance.getEntriesByType('resource');var o={};r.forEach(function(e){var x=e.name.split('?')[0].split('.').pop();o[x]=o[x]||[0,0];o[x][0]++;o[x][1]+=e.decodedBodySize});var n=performance.getEntriesByType('navigation')[0];return JSON.stringify({n:r.length,o:o,dcl:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd),ff:window.__t1,heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):-1})},
 lt:function(){var l=window.__lt||[];return JSON.stringify({n:l.length,sum:l.reduce(function(a,b){return a+b[1]},0),top:l.slice().sort(function(a,b){return b[1]-a[1]}).slice(0,10)})},
 nonjs:function(){return performance.getEntriesByType('resource').filter(function(e){return !/\.(js|css)$/.test(e.name)}).map(function(e){return e.name.split('/').pop().replace('hero_','').slice(0,14)+':'+Math.round(e.decodedBodySize/1024)+'@'+Math.round(e.startTime)}).join(' ')},
 info:function(){var i=SD.E.renderer.info;return JSON.stringify({c:i.render.calls,t:i.render.triangles,p:i.render.points,l:i.render.lines,g:i.memory.geometries,tx:i.memory.textures,pg:i.programs?i.programs.length:-1,heap:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):-1})}
};
"""
def pre(): return [{"cdp":["Page.addScriptToEvaluateOnNewDocument",{"source":INJ}]}]
def boot(url):
    steps=pre()
    for rate in (1,4,6):
        steps+=[{"cdp":["Emulation.setCPUThrottlingRate",{"rate":rate}]},{"cdp":["Network.setCacheDisabled",{"cacheDisabled":True}]},
          {"eval":"location.reload()"},{"wait":1500},{"waitFor":"window.SD&&SD.App&&window.__t1","timeout":60000},{"wait":3000},
          {"log":"M.res()"},{"log":"M.lt()"},{"log":"M.nonjs()"},{"log":"M.info()"}]
    steps+=[{"cdp":["Emulation.setCPUThrottlingRate",{"rate":1}]}]
    return {"w":1366,"h":768,"outDir":OUT,"seed":SEED,"url":url,"steps":steps}
if __name__=="__main__":
    json.dump(boot(sys.argv[1]),open(sys.argv[2],"w"))
