"""The game's version in a sync ("build"): the format lets 26 letters through, the column student_live.build holds 16.
Run: SD_PORT=<port> SD_NAME=<instance> python3 r7_build.py"""
from lib import *
set_flag('accounts_mode', 'optional'); set_flag('answers_upload', 'on')
forget_limits()
A = User("seed-student-041"); ua = A.uid()
b0 = totals(ua)
for build in ["2027.01.3", "2027.01.15-rc1", "2027.0104.1200-a1", "2027.01.04.1-pilot1", "1234.1234.1234.1234-abcdef"]:
    e = A.coins(2)
    st, js, hd, data = A.sync([e], more={"build": build})
    st2, js2, *_ = A.sync([e], more={"build": "1.0"})
    print(f"build {build!r} ({len(build)} letters): {st} {(js or {}).get('error', {}).get('code') if st != 200 else said(js)} | the same event sent again with a short build: {said(js2) if st2 == 200 else st2}")
print("balance moved by", totals(ua)["balance"] - b0["balance"], "(5 events of 2)")
print(rows(f"SELECT build FROM student_live WHERE user_id = {ua};"))
