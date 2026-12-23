#!/usr/bin/env bash
# One backup of the whole database: every row, the triggers, one moment in time, without stopping the site.
#   bash server/bin/backup.sh                 into backups/ beside the private config; bin/backup.php does this from cron
#   bash server/bin/backup.sh <folder>        somewhere else, never where the web can show it. Only the usual place counts for /health
# Only this account can read the files (folder 700, files 600). When backup.key lies beside the private config, the file is also
# encrypted with it; RUNBOOK.md says how to make the key. Without the key an encrypted backup cannot be opened by anybody.
# A file is called a backup only when it holds every table and row the database has; it then ends with "-- Snow Day backup complete:
# tables=44 rows=31000 site=game.example kind=production". While a restore is not finished there is nothing worth keeping, and it refuses.
# Kept: the files of the last 14 days that have one, and those of 8 Sundays (weekly). Nothing is removed on a day when the clock looks wrong.
# (restore.sh sets SD_ALLOW_INCOMPLETE=1 for its copy of what it is about to replace: that is kept whatever it is, under its true name.)
set -euo pipefail
umask 077
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
php="${PHP:-php}"
export PATH="${PATH:-/usr/local/bin:/usr/bin:/bin}"
any="${SD_ALLOW_INCOMPLETE:-}"
dump="$(command -v mariadb-dump || command -v mysqldump)" || { echo "error: mysqldump is not on this computer" >&2; exit 1; }

work="$(mktemp -d)"
part=
trap 'rm -rf "$work"; [ -z "$part" ] || rm -f "$part" "$part.enc"' EXIT
"$php" "$here/data/db_login.php" "$work/login.cnf" > "$work/where"
{ read -r private; read -r name; read -r env; read -r site || true; } < "$work/where"
if [ -z "${SD_BY_HAND:-}" ]; then if [ -n "${SSH_CONNECTION:-}${SSH_TTY:-}" ] || [ -t 0 ] || [ -t 1 ]; then SD_BY_HAND=1; else SD_BY_HAND=0; fi; fi
export SD_BY_HAND
# Written into the file: restore.sh says whose backup it is, and does not put the practice site's into the real one.
newest="$("$php" "$here/check_setup.php" --newest 2> /dev/null || true)"        # the last change of the tables, so that an older release knows what it cannot read
from="site=${site:-local} kind=$env newest=${newest:-none}"
if [ -e "$private/RESTORE-NOT-FINISHED" ] && [ -z "$any" ]; then
  echo "error: a backup is being put back, or that was broken off, so the database is not whole. No backup was made. Run restore.sh again until it says RESTORED." >&2; exit 1
fi

folder="${1:-$private/backups}"
mkdir -p "$folder"
folder="$(cd "$folder" && pwd -P)"
up="$folder"
while [ "$up" != / ]; do
  if [ "$(basename "$up")" = public_html ] || [ -e "$up/.git" ]; then
    echo "error: $folder is where the web or the public repository could show it" >&2; exit 1
  fi
  up="$(dirname "$up")"
done
chmod 700 "$folder"

clock=ok
"$php" "$here/data/db_login.php" --clock || clock=wrong
last="$(find "$folder" -maxdepth 1 -type f -name 'snowday-*.sql.gz*' ! -name '*.part*' ! -name '*-incomplete-*' | sed -E 's/.*-([0-9]{8})-([0-9]{6})\.sql.*/\1\2/' | sort -r | head -n 1)"
now="$(date -u +%Y%m%d%H%M%S)"
kind=daily; [ "$(date -u +%u)" = 7 ] && kind=weekly

if ! "$php" "$here/data/db_login.php" --rows=before "$work/before"; then
  echo "error: no backup was made." >&2; exit 1
