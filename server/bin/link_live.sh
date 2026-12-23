#!/usr/bin/env bash
# Every release has a server folder of its own (snowday-app-NAME, docs/RELEASE.md). The nightly jobs and RUNBOOK.md need one name that
# stays, so this makes two links in the home folder to whatever is live:
#   the real site:      ~/snowday-app   and  ~/snowday-private
#   the practice site:  ~/practice-app  and  ~/practice-private
# Run it after every "live" and "back", from any release of that site:   bash ~/domains/.../snowday-app-NAME/bin/link_live.sh
# Which site it is says "env" in the config beside the release: production, or staging for the practice site.
set -euo pipefail
export PATH="${PATH:-/usr/local/bin:/usr/bin:/bin}"
me="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
site="$(dirname "$me")"
home="${SNOWDAY_HOME:-${HOME:-$(getent passwd "$(id -u)" | cut -d: -f6)}}"
stop() { echo "error: $*. Nothing was changed." >&2; exit 1; }
[ -s "$site/snowday-private/config.php" ] || stop "there is no config: $site/snowday-private/config.php"

live="$(find "$site/public_html" -maxdepth 3 -name .htaccess -type f -exec sed -n 's/^[[:space:]]*RewriteRule ^(\.\*)\$ releases\/\([A-Za-z0-9._-]*\)\/\$1 \[L\].*/\1/p' {} + 2> /dev/null | sort -u)"
[ -n "$live" ] || stop "no release is live yet in $site/public_html"
[ "$(printf '%s\n' "$live" | wc -l)" = 1 ] || stop "more than one release is live under $site/public_html: $(echo $live)"
app="$site/snowday-app-$live"
[ -f "$app/bin/nightly.php" ] || stop "the server folder of the live release is missing: $app"

env="$("${PHP:-php}" -r '$c = require $argv[1]; echo $c["env"] ?? "";' -- "$site/snowday-private/config.php")"
case "$env" in
  production) name=snowday ;;
  staging) name=practice ;;
  *) stop "\"env\" in the config is neither production nor staging" ;;
esac
link() { # target, link
  if [ -e "$2" ] && [ ! -L "$2" ] && [ "$(cd "$2" && pwd -P)" != "$1" ]; then
    # docs/RELEASE.md puts release.conf into ~/snowday-private: with nothing else in it, it moves in with the config.
    if [ -z "$(find "$2" -mindepth 1 -maxdepth 1 ! -name '*.conf')" ]; then
      for f in "$2"/*.conf; do [ ! -e "$f" ] || { [ ! -e "$1/$(basename "$f")" ] || stop "$(basename "$f") is in $2 and in $1"; mv "$f" "$1/"; }; done
      rmdir "$2"
    else stop "$2 is a folder with things of its own in it"; fi
  fi
  [ "$(cd "$2" 2> /dev/null && pwd -P)" = "$1" ] || ln -sfn "$1" "$2"
  echo "$2 -> $1"
}
link "$site/snowday-private" "$home/$name-private"
link "$app" "$home/$name-app"
