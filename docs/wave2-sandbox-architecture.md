# Wave 2: Code Sandbox Architecture and Decision

> **Status update (2026-12-06):** Phase 1 shipped a browser-only JavaScript sandbox (Web Worker) for the FramePool lesson and the top-level Sandbox tab. It does not execute Go or server-side code. This document remains the historical decision record for why a general remote/WASM sandbox was not built; the shipped architecture, security model, tests, and Phase 2 backlog are in [sandbox-phase1.md](sandbox-phase1.md).

**Status:** decision record + architecture proposal (no prototype built)
**Date:** 2026-12-05
**Branch:** `wave2/sandbox-architecture`
**Base:** `origin/main` (`d09e782`)
**Scope:** whether the demo needs a real code-execution sandbox, and what a future isolated implementation would require

## 1. Decision

**Do not build a real code sandbox for this product now. Keep chapter 1's Go snippet display-only.**

The current product has no untrusted-code input surface:

- Chapter 1 renders a fixed Go snippet and a **Copy code** button. The client writes the source with `textContent` and never compiles or executes it (`frontend/src/app.js:390-418`).
- The snippet is data from `backend/src/narrativeData.js:9-21`; there is no editor, textarea, or code-submission field in the live reader.
- The backend has no execution route. Its routes are auth, chapter/progress/choice, governance, manuscript, training (a deterministic n-gram model), restart, and admin (`backend/src/server_fastify.js:112-252`).
- `frontend/src/main.js` contains an unused Monaco editor path and a button labelled "Validate Code", but `index.html` loads only `app.js` (`frontend/index.html:111`). That legacy file is not part of the shipped reader and its validation is a fake UI confirmation, not execution.
- The product's own roadmap makes a sandbox conditional: "Real code sandbox **(if the code playground is a product requirement)**" (ROADMAP.md, next items). The README lists "WASM/Go execution or a code playground" under **Not implemented**.

A sandbox here would add a large attack surface, a compute cost, an operational burden, and a liability question for a demo that currently has no user code to run. The snippet's purpose is illustrative: the reader reads about a zero-copy frame pool and can copy it. That value does not require execution.

**Recommended product change (small, separate):** label the snippet explicitly as illustrative and display-only, e.g. "Illustrative snippet — display only. Not compiled or run." This prevents a reader from assuming the copy button produces runnable code. It is a copy/UX change, not a sandbox.

**Revisit only if** a code-editing or code-running exercise becomes a core product requirement (for example, an interactive lab where the reader edits and runs a program). Even then, execution must leave the web origin and use the isolated executor design in §7. It must not be implemented in the browser as a claimed security boundary.

## 2. Current execution surface and evidence

| Observation | Evidence | Implication |
|---|---|---|
| Chapter 1 is the only `code_snippet` | `backend/src/narrativeData.js:9-21`; `backend/src/content/AUDIT.md:37-45` | One illustrative element, not a playground. |
| The reader only displays and copies | `frontend/src/app.js:390-418` (`textContent`, click handler for `navigator.clipboard.writeText`) | No compiler, no eval, no user code path. |
| No editor or code input in the live reader | `frontend/index.html` loads only `app.js`; `app.js` has no editor/console input | Nothing untrusted is accepted today. |
| `main.js` is legacy and unreferenced | `frontend/index.html:111` loads `app.js`; `git grep main.js` only finds verify scripts | Do not treat Monaco/Monaco "Validate" as a feature. |
| No execution route in the API | `backend/src/server_fastify.js:112-252` | The server also cannot run submitted code today. |
| Training is not code execution | `backend/src/training.js` (n-gram model) | Training/generate is text generation, not user-program execution. |
| Roadmap is conditional | `ROADMAP.md`, "Next, in priority order", item 1 | The product has not committed to a playground. |

The archive's old "WASM sandbox ready" claims (`archive/docs-v3.3/*`) describe a previous design or marketing state. They are not evidence of a current execution path and should not be used to justify a rebuild.

## 3. What a real sandbox would have to protect

If the product later accepts untrusted source code, the trust boundary changes from "narrative content" to "code chosen by an authenticated user". The sandbox must treat that code as malicious by default, not as a formatting problem.

### 3.1 Assets

