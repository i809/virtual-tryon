# Observability and evals — Merfee VTON v2

Two questions must be answerable at any time:

1. **Per brand:** is this brand's try-on good, fast, and affordable right now?
2. **Platform-wide:** is the system improving or regressing as we change models,
   thresholds and prompts?

Both are built from the same instrumentation. The difference is the aggregation
boundary, not the code.

---

## 1. Signals

### 1.1 Metrics (Prometheus, per deployment)

Every brand deployment exposes `/metrics`, protected by the platform key.

| Metric | Type | Labels | Purpose |
|---|---|---|---|
| `tryon_jobs_total` | counter | `state`, `mode` | Volume and outcome mix |
| `tryon_job_duration_seconds` | histogram | `stage` | Where time goes |
| `tryon_queue_depth` | gauge | `kind` | Backlog |
| `tryon_queue_wait_seconds` | histogram | `kind` | Dispatch health |
| `tryon_gpu_seconds` | counter | `stage`, `gpu` | Cost driver |
| `tryon_qa_score` | histogram | `metric` | Quality distribution |
| `tryon_qa_failures_total` | counter | `metric`, `reason` | Which gate fails |
| `tryon_retries_total` | counter | `stage`, `attempt` | Instability |
| `tryon_uploads_total` | counter | `kind` | Input mix |
| `tryon_quota_rejections_total` | counter | `kind` | Demand vs limit |
| `tryon_webhook_failures_total` | counter | `event` | Integration health |
| `tryon_cleanup_deleted_total` | counter | `kind` | Retention working |
| `tryon_stuck_jobs` | gauge | `stage` | Watchdog |

Labels are low-cardinality by construction: no `job_id`, no `user_id`, no
`email`. Per-job detail lives in `job_events`, not in metrics.

### 1.2 Logs

One JSON object per line, from the shared logger:

```json
{
  "ts": "2026-12-06T12:00:10.412Z",
  "level": "info",
  "brand_id": "merfee",
  "job_id": "9f3c…",
  "stage": "qa",
  "event": "qa.completed",
  "duration_ms": 4120,
  "scores": { "garment_dino": 0.81, "face_cos": 0.62 },
  "workflow_version": "img-2026-12-a"
}
```

Forbidden in logs: image bytes, base64, signed URLs, emails, external customer
ids, raw request bodies. The logger redacts unknown objects rather than passing
them through.

### 1.3 Traces

One trace per job, spans for `api.create` → `queue.wait` → `compute.image` →
`compute.qa` → `publish` → `video.*`. Export is off by default in development
and on for production, sampled at 10% with 100% of failures.

---

## 2. Dashboards

### 2.1 Per-brand dashboard

Shipped with each deployment, viewable by the brand owner in the admin app:

| Panel | Content |
|---|---|
| Volume | Jobs/day, split image vs image+video |
| Success | `image_ready` rate, `video_ready` rate, failure reasons |
| Latency | p50/p95 for image and video, plus queue wait |
| Quality | p10/p50/p90 of each QA score; share below threshold |
| Cost | GPU-seconds and estimated spend per day |
| Errors | Top failure codes, webhook delivery failures |
| Retention | Objects deleted in the last 24 h, oldest object age |

### 2.2 Platform dashboard (ours)

| Panel | Content |
|---|---|
| Fleet health | Each brand: success rate, p95 latency, spend, version |
| Version drift | Brands not on the current release |
| Regression watch | Score deltas vs the baseline after any version change |
| Model comparison | Bake-off results across image and video candidates |
| Cost | Spend per brand, per job, per GPU type; trend |
| Alerts | Firing now, with runbook links |

The platform pulls from each brand's `/metrics` and a small `/internal/fleet`
endpoint that returns version, queue depth and last job timestamp. It never
reads job payloads.

---

## 3. Evals

### 3.1 Datasets

```
evals/
├── fixtures/                  # small, committed, no real shoppers
│   ├── pair-001/              # body.jpg + garment/ + expected.json
│   └── …
├── golden/                    # per brand, not committed
│   └── merfee/
│       ├── cases.json         # 10–20 garment/person pairs + reference looks
│       └── consent.md         # provenance and consent for each image
└── suites/
    ├── image.ts
    ├── video.ts
    └── rules.ts               # companion / reference / dress decisions
```

Rules:

- `fixtures/` contains only synthetic or licensed images and is committed.
- `golden/` contains real shopper or brand images and is stored in that brand's
  private bucket, never in git. Consent and provenance are recorded per image.
- A case names the expected outcome, not a golden pixel image: expected
  categories, expected plan, and metric floors. Pixel-perfect diffs are useless
  for diffusion output.

### 3.2 Metrics

