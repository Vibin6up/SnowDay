#!/bin/bash
# build all modules in parallel (one Blender process per group)
B=${BLENDER:-$HOME/.cache/snowday-tools/blender-5.2.6/blender}; D=$(dirname "$(readlink -f "$0")")
N="head face brows jacket mitts pants boots beanie chair fox pine bench lamp cabin"; for s in sweep puffs afro; do N="$N hair_$s.open hair_$s.band hair_$s.cap earmuffs.$s ci_L.$s ci_R.$s"; done
[ $# -gt 0 ] && N="$*"
echo $N | tr ' ' '\n' | xargs -P6 -I{} sh -c "$B -b --factory-startup --python $D/parts.py -- {} 2>&1 | grep -E 'BUILT|FAIL|Error|File|line'"
