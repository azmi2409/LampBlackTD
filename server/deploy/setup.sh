#!/bin/sh
# Sets up the match server on a new Ubuntu 24.04 machine. Run as root:
#   sh setup.sh play.example.com
# The address must already point at this machine, because Caddy fetches its certificate on the first start.
# Running it again updates the server; matches that are being played carry on.
set -eu
SITE=${1:?Give the address, for example: sh setup.sh play.example.com}
BRANCH=${2:-main}
REPO=https://github.com/azmi2409/LampBlackTD
export DEBIAN_FRONTEND=noninteractive HOME=/root

apt-get update -q
apt-get install -yq git curl ca-certificates caddy

# Building takes about 650 MB of memory, which a 1 GB machine only has with some swap.
if [ ! -f /swapfile ]; then fallocate -l 1G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile; echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi

if [ ! -x /root/.blood/bin/blood ]; then
  cd "$(mktemp -d)"
  curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
  sh install.sh --version 0.0.23
fi

rm -rf /opt/lampblack-src
git clone -q --depth 1 --branch "$BRANCH" "$REPO" /opt/lampblack-src
cd /opt/lampblack-src/server
/root/.blood/bin/blood test
mkdir -p /opt/lampblack
/root/.blood/bin/blood build -o /opt/lampblack/new
mv /opt/lampblack/new /opt/lampblack/lampblack

cp deploy/lampblack.service /etc/systemd/system/lampblack.service
sed "s/^play\.example\.com/$SITE/" deploy/Caddyfile > /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable -q lampblack caddy
systemctl restart lampblack caddy

sleep 2
curl -fsS http://127.0.0.1:8123/ok && echo && echo "Ready. Set HOME in js/online.js to wss://$SITE/ws"
