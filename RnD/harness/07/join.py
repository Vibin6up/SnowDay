import sys,re,json,base64
s=""
for line in open(sys.argv[1],encoding="utf-8"):
    line=line.rstrip("\n")
    m=re.match(r'^__s\.slice\(\d+,\d+\) = "(.*)"$',line)
    if m: s+=m.group(1)
    else: sys.stderr.write(line[:300]+"\n")
open(sys.argv[2],"w").write(base64.b64decode(s).decode("utf-8"))
