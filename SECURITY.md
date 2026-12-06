# Security

Last updated: 2026-12-05

## Status and the historical exposure

This repository was public. At an earlier commit it tracked `.env`, `.env.development`, `.env.production`, and `backend/.env.txt`. The current change removes those files from the Git index (they remain in the working tree only if you have not deleted them) and adds a placeholder-only `.env.example`.

Removing files from the index does **not** remove them from history. The historical objects remain reachable in the repo and in GitHub's cached views until a history rewrite and server-side purge. The security audit identified two non-placeholder 64-hex values in `.env.development` (`JWT_SECRET` and `API_KEY`) unchanged since 2026-06-03. A broader high-entropy sweep in the cleanup audit flagged additional historical values, but the per-file audit classified most as placeholders or references; treat every high-entropy historical value as potentially live until validated. If this repo was public and indexed, assume disclosure.

### Audit detail (2026-12-05)

- `archive/docs-v3.3/DOCKER_LAUNCH_AND_LOGIN_FIX.md:16-17` contained the same two 64-hex values as `.env.development:13-14`. The file was tracked and is redacted by this change; the historical commit still contains the values, and any fork/cache may retain them.
- The main working tree's `.env.development` was found to contain both values; that working-tree copy is now absent (checked 2026-12-05) (untracked/ignored). Removing them from the index was not rotation: every developer/machine copy must be deleted and the values rotated.
- `backend/.env.txt:13,16,5,6,9` (removed in 819695c) contained a 39-character `DB_PASSWORD`, a 57-character `JWT_SECRET` that is a shell-expansion default (not a literal), and 15/10/15-character `OPENAI_API_KEY`, `PINECONE_API_KEY`, and `STRIPE_SECRET_KEY` values. The short provider values are too short to be live keys; treat them as placeholders, but verify.
- Old `.env` (removed in 819695c) contained a 53-character `JWT_SECRET`, a 34-character `DB_PASSWORD`, and `DATABASE_URL`/`MONGODB_URI`/`REDIS_URL` values. These are historical; validate whether any deployment used them.
- Old `.env.production` (removed in 819695c) used shell-expansion defaults (`${...:-...}`) for `JWT_SECRET`, `API_KEY`, `DB_PASSWORD`, and `POSTGRES_PASSWORD`; those are template defaults, not committed literals. Confirm no deployment resolved them to a real value.
- `archive/docs-v3.3/DOCKER_SETUP_SUMMARY.md:178` contained a weak hardcoded 24-character `JWT_SECRET`; it is redacted by this change. Rotate if it was ever used.

**Do this before considering the exposure closed:**

1. Rotate the confirmed 64-hex `JWT_SECRET` and `API_KEY` (the same values are in the working-tree `.env.development` and were in the archived doc); revoke the Slack webhook if it was real; check/test the historical Stripe keys; rotate OpenAI/Pinecone keys only if they were real. If any value maps to the local Postgres role, change that role password. See the checklist below for order and verification.
2. Check provider audit logs for the exposure window (the values appeared in 2026-06-03/08 commits).
3. Delete/rotate the local `.env` files on developer machines; do not rely on the repository copy.
4. Only after rotation, if you require history cleanup, rewrite in a fresh mirror clone with `git filter-repo` and force-push all refs, then re-clone collaborators. Rotation is the control that actually reduces risk; rewriting only removes the copies. GitHub support/forks may retain old objects.
5. Re-run a fresh-clone scan with `npm run scan:secrets` and `npm run test:secrets`. Wire the scanner into CI as a required job (CI-agent follow-up); the current `ci.yml` still runs only `npm audit` and the tracked-file guard, so this change does not by itself make the scan a merge gate.

The new application has no JWT and no hardcoded signing secret. The old JWT fallback and dead auth modules were removed. This project's current auth uses opaque session cookies.

## Authentication and sessions

