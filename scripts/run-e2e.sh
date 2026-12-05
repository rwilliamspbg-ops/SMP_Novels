#!/usr/bin/env bash
# Isolated local E2E: disposable PostgreSQL 15 + Fastify app, mirroring the CI e2e job.
#
# Usage: bash scripts/run-e2e.sh
# Overrides: PG_PORT, APP_PORT, E2E_PG_CONTAINER, E2E_DB_NAME, E2E_DB_PASSWORD, SKIP_INSTALL=1
#
# The harness gives the run a private database and app port, so it never touches a
# shared/dev database. It runs the same backend tests and the same
# test/e2e.cjs script with the same environment variables as the CI e2e job.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_PORT="${PG_PORT:-}"
APP_PORT="${APP_PORT:-}"
CONTAINER="${E2E_PG_CONTAINER:-cognoscent-echo-e2e-$$}"
DB_NAME="${E2E_DB_NAME:-e2e_$$}"
DB_USER="${E2E_DB_USER:-postgres}"
if [ -n "${E2E_DB_PASSWORD-}" ]; then
  DB_PASSWORD="$E2E_DB_PASSWORD"
else
  DB_PASSWORD=$(node -e "process.stdout.write(require('crypto').randomBytes(24).toString('hex'))")
fi
RESULTS_DIR="$ROOT_DIR/test-results"
SERVER_LOG="$RESULTS_DIR/server.log"
APP_PID=""
STARTED_CONTAINER=0

cleanup() {
  status=$?
  if [ -n "$APP_PID" ] && kill -0 "$APP_PID" 2>/dev/null; then
    kill "$APP_PID" 2>/dev/null || true
    wait "$APP_PID" 2>/dev/null || true
  fi
  if [ "$STARTED_CONTAINER" = "1" ]; then
    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  fi
  exit "$status"
}
trap cleanup EXIT

free_port() {
  node -e 'const net=require("net");const s=net.createServer();s.unref();s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>process.stdout.write(String(p)+"\n"))})'
}

command -v docker >/dev/null 2>&1 || {
  echo "Docker is required to run the isolated E2E harness." >&2
  exit 2
}

mkdir -p "$RESULTS_DIR"
PG_PORT="${PG_PORT:-$(free_port)}"
APP_PORT="${APP_PORT:-$(free_port)}"

if [ "${SKIP_INSTALL:-0}" != "1" ]; then
  if [ ! -d "$ROOT_DIR/node_modules/playwright" ]; then
    echo "==> Installing root dependencies"
    (cd "$ROOT_DIR" && npm ci --no-audit --no-fund)
  fi
  if [ ! -d "$ROOT_DIR/backend/node_modules/fastify" ]; then
    echo "==> Installing backend dependencies"
    (cd "$ROOT_DIR/backend" && npm ci --no-audit --no-fund)
  fi
  echo "==> Ensuring Playwright Chromium is installed"
  (cd "$ROOT_DIR" && npx playwright install chromium)
fi

echo "==> Starting isolated Postgres on 127.0.0.1:$PG_PORT (database: $DB_NAME)"
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" \
  -e POSTGRES_USER="$DB_USER" \
  -e POSTGRES_PASSWORD="$DB_PASSWORD" \
  -e POSTGRES_DB="$DB_NAME" \
  -p "127.0.0.1:${PG_PORT}:5432" \
  postgres:15-alpine >/dev/null
STARTED_CONTAINER=1

db_ready=0
for _ in $(seq 1 60); do
  if docker exec -e PGPASSWORD="$DB_PASSWORD" "$CONTAINER" \
      psql -U "$DB_USER" -d "$DB_NAME" -tAc 'SELECT 1' >/dev/null 2>&1; then
    db_ready=1
    break
  fi
  sleep 1
done
if [ "$db_ready" != "1" ]; then
  echo "Postgres did not become ready; container logs:" >&2
  docker logs "$CONTAINER" >&2 || true
  exit 1
fi

host_ready=0
for _ in $(seq 1 60); do
  if node -e "const net=require('net');const s=net.connect(Number(process.argv[1]),'127.0.0.1');s.on('connect',()=>{s.end();process.exit(0)});s.on('error',()=>process.exit(1))" "$PG_PORT" >/dev/null 2>&1; then
    host_ready=1
    break
  fi
  sleep 1
done
if [ "$host_ready" != "1" ]; then
  echo "Postgres port 127.0.0.1:$PG_PORT did not accept connections" >&2
  docker logs "$CONTAINER" >&2 || true
  exit 1
fi

echo "==> Running backend tests against the isolated database"
(
  cd "$ROOT_DIR/backend"
  DB_HOST=127.0.0.1 \
  DB_PORT="$PG_PORT" \
  DB_NAME="$DB_NAME" \
  DB_USER="$DB_USER" \
  DB_PASSWORD="$DB_PASSWORD" \
  NODE_ENV=test \
  LOG_LEVEL=error \
  npm test
)

echo "==> Starting app on 127.0.0.1:$APP_PORT"
(
  cd "$ROOT_DIR/backend"
  HOST=127.0.0.1 \
  PORT="$APP_PORT" \
  NODE_ENV=test \
  LOG_LEVEL=info \
  DB_HOST=127.0.0.1 \
  DB_PORT="$PG_PORT" \
  DB_NAME="$DB_NAME" \
  DB_USER="$DB_USER" \
  DB_PASSWORD="$DB_PASSWORD" \
  CORS_ORIGINS="http://127.0.0.1:$APP_PORT" \
  node src/server_fastify.js
) >"$SERVER_LOG" 2>&1 &
APP_PID=$!

app_ready=0
for _ in $(seq 1 60); do
  if node -e "fetch('http://127.0.0.1:'+process.argv[1]+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" "$APP_PORT" >/dev/null 2>&1; then
    app_ready=1
    break
  fi
  if ! kill -0 "$APP_PID" 2>/dev/null; then
    break
  fi
  sleep 1
done
if [ "$app_ready" != "1" ]; then
  echo "App did not become ready; server log:" >&2
  cat "$SERVER_LOG" >&2 || true
  exit 1
fi

echo "==> Running Playwright E2E"
(
  cd "$ROOT_DIR"
  BASE_URL="http://127.0.0.1:$APP_PORT" \
  node test/e2e.cjs
)

echo "E2E passed. Artifacts: $RESULTS_DIR"
