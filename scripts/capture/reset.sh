#!/bin/sh
# Back to the snapshot: empty every table, reload the data.
#
# The database: CAPTURE_DB (default IssueTracker) as PGUSER (default
# postgres) on localhost — or, with CAPTURE_CONTAINER set, inside that Docker
# container (no psql/pg_restore needed on the machine), e.g.
#   CAPTURE_CONTAINER=barynt-postgres-dev PGUSER=barynt CAPTURE_DB=barynt_capture
# Point it at a copy, never at a database you work in: every run truncates it.
set -e
cd "$(dirname "$0")"
DB=${CAPTURE_DB:-IssueTracker}
U=${PGUSER:-postgres}
SNAP=${SNAPSHOT:-.snapshot}

if [ -n "$CAPTURE_CONTAINER" ]; then
  sql() { docker exec -i "$CAPTURE_CONTAINER" psql -U "$U" -d "$DB" "$@"; }
  docker cp "$SNAP/db.list" "$CAPTURE_CONTAINER:/tmp/capture-db.list" >/dev/null
  restore() { docker exec -i "$CAPTURE_CONTAINER" pg_restore -U "$U" -d "$DB" --data-only --disable-triggers -L /tmp/capture-db.list <"$SNAP/db.dump"; }
else
  sql() { psql -h localhost -U "$U" -d "$DB" "$@"; }
  restore() { pg_restore -h localhost -U "$U" -d "$DB" --data-only --disable-triggers -L "$SNAP/db.list" "$SNAP/db.dump"; }
fi

T=$(sql -At -c "select string_agg(format('%I', tablename), ', ') from pg_tables where schemaname='public' and tablename <> '_prisma_migrations'")
sql -q -c "TRUNCATE $T CASCADE"
restore 2>&1 | grep -v 'WARNING' || true
# THEME=light: the capture account sees Barynt in light mode (the theme lives in UserPreferences).
if [ "$THEME" = "light" ]; then
  sql -q -c "INSERT INTO \"UserPreferences\" (\"userId\", theme) VALUES ('${CAPTURE_USER_ID:-u0d7e2172-d330-4e4a-918d-597f7669f4cd}', 'light') ON CONFLICT (\"userId\") DO UPDATE SET theme = 'light'"
fi