- Passwords: Node `crypto.scrypt` with a per-password salt, stored as `scrypt:salt:hex`. Comparison is timing-safe; unknown usernames run a dummy scrypt verification.
- Sessions: 32 random bytes (base64url) per login; only the SHA-256 hash is stored in `sessions`. The cookie is `ce_session`, httpOnly, SameSite=Strict, Secure when `NODE_ENV=production`, 7-day expiry, and deleted on logout. There is no refresh token and no "remember me" separate from the 7-day session.
- Identity: every user-scoped route takes the user from the verified session, never from a request body/query. `/progress`, `/choice`, `/metrics`, `/governance/*`, and `/auth/me` require a session.
- Admin: `/admin/chapters` requires a session and `role === 'admin'`; anonymous is 401, a normal user is 403. There is no public admin signup. Create an admin with `createUser({ username, password, role: 'admin' })` from the database module or an equivalent SQL insert, then log in.
- The app has no email verification, password reset, MFA, or account deletion in this version.

## Transport, CORS, and limits

- Helmet headers; CORS uses an explicit `CORS_ORIGINS` allowlist (no reflection) with credentials; the app is same-origin in the default Docker setup.
- Body limit: 10 KB. Global rate limit: 100 requests/minute. `/auth/register` and `/auth/login`: 5 requests/minute each. The limiter is in-process; multiple replicas need a shared store.
- Behind a reverse proxy, set `TRUST_PROXY=true` so client IPs are correct; do not enable it blindly on a directly exposed instance.
- SQL is parameterized in the runtime path. There is no string-concatenated query.

## Known limitations / threat notes

- No CSRF token. The current browser flow relies on `SameSite=Strict`, JSON content types, and the CORS allowlist. If you add other clients, form posts, or a different cookie policy, add a CSRF token or a strict custom-header requirement.
- No login lockout beyond the per-route limiter; distributed credential stuffing needs a shared limiter/proof-of-work or provider protection.
- No email verification/password reset/MFA.
- No audit of admin reads; `narrative_events` records reader choices/votes, not every admin GET.
- The governance vote is per-user and does not reach consensus or choose an ending.
- No WASM/Go execution, AI generation, or Monaco editor; those claims were removed rather than left as false security/product features.
- The app is a prototype. It is not a hosted multi-tenant SaaS; there is no billing, tenant isolation, or compliance program.

## Secret handling and CI

- `.env`, `.env.*` (except `.env.example`), `.env.txt`, key/credential files, and local database dumps are ignored by git. `.dockerignore` also excludes env files. Ignoring is not rotation: local copies must be deleted and the values rotated.
- `.env.example` is the only tracked env template and must remain placeholder-only. A non-placeholder secret-like value in a tracked doc is a finding, not an example.
- `npm run scan:secrets` runs a dependency-free scanner over tracked files for provider keys, high-entropy secret assignments, JWTs, private keys, and URLs with embedded credentials. It prints file/line/key/length only and exits 1 on findings. `npm run test:secrets` exercises it against clean, placeholder, positive, and 64-hex temp repos. It is a heuristic, not a substitute for gitleaks/TruffleHog, and it does not scan history. Wiring it as a required CI job is a follow-up; the current `ci.yml` still runs only `npm audit` and the tracked-file guard.
- Any commit that adds a real `.env` or key is a stop-the-line incident: rotate first, then remove/rewrite.

## Secret rotation checklist

This covers the 2026-06-03–2026-12-05 exposure. Rotation is the control that reduces risk; deleting files or rewriting history is not a substitute. Do not paste values into tickets, chats, or CI logs.

### 1. Confirm what is still live

Check each service/machine that used the old values. Locations and key types only:

