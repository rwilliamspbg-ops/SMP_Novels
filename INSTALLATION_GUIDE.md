# Installation Guide

Last updated: 2026-12-05

This guide gets a new developer from a clean clone to a working interactive story. The app is a Fastify API with a vanilla JS client and PostgreSQL. There is no frontend build step and no separate frontend server.

## Prerequisites

- Docker Engine + Docker Compose v2 (recommended), or PostgreSQL 15+ running locally.
- Node.js 20+ and npm 10+ for local development.
- `openssl` for generating a database password.
- For the browser E2E only: Playwright's Chromium (`npx playwright install chromium`).

## Option A: Docker Compose (recommended)

1. Create the environment file:

```bash
cp .env.example .env
```

2. Set a strong database password. The compose file requires `DB_PASSWORD`; the example value is a placeholder:

```bash
openssl rand -hex 24
# put the output in .env as DB_PASSWORD=...
```

Optional edits to `.env`:

- `POSTGRES_DB` / `POSTGRES_USER` (defaults: `interactive_novel` / `postgres`).
- `CORS_ORIGINS` (default `http://localhost:3001`; the app is same-origin, so this is mainly for local browser testing).
- `RATE_LIMIT_MAX`, `RATE_LIMIT_TIME_WINDOW`, `LOG_LEVEL`.

3. Start the stack:

```bash
docker compose up --build
```

4. Open <http://localhost:3001>. Create an account, read chapter 1, make a choice, and continue.

The API container serves the frontend and the PDF. There is no separate frontend service. The app runs `initializeSchema()` on boot, so the first start creates the tables. The Postgres volume persists data across restarts.

Useful commands:

```bash
docker compose ps
docker compose logs -f backend
docker compose down          # keep the database
docker compose down -v       # delete the database volume
```

## Option B: Local development

1. Start PostgreSQL 15 and create the development database:

```bash
createdb interactive_novel
```

2. Create the backend environment file from the example:

```bash
cp .env.example backend/.env
```

Edit `backend/.env` at minimum:

```ini
NODE_ENV=development
PORT=3001
DB_HOST=localhost
DB_PORT=5432
DB_NAME=interactive_novel
DB_USER=postgres
DB_PASSWORD=change-me
CORS_ORIGINS=http://localhost:3001
RATE_LIMIT_MAX=100
RATE_LIMIT_TIME_WINDOW=1m
LOG_LEVEL=info
```

Use the real host/port of your Postgres instance. If Postgres runs in Docker but is not published to the host, use the published port (for example 55432) or run the app inside the Compose network.

3. Install and run:

```bash
cd backend
npm ci
npm start
```

Open <http://localhost:3001>. The server creates the schema on boot.

`npm run dev` uses nodemon (if installed) and restarts on changes.

## Test database and tests

The integration test uses a real PostgreSQL instance and a separate database. Create it:

```bash
createdb interactive_novel_test
```

Create the test env file (gitignored):

```bash
cp .env.example backend/.env.test
# set DB_NAME=interactive_novel_test
# set DB_HOST/DB_PORT/DB_USER/DB_PASSWORD to your test instance
```

Run:

```bash
cd backend
npm test
```

The suite starts the Fastify app on a random port, truncates the story/progress/governance/session/user tables, and runs five tests:

1. The core loop persists across a full server restart (chapter 1 → 2 → 4, then restart, then verify chapter 4).
2. Authorization and isolation (anonymous requests are rejected; user B is not affected by user A's choice).
3. Admin routes require an admin role (anonymous gets 401, a normal user gets 403, an admin can read chapters).
4. Input validation (bad chapter IDs, missing choices, out-of-range choices, stale chapter choices).
5. Manuscript, training, and restart (40-chapter manuscript, train/generate, reset progress and model, and 409 when generating before training).

The test truncates shared tables, so use a dedicated test database, not your development database.

## Browser E2E (optional)

The repo includes a Playwright flow that exercises the real UI: register, chapter 1 → 2 (vote panel) → 4 (terminal), reload, and PDF/admin checks.

1. Start the app (Docker or local) on <http://localhost:3001>.
2. Install the browser once:

```bash
npx playwright install chromium
```

3. Run:

```bash
npm run test:e2e
```

Set `BASE_URL` if the app is on another host/port. The script uses a unique username per run and checks that chapter 4 survives a reload.

For an isolated local run with its own PostgreSQL container and app port (same steps as the CI e2e job), use:

```bash
bash scripts/run-e2e.sh
```

The harness runs the backend tests and the E2E, then leaves reports under `test-results/`; on failure it writes `e2e-failure.json`, a screenshot, and a Playwright trace. It requires Docker and works in Linux, macOS, WSL, or Git Bash. GitHub Actions runs the same flow in the `e2e` job against a service Postgres container.

## Verify the installation manually

- `GET /health` returns `{"status":"ok","database":"ok",...}` (or a 503 if the database is unreachable).
- `GET /auth/me` without a cookie returns 401.
- Register a user, then `GET /auth/me` returns the user.
- `GET /chapter/1` returns chapter 1 (this route is public content).
- `POST /choice` without a cookie returns 401; with a cookie, it advances the story.
- `GET /novel.pdf` returns `application/pdf` (the 113-page manuscript).
- `GET /admin/chapters` without an admin session returns 401/403.

## Troubleshooting

| Symptom | Check |
|---|---|
| `ECONNREFUSED` / `database ... not available` | Postgres is running; `DB_HOST`/`DB_PORT` match; the database exists; Docker healthcheck has passed. |
| `EADDRINUSE` :3001 | Another process is using the port; change `PORT` or stop it. |
| `password authentication failed` | The `DB_PASSWORD` in `.env`/`.env.test` matches the Postgres role/container; for Docker, the password is used only when the volume is first initialized. |
| Tables already exist with an old schema | Delete the volume/database and recreate (`docker compose down -v`, or drop the local database). This version owns the schema in `database.js`; the old `init-db.sql` is gone. |
| PDF 404 | `THE_COGNOSCENT_ECHO.pdf` must be at the repository root (the image copies it there). |
| Cookie not set in production | `NODE_ENV=production` makes the cookie `Secure`; it requires HTTPS. Use a TLS reverse proxy, or run locally with `NODE_ENV=development` for HTTP. |
| E2E can't find Chromium | Run `npx playwright install chromium`. |
| E2E 401/409 | The app is not running, the port is wrong (`BASE_URL`), or the username already exists (the script uses a unique suffix). |

## Environment file rules

- `.env`, `.env.*` (except `.env.example`), and `.env.txt` are ignored by git and must never be committed.
- `.env.example` is the only tracked template and contains placeholders.
- The new app uses opaque session cookies, not JWTs; there is no `JWT_SECRET` in the runtime configuration.
- The app creates its schema on boot; there is no `init-db.sql` to mount.
