#!/bin/bash
# P-09 second review: a second web server of the reviewer's own on the same private database, with more workers, so that
# requests really run at the same moment and workers can be killed. Usage: srv.sh <checkout> <port> <instance name> [workers]
# Stop it with: kill $(cat <checkout>/../srv-<port>.pid)
ROOT=$1; PORT=$2; NAME=$3; W=${4:-16}
cd "$ROOT" || exit 1
SNOWDAY_CONFIG=$HOME/.local/share/snowday-dev/$NAME/config.php PHP_CLI_SERVER_WORKERS=$W exec php -d expose_php=0 -S 127.0.0.1:$PORT -t "$ROOT" "$ROOT/server/dev-router.php"