| Credential | Historical location | Possible current use | Action |
|---|---|---|---|
| `JWT_SECRET` (64-hex) | `.env.development:13`; `archive/docs-v3.3/DOCKER_LAUNCH_AND_LOGIN_FIX.md:16` (redacted by this PR) | Legacy JWT signing/verification; any deployed copy of the old env | Confirm no current consumer; rotate/revoke; invalidate tokens signed with it |
| `API_KEY` (64-hex) | `.env.development:14`; same archive doc line 17 | Legacy API auth/routes | Confirm no current consumer; rotate/revoke |
| `DB_PASSWORD` | `.env.development` (15 chars); `backend/.env.txt:13` (39); old `.env` (34); `.env.production` (90-char expansion) | PostgreSQL roles/services | Change the role password, update every consumer (app, CI, backups), restart, verify the old password is rejected |
| `SLACK_WEBHOOK_URL` | old `.env.production:80` (49 chars) | Slack notifications | Revoke/recreate the webhook, update config |
| `STRIPE_SECRET_KEY` | old `.env` (`sk_test_`); `backend/.env.txt` (`sk_test_`) | Billing/test mode | Check the dashboard for live-mode keys; reissue if live; revoke test keys |
| `OPENAI_API_KEY`, `PINECONE_API_KEY` | `backend/.env.txt:5-6` (15/10 chars, likely placeholders) | AI/RAG features | Verify; rotate only if real |
| Weak `JWT_SECRET` (24 chars) | `archive/docs-v3.3/DOCKER_SETUP_SUMMARY.md:178` (redacted by this PR) | Legacy auth | Rotate if ever used |
| Legacy `.env`/`.env.production`/example values | commits bb787b3–819695c | Only if a deployment used them | Validate; rotate if real; otherwise document as historical |

Order (highest blast radius first, then dependents):

1. Slack webhook: revoke/recreate; no data dependency.
2. Stripe live keys, if any: reissue, update billing, verify test/live mode.
3. OpenAI/Pinecone keys, if real: rotate and update.
4. PostgreSQL role passwords: change the role password, update every consumer, restart, verify the old password fails. Do this before app secrets that connect with it.
5. Legacy `JWT_SECRET`/`API_KEY`: if any service still signs/verifies/accepts them, rotate; if none, revoke/destroy and document. Invalidate tokens issued with the old key.
6. Sessions: if the DB or session secret is compromised, delete `sessions` rows (or rebuild the DB). The current app uses opaque sessions, not JWT, so there is no current JWT signing secret to rotate.

### 2. Verification

- Provider dashboards: old key/webhook revoked/deleted; new credential works; audit log shows no use of the old credential after the rotation time.
- Database: old-password connection fails, new-password connection succeeds; `/health`, login, `/auth/me`, and one authenticated read/write work with the new credentials.
- Fresh clone: `npm run scan:secrets` is clean and `npm run test:secrets` passes. Verify by key type/length, not by printing values.
- History: only after all rotations are verified, decide separately whether to rewrite. Use a fresh mirror clone, `git filter-repo`, force-push all refs, re-clone collaborators, and contact GitHub Support if cached views/forks matter. Forks and caches may retain objects; rotation is the real control.

### 3. Placeholder rule

`.env.example` must contain only placeholders (`CHANGE_ME_...`, `your_...`, `<...>`). The scanner fails on non-placeholder secret-like values in tracked files, including docs. Wire `npm run scan:secrets` as a required CI job (CI-agent follow-up); do not add allowlists for real-looking provider keys. A pre-commit hook is optional; CI is the gate.

## Incident response

1. Rotate/revoke the affected credential at the provider; revoke Slack webhooks; rotate DB roles and sessions (delete `sessions` rows or rebuild the database if a session secret is compromised; there is no JWT secret in the new path).
2. Preserve logs and provider audit evidence; determine scope and exposure window.
3. If credentials were committed, remove them from the index and working tree, then rewrite history only after rotation (fresh mirror clone, `git filter-repo`, force-push, re-clone, server-side purge if needed).
4. Notify affected users/providers per your obligations; document the timeline and remediation.
5. Add a regression check (CI secret scan, dependency audit) so the class of failure does not recur.
