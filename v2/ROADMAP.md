# Roadmap — Merfee VTON v2

Nine phases. Each phase has one deliverable, a small set of acceptance checks, and
an explicit stop. Later phases are not pre-built; a phase that is not started has
no code in the repository beyond what an earlier phase needed.

Status as of 2026-12-09: **Phase 0 in progress** (historical docs marked, constitution ratified) and **Phase 3/5 started** (`packages/job-state` plan rules and state machine, `packages/catalog` local adapter, `apps/api` control-plane core with tests). GPU work not started.

---

## Phase 0 — Safety and baseline

**Deliverable:** the current system is safe to leave running while v2 is built, and
there is a place to record eval results.

| Work | Detail |
|---|---|
| Untrack and rotate secrets | Seven env files; see `SECURITY.md` §6 |
| Make R2 private | Signed URLs only; verify unsigned access returns 403 |
| Authenticate n8n | Webhooks require a shared secret until they are retired |
| Fix quota accounting | `images_used`/`videos_used` currently never increment; `system_config` limits ignored |
| Eval harness skeleton | `evals/` with the `rules` suite and one GPU fixture |
| Golden set v0 | 5 consented cases stored privately (not in git) with a consent record per image |
| Mark historical docs | `merfee_pipeline.md`, `DEPLOYMENT_PLAN.md`, `CHANGELOG_v0.1.md`, `docs/PROJECT.md` |

**Acceptance**
- [ ] No secret is present in tracked files; CI secret scan enabled
- [ ] Unsigned R2 object URL returns 403
- [ ] n8n webhook without the secret returns 401
- [ ] Creating a job increments usage exactly once; exceeding the limit returns 402
- [ ] `npm -w evals test rules` passes
- [ ] Every golden-set image has a consent record and a private storage key
- [x] Historical documents carry a one-line banner pointing at `v2/`

**Stop:** no GPU work, no new UI.

---

## Phase 1 — Modal image pipeline

**Deliverable:** one multi-garment try-on image generated on Modal from a fixed
fixture, written to R2 under the brand prefix, with scores recorded.

| Work | Detail |
|---|---|
| Modal app | `services/gpu/app.py`, pinned Dockerfile, weight volume |
| ComfyUI graphs | `graphs/image_edit.json` (person + 1–2 garments) |
| Qwen + LoRA | fp8mixed loading, 40 steps default, garment-isolated conditioning |
| Job token | HMAC, brand + job scope, 15 min expiry (`services/gpu/security.py`) |
| Callback | Signed POST to `/internal/jobs/:id/result` |
| Smoke test | `modal run services/gpu/smoke.py --fixture evals/fixtures/pair-001` |

**Acceptance**
- [ ] One shirt + trousers job produces a passable image in under 90 s of GPU time
- [ ] Garment is recognisable: DINO ≥ 0.75 and CLIP ≥ 0.85 on the fixture
- [ ] Output exists only under `t/{brand}/outputs/{job}/`
- [ ] A token minted for brand A is rejected when presented to brand B's endpoint
- [ ] No database credential exists in the container environment
- [ ] Cost per image measured and recorded

**Stop:** no API, no widget, no video.

---

## Phase 2 — Video from the image

**Deliverable:** a 3–5 s video generated from the accepted try-on image using
Wan 2.2 TI2V-5B, with a temporal check.

| Work | Detail |
|---|---|
| `video_wan5b.json` graph | 480p, 24 fps, 4–8 steps while iterating |
| Driver presets | `neutral`, `turn`, `step` clips |
| Temporal QA | Sample every 4th frame; face/garment drift and flicker |
| Separate entrypoint | `/run/video` so image stays available on video failure |

**Acceptance**
- [ ] A video is produced from a stored accepted image, not from the raw photo
- [ ] Video failure leaves the job in `image_ready` with `video_failed` recorded
- [ ] Temporal QA produces numbers; a deliberately bad clip is rejected
- [ ] GPU time and cost per 5 s clip recorded

**Stop:** do not tune quality here for production; that is Phase 7's bake-off.

---

## Phase 3 — Decision rules

**Deliverable:** the reference-look, companion and one-piece rules implemented as
pure functions with tests, wired into job creation.

| Work | Detail |
|---|---|
| Plan builder | `packages/job-state` or a dedicated `plan` module |
| Reference override | All visible categories replaced; no mixing |
| Companion prompt | `409 needs_companion` with catalogue suggestions |
| One-piece path | Dress/jumpsuit skips companion and multi-garment |
| Catalogue fields | `color`, `pattern`, `formality` inferred at sync |
| Catalog adapter | `CatalogProvider` interface + `LocalProvider` + normalisation tests; `FeedProvider` deferred until a client needs it |

**Acceptance**
- [ ] 10 hand-written cases pass: single garment, two garments, dress, reference
      look with a category mismatch, flat shirt without companion, flat trousers
      without companion, outer wear ordering, bottoms-before-top, reference plus
      explicit product selection, unknown category
- [ ] `needs_companion` suggestions are plausible (same formality, contrasting
      colour) on the local catalogue
- [ ] No GPU is called for a case that should return 409

**Stop:** no visual changes to the widget.

---

## Phase 4 — QA gates and retry policy

**Deliverable:** failing outputs are caught before the shopper sees them, and a
failure is explainable.

| Work | Detail |
|---|---|
| Metric implementations | DINO, CLIP, silhouette IoU, LPIPS, artifact heuristics |
| Thresholds in config | `pipeline_config.thresholds`, versioned |
| Retry policy | One soft-fail retry with fallback config; hard fail terminal |
| Face gate | ArcFace in development; production uses an open-licence model with a recalibrated threshold (`DECISIONS.md` D20) |
| Production face model | Select a commercial-use embedding, record it in `models.json`, swap behind `faceSimilarity()`, recalibrate, re-baseline. Required before the first production deployment, not before development |
| Failure detail | Reason code + scores attached to the job |

