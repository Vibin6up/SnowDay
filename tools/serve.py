# Sturdier static server for tests: threaded, big listen backlog, no caching. Usage: python tools/serve.py [port]
import sys, http.server, functools, os
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store"); super().end_headers()
    def log_message(self, *a): pass
class S(http.server.ThreadingHTTPServer):
    request_queue_size = 256; daemon_threads = True; allow_reuse_address = True
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
S(("127.0.0.1", port), H).serve_forever()
