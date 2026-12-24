#!/usr/bin/env bash
# Puts a backup back. Without anything it lists the backups and the command to type.
#   bash server/bin/restore.sh
#   bash server/bin/restore.sh <folder>                                 lists those of another folder, only to look
#   bash server/bin/restore.sh <backup file> <database name>            says what it would do
#   bash server/bin/restore.sh <backup file> <database name> --yes      does it; what is in the database now is copied first
# The database is the one of the private config. A backup says whose it is: only a site's own goes in. On the host the address of the site that is overwritten must be typed. For staging use the restore.sh in staging's own folder.
# In this order: RESTORE-NOT-FINISHED beside the config (while it lies there, no backup is made and the nightly job stands still); a
# copy of what is there (before-restore/, kept 7 days); the backup, with maintenance ON from the first moment there are accounts in it
# again; the newer changes to the tables; the guards; and everybody deleted since the backup is deleted again.
# If anything fails, or the window closes, maintenance stays on: run the same command again. Switching it off is the last step, by
# hand:  php server/bin/flags.php maintenance off
set -euo pipefail
umask 077
export PATH="${PATH:-/usr/local/bin:/usr/bin:/bin}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
php="${PHP:-php}"
client="$(command -v mariadb || command -v mysql)" || { echo "error: the mysql program is not on this computer" >&2; exit 1; }
usage="usage: restore.sh <backup file> <database name> [--yes] [--without-copy] [--site-moved-from=<old address>] [--it-is-ours]"

yes=; nocopy=; moved=; unnamed=; words=()
for a in "$@"; do
  case "$a" in
    --yes) yes=1 ;;
    --without-copy) nocopy=1 ;;
    --it-is-ours) unnamed=1 ;;
    --site-moved-from=?*) moved="${a#*=}" ;;
    --*) echo "$usage" >&2; exit 2 ;;
    *) words+=("$a") ;;
  esac
done

work="$(mktemp -d)"
open=
finish() {
  code=$?
  rm -rf "$work"
  if [ "$code" != 0 ] && [ -n "$open" ]; then
    echo "NOT FINISHED. The site stays in maintenance. Do not switch it on: children who were deleted may be back. Run the same command again, or ask the developer." >&2
  fi
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
"$php" "$here/data/db_login.php" "$work/login.cnf" > "$work/where"
{ read -r private; read -r name; read -r env; read -r site || true; } < "$work/where"
marker="$private/RESTORE-NOT-FINISHED"
sql() { "$client" --defaults-extra-file="$work/login.cnf" --default-character-set=utf8mb4 "$@"; }

# The key: BACKUP_KEY, or backup.key beside this config, or the one beside the folder the file lies in (another site's).
key_for() {
  local k
  for k in "${BACKUP_KEY:-}" "$(dirname "$(dirname "$1")")/backup.key" "$private/backup.key"; do
    if [ -n "$k" ] && [ -s "$k" ]; then printf '%s' "$k"; return 0; fi
  done
  return 1
}
unpack() { # a file; quiet about what is wrong with it: state() says that in words
  case "$1" in
    *.enc) openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$(key_for "$1")" -in "$1" 2> /dev/null | gzip -dc 2> /dev/null ;;
    *) gzip -dc "$1" 2> /dev/null ;;
  esac
}
state() { # complete | incomplete | nokey | wrongkey
  local start
  case "$1" in *.enc)
    key_for "$1" > /dev/null || { echo nokey; return; }
    # The first two bytes of a gzip file. With a wrong key they are anything else.
    start="$({ openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$(key_for "$1")" -in "$1" 2> /dev/null || true; } | head -c 2 | od -An -tx1 | tr -d ' \n' || true)"
    [ "$start" = 1f8b ] || { echo wrongkey; return; } ;;
  esac
  if { unpack "$1" || true; } | tail -n 1 | grep -q '^-- Snow Day backup complete: ' && unpack "$1" > /dev/null; then echo complete; else echo incomplete; fi
}
key_help="The key is the file backup.key of the site the backup comes from; you also keep it in your password manager. Put it in a file and name that file in front of the command:
  BACKUP_KEY=~/snowday-private/backup.key bash $here/restore.sh ..."

