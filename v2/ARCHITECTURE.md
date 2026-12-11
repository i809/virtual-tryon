# Architecture — Merfee VTON v2

Status: design of record. Supersedes the n8n / fal.ai pipeline described in
`../merfee_pipeline.md` and `../DEPLOYMENT_PLAN.md` (both now historical).

All paths in this document are relative to `v2/`, the project root for the v2
codebase (`DECISIONS.md` D31).

---

## 1. Goal

A self-hosted virtual try-on platform that any fashion brand can run on its own
site. A shopper supplies a full-body photo (required) and optionally a face
photo; the system produces a try-on image and then a video generated from that
image.

Priority, in order and non-negotiable:

1. Accuracy — the garment must look like the real garment, worn correctly.
2. Face and body preservation — the shopper must remain recognisable.
3. Speed — optimised only after 1 and 2 pass.

Hard constraint: no paid model inference APIs. All model weights run on our own
compute. Third-party infrastructure (Postgres, object storage, CDN) is allowed.

---

## 2. Shape of the system

Two independent dimensions:

- **Tenancy (horizontal):** one brand = one isolated deployment. Same codebase,
  separate runtime, database, bucket, credentials.
- **Planes (vertical):** storefront, control, compute, platform. Each plane owns
  one concern and talks to the others over narrow, authenticated interfaces.

```
                        ┌──────────────────────────────┐
                        │  Platform plane (Merfee ops) │
                        │  fleet registry · evals      │
                        │  dashboards · rollout        │
                        └───────────────┬──────────────┘
                                        │ read-only metrics + release control
        ┌───────────────────────────────┼───────────────────────────────┐
        │                               │                               │
┌───────▼─────────┐             ┌───────▼─────────┐             ┌───────▼─────────┐
│ Brand A         │             │ Brand B         │             │ Brand N         │
│                 │             │                 │             │                 │
│ Storefront      │             │ Storefront      │             │ Storefront      │
│ (Vercel)        │             │ (Vercel)        │             │ (Vercel)        │
│ Control plane   │             │ Control plane   │             │ Control plane   │
│ (Railway)       │             │ (Railway)       │             │ (Railway)       │
│ PG · Mongo · R2 │             │ PG · Mongo · R2 │             │ PG · Mongo · R2 │
└───────┬─────────┘             └───────┬─────────┘             └───────┬─────────┘
        │  signed job request                  │                           │
        └──────────────┬───────────────────────┴───────────────────────────┘
                       ▼
        ┌──────────────────────────────────────────────────┐
        │ Compute plane — shared Modal workspace            │
        │  one GPU container lease per job                  │
        │  writes only under the calling brand's prefix     │
        │  no database credentials                          │
        └──────────────────────────────────────────────────┘
```

Why this shape:

- Brand isolation is a contractual promise ("your own backend"), so it is
  physical, not logical. A query bug cannot leak across brands because there is
  no shared row store.
- GPU is expensive and bursty; sharing one Modal workspace keeps idle cost at
  zero and avoids N cold-start pools. The isolation boundary for compute is the
  **job token**, which is scoped to one brand and one job.
- The platform plane is read-only with respect to brand data. It aggregates
  numbers, not images.

Consolidation remains possible: every artifact is keyed by `brand_id` even
though each deployment only ever sees its own, so two brands could be merged
into one database without a schema rewrite.

---

## 3. Planes

### 3.1 Storefront plane

Two consumers of the same API:

| Consumer | Delivery | Notes |
|---|---|---|
| Brand's own site | React SPA (Vite) | Catalogue, product page, try-on modal |
| Any other site | `<script src="…/v1/tryon.js" data-brand="…">` | Shadow-DOM modal, no framework dependency |
| Shopify store | Shopify app + theme app extension | Thin wrapper over the same embed core |

The embed core and the in-house React modal must share one client library
(`@merfee/tryon-client`): job creation, upload, polling, error surfaces. The
current repo has two divergent implementations
(`frontend/src/components/VirtualTryOn.jsx` and `shopify-tryon/merfee-tryon.js`)
and that divergence is the main source of drift. v2 collapses them.

Storefront never holds a secret. It receives a short-lived, scoped shopper token
from the brand backend (`POST /v1/session`), or talks to the brand backend with
an opaque session cookie.

### 3.2 Control plane (per brand)

Express service on Railway. Owns:

- Job lifecycle and state machine (`tryon_jobs`, `job_events`).
- Queue claim and dispatch to Modal.
- Quotas and usage accounting.
- Catalogue adapters (local / Shopify / feed) behind one interface.
- Shopper identity, history, consent records.
- R2 signing; no public object URLs.
- Webhooks to the brand's systems (HMAC-signed, retried).

