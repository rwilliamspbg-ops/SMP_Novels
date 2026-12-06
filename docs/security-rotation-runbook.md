# Secret rotation and history rewrite runbook

Generated from the read-only gitleaks history scan. This document intentionally contains no secret values.

## Current inventory (redacted)

- Findings: 20
- Commits scanned: 85

| # | Rule | File | Line | Commit | Date |
|---:|---|---|---|---:|---|
| 1 | generic-api-key | .env.development | 13 | `c363a0a1faa7` | 2026-07-06 |
| 2 | generic-api-key | .env.development | 14 | `c363a0a1faa7` | 2026-07-06 |
| 3 | curl-auth-header | 90_PERCENT_ACHIEVEMENT_REPORT.md | 228 | `c363a0a1faa7` | 2026-07-06 |
| 4 | curl-auth-header | READYNESS_90_PERCENT_SUMMARY.md | 108 | `c363a0a1faa7` | 2026-07-06 |
| 5 | curl-auth-header | VERIFICATION_CHECKLIST.md | 31 | `c363a0a1faa7` | 2026-07-06 |
| 6 | curl-auth-header | VERIFICATION_CHECKLIST.md | 45 | `c363a0a1faa7` | 2026-07-06 |
| 7 | curl-auth-header | VERIFICATION_CHECKLIST.md | 73 | `c363a0a1faa7` | 2026-07-06 |
| 8 | curl-auth-header | VERIFICATION_CHECKLIST.md | 94 | `c363a0a1faa7` | 2026-07-06 |
| 9 | generic-api-key | .env.development | 13 | `bb787b34af92` | 2026-06-03 |
| 10 | generic-api-key | .env.development | 14 | `bb787b34af92` | 2026-06-03 |
| 11 | curl-auth-header | READYNESS_90_PERCENT_SUMMARY.md | 108 | `2f7c0e0310ed` | 2026-05-18 |
| 12 | curl-auth-header | 90_PERCENT_ACHIEVEMENT_REPORT.md | 228 | `2f7c0e0310ed` | 2026-05-18 |
| 13 | curl-auth-header | VERIFICATION_CHECKLIST.md | 31 | `2f7c0e0310ed` | 2026-05-18 |
| 14 | curl-auth-header | VERIFICATION_CHECKLIST.md | 45 | `2f7c0e0310ed` | 2026-05-18 |
| 15 | curl-auth-header | VERIFICATION_CHECKLIST.md | 73 | `2f7c0e0310ed` | 2026-05-18 |
| 16 | curl-auth-header | VERIFICATION_CHECKLIST.md | 94 | `2f7c0e0310ed` | 2026-05-18 |
| 17 | generic-api-key | backend/tests/integration.test.js | 16 | `2f7c0e0310ed` | 2026-05-18 |
| 18 | generic-api-key | backend/tests/integration.test.js | 146 | `2f7c0e0310ed` | 2026-05-18 |
| 19 | curl-auth-header | README.md | 257 | `c1c242e478f4` | 2026-05-15 |
| 20 | generic-api-key | README.md | 240 | `c1c242e478f4` | 2026-05-15 |

Rules seen: `generic-api-key` and `curl-auth-header`.

## Rotation order

1. Freeze new pushes to the affected branches until the inventory is closed, if the exposed values are still live.
2. For each finding, identify the owning service/provider from the file context. Do not print the value in issue trackers, chat, or PR descriptions.
3. Rotate or revoke at the provider: database password, API key, token/session credential, or deploy secret. Prefer revoke-then-issue so old credentials stop working immediately.
4. Update local `.env` files, CI secrets, deployed environment variables, and any cached secrets. Verify the old value is rejected.
5. Invalidate active sessions/tokens where the credential is a bearer/JWT/session token; if a password hash or credential is exposed, force a password reset for affected accounts.
6. Re-run the working-tree scan and a fresh-clone scan; confirm no findings remain in the checked-out tree.

## History rewrite decision

Do not rewrite history before rotation/revocation. Rewriting only removes the value from the repo; it does not deactivate a live credential.

If the repository, forks, deployed Pages copies, CI caches, or backup archives still contain the values, coordinate a rewrite:

1. Prefer `git filter-repo` or BFG over a full clone rewrite. Remove or replace the exact path/value, not a broad regex.
2. Rewrite all branches and tags; force-push; notify collaborators to re-clone rather than pull.
3. Re-run the same history scan against a fresh clone and confirm zero findings.
4. Check GitHub forks, Pages/deployed artifacts, GitHub Actions caches, and any external backups; coordinate with those owners.
5. Update `SECURITY.md`/ROADMAP with the rotation/rewrite status and the date; record that the old credentials were revoked, not just deleted.

## Verification gate

- `npm run scan:secrets` clean on the working tree.
- Fresh-clone gitleaks history scan clean (or a documented exception for non-live historical values).
- Rotation/revocation verified at each provider.
- CI and backend tests green after the change.

## Open decision

Live rotation and any history rewrite require explicit approval because they affect deployments, forks, and users. This runbook is prepared for that decision; no credentials were rotated and no history was rewritten.
