"""check.js hangs: what is painted, today and with two possible fixes. Usage: SDROOT=<clone> MYOUT=<dir> python3 variants.py <work dir>"""
import os, sys, time, types, re
R = os.environ["SDROOT"]; sys.path.insert(0, R + "/tools")
import shot, test_boot as T
D, W = R + "/dist/snowday", sys.argv[1]; s = open(D + "/index.html", encoding="utf-8").read()
scr = re.search(r'<script src="js/boot/check[^\n]*\n', s).group(0)
css = re.findall(r'<link rel="stylesheet"[^\n]*\n', s); plain = re.search(r'<style>@keyframes bootlate[^\n]*\n', s).group(0)
B = s.replace(scr, '<style>@keyframes bl{0%,99%{visibility:hidden}}html::before{content:"Some of the snow is missing. Let’s try again! For a grown-up: check the internet connection, then load the page again. Code: SD-PAGE";animation:bl 12s;position:fixed;top:0;left:0;right:0;bottom:0;padding:20vh 5vw;background:#e4effb;color:#1d2b4f;font:1.6rem sans-serif;text-align:center}</style>\n' + scr)
C = s.replace(scr, "");
for l in css: C = C.replace(l, "")
C = C.replace(plain, plain + scr + "".join(css))
ONLY = os.environ.get("ONLY", "ABC")
for n, t in (("A-today", s), ("B-css-in-head", B), ("C-check-after-plain-text", C)):
    if n[0] not in ONLY: continue
    d = f"{W}/{n}"; os.makedirs(d, exist_ok=True)
    for x in os.listdir(D):
        if x != "index.html" and not os.path.lexists(d + "/" + x): os.symlink(D + "/" + x, d + "/" + x)
    open(d + "/index.html", "w", encoding="utf-8").write(t)
    a = types.SimpleNamespace(root=d, browser="chrome")
    for mode, rules in (("hangs", {"js/boot/check.js": "hangs"}), ("normal", {}), ("no3d", {}), ("town 404", {"js/core/town.js": "missing"}), ("css hangs", {"css/style.css": "hangs"})):
        if n[0] == "A" and mode != "hangs": continue
        try:
            with T.Tab(a, rules=rules, inject="HTMLCanvasElement.prototype.getContext=function(){return null};" if mode == "no3d" else "") as t:
                if mode == "hangs":
                    time.sleep(15)
                    try: f = t.b.shot("tmp.png"); os.replace(f, f"{os.environ['MYOUT']}/hang-{n}.png"); print(n, mode, "picture taken")
                    except Exception as e: print(n, mode, "no picture:", str(e)[:80])
                elif mode == "normal": print(n, mode, "title up:", t.wait(T.UP, 40), t.ev("__csp"))
                else: print(n, mode, "card:", t.wait("!!document.getElementById('bootCard')", 40), "painted:", t.painted("tmp.png"), t.ev("document.getElementById('bootCard').getAttribute('data-code')"))
        except Exception as e: print(n, mode, "stopped", str(e)[:100])
        sys.stdout.flush()
print("VARIANTS DONE")
