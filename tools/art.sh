#!/bin/bash
# tools/art.sh: the art toolkit's one command. Scripts in art/ -> model files in assets/kit/.
#
#   tools/art.sh build --all            build every asset, write the manifest, run the contract check
#   tools/art.sh build prop_lantern     build one asset (or several)
#   tools/art.sh build clips            bake the kid's clips (art/clips: plain Python, no Blender) and measure them
#   tools/art.sh check                  contract check of assets/kit + the checker's own broken-sample test
#   tools/art.sh sheet job.json OUTDIR  review pictures of exported files, rendered by Blender (see art/sheet.py)
#   tools/art.sh refs                   re-make the direction book's reference pictures in art/refs/ (Blender renders, then
#                                       photographs of the viewer page for the child: needs Chrome, see tools/shot.py)
#   tools/art.sh import FILE ID CLASS   bring in a .glb or .blend made elsewhere (colours, families, slots, detail levels,
#                                       sockets, shape keys, bone vertex groups); it must pass the contract
#   tools/art.sh import-proof [WORKDIR] prove the import path: the built head goes out as a .blend and comes back the same
#   tools/art.sh size                   size report from the manifest
#   tools/art.sh film OUT.gif           a short looping film of the three kids, from the viewer's own pictures
#   tools/art.sh homes                  what every home costs (triangles at three levels, draw calls, bytes), from the manifest
#   tools/art.sh list                   asset ids that have a script
#
# Needs Blender 5.2.6 LTS (pinned by SHA-256 below; set BLENDER to its path, ART_SKIP_PIN=1 to try another build).
# Only artists need Blender: the built .glb files are committed. The same scripts always give the same bytes.
# KIT=<dir> builds somewhere else than assets/kit (used by the rebuild-is-identical gate).
set -u
ROOT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
BLENDER="${BLENDER:-$HOME/.cache/snowday-tools/blender-5.2.6/blender}"
PIN=c5907a884f93fb077567b5fc68e6cc62d9fdc5f9e44641331c033ec17e986f17
KIT="${KIT:-$ROOT/assets/kit}"
JOBS="${ART_JOBS:-4}"

need_blender() {
  [ -x "$BLENDER" ] || { echo "art.sh: Blender not found at $BLENDER (set BLENDER=...)"; exit 2; }
  if [ "${ART_SKIP_PIN:-0}" != 1 ]; then
    got=$(sha256sum "$BLENDER" | cut -c1-64)
    [ "$got" = "$PIN" ] || { echo "art.sh: $BLENDER is not the pinned Blender 5.2.6 LTS build (sha256 $got). Other builds may give other bytes. ART_SKIP_PIN=1 to try anyway."; exit 2; }
  fi
}
bl() { "$BLENDER" -b --factory-startup --python-exit-code 3 --python "$@"; }
ids() { ( cd "$ROOT/art" && for d in props hats hair kid pets rides buildings clothes devices packs trees; do [ -d "$d" ] && ls "$d" | grep '\.py$' | grep -v '^_' | sed 's/\.py$//'; done ); }

