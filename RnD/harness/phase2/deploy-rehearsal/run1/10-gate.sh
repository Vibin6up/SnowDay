#!/usr/bin/env bash
# The pilot safety gate, each command of the RUNBOOK's go / no-go table, on a dev.py copy of our own (SNOWDAY_DEV_NAME=dreh).
. "$(dirname "$0")/00-env.sh"
export SNOWDAY_DEV_NAME=dreh
cd $CLONE
g() { local label="$1"; shift; local t=$(date +%s); "$@" > $LOGS/gate-$label.log 2>&1; local rc=$?; printf '%s\t%s\t%s\n' "$rc" "gate: $label ($(( $(date +%s) - t )) s)" "$*" >> $LOGS/commands.tsv; echo "[exit $rc] $label $(( $(date +%s) - t )) s: $(tail -n 1 $LOGS/gate-$label.log | cut -c1-200)"; }
g dev-up python3 server/dev.py up
g dev-seed python3 server/dev.py seed
g dev-check python3 server/dev.py check
g refusal php server/tests/gate/refusal_test.php
g delete php server/tests/gate/delete_test.php
g nightly php server/tests/gate/nightly_test.php
g health php server/tests/gate/health_test.php
g restore_check python3 server/tests/gate/restore_check.py
g runbook_check python3 server/tests/gate/runbook_check.py
g dev-seed2 python3 server/dev.py reset
g load_test python3 server/tests/gate/load_test.py --minutes 3 --students 75 --out $LOGS/gate-load.json
g test_release python3 tools/test_release.py
g dev-down python3 server/dev.py down
echo "GATE ALL DONE"
