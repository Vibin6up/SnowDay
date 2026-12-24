#!/usr/bin/env bash
# The stand-in web server (the project's own tools/release/apache_sim.py) for one site, inside the namespace.
#   04-web.sh up practice|real      04-web.sh down practice|real
. "$(dirname "$0")/00-env.sh"
site=$2; case $site in practice) web=$PRAC_WEB; port=8090 ;; real) web=$REAL_WEB; port=8091 ;; *) exit 2 ;; esac
pidf=$LOGS/web-$site.pid
case $1 in
  up) ( cd $CLONE && HOME=$HOSTHOME ns setsid python3 tools/release/apache_sim.py "$web" --port $port --home "$HOSTHOME" > $LOGS/web-$site.log 2>&1 < /dev/null & echo $! > $pidf )
      for i in $(seq 60); do ns curl -s -o /dev/null http://127.0.0.1:$port/ && { echo "$site up on $port"; exit 0; }; sleep 0.25; done; echo "not up"; tail $LOGS/web-$site.log; exit 1 ;;
  down) [ -f $pidf ] && kill -TERM $(cat $pidf) 2>/dev/null; ~/.cache/snowday-tools/waitfor --every 1 --max 20 pid $(cat $pidf) >/dev/null 2>&1 || true; rm -f $pidf; echo "$site down" ;;
esac
