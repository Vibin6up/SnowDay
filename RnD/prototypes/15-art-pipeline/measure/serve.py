import http.server,functools
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a):pass
    def end_headers(s): s.send_header('Cache-Control','no-store');super().end_headers()
http.server.ThreadingHTTPServer(('127.0.0.1',8915),functools.partial(H,directory='/run/media/superinodez/SSD1/snow-day')).serve_forever()
