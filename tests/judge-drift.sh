#!/bin/sh
# Offline negative checks. Never mutate the checkout or regenerate expected outputs.
set -eu
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/js" "$tmp/tests" "$tmp/server"
cp js/sim.js js/ai.js js/match.js "$tmp/js/"
cp tests/tables.js tests/judge.js tests/replay.js "$tmp/tests/"
cp -r server/*.blood server/package.lock server/recordings "$tmp/server/"
cd "$tmp"
node tests/tables.js
node tests/judge.js
sed -i -E 's/CORE: ([0-9]+)/CORE: \1 + 1/' js/sim.js
if node tests/tables.js >node.log 2>&1; then echo 'JS drift accepted' >&2; exit 1; fi
grep -F 'Blood tables or Match.VERSION out of date' node.log
cd server
blood pkg fetch
blood test -k 'judge replays quick recording'
sed -i -E 's/^(priv const G_CORE: f64 = .*)$/\1 + 1.0/' tables.blood
if blood test -k 'judge replays quick recording' >blood.log 2>&1; then echo 'Blood drift accepted' >&2; exit 1; fi
cat blood.log
grep -q 'failed=1' blood.log
