#!/bin/sh
# Puts a release on the web host, makes it live, goes back. Run it ON THE HOST, from the uploaded release folder.
#
#   sh switch.sh install     check the upload, unpack it beside the live release. Visitors notice nothing.
#   sh switch.sh migrate     bring the database up to date for this release (old releases keep working with it)
#   sh switch.sh live        make this release the live one
#   sh switch.sh back        make the previous release live again
#   sh switch.sh status      what is live, what is here
#   sh switch.sh tidy        delete all but the live and the previous release
#
# Where things are comes from two lines in ~/snowday-private/release.conf (SNOWDAY_RELEASE_CONF names another file):
#   WEB=/home/ACCOUNT/domains/example.test/public_html/game      the folder the web address opens
#   APP=/home/ACCOUNT/domains/example.test                       a folder above public_html, for the server code
#
# The switch is one small file, WEB/.htaccess, replaced in a single step: visitors get the old release or the new one,
# never a mix. This script writes only WEB/releases/, the Snow Day block in WEB/.htaccess, and snowday-* in APP.
set -eu
umask 022

say() { printf '%s\n' "$*"; }
die() { printf 'switch: %s\n' "$*" >&2; exit 1; }

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CONF=${SNOWDAY_RELEASE_CONF:-$HOME/snowday-private/release.conf}
[ -f "$CONF" ] || die "there is no $CONF. docs/RELEASE.md shows its two lines."
WEB=$(sed -n 's/^WEB=//p' "$CONF" | tail -n 1 | tr -d '\r'); APP=$(sed -n 's/^APP=//p' "$CONF" | tail -n 1 | tr -d '\r')
WEB=${WEB%/}; APP=${APP%/}
case $WEB in /*/*) ;; *) die "WEB= in $CONF must be a full folder name." ;; esac
case $APP in /*/*) ;; *) die "APP= in $CONF must be a full folder name." ;; esac
[ -d "$WEB" ] || die "the web folder $WEB does not exist."
[ -d "$APP" ] || die "the folder $APP does not exist."
case $APP/ in "$WEB"/*|*/public_html/*) die "APP must be above the web folder: the server code is not for the web." ;; esac
case $WEB/ in "$APP"/*) ;; *) die "WEB must be somewhere inside APP, or the game cannot find its server code." ;; esac
POINTER=$WEB/.htaccess

ok_name() { printf '%s' "$1" | grep -Eqx '(v[0-9]|p-[0-9a-f])[A-Za-z0-9_.-]*'; }
name_of_upload() {
  [ -f "$HERE/release.json" ] || die "run this from the uploaded release folder (no release.json here)."
  N=$(sed -n 's/.*"release": "\([^"]*\)".*/\1/p' "$HERE/release.json")
  ok_name "$N" || die "release.json names no release."
}
live_name() { [ -f "$POINTER" ] && sed -n 's/^ *RewriteRule ^(\.\*)\$ releases\/\([A-Za-z0-9_.-]*\)\/\$1 \[L\].*/\1/p' "$POINTER" | head -n 1 || true; }
previous_name() { [ -f "$POINTER" ] && sed -n 's/^# previous: \([A-Za-z0-9_.-]*\).*/\1/p' "$POINTER" | head -n 1 || true; }

