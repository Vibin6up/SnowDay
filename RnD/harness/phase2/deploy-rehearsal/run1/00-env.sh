# Source this in every step. Stand-in host for the deploy rehearsal (run 1). Nothing here is real.
export MYTMP=/run/media/superinodez/SSD1/snow-day/agent-tmp/deployreh
export TMPDIR=/var/tmp/sd-dreh
export CLONE=$MYTMP/clone
export HOSTHOME=$MYTMP/h/home/u000000000          # the host account's home folder
export REAL_APP=$HOSTHOME/domains/game.example    # "app folder" of the real site (contains public_html)
export REAL_WEB=$REAL_APP/public_html/play        # "web folder" of the real site
export PRAC_APP=$HOSTHOME/domains/practice.example
export PRAC_WEB=$PRAC_APP/public_html/play
export DBDIR=/var/tmp/sd-dreh/db
export DBSOCK=$DBDIR/db.sock
export DBPORT=33977
export LOGS=$MYTMP/logs
export OWNERPC_PRIVATE=$MYTMP/ownerpc/snowday-private   # the owner's PC private folder (outside the clone)
mkdir -p "$TMPDIR" "$LOGS"
dbadmin() { mariadb --no-defaults --socket=$DBSOCK --user=$(id -un) "$@"; }
# run a command, print and record its exit code in the command table
run() { local label="$1"; shift; "$@"; local rc=$?; printf '%s\t%s\t%s\n' "$rc" "$label" "$*" >> $LOGS/commands.tsv; echo "[exit $rc] $label"; return $rc; }
# third site: the SECOND-release path (an older release with data, then the new one), rollback, the failed migration, and the load test
export UPG_APP=$HOSTHOME/domains/upgrade.example
export UPG_WEB=$UPG_APP/public_html/play
export OLDCLONE=$MYTMP/clone-old
export UH=$MYTMP/h/upghome   # stands in for the home folder of the third site (its links)
