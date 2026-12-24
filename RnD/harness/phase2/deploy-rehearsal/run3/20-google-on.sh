#!/usr/bin/env bash
# Rehearsal aid, NOT an owner step: lets the pretend Google of 20-pretend-google.php stand in for the real one on a stand-in site.
#   20-google-on.sh APPFOLDER on     env local, a made-up client ID, the pretend key set, cookies over plain http
#   20-google-on.sh APPFOLDER off    puts the owner's config back
. "$(dirname "$0")/00-env.sh"
C=$1/snowday-private/config.php
case $2 in
  on) cp -p $C $C.owner
      keys=$(ns php $H/20-pretend-google.php $LOGS/pg-key.pem keyset | tr '\n' ' ')
      python3 - "$C" "$keys" <<'PY'
import re, sys
f, keys = sys.argv[1], sys.argv[2]; s = open(f).read()
s = re.sub(r"'env' => '[a-z]+'", "'env' => 'local'", s)
s = re.sub(r"'google_client_id' => '[^']*'", "'google_client_id' => '1234-pretend.apps.googleusercontent.com'", s)
s = s.replace("'cookie' => ['secure' => true]", "'google_keys' => " + keys + ",\n    'cookie' => ['secure' => false]")
open(f, "w").write(s)
PY
      ;;
  off) mv $C.owner $C ;;
esac
sleep 3; grep -o "'env' => '[a-z]*'" $C
