#!/usr/bin/env bash
# Rebuilds js/sculpt.js (pre-baked fighter bodies + WASM loader) and js/sculpt.wasm (robots, oil pump, city).
# Needs Linux or macOS on a CPU Blood supports; downloads Blood and Bloodshot once.
set -euo pipefail
cd "$(dirname "$0")"
REV=924fdbb
B=${BLOODSHOT:-.bloodshot}
if [ ! -d "$B" ]; then git clone --quiet https://github.com/anomalyco/bloodshot "$B"; git -C "$B" checkout --quiet "$REV"; fi
if ! ls -d "$B"/.toolchain/blood-*/bin/blood >/dev/null 2>&1; then "$B/scripts/install-toolchain.sh"; fi
mkdir -p src/bloodshot
cp "$B"/src/geometry/sdf/{sdf3d,sdf3d_mc,sdf3d_mc_table,sdf3d_ops,sdf_grid}.blood "$B"/src/geometry/mesh/transform3d.blood "$B"/src/core/noise/perlin.blood src/bloodshot/
cp "$B"/src/geometry/sdf/sdf3d_tests.blood src/bloodshot/sdf3d_checks.blood # the mesher's own tests use it, and builds skip *_tests files
BIN=$(ls -d "$PWD/$B"/.toolchain/blood-*/bin 2>/dev/null || ls -d "$B"/.toolchain/blood-*/bin)
export BLOOD_STD_STORE="$BIN/std-store"
"$BIN/blood" build bloodshot.wasm_build_mesh --target wasm32-unknown-unknown --emit cdylib --release --opt 2 -o ../js/sculpt.wasm
"$BIN/blood" run bloodshot.main --release -- ../js/sculpt.js
cat wasm-loader.js >> ../js/sculpt.js
