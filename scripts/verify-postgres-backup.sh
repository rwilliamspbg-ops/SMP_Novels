#!/bin/sh
# Verify that a PostgreSQL dump can be restored into a throwaway database.
# Requires psql/pg_dump and a reachable source database.
# Usage: scripts/verify-postgres-backup.sh [source-db] [target-db]
set -eu

SOURCE_DB="${1:-interactive_novel_test}"
TARGET_DB="${2:-interactive_novel_restore_check}"
HOST="${PGHOST:-localhost}"
PORT="${PGPORT:-5432}"
USER="${PGUSER:-postgres}"
TMP_DUMP="$(mktemp)"

cleanup() {
  dropdb -h "$HOST" -p "$PORT" -U "$USER" --if-exists "$TARGET_DB" || true
  rm -f "$TMP_DUMP"
}
trap cleanup EXIT HUP INT TERM

# Plain SQL so the dump can be filtered for settings introduced by newer
# pg_dump versions that older PostgreSQL servers do not recognize.
pg_dump -h "$HOST" -p "$PORT" -U "$USER" -Fp "$SOURCE_DB" -f "$TMP_DUMP"
dropdb -h "$HOST" -p "$PORT" -U "$USER" --if-exists "$TARGET_DB"
createdb -h "$HOST" -p "$PORT" -U "$USER" "$TARGET_DB"
grep -vE '^SET transaction_timeout[[:space:]]*=[[:space:]]*0;$' "$TMP_DUMP" \
  | psql -h "$HOST" -p "$PORT" -U "$USER" -v ON_ERROR_STOP=1 -d "$TARGET_DB" >/dev/null

for table in readers_progress governance_votes narrative_events; do
  source_count=$(psql -h "$HOST" -p "$PORT" -U "$USER" -At -d "$SOURCE_DB" -c "select count(*) from $table")
  target_count=$(psql -h "$HOST" -p "$PORT" -U "$USER" -At -d "$TARGET_DB" -c "select count(*) from $table")
  if [ "$source_count" != "$target_count" ]; then
    echo "count mismatch for $table: source=$source_count target=$target_count" >&2
    exit 1
  fi
  echo "ok $table=$source_count"
done

echo "backup restore verified: $SOURCE_DB -> $TARGET_DB"
