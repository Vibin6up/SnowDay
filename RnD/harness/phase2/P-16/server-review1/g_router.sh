#!/bin/sh
# G. dev-router.php: what the local web server gives out. Usage: g_router.sh <port of your dev instance>
# Expect 200 only for the public pages; everything else 404 (or the fixed 302 to /teach/owner/).
P=${1:?port}
for u in /legal/privacy.html /legal/legal.css /legal/it-sheet.html /legal/data-columns.csv /legal/check_legal.py /legal/ /legal \
  /legal/../server/config.example.php /legal/%2e%2e/server/config.example.php /legal/..%2fserver%2fconfig.example.php \
  /legal/%2e%2e%2fserver%2fdev.py /teach/owner/../../server/dev.py /teach/owner/%2e%2e/%2e%2e/server/dev.py \
  "/legal/privacy.html%00.php" /legal/privacy.html/ /legal/sub/x.html "/legal/..%5cserver%5cdev.py" /legal/.htaccess \
  /teach/owner /teach/owner/ /teach/owner/index.html //evil.example/teach/owner "/teach/owner?x=//evil.example" \
  /legal/privacy.html.php /legal/PRIVACY.HTML /teach/../RnD/00-DECISIONS.md /teach/%2e%2e/STATE.md \
  "/teach/..%2f..%2f..%2fetc%2fpasswd" /server/tests/run.php /server/migrations/0006_owner_domains.sql \
  /RnD/plan/P-16-owner-server-contract.md /package.json /tools/make_web.py; do
  printf "%-55s " "$u"
  curl -s -o /dev/null -w "%{http_code} %{content_type} %{redirect_url}\n" --path-as-is "http://localhost:$P$u"
done
