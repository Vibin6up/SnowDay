#!/usr/bin/env bash
# Rehearsal aid, NOT an owner step: flip a stand-in site's config between staging and local, so that the fake school can be
# loaded and the local test sign-in stands in for Google.  07-env-flip.sh APPFOLDER local|staging|production
sed -i -E "s/'env' => '(local|staging|production)'/'env' => '$2'/" "$1/snowday-private/config.php"; grep -o "'env' => '[a-z]*'" "$1/snowday-private/config.php"; sleep 3   # PHP keeps a read file for 2 seconds
