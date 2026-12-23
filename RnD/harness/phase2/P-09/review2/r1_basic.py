"""Smoke: sign in two children, look at replies; amounts at the boundaries; one id with other content; id reuse inside a batch."""
import json, copy
from lib import *
forget_limits()
A = User("seed-student-001"); B = User("seed-student-002")
ua = A.uid()
print("A", A.id, ua, "me keys", list(A.me.keys()))
t0 = totals(ua); print("start", t0)
st, js, hd, data = A.sync([A.coins(3)]); print(st, json.dumps(js)[:900])
# amounts
amts = {"neg": -5, "zero": 0, "one": 1, "500": 500, "501": 501, "frac": 1.5, "1.0": 1.0, "str": "5", "null": None, "2^31": 2**31, "2^63": 2**63, "true": True, "list": [5], "obj": {"a": 5}, "1e2": "RAW1e2", "5e-1": "RAW5e-1", "-0": "RAW-0", "0x10": "0x10"}
evs = [A.coins(v, reason="bonus", place="town") for v in amts.values()]
body = json.dumps({"account": A.id, "client_time": now_ms(), "events": evs}).replace('"RAW1e2"', '1e2').replace('"RAW5e-1"', '5e-1').replace('"RAW-0"', '-0')
b0 = totals(ua)["balance"]
st, js, *_ = A.post("/sync", body); print("amounts:", st, dict(zip(amts, said(js))) if st == 200 else js)
b1 = totals(ua)["balance"]; print("delta", b1 - b0, "(expect 1+500 only, plus 1.0?)")
# the same id twice in one batch with different content, and across types
forget_limits()
e1 = A.coins(2); e2 = copy.deepcopy(e1); e2["d"]["amount"] = 400; e2["t"] -= 5000
e3 = A.answer(); e3["id"] = e1["id"]
b0 = totals(ua)
st, js, *_ = A.sync([e1, e2, e3]); print("same id x3 in a batch:", said(js)); b1 = totals(ua)
print(" delta", {k: b1[k] - b0[k] for k in b0})
st, js, *_ = A.sync([e2, e3, e1]); print("again other order:", said(js), totals(ua) == b1)
print("consistency", consistency())