- Reader accounts, sessions, and progress; the `admin` role.
- Manuscript text and the PDF (IP and internal content).
- Web-origin integrity: cookies, other origin data, browser storage, and the user's trust in the page.
- The API host, database, executor host, container/VM host, and build pipeline.
- Secrets and credentials held by the API, CI, or deployment (the executor must receive none).
- Availability: the demo and any real product must not be taken down by one reader's program.
- Audit logs: they are evidence; tampering or silent loss defeats the security model.
- User-provided code itself: it may be sensitive; do not log it by default.

### 3.2 Trust boundaries

1. **Browser** — untrusted user, browser extensions, and any third-party script. The browser is not a security sandbox for arbitrary code; the OS/browser process is the boundary, and the same-origin page can be compromised by XSS.
2. **Web origin / API** — trusted application code, but reachable by authenticated users and vulnerable to its own bugs (XSS, SSRF, injection, authz).
3. **Executor** — must assume its input is hostile and must not share credentials, a database write path, a shell, or a filesystem with the API.
4. **Host / kernel** — the strongest practical boundary is a separate kernel (microVM) or a heavily mediated kernel (gVisor), not a normal container alone.
5. **Network** — the sandbox must have no route to the internet, cloud metadata, internal services, or the API's database.

### 3.3 Threat scenarios

| ID | Threat | Example (illustrative) | Primary control |
|---|---|---|---|
| T1 | Resource exhaustion | CPU spin, memory bomb, fork bomb, output flood, thousands of processes | CPU/memory/PID/output caps, wall-clock kill, cgroup v2, per-user and global quotas, concurrency limits |
| T2 | Network exfiltration or scanning | Program tries HTTP to an attacker, DNS, or cloud metadata (`169.254.169.254`) | No network namespace route; no DNS; default-deny egress; no metadata route; audit denials |
| T3 | Secret/data access | Program reads `/proc/self/environ`, mounted tokens, database files, other users' state | No secrets in the executor; read-only rootfs; no mounts; no DB credentials; per-job ephemeral state |
| T4 | Container/host escape | Kernel exploit, privileged container, mounted Docker socket, device access, cgroup release-agent abuse | MicroVM or gVisor; no privileged mode; no Docker socket; drop all capabilities; no devices; patched kernel; minimal image |
| T5 | Persistence/lateral movement | Write a cron job, overwrite a binary, plant a file for the next run, reach the API or DB | Fresh immutable environment per run; no shared volumes; no host paths; no outbound API; short job lifetime |
| T6 | XSS / DOM abuse in the reader | Code text is rendered as HTML, or a "run" button is reached by script injection | Always `textContent`, never `innerHTML` for code; strict CSP; no third-party CDN without SRI/self-host; treat all narrative and code data as untrusted |
| T7 | Supply chain | Tampered base image, floating tag, Monaco/CDN compromise, malicious dependency | Pin and sign images by digest; build in CI; scan; self-host or SRI scripts; dependency review |
| T8 | Abuse of a public playground | Cryptomining, password cracking, malware staging, scanning from the demo's IP | Auth and per-user quotas; rate limits; no egress; usage monitoring; abuse response; clear acceptable-use terms |
| T9 | Information leak through errors | Stack traces, environment, paths, other tenants' data, full output | Generic client errors; structured server logs with redaction; output caps; no debug mode in production |
| T10 | Repudiation/integrity | A run cannot be attributed, or an auditor cannot verify it | Signed job IDs, append-only audit records, immutable images, retention policy |

Residual risks after the design above: a novel kernel/hypervisor exploit; a compromised API or build pipeline; browser compromise; insider misuse; cost exhaustion; and legal/abuse consequences if the service is publicly reachable. None is eliminated by adding a container alone.

### 3.4 Why the web origin is not an option

Running untrusted code in the browser (even in a Web Worker or a WASM instance) does not provide a security boundary against the same-origin page or against a malicious user who can also run script. A Worker shares the page's origin and can be reached by script; WASM memory safety prevents some memory corruption, not malicious logic, API access, resource exhaustion, or exfiltration through the page's network stack. A browser is a good place to *display* code and *copy* text; it is not a place to *execute* untrusted code safely. The same applies to "validation" heuristics: they are not a sandbox.

