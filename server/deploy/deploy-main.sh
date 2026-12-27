#!/bin/bash
# Installed by an administrator, never run the checkout's copy as root.
set -euo pipefail
[[ $# == 1 && $1 =~ ^[0-9a-f]{40}$ ]] || exit 64
revision=$1
site=play.lampblack.web.id
app=/opt/lampblack
web=/srv/lampblack
exec 9>/run/lock/lampblack-deploy.lock
flock -n 9 || { echo 'Another deployment is active.' >&2; exit 1; }
work=$(mktemp -d /srv/.lampblack-release.XXXXXX)
trap 'rm -rf -- "$work"' EXIT
chmod 711 "$work"
git clone -q --depth 1 --branch main https://github.com/azmi2409/LampBlackTD.git "$work/src"
cd "$work/src"
[[ $(git rev-parse HEAD) == "$revision" ]] || { echo 'Not current main.' >&2; exit 1; }
if git ls-tree -r HEAD -- index.html js css sounds server | grep -Ev '^100(644|755) blob ' >/dev/null; then
    echo 'Release contains a symlink or submodule.' >&2; exit 1
fi
mkdir "$work/site"
cp -r index.html js css sounds "$work/site/"
grep -Fq "const HOME = '';" "$work/site/js/online.js"
sed -i "s|const HOME = '';|const HOME = 'wss://$site/ws';|" "$work/site/js/online.js"
printf '%s\n' "$revision" > "$work/site/revision.txt"
chmod -R a+rX "$work/site"

# Build only when server inputs change. Keep compilation and tests away from live data.
inputs=$(git ls-files -s -- server ':!server/deploy' ':!server/README.md' | sha256sum)
rebuild=false
if [[ ! -f $app/server.inputs || $(cat "$app/server.inputs") != "$inputs" ]]; then
    systemd-run --quiet --wait --pipe --collect --unit=lampblack-build \
        -p DynamicUser=yes -p CacheDirectory=lampblack-build -p PrivateTmp=yes \
        -p ProtectSystem=strict -p ProtectHome=tmpfs -p NoNewPrivileges=yes \
        -p BindReadOnlyPaths=/root/.blood/toolchains/v0.0.23:/run/blood \
        -p Nice=5 -p OOMScoreAdjust=500 -p RuntimeMaxSec=2400 \
        --setenv=HOME=/var/cache/lampblack-build /bin/bash -es -- "$PWD" <<'BUILD'
cd "$(mktemp -d)"
cp -r "$1/server" .
cd server
export PATH=/run/blood:$PATH
blood pkg fetch
blood test
blood build -o "$HOME/lampblack"
BUILD
    binary=/var/cache/lampblack-build/lampblack
    [[ -f $binary && ! -L $binary ]]
    rebuild=true
fi

# A newer push may have arrived during compilation. Never roll main backwards.
[[ $(git ls-remote origin refs/heads/main | cut -f1) == "$revision" ]] || { echo 'Superseded by newer main.' >&2; exit 1; }
if $rebuild; then
    install -m 755 "$binary" "$app/lampblack.next"
    "$app/sqlite-backup.sh" backup
    cp -p "$app/lampblack" "$app/lampblack.previous"
    mv -f "$app/lampblack.next" "$app/lampblack"
    if ! systemctl restart lampblack || ! curl -fsS --retry 5 --retry-connrefused --max-time 5 http://127.0.0.1:8123/ok; then
        mv -f "$app/lampblack.previous" "$app/lampblack"
        systemctl restart lampblack
        exit 1
    fi
    printf '%s\n' "$inputs" > "$app/server.inputs"
fi
curl -fsS --max-time 5 http://127.0.0.1:8123/ok
trap '' HUP INT TERM
mv "$web" "$work/previous"
if ! mv "$work/site" "$web"; then mv "$work/previous" "$web"; exit 1; fi
echo "Published $revision"
