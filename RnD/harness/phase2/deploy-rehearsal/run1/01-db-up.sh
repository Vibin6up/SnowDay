#!/usr/bin/env bash
# Start a throwaway MariaDB of our own (never the system one), the way server/dev.py does, on a spare port.
# PIN=7 01-db-up.sh pins it to one CPU core (for the "one-core host" load run).
. "$(dirname "$0")/00-env.sh"
set -e
mkdir -p -m 700 $DBDIR
if [ ! -e $DBDIR/ready ]; then
  mariadb-install-db --no-defaults --datadir=$DBDIR/data --skip-test-db --auth-root-authentication-method=socket --auth-root-socket-user=$(id -un) > $DBDIR/install.log 2>&1
fi
( cd $DBDIR && setsid ${PIN:+taskset -c $PIN} mariadbd --no-defaults --datadir=$DBDIR/data --socket=$DBSOCK --port=$DBPORT --bind-address=127.0.0.1 --skip-name-resolve \
  --pid-file=$DBDIR/db.pid --log-error=$DBDIR/db.log --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci \
  --default-time-zone=+00:00 --innodb-buffer-pool-size=64M --max-connections=${MAXCONN:-50} </dev/null >/dev/null 2>&1 & )
for i in $(seq 120); do dbadmin -e 'SELECT 1' >/dev/null 2>&1 && { touch $DBDIR/ready; echo "db up on $DBPORT"; exit 0; }; sleep 0.25; done
echo "db did not start"; tail $DBDIR/db.log; exit 1