from="$private"
if [ "${#words[@]}" = 1 ] && [ -d "${words[0]}" ]; then from="$(cd "${words[0]}" && pwd)"; words=(); fi
if [ "${#words[@]}" = 0 ]; then
  [ ! -e "$marker" ] || echo "AN EARLIER RESTORE WAS NOT FINISHED. Run the command below again with the file you chose then ($(cat "$marker"))."
  echo "The database of $private/config.php is $name ($env). The backups in $from, the best choice first:"
  for kind in backups before-restore; do
    { find "$from/$kind" -maxdepth 1 -type f -name 'snowday-*' ! -name '*.part*' -printf '%f\n' 2> /dev/null || true; } | sed -E 's/(.*-)([0-9]{8}-[0-9]{6})(\..*)/\2 \0/' | sort -r | cut -d' ' -f2- | while IFS= read -r f; do
      is="$(state "$from/$kind/$f")"
      at="$(printf '%s' "$f" | sed -E 's/.*-([0-9]{4})([0-9]{2})([0-9]{2})-([0-9]{2})([0-9]{2})[0-9]{2}\..*/\1-\2-\3 \4:\5 UTC/')"
      case "$is-$kind" in
        complete-backups) echo "1|nightly backup of $at|$from/$kind/$f" ;;
        complete-*) echo "2|safety copy: what was there before a restore on $at|$from/$kind/$f" ;;
        nokey-*) echo "3|cannot be opened, the key is missing; $at|$from/$kind/$f" ;;
        wrongkey-*) echo "3|cannot be opened, the key is another one; $at|$from/$kind/$f" ;;
        *) echo "4||$from/$kind/$f" ;;      # not shown: only counted below
      esac
    done
  done | sort -s -t'|' -k1,1 > "$work/all"
  grep -v '^4' "$work/all" | cut -d'|' -f2- > "$work/list" || true
  half="$(grep -c '^4' "$work/all" || true)"
  awk -F'|' '{ print "  " $2 "\n      " $1 }' "$work/list"
  [ -s "$work/list" ] || echo "  (none)"
  [ "$half" = 0 ] || echo "($half more file(s) are not whole databases and are not shown. They cannot be put back.)"
  if [ ! "$from" -ef "$private" ]; then echo "This is not the folder of ${site:-this copy}. Only a backup of ${site:-this copy} itself goes into $name; restore.sh <file> $name says whose a file is."; exit 0; fi
  echo "Choose the newest nightly backup from before the trouble began. A safety copy only to undo a restore."
  echo "To put one back:  bash $here/restore.sh <one of these files> $name"
  exit 0
fi
[ "${#words[@]}" = 2 ] || { echo "$usage" >&2; exit 2; }
file="${words[0]}"
[ -s "$file" ] || { echo "error: no such file: $file" >&2; exit 1; }
file="$(cd "$(dirname "$file")" && pwd)/$(basename "$file")"
[ "${words[1]}" = "$name" ] || { echo "error: the database of $private/config.php is $name, not ${words[1]}. For another site use the restore.sh in that site's own folder." >&2; exit 1; }

# Read it all once before anything is touched: a broken file or a wrong key must stop here.
case "$(state "$file")" in
  complete) ;;
  nokey) printf 'error: this backup is encrypted and its key is not here. Nothing was changed.\n%s\n' "$key_help" >&2; exit 1 ;;
  wrongkey) printf 'error: the key %s does not open this backup. Nothing was changed.\n%s\n' "$(key_for "$file")" "$key_help" >&2; exit 1 ;;
  *) echo "error: this file is not a complete backup. Nothing was changed. Choose another one: bash $here/restore.sh lists them." >&2; exit 1 ;;
esac

tables="$(sql -N -B -e "SELECT table_name FROM information_schema.tables WHERE table_schema = '$name'")"
n="$(printf '%s' "$tables" | grep -c . || true)"
about="$(unpack "$file" | tail -n 1 | sed 's/^-- Snow Day backup complete: //')"
of="$(printf '%s' "$about" | sed -n 's/.* site=\([^ ]*\) .*/\1/p')"
kind="$(printf '%s' "$about" | sed -n 's/.* kind=\([a-z]*\).*/\1/p')"
called() { case "$1" in production) echo "the REAL site" ;; staging) echo "the PRACTICE site" ;; local) echo "a local copy" ;; *) echo "nobody knows which site" ;; esac; }
echo "backup:   $file"
echo "          made on ${of:-?}, $(called "$kind") ($about)"
echo "goes into: ${site:-this local copy}, $(called "$env"): database $name, now with $n tables"
# Only a site's own backup goes in. Made-up children must not take the place of real ones; and a copy of real children on the practice site or
# on somebody's computer would be a second place where they are kept, which no deletion on the real site would reach.
own=
if [ "$kind" = "$env" ] && { [ "$of" = "$site" ] || [ "$env" = local ] || { [ -n "$moved" ] && [ "$of" = "$moved" ]; }; }; then own=1; fi
if [ -z "$of$kind" ]; then
  # From a version before backups said whose they are.
  if [ -n "$unnamed" ]; then own=1; else
    echo "error: this backup was made by an earlier version, which did not write down whose it is. Nothing was changed. If you know that it is one of ${site:-this copy}, add --it-is-ours" >&2; exit 1
  fi
fi
if [ -z "$own" ] && [ "$kind" = production ]; then
  echo "error: this is a backup of the REAL site. It goes back into the real site only, never anywhere else: every copy of real children would be one more place to delete them from. Nothing was changed." >&2
  [ "$env" != production ] || echo "Did this site have the address $of before? Then add --site-moved-from=$of" >&2
  exit 1
fi
if [ -z "$own" ]; then
  echo "error: this backup is not one of $site. Nothing was changed. bash $here/restore.sh lists this site's own." >&2
  [ "$kind" != "$env" ] || echo "Did this site have the address $of before? Then add --site-moved-from=$of" >&2
  exit 1
