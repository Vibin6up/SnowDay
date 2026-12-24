#!/usr/bin/env bash
# Run every line of the fake crontab the way cron does: from /, no HOME, a bare PATH, output thrown away unless asked for.
. "$(dirname "$0")/00-env.sh"
n=0
grep -v '^#' $HOSTHOME/crontab.txt | while read -r m h dom mon dow cmd; do
  n=$((n+1)); out=$(cd / && env -i PATH=/usr/bin:/bin bash -c "$cmd" 2>&1); rc=$?
  printf '%s\t%s\t%s\n' "$rc" "cron ($1): $(basename "${cmd##* }")" "$cmd" >> $LOGS/commands.tsv
  echo "[exit $rc] $(basename "${cmd##* }")  $(echo "$out" | wc -l) lines; last: $(echo "$out" | tail -n 1 | sed "s#$HOSTHOME#~#g" | cut -c1-230)"
done
