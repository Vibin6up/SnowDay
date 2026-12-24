#!/usr/bin/env bash
# Start / stop the stand-in web server (the project's own Apache stand-in) for one site.
#   04-web.sh up practice|real [workers]     04-web.sh down practice|real
H_DIR="$(cd "$(dirname "$0")" && pwd)"; . "$H_DIR/00-env.sh"
site=$2; case $site in practice) web=$PRAC_WEB; port=18090 ;; real) web=$REAL_WEB; port=18091 ;; upg) web=$UPG_WEB; port=18092 ;; *) exit 2 ;; esac
pidf=$LOGS/web-$site.pid
case $1 in
  up) cd $CLONE; HOME=$HOSTHOME setsid python3 $H_DIR/04-sim.py "$web" $port "$HOSTHOME" "${3:-2}" > $LOGS/web-$site.log 2>&1 < /dev/null & echo $! > $pidf
      for i in $(seq 60); do curl -s -o /dev/null http://127.0.0.1:$port/ && { echo "$site up on $port (workers ${3:-2})"; exit 0; }; sleep 0.25; done; echo "not up"; tail $LOGS/web-$site.log; exit 1 ;;
  down) [ -f $pidf ] && kill -TERM $(cat $pidf) 2>/dev/null; ~/.cache/snowday-tools/waitfor --every 1 pid $(cat $pidf) >/dev/null 2>&1 || true; rm -f $pidf; echo "$site down" ;;
esac
