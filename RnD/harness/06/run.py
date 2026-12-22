import sys,json,threading,http.server,functools,subprocess,os,socket
D='/tmp/claude-1000/s/487352783984/scratchpad/06'
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a):pass
    def end_headers(s): s.send_header('Cache-Control','no-store'); super().end_headers()
    def do_GET(s):
        p=s.path.split('?')[0]
        if p in('/vclock.js','/bot.js'):
            b=open(D+p,'rb').read(); s.send_response(200); s.send_header('Content-Type','text/javascript; charset=utf-8'); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b); return
        super().do_GET()
    def do_POST(s):
        b=s.rfile.read(int(s.headers['Content-Length'])); n=s.path.split('?')[1]
        os.makedirs(D+'/res',exist_ok=True); open(f'{D}/res/{n}.json','wb').write(b); s.send_response(204); s.end_headers()
class S(http.server.ThreadingHTTPServer): request_queue_size=256; daemon_threads=True
srv=S(('127.0.0.1',0),functools.partial(H,directory=D+'/site')); threading.Thread(target=srv.serve_forever,daemon=True).start()
cfg=json.load(open(sys.argv[1])); cfg['url']=f'http://127.0.0.1:{srv.server_address[1]}/index.html'
r=subprocess.run([sys.executable,'/run/media/superinodez/SSD1/snow-day/snow-day/tools/shot.py','-'],input=json.dumps(cfg),text=True,cwd=D)
srv.shutdown(); sys.exit(r.returncode)
