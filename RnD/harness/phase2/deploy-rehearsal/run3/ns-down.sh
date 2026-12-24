#!/usr/bin/env bash
. "$(dirname "$0")/00-env.sh"
[ -n "$NSPID" ] && kill "$NSPID" 2>/dev/null; rm -f $LOGS/ns.pid $LOGS/ns.net; echo "namespace down"
