#!/usr/bin/env bash
# One load run: restart the stand-in web server of the third site with WORKERS PHP workers (optionally pinned to one CPU core
# together with nothing else), env staging, then the lesson.   13-load-run.sh LABEL WORKERS CHILDREN MINUTES SKIP [CORE] [BURST-SECONDS]
H_DIR="$(cd "$(dirname "$0")" && pwd)"; . "$H_DIR/00-env.sh"
label=$1; workers=$2; children=$3; minutes=$4; skip=$5; core=${6:-}; burst=${7:-60}
bash $H_DIR/04-web.sh down upg >/dev/null
if [ -n "$core" ]; then ( cd $CLONE; HOME=$HOSTHOME setsid taskset -c $core python3 $H_DIR/04-sim.py $UPG_WEB 18092 $HOSTHOME $workers > $LOGS/web-upg.log 2>&1 < /dev/null & echo $! > $LOGS/web-upg.pid ); sleep 2
else bash $H_DIR/04-web.sh up upg $workers >/dev/null; fi
PHPPORT=$(grep -o "php 127.0.0.1:[0-9]*" $LOGS/web-upg.log | cut -d: -f2)
USER=$(id -un) python3 $H_DIR/13-load.py $PHPPORT $UPG_WEB/releases/p-49b91bc40b/api/index.php $LOGS/load-people.json "$LOGS/load-$(echo "$label" | tr ' ,' '--').json" \
  --burst $burst --children $children --minutes $minutes --skip $skip --label "$label" 2>&1 | tee -a $LOGS/load.out
echo "LOAD RUN DONE: $label" | tee -a $LOGS/load.out
