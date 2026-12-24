#!/usr/bin/env python3
"""A small stand-in for the web host: serves a folder and obeys the .htaccess files in it, the way Apache 2.4 does.

Usage:  python3 tools/release/apache_sim.py FOLDER [--port 8090] [--home FOLDER] [--without mod_deflate,...] [--litespeed]
        --without      pretend the host lacks these modules
        --litespeed    the cautious guess for a LiteSpeed host: AddOutputFilterByType does nothing, and one header list
                       is shared with PHP, so a rule replaces what PHP sent

For tests on this PC only. It knows just the directives our files use, and answers 500 to any other, as a real host does
to one it does not know. The rules that matter and are easy to get wrong are copied with care:
  * folder rules apply from the top folder down, then <FilesMatch> rules, again from the top down (so a FilesMatch rule at
    the top beats a plain rule in a sub-folder)
  * "Header always" and plain "Header" are two lists. An error page gets only the first. PHP's own headers are in the second
  * rewrite rules come from the deepest folder that switches them on, and a changed address starts all over again
It has not been compared with a real Apache or LiteSpeed. tools/release/check_site.py asks the real host the same questions.
"""
import argparse, email.utils, gzip, http.client, http.server, mimetypes, os, re, shlex, signal, socket, subprocess, sys, threading, time, urllib.parse

MODULES = {"mod_rewrite", "mod_headers", "mod_deflate", "mod_filter", "mod_mime", "mod_dir"}
ROUTER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "apache_sim_router.php")
GUARD = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "server", "tests", "while_open.sh")

class Bad(Exception): pass

def parse(path, modules):
    """[(section, words)] of one .htaccess; section is None or a FilesMatch pattern."""
    out, skip, stack, files = [], 0, [], None
    with open(path, encoding="utf-8") as fh: lines = fh.read().split("\n")
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"): continue
        m = re.fullmatch(r"<(/?)(IfModule|FilesMatch)\s*(.*?)>", line)
        if m:
            close, kind, arg = m.groups()
            if close:
                if not stack or stack[-1][0] != kind: raise Bad(f"{path}: {line}")
                was = stack.pop()
                if was[1]: skip -= 1
                if kind == "FilesMatch": files = None
            elif kind == "IfModule":
                off = (arg.lstrip("!").removesuffix(".c") in modules) == arg.startswith("!")
                stack.append((kind, off)); skip += off
            else:
                files = arg.strip('"'); stack.append((kind, False))
            continue
        if skip: continue
        words = shlex.split(line.replace("\\", "\\\\"))
        need = {"Header": "mod_headers", "RewriteEngine": "mod_rewrite", "RewriteCond": "mod_rewrite", "RewriteRule": "mod_rewrite",
                "AddOutputFilterByType": "mod_filter", "AddType": "mod_mime", "AddEncoding": "mod_mime", "RemoveType": "mod_mime",
                "DirectoryIndex": "mod_dir", "Options": None, "Require": None}
        if words[0] not in need or (need[words[0]] and need[words[0]] not in modules): raise Bad(f"{path}: {words[0]} is not known here")
        if words[0] == "AddOutputFilterByType" and "mod_deflate" not in modules: raise Bad(f"{path}: no DEFLATE filter")
        out.append((files, words))
    if stack: raise Bad(f"{path}: <{stack[-1][0]}> is not closed")
    return out

