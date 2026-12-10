# Demo guide — Cognoscent Echo

A 15-chapter, 25-choice interactive narrative with four endings, a browser-based systems sandbox, and a 40-entry manuscript/PDF companion. One command starts the demo:

```bash
cp .env.example .env      # set DB_PASSWORD to a generated value
docker compose up --build # http://localhost:3001
```

## 3-minute run

| Time | Beat | What to say / do |
|---|---|---|
| 0:00 | Landing | “You are a protocol engineer inside the Aegis Core. The story is 20 chapters; the sandbox lets you poke at the systems it is about.” Point to **Start Demo** and **What is this?** |
| 0:30 | First run | Register a short username and password (or use the seeded demo account). The tour is skippable; the chapter map shows the path. |
| 1:00 | Chapter 1 sandbox | Walk the FramePool lesson: read the Go reference, edit the JavaScript starter, **Run**, then **Check**. Show one failing check, fix it, and show it pass. This is the “it is not a placeholder” moment. |
| 1:45 | Story | Choose **Examine the terminal** → chapter 3, then **Trace the leak to the null-sink** → chapter 7. Continue through the Mirror Layer and the quorum branch toward chapter 12, then **Ask the Echo for the next frame** → 13 and choose either the quorum path (14) or the witness path (15). |
| 2:30 | Governance | If you reach chapter 2, show the vote panel and explain that the vote is a per-user narrative device, not a global consensus engine. |
| 2:45 | Terminal / manuscript | Let the reader reach a terminal (4, 5, 14, or 15) and show **Run complete**. Open the manuscript view and the PDF to show the companion novel. |
| 3:00 | Sandbox tab | Show the chapter-linked lessons (null-sink triage, frozen quorum, evidence ledger, pattern check, frame sequence, quorum reconciliation, ring drain) and the free labs (bounded frame pools, quorum threshold, descriptor rings, ring buffer, blank). |

## Presenter account

Seed a demo reader against a throwaway database:

```bash
DEMO_MODE=1 DEMO_PASSWORD="$(openssl rand -hex 18)" npm run seed:demo
```

The script is idempotent and prints the login. It refuses to run in production unless `ALLOW_DEMO_SEED=true` is set explicitly. Use a local/throwaway database only; the demo account is not a production identity.

If you do not want to seed, register any account in the browser; the story and sandbox do not depend on the demo user.

## Fallbacks

- **AI assist is optional.** With no `SANDBOX_AI_*` configured, Run/Check still work and the UI shows a clear “not configured” state for Elias. Do not present the tutor as required.
- **Slow first boot:** the schema is created on first start; wait for `/health` to return OK before presenting. `docker compose logs -f backend` shows progress.
- **Port already in use:** change `PORT` in `.env` and open the new port; the Compose file maps it.
- **A chapter feels stuck:** use the chapter map / **Restart run**; the story is deterministic and all paths are reachable.
- **Sandbox editor is cramped on a phone:** rotate to landscape or use the blank lab; the console wraps and targets are touch-sized at 320px.
- **PDF does not open in the browser:** download it from `/novel.pdf` or open the file in a local PDF reader.

## What to say if asked “is this production?”**

No. It is a polished demo: one service, Postgres, opaque sessions, scrypt passwords, rate limits, and a client-side sandbox. It intentionally does not run server-side code, implement real BFT consensus, or generate story text with a model. See [DEMO_SCOPE.md](DEMO_SCOPE.md) and `SECURITY.md`.