#!/usr/bin/env bash
# What the owner does in the host's panel (RELEASE.md part 1, steps 1 to 5), played here: two websites of their own, a password on the
# practice one, one database with ONE user for each site (step 4 says: "with one user"), the uploads folder.
. "$(dirname "$0")/00-env.sh"
mkdir -p $PRAC_WEB $REAL_WEB $PC/snowday-private
# step 3: the panel's "Password protect directories" writes lines like these into public_html/.htaccess
# (the stand-in web server does not know AuthType, so the password lines of step 3 are left out)
dbadmin <<'SQL'
CREATE DATABASE IF NOT EXISTS u000_practice CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS u000_real CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'u000_practice'@'localhost' IDENTIFIED BY 'PracticePassword0001abc';
CREATE USER IF NOT EXISTS 'u000_real'@'localhost' IDENTIFIED BY 'RealPassword0002xyz';
GRANT ALL PRIVILEGES ON u000_practice.* TO 'u000_practice'@'localhost';
GRANT ALL PRIVILEGES ON u000_real.* TO 'u000_real'@'localhost';
SQL
dbadmin -N -e "SELECT CONCAT(user,'@',host) FROM mysql.user WHERE user LIKE 'u000%'; SHOW DATABASES LIKE 'u000%'"