class Site:
    def __init__(self, root, home=None, without=(), litespeed=False, env=None):
        self.root, self.litespeed = os.path.realpath(root), litespeed
        self.modules = MODULES - set(without)
        self.php = self.php_port = None
        with socket.socket() as s: s.bind(("127.0.0.1", 0)); self.php_port = s.getsockname()[1]
        run_env = dict(os.environ, HOME=home or self.root, **{"PHP_CLI_SERVER_WORKERS": "2", **(env or {})})
        # while_open.sh stops PHP and its helpers when our end of the pipe closes, however this program ends
        self.php = subprocess.Popen(["bash", GUARD, "php", "-S", f"127.0.0.1:{self.php_port}", "-t", self.root, ROUTER], env=run_env,
                                    stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        for _ in range(100):
            try: socket.create_connection(("127.0.0.1", self.php_port), 1).close(); break
            except OSError: time.sleep(0.05)
        site = self
        class H(Handler): pass
        H.site = site
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); self.server.daemon_threads = True
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
    def start(self):
        threading.Thread(target=self.server.serve_forever, daemon=True).start(); return self
    def stop(self):
        self.server.shutdown(); self.server.server_close()
        self.stop_php()
    def stop_php(self):
        if self.php: self.php.stdin.close(); self.php.wait(10); self.php = None
    def __enter__(self): return self.start()
    def __exit__(self, *a): self.stop()

    def rules(self, path):
        """[(folder below the root, rules)] from the top down to the deepest folder that exists on this path."""
        out, folder, rel = [], self.root, ""
        for part in [""] + [p for p in path.split("/") if p]:
            nxt = os.path.join(folder, part) if part else folder
            if not os.path.isdir(nxt): break
            folder = nxt; rel = f"{rel}{part}/" if part else ""
            f = os.path.join(folder, ".htaccess")
            if os.path.isfile(f): out.append((rel, parse(f, self.modules)))
        return out

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    site = None
    def log_message(self, *a): pass
    def do_GET(self): self.answer()
    do_POST = do_HEAD = do_PUT = do_PATCH = do_DELETE = do_GET

    def expand(self, text, path, groups, cond):
        def var(m):
            name = m[1]
            if name.startswith("HTTP:"): return self.headers.get(name[5:], "")
            known = {"REQUEST_URI": "/" + path, "REQUEST_FILENAME": os.path.join(self.site.root, path), "QUERY_STRING": self.query, "DOCUMENT_ROOT": self.site.root}
            if name not in known: raise Bad(f"variable {name}")
            return known[name]
        text = re.sub(r"%\{([^}]+)\}", var, text)
        text = re.sub(r"(?<!\\)\$(\d)", lambda m: groups[int(m[1])] or "", text)
        return re.sub(r"%(\d)", lambda m: (cond[int(m[1])] or "") if cond else "", text)

    def rewrite(self, path, stack):
        """The new path, "same", or (status, address)."""
        active = [(d, r) for d, r in stack if any(w[0] == "RewriteEngine" and w[1].lower() == "on" for _, w in r)]
        if not active: return "same"
        folder, rules = active[-1]
        if path + "/" == folder: return "same"
        rel, conds = path[len(folder):], []
        for _, w in rules:
            if w[0] == "RewriteCond": conds.append(w[1:])
            elif w[0] == "RewriteRule":
                flags = w[3].strip("[]").split(",") if len(w) > 3 else []
                m, last, good = re.search(w[1], rel), None, True
                if m:
                    groups = [m[0], *m.groups()]
                    for c in conds:
                        value = self.expand(c[0], path, groups, last)
                        if c[1] == "-f": yes = os.path.isfile(value)
                        elif c[1] == "-d": yes = os.path.isdir(value)
                        else:
                            hit = re.search(c[1].lstrip("!"), value); yes = bool(hit) != c[1].startswith("!")
                            if hit and yes: last = [hit[0], *hit.groups()]
                        if not yes: good = False; break
                conds = []
                if not m or not good: continue
                if "F" in flags: return (403, None)
                if w[2] == "-":
                    if "L" in flags: return "same"
                    continue
                to = self.expand(w[2], path, groups, last)
                code = next((int(f[2:]) for f in flags if f.startswith("R=")), None)
                if code: return (code, to)
                new = to.lstrip("/") if to.startswith("/") else folder + to
                if "L" not in flags: raise Bad("a rewrite rule without [L] is not simulated")
                return "same" if new == path else new
        return "same"

    def headers_for(self, stack, name, php=None):
        """The two header lists after every rule: (always, plain)."""
        always, plain = [], list(php or [])
        ordered = [w for _, r in stack for sec, w in r if sec is None] + [w for _, r in stack for sec, w in r if sec is not None and re.search(sec, name)]
        for w in ordered:
            if w[0] != "Header": continue
            table = always if w[1] == "always" else plain
            op, key, *value = w[2:] if w[1] == "always" else w[1:]
            if self.site.litespeed: table = plain
            old = [v for k, v in table if k.lower() == key.lower()]
            if op == "append" and old: value = [", ".join(old + value)]
            if op not in ("set", "unset", "append"): raise Bad(f"Header {op}")
            table[:] = [(k, v) for k, v in table if k.lower() != key.lower()]
            if op != "unset": table.append((key, value[0]))
        return always, plain

    def send(self, code, headers, body=b""):
        self.send_response_only(code)
        names = {k.lower() for k, _ in headers}
        for k, v in headers: self.send_header(k, v)
        if "content-length" not in names and code != 304: self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD" and code != 304: self.wfile.write(body)

    def answer(self):
        self.body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        try: self.serve()
        except Bad as e: self.send(500, [("Content-Type", "text/plain")], f"500 {e}\n".encode())
        except (BrokenPipeError, ConnectionResetError): self.close_connection = True

    def error(self, code, stack, extra=()):
        always, plain = self.headers_for(stack, "")
        self.send(code, [("Content-Type", "text/plain")] + list(extra) + (plain if self.site.litespeed else always), f"{code}\n".encode())

    def serve(self):
        raw, _, self.query = self.path.partition("?")
        path = urllib.parse.unquote(raw).lstrip("/")
        if ".." in path.split("/") or "\0" in path: return self.error(400, [])
        for _ in range(12):
            stack = self.site.rules(path)
            full = os.path.join(self.site.root, path)
            if any(w[:2] == ["Require", "all"] and w[2] == "denied" for _, r in stack for _, w in r): return self.error(403, stack)
            if os.path.basename(path.rstrip("/")).startswith(".ht"): return self.error(403, stack)
            new = self.rewrite(path, stack)
            if isinstance(new, tuple): return self.error(new[0], stack, [("Location", new[1])] if new[1] else [])
            if new != "same": path = new; continue
            if os.path.isdir(full):
                if path and not path.endswith("/"): return self.error(301, stack, [("Location", "/" + path + "/")])
                index = [w[1:] for _, r in stack for _, w in r if w[0] == "DirectoryIndex"]
                found = next((n for n in (index[-1] if index else ["index.html"]) if os.path.isfile(os.path.join(full, n))), None)
                if not found: return self.error(403, stack)
                path += found; continue
            break
        else: raise Bad("the rewrite rules go round in circles")
        if not os.path.isfile(full): return self.error(404, stack)
        return self.run_php(full, stack) if full.endswith(".php") else self.static(full, stack)

    def run_php(self, full, stack):
        c = http.client.HTTPConnection("127.0.0.1", self.site.php_port, timeout=60)
        skip = {"connection", "content-length", "x-sim-file", "accept-encoding"}
        c.request(self.command, self.path, self.body or None, {**{k: v for k, v in self.headers.items() if k.lower() not in skip}, "X-Sim-File": full})
        r = c.getresponse(); data = r.read(); c.close()
        drop = {"connection", "date", "content-length", "transfer-encoding", "host"}
        always, plain = self.headers_for(stack, os.path.basename(full), [(k, v) for k, v in r.getheaders() if k.lower() not in drop])
        self.send(r.status, plain + always, data)

    def static(self, full, stack):
        name = os.path.basename(full)
        rules = [w for _, r in stack for _, w in r]
        types = {e: w[1] for w in rules if w[0] == "AddType" for e in w[2:]}
        encodings = {e: w[1] for w in rules if w[0] == "AddEncoding" for e in w[2:]}
        ext = os.path.splitext(name)[1]; encoding = encodings.get(ext)
        if encoding: ext = os.path.splitext(os.path.splitext(name)[0])[1]
        kind = types.get(ext) or mimetypes.types_map.get(ext, "application/octet-stream")
        with open(full, "rb") as fh: data = fh.read()
        st = os.stat(full); tag = f'"{st.st_size:x}-{st.st_mtime_ns:x}"'
        always, plain = self.headers_for(stack, name)
        head = plain + always + [("Last-Modified", email.utils.formatdate(st.st_mtime, usegmt=True))]
        deflate = {t for w in rules if w[0] == "AddOutputFilterByType" and w[1] == "DEFLATE" for t in w[2:]}
        if self.site.litespeed: deflate = {"text/html", "text/css", "text/javascript", "application/javascript", "application/json", "text/plain", "image/svg+xml"}
        squeeze = kind in deflate and not encoding and "gzip" in self.headers.get("Accept-Encoding", "")
        if squeeze: tag = tag[:-1] + '-gzip"'
        head.append(("ETag", tag))
        if self.headers.get("If-None-Match") == tag: return self.send(304, head)
        head.append(("Content-Type", kind))
        if encoding: head.append(("Content-Encoding", encoding))
        want = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        if want and not squeeze:
            a = int(want[1]); b = min(int(want[2] or len(data) - 1), len(data) - 1)
            return self.send(206, head + [("Content-Range", f"bytes {a}-{b}/{len(data)}")], data[a:b + 1])
        if squeeze:
            data = gzip.compress(data, 6); head += [("Content-Encoding", "gzip"), ("Vary", "Accept-Encoding")]
        self.send(200, head + [("Accept-Ranges", "bytes")], data)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("folder"); ap.add_argument("--port", type=int, default=8090)
    ap.add_argument("--home"); ap.add_argument("--without", default=""); ap.add_argument("--litespeed", action="store_true")
    a = ap.parse_args()
    s = Site(a.folder, a.home, [m for m in a.without.split(",") if m], a.litespeed)
    s.server.server_close()
    s.server = http.server.ThreadingHTTPServer(("127.0.0.1", a.port), s.server.RequestHandlerClass)
    print(f"http://127.0.0.1:{a.port}/", flush=True)
    def bye(*_): raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, bye)
    try: s.server.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        s.server.server_close(); s.stop_php()

if __name__ == "__main__":
    main()
