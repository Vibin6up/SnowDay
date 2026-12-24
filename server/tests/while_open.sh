#!/usr/bin/env bash
# Runs a web server for a test, for as long as the test lives:   while_open.sh php -S 127.0.0.1:PORT ...
# The test holds our input open. However it ends (done, a time limit, Ctrl+C, even kill -9) the input closes, and the server and its
# helpers, which have a process group of their own, are stopped. Without this they stayed behind.
set -m
"$@" < /dev/null &
server=$!
stop() { trap - TERM; kill -TERM -- "-$server" 2> /dev/null; wait 2> /dev/null; exit 0; }
trap '' INT HUP
trap stop TERM
read -r _
stop
