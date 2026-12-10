# Capture kit

Records the screenshots and videos in `public/media/<lang>/` (dark) and
`public/media/<lang>/light/` from a running
Barynt with the seed data (workspace "Nimbus"). Run it again when the app's
look changes; the files are committed, the build only copies them.

## What it needs

- Barynt on `http://localhost:3000` (`BARYNT_URL` to change it) with the
  `bun run db:dev` seed data, plus the four demo views and English project
  descriptions from `demo.sql`. A production build (`bun run build`, then
  `next start`) records far more evenly than `next dev`.
- **A database of its own.** Every recording truncates and reloads it — never
  point this at a database you work in. A copy next to the dev database:

  ```sh
  docker exec barynt-postgres-dev createdb -U barynt barynt_capture
  DATABASE_URL=postgresql://barynt:…@127.0.0.1:5433/barynt_capture bun prisma migrate deploy
  DATABASE_URL=… bun prisma db seed
  DATABASE_URL=… bun run build && DATABASE_URL=… bunx next start -p 3000
  ```
- Playwright with Chromium, ffmpeg (libx264, libwebp). `psql`/`pg_dump` on the
  machine, or none at all with Postgres in Docker (`CAPTURE_CONTAINER`, below).

## Steps

```sh
# 0. where the copy lives, and who records (the seeded owner's id changes with every seed)
export CAPTURE_CONTAINER=barynt-postgres-dev PGUSER=barynt CAPTURE_DB=barynt_capture
export CAPTURE_USER_ID=$(docker exec $CAPTURE_CONTAINER psql -U $PGUSER -d $CAPTURE_DB -Atc \
  "select id from \"User\" where email='owner@nimbus.io'")

# 1. a session cookie for that account (sign-in is magic link only) — run from
#    the Barynt checkout, so next-auth resolves
cd /path/to/barynt-web
bun --env-file=.env /path/to/barynt-homepage/scripts/capture/cookie.ts \
  $CAPTURE_USER_ID owner@nimbus.io Mara Velez '#6e63e6' > /path/to/barynt-homepage/scripts/capture/token

# 2. demo data, then the snapshot every recording starts from
cd /path/to/barynt-homepage/scripts/capture
docker exec -i $CAPTURE_CONTAINER psql -U $PGUSER -d $CAPTURE_DB < demo.sql
mkdir -p .snapshot && docker exec $CAPTURE_CONTAINER pg_dump -U $PGUSER -Fc $CAPTURE_DB > .snapshot/db.dump
docker exec -i $CAPTURE_CONTAINER pg_restore -l < .snapshot/db.dump | grep -v _prisma_migrations > .snapshot/db.list

# 3. record (videos change data; reset.sh restores the snapshot around each one)
node produce.js en && node produce.js de && node phones.js
# the same in light mode (→ out/<lang>/light/)
THEME=light node produce.js en && THEME=light node produce.js de && THEME=light node phones.js
# 4. encode into public/media — see encode.sh
./encode.sh
```

Without Docker, leave `CAPTURE_CONTAINER` unset: `reset.sh` then uses `psql`
and `pg_restore` on localhost (`CAPTURE_DB` defaults to `IssueTracker`).

Pages are ready on `load` plus a moment, not on `networkidle`: the app keeps a
live connection open for realtime updates, so the network never goes idle.

`token`, `out/`, `vid-*` and `.snapshot/` stay out of git.
