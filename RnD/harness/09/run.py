import sys
sys.dont_write_bytecode=True
sys.path.insert(0,'/run/media/superinodez/SSD1/snow-day/snow-day/tools')
import shot
shot.out=lambda s: print((str(s).split(" = ",1)[-1] if str(s).startswith("(async") else str(s))[-9000:].replace("\\n","\n"),flush=True)
sys.argv=['shot.py',sys.argv[1]]
shot.main()
