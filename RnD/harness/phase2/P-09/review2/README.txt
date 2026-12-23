P-09 second security review: attack scripts (scripts only; no data, no secrets). Run against a PRIVATE dev instance only.
  clone the branch, then:  SNOWDAY_DEV_NAME=<name> python3 server/dev.py up && ... seed
  python:  SD_PORT=<web port> SD_NAME=<name> SD_CLONE=<checkout> python3 rN_*.py      (lib.py is shared)
  php:     SNOWDAY_DEV_NAME=<name> SD_CLONE=<checkout> php pN_*.php                    (these move the server's clock themselves)
r1 amounts and reused ids | r2 hidden levels in replies | r3 twelve processes at once (start srv.sh for more workers)
r4 hostile text, sizes, logs | r6 kills and faults inside the transaction (needs fault_hooks.patch on a COPY, and srv_fault.sh)
r7 long build text -> 500 | r8 child without a class | r9 section names and reply size
p1 clock tricks against the ceilings and Santa | p2 honest children (wrong clock, week offline, midnight, zones)
p3 caps and the daily budget | p4 isolation on every route | p5 retention | p6 clean-up looping during r3
g1 seed 30 children x 60 days and EXPLAIN the hot-path queries