cmd="${1:-help}"; shift || true
case "$cmd" in
  build)
    need_blender
    [ $# -gt 0 ] || { echo "art.sh build: give --all or asset ids ($(ids | tr '\n' ' '))"; exit 2; }
    clips=0
    if [ "$1" = "--all" ]; then
      list=$(ids); clips=1
      mkdir -p "$KIT"; rm -f "$KIT"/*.glb "$ROOT"/art/.build/*.json     # a full build leaves no file from a removed script behind
    else
      list=""
      for a in "$@"; do if [ "$a" = clips ]; then clips=1; else list="$list $a"; fi; done      # `clips` = the kid's clip packs (art/clips, plain Python)
    fi
    mkdir -p "$KIT" "$ROOT/art/.build"
    log=$(mktemp "${TMPDIR:-/var/tmp}/art-build.XXXXXX")
    echo "$list" | tr ' ' '\n' | grep -v '^$' | xargs -P "$JOBS" -I{} sh -c "'$BLENDER' -b --factory-startup --python-exit-code 3 --python '$ROOT/art/build.py' -- '$KIT' {} 2>&1 | grep -E '^(BUILT|FAIL)|Error|Traceback|^  File'" | tee "$log"
    if grep -q -E '^FAIL|Error|Traceback' "$log"; then rm -f "$log"; echo "art.sh build: FAILED"; exit 1; fi
    n=$(grep -c '^BUILT' "$log"); rm -f "$log"
    [ "$n" -gt 0 ] || [ "$clips" = 1 ] || { echo "art.sh build: nothing was built"; exit 1; }
    if [ "$clips" = 1 ]; then python3 "$ROOT/art/clips/make.py" "$KIT" || { echo "art.sh build: the clips FAILED (see above)"; exit 1; }; fi
    python3 "$ROOT/art/manifest.py" "$KIT" || exit 1
    python3 "$ROOT/tools/art_check/contract.py" "$KIT" || { echo "art.sh build: the contract check FAILED (see above)"; exit 1; }
    if [ "$clips" = 1 ]; then python3 "$ROOT/tools/art_check/clip_check.py" "$KIT" | grep -E 'FAIL|^clip_check' ; [ "${PIPESTATUS[0]}" = 0 ] || { echo "art.sh build: a clip is outside its limits (tools/art_check/clip_check.py shows every number)"; exit 1; }; fi
    ;;
  check)
    python3 "$ROOT/tools/art_check/contract.py" "$KIT" || exit 1
    python3 "$ROOT/tools/art_check/contract.py" --selftest "$KIT" || exit 1
    if [ -f "$KIT/clips_core.glb" ]; then python3 "$ROOT/tools/art_check/clip_check.py" "$KIT" | grep -E 'FAIL|^clip_check'; [ "${PIPESTATUS[0]}" = 0 ] || exit 1; fi
    ;;
  sheet)
    need_blender
    [ $# -ge 2 ] || { echo "art.sh sheet JOB.json OUTDIR"; exit 2; }
    bl "$ROOT/art/sheet.py" -- "$KIT" "$2" "$1" 2>&1 | grep -E '^TILE|Error|Traceback|^  File'
    ;;
  refs)
    need_blender
    python3 "$ROOT/art/refs/make_refs.py" "$KIT" "$BLENDER" "${1:-$ROOT/art/refs}" || exit 1
    python3 "$ROOT/tools/art_check/kid_sheets.py" --refs "${1:-$ROOT/art/refs}" || exit 1
    python3 "$ROOT/tools/art_check/house_sheets.py" --refs "${1:-$ROOT/art/refs}" || exit 1
    ;;
  import-proof)
    need_blender
    python3 "$ROOT/tools/art_check/import_proof.py" "${1:-${TMPDIR:-/var/tmp}/art-import-proof}" || exit 1
    ;;
  import)
    need_blender
    [ $# -ge 3 ] || { echo "art.sh import FILE ID CLASS"; exit 2; }
    mkdir -p "$ROOT/art/.build"
    bl "$ROOT/art/import_model.py" -- "$1" "$2" "$3" "$KIT" 2>&1 | grep -E '^(BUILT|FAIL|IMPORT)|Error|Traceback|^  File'
    [ -f "$KIT/$2.glb" ] || { echo "art.sh import: nothing was written (see the message above); the kit is unchanged"; exit 1; }
    python3 "$ROOT/tools/art_check/contract.py" "$KIT/$2.glb" || { rm -f "$KIT/$2.glb" "$ROOT/art/.build/$2.json"; echo "art.sh import: refused; the file was NOT added to the kit"; exit 1; }
    python3 "$ROOT/art/manifest.py" "$KIT"
    ;;
  size)
    python3 - "$KIT/manifest.json" <<'PY'
import json, sys
m = json.load(open(sys.argv[1]))
print(f"{'asset':28s} {'class':11s} {'near/mid/far tris':20s} {'bytes':>8s} {'gzip':>7s}")
for k, a in m["assets"].items():
    print(f"{k:28s} {a['class']:11s} {'/'.join(map(str, a['tris'])):20s} {a['bytes']:8d} {a['gzip']:7d}")
t = m["totals"]; print(f"{'TOTAL':28s} {'':11s} {t['tris_lod0']:<20d} {t['bytes']:8d} {t['gzip']:7d}")
PY
    ;;
  film)
    [ $# -ge 1 ] || { echo "art.sh film OUT.gif [--size 640x400] [--fps 15]"; exit 2; }
    python3 "$ROOT/tools/art_check/kid_film.py" "$@" || exit 1
    ;;
  homes) python3 "$ROOT/tools/art_check/house_numbers.py" "$KIT" "$@" || exit 1 ;;
  list) ids ;;
  *) sed -n '2,19p' "$0" ;;
esac
