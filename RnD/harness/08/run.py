import sys,json,os
sys.dont_write_bytecode=True
sys.path.insert(0,'/run/media/superinodez/SSD1/snow-day/snow-day/tools')
os.chdir('/run/media/superinodez/SSD1/snow-day/snow-day')
import shot
D='/tmp/claude-1000/s/487352783984/scratchpad/08/dump/'
def do_POST(self):
    n=int(self.headers['Content-Length']); b=self.rfile.read(n)
    open(D+os.path.basename(self.path),'wb').write(b)
    self.send_response(200); self.send_header('Content-Length','0'); self.end_headers()
shot.Handler.do_POST=do_POST
sys.argv=['x',sys.argv[1]]
shot.main()
