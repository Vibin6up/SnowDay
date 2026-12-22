import sys,json,subprocess
page,out,w,h,dpr=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]),float(sys.argv[5]);extra=json.loads(sys.argv[6]) if len(sys.argv)>6 else []
c={"w":w,"h":h,"dpr":dpr,"outDir":"/tmp/claude-1000/s/487352783984/scratchpad/15","url":"http://127.0.0.1:8915/RnD/prototypes/15-art-pipeline/web/"+page,"loadWait":1500,
"steps":[{"waitFor":"window.READY","timeout":90000}]+extra+[{"wait":400},{"shot":out},{"log":"window.INFO"}]}
# collect page errors ourselves: this url is not served with shot.py's hook
c["steps"].insert(0,{"eval":"window.__sdlog=window.__sdlog||[]"})
p=subprocess.run(['python3','/run/media/superinodez/SSD1/snow-day/snow-day/tools/shot.py','-'],input=json.dumps(c),text=True,capture_output=True);print(p.stdout[-3000:],p.stderr[-500:])
