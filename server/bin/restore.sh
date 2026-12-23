#!/usr/bin/env bash
# Puts a backup back. Without anything it lists the backups and the command to type.
#   bash server/bin/restore.sh
#   bash server/bin/restore.sh <backup file> <database name>            says what it would do
#   bash server/bin/restore.sh <backup file> <database name> --yes      does it; what is in the database now is copied first
# The database is the one of the private config, and its name must be typed so that nobody replaces another one by mistake. For
# staging say whose config:  SNOWDAY_CONFIG=~/<staging's folder>/snowday-private/config.php bash server/bin/restore.sh ...
# In this order: a copy of what is there (before-restore/, kept 7 days); the backup, with maintenance ON from the first moment there
# are accounts in it again; the newer changes to the tables; the guards; and everybody deleted since the backup is deleted again.
# If anything fails, maintenance stays on. Switching it off is the last step, by hand:  php server/bin/flags.php maintenance off
set -euo pipefail
umask 077
export PATH="${PATH:-/usr/local/bin:/usr/bin:/bin}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
php="${PHP:-php}"
client="$(command -v mariadb || command -v mysql)" || { echo "error: the mysql program is not on this computer" >&2; exit 1; }
usage="usage: restore.sh <backup file> <database name> [--yes]"

yes=; words=()
for a in "$@"; do
  case "$a" in
    --yes) yes=1 ;;
    --*) echo "$usage" >&2; exit 2 ;;
    *) words+=("$a") ;;
  esac
done

work="$(mktemp -d)"
imported=
finish() {
  code=$?
  rm -rf "$work"
  if [ "$code" != 0 ] && [ -n "$imported" ]; then
    echo "NOT FINISHED. The site stays in maintenance. Do not switch it on: children who were deleted may be back. Run the same command again, or ask the developer." >&2
  fi
}
trap finish EXIT
"$php" "$here/data/db_login.php" "$work/login.cnf" > "$work/where"
{ read -r private; read -r name; read -r env; } < "$work/where"
sql() { "$client" --defaults-extra-file="$work/login.cnf" --default-character-set=utf8mb4 "$@"; }

if [ "${#words[@]}" = 0 ]; then
  echo "The database of $private/config.php is $name ($env). Its backups, the newest first:"
  { find "$private/backups" "$private/before-restore" -maxdepth 1 -name 'snowday-*.sql.gz*' ! -name '*.part' -printf '%T@ %p\n' 2>/dev/null || true; } | sort -rn | cut -d' ' -f2- | sed 's/^/  /'
  echo "To put one back:  bash $here/restore.sh <one of these files> $name"
  exit 0
fi
[ "${#words[@]}" = 2 ] || { echo "$usage" >&2; exit 2; }
file="${words[0]}"
[ -s "$file" ] || { echo "error: no such file: $file" >&2; exit 1; }
file="$(cd "$(dirname "$file")" && pwd)/$(basename "$file")"
[ "${words[1]}" = "$name" ] || { echo "error: the database of $private/config.php is $name, not ${words[1]}. For another site put SNOWDAY_CONFIG=<its config.php> in front." >&2; exit 1; }

unpack() {
  case "$file" in
    *.enc) openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:${BACKUP_KEY:-$private/backup.key}" -in "$file" | gzip -dc ;;
    *) gzip -dc "$file" ;;
  esac
}
# Read it all once before anything is touched: a broken file or a wrong key must stop here.
if ! unpack | tail -n 1 | grep -q '^-- Dump completed'; then
  echo "error: this is no complete backup, or the key is another one. Nothing was changed." >&2; exit 1
fi

tables="$(sql -N -B -e "SELECT table_name FROM information_schema.tables WHERE table_schema = '$name'")"
n="$(printf '%s' "$tables" | grep -c . || true)"
echo "backup:   $file"
echo "database: $name ($env), now with $n tables"
if [ "$env" = production ]; then
  echo
  echo "  *** THIS IS THE LIVE DATABASE. Everything since that backup will be lost. ***"
  echo
elif [ "$n" != 0 ]; then
  echo "Everything in $name will be replaced."
fi
# The list of what was deleted. A backup of another site comes with that site's list, one folder up from it.
lists=()
for list in "$private/deletions.log" "$(dirname "$(dirname "$file")")/deletions.log"; do
  if [ -s "$list" ] && [ "${lists[0]:-}" != "$list" ]; then lists+=("$list"); fi
done
if [ "${#lists[@]}" = 0 ]; then
  echo "NOTE: there is no deletions.log beside the config or the backup. If a child was ever deleted, stop and find that file first."
else
  echo "Whoever is in ${lists[*]} will be deleted again."
fi
if [ -z "$yes" ]; then echo "Nothing was done. Add --yes to do it."; exit 0; fi
if [ "$env" = production ]; then
  printf 'Type the name of the database to go on: '
  read -r typed || typed=
  [ "$typed" = "$name" ] || { echo; echo "error: that is not its name. Nothing was changed." >&2; exit 1; }
fi

if [ "$n" != 0 ]; then
  echo "- a copy of what is there now"
  bash "$here/backup.sh" "$private/before-restore"
  imported=1
  # Nobody may write from here on. An old database may have no such table yet.
  sql "$name" -e "REPLACE INTO app_kv (k, v, updated_at) VALUES ('flag.maintenance', 'on', UTC_TIMESTAMP())" 2>/dev/null || true
  { echo "SET FOREIGN_KEY_CHECKS = 0;"; printf '%s\n' "$tables" | sed 's/.*/DROP TABLE IF EXISTS `&`;/'; } | sql "$name"
fi
imported=1
echo "- the backup"
# The backup has its own flags, from a day when the site was open. "maintenance on" goes in while their table is still locked, so
# there is no moment in which the site is open again. (With no flags at all, before that, accounts are off.)
unpack | awk '
  /^LOCK TABLES `/ { flags = ($0 ~ /^LOCK TABLES `app_kv` /) }
  /^UNLOCK TABLES;/ && flags { print "REPLACE INTO `app_kv` (k, v, updated_at) VALUES (\047flag.maintenance\047, \047on\047, UTC_TIMESTAMP());"; flags = 0 }
  { print }' | sql "$name"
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
echo
echo "RESTORED: $(sql -N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$name'") tables. The site is still in maintenance. Two things are left, by hand:"
echo "  php $here/nightly.php --accept-clock-jump      (the last run is older now)"
echo "  php $here/flags.php maintenance off            (look at the site first)"
