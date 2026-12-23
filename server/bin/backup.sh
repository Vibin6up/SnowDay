#!/usr/bin/env bash
# One backup of the whole database: every row, the triggers, one moment in time, without stopping the site.
#   bash server/bin/backup.sh                 into backups/ beside the private config; bin/backup.php does this from cron
#   bash server/bin/backup.sh <folder>        somewhere else, never where the web can show it. Only the usual place counts for /health
# Only this account can read the files (folder 700, files 600). When backup.key lies beside the private config, the file is also
# encrypted with it; make the key once with:  openssl rand -hex 32 > ~/snowday-private/backup.key && chmod 600 ~/snowday-private/backup.key
# and keep a copy of the key in a password manager: without it an encrypted backup cannot be opened by anybody.
# Kept: the last 14 daily files and 8 weekly ones (made on Sundays). Older ones are removed. In cron after nightly.php.
set -euo pipefail
umask 077
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
php="${PHP:-php}"
export PATH="${PATH:-/usr/local/bin:/usr/bin:/bin}"
dump="$(command -v mariadb-dump || command -v mysqldump)" || { echo "error: mysqldump is not on this computer" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
"$php" "$here/data/db_login.php" "$work/login.cnf" > "$work/where"
{ read -r private; read -r name; } < "$work/where"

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

kind=daily; [ "$(date -u +%u)" = 7 ] && kind=weekly
file="$folder/snowday-$kind-$(date -u +%Y%m%d-%H%M%S).sql.gz"

# --single-transaction: one moment, no locks.  --hex-blob: fingerprints survive any character set.  --triggers --routines: the guards.
# --no-tablespaces: needs no extra right.  The name of the user who made a trigger is taken out: another database has other users.
"$dump" --defaults-extra-file="$work/login.cnf" --single-transaction --quick --skip-lock-tables --routines --triggers --hex-blob \
    --no-tablespaces --default-character-set=utf8mb4 "$name" \
  | sed -E '/^\/\*![0-9]+ CREATE\*\//s/DEFINER=`[^`]*`@`[^`]*`//' | gzip > "$file.part"

# A dump that broke off has no last line. Such a file must never look like a backup.
if ! gzip -dc "$file.part" | tail -n 1 | grep -q '^-- Dump completed'; then
  rm -f "$file.part"; echo "error: the dump is not complete" >&2; exit 1
fi
if [ -s "$private/backup.key" ]; then
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$private/backup.key" -in "$file.part" -out "$file.enc.part"
  rm -f "$file.part"
  file="$file.enc"
fi
mv "$file.part" "$file"

prune() { # kind, how many to keep; the names sort by date
  find "$folder" -maxdepth 1 -type f -name "snowday-$1-*.sql.gz*" ! -name '*.part' | sort -r | tail -n +"$(($2 + 1))" | while IFS= read -r old; do rm -f -- "$old"; done
}
prune daily 14
prune weekly 8
find "$folder" -maxdepth 1 -type f -name 'snowday-*.part' -mmin +600 -delete

[ -n "${1:-}" ] || "$php" "$here/data/db_login.php" --ran=backup
echo "written: $file ($(du -h "$file" | cut -f1))"
