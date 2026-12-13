## Summary

<!-- One or two sentences: what this PR does and why. Link the issue or the follow-up PR it builds on. -->

## What changed

<!-- Bullet the files/areas touched and the behaviour change in each. Keep it factual; no marketing. -->

-

## Verification (local)

<!-- Exact commands and their real results. Do not paste expected output you did not run. -->

| Check | Result |
| --- | --- |
| `cd backend && npm test` | |
| `bash scripts/run-e2e.sh` | |
| `npm run test:secrets` | |

## Not verified

<!-- What you could not run (no database, no credentials, no browser) and what that means. -->

-

## Notes

<!-- Reviewer context: design trade-offs, follow-ups, rollout/compose changes, doc or changelog updates. -->

-

## Checklist

- [ ] CI is green (not just local runs).
- [ ] The commands above are the exact ones I ran, and they exist in `package.json`, the `Makefile`, or `scripts/`.
- [ ] `README.md` and the `CHANGELOG.md` `Unreleased` section are updated if behaviour changed.
- [ ] Narrative counts (chapters, choices, terminals) still match the loader if the graph changed.
- [ ] No `.env`, `.env.test`, keys, tokens, or credentials are included; `.env.example` holds placeholders only.
- [ ] No unrelated reformatting or dependency churn.
