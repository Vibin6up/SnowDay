#!/usr/bin/env bash
. "$(dirname "$0")/00-env.sh"
mariadb-admin --no-defaults --socket=$DBSOCK --user=$(id -un) shutdown
