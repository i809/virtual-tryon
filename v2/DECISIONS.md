# Decision log — Merfee VTON v2

Append-only. Each entry: what was decided, why, what it rules out, and its
status. Statuses: **DECIDED**, **PROVISIONAL** (may change on evidence),
**OPEN**, **REJECTED**, **SUPERSEDED**.

Dates are the decision date, not the document date.

---

## Product

### D1 — Output order: image, then video
**Status:** DECIDED · 2026-12-06
The shopper sees the try-on image first and can accept it before video is
generated. Video is derived from the accepted image, never from the raw photo.
**Rules out:** generating both in parallel from the source photo, which would
produce artefacts inconsistent with each other.

### D2 — Accuracy first, then realism/identity, then speed
**Status:** DECIDED · 2026-12-06
A slower job that keeps the face and reproduces the garment beats a fast job that
does either badly.
**Rules out:** trading identity preservation for throughput, e.g. free-form I2V
with heavy motion prompts.

### D3 — No paid model inference APIs
**Status:** DECIDED · 2026-12-06
All weights run on our own GPUs. Infrastructure services (DB, storage, CDN,
compute) are allowed; model APIs are not.
**Rules out:** fal.ai, Kling, FASHN hosted API, Replicate, any hosted diffusion
endpoint.

### D4 — Billing model deferred
**Status:** OPEN · 2026-12-06
Subscription vs per-generation does not affect the pipeline, the data model, or
the deployment shape. Decide after end-to-end accuracy is proven.
**Consequence:** `quotas` exists and is enforced, but no payment integration.

### D5 — Development keeps all media; retention configured per deployment
**Status:** DECIDED · 2026-12-06
No deletion in dev. Production defaults set per brand contract, enforced by R2
lifecycle rules plus an evented cleanup job.

---

## Architecture

### D6 — One isolated deployment per brand, shared codebase
**Status:** DECIDED · 2026-12-06
Each brand gets its own Railway service, Postgres, Mongo, R2 bucket, Vercel
project and secrets. No shared row store.
**Rules out (for now):** pooled multi-tenancy and bridge-tier shared databases.
**Preserved:** `brand_id` on every row and every object key, so consolidation is
possible later without a schema rewrite.

### D7 — Shared Modal workspace, per-brand isolation by token and prefix
**Status:** DECIDED · 2026-12-06
GPU compute is platform infrastructure; job state and storage are not. A job
token signed with the brand's own `COMPUTE_SECRET` scopes a container to one
brand and one job.
**Disclosed:** a compromised GPU provider can see plaintext images during
processing. Accepted at this budget; documented in `SECURITY.md`.

### D8 — Shoppers can reuse photos only within the same brand
**Status:** DECIDED · 2026-12-06
There is no cross-brand identity. Two visits to two brands are two unrelated
records in two databases.

### D9 — Postgres owns job state; MongoDB owns catalogue documents
**Status:** DECIDED · 2026-12-06
No entity is authoritative in both stores.
**Rules out:** a Mongo job collection, or catalogue data in Postgres JSONB.

### D10 — Queue in Postgres (`FOR UPDATE SKIP LOCKED`)
**Status:** DECIDED · 2026-12-06
One fewer moving part than Redis or SQS at this volume, and transactional with
job creation.

### D11 — n8n removed from the generation path
**Status:** DECIDED · 2026-12-06
Unauthenticated webhooks, string-built SQL, no typed contracts, no testability.
**Not decided:** whether n8n survives for non-generation automations. Nothing in
v2 depends on it.

### D12 — One shared client library for the React modal and the embed widget
**Status:** DECIDED · 2026-12-06
The legacy repo had two divergent implementations (the React modal and the
Shopify widget); v2 collapses them into
`packages/tryon-client` + a Shadow-DOM shell.

### D13 — Frontend on Vercel, backend on Railway
**Status:** DECIDED · 2026-12-06
Vercel suits the static storefront and edge config; Railway suits a long-running
Express service with a PG pool and a worker.
**Consequence:** the legacy backend Vercel config is gone with v1; the
storefront's own `vercel.json` gets a real SPA fallback instead of an identity
rewrite.

---

## Models

### D14 — Image anchor: Qwen-Image-Edit-2511 + FoxBaze try-on LoRA
**Status:** DECIDED · 2026-12-06
Multi-garment composition and strong instruction following, both Apache-2.0.
**Evidence:** LoRA model README declares `license: apache-2.0` (verified this
session at the raw README URL). Qwen-Image-Edit-2511 licence verified as
Apache-2.0.
**Rules out:** FLUX.1 Kontext dev for commercial use (non-commercial licence).