The control plane is the only component allowed to write job state. Modal never
writes to the database; it calls back with a signed result payload, and the
control plane validates and records it. This keeps the GPU tier stateless and
replaceable. Concretely, the dispatcher performs `queued → preprocessing` when it
claims a queue row and `image_ready → video_queued` when it enqueues video;
the container performs neither.

### 3.3 Compute plane (shared Modal workspace)

Stateless GPU workers. One container image contains:

- ComfyUI and the custom nodes we need, pinned by commit.
- Model weights, cached on a Modal volume (or baked for small models).
- A FastAPI entrypoint that accepts a job token + payload, runs a fixed workflow
  graph, uploads outputs, and posts one callback.

Contract with the control plane:

```
POST /run         Authorization: Bearer <job-token>
                  body: { job_id, brand_id, inputs{…}, params{…}, callback }
200               { accepted: true }        (fast; the work continues)
callback          POST brand /internal/jobs/:id/result
                  headers: X-Merfee-Signature: HMAC-SHA256(body, brand_compute_secret)
```

Rules enforced in the container:

- The job token encodes `brand_id` and `job_id` and expires in 15 minutes; it is
  signed with a per-brand secret, so a token minted for brand A is rejected when
  presented to a container serving brand B.
- Output object keys are derived from `brand_id`/`job_id` on the server side,
  never from client-supplied strings.
- No database credentials exist in the compute environment. Only write-scoped
  R2 credentials limited to the brand prefix (or presigned PUT URLs minted by
  the control plane).
- Logs contain `job_id`, `brand_id`, stage, timings, scores. Never image bytes,
  never shopper identifiers.

Two entrypoints, one container:

| Endpoint | Work | Typical GPU |
|---|---|---|
| `/run/image` | preprocess → Qwen try-on → QA → upload | L40S 48 GB (dev: A10G/L4 with fp8) |
| `/run/video` | image → Wan I2V/Animate → temporal QA → upload | L40S / A100 80 GB for 14B |

Video is a separate call so an image job can succeed and be shown even when
video fails or the budget is exhausted.

### 3.4 Platform plane (ours)

One small service plus dashboards. Owns:

- **Fleet registry:** brand slug, tier, deployment URLs, pinned release,
  catalogue adapter, territory (for model licensing), contact.
- **Release control:** which workflow/model version each brand runs; canary one
  brand before the fleet.
- **Aggregated metrics and eval results:** pulled from each brand's metrics
  endpoint with a platform key; no images.
- **Cost view:** Modal spend per brand (tagged), Railway/Neon/R2 usage.

The platform plane does not proxy shopper traffic and holds no shopper data. If
it disappears, every brand keeps serving.

---

## 4. Request lifecycle

```
Shopper            Storefront          Control plane            Modal            R2
  │  upload photos     │                     │                    │               │
  ├───────────────────►│  POST /v1/tryon     │                    │               │
  │                    ├────────────────────►│ validate, quota    │               │
  │                    │                     │ insert job:queued  │               │
  │                    │  202 { job_id }     │ mint job token     │               │
  │                    │◄────────────────────┤                    │               │
  │                    │                     ├─ POST /run/image ─►│               │
  │                    │                     │                    │ read inputs   │
  │                    │                     │                    ├──────────────►│
  │                    │                     │                    │ generate+QA   │
  │                    │                     │                    │ upload output │
  │                    │                     │◄── callback ───────┤──────────────►│
  │                    │                     │ verify HMAC        │               │
  │                    │                     │ state: image_ready │               │
  │                    │  GET /v1/jobs/:id   │                    │               │
  │                    ├────────────────────►│                    │               │
  │   try-on image     │◄────────────────────┤ signed URL         │               │
  │                    │                     │                    │               │
  │                    │                     ├─ POST /run/video ─►│  (if enabled) │
  │                    │                     │◄── callback ───────┤               │
  │   video            │◄────────────────────┤ state: video_ready │               │
```

Properties this buys us:

- The shopper's request never waits on GPU. Upload and job creation are fast;
  generation is a callback.
- Every state transition is persisted with a reason, so a stuck job is
  diagnosable rather than invisible.
- Replaying a callback is idempotent: state moves forward only, and a duplicate
  `image_ready` for an already-ready job records an event and changes nothing.

---

## 5. Core invariants

These are the things that must remain true after any change. They belong in the
schema, the token format, or a single function — not scattered across handlers.

