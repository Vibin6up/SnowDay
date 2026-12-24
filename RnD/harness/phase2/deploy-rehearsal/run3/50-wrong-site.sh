#!/usr/bin/env bash
# N2: what does a site answer, and does anything get written?   50-wrong-site.sh fp DB | probe PORT ORIGIN [CODE]
. "$(dirname "$0")/00-env.sh"
case $1 in
  fp)   # one line that changes when any row of any table of DB changes
    for t in $(dbadmin -N -e "SELECT table_name FROM information_schema.tables WHERE table_schema='$2' AND table_type='BASE TABLE' ORDER BY 1"); do
      dbadmin -N $2 -e "CHECKSUM TABLE \`$t\`; SELECT COUNT(*) FROM \`$t\`" | tr '\n' ' '; done | md5sum | cut -c1-12 ;;
  probe) port=$2; origin=$3; code=${4:-ABCDEF}
    c() { local m=$1 p=$2 d=$3; ns curl -s -o $LOGS/p.body -w '%{http_code}' -X $m -H "Origin: $origin" -H 'Content-Type: application/json' ${d:+-d "$d"} "http://127.0.0.1:$port$p" > $LOGS/p.code
      printf '%-34s %s  %s\n' "$m $p" "$(cat $LOGS/p.code)" "$(head -c 150 $LOGS/p.body | tr '\n' ' ')"; }
    c GET /api/v1/health; c GET /api/v1/bootstrap; c GET /api/v1/me
    c POST /api/v1/auth/nonce '{}'; c POST /api/v1/auth/roster/names "{\"code\":\"$code\"}"
    c POST /api/v1/auth/roster/sign-in "{\"code\":\"$code\",\"handle\":\"x\",\"pictures\":[1,2,3]}"
    c POST /api/v1/auth/google '{"credential":"x.y.z"}'
    c POST /api/v1/client-errors '{"build":"p-test","message":"rehearsal: a made-up error","device":"chromebook"}'
    c GET /api/v1/no/such/call
    for p in / /teach/ /legal/privacy.html /release.json; do printf '%-34s %s\n' "GET $p (a page)" "$(ns curl -s -o /dev/null -w '%{http_code} %{size_download} bytes' http://127.0.0.1:$port$p)"; done ;;
esac
