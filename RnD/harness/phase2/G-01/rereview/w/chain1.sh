#!/bin/bash
export PATH=$HOME/.local/bin:$PATH; export CHROME=$HOME/.cache/snowday-tools/chrome-gpu
W=/tmp/claude-1000/s/487352783984/scratchpad/G01-rereview-k4m9
cd $W/w && python3 drive2.py ../clone jobs_x.json outX.json > runX.log 2>&1; echo "X exit $?" >> runX.log
cd $W/clone && npm run verify > $W/verify.log 2>&1; echo "verify exit $?" >> $W/verify.log
cd $W/clone && python3 tools/test_skill_switches.py > $W/skills.log 2>&1; echo "skills exit $?" >> $W/skills.log
cd $W/mut && git checkout -q js/core/games.js && sed -i 's/bakery: { questions: 5, finish: 5, minSecs: 100, quickSecs: 5/bakery: { questions: 5, finish: 5, minSecs: 300, quickSecs: 60/; s/quickRight: 0.75/quickRight: 0.95/; s/audioFinish: 3/audioFinish: 1/' js/core/games.js && python3 tools/test_payouts.py --games bakery > $W/mut_payouts.log 2>&1; echo "mut exit $?" >> $W/mut_payouts.log
