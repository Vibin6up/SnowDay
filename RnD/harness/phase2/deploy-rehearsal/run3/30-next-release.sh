#!/usr/bin/env bash
# Rehearsal aid: a "next version" of the practice site, made in a scratch copy of the builder's merged state (never in the product).
#   30-next-release.sh good   adds migration 0013 (one new table) and one changed word
#   30-next-release.sh bad    adds migration 0014 whose second statement fails (for "The database step failed")
# Prints the release name. The release is then uploaded the way step 8 says (here: a copy into ~/snowday-uploads).
. "$(dirname "$0")/00-env.sh"
S=$MYTMP/scratch
[ -d $S ] || { git clone -q $CLONE $S; git -C $S checkout -q main; git -C $S config user.email rehearsal@owner.example; git -C $S config user.name Rehearsal; }
cd $S
# a builder describes every new table in the data map; without that the delete and restore scripts refuse (found the hard way)
mapit() { sed -i "s/^    'schema_migrations' => /    '$1' => \$none('rehearsal only'),\n    'schema_migrations' => /" server/bin/data/map.php; }
case $1 in
  good) printf -- '-- rehearsal only\nCREATE TABLE rehearsal_note (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, words VARCHAR(40) NOT NULL) ENGINE=InnoDB;\n' > server/migrations/0013_rehearsal_note.sql; mapit rehearsal_note ;;
  bad)  printf -- '-- rehearsal only: the first statement works, the second cannot\nCREATE TABLE rehearsal_half (id INT UNSIGNED NOT NULL PRIMARY KEY) ENGINE=InnoDB;\nALTER TABLE no_such_table_anywhere ADD COLUMN x INT;\n' > server/migrations/0014_rehearsal_half.sql; mapit rehearsal_half ;;
esac
git add -A; git commit -q -m "rehearsal: next version ($1)"
HOME=$PC TMPDIR=$TMPDIR python3 tools/release/release.py --practice --legal-draft > $LOGS/next-$1.out 2>&1; rc=$?
name=$(ls -t dist/release | head -1)
echo "release.py exit $rc: $name"; tail -n 3 $LOGS/next-$1.out
[ $rc = 0 ] && { mkdir -p $HOSTHOME/snowday-uploads/$name; cp -r dist/release/$name/. $HOSTHOME/snowday-uploads/$name/; }
