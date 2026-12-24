#!/usr/bin/env python3
"""The project's Apache stand-in (tools/release/apache_sim.py), with the number of PHP workers as a parameter.
Usage: 04-sim.py WEBFOLDER PORT HOME WORKERS   (run with cwd = the clone). Writes the PHP port to stdout.
Stops on SIGINT/SIGTERM and takes its PHP workers with it."""
import http.server, os, signal, sys
sys.path.insert(0, os.path.join(os.getcwd(), "tools", "release"))
import apache_sim
web, port, home, workers = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
# Site(env=...) cannot override the worker count (dict() gets the key twice), so the count is put in where PHP is started.
_popen = apache_sim.subprocess.Popen
def popen(cmd, **kw):
    if cmd[:2] == ["php", "-S"]: kw["env"] = dict(kw["env"], PHP_CLI_SERVER_WORKERS=workers)
    return _popen(cmd, **kw)
apache_sim.subprocess.Popen = popen
s = apache_sim.Site(web, home)
apache_sim.subprocess.Popen = _popen
s.server.server_close()
s.server = http.server.ThreadingHTTPServer(("127.0.0.1", port), s.server.RequestHandlerClass)
s.server.daemon_threads = True
print(f"front http://127.0.0.1:{port}/  php 127.0.0.1:{s.php_port}  workers {workers}", flush=True)
def bye(*_): raise KeyboardInterrupt
signal.signal(signal.SIGTERM, bye)
try: s.server.serve_forever()
except KeyboardInterrupt: pass
finally:
    try: os.killpg(s.php.pid, signal.SIGTERM)
    except ProcessLookupError: pass
    s.php.wait(10)
