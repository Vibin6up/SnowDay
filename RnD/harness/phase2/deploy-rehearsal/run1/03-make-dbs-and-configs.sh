#!/usr/bin/env bash
# RUNBOOK "First time setup" 1 and 2: two databases, and the two private configs. Fake values only.
# Practice: ONE user used twice (what a shared-host panel gives). Real: two users (rows only / tables too).
. "$(dirname "$0")/00-env.sh"
set -e
pw() { openssl rand -hex 16; }
P1=$(pw); R1=$(pw); R2=$(pw)
dbadmin <<SQL
CREATE DATABASE IF NOT EXISTS u000_practice CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS u000_real CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'u000_practice'@'127.0.0.1'; ALTER USER 'u000_practice'@'127.0.0.1' IDENTIFIED BY '$P1';
GRANT ALL PRIVILEGES ON u000_practice.* TO 'u000_practice'@'127.0.0.1';
CREATE USER IF NOT EXISTS 'u000_real_app'@'127.0.0.1'; ALTER USER 'u000_real_app'@'127.0.0.1' IDENTIFIED BY '$R1';
GRANT SELECT, INSERT, UPDATE, DELETE ON u000_real.* TO 'u000_real_app'@'127.0.0.1';
CREATE USER IF NOT EXISTS 'u000_real_mig'@'127.0.0.1'; ALTER USER 'u000_real_mig'@'127.0.0.1' IDENTIFIED BY '$R2';
GRANT ALL PRIVILEGES ON u000_real.* TO 'u000_real_mig'@'127.0.0.1';
SQL
conf() { # app folder, env, db, user, pw, migrate user, migrate pw, origin
  mkdir -p "$1/snowday-private"
  ( umask 077; sed -e "s/'env' => 'production'/'env' => '$2'/" \
      -e "s/mysql:host=localhost;dbname=CHANGE_ME;/mysql:host=127.0.0.1;port=$DBPORT;dbname=$3;/" \
      -e "s/'user' => 'CHANGE_ME_app'/'user' => '$4'/" -e "s/'password' => 'CHANGE_ME'/'password' => '$5'/" \
      -e "s/'migrate_user' => 'CHANGE_ME_migrate'/'migrate_user' => '$6'/" -e "s/'migrate_password' => 'CHANGE_ME'/'migrate_password' => '$7'/" \
      -e "s#https://CHANGE_ME#$8#" -e "s/owner@example.test/owner@owner.example/" \
      -e "s/'email_pepper' => 'CHANGE_ME'/'email_pepper' => '$(openssl rand -hex 32)'/" -e "s/'ip_pepper' => 'CHANGE_ME'/'ip_pepper' => '$(openssl rand -hex 32)'/" \
      -e "s/'csrf_key' => 'CHANGE_ME'/'csrf_key' => '$(openssl rand -hex 32)'/" \
      -e "s/CHANGE_ME.apps.googleusercontent.com/000000000000-fake.apps.googleusercontent.com/" \
      $CLONE/server/config.example.php > "$1/snowday-private/config.php" )
  chmod 600 "$1/snowday-private/config.php"
}
conf $PRAC_APP staging u000_practice u000_practice $P1 u000_practice $P1 https://practice.example
conf $REAL_APP production u000_real u000_real_app $R1 u000_real_mig $R2 https://game.example
grep -c CHANGE_ME $PRAC_APP/snowday-private/config.php $REAL_APP/snowday-private/config.php || true
