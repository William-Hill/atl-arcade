#!/bin/bash
# Build and audit the two desktop preview players entirely in a new directory.
set -euo pipefail
unset ATL_REPRODUCE_SKIN
if [[ $# == 1 && $1 == --reproduce-20261227 ]]; then
  export ATL_REPRODUCE_SKIN=20261227
  echo "Reproducing the December 27 fit with historical linear sampling"
elif [[ $# != 0 ]]; then
  echo "Usage: bash scripts/blender/skin-preview.sh [--reproduce-20261227]" >&2
  exit 2
fi
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
stage=$(mktemp -d "${TMPDIR:-/tmp}/atl-skin.XXXXXXXX")
echo "Staging $stage"
# The two uncompressed imports only exist for the Blender audit.
trap 'rm -f "$stage/nia-decoded.glb" "$stage/marcus-decoded.glb"' EXIT
joint=${BLENDER:-blender}
rig=${RIG_BLENDER:-$joint}
players=assets/skaters
git archive 3021d0e66e493858fdc10e5c042fe2c9007f9fa9 \
  "$players"/nia/hero/skater.glb "$players"/marcus/skater.glb | tar -xf - -C "$stage"
(cd "$stage" && node "$root/scripts/assets/response-clips.mjs" --skin-preview)
python3 -B scripts/blender/skin_repair.py --source "$stage/$players" --out "$stage/fitted"
cp "$stage/fitted/nia/fit.glb" "$stage/$players/nia/hero/skater.glb"
node scripts/blender/skin-twist.mjs "$stage/fitted/marcus/fit.glb" "$stage/marcus.glb"
cp "$stage/marcus.glb" "$stage/$players/marcus/skater.glb"
audit_player() {
  local name="$1" src="$2" dest="$3"
  local flags=""
  if [ "$name" = marcus ]; then flags="--marcus-parts"; fi
  "$joint" -b --factory-startup --python-exit-code 1 --python-expr "import sys; sys.dont_write_bytecode = True" -P scripts/blender/skater_joint_gate.py -- \
     --in "$src" --out "$dest/joints"
  "$rig" -b --factory-startup --python-exit-code 1 --python-expr "import sys; sys.dont_write_bytecode = True" -P scripts/blender/skater_rig_audit.py -- \
     "$src" --all-clips --check-deformation $flags \
     --baseline "docs/characters/skin-strain/$name-baseline.json" --report "$dest/strain.json"
}
for player in nia/hero marcus; do
  audit_player "${player%%/*}" "$stage/$players/$player/skater.glb" "$stage/fitted/${player%%/*}"
done
node scripts/blender/skin-transfer.mjs "$stage"
for name in nia marcus; do
  audit_player "$name" "$stage/$name-decoded.glb" "$stage/fitted/$name/decoded"
done
mkdir "$stage/repair-preview"
for player in nia/hero marcus; do
  cp "$stage/$players/$player/skater-transfer.glb" "$stage/repair-preview/${player%%/*}.glb"
done
shasum -a 256 "$stage"/repair-preview/*.glb