| # | Invariant | Enforced by |
|---|---|---|
| I1 | A job's inputs and outputs are visible only to its brand deployment | Separate databases and buckets; no shared store |
| I2 | A compute request can only write to its own brand prefix and job | Server-derived keys + scoped credentials |
| I3 | Only the control plane mutates job state | Single `transition()` function; Modal is callback-only |
| I4 | State never moves backwards; duplicates are no-ops | Monotonic state machine + unique event constraint |
| I5 | Quota is consumed exactly once per generation | Quota decremented in the same transaction that accepts the job, guarded by the idempotency key |
| I6 | A shopper cannot read another shopper's job within a brand | Job ownership check in every read path |
| I7 | No image data or PII appears in logs, metrics, or traces | Logging helper that whitelists fields |
| I8 | Models and workflow versions are pinned per release and recorded on each job | `workflow_version` column on `tryon_jobs` |
| I9 | Video is optional; image failure blocks video, video failure never hides the image | State machine edges |
| I10 | Deletion is real deletion | R2 lifecycle rules plus a scheduled cleanup that records what it removed |

---

## 6. Failure and degradation model

| Failure | Behaviour |
|---|---|
| Input photo fails quality gate (blur, crop, no full body) | 422 with a specific reason; no job created; no quota consumed |
| Garment image missing or flat garment without companion | 422 or 409 with a `needs_companion` action |
| GPU container fails to start | Job retried up to 2 times with backoff, then `failed`; quota refunded |
| Generation returns but QA fails | One automatic retry with the fallback configuration, then `failed` with scores attached |
| Callback never arrives | Watchdog marks the job `failed` after the stage timeout; quota refunded |
| Video fails | `video_failed`; image remains `image_ready` and is still shown |
| R2 upload fails | Stage retried; if it still fails the job fails before any state is published |
| Quota exhausted | 402 with the limit and reset date; no job created |

Quota refunds are explicit events, not silent arithmetic, so support can explain
why a shopper's count changed.

---

## 7. Concurrency

Development and the first production clients run with low volume, so the design
is conservative:

- Queue is a Postgres table; claim uses `SELECT … FOR UPDATE SKIP LOCKED`.
- One GPU container serves one job at a time.
- Per-brand concurrency cap (default 2 images, 1 video) is a row in `quotas`;
  dispatcher checks it before calling Modal.
- Modal `min_containers = 0` during development; a warm pool is a deployment
  flag, not a code path.
- Idempotency keys prevent double submission from double clicks and retries.

Deliberately not built yet: cross-brand fair scheduling, priority lanes,
pre-emptive batching, streaming progress over SSE. Each is a small addition once
volume justifies it; none changes the interfaces above.

---

## 8. What v2 replaces

| Current | v2 | Reason |
|---|---|---|
| n8n workflows orchestrating generation | Express control plane + Postgres queue | Auth, observability, retries, testability |
| fal.ai Kling image/video calls | Self-hosted Qwen + Wan on Modal | Cost, licence, control, accuracy |
| Full product image sent as the generation reference | Garment-isolated conditioning | Current prompt leaks model pose/background into output |
| Two try-on front-ends | One client library | Drift |
| Hardcoded 6 image / 2 video limits | `quotas` table | Config was ignored; counts never incremented |
| Public R2 objects | Private bucket + signed URLs | Privacy |
| Single-tenant assumptions in schema (`shopify_customer_id` as PK) | `brand_id` + internal job ids | Multi-brand fleet, even though deployments are separate |

Historical documents kept for reference but not authoritative:
`../merfee_pipeline.md`, `../DEPLOYMENT_PLAN.md`, `../CHANGELOG_v0.1.md`,
`../docs/PROJECT.md`.

---

## 9. Repository layout (target)

```
v2/
├── apps/
│   ├── api/                 Express control plane
│   ├── storefront/          React storefront (brand-agnostic, config-driven)
│   └── platform/            fleet registry + eval dashboards
├── packages/
│   ├── tryon-client/        shared fetch/poll/upload client
│   ├── catalog/             CatalogProvider adapters
│   ├── contracts/           zod schemas + shared types for API and callbacks
│   └── job-state/           state machine + transition rules (one implementation)
├── services/
│   └── gpu/                 Modal app, ComfyUI graphs, workflow JSON
├── evals/                   golden sets, metric runners, reports
├── infra/                   per-brand manifests, IaC modules
└── docs/                    this doc set
```

Only `packages/job-state` and `packages/contracts` are imported by more than one
app; everything else is a leaf.
