#!/usr/bin/env bash
# The stand-in web server (the project's own tools/release/apache_sim.py) for one site, inside the namespace.
#   04-web.sh up practice|real      04-web.sh down practice|real
. "$(dirname "$0")/00-env.sh"
site=$2; case $site in practice) web=$PRAC_WEB; port=8090 ;; real) web=$REAL_WEB; port=8091 ;; *) exit 2 ;; esac
case $1 in
  up) ( cd $CLONE && HOME=$HOSTHOME ns setsid python3 tools/release/apache_sim.py "$web" --port $port --home "$HOSTHOME" > $LOGS/web-$site.log 2>&1 < /dev/null & )
      for i in $(seq 60); do ns curl -s -o /dev/null http://127.0.0.1:$port/ && { echo "$site up on $port"; exit 0; }; sleep 0.25; done; echo "not up"; tail $LOGS/web-$site.log; exit 1 ;;
  down) # our own stand-in only: the processes whose command line names this site's folder
      for p in $(pgrep -u $(id -u) -f "apache_sim.py $web |php -S 127.0.0.1:[0-9]* -t $web "); do kill -TERM $p 2>/dev/null; done; sleep 1; echo "$site down" ;;
esac
