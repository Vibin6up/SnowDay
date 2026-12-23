#!/usr/bin/env bash
# Puts a backup into a database, by name. First practise with staging's.
#   bash server/bin/restore.sh <backup file> <database name>                says what it would do
#   bash server/bin/restore.sh <backup file> <database name> --yes          into an empty database
#   bash server/bin/restore.sh <backup file> <database name> --yes --replace   removes what is in that database first
# The server and the "migrate" login come from the private config. For another site's database (staging) say whose config:
#   SNOWDAY_CONFIG=~/snowday-staging/config.php bash server/bin/restore.sh ...
# Afterwards, always:  php server/bin/guards.php   and   php server/bin/delete_student.php --again
set -euo pipefail
umask 077
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
php="${PHP:-php}"
client="$(command -v mariadb || command -v mysql)" || { echo "error: the mysql program is not on this computer" >&2; exit 1; }
usage="usage: restore.sh <backup file> <database name> [--yes] [--replace]"

yes=; replace=; words=()
for a in "$@"; do
  case "$a" in
    --yes) yes=1 ;;
    --replace) replace=1 ;;
    --*) echo "$usage" >&2; exit 2 ;;
    *) words+=("$a") ;;
  esac
done
[ "${#words[@]}" = 2 ] || { echo "$usage" >&2; exit 2; }
file="${words[0]}"; name="${words[1]}"
[ -s "$file" ] || { echo "error: no such file: $file" >&2; exit 1; }
[[ "$name" =~ ^[A-Za-z0-9_]{1,64}$ ]] || { echo "error: that is no database name" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
"$php" "$here/data/db_login.php" "$work/login.cnf" > "$work/where"
{ read -r private; read -r _; } < "$work/where"
sql() { "$client" --defaults-extra-file="$work/login.cnf" --default-character-set=utf8mb4 "$@"; }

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
echo "database: $name, now with $n tables"
if [ "$n" != 0 ] && [ -z "$replace" ]; then
  echo "error: that database is not empty. --replace removes everything in it first." >&2; exit 1
fi
[ "$n" = 0 ] || echo "Everything in $name will be REMOVED and replaced."
if [ -z "$yes" ]; then echo "Nothing was done. Add --yes to do it."; exit 0; fi

if [ "$n" != 0 ]; then
  { echo "SET FOREIGN_KEY_CHECKS = 0;"; printf '%s\n' "$tables" | sed 's/.*/DROP TABLE IF EXISTS `&`;/'; } | sql "$name"
fi
unpack | sql "$name"
echo "restored: $(sql -N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$name'") tables"
echo "Now run:  php $here/guards.php   and   php $here/delete_student.php --again"