### D15 — FASHN VTON v1.5 kept only as a fast baseline
**Status:** DECIDED · 2026-12-06
Apache-2.0 and fast, but output quality was rejected by the product owner.

### D16 — Video: develop on Wan 2.2 TI2V-5B
**Status:** DECIDED · 2026-12-06
Cheapest path to validate the pipeline on the $30 credit; Apache-2.0; ~11 GB at
720p fp16, so it fits mid-range GPUs.
**Rules out:** starting on 14B or Hunyuan for development cost reasons only.

### D17 — Wan alone is not sufficient for production video
**Status:** DECIDED · 2026-12-06
Plain I2V drifts face and garment across a clip. Production adds Wan Animate 2
(motion transfer instead of free-form I2V) and temporal QA, with short clips.
**Consequence:** the video stage has its own QA gate, independent of image QA.

### D18 — Production video model chosen by bake-off
**Status:** OPEN · 2026-12-06
Candidates: Wan 2.2 5B, Wan 2.2 I2V-A14B, Wan Animate 2, HunyuanVideo 1.5
(territory permitting), LTX-2.5 (revenue permitting), MiniMax H3 (reference only).
Protocol in `OBSERVABILITY.md` §3.4.

### D19 — Territory and revenue gating is data, not tribal knowledge
**Status:** DECIDED · 2026-12-06
`brand_config.territory` plus a revenue field gate HunyuanVideo 1.5, LTX-2.5 and
MiniMax H3. The CI licence check fails if a restricted model is enabled for an
ineligible brand.
**Evidence:**
- HunyuanVideo 1.5: Tencent Community Licence, excludes EU/UK/South Korea.
- LTX-2.5: community licence, paid licence at ≥ $10M annual revenue.
- MiniMax H3: excluded territories EU/UK/South Korea/USA; written authorisation
  above $20M revenue; UI attribution required.
- Wan 2.2 and Wan Animate 2: Apache-2.0, no territory terms.

### D20 — ArcFace for development; open-licence face model for production
**Status:** DECIDED · 2026-12-06 (model choice for production still OPEN)
Development keeps the current ArcFace/InsightFace setup unchanged so the QA
pipeline, thresholds and eval cases can be built now. The common InsightFace
pretrained weights are non-commercial, so they are never enabled in a production
deployment. Before production, a self-hostable face-embedding model with a
commercial-use licence is selected, recorded in `models.json`, swapped behind the
same `faceSimilarity()` interface, and its threshold recalibrated (embedding
spaces differ; 0.55 is an ArcFace number).
**Rules out:** shipping the InsightFace weights in a paid product.
**Open:** which production model (candidates are evaluated on identity accuracy,
latency, and licence).
**Risk until then:** development face scores are valid, but the production
threshold is unknown.

---

## Pipeline behaviour

### D21 — Reference look replaces all visible garment categories
**Status:** DECIDED · 2026-12-06
Never mix the reference's top with the shopper's own trousers.
**Rules out:** partial adoption of a reference outfit.

### D22 — Flat garment requires a companion; one-piece does not
**Status:** DECIDED · 2026-12-06
Shirt-only or trousers-only returns `409 needs_companion` with catalogue
suggestions. Dresses and jumpsuits go straight to generation.

### D23 — Garments are conditioned in isolation, not as full product photos
**Status:** DECIDED · 2026-12-06
The current pipeline sends the complete product image, so the model copies the
reference model's pose and background. v2 segments the garment, removes the
person, and conditions on the garment only.

### D24 — Multi-garment runs as sequential passes with QA between them
**Status:** DECIDED · 2026-12-06
Bottoms → top → outer layer. Each pass is checked on its own region before the
next begins, so drift cannot compound silently.

### D25 — Prompts are built from validated structured fields
**Status:** DECIDED · 2026-12-06
Raw shopper or catalogue text is never interpolated into a prompt.
**Rules out:** free-text styling prompts, and prompt injection through product
names.

### D26 — Thresholds and model pins are versioned config rows
**Status:** DECIDED · 2026-12-06
`pipeline_config` holds steps, CFG, thresholds and model ids. Changing quality
behaviour is a config row plus an eval run, not a code deploy.
**Consequence:** rollback is a flag flip; in-flight jobs keep their version.