| Metric | Computed with | Target |
|---|---|---|
| Garment fidelity | DINOv2 cosine, CLIP category/colour | `pipeline_config` thresholds (defaults: PIPELINE §8) |
| Silhouette | SAM 2 masks, IoU vs expected | `pipeline_config` |
| Person preservation | LPIPS outside garment mask | `pipeline_config` |
| Face identity | ArcFace cosine in development; open-licence model in production | `pipeline_config`; the value is model-specific and recalibrated after the swap (D20) |
| Decision correctness | plan matches expected plan | 100% on `rules` suite |
| Temporal stability | per-frame face/garment drift, flicker | no drift > 0.10 from anchor |
| Failure honesty | failed jobs have a reason and scores | 100% |

Numeric thresholds have one home: `PIPELINE.md` §8 documents the defaults and
`pipeline_config` (DATA_MODEL §1.8) is the runtime source. This table defines
what is measured, not the values.

### 3.3 Suites

| Suite | Runs on | Gate |
|---|---|---|
| `rules` | CPU, every commit | Must pass 100% |
| `image` | GPU, on model/graph/threshold change + nightly | No metric below baseline − 2% |
| `video` | GPU, on video model change + nightly (dev only) | Same, plus temporal gates |
| `smoke` | GPU, every release | One fixture reaches `image_ready` |

`rules` is the cheap guard that prevents the expensive suite from running on a
broken decision path.

### 3.4 Bake-off protocol

Used to choose the production video model, and reusable for any model swap.

1. Freeze a case set: 20 pairs from `golden/` covering single garment, multi
   garment, dress, reference look, and three body types.
2. Generate with each candidate at the same resolution, duration and step count;
   seed fixed.
3. Score every output with the same metric code; record GPU-seconds and cost.
4. Blind review: a human ranks pairs without seeing which model produced them.
5. Decision rule: eliminate any model that fails a hard gate (identity drift,
   garment wrong category). Among survivors, choose the highest mean garment
   fidelity whose cost per accepted video is within budget. Ties go to the
   Apache-2.0 model.
6. Record the result in `DECISIONS.md` with the run id and the case set hash.

Candidates already identified: Wan 2.2 5B, Wan 2.2 I2V-A14B, Wan Animate 2,
HunyuanVideo 1.5 (territory permitting), LTX-2.5 (revenue permitting), MiniMax H3
(reference only, excluded territories).

---

## 4. Watchdog

A scheduled process every 60 s:

```sql
-- jobs stuck past their stage budget (budgets from pipeline_config.stage_budgets)
SELECT id, state, updated_at,
       CASE WHEN state LIKE 'video%'
            THEN now() - ($1::interval)   -- video budget, default 32 min
            ELSE now() - ($2::interval)   -- image budget, default 12 min
       END AS deadline
FROM tryon_jobs
WHERE state IN ('preprocessing','generating','qa','video_generating','video_qa')
  AND updated_at < CASE WHEN state LIKE 'video%'
                        THEN now() - ($1::interval)
                        ELSE now() - ($2::interval)
                   END;
```

Budgets are `pipeline_config.stage_budgets`: image stages 12 minutes, video
stages 32 minutes. Both are the Modal timeout (10 and 30 minutes) plus a 2-minute
margin, so a job that is still legitimately generating is never failed. A
simulated 25-minute `video_generating` job must survive the watchdog; a
40-minute one must be failed, refunded and evented.

For each stuck job: retry if `attempts < 2`, else transition to `failed` with
`reason = 'timeout'` and refund the quota. Emit `tryon_stuck_jobs` and log the
event. Without this, a lost callback looks like a slow job forever.

---

## 5. Alerts

| Alert | Condition | Severity |
|---|---|---|
| Job failure spike | `failed / total > 10%` over 15 min | page |
| Queue backlog | `queue_depth > 20` for 10 min | page |
| No completions | Zero `image_ready` for 30 min with queue > 0 | page |
| Stuck jobs | `tryon_stuck_jobs > 0` | ticket |
| Webhook failures | `> 5` in 15 min | ticket |
| Quality regression | nightly mean garment DINO drops > 2% | ticket |
| Cost anomaly | daily GPU spend > 1.5× 7-day median | ticket |
| Quota burn | > 90% of monthly limit before the 20th | notify brand |
| Signed URL 403 spike | `> 20` in 5 min | ticket (likely clock or key issue) |

Each alert links to a runbook entry: what it means, first query to run, and the
safe action (usually flipping a config row, not editing code).

---

## 6. What is not built

- Real-user feedback capture inside the widget (thumbs up/down). Useful later,
  but it adds a UI surface and a data path; the eval set is the priority.
- Continuous A/B testing of models in production. Until billing and volume are
  real, the bake-off plus nightly regression covers it.
- Log aggregation beyond the platform's own store. Railway logs plus `/metrics`
  are enough for the first brands; add Loki only when a second consumer of logs
  appears.