# Every file there, every file whole, nothing extra.
whole() {
  [ -f "$1/files.sha256" ] || return 1
  (cd "$1" && sha256sum --quiet -c files.sha256 >/dev/null 2>&1) || return 1
  want=$(wc -l < "$1/files.sha256"); have=$(find "$1" -type f ! -name files.sha256 | wc -l)
  [ "$want" -eq "$have" ]
}
# unpack ZIP, FOLDER INSIDE IT, PLACE: into a hidden folder first, given its real name only once it is complete
unpack() {
  if [ -e "$3" ]; then
    whole "$3" || die "$3 is already there but is not complete. Delete that folder and run install again."
    cmp -s "$3/files.sha256" "$TMPD/list" || die "$3 is already there with other contents. A release never changes: make a new version."
    say "already there: $3"; return 0
  fi
  part=$(dirname "$3")/.incoming-$$; rm -rf "$part"; mkdir -p "$part"
  if ! unzip -q "$1" -d "$part" || ! whole "$part/$2"; then rm -rf "$part"; die "could not unpack $1 completely (is the disk full?). Nothing has changed."; fi
  mv -T "$part/$2" "$3"; rm -rf "$part"
  say "unpacked: $3"
}
point_to() {   # NEW PREVIOUS
  tmp=$WEB/.htaccess.new-$$
  # The host's own lines (a password on the practice site, "always use https") are kept, and come first: our last rule
  # catches every address. The echo is for a file whose last line has no end.
  { [ ! -f "$POINTER" ] || { sed '/^# BEGIN SNOW DAY/,/^# END SNOW DAY/d' "$POINTER"; echo; } | cat -s
    sed 's/__LIVE__/'"$1"'/; s/__PREVIOUS__/'"$2"'/' <<'BLOCK'
__POINTER__
BLOCK
  } > "$tmp"
  [ -s "$tmp" ] && grep -q "releases/$1/" "$tmp" || { rm -f "$tmp"; die "could not write $tmp. Nothing has changed."; }
  mv -f "$tmp" "$POINTER"
}
ready() {
  whole "$WEB/releases/$1" || die "release $1 is not complete in $WEB/releases/. Nothing has changed."
  whole "$APP/snowday-app-$1" || die "the server code of $1 is not complete in $APP. Nothing has changed."
}

case ${1:-} in
  install)
    name_of_upload
    (cd "$HERE" && sha256sum --quiet -c SHA256SUMS >/dev/null 2>&1) || die "the upload is not complete. Upload the release folder again. Nothing has changed."
    TMPD=$(mktemp -d); trap 'rm -rf "$TMPD"' EXIT
    mkdir -p "$WEB/releases"
    unzip -p "$HERE/1-site.zip" "releases/$N/files.sha256" > "$TMPD/list"
    unpack "$HERE/1-site.zip" "releases/$N" "$WEB/releases/$N"
    unzip -p "$HERE/2-server.zip" "snowday-app-$N/files.sha256" > "$TMPD/list"
    unpack "$HERE/2-server.zip" "snowday-app-$N" "$APP/snowday-app-$N"
    cp "$HERE/snowday-run.php" "$APP/.snowday-run.new" && mv -f "$APP/.snowday-run.new" "$APP/snowday-run.php"
    say "release $N is installed. It is not live yet." ;;
  migrate)
    name_of_upload; ready "$N"
    php "$APP/snowday-app-$N/bin/migrate.php"; php "$APP/snowday-app-$N/bin/guards.php" ;;
  live)
    name_of_upload; ready "$N"; old=$(live_name)
    if [ "$old" = "$N" ]; then say "release $N is live already."; exit 0; fi
    point_to "$N" "${old:-none}"
    say "release $N is live. Before it: ${old:-none}." ;;
  back)
    old=$(live_name); to=$(previous_name)
    ok_name "$to" || die "no previous release is noted, so there is nothing to go back to."
    ready "$to"; point_to "$to" "$old"
    say "release $to is live again. (It was $old. The database stays as it is: older releases work with it.)" ;;
  status)
    say "live: $(live_name)"; say "previous: $(previous_name)"
    for d in "$WEB"/releases/*/; do [ -d "$d" ] || continue; n=$(basename "$d"); if whole "$d" && whole "$APP/snowday-app-$n"; then say "here: $n"; else say "here, NOT complete: $n"; fi; done ;;
  tidy)
    live=$(live_name); prev=$(previous_name); ok_name "$live" || die "nothing is live, so nothing is deleted."
    for d in "$WEB"/releases/*/ "$APP"/snowday-app-*/; do
      [ -d "$d" ] || continue; d=${d%/}; n=$(basename "$d"); n=${n#snowday-app-}
      if [ "$n" = "$live" ] || [ "$n" = "$prev" ] || ! ok_name "$n"; then continue; fi
      rm -rf "$d"; say "deleted: $d"
    done ;;
  *) die "say what to do: install, migrate, live, back, status or tidy" ;;
esac
