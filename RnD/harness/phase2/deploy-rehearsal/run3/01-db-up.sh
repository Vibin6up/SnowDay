#!/usr/bin/env bash
# The stand-in for the host's MariaDB: a throwaway one of our own INSIDE the namespace, at the places a host has it
# (socket /run/mysqld/mysqld.sock, 127.0.0.1:3306), so that "host=localhost" in a config works as it does on the host.
. "$(dirname "$0")/00-env.sh"
mkdir -p -m 700 $DBDIR
[ -e $DBDIR/ready ] || ns mariadb-install-db --no-defaults --datadir=$DBDIR/data --skip-test-db --auth-root-authentication-method=socket --auth-root-socket-user=$(id -un) > $DBDIR/install.log 2>&1
( cd $DBDIR && ns setsid mariadbd --no-defaults --datadir=$DBDIR/data --socket=/run/mysqld/mysqld.sock --port=3306 --bind-address=127.0.0.1 --skip-name-resolve \
  --pid-file=$DBDIR/db.pid --log-error=$DBDIR/db.log --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci \
  --default-time-zone=+00:00 --innodb-buffer-pool-size=64M --max-connections=50 </dev/null >/dev/null 2>&1 & )
for i in $(seq 120); do dbadmin -e 'SELECT 1' >/dev/null 2>&1 && { touch $DBDIR/ready; echo "db up inside the namespace"; exit 0; }; sleep 0.25; done
echo "db did not start"; tail $DBDIR/db.log; exit 1
