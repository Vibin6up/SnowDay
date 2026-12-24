# Source this in every step. Stand-in host for deploy rehearsal 3. Nothing here is real.
# EVERY command of the rehearsal runs inside a private namespace (ns-up.sh): its own network (so 127.0.0.1:3306 is ours) and an empty
# /run/mysqld of its own (so the default socket that "host=localhost" means is ours). The machine's own MariaDB cannot be reached from there.
export MYTMP=/run/media/superinodez/SSD1/snow-day/agent-tmp/dreh3
export TMPDIR=/var/tmp/sd-dreh3
export CLONE=$MYTMP/clone
export HOSTHOME=$MYTMP/h/home/u000000000          # the ONE hosting account's home folder
export PRAC_APP=$HOSTHOME/domains/practice.example PRAC_WEB=$HOSTHOME/domains/practice.example/public_html
export REAL_APP=$HOSTHOME/domains/game.example     REAL_WEB=$HOSTHOME/domains/game.example/public_html
export DBDIR=/var/tmp/sd-dreh3/db
export LOGS=$MYTMP/logs
export PC=$MYTMP/ownerpc                           # the owner's PC home (its ~/snowday-private holds the legal values)
export H=/run/media/superinodez/SSD1/snow-day/RnD/harness/phase2/deploy-rehearsal/run3
mkdir -p "$TMPDIR" "$LOGS"
NSPID=$(cat $LOGS/ns.pid 2>/dev/null || true)
# ns CMD...: run inside the namespace, after checking that we really are inside and that the database socket and port there are ours
ns() { nsenter --preserve-credentials -U -m -n -t "$NSPID" --wd="$PWD" -- bash "$H/ns-guard.sh" "$@"; }
# run "label" CMD...: the same, as the host account (HOME = the stand-in home), recorded in the command table
run() { local label="$1"; shift; HOME=${RUNHOME:-$HOSTHOME} ns "$@"; local rc=$?; printf '%s\t%s\t%s\n' "$rc" "$label" "$*" >> $LOGS/commands.tsv; echo "[exit $rc] $label"; return 0; }
# the hosting panel's "Databases" page
dbadmin() { ns mariadb --no-defaults --socket=/run/mysqld/mysqld.sock --user=$(id -un) "$@"; }
# (an SSH window sets SSH_CONNECTION, and the scripts look at it; SSHWIN= takes it away, as the panel's "run once" does)
# host "label" 'shell text': typed in the SSH window of the stand-in account (so ~ is its home); cwd = $HOSTCWD or the home folder
host() { local label="$1" text="$2"; ( cd "${HOSTCWD:-$HOSTHOME}" && HOME=$HOSTHOME SSH_CONNECTION="${SSHWIN-192.0.2.7 50000 192.0.2.8 22}" ns bash -c "$text" ); local rc=$?; printf '%s\t%s\t%s\n' "$rc" "$label" "$text" >> $LOGS/commands.tsv; echo "[exit $rc] $label"; return 0; }
# pc "label" 'shell text': typed on the owner's PC, in the project folder
pc() { local label="$1" text="$2"; ( cd "$CLONE" && HOME=$PC ns bash -c "$text" ); local rc=$?; printf '%s\t%s\t%s\n' "$rc" "$label" "$text" >> $LOGS/commands.tsv; echo "[exit $rc] $label"; return 0; }
tidyout() { sed "s#$HOSTHOME#~#g; s#$MYTMP#SCRATCH#g" | cut -c1-${1:-420}; }
# tq 'WHO VERB ARGS' ...: hand lines to the browser people of 21-browser.py and show what came of them
tq() { local id=$(date +%s%N); local from=$(wc -l < $LOGS/teach.out 2>/dev/null || echo 0); { printf '%s\n' "$@"; echo "END $id"; } > $LOGS/teach.in; ~/.cache/snowday-tools/waitfor --every 1 --max ${TQMAX:-240} file $LOGS/teach.out "### DONE $id" > /dev/null; tail -n +$((from + 1)) $LOGS/teach.out | grep -v "^### DONE" | cut -c1-${TQW:-900}; }
