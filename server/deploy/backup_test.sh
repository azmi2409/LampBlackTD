#!/bin/sh
# Disposable online-WAL, retention, permissions and non-destructive restore check.
# Run from any directory: sh server/deploy/backup_test.sh
set -eu
script=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)/sqlite-backup.sh
fixture=$(mktemp -d)
writer=
cleanup() {
    exec 3>&- 4<&-
    if [ -n "$writer" ]; then kill "$writer" 2>/dev/null || true; wait "$writer" 2>/dev/null || true; fi
    rm -rf -- "$fixture"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
fail() { echo "$*" >&2; exit 1; }
mkdir "$fixture/live data" "$fixture/backups"
printf 'stage 1 log\n' > "$fixture/live data/match.log"
mkfifo "$fixture/in" "$fixture/out"
sqlite3 -batch -bail "$fixture/live data/lampblack.db" < "$fixture/in" > "$fixture/out" &
writer=$!
exec 3> "$fixture/in"
exec 4< "$fixture/out"
cat >&3 <<'SQL'
PRAGMA journal_mode=WAL;
PRAGMA wal_autocheckpoint=0;
CREATE TABLE players(id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE matches(id TEXT PRIMARY KEY);
CREATE TABLE match_players(match_id TEXT REFERENCES matches(id), player_id INTEGER REFERENCES players(id));
INSERT INTO players VALUES(1, 'Ada'), (2, 'Bo');
INSERT INTO matches VALUES('room');
INSERT INTO match_players VALUES('room', 1), ('room', 2);
.print ready
SQL
IFS= read -r mode <&4
IFS= read -r checkpoint <&4
IFS= read -r ready <&4
[ "$mode:$checkpoint:$ready" = wal:0:ready ] || fail 'Live SQLite fixture failed.'
[ -s "$fixture/live data/lampblack.db-wal" ] || fail 'Fixture needs committed WAL data.'
mkdir "$fixture/backups/lampblack-2000-01-01T000000Z-old" "$fixture/backups/keep-me"
chmod 700 "$fixture/backups/keep-me"
touch -t 200001010000 "$fixture/backups/lampblack-2000-01-01T000000Z-old" "$fixture/backups/keep-me"
snapshot=$(sh "$script" backup "$fixture/live data" "$fixture/backups")
[ ! -e "$fixture/backups/lampblack-2000-01-01T000000Z-old" ] || fail 'Expired snapshot survived.'
[ -d "$fixture/backups/keep-me" ] || fail 'Retention removed unrelated data.'
[ "$(cat "$fixture/live data/match.log")" = 'stage 1 log' ] || fail 'Backup changed stage 1 log.'
expected=$(printf 'players|2\nmatches|1\nmatch_players|2')
[ "$(cat "$snapshot/rows")" = "$expected" ] || fail 'Snapshot missed committed WAL rows.'
# Snapshot must remain independent when the live database changes afterward.
printf 'INSERT INTO players VALUES(3, '\''Cy'\'');\n.print changed\n' >&3
IFS= read -r changed <&4
[ "$changed" = changed ] || fail 'Live fixture update failed.'
sh "$script" restore "$snapshot" "$fixture/restored" > /dev/null
[ "$(sqlite3 "$fixture/restored/lampblack.db" 'SELECT group_concat(name) FROM players ORDER BY id;')" = Ada,Bo ] || fail 'Restore contents differ.'
[ "$(sqlite3 "$fixture/restored/lampblack.db" 'PRAGMA integrity_check;')" = ok ] || fail 'Restore integrity failed.'
[ -z "$(find "$fixture/backups" "$fixture/restored" \( -perm -040 -o -perm -020 -o -perm -010 -o -perm -004 -o -perm -002 -o -perm -001 \) -print)" ] || fail 'Backup or restore permits group/other access.'
if sh "$script" restore "$snapshot" "$fixture/live data" > /dev/null 2>&1; then fail 'Restore accepted nonempty directory.'; fi
[ "$(sqlite3 "$fixture/live data/lampblack.db" 'SELECT count(*) FROM players;')" = 3 ] || fail 'Rejected restore changed live database.'
[ "$(cat "$fixture/live data/match.log")" = 'stage 1 log' ] || fail 'Rejected restore changed stage 1 log.'
mkdir "$fixture/hidden"
touch "$fixture/hidden/.keep"
if sh "$script" restore "$snapshot" "$fixture/hidden" > /dev/null 2>&1; then fail 'Restore ignored hidden data.'; fi
printf 'players|0\n' > "$snapshot/rows"
if sh "$script" restore "$snapshot" "$fixture/bad-rows" > /dev/null 2>&1; then fail 'Restore accepted wrong row counts.'; fi
[ ! -e "$fixture/bad-rows" ] || fail 'Invalid row counts created restore target.'
printf '%s\n' "$expected" > "$snapshot/rows"
printf 'corrupt database\n' > "$snapshot/lampblack.db"
if sh "$script" restore "$snapshot" "$fixture/corrupt" > /dev/null 2>&1; then fail 'Restore accepted corrupt database.'; fi
[ ! -e "$fixture/corrupt" ] || fail 'Corrupt backup created restore target.'
mkdir "$fixture/bad-live"
printf 'not SQLite\n' > "$fixture/bad-live/lampblack.db"
mkdir "$fixture/backups/lampblack-2000-01-01T000000Z-protected"
touch -t 200001010000 "$fixture/backups/lampblack-2000-01-01T000000Z-protected"
if sh "$script" backup "$fixture/bad-live" "$fixture/backups" > /dev/null 2>&1; then fail 'Backup accepted corrupt database.'; fi
[ -d "$fixture/backups/lampblack-2000-01-01T000000Z-protected" ] || fail 'Failed backup pruned good snapshots.'
[ -z "$(find "$fixture/backups" -name '.snapshot.*' -print)" ] || fail 'Failed backup left temporary data.'
printf '.quit\n' >&3
exec 3>&- 4<&-
wait "$writer"
writer=
printf 'Backup/restore checks passed.\n'
