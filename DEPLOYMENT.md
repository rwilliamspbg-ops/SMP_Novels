# Deployment

Last updated: 2026-12-05

The current deployment target is one Docker image plus a PostgreSQL volume, behind a TLS-terminating reverse proxy. There is no separate frontend container, Redis, or monitoring stack in the supported path.

## Prerequisites

- Docker Engine and Docker Compose v2.
- A hostname (for example `echo.example.com`) and the ability to point DNS at the host.
- A TLS certificate (the reverse proxy can obtain one with Let's Encrypt).
- A strong `DB_PASSWORD` (for example `openssl rand -hex 24`).

## 1. Prepare the environment

```bash
cp .env.example .env
```

Edit `.env`:

```ini
NODE_ENV=production
PORT=3001
POSTGRES_DB=interactive_novel
POSTGRES_USER=postgres
DB_PASSWORD=replace-with-openssl-rand-hex-24
CORS_ORIGINS=https://echo.example.com
RATE_LIMIT_MAX=100
RATE_LIMIT_TIME_WINDOW=1m
LOG_LEVEL=info
```

The app uses opaque session cookies, so there is no `JWT_SECRET`. `CORS_ORIGINS` should be the exact public origin (or a comma-separated list); the app is same-origin in the default setup.

## 2. Start the stack

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:3001/health
```

Expect `{"status":"ok","database":"ok",...}`. The first start creates the schema in Postgres. The backend container serves the frontend and `/novel.pdf`; there is no separate frontend port.

## 3. Put TLS in front

The app sets the session cookie `Secure` when `NODE_ENV=production`, so it must be reached over HTTPS. Example Caddyfile:

```caddyfile
echo.example.com {
    reverse_proxy 127.0.0.1:3001
}
```

Example Nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name echo.example.com;

    # certbot / your certificate config here

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Set `TRUST_PROXY=true` in `.env` when the app is behind this proxy so rate limiting and client IPs are correct. If you terminate TLS at the proxy and the app is only reachable on the Docker network, keep the proxy and app on the same host/network and do not publish port 3001 to the public internet.

## 4. Backups and recovery

The database is the state. Take a logical backup before upgrades and on a schedule:

```bash
docker compose exec -T postgres pg_dump -U postgres -d interactive_novel > backup-$(date -u +%Y%m%dT%H%M%SZ).sql
```

Restore:

```bash
docker compose exec -T postgres psql -U postgres -d interactive_novel < backup.sql
```

Keep backups outside the repository and test a restore. The volume is named `postgres_data` in Compose; `docker compose down -v` deletes it, so do not use `-v` in production casually.

## 5. Upgrades

```bash
git pull
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:3001/health
```

The schema creation is idempotent (`CREATE TABLE IF NOT EXISTS` and indexes). There are no destructive migrations in this version. Still take a backup before upgrading, because the app does not run an automatic migration framework.

Rollback: check out the previous commit (or use the previous image tag) and run `docker compose up -d --build`. The database volume is retained; if the old code is incompatible with new data, restore the pre-upgrade backup.

## 6. Operations

- Logs: `docker compose logs -f backend` (Pino JSON by default).
- Health: `/health` checks the database; the container healthcheck calls it.
- Rate limits: global 100/minute, auth 5/minute per route. Limits are per process; a single instance is the supported deployment.
- Updates: rebuild from the tagged commit; do not run `docker compose down -v` unless you intend to wipe the database.
- Secrets: keep `.env` outside version control, rotate `DB_PASSWORD` if it leaks, and follow `SECURITY.md` for the historical repository secrets.

## What is not included

- Managed PostgreSQL, cloud-specific manifests, CI/CD publishing, and a CDN are not part of this repository's deployment path. Add them at your own layer.
- Multi-replica deployment: the app does not have a shared rate-limit store. Sessions are in Postgres, but the in-memory rate limiter is per process. Run one replica for this version.
- HTTPS inside the Node container: terminate TLS at the proxy.
- A WASM/AI sandbox: not implemented; see `SECURITY.md` and `ROADMAP.md`.

## Hardening/ops checklist

- [ ] Rate limits are shared across replicas (Postgres store) or the app runs one replica with the documented per-process caveat.
- [ ] Login lockout is enabled; the alert webhook destination is configured and monitored.
- [ ] `scripts/verify-postgres-backup.sh` has been run against the production backup; restore is tested, not just dumped.
- [ ] `.env`/secrets are injected from the deployment secret store; historical values are rotated (see `SECURITY.md`).
- [ ] One replica only unless the shared rate-limit store and any other shared state are verified.
- [ ] TLS terminates at the reverse proxy; the app does not terminate TLS inside the container.
- [ ] Backup schedule, retention, and restore drill are documented with an owner and a date.
