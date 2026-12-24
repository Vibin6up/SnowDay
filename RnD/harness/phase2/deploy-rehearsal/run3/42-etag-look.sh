#!/usr/bin/env bash
# Shows that the planted fingerprint is really served: a seeded child signs in on the dev copy (test sign-in, local only) and asks for its settings.
. "$(dirname "$0")/00-env.sh"
P=$(python3 -c "import json,os;print(json.load(open(os.path.expanduser('~/.local/share/snowday-dev/dreh3/state.json')))['web_port'])")
J=$LOGS/etag.jar; rm -f $J
ns curl -s -c $J -b $J -H "Origin: http://localhost:$P" -H 'Content-Type: application/json' -d "{\"google_id\":\"$1\"}" http://localhost:$P/api/v1/auth/test | cut -c1-200; echo
ns curl -s -b $J -D - -o /dev/null http://localhost:$P/api/v1/me/config | grep -i "^etag\|^HTTP"
ns curl -s -b $J http://localhost:$P/api/v1/me | cut -c1-160; echo
