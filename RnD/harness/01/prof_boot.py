import sys,json,time,collections
from drv import *
root=sys.argv[1]; rate=int(sys.argv[2])
b=B(root=root,inject=HOOK)
try:
    b.cdp("Network.setCacheDisabled",{"cacheDisabled":True})
    b.cdp("Emulation.setCPUThrottlingRate",{"rate":rate})
    b.cdp("Profiler.enable"); b.cdp("Profiler.setSamplingInterval",{"interval":1000}); b.cdp("Profiler.start")
    b.go(""); b.wait_for("window.SD&&SD.App&&SD.E.renderer.info.render.frame>2",90)
    p=b.cdp("Profiler.stop")["profile"]
    nodes={n["id"]:n for n in p["nodes"]}; self_t=collections.Counter(); 
    dts=p["timeDeltas"]; 
    for s,d in zip(p["samples"],dts): self_t[s]+=d
    # self time by file, by function
    byfile=collections.Counter(); byfn=collections.Counter()
    for i,t in self_t.items():
        cf=nodes[i]["callFrame"]; u=cf["url"].split("/")[-1] or ("("+cf["functionName"]+")")
        byfile[u]+=t; byfn[(cf["functionName"] or "(anon)")+" "+u+":"+str(cf["lineNumber"]+1)]+=t
    tot=sum(self_t.values())
    print("total sampled ms",round(tot/1000))
    print("BY FILE (self ms):"); 
    for k,v in byfile.most_common(28): print("  %-28s %6.0f"%(k,v/1000))
    print("BY FUNCTION (self ms):")
    for k,v in byfn.most_common(30): print("  %-60s %6.0f"%(k[:60],v/1000))
    # total (inclusive) time per top-level script evaluation: children map
    kids={n["id"]:n.get("children",[]) for n in p["nodes"]}
    incl={}
    def tot_of(i):
        if i in incl: return incl[i]
        v=self_t.get(i,0)+sum(tot_of(c) for c in kids[i]); incl[i]=v; return v
    import sys as _s; _s.setrecursionlimit(100000)
    root_n=p["nodes"][0]
    top=collections.Counter()
    for c in kids[root_n["id"]]:
        cf=nodes[c]["callFrame"]; top[(cf["functionName"] or "(anon)")+" "+cf["url"].split("/")[-1]]+=tot_of(c)
    print("TOP-LEVEL (inclusive ms):")
    for k,v in top.most_common(45): print("  %-50s %6.0f"%(k[:50],v/1000))
    print(b.ev("JSON.stringify({dcl:Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd),heap:Math.round(performance.memory.usedJSHeapSize/1048576)})"))
    print(b.errors())
finally: b.close()
