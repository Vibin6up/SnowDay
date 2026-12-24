#!/usr/bin/env bash
# Starts the browser people (21-browser.py) for a stand-in site, inside the namespace.  21-browser-up.sh BASEURL | 21-browser-up.sh stop
. "$(dirname "$0")/00-env.sh"
if [ "$1" = stop ]; then [ -p $LOGS/teach.in ] && [ -f $LOGS/teach.pid ] && kill -0 $(cat $LOGS/teach.pid) 2>/dev/null && { echo quit > $LOGS/teach.in; ~/.cache/snowday-tools/waitfor --every 1 --max 40 pid $(cat $LOGS/teach.pid) >/dev/null; }; rm -f $LOGS/teach.pid; echo "browsers stopped"; exit 0; fi
rm -f $LOGS/teach.in; mkfifo $LOGS/teach.in; : > $LOGS/teach.out; mkdir -p $LOGS/shots
B=$HOME/.cache/snowday-browsers
( cd $CLONE && HOME=$PC ns setsid env CLONE=$CLONE H=$H LOGS=$LOGS TMPDIR=$TMPDIR CHROME=$B/chrome-linux64/chrome CHROMEDRIVER=$B/chromedriver-linux64/chromedriver python3 $H/21-browser.py "$1" $LOGS/teach.in $LOGS/teach.out > $LOGS/teach.err 2>&1 < /dev/null & echo $! > $LOGS/teach.pid )
echo "browser people ready for $1"
