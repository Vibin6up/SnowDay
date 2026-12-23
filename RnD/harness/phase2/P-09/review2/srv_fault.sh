#!/bin/bash
# P-09 second review: the web server of the reviewer's PATCHED copy (fault hooks in Sync/Apply.php, see r6_faults.py), on the same private database.
# A "kill" fault can hit the server's first process, which ends all of it: so it is started again until the stop file is there.
# Usage: srv_fault.sh <patched copy> <port> <instance name> <fault file> <stop file> [workers]
ROOT=$1; PORT=$2; NAME=$3; export SD_FAULT_FILE=$4; STOP=$5; W=${6:-32}
cd "$ROOT" || exit 1
rm -f "$STOP"
while [ ! -e "$STOP" ]; do
  SNOWDAY_CONFIG=$HOME/.local/share/snowday-dev/$NAME/config.php PHP_CLI_SERVER_WORKERS=$W php -d expose_php=0 -S 127.0.0.1:$PORT -t "$ROOT" "$ROOT/server/dev-router.php"
  sleep 0.2
done
