#!/bin/sh
# Online SQLite snapshots; never copy a live database or its WAL with cp.
#   sqlite-backup.sh backup [DATA_DIR [BACKUP_DIR]]
#   sqlite-backup.sh restore SNAPSHOT_DIR EMPTY_DATA_DIR
# Stop lampblack before restoring. Restore never replaces existing data or logs.
set -eu
umask 077
stage=
trap '[ -z "$stage" ] || rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM
fail() { echo "$*" >&2; exit 1; }

check() {
    [ "$(sqlite3 -batch -bail -readonly "$1" 'PRAGMA integrity_check;')" = ok ] || fail "SQLite integrity check failed: $1"
    [ -z "$(sqlite3 -batch -bail -readonly "$1" 'PRAGMA foreign_key_check;')" ] || fail "SQLite foreign-key check failed: $1"
    sqlite3 -batch -bail -readonly "$1" "SELECT 'players', count(*) FROM players; SELECT 'matches', count(*) FROM matches; SELECT 'match_players', count(*) FROM match_players;"
}

case ${1:-} in
    backup)
        [ "$#" -le 3 ] || fail 'Usage: sqlite-backup.sh backup [DATA_DIR [BACKUP_DIR]]'
        data=$(cd "${2:-/var/lib/lampblack}" && pwd -P)
        [ -f "$data/lampblack.db" ] || fail "No database: $data/lampblack.db"
        mkdir -p -- "${3:-/var/backups/lampblack}"
        backups=$(cd "${3:-/var/backups/lampblack}" && pwd -P)
        chmod 700 "$backups"
        stage=$(mktemp -d "$backups/.snapshot.XXXXXX")
        # The destination is a fixed name, not interpolated into SQLite commands.
        (cd "$stage" && sqlite3 -batch -bail -readonly "$data/lampblack.db" <<'SQL'
.timeout 30000
.backup lampblack.db
SQL
        )
        # .backup inherits WAL mode. Make the standalone snapshot readable without sidecars.
        sqlite3 -batch -bail "$stage/lampblack.db" 'PRAGMA journal_mode=DELETE;' > /dev/null
        check "$stage/lampblack.db" > "$stage/rows"
        chmod 600 "$stage/lampblack.db" "$stage/rows"
        snapshot="$backups/lampblack-$(date -u +%Y-%m-%dT%H%M%SZ)-${stage##*.}"
        mv -- "$stage" "$snapshot"
        stage=
        # Prune only complete snapshots, and only after a new one passed checks.
        find "$backups" -mindepth 1 -maxdepth 1 -type d -name 'lampblack-????-??-??T??????Z-*' -mtime +6 -exec rm -rf -- {} +
        printf '%s\n' "$snapshot"
        ;;
    restore)
        [ "$#" -eq 3 ] || fail 'Usage: sqlite-backup.sh restore SNAPSHOT_DIR EMPTY_DATA_DIR'
        snapshot=$(cd "$2" && pwd -P)
        [ -f "$snapshot/lampblack.db" ] && [ -f "$snapshot/rows" ] || fail 'Snapshot needs lampblack.db and rows.'
        rows=$(check "$snapshot/lampblack.db")
        [ "$rows" = "$(cat "$snapshot/rows")" ] || fail 'Snapshot row counts do not match.'
        [ ! -L "$3" ] || fail 'Restore directory must not be a symlink.'
        mkdir -p -- "$3"
        target=$(cd "$3" && pwd -P)
        [ -z "$(find "$target" -mindepth 1 -maxdepth 1 -print -quit)" ] || fail 'Restore directory must be empty; stop lampblack and move existing data aside first.'
        chmod 700 "$target"
        stage=$(mktemp -d "$target/.restore.XXXXXX")
        (cd "$stage" && sqlite3 -batch -bail -readonly "$snapshot/lampblack.db" <<'SQL'
.timeout 30000
.backup lampblack.db
SQL
        )
        [ "$(check "$stage/lampblack.db")" = "$rows" ] || fail 'Restored row counts do not match.'
        chmod 600 "$stage/lampblack.db"
        mv -- "$stage/lampblack.db" "$target/lampblack.db"
        printf 'Restored %s\n%s\n' "$target/lampblack.db" "$rows"
        ;;
    *) fail 'Usage: sqlite-backup.sh backup [DATA_DIR [BACKUP_DIR]] | restore SNAPSHOT_DIR EMPTY_DATA_DIR' ;;
esac
