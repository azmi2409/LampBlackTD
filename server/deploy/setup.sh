#!/bin/sh
# Puts the match server, and a copy of the game that uses it, on a new Ubuntu 24.04 machine of its own. Run as root:
#   sh setup.sh play.example.com BRANCH
# The address must already point at this machine, because Caddy fetches its certificate on the first start.
# Running it again updates both; matches that are being played carry on.
set -eu
SITE=${1:-}
BRANCH=${2:-main}
REPO=https://github.com/azmi2409/LampBlackTD
CADDY=/etc/caddy/Caddyfile
export DEBIAN_FRONTEND=noninteractive HOME=/root

# ---- Checks. Nothing on the machine changes before they have all passed. ----
stop() { echo "Stopped, and nothing was changed. $1" >&2; exit 1; }
case $SITE in ''|*[!a-z0-9.-]*) stop "Give the address in small letters, for example: sh setup.sh play.example.com $BRANCH" ;; esac
[ "$(id -u)" = 0 ] || stop "Run it as root, with sudo in front."
. /etc/os-release
[ "$ID $VERSION_ID" = "ubuntu 24.04" ] || stop "It needs Ubuntu 24.04, and this is $PRETTY_NAME."
if [ -e "$CADDY" ]; then
  grep -q '^# Lampblack: ' "$CADDY" || stop "$CADDY belongs to something else. Use a machine of its own."
else
  used=$(ss -Hltn '( sport = :80 or sport = :443 or sport = :8123 )' | awk '{ print $4 }' | tr '\n' ' ')
  [ -z "$used" ] || stop "Something already listens on $used. Use a machine of its own."
  for other in nginx apache2 lighttpd; do [ ! -d "/etc/$other" ] || stop "$other is installed here. Use a machine of its own."; done
fi
here=$(curl -4fsS --max-time 10 https://checkip.amazonaws.com) || stop "This machine can't reach the internet."
points=$(getent ahostsv4 "$SITE" | awk 'NR == 1 { print $1 }')
[ "$points" = "$here" ] || stop "$SITE points to ${points:-nothing yet}, and this machine is $here. A new DNS record can take a while, so try again later."

# ---- From here on it changes things. A new machine may still be busy with its own first updates, so wait for those. ----
if command -v cloud-init > /dev/null; then cloud-init status --wait > /dev/null || true; fi
apt() { apt-get -yq -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confold "$@"; }
apt update
apt install git curl ca-certificates clang lld sqlite3

# Blood with SQLite can use over 1.5 GB while the old server is still running.
if [ ! -f /swapfile ]; then fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile; echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi

# Build away from the running binary and its state. Failed downloads/tests leave both intact.
source_dir=$(mktemp -d /opt/lampblack-src.XXXXXX)
trap 'rm -rf -- "$source_dir"' EXIT
trap 'exit 1' HUP INT TERM
git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$source_dir"
cd "$source_dir"

if [ ! -x /root/.blood/bin/blood ]; then
  mkdir "$source_dir/installer"
  (cd "$source_dir/installer" && curl -fsSLO https://raw.githubusercontent.com/anomalyco/blood/v0.0.23/tools/install/install.sh && sh install.sh --version 0.0.23)
fi
export BLOOD_TOOLCHAIN=0.0.23 BLOOD_TOOLCHAIN_AUTO=1
mkdir -p /opt/lampblack
version=$(sed -n 's/^const RULES_VERSION: str = "\([0-9a-z]\{1,64\}\)"$/\1/p' server/tables.blood)
case $version in ''|*[!0-9a-z]*) echo 'Missing or invalid rules version.' >&2; exit 1 ;; esac
(
  cd server
  blood=/root/.blood/bin/blood
  "$blood" pkg fetch
  "$blood" test
  "$blood" build -o "$source_dir/lampblack"
  "$blood" build lampblack.worker_service.main --release -o "$source_dir/worker"
  "$blood" build lampblack.judge.main --release -o "$source_dir/judge"
  [ "$("$source_dir/judge" --version)" = "$version" ]
)

# Snapshot the previous database before publishing an upgrade. Stage 1 logs stay untouched.
install -d -m 700 /var/backups/lampblack
install -m 700 server/deploy/sqlite-backup.sh /opt/lampblack/sqlite-backup.sh
if [ -f /var/lib/lampblack/lampblack.db ]; then /opt/lampblack/sqlite-backup.sh backup; fi

# Caddy never starts with its stock site, and a second run knows the machine is ours.
mkdir -p /etc/caddy
sed "s/play\.example\.com/$SITE/" server/deploy/Caddyfile > "$CADDY"
apt install caddy

# The game's page, with this machine as its match server. The game's own site isn't touched.
grep -q "const HOME = '" js/online.js || { echo "js/online.js has no HOME to fill in." >&2; exit 1; }
rm -rf /srv/lampblack.new
mkdir -p /srv/lampblack.new
cp -r index.html css js sounds /srv/lampblack.new/
if [ -d /srv/lampblack/rules ]; then cp -a /srv/lampblack/rules /srv/lampblack.new/; fi
mkdir -p "/srv/lampblack.new/rules/$version"
cp js/sim.js js/ai.js js/match.js "/srv/lampblack.new/rules/$version/"
sed -i "s|const HOME = '[^']*';|const HOME = 'wss://$SITE/ws';|" /srv/lampblack.new/js/online.js
chmod -R a+rX /srv/lampblack.new
rm -rf /srv/lampblack
mv /srv/lampblack.new /srv/lampblack

# Never replace /var/lib/lampblack: stage 1 match logs and the new database survive upgrades.
install -m 644 server/deploy/lampblack-backup.service server/deploy/lampblack-backup.timer server/deploy/lampblack-judge.service /etc/systemd/system/
sed "s/play\.example\.com/$SITE/" server/deploy/lampblack.service > /etc/systemd/system/lampblack.service
judge=/opt/lampblack/judges/$version/judge
if [ ! -e "$judge" ]; then
  install -d -m 755 "/opt/lampblack/judges/$version"
  install -m 755 "$source_dir/judge" "$judge.next"
  mv -T "$judge.next" "$judge"
fi
[ -x "$judge" ] && [ ! -L "$judge" ]
for binary in lampblack worker; do
  install -m 755 "$source_dir/$binary" "/opt/lampblack/$binary.next"
  mv -T "/opt/lampblack/$binary.next" "/opt/lampblack/$binary"
done
systemctl daemon-reload
systemctl enable -q lampblack lampblack-judge caddy
systemctl restart lampblack
curl -fsS --retry 5 --retry-connrefused --max-time 5 http://127.0.0.1:8123/ok > /dev/null
systemctl restart lampblack-judge
systemctl enable -q --now lampblack-backup.timer
systemctl reload-or-restart caddy

sleep 2
curl -fsS http://127.0.0.1:8123/ok > /dev/null || { echo "The match server didn't start. See why with: journalctl -u lampblack -n 50" >&2; exit 1; }
if curl -fsS --retry 12 --retry-delay 5 --retry-all-errors --max-time 10 -o /dev/null "https://$SITE/" 2> /dev/null; then echo "Ready. Play at https://$SITE/"
else echo "The match server runs, but https://$SITE/ doesn't answer yet. Check that the firewall lets in ports 80 and 443, then run this again." >&2; exit 1; fi
