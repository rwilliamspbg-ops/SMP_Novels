# Contributing

This is a prototype/demo repository. Keep changes small, keep the docs honest, and do not describe features that are not in the code.

## Requirements

- Node.js 20 or newer (`backend/package.json` declares `engines.node >= 20`). CI runs Node 22, which is what Ubuntu 26.04 ships, so keep the suite green there too.
- PostgreSQL 15 for the API and for the integration tests.
- `openssl` to generate a database password.
- Docker + Docker Compose only if you run the container stack.
- `npx playwright install chromium` once, before any E2E run.

## Set up

Docker (recommended):

```bash
cp .env.example .env      # set DB_PASSWORD to a generated value
docker compose up --build # http://localhost:3001
```

Local Node:

```bash
cp .env.example backend/.env   # DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
cd backend
npm ci
npm start
```

The app creates its schema on first boot.

## Run the tests

```bash
cd backend && npm test        # 64 tests: 59 unit + 5 core-loop
```

- The 59 unit tests need no database.
- The 5 `test/core-loop.test.js` tests read `backend/.env.test` and need a reachable PostgreSQL. CI provides one as service credentials `postgres` / `postgres` and passes `DB_*` env vars. If your `.env.test` points at a different host, database, or password, those 5 fail while the other 59 pass — fix the credentials or unset them and export `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` for the run.
- `npm test` at the repo root proxies to the same backend suite.
- Secret scanning: `npm run scan:secrets` (scanner) and `npm run test:secrets` (scanner's own tests).
- Isolated E2E with its own throwaway Postgres and app port: `bash scripts/run-e2e.sh`. Against an already running app: `npm run test:e2e` with `BASE_URL` if it is not on `:3001`.
- Do not add an npm script that does not exist in `package.json`; document the script you actually ran.

## Commits and branches

Use conventional commits with a scope, matching the history:

```
feat(sandbox): support keyless local runtimes
fix(sandbox): raise the assist client timeout
chore(compose): add an optional Ollama service
docs(changelog): record the local AI assist work under Unreleased
test(e2e): match chapters 14, 15, and 20 on body text
```

Branch prefixes: `feat/`, `fix/`, `docs/`, `chore/`, `test/`. One logical change per branch and PR; do not reformat files you did not otherwise touch.

**Commit identity is enforced.** Pushes authored with a personal email address are rejected. Author commits as the GitHub noreply identity before your first commit:

```bash
git config user.name "Ryan"
git config user.email "221235059+rwilliamspbg-ops@users.noreply.github.com"
```

Open the PR with the repository template (`.github/PULL_REQUEST_TEMPLATE.md`): Summary, What changed, Verification (local), Not verified, Notes.

## Secrets

- Never commit `.env`, `.env.test`, API keys, tokens, private keys, or credentials. Commit placeholders in `.env.example` only.
- Run `npm run scan:secrets` before pushing.
- CI fails on tracked `.env` / `.pem` / `.key` files and uploads a `gitleaks` history report. A leaked value stays in history after deletion: rotate it.

## AI assist (optional)

- Configure `SANDBOX_AI_BASE_URL` (any OpenAI-compatible `/v1/chat/completions` endpoint) and, only if the endpoint needs one, `SANDBOX_AI_API_KEY`.
- A local runtime (Ollama, llama.cpp) needs no key: leave `SANDBOX_AI_API_KEY` empty. See [docs/LOCAL_AI.md](docs/LOCAL_AI.md) for measured latency and the smallest model that actually passes the lesson contract.
- With no base URL the UI shows a "not configured" state and Run/Check still work. The backend never executes user code.
- Never break the optional path: tests must pass with `SANDBOX_AI_*` unset.

## Documentation rules

- Behaviour change → update `README.md` and the `Unreleased` section of `CHANGELOG.md`.
- Narrative change → the counts in `README.md`, `ARCHITECTURE.md`, and `NARRATIVE.md` must match the loader, not a previous draft. Measure:

```bash
cd backend && node -e "const l=require('./src/narrative-loader');const m=l.loadNarrativeGraph().metrics;console.log(m.chapterCount,m.choiceCount,m.terminals.length,m.longestPathNodes.length)"
```

- Historical and never-shipped design docs live in `archive/docs-v3.3/`; do not cite them as current behaviour. `archive/docs-v3.3/README.md` indexes them.
