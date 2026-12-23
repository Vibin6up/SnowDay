#!/bin/sh
# Puts a release on the web host, makes it live, goes back. Run it ON THE HOST, from the uploaded release folder.
#
#   sh switch.sh setup ADDRESS   once for each address: makes the private folder, its config with fresh random keys, and the backup key
#   sh switch.sh install         check the upload, unpack it beside the live release. Visitors notice nothing.
#   sh switch.sh check           is the config filled in, does the database open? Says in words what is still to do
#   sh switch.sh migrate         a backup first, then bring the database up to date for this release (older releases keep working with it)
#   sh switch.sh live            make this release the live one, and let the night jobs run it
#   sh switch.sh back            make the release before it live again
#   sh switch.sh status          what is live, what is here
#   sh switch.sh tidy [--yes]    say which old releases can go; with --yes delete them
#
# A practice release (its name begins with p-) works only on the practice site, a real one only on the real site. "setup" notes where each
# site is, in ~/snowday-practice.conf and ~/snowday-real.conf: two lines, WEB= the folder the address opens, APP= the folder above public_html.
#
# The switch is one small file, WEB/.htaccess, replaced in a single step: visitors get the old release or the new one,
# never a mix. This script writes only WEB/releases/, the Snow Day block in WEB/.htaccess, snowday-* in APP, and the links and notes in the home folder.
set -eu
umask 022

HOME=${HOME:-$(getent passwd "$(id -u)" | cut -d: -f6)}; export HOME      # the panel's cron form may give none
PATH=${PATH:-/usr/local/bin:/usr/bin:/bin}; export PATH
say() { printf '%s\n' "$*"; }
die() { printf 'switch: %s\n' "$*" >&2; exit 1; }
ok_name() { printf '%s' "$1" | grep -Eqx '(v[0-9]|p-[0-9a-f])[A-Za-z0-9_.-]*'; }

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
[ -f "$HERE/release.json" ] || die "run this from the uploaded release folder (no release.json here)."
N=$(sed -n 's/.*"release": "\([^"]*\)".*/\1/p' "$HERE/release.json")
ok_name "$N" || die "release.json names no release."
case $N in p-*) KIND=practice OTHER=real ;; *) KIND=real OTHER=practice ;; esac
CONF=${SNOWDAY_RELEASE_CONF:-$HOME/snowday-$KIND.conf}

