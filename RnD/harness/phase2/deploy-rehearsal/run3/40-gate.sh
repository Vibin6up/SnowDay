#!/usr/bin/env bash
# The refusal gate on a dev.py copy of our own (SNOWDAY_DEV_NAME=dreh3), run from the scratch copy of the builder's merged state,
# inside the private namespace like everything else.   40-gate.sh up | refusal LABEL | down
. "$(dirname "$0")/00-env.sh"
export SNOWDAY_DEV_NAME=dreh3
cd $MYTMP/scratch
g() { local label="$1"; shift; local t=$(date +%s); ns env SNOWDAY_DEV_NAME=dreh3 TMPDIR=$TMPDIR "$@" > $LOGS/gate-$label.log 2>&1; local rc=$?
  printf '%s\t%s\t%s\n' "$rc" "gate: $label ($(( $(date +%s) - t )) s)" "$*" >> $LOGS/commands.tsv; echo "[exit $rc] $label $(( $(date +%s) - t )) s: $(tail -n 1 $LOGS/gate-$label.log | cut -c1-200)"; }
case $1 in
  up) g dev-up python3 server/dev.py up; g dev-seed python3 server/dev.py seed ;;
  refusal) g "refusal-$2" php server/tests/gate/refusal_test.php ;;
  down) g dev-down python3 server/dev.py down ;;
esac