## 4. Isolation options compared

| Option | Isolation strength | Fit for untrusted user code | Language fit | Startup / overhead | Network control | Verdict |
|---|---|---|---|---|---|---|
| **Display-only** (current) | None needed: no execution | Not applicable | Any language as text | None | Not applicable | **Recommended now** |
| Browser Web Worker / WASM | Weak for this threat model: same origin, page script can interfere; WASM is memory-safe but not a security boundary | Only for trusted/constrained demos, never as "the sandbox" for untrusted code | Any language compiled to WASM; Go possible but heavy | Low | Inherits page network policy; WASM imports must be constrained | Reject for untrusted code |
| **Container** (Linux namespaces + cgroups v2 + seccomp + LSM) | Moderate; shares host kernel. Good for controlled or low-risk workloads; escape risk is the kernel | Acceptable for single-tenant/low-risk with hardening; not the strongest for hostile multi-tenant code | Most languages, including Go | Low–moderate | Easy with network namespace; default-deny possible | Acceptable only with gVisor or equivalent for stronger isolation |
| **MicroVM** (Firecracker, Cloud Hypervisor, Kata) | Strong: separate kernel per microVM; small attack surface | Preferred for untrusted, multi-tenant code | Most languages; boot image per language or shared rootfs | Moderate (tens to low hundreds of ms for a minimal microVM, depending on image/pooling) | Needs explicit design (usually no network, or vsock-only to a host agent) | **Preferred if execution is required** |
| **gVisor** (user-space kernel) | Strong-ish; intercepts syscalls, reduces kernel exposure | Good for containers with hostile code; not a VM | Most languages via runsc | Moderate | Depends on runtime/network config | Strong alternative to a bare container; combine with cgroups/seccomp |
| **WASI runtime outside the browser** (Wasmtime/WAMR) | Depends on host process isolation; capability-based for FS/network | Good for portable code and fine-grained capabilities; still needs process/container/VM isolation | Languages with WASI targets (Go possible) | Low–moderate | Explicit capabilities; can deny all | Useful component, not a complete trust boundary by itself |
| Managed cloud sandbox | Varies by provider; contractually and technically isolated | Evaluate; require no-network, limits, no metadata, audit | Provider-dependent | Provider-dependent | Provider policy | Use only after verifying the controls; do not assume "sandbox" means isolated |

Decision rule:

- **No user code input:** display-only. Building any executor is premature.
- **Trusted, controlled users and a single low-risk workload:** a hardened container can be acceptable.
- **Untrusted, multi-tenant, or internet-facing users:** use a microVM (or a provider that guarantees equivalent isolation), not a bare container.
- **WASM:** use it as a portability/performance layer, not as the isolation boundary. If the language is compiled to WASM, still run it in a separate process/VM with no network and resource limits.

## 5. Resource limits (design defaults)

These are starting points for a Go/illustrative-code demo, not universal limits. They must be calibrated by load tests and abuse monitoring.

| Resource | Suggested default | Enforcement |
|---|---:|---|
| CPU | 1 vCPU (or 0.5 for low value), 2 s CPU time | cgroup `cpu.max`; supervisor kill at wall-clock deadline |
| Wall clock | 5 s hard cap; 10 s absolute | External timer kills the whole cgroup/process group |
| Memory | 256 MiB; swap disabled | cgroup v2 `memory.max`, `memory.swap.max=0`; OOM kill |
| PIDs / processes | 64 | cgroup `pids.max` |
| Source input | 32 KiB | Request/body and pre-parse size check |
| Output (stdout+stderr) | 64 KiB total, then truncate and fail | Pipe with byte counter; close and kill |
| Scratch disk | 8 MiB tmpfs | Read-only rootfs; tmpfs size limit |
| Files / inodes | 100 files / 1,024 inodes | tmpfs/quotas; job cleanup |
| Concurrent jobs | 2 per user, 8 global | API/queue admission control |
| Rate | 10 starts/min/user, 60/min global, burst 3 | Token bucket per user and global |
| Lifetime | Job expires after 15 min even if idle | Queue/reaper |
| Environment | No secrets; minimal allowlist; random job ID | Executor template; scrub env |
| Network | None | Separate network namespace; default-deny; no DNS |

