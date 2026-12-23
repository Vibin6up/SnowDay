#!/usr/bin/env bash
# Choose the Chrome and chromedriver for tools/shot.py and write CHROME and CHROMEDRIVER to $GITHUB_ENV.
# The runner image brings both. When their versions do not match, a matching pair of "Chrome for Testing" is fetched.
# Run by hand: GITHUB_ENV=/tmp/env bash tools/ci/browser.sh
set -euo pipefail

chrome="$(command -v google-chrome || true)"
driver="${CHROMEWEBDRIVER:+$CHROMEWEBDRIVER/chromedriver}"
[ -x "${driver:-}" ] || driver="$(command -v chromedriver || true)"
major() { "$1" --version | grep -oE '[0-9]+(\.[0-9]+){3}' | head -n1 | cut -d. -f1; }

if [ -n "$chrome" ] && [ -n "$driver" ] && [ "$(major "$chrome")" = "$(major "$driver")" ]; then
  echo "using the image's browser: $("$chrome" --version) / $("$driver" --version)"
else
  echo "the image's Chrome and chromedriver are missing or differ: fetching Chrome for Testing"
  dir="$(mktemp -d "${RUNNER_TEMP:-/tmp}/chrome.XXXXXX")"
  json="https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json"
  for part in chrome chromedriver; do
    url="$(curl -sSfL "$json" | python3 -c 'import json,sys
print(next(d["url"] for d in json.load(sys.stdin)["channels"]["Stable"]["downloads"][sys.argv[1]] if d["platform"]=="linux64"))' "$part")"
    curl -sSfL -o "$dir/$part.zip" "$url"
    unzip -q "$dir/$part.zip" -d "$dir"
  done
  chrome="$dir/chrome-linux64/chrome"
  driver="$dir/chromedriver-linux64/chromedriver"
  "$chrome" --version
  "$driver" --version
fi
{ echo "CHROME=$chrome"; echo "CHROMEDRIVER=$driver"; } >> "$GITHUB_ENV"
