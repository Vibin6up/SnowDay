#!/usr/bin/env python3
"""safe=1 on calls that name children or levels must be refused, not quietly answered with names."""
from common import *
forget_limits()
T = Person("seed-report-teacher")
A = sql("SELECT public_id FROM classes WHERE name = 'Aurora Room'")[0][0]
k = sql("SELECT public_id FROM users WHERE google_sub = 'seed-report-001'")[0][0]
for call in ("students?safe=1", "matrix?safe=1", "daily?by=student&safe=1", "daily?by=level&safe=1", f"students/{k}?safe=1", f"students/{k}/answers?safe=1", "export.csv?kind=students&safe=1",
             "export.csv?kind=student_skills&safe=1", "export.csv?kind=student_days&safe=1", f"summary?safe=1&students={k}", "summary?safe=1&levels=K", "skills?safe=1&levels=3", f"daily?safe=1&students={k}",
             "options?safe=1", "summary?safe=2", "summary?safe=true", "summary?safe[]=1"):
    got = T.code(f"/teacher/classes/{A}/reports/{call}")
    ok(got.startswith("422"), f"{call}: {got}")
st, d, _ = T.get(f"/teacher/classes/{A}/reports/summary?safe=01")
ok(st == 422, f"summary?safe=01: {st}")
done()
