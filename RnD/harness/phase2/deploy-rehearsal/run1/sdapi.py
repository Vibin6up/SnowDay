"""A tiny client for the stand-in's API: keeps the sign-in cookies by hand (they are Secure, and the stand-in is plain http),
sends the Origin a browser would, and the CSRF word of the last reply."""
import http.client, json, time
class Client:
    def __init__(self, host, port, origin, timeout=60, sim_file=None):
        # sim_file: talk straight to PHP behind the Apache stand-in (its front does not know PATCH), naming the file the rewrite rules would choose
        self.host, self.port, self.origin, self.timeout, self.sim_file = host, port, origin, timeout, sim_file
        self.cookies, self.csrf, self.me = {}, "", None
    def call(self, method, path, body=None, headers=None):
        h = {"Origin": self.origin, "Sec-Fetch-Site": "same-origin", "X-SD-CSRF": self.csrf}
        if self.cookies: h["Cookie"] = "; ".join(f"{k}={v}" for k, v in self.cookies.items())
        data = None
        if body is not None: data, h["Content-Type"] = json.dumps(body), "application/json"
        if self.sim_file: h["X-Sim-File"] = self.sim_file
        h.update(headers or {})
        t = time.perf_counter()
        try:
            c = http.client.HTTPConnection(self.host, self.port, timeout=self.timeout)
            c.request(method, "/api/v1" + path, data, h)
            r = c.getresponse(); text = r.read(); status = r.status
            for line in r.headers.get_all("Set-Cookie") or []:
                k, _, v = line.split(";")[0].partition("=")
                if "Max-Age=0" in line or v == "": self.cookies.pop(k, None)
                else: self.cookies[k] = v
            self.last_headers = dict(r.headers); c.close()
        except OSError as e: status, text = 0, str(e).encode()
        ms = (time.perf_counter() - t) * 1000
        try: reply = json.loads(text) if text else {}
        except ValueError: reply = {"raw": text[:200].decode("utf-8", "replace")}
        if isinstance(reply, dict):
            self.csrf = reply.get("csrf") or (reply.get("me") or {}).get("csrf") or self.csrf
            if reply.get("me"): self.me = reply["me"]
        return status, reply, ms
