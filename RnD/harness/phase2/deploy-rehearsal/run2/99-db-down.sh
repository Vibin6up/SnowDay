#!/usr/bin/env bash
. "$(dirname "$0")/00-env.sh"
ns mariadb-admin --no-defaults --socket=/run/mysqld/mysqld.sock --user=$(id -un) shutdown 2>/dev/null; echo "db down"