fi
[ ! -e "$marker" ] || echo "An earlier restore was not finished. This one starts again from the beginning; the copy that one made of the old data is kept."
if [ "$env" = production ]; then
  echo
  echo "  *** THIS IS THE LIVE DATABASE. Everything since that backup will be lost. ***"
  echo
elif [ "$n" != 0 ]; then
  echo "Everything in $name will be replaced."
fi
# The list of what was deleted. A backup of another site comes with that site's list, one folder up from it.
lists=()
newest="$(printf '%s' "$about" | sed -n 's/.* newest=\([A-Za-z0-9_.]*\).*/\1/p')"
if [ -n "$newest" ] && [ "$newest" != none ] && [ ! -f "$here/../migrations/$newest" ]; then
  echo "error: this backup was made by a newer version of Snow Day ($newest), which this one ($(basename "$(cd "$here/.." && pwd -P)" | sed 's/^snowday-app-//')) does not know. Nothing was changed. Put that version online on this site first (docs/RELEASE.md, part 3), then this again." >&2; exit 1
fi
for list in "$private/deletions.log" "$(dirname "$(dirname "$file")")/deletions.log"; do
  if [ -s "$list" ] && { [ "${#lists[@]}" = 0 ] || ! [ "${lists[0]}" -ef "$list" ]; }; then lists+=("$list"); fi
done
if [ "${#lists[@]}" = 0 ]; then
  echo "NOTE: there is no deletions.log beside the config or the backup. If a child was ever deleted, stop and find that file first."
else
  echo "Whoever is in ${lists[*]} will be deleted again."
fi
if [ -z "$yes" ]; then echo "Nothing was done. Add --yes to do it."; exit 0; fi
if [ "$env" != local ]; then
  printf 'Everything in %s is replaced. Type the address of the site that is overwritten, to go on: ' "$site"
  read -r typed || typed=
  typed="$(printf '%s' "$typed" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]' | sed -e 's#^https\{0,1\}://##' -e 's#/$##')"      # as copied from the browser
  [ "$typed" = "$site" ] || { echo; echo "error: that is not $site. Nothing was changed." >&2; exit 1; }
fi

copy=
if [ "$n" != 0 ] && [ -z "$nocopy" ] && [ ! -e "$marker" ]; then copy=1; fi
if [ -n "$copy" ]; then
  echo "- a copy of what is there now"
  SD_ALLOW_INCOMPLETE=1 bash "$here/backup.sh" "$private/before-restore" || { echo "error: what is there now could not be copied. Nothing was changed. If it is worth nothing any more, add --without-copy." >&2; exit 1; }
fi
printf '%s, begun %s UTC\n' "$file" "$(date -u '+%Y-%m-%d %H:%M')" > "$marker"
open=1
if [ "$n" != 0 ]; then
  # Nobody may write from here on. An old database may have no such table yet.
  sql "$name" -e "REPLACE INTO app_kv (k, v, updated_at) VALUES ('flag.maintenance', 'on', UTC_TIMESTAMP())" 2>/dev/null || true
  { echo "SET FOREIGN_KEY_CHECKS = 0;"; printf '%s\n' "$tables" | sed 's/.*/DROP TABLE IF EXISTS `&`;/'; } | sql "$name"
fi
echo "- the backup"
# The backup has its own flags, from a day when the site was open. "maintenance on" goes in while their table is still locked, so
# there is no moment in which the site is open again. (With no flags at all, before that, accounts are off.)
unpack "$file" | awk '
  /^LOCK TABLES `/ { flags = ($0 ~ /^LOCK TABLES `app_kv` /) }
  /^UNLOCK TABLES;/ && flags { print "REPLACE INTO `app_kv` (k, v, updated_at) VALUES (\047flag.maintenance\047, \047on\047, UTC_TIMESTAMP());"
    # The backup may come from another site. This database stays the database of this one.
    # When its timetable ran is not known from a backup either.
    print "DELETE FROM `app_kv` WHERE k = \047site.name\047 OR k LIKE \047timetable.%\047;"
    if (site != "") print "INSERT INTO `app_kv` (k, v, updated_at) VALUES (\047site.name\047, \047" site "\047, UTC_TIMESTAMP());"
    flags = 0 }
  { print }' site="$site" | sql "$name"
[ "$(sql -N -B "$name" -e "SELECT v FROM app_kv WHERE k = 'flag.maintenance'")" = on ] || { echo "error: maintenance did not stay on" >&2; exit 1; }
echo "- changes to the tables since then, and the guards"
"$php" "$here/migrate.php"
"$php" "$here/guards.php"
echo "- deleting again whom you had deleted since"
again=("$php" "$here/delete_student.php" --again --yes)
"${again[@]}"
for list in ${lists[@]+"${lists[@]}"}; do
  [ "$list" = "$private/deletions.log" ] || "${again[@]}" "--list=$list"
done
rm -f "$marker"
open=
echo
echo "RESTORED: $(sql -N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$name'") tables. The site is still in maintenance. Two things are left, by hand:"
echo "  php $here/nightly.php --accept-clock-jump      (the last run is older now)"
echo "  php $here/flags.php maintenance off            (look at the site first)"