Additional rules: run as a non-root UID; no capabilities; no privileged mode; no host mounts; read-only rootfs; `no-new-privileges`; seccomp profile; AppArmor/SELinux label; disable ptrace; do not mount `/dev` beyond minimal device nodes; do not expose a shell or Docker API; kill the entire process group/cgroup, not just the direct child; enforce limits at the cgroup layer, not only in the language runtime (a runtime can be subverted or exited).

## 6. Network policy and persistence

### Network policy

- **Default deny all egress and ingress** for the sandbox. No route to the internet, no DNS, no API, no database, no metadata service.
- Use a dedicated network namespace with only loopback (if the runtime needs internal IPC). Do not attach the sandbox to a shared bridge or the host network.
- Deny link-local (`169.254.0.0/16`), private/ULA ranges if any route exists, and IPv6 unless explicitly required (and then apply the same policy).
- If a proxy is absolutely required, put it outside the sandbox, authenticate the job, and allowlist destinations; do not let the sandbox choose DNS or the proxy URL. For untrusted code, the better default is no network at all.
- Log denials (destination class, not full payloads) and alert on repeated attempts. Do not log command lines or code that could contain secrets.
- The executor host should have no outbound route to production data stores; the API should not expose the executor directly to the internet.

### Persistence

- **No persistent execution state.** Each run gets a fresh, immutable environment from a pinned image; the environment is destroyed after the job. No shared `/tmp`, no volumes, no host paths, no reusing a container across users.
- The executor stores no source code by default. If product requires saved drafts, treat that as a separate feature: server-side storage, encryption at rest, explicit retention, user-scoped access, and no automatic execution of stored code without a new trust decision.
- Problem assets (snippets, tests, expected outputs) are server-owned and read-only. User code is input, never an image layer or startup script.
- Audit records: job ID, timestamp, user/tenant ID (or pseudonymous ID), language, input/output sizes, duration, exit signal, outcome, policy version, and denial reasons. Do not store full code or full output by default; if stored for abuse review, encrypt and apply a short TTL.
- The database should not be writable by the executor. If results must be persisted, the executor calls a narrow, audited API with a signed job token; it cannot choose the table or credentials.
- Backups and DR exclude ephemeral execution state; audit logs have their own retention and integrity controls.

## 7. Minimal prototype plan (only if the product requirement is confirmed)

The prototype should answer one question: **can we run this narrow workload safely and affordably without exposing the web origin or production data?** It is not a product release.

### Phase 0 — Requirement and risk acceptance (no code)

- Confirm the user story: who edits what, which language, what they see on success/failure, and why display-only is insufficient.
- Define input model: one source file, no uploads, no imports, no network, no persistence; fixed runtime/version.
- Write a short threat acceptance record: residual risks, data handling, cost per run, abuse policy, and who owns incident response.
- **Exit:** product owner accepts the residual risk and the cost model. If not, stop.

### Phase 2 — Isolated spike (no public exposure)

- Choose the strongest practical boundary for the expected threat model: microVM for untrusted multi-tenant; hardened container only if the threat is low and gVisor is not available.
- Build a pinned image with the language runtime only; non-root; read-only rootfs; no secrets; no network; cgroup limits; seccomp/LSM; no shell.
- Run a handful of known-benign programs and measure startup, memory, CPU, and output behavior. Do not publish the endpoint or accept real user code yet.
- **Exit:** stable startup within the target, limits actually enforced, no egress.

### Phase 3 — Negative-test harness (the important part)

Run a hostile test suite and require every test to fail safely:

