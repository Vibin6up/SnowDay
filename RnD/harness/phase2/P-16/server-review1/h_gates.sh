#!/bin/sh
# H. The gates, as run for this review. From a fresh clone of the branch, with your own instance name:
#   export SNOWDAY_DEV_NAME=<name> PATH=$HOME/.local/bin:$PATH
#   python3 server/dev.py up && python3 server/dev.py seed
set -x
php server/tests/run.php; echo "tests run 1 exit=$?"
php server/tests/run.php; echo "tests run 2 exit=$?"
python3 tools/test_teach.py; echo "test_teach exit=$?"
php server/tests/migrations/schema_test.php | grep -v '^ok'; echo "schema_test after test_teach (expected: 2 FAIL, audit rows left by test_teach)"
python3 tools/ci/secret_scan.py; echo "secret_scan exit=$?"
npm run verify; echo "verify exit=$?"          # with CHROME=...chrome-gpu the cocoa leak check failed once; without it: ok
python3 server/dev.py down