read_conf() {
  [ -f "$CONF" ] || die "this is the first release for the $KIND site here. Begin with: sh switch.sh setup ADDRESS     (docs/RELEASE.md, part 1)"
  WEB=$(sed -n 's/^WEB=//p' "$CONF" | tail -n 1 | tr -d '\r'); APP=$(sed -n 's/^APP=//p' "$CONF" | tail -n 1 | tr -d '\r')
  WEB=${WEB%/}; APP=${APP%/}
  case $WEB in /*/*) ;; *) die "WEB= in $CONF must be a full folder name." ;; esac
  case $APP in /*/*) ;; *) die "APP= in $CONF must be a full folder name." ;; esac
  [ -d "$WEB" ] || die "the web folder $WEB does not exist."
  [ -d "$APP" ] || die "the folder $APP does not exist."
  case $APP/ in "$WEB"/*|*/public_html/*) die "APP must be above the web folder: the server code is not for the web." ;; esac
  case $WEB/ in "$APP"/*) ;; *) die "WEB must be somewhere inside APP, or the game cannot find its server code." ;; esac
  # One app folder, one site: a second one would take the first one's config, and so its database.
  other=$HOME/snowday-$OTHER.conf
  if [ "$CONF" != "$other" ] && [ -f "$other" ] && [ "$(sed -n 's/^APP=//p' "$other" | tail -n 1 | tr -d '\r')" -ef "$APP" ]; then
    die "$APP belongs to the $OTHER site already ($other). Nothing has changed. The $KIND site needs a folder of its own: docs/RELEASE.md, part 1."
  fi
  POINTER=$WEB/.htaccess
}
live_name() { [ -f "$POINTER" ] && sed -n 's/^ *RewriteRule ^(\.\*)\$ releases\/\([A-Za-z0-9_.-]*\)\/\$1 \[L\].*/\1/p' "$POINTER" | head -n 1 || true; }
# "# previous:" lists the releases that were live before this one, the newest first. "back" takes the first of them off.
before() { [ -f "$POINTER" ] && sed -n 's/^# previous: *\([A-Za-z0-9_. -]*\).*/\1/p' "$POINTER" | head -n 1 | sed 's/\bnone\b//g; s/^ *//; s/ *$//' || true; }
first() { set -- $1; printf '%s' "${1:-}"; }
rest() { set -- $1; [ $# -eq 0 ] || shift; printf '%s' "$*"; }
five() { set -- $1; printf '%s' "${1:-}${2:+ $2}${3:+ $3}${4:+ $4}${5:+ $5}"; }

# Every file there, every file whole, nothing extra.
whole() {
  [ -f "$1/files.sha256" ] || return 1
  (cd "$1" && sha256sum --quiet -c files.sha256 >/dev/null 2>&1) || return 1
  want=$(wc -l < "$1/files.sha256"); have=$(find "$1" -type f ! -name files.sha256 | wc -l)
  [ "$want" -eq "$have" ]
}
whole_upload() { (cd "$HERE" && sha256sum --quiet -c SHA256SUMS >/dev/null 2>&1) || die "the upload is not complete. Upload the release folder again. Nothing has changed."; }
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
point_to() {   # NEW, "THE ONES BEFORE"
  tmp=$WEB/.htaccess.new-$$
  # The host's own lines (a password on the practice site, "always use https") are kept, and come first: our last rule
  # catches every address. The echo is for a file whose last line has no end.
  { [ ! -f "$POINTER" ] || { sed '/^# BEGIN SNOW DAY/,/^# END SNOW DAY/d' "$POINTER"; echo; } | cat -s
    sed 's/__LIVE__/'"$1"'/; s/__PREVIOUS__/'"${2:-none}"'/' <<'BLOCK'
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
job() { php "$APP/snowday-run.php" "$@"; }
has_config() { [ -f "$APP/snowday-private/config.php" ]; }
# The night jobs and every command of RUNBOOK.md go through two links in the home folder.
follow() {
  if ! has_config; then say "There is no config in $APP/snowday-private, so this site has the game only: no sign-in and no night jobs."; return 0; fi
  say "Links for the night jobs:"
  if [ -f "$APP/snowday-app-$1/bin/link_live.sh" ] && bash "$APP/snowday-app-$1/bin/link_live.sh" && job "$1" load_skills; then return 0; fi
  printf '\n*** %s IS LIVE, BUT THE NIGHT JOBS ARE NOT READY: no backups, no clean-up. Do what the lines above say, then run this command again. ***\n' "$1" >&2
  exit 3
}

case ${1:-} in
  setup)
    A=${2:-}
    printf '%s' "$A" | grep -Eqx '[a-z0-9-]+(\.[a-z0-9-]+)+' || die "type the address of the $KIND site after setup, in small letters and without https://, such as: sh switch.sh setup game.example"
    APP=$HOME/domains/$A; WEB=$APP/public_html
    [ -d "$WEB" ] || die "there is no folder $WEB. In the panel, add $A as a website of its own (not as a subdomain inside another site): docs/RELEASE.md, part 1. Here are: $(ls "$HOME/domains" 2>/dev/null | tr '\n' ' ')"
    whole_upload
    [ ! -f "$CONF" ] || grep -qx "WEB=$WEB" "$CONF" || die "$CONF says that the $KIND site is somewhere else: $(sed -n 's/^WEB=//p' "$CONF"). Nothing has changed. If it has moved, delete that file first."
    [ -f "$CONF" ] || printf 'WEB=%s\nAPP=%s\n' "$WEB" "$APP" > "$CONF"
    read_conf || exit 1
    P=$APP/snowday-private; C=$P/config.php
    (umask 077; mkdir -p "$P"); chmod 700 "$P"
    if [ -f "$C" ]; then say "already there, left as it is: $C"
    else
      env=production; [ "$KIND" = real ] || env=staging
      key() { openssl rand -hex 32; }
      ( umask 077; unzip -p "$HERE/2-server.zip" "snowday-app-$N/config.example.php" | sed \
          -e "s/'env' => 'production'/'env' => '$env'/" -e "s#'https://CHANGE_ME'#'https://$A'#" \
          -e "s/'email_pepper' => 'CHANGE_ME'/'email_pepper' => '$(key)'/" -e "s/'ip_pepper' => 'CHANGE_ME'/'ip_pepper' => '$(key)'/" -e "s/'csrf_key' => 'CHANGE_ME'/'csrf_key' => '$(key)'/" > "$C.new" )
      grep -q "'https://$A'" "$C.new" && [ "$(grep -Ec "=> '[0-9a-f]{64}'" "$C.new")" = 3 ] || { rm -f "$C.new"; die "the config could not be made. Is openssl on this host?"; }
      mv "$C.new" "$C"; say "made: $C, with three random keys"
    fi
    if [ ! -s "$P/backup.key" ]; then (umask 077; openssl rand -hex 32 > "$P/backup.key"); say "made: $P/backup.key"; fi
    say "This is the $KIND site, https://$A. Next: fill in the lines of config.php that docs/RELEASE.md, part 1, names. Then: sh switch.sh install" ;;
  install)
    read_conf; whole_upload
    TMPD=$(mktemp -d); trap 'rm -rf "$TMPD"' EXIT
    mkdir -p "$WEB/releases"
    unzip -p "$HERE/1-site.zip" "releases/$N/files.sha256" > "$TMPD/list"
    unpack "$HERE/1-site.zip" "releases/$N" "$WEB/releases/$N"
    unzip -p "$HERE/2-server.zip" "snowday-app-$N/files.sha256" > "$TMPD/list"
    unpack "$HERE/2-server.zip" "snowday-app-$N" "$APP/snowday-app-$N"
    cp "$HERE/snowday-run.php" "$APP/.snowday-run.new" && mv -f "$APP/.snowday-run.new" "$APP/snowday-run.php"
    say "release $N is installed on the $KIND site. It is not live yet. Next: sh switch.sh check" ;;
  check)
    read_conf; ready "$N"; job "$N" check_setup ;;
  migrate)
    read_conf; ready "$N"
    job "$N" check_setup || die "the setup is not ready, so the database was not touched. Do what TO DO says, then run this again."
    waiting=$(job "$N" migrate --status) || die "the database was not touched."
    case $waiting in *waiting:*)
      old=$(live_name)
      if [ -n "$old" ] && [ -f "$APP/snowday-app-$old/bin/backup.sh" ]; then
        say "A backup first:"; (unset SNOWDAY_CONFIG; bash "$APP/snowday-app-$old/bin/backup.sh") || die "that backup failed, so the database was not touched."
      fi
      job "$N" class_kinds
      job "$N" migrate || die "the database step failed. The site still runs ${old:-as before}. Do NOT type live. What to do now: docs/RELEASE.md, part 4, \"The database step failed\"." ;;
    esac
    job "$N" guards
    say "The database is ready for $N. Next: sh switch.sh live" ;;
  live)
    read_conf; ready "$N"; old=$(live_name)
    if has_config; then
      waiting=$(job "$N" migrate --status) || die "the database cannot be asked. Nothing has changed. Next: sh switch.sh check"
      case $waiting in *waiting:*) printf '%s\n' "$waiting" >&2; die "the database is not ready for $N. Nothing has changed. Next: sh switch.sh migrate" ;; esac
    fi
    if [ "$old" = "$N" ]; then say "release $N is live already."
    else point_to "$N" "$(five "$old $(before)")"; say "release $N is live on the $KIND site. Before it: ${old:-none}."; fi
    follow "$N" ;;
  back)
    read_conf; old=$(live_name); list=$(before); to=$(first "$list")
    [ -n "$to" ] && ok_name "$to" || die "$old is live, and no release before it is noted, so there is nothing to go back to. Nothing has changed."
    ready "$to"; say "Leaving $old, going back to $to."
    point_to "$to" "$(rest "$list")"
    say "release $to is live again. (The database stays as it is: older releases work with it.) To return to $old later: sh switch.sh live, in the upload of $old."
    follow "$to" ;;
  status)
    read_conf
    say "site: $KIND ($WEB)"; say "live: $(live_name)"; say "before it: $(before)"
    for d in "$WEB"/releases/*/; do [ -d "$d" ] || continue; n=$(basename "$d"); if whole "$d" && whole "$APP/snowday-app-$n"; then say "here: $n"; else say "here, NOT complete: $n"; fi; done ;;
  tidy)
    read_conf; live=$(live_name); prev=$(first "$(before)"); ok_name "$live" || die "nothing is live, so nothing is deleted."
    say "Kept: $live (live)${prev:+, $prev (the one before it)}."; any=
    for d in "$WEB"/releases/*/ "$APP"/snowday-app-*/; do
      [ -d "$d" ] || continue; d=${d%/}; n=$(basename "$d"); n=${n#snowday-app-}
      if [ "$n" = "$live" ] || [ "$n" = "$prev" ] || ! ok_name "$n"; then continue; fi
      any=1
      if [ "${2:-}" = --yes ]; then rm -rf "$d"; say "deleted: $d"; else say "would go: $d"; fi
    done
    if [ -z "$any" ]; then say "Nothing else is here."; elif [ "${2:-}" != --yes ]; then say "Nothing was deleted. To delete these: sh switch.sh tidy --yes"; fi ;;
  *) die "say what to do: setup, install, check, migrate, live, back, status or tidy" ;;
esac