---

## Delivery

### D27 — Local catalogue for development, adapter interface for any site
**Status:** DECIDED · 2026-12-06
`LocalProvider` for `v2/catalog/collection_merfee`, `ShopifyProvider` for brand
deployments, `FeedProvider` for custom sites. Pipeline consumes one normalised
shape.

### D28 — Observability is per brand and platform-wide
**Status:** DECIDED · 2026-12-06
Each brand sees its own volume, quality, latency and cost. The platform sees the
fleet and version drift. Same instrumentation, different aggregation.

### D29 — Secrets are untracked, rotated, and scanned
**Status:** DECIDED · 2026-12-06
The legacy app tracked seven env files; they are removed from this branch but
remain in history. Rotate every value and keep a CI secret scan.

### D30 — Legacy documents and code leave the v2 branch
**Status:** DECIDED · 2026-12-12 (supersedes "mark historical")
The v1 application, its documents and its tracked build artifacts were removed
from the v2 branch. They remain on `main` in git history. `v2/` is the only tree
on this branch, and the local catalogue moved to `v2/catalog/collection_merfee`.

### D31 — `v2/` is the project root for the new codebase
**Status:** DECIDED · 2026-12-08
Every path in the v2 docs is relative to `v2/` (`v2/apps`, `v2/services/gpu`,
`v2/packages`). The legacy tree at the repository root is referenced explicitly
as legacy. This removes the mixed root-relative/v2-relative paths in earlier
drafts.
**Rules out:** two competing roots for the same file names.

### D32 — Garment input is a per-item union, not two arrays
**Status:** DECIDED · 2026-12-08
`POST /v1/tryon` takes `garments: [{source:"catalog", external_id, size} |
{source:"upload", key, category}]`. Precedence is per item, never global.
**Rules out:** a `products` array alongside `garment_keys`, which left the
rendered garment undefined when both were present.

### D33 — Watchdog budgets are per stage
**Status:** DECIDED · 2026-12-08
`pipeline_config.stage_budgets`: image 12 minutes, video 32 minutes (Modal
timeouts 10/30 plus a 2-minute margin). A single 15-minute budget would fail
legitimate video jobs.

### D34 — The manifest is authoritative; `brand_config` is a projection
**Status:** DECIDED · 2026-12-08
`brand.yaml` is the source of truth. Provisioning is the only writer of the
MongoDB `brand_config` document; the API reads it and never writes it.
`brand:check` diffs the two and fails on drift.
**Rules out:** hand-edited runtime config diverging from what is deployed.

### D35 — Model licence gating uses territory and revenue bands
**Status:** DECIDED · 2026-12-08
`brand_config.territory` and `revenueBand` (`lt_10m`, `gte_10m_lt_20m`,
`gte_20m`) are checked by the CI licence gate against `models.json`. Bands are
used instead of exact revenue.
Applies to HunyuanVideo 1.5 (territory), LTX-2.5 ($10M), MiniMax H3 (territory,
$20M, attribution).

### D36 — `image+video` enqueues video automatically
**Status:** DECIDED · 2026-12-08
On `image_ready`, a job whose mode is `image+video` enqueues the video stage.
`POST /v1/jobs/:id/video` is the retry and upgrade path, protected by an
idempotency key.
**Rules out:** two competing readings of the state machine.

### D37 — Suite acceptance is a global gate
**Status:** DECIDED · 2026-12-08
On the golden set: ≥ 80% of cases pass all gates and zero hard failures. This is
the "is the product accurate enough" rule; per-metric thresholds still decide
individual jobs. The number is versioned in `pipeline_config`.

### D38 — Consent and reusable photos live in Postgres only
**Status:** DECIDED · 2026-12-08
`consent_events`, `tryon_users.consent_*` and `user_assets` are the only records.
MongoDB holds no consent copy, and `reuse_assets` points at actual `user_assets`
rows instead of a boolean with nothing to reuse.

### D39 — Job provenance is explicit columns
**Status:** DECIDED · 2026-12-08
`tryon_jobs` stores `workflow_version` (config), `graph_hash` (ComfyUI graph) and
`image_digest` (Modal image). No field is "derived indirectly".

---

## Template for new entries

```
### D40 — <decision in one line>
**Status:** DECIDED | PROVISIONAL | OPEN | REJECTED | SUPERSEDED · YYYY-MM-DD
<What was decided, the evidence, what it rules out, and the consequence.>
```