- CPU spin and memory bomb (above limit); verify kill and OOM behavior.
- Fork bomb and process-tree creation; verify `pids.max` and cgroup kill.
- Network attempts: TCP/UDP to the internet, DNS, `169.254.169.254`, private ranges, and the API/DB hostnames; verify denial and audit.
- Filesystem reads outside the job (`/etc/passwd`, environment, mounted secrets, other users' state) and writes outside scratch; verify read-only/ephemeral behavior.
- Output bomb and input-size abuse; verify truncation/failure and no worker exhaustion.
- Container-escape attempts: privileged flags, Docker socket, device access, `/proc` tricks, capabilities, kernel-facing probes where feasible.
- Crash/panic/OOM and repeated failures; verify the scheduler recovers and does not leak resources.
- Concurrent jobs and quota abuse; verify per-user and global limits.
- Supply-chain checks: image digest, non-root, no secrets, no shell, no network, resource caps in the running environment (not just the Dockerfile).

**Exit:** all negative tests fail safely; no test reaches a protected resource; resource caps hold under concurrency; results are reproducible.

### Phase 4 — Thin API prototype (internal only)

- Browser/API boundary: authentication, authorization, rate limits, quotas, input size, language allowlist, job token, idempotency.
- Executor boundary: fixed image and fixed argv (no shell, no user-controlled command), single-use job, output cap, timeout, audit.
- No direct browser-to-executor path; no API database credentials in the executor; no public internet exposure.
- **Exit:** internal users can run one exercise; abuse and escape tests still pass; cost per run measured.

### Phase 5 — Pilot and production gate

- Pilot with synthetic/internal traffic first; monitor latency, failures, denials, cost, and abuse.
- Production readiness: signing/verification of images, patching cadence, KVM/host hardening, monitoring/alerting, incident runbook, abuse process, cost alerts, backup/restore for audit data, and a clear off switch.
- Public launch only after the negative tests, abuse review, and cost model are accepted by security and product.
- **Exit:** documented operational runbook and an accepted risk register.

### Explicit non-goals for the prototype

- Executing code in the browser or claiming the browser is a sandbox.
- Docker-in-Docker or exposing the Docker socket to the app.
- Arbitrary language support, file uploads, URL imports, persistent notebooks, or AI-generated code that is then auto-run without a new review.
- Sharing the demo's database, sessions, or secrets with the executor.
- Running user code on the same host as production data stores.

## 8. Recommendation and next steps

1. **Keep the demo display-only.** Add the "illustrative, not compiled or run" disclosure if the product wants clarity. Do not add an editor or execution button.
2. **Do not build the prototype now.** The current roadmap item is conditional, and there is no user code input to justify it. Building it would add attack surface and cost without a demonstrated user need.
3. **If a playground becomes a requirement**, start at Phase 0 and choose microVM/gVisor-class isolation for untrusted code; use the limits and network policy above as the baseline. Reuse the existing auth/rate-limit patterns but do not reuse the API's database credentials or network position in the executor.
4. **Clean up the misleading legacy path.** Remove or archive `frontend/src/main.js` (Monaco + fake "Validate Code") so it is not mistaken for a feature, and either remove `validationRules` from chapter 1 or document it as display-only metadata. These are separate, low-risk cleanup items.

**Implemented in this change:** this decision/architecture document only. **Recommended, not implemented:** the UI disclosure, legacy cleanup, and any executor build. **No untrusted code was executed; no container, VM, or WASM runtime was run; no prototype service was created.**

## Appendix A — Evidence map

| Claim | File / location |
|---|---|
| Chapter 1 is a `code_snippet` with Go source and validation metadata | `backend/src/narrativeData.js:9-21` |
| Reader renders source with `textContent` and adds a copy button | `frontend/src/app.js:390-418` |
| Live reader loads only `app.js` | `frontend/index.html:111` |
| Legacy Monaco path and fake validation are unreferenced | `frontend/src/main.js:128-196`; `index.html` has no `main.js` load |
| API has no execution route | `backend/src/server_fastify.js:112-252` |
| Product marks WASM/Go execution as not implemented | `README.md`, "Not implemented" |
| Sandbox is conditional on a playground requirement | `ROADMAP.md`, next item 1 |
| Content audit calls `validationRules` dead metadata | `backend/src/content/AUDIT.md:37-45` |

## Appendix B — Revisit triggers

Build the sandbox only when at least one of these becomes true and is accepted by product/security:

- A core exercise requires the reader to edit and run code, and display-only is explicitly rejected.
- A partner or accessibility/content requirement needs executable demonstrations that cannot be precomputed.
- The cost, abuse, and operational model are affordable at the expected scale, with a funded owner.
- The threat model shows the value of execution exceeds the residual risk of a hardened isolated executor.

Until then, the correct architecture is: static narrative, static illustrative code, copy-to-clipboard, and no execution path in the web origin.