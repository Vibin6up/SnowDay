#!/usr/bin/env bash
# Every release has a server folder of its own (snowday-app-NAME, docs/RELEASE.md). The nightly jobs and RUNBOOK.md need one name that
# stays, so this makes two links in the home folder to whatever is live (after "back" across a change of the database: to the newer release):
#   the real site:      ~/snowday-app   and  ~/snowday-private
#   the practice site:  ~/practice-app  and  ~/practice-private
# "sh switch.sh live" and "back" run it. By hand, after a switch in the panel:   bash ~/domains/ADDRESS/snowday-app-NAME/bin/link_live.sh
# Which site it is says "env" in the config beside the release: production, or staging for the practice site.
set -euo pipefail
export PATH="${PATH:-/usr/local/bin:/usr/bin:/bin}"
me="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
site="$(dirname "$me")"
home="${SNOWDAY_HOME:-${HOME:-$(getent passwd "$(id -u)" | cut -d: -f6)}}"
stop() { printf 'error: %s\nNO LINK WAS MADE, so the night jobs of this site do not run its live release.\n' "$*" >&2; exit 1; }
[ -s "$site/snowday-private/config.php" ] || stop "there is no config: $site/snowday-private/config.php. docs/RELEASE.md, part 1, makes it."

live="$(find "$site/public_html" -maxdepth 3 -name .htaccess -type f -exec sed -n 's/^[[:space:]]*RewriteRule ^(\.\*)\$ releases\/\([A-Za-z0-9._-]*\)\/\$1 \[L\].*/\1/p' {} + 2> /dev/null | sort -u)"
[ -n "$live" ] || stop "no release is live yet in $site/public_html. Next: sh switch.sh live"
[ "$(printf '%s\n' "$live" | wc -l)" = 1 ] || stop "two sites share the folder $site: $(echo $live) are both live under its public_html. Each address needs a folder of its own: docs/RELEASE.md, part 1."
app="$site/snowday-app-$live"
[ -f "$app/bin/nightly.php" ] || stop "the server folder of the live release is missing: $app. Next: sh switch.sh install, in the upload of $live"

if [ -f "$app/bin/check_setup.php" ]; then env="$(cd / && env -u SNOWDAY_CONFIG "${PHP:-php}" "$app/bin/check_setup.php" --site)" || stop "the config and the live release do not belong together"
else env="$("${PHP:-php}" -r '$c = require $argv[1]; echo $c["env"] ?? "";' -- "$site/snowday-private/config.php")"; fi      # a release from before check_setup.php
case "$env" in
  production) name=snowday ;;
  staging) name=practice ;;
  *) stop "\"env\" in the config is neither production nor staging" ;;
esac
in_the_way() { # a link, or a real folder that somebody made under this name
  [ -e "$1" ] && [ ! -L "$1" ] || return 0
  stop "$1 is a real folder, but that name is needed for a link. It holds: $(ls -A "$1" | head -n 5 | tr '\n' ' ')
These things belong to no site. Next: move the folder out of the way and run this again:
  mv $1 $1-old
  bash $app/bin/link_live.sh"
}
in_the_way "$home/$name-private"; in_the_way "$home/$name-app"
# The night jobs and RUNBOOK's scripts must know every table of the database, or they could not promise to delete a child. After "back" the live
# release may be older than the database: then they stay with the newer release that changed it, which knows both.
jobs="$app"; why=
if [ -f "$app/bin/check_setup.php" ]; then
  newest="$(cd / && env -u SNOWDAY_CONFIG "${PHP:-php}" "$app/bin/check_setup.php" --newest)" || stop "the database cannot be asked which release it belongs to"
  if [ -n "$newest" ] && [ ! -f "$app/migrations/$newest" ]; then
    jobs="$(for a in "$site"/snowday-app-*; do [ -f "$a/migrations/$newest" ] && [ -f "$a/bin/nightly.php" ] && printf '%s\n' "$a"; done | sort -V | tail -n 1)"
    [ -n "$jobs" ] || stop "the database was changed by a newer release ($newest), and no such release is here any more. Next: sh switch.sh install, in the upload of that newer release, then this again"
    why="   (not $live: the database was changed after it, and only this release knows all of it)"
  fi
fi
link() { [ "$(cd "$2" 2> /dev/null && pwd -P)" = "$1" ] || ln -sfn "$1" "$2"; echo "$2 -> $1"; }
link "$site/snowday-private" "$home/$name-private"
link "$jobs" "$home/$name-app"
[ -z "$why" ] || echo "$why"