fi
part="$folder/snowday-$kind-$(date -u +%Y%m%d-%H%M%S).part"
# --single-transaction: one moment, no locks.  --hex-blob: fingerprints survive any character set.  --triggers --routines: the guards.
# --no-tablespaces: needs no extra right.  --skip-extended-insert: one line for each row, so that they can be counted.
# The name of the user who made a trigger is taken out: another database has other users.
"$dump" --defaults-extra-file="$work/login.cnf" --single-transaction --quick --skip-lock-tables --routines --triggers --hex-blob \
    --no-tablespaces --skip-extended-insert --default-character-set=utf8mb4 "$name" \
  | sed -E '/^\/\*![0-9]+ CREATE\*\//s/DEFINER=`[^`]*`@`[^`]*`//' | gzip > "$part"
"$php" "$here/data/db_login.php" --rows=after "$work/after"

# Read back what was written, and count.
wrong=
if ! gzip -dc "$part" > /dev/null 2>&1 || ! gzip -dc "$part" | tail -n 1 | grep -q '^-- Dump completed'; then
  wrong="the dump broke off"
else
  gzip -dc "$part" | awk '/^CREATE TABLE `/ { split($0, a, "`"); n[a[2]] += 0 } /^INSERT INTO `/ { split($0, a, "`"); n[a[2]]++ } END { for (t in n) print t, n[t] }' > "$work/dumped"
  counted="$("$php" "$here/data/db_login.php" --compare "$work/before" "$work/after" "$work/dumped" 2> "$work/why")" || wrong="$(cat "$work/why")"
fi
if [ -n "$wrong" ]; then
  echo "error: this is no complete backup: $wrong" >&2; exit 1
fi
if [ -n "$any" ] && ! SD_ALLOW_INCOMPLETE= "$php" "$here/data/db_login.php" --rows=before "$work/again" 2> /dev/null; then
  kind=incomplete
  echo "-- Snow Day: copy of an incomplete database: $counted $from" | gzip >> "$part"
else
  echo "-- Snow Day backup complete: $counted $from" | gzip >> "$part"
fi
file="$folder/snowday-$kind-$(date -u +%Y%m%d-%H%M%S).sql.gz"
if [ -s "$private/backup.key" ]; then
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$private/backup.key" -in "$part" -out "$part.enc"
  mv "$part.enc" "$file.enc"
  file="$file.enc"
  rm -f "$part"
else
  mv "$part" "$file"
fi
part=
echo "written: $file ($(du -h "$file" | cut -f1), $counted)"

if [ "$clock" != ok ]; then
  echo "error: the clock is wrong, so no old backup was removed and this run does not count. Tell the host." >&2; exit 1
fi
# With a clock that jumped, good backups would be pushed out by ones with odd dates.
hours() { "$php" -r '$t = fn ($s) => DateTime::createFromFormat("YmdHis", $s, new DateTimeZone("UTC"))->getTimestamp(); echo intdiv($t($argv[2]) - $t($argv[1]), 3600);' -- "$1" "$2"; }
gone=0; [ -z "$last" ] || gone="$(hours "$last" "$now")"
if [ "$gone" -lt 0 ] || [ "$gone" -gt 36 ]; then
  echo "NOTE  the backup before this one is dated $gone hours from now, so no old one was removed. Is one dated in the future? Then the clock was wrong that day: remove that file."
else
  prune() { # kind, how many days to keep: by day, so that a second backup on one day pushes no older day out
    find "$folder" -maxdepth 1 -type f -name "snowday-$1-*.sql.gz*" ! -name '*.part*' | sed -E 's/.*-([0-9]{8})-[0-9]{6}\.sql.*/\1/' | sort -ru | tail -n +"$(($2 + 1))" | while IFS= read -r day; do
      find "$folder" -maxdepth 1 -type f -name "snowday-$1-$day-*.sql.gz*" ! -name '*.part*' -delete
    done
  }
  prune daily 14
  prune weekly 8
  find "$folder" -maxdepth 1 -type f -name 'snowday-*.part*' -mmin +600 -delete
fi
[ -n "${1:-}" ] || "$php" "$here/data/db_login.php" --ran=backup
