#!/usr/bin/env bash
# The third site: database, config (staging, ONE database user for both roles, as a panel gives), old release installed and live.
. "$(dirname "$0")/00-env.sh"
set -e
P=$(openssl rand -hex 16)
dbadmin <<SQL
CREATE DATABASE IF NOT EXISTS u000_upg CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'u000_upg'@'127.0.0.1'; ALTER USER 'u000_upg'@'127.0.0.1' IDENTIFIED BY '$P';
GRANT ALL PRIVILEGES ON u000_upg.* TO 'u000_upg'@'127.0.0.1';
SQL
mkdir -p $UPG_WEB $UPG_APP/snowday-private
( umask 077; sed -e "s/'env' => 'production'/'env' => 'staging'/" \
  -e "s/mysql:host=localhost;dbname=CHANGE_ME;/mysql:host=127.0.0.1;port=$DBPORT;dbname=u000_upg;/" \
  -e "s/'user' => 'CHANGE_ME_app'/'user' => 'u000_upg'/" -e "s/'password' => 'CHANGE_ME'/'password' => '$P'/" \
  -e "s/'migrate_user' => 'CHANGE_ME_migrate'/'migrate_user' => 'u000_upg'/" -e "s/'migrate_password' => 'CHANGE_ME'/'migrate_password' => '$P'/" \
  -e "s#https://CHANGE_ME#https://upgrade.example#" -e "s/owner@example.test/owner@owner.example/" \
  -e "s/'email_pepper' => 'CHANGE_ME'/'email_pepper' => '$(openssl rand -hex 32)'/" -e "s/'ip_pepper' => 'CHANGE_ME'/'ip_pepper' => '$(openssl rand -hex 32)'/" \
  -e "s/'csrf_key' => 'CHANGE_ME'/'csrf_key' => '$(openssl rand -hex 32)'/" \
  -e "s/CHANGE_ME.apps.googleusercontent.com/000000000000-fake.apps.googleusercontent.com/" \
  $CLONE/server/config.example.php > $UPG_APP/snowday-private/config.php )
cp $CLONE/tools/release/snowday-run.php $UPG_APP/
printf 'WEB=%s\nAPP=%s\n' $UPG_WEB $UPG_APP > $UPG_APP/snowday-private/upg.conf
