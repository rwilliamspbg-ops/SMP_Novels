# Security

Last updated: 2026-12-05

## Status and the historical exposure

This repository was public. At an earlier commit it tracked `.env`, `.env.development`, `.env.production`, and `backend/.env.txt`. The current change removes those files from the Git index (they remain in the working tree only if you have not deleted them) and adds a placeholder-only `.env.example`.

Removing files from the index does **not** remove them from history. The historical objects remain reachable in the repo and in GitHub's cached views until a history rewrite and server-side purge. The security audit identified two non-placeholder 64-hex values in `.env.development` (`JWT_SECRET` and `API_KEY`) unchanged since 2026-06-03. A broader high-entropy sweep in the cleanup audit flagged additional historical values, but the per-file audit classified most as placeholders or references; treat every high-entropy historical value as potentially live until validated. If this repo was public and indexed, assume disclosure.

**Do this before considering the exposure closed:**

1. Rotate the confirmed `JWT_SECRET` and `API_KEY` at their issuing services; revoke the Slack webhook if it was real; rotate/test the historical Stripe keys; rotate OpenAI/Pinecone keys if they were real. If any value maps to the local Postgres role, change that role password.
2. Check provider audit logs for the exposure window (the values appeared in 2026-06-03/08 commits).
3. Delete/rotate the local `.env` files on developer machines; do not rely on the repository copy.
4. Only after rotation, if you require history cleanup, rewrite in a fresh mirror clone with `git filter-repo` and force-push all refs, then re-clone collaborators. Rotation is the control that actually reduces risk; rewriting only removes the copies. GitHub support/forks may retain old objects.
5. Re-run a fresh-clone secret scan. The CI now fails on high/critical production audit findings and on tracked secret-like files.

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

- `.env`, `.env.*` (except `.env.example`), `.env.txt`, key/credential files, and local database dumps are ignored by git. `.dockerignore` also excludes env files.
- `.env.example` is the only tracked env template and contains placeholders.
- `ci.yml` runs `npm audit --omit=dev --audit-level=high` and rejects tracked secret-like files. Add gitleaks or TruffleHog for full entropy scanning; the current check is a path/keyword guard, not a substitute.
- Any commit that adds a real `.env` or key is a stop-the-line incident: rotate first, then remove/rewrite.

## Incident response

1. Rotate/revoke the affected credential at the provider; revoke Slack webhooks; rotate DB roles and sessions (delete `sessions` rows or rebuild the database if a session secret is compromised; there is no JWT secret in the new path).
2. Preserve logs and provider audit evidence; determine scope and exposure window.
3. If credentials were committed, remove them from the index and working tree, then rewrite history only after rotation (fresh mirror clone, `git filter-repo`, force-push, re-clone, server-side purge if needed).
4. Notify affected users/providers per your obligations; document the timeline and remediation.
5. Add a regression check (CI secret scan, dependency audit) so the class of failure does not recur.
