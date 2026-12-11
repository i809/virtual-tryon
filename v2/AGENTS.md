# AGENTS.md — v2

Instructions for agents working inside `v2/`. The repository root `AGENTS.md`
describes the legacy app; this file describes the system being built.

Read `README.md` first, then `ARCHITECTURE.md`. Open `DECISIONS.md` before
changing behaviour — the decision may already be recorded, with reasons.

---

## Scope

- `v2/` is the authoritative specification for the new platform.
- All paths in this file and the v2 docs are relative to `v2/`, the project root
  for the new codebase (`DECISIONS.md` D31).
- The code that exists at the repository root (`frontend/`, `backend/`,
  `shopify-tryon/`, `workflows/`) is the **legacy** system. Do not extend it
  unless a task explicitly says so. `workflows/` (n8n) is out of the generation
  path in v2.
- `admin/` exists at the root. Ignore older documents that claim otherwise.

---

## Invariants — do not break

These are the rules the design exists to enforce. If a change conflicts with one,
stop and surface the conflict rather than editing around it.

1. A brand deployment cannot read another brand's data. No shared database, no
   shared bucket.
2. A compute request can only write under its own `t/{brand_id}/{job_id}/` prefix.
   Object keys are derived server-side, never from the request.
3. Only the control plane mutates job state. The GPU container calls back; it
   never writes state.
4. State moves forward only. Duplicate callbacks are no-ops recorded as events.
5. Quota is consumed once per job, in the same transaction that accepts the job,
   guarded by the idempotency key. Refunds are events.
6. A shopper cannot read another shopper's job within the same brand.
7. No image bytes, signed URLs, emails, or external customer ids in logs, metrics
   or traces.
8. Every job records the `workflow_version` and model ids it ran under.
9. Image failure blocks video. Video failure never hides an image.
10. Deletion removes objects, not just rows.

---

## Working rules

- **Trace before editing.** Read the whole path: request → job row → queue →
  compute → callback → response. The bug is usually one layer away from where it
  appears.
- **One owner per concern.** Job state transitions live in one module
  (`packages/job-state`). HTTP schemas live in `packages/contracts`. If a change
  needs validation or a transition, it uses those; it does not reimplement them.
- **No new dependency without a reason.** State it in the PR: what it replaces,
  its licence, why the standard library or an existing package is insufficient.
- **No new config for fixed values.** Thresholds and model pins belong in
  `pipeline_config` because they are tuned. Ports and paths do not.
- **Reuse the seam.** Two front-ends share `packages/tryon-client`; catalogue
  sources share `CatalogProvider`. Do not add a third variant of either.
- **Tests prove behaviour, not lines.** Decision logic `rules` tests are pure and
  must pass without a GPU. GPU paths are proven by the smoke fixture plus eval
  regression, not by mocking the model.

---

## Pipeline rules (implemented behaviour)

Before touching prompt construction, garment preparation, or plans, read
`PIPELINE.md` §4 and §5. In particular:

- Reference look replaces **all** visible garment categories. Never blend with the
  shopper's own clothes.
- A flat shirt or trousers alone returns `409 needs_companion`; a dress does not.
- Garments are conditioned in isolation (masked crop, neutral background), never
  as a full product photo with a model in it.
- Multi-garment passes run bottoms → top → outer, with garment QA between passes.
- Prompts are assembled from validated structured fields. Raw shopper or product
  text is never interpolated.

---

## Model and licence rules

- `packages/contracts/models.json` is the source of truth for model ids, licences
  and territory restrictions. Adding a model means adding an entry there.
- The licence check runs in CI and must fail the build when an entry is missing a
  licence or source URL, or when a territory-restricted model is enabled for an
  ineligible brand.
- Currently safe for commercial use: Qwen-Image-Edit-2511, FoxBaze try-on LoRA,
  Wan 2.2, Wan Animate 2, FASHN VTON v1.5.
- Restricted: HunyuanVideo 1.5 (not EU/UK/KR), LTX-2.5 (≥ $10M revenue), MiniMax
  H3 (excluded EU/UK/KR/USA, ≥ $20M authorisation, UI attribution).
- Face QA: ArcFace embeddings are used in **development only**; the common
  InsightFace pretrained weights are non-commercial. Production must run an
  open-licence (commercial-use) face-embedding model behind the same interface,
  with a recalibrated threshold. Recorded in `DECISIONS.md` D20.

---

## Commands (target layout)

```bash
npm install
docker compose up -d postgres mongo
npm run dev                     # api + storefront
npm run test:rules              # CPU-only decision tests, must be fast
TEST_DATABASE_URL=postgres://… npm test   # includes the Postgres-backed API tests
npm run lint
npm run migrate                 # idempotent, release step
npm run eval:image -- --against baseline.json
modal run services/gpu/smoke.py --fixture evals/fixtures/pair-001
# GPU service CPU-only checks
cd services/gpu && python3 -m unittest discover -s . -p 'test_*.py'
cd services/gpu && python3 graphs/validate_graphs.py
```

If a command in this file does not exist yet, it is because the phase that
introduces it has not started. Do not add a stub script that silently succeeds.

---

## Code conventions

- ES modules, JavaScript, no TypeScript (matches the existing repo). Types are
  zod schemas plus JSDoc where it clarifies a contract.
- `const` by default; `let` when reassigned; never `var`.
- `async/await`; no unhandled promises. Every `fetch` has a timeout and a retry
  policy stated at the call site.
- Errors are values with a code (`{ error: 'needs_companion', … }`), not bare
  strings.
- SQL is parameterised. No string interpolation into queries.
- Every route handler validates its body with a schema from `packages/contracts`
  before it reads a field.
- Logging goes through the shared logger; `console.log` is not acceptable in
  application code.

---

## Definition of done for a change

- Behaviour is covered by a test that fails before the change and passes after,
  or by an eval case when the change affects model output.
- Invariants above still hold; if one needed to change, `DECISIONS.md` has a new
  entry.
- New model or threshold: eval run recorded, baseline updated deliberately.
- No secret, signed URL, or image data in the diff or the logs.
- `README.md` / relevant doc updated if a contract, an endpoint or a limit
  changed.

---

## Report when done

State what changed, how it was verified (command and result), and any unresolved
risk. If a licence, privacy, or isolation question is unresolved, say so plainly
instead of choosing silently.