**Acceptance**
- [ ] A deliberately wrong-category garment is rejected, not shown
- [ ] A soft failure triggers exactly one retry, visible in `job_events`
- [ ] A hard failure refunds quota, with a `quota_refund` event
- [ ] Scores appear on `GET /v1/jobs/:id`
- [ ] Eval regression compares against a stored baseline
- [ ] Suite acceptance holds on the golden set: ≥ 80% pass, zero hard failures
- [ ] The production face model is chosen and its licence is recorded before any production deployment

**Stop:** thresholds are tuned only to the extent the fixture set supports.

---

## Phase 5 — Control plane and widget, end to end

**Deliverable:** a shopper can upload, generate, see the image, request video, and
see the video, entirely through the new API with no n8n in the path.

| Work | Detail |
|---|---|
| API | `session`, `uploads`, `tryon`, `jobs`, `history`, `usage` |
| Queue + dispatcher | Postgres claim, Modal call, callback verification |
| Worker | Dispatcher, watchdog, cleanup |
| Client library | `packages/tryon-client`: upload, poll, errors, refresh |
| React modal | Four screens: upload → review → image → video |
| Embed widget | Preact + Shadow DOM using the same client |

**Acceptance**
- [ ] End-to-end job on the local catalogue reaches `image_ready` then
      `video_ready` (or `video_failed` with a reason)
- [ ] Duplicate submit with the same idempotency key returns the same job
- [ ] Double callback does not advance state or duplicate an asset
- [ ] Restarting the API mid-job does not lose the job; the watchdog recovers it
- [ ] `packages/tryon-client` is the only HTTP client used by both front-ends
- [ ] No request in the flow touches an n8n URL

**Stop:** no second brand yet.

---

## Phase 6 — Second brand deployment

**Deliverable:** the same code deployed for a second brand with fully separate
infrastructure, proving isolation and the manifest-driven setup.

| Work | Detail |
|---|---|
| Provisioning script | `infra/scripts/provision-brand.sh` |
| Second manifest | `infra/brands/client-b/brand.yaml` |
| Shopify app | Create the brand's own Shopify app, app proxy and theme extension; credentials in its secret set |
| Shopify adapter | Admin API sync, app proxy session |
| Brand theming | CSS variables from `brand_config` |
| Retention applied | Manifest values written to R2 lifecycle rules and the cleanup config |

**Acceptance**
- [ ] `GET /healthz` green on both deployments
- [ ] A job created on brand A cannot be read from brand B (404)
- [ ] A brand A job token is rejected by brand B's compute endpoint
- [ ] Objects from brand A do not exist in brand B's bucket
- [ ] The Shopify embed completes a full try-on on the second brand
- [ ] Re-running the provisioning script changes nothing and overwrites no secret
- [ ] `brand:check` reports no drift between manifest and stored brand config
- [ ] R2 lifecycle rules match the manifest's retention values

**Stop:** no fleet dashboard yet.

---

## Phase 7 — Concurrency, observability, video bake-off

**Deliverable:** the system behaves under load and the production video model is
chosen on evidence.

| Work | Detail |
|---|---|
| Concurrency | Per-brand caps, dispatcher fairness, queue survives restart |
| Metrics | Full set in `OBSERVABILITY.md` §1.1 |
| Dashboards | Per-brand panels; platform fleet view |
| Alerts | Failure spike, backlog, stuck jobs, quality regression, cost |
| Animate 2 integration | Graph, neutral/turn/step driver clips, measured VRAM and cost — required before the bake-off can include it |
| Bake-off | 5B vs 14B I2V vs Animate 2 (plus territory-eligible challengers) |

**Acceptance**
- [ ] 10 concurrent jobs on one brand complete without duplicate state changes
- [ ] Queue depth and p95 latency visible; a simulated GPU outage produces failed
      jobs with refunds, not stuck ones
- [ ] Alerts fire in a staged test (kill the worker, watch the page)
- [ ] Animate 2 produces a 3 s clip from a fixture, with measured VRAM and cost
- [ ] Bake-off report contains scores, human ranking, cost per accepted video, and
      a recorded decision in `DECISIONS.md`
- [ ] The chosen video model is enabled through `pipeline_config` only

**Stop:** no fleet automation beyond what exists.

---

## Phase 8 — Documentation and release discipline

**Deliverable:** a new engineer can run, change and release the system from the
documentation alone.

| Work | Detail |
|---|---|
| Docs | This set brought current; `AGENTS.md` at repo root points at `v2/` |
| Runbooks | One per alert in `OBSERVABILITY.md` §5 |
| Release checklist | Licence check, eval regression, smoke test, canary, fleet |
| Removal | `backend/vercel.json`, dead n8n paths, duplicate widget code |

**Acceptance**
- [ ] `AGENTS.md` at the repository root no longer describes a non-existent layout
- [ ] Every alert has a runbook with a first query and a safe action
- [ ] A release from a clean clone passes licence check, rules suite, smoke test
- [ ] The old pipeline code is either removed or clearly marked non-runnable
- [ ] No file in `v2/` contradicts an entry in `DECISIONS.md`

**Stop:** done.

---

## Cross-phase rules

- A phase does not start until the previous phase's acceptance checks pass, except
  where this roadmap explicitly allows parallel work (Phase 3 has no GPU
  dependency and may run alongside Phase 1).
- Any change to thresholds, prompts or models requires an eval run and a
  `DECISIONS.md` entry.
- Any new dependency requires a stated reason in the pull request and a licence
  check.
- No phase adds a paid model API, a shared tenant database, or a public media
  object.
