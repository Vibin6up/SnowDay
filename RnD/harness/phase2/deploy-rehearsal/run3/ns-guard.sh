#!/usr/bin/env bash
# Runs "$@" only when (1) this is the private namespace, (2) /run/mysqld holds nothing of the machine's own MariaDB,
# (3) whoever listens on 127.0.0.1:3306 here is our own throwaway mariadbd. Otherwise it refuses, and nothing runs.
want=$(cat /run/media/superinodez/SSD1/snow-day/agent-tmp/dreh3/logs/ns.net 2>/dev/null)
[ -n "$want" ] && [ "$(readlink /proc/self/ns/net)" = "$want" ] || { echo "ns-guard: not inside the rehearsal's namespace. Nothing ran." >&2; exit 97; }
for f in /run/mysqld/*; do [ -e "$f" ] || continue; [ "$(stat -c %u "$f")" = "$(id -u)" ] || { echo "ns-guard: $f is not ours. Nothing ran." >&2; exit 97; }; done
pid=$(ss -ltnpH 'sport = :3306' 2>/dev/null | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -n 1)
if [ -n "$pid" ]; then tr '\0' ' ' < /proc/$pid/cmdline | grep -q -- "--datadir=/var/tmp/sd-dreh3/db/data" || { echo "ns-guard: port 3306 is not our database. Nothing ran." >&2; exit 97; }; fi
exec "$@"
