#!/usr/bin/env bash
# Try to fetch things that must never be served. Usage: 05-probe.sh BASEURL RELEASENAME
B=$1; N=$2
for p in /.htaccess /.git/config /.git/HEAD /releases/ /releases/$N/ /releases/$N/.htaccess /releases/$N/release.json /releases/$N/files.sha256 /release.json /files.sha256 \
  /snowday-private/config.php /../snowday-private/config.php /%2e%2e/snowday-private/config.php /..%2fsnowday-private/config.php \
  /snowday-app-$N/src/autoload.php /../snowday-app-$N/migrations/0001_init.sql /snowday-app-$N/migrations/0001_init.sql /snowday-app-$N/bin/migrate.php \
  /server/bin/migrate.php /server/migrations/0001_init.sql /server/config.example.php /migrations/0001_init.sql /bin/migrate.php \
  /snowday-private/logs/ /snowday-private/backups/ /snowday-private/deletions.log /logs/ /backups/ /snowday-run.php /../snowday-run.php \
  /api/ /api/index.php /api/.htaccess /api/v1/health /releases/$N/api/v1/health /releases/$N/api/index.php /api/v1/../../../snowday-private/config.php \
  /teach/.htaccess /js/ /assets/ /legal/ /docs/RELEASE.md /RnD/ /tools/release/switch.sh /package.json /config.php /dist/ ; do
  printf '%s\t%s\n' "$(curl -s -o /dev/null -w '%{http_code} %{size_download}' --path-as-is "$B$p")" "$p"
done
