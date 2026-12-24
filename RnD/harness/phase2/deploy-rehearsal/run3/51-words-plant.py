#!/usr/bin/env python3
"""Rehearsal: made-up names and commands planted in the SCRATCH copy's practice sheet and runbook, for words_check.py to find.
   51-words-plant.py SCRATCH"""
import sys
root = sys.argv[1]
f = f"{root}/docs/testing/pilot/2-practice-days.html"; s = open(f).read()
plant = """<li>☐ Press "Build an igloo". Then type <code>php ~/practice-app/bin/flags.php answers_uplod on</code> and <code>php ~/practice-app/bin/melt_snow.php</code>.</li>
<li>☐ Kinds the check may not see: <code>php ~/practise-app/bin/nightly.php</code> (a link name spelled wrong), <code>php ~/practice-app/bin/flags.php maintenance maybe</code>,
<code>python3 tools/release/check_site.py https://PRACTICE-ADDRESS --no-such-option</code>, <code>bash ~/snowday-app/bin/restore.sh --everything</code>, <code>sh tidy-everything.sh</code>,
press <b>Melt the snow</b> (a name without quote marks), and on Owner &gt; Site press "Print the cards" (a real name on the wrong page).</li>
"""
at = s.index("<li>☐ As owner: Owner &gt; Site")
open(f, "w").write(s[:at] + plant + s[at:])
