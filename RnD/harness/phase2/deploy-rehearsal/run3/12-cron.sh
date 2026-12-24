#!/usr/bin/env bash
# Runs the lines of the fake crontab the way cron does: no HOME, a bare PATH, from /.   12-cron.sh "label" [pattern]
. "$(dirname "$0")/00-env.sh"
grep -v '^#' $HOSTHOME/crontab.txt | grep -- "${2:-.}" | while read -r m h d1 d2 d3 cmd; do
  ( cd / && ns env -i PATH=/usr/bin:/bin bash -c "$cmd" > $LOGS/cron.out 2>&1 ); rc=$?
  printf '%s\t%s\t%s\n' "$rc" "$1: cron $(basename $(dirname $(dirname ${cmd##* })))/$(basename ${cmd##* })" "cron $cmd" >> $LOGS/commands.tsv
  echo "[exit $rc] cron ${cmd#/usr/bin/php $HOSTHOME/}: $(tail -n 1 $LOGS/cron.out | sed "s#$HOSTHOME#~#g" | cut -c1-230)"
done
