#!/usr/bin/env bash
# Makes the private namespace and keeps it open with one sleeping process.   ns-up.sh | ns-down.sh
. "$(dirname "$0")/00-env.sh"
[ -n "$NSPID" ] && kill -0 "$NSPID" 2>/dev/null && { echo "namespace already up ($NSPID)"; exit 0; }
setsid unshare --user --map-root-user --mount --net bash -c "mount -t tmpfs tmpfs /run/mysqld && ip link set lo up && exec unshare --user --map-user=$(id -u) --map-group=$(id -g) bash -c 'echo \$\$ > $LOGS/ns.pid; readlink /proc/self/ns/net > $LOGS/ns.net; exec sleep infinity'" < /dev/null > $LOGS/ns.log 2>&1 &
for i in $(seq 40); do [ -s $LOGS/ns.net ] && break; sleep 0.1; done
echo "namespace up: pid $(cat $LOGS/ns.pid), $(cat $LOGS/ns.net); the machine's own is $(readlink /proc/self/ns/net)"
