# API — Merfee VTON v2

Base path: `/v1`. JSON in, JSON out. All timestamps ISO-8601 UTC.

Two audiences:

- **Shopper** — browser or embed widget, authenticated by a scoped session token.
- **Brand server / platform** — server-to-server, authenticated by an API key.

Any brand deployment exposes exactly this surface. Nothing brand-specific is
added to the contract; brand behaviour comes from `brand_config` and the
catalogue adapter.

---

## 1. Authentication

| Caller | Credential | Scope |
|---|---|---|
| Shopper | `Authorization: Bearer <session_token>` | One brand, one shopper, 2 h |
| Brand server | `X-Api-Key: <key>` | Admin: catalogue sync, usage, job read-back |
| Platform | `X-Platform-Key: <key>` | `GET /metrics` and `GET /internal/fleet` |
| Modal callback | `X-Merfee-Signature` (HMAC) | One job |

Session tokens are minted by the brand backend (`POST /v1/session`) after the
brand's own login. The storefront never sees the brand API key.

---

## 2. Endpoints

### `POST /v1/session`

Issues a shopper session from the brand's own auth. Called server-side or from a
first-party page.

```json
// request
{ "external_customer": "gid://shopify/Customer/123", "email": "a@b.c" }
// 200
{ "session_token": "…", "expires_in": 7200, "user_id": "uuid" }
```

### `POST /v1/uploads`

Returns presigned PUT targets so photos go straight to R2, not through Express.

```json
// request
{
  "files": [
    { "kind": "body",     "mime": "image/jpeg", "bytes": 2411233 },
    { "kind": "face",     "mime": "image/jpeg", "bytes": 512000 },
    { "kind": "garment",  "mime": "image/png",  "bytes": 880000 }
  ]
}
// 200
{
  "uploads": [
    { "kind": "body", "key": "t/merfee/inputs/j_9f3/body.jpg",
      "url": "https://…signed…", "method": "PUT", "expires_in": 900 }
  ]
}
```

Limits are enforced here (type, size, count) so an oversized file never reaches
the job.

### `POST /v1/tryon`

Creates a job. Returns immediately; generation happens asynchronously.

```json
// request
{
  "body_key": "t/merfee/inputs/j_9f3/body.jpg",
  "face_key": null,                     // optional
  "garments": [
    { "source": "catalog", "external_id": "7916116115636", "size": "M" },
    { "source": "upload",  "key": "t/merfee/inputs/j_9f3/garment-1.png", "category": "Shirt" }
  ],
  "reference_key": null,
  "mode": "image+video",
  "consent": { "version": "2026-12-01", "accepted": true }
}
```

Each garment names exactly one source. `catalog` entries resolve name, category,
colour, images and size chart from MongoDB. `upload` entries require an explicit
`category` because nothing else knows what the image is. A mixed list is valid
(own shirt + catalogue trousers); precedence is per item, never global.

`mode` is `image` or `image+video`. With `image+video` the video is enqueued
automatically when the image reaches `image_ready`; `POST /v1/jobs/:id/video`
exists for a retry or for upgrading an `image` job later.

Headers: `Idempotency-Key: <uuid>` (required).

```json
// 202
{
  "job_id": "9f3c…",
  "state": "queued",
  "plan": {
    "kind": "multi_garment",
    "garments": [
      { "category": "Trousers", "pass": 1 },
      { "category": "Shirt",    "pass": 2 }
    ]
  },
  "poll_after_ms": 1500
}
```

Errors:

| Status | Code | Body |
|---|---|---|
| 400 | `invalid_payload` | `{ error, issues[] }` |
| 402 | `quota_exhausted` | `{ limit, used, reset_at }` |
| 403 | `consent_required` | `{ policy_version }` |
| 409 | `needs_companion` | `{ selected, suggestions: [Product] }` |
| 409 | `duplicate_job` | `{ job_id }` (same idempotency key, same body) |
| 422 | `input_rejected` | `{ reason: "body_not_full" \| "body_blurry" \| … }` |
| 415 | `unsupported_media` | `{ mime }` |

`needs_companion` is the flat-garment path: a shirt alone is not generated until
the shopper picks trousers (or a dress). The response carries catalogue
suggestions so the UI can render the choice inline.

### `GET /v1/jobs/:id`

```json
{
  "job_id": "9f3c…",
  "state": "image_ready",
  "stage": "publish",
  "mode": "image+video",
  "products": [ { "external_id": "…", "name": "…", "category": "Trousers" } ],
  "image": {
    "url": "https://…signed…",
    "expires_at": "2026-12-06T12:15:00Z",
    "width": 1024,
    "height": 1536
  },
  "video": null,
  "scores": {
    "garment_dino": 0.81,
    "garment_clip": 0.88,
    "silhouette_iou": 0.84,
    "face_cos": 0.62,
    "lpips": 0.18
  },
  "failure": null,
  "workflow_version": "img-2026-12-a",
  "graph_hash": "sha256:1b2e…",
  "image_digest": "sha256:9f3c…",
  "created_at": "2026-12-06T11:58:00Z",
  "updated_at": "2026-12-06T12:00:10Z"
}
```

`products` is read from the resolved snapshot stored in `plan` at job creation,
not from a live catalogue lookup, so a later catalogue edit cannot change the
history of a job. `workflow_version`, `graph_hash` and `image_digest` identify
exactly what produced the output.

`video` is `{ "url", "expires_at", "duration_ms" }` when ready, `null` when not
requested, and `{ "state": "video_failed", "reason": "…" }` when it failed —
the image stays valid in that case.

Signed URLs expire. The client refreshes by re-reading the job, not by caching a
URL longer than 15 minutes.

### `POST /v1/jobs/:id/video`

Re-runs video generation from the stored accepted image. Also used to upgrade an
`image` job.

Headers: `Idempotency-Key: <uuid>` (required).

```json
{ "preset": "neutral" }   // neutral | turn | step
```

`202 { "state": "video_queued" }`. Allowed only from `image_ready` or
`video_failed`. A repeated key returns the same result instead of enqueueing a
second video.

### `GET /v1/history`

```json
{ "items": [
    { "job_id": "…", "image_url": "https://…signed…",
      "expires_at": "2026-12-06T12:15:00Z", "created_at": "…" }
  ],
  "next_cursor": null }
```

`image_url` is a short-lived signed URL, like every media URL in this API.
Only the calling shopper's jobs, within this brand.

### `DELETE /v1/jobs/:id`

Deletes the job's outputs and inputs and records a `deletion` event. Returns
`204`. Idempotent.

### `GET /v1/brand/public`

Unauthenticated, read-only brand presentation data for the embed widget and
storefront: theme tokens, feature flags, and the API origin. Never returns
limits, keys, or catalogue contents.

```json
{ "brand": "merfee", "theme": { "primary": "#111111", "radius": 0 },
  "features": { "video": true, "reference_look": true, "companion_prompt": true } }
```

### `GET /v1/catalog`

Admin. Proxies the configured `CatalogProvider` with pagination.

### `POST /v1/catalog/sync`

Admin. Pulls from the brand's source (`local`, `shopify`, `feed`), normalises,
infers missing `color`/`pattern`/`formality`, and upserts into MongoDB.

```json
{ "source": "shopify", "full": false }   // 202 { "sync_id": "…" }
```

### `GET /v1/usage`

Admin.

```json
{ "period_start": "2026-12-01",
  "images": { "used": 142, "limit": 1000 },
  "videos": { "used": 31,  "limit": 250  },
  "concurrency": { "images": 2, "videos": 1 } }
```

### `GET /healthz` / `GET /metrics`

`/healthz` checks DB and R2 reachability and returns 503 when either fails.
`/metrics` is Prometheus text format, restricted to the platform key or a private
network.

---

## 3. Webhooks to the brand

Delivered from the control plane, HMAC-signed, retried with exponential backoff
(1 min → 4 h, 8 attempts), then parked as `failed` and surfaced in the admin
view.

Headers:

```
X-Merfee-Event: job.image_ready
X-Merfee-Delivery: <uuid>
X-Merfee-Timestamp: 1765000000
X-Merfee-Signature: sha256=hex(hmac_sha256(secret, timestamp + "." + body))
```

Events:

| Event | When | Payload |
|---|---|---|
| `job.image_ready` | image passed QA | `{ job_id, image_url, scores }` |
| `job.video_ready` | video passed temporal QA | `{ job_id, video_url, duration_ms }` |
| `job.failed` | terminal failure | `{ job_id, reason, stage }` |
| `job.video_failed` | video failed, image valid | `{ job_id, reason }` |

Receivers must verify the signature, reject timestamps older than 5 minutes, and
treat repeated `X-Merfee-Delivery` ids as duplicates.

---

## 4. Internal API (Modal → brand)

Not exposed publicly; reachable only with the HMAC secret (job callbacks) or the
platform key (fleet read).

### `POST /internal/jobs/:id/result`

```json
{
  "stage": "image",
  "ok": true,
  "assets": { "image_key": "t/merfee/outputs/9f3/image.png" },
  "scores": { "garment_dino": 0.81, "face_cos": 0.62 },
  "timings": { "generate_ms": 31200, "qa_ms": 4100 },
  "workflow_version": "img-2026-12-a"
}
```

Failure form:

```json
{ "stage": "image", "ok": false,
  "reason": "qa_failed", "detail": { "garment_dino": 0.58 },
  "retryable": false }
```

The control plane ignores `ok: true` for a job already in a terminal state, and
records the duplicate as an event.

### `GET /internal/jobs/pending`

Used by the dispatcher when it runs as a separate process (optional). Returns
claimed jobs with fresh job tokens.

### `GET /internal/fleet`

Read-only telemetry for the platform dashboard, authenticated with
`X-Platform-Key` (not the HMAC secret). No payloads, images or shopper data.

```json
{ "brand_id": "merfee", "version": "img-2026-12-a",
  "queue": { "image": 3, "video": 1 },
  "last_job_at": "2026-12-06T12:00:10Z",
  "metrics_url": "https://api.merfee.in/metrics" }
```

---

## 5. Embed contract

```html
<script src="https://cdn.merfee.in/v1/tryon.js"
        data-brand="merfee"
        data-api="https://api.merfee.in"
        data-product="7916116115636"
        defer></script>

<button data-merfee-tryon>Try it on</button>
```

The script:

- Reads `data-brand`, `data-api`, `data-product`.
- Fetches brand theme and feature flags from `GET /v1/brand/public`.
- Opens a Shadow-DOM modal so host-page CSS cannot affect it.
- Uses the same `@merfee/tryon-client` as the React storefront.
- Never stores tokens in `localStorage`; session lives in memory.

Expected host-page integrations:

| Platform | Mechanism |
|---|---|
| Shopify | Theme app extension block + app proxy for session |
| Custom site | Script tag + `data-*` attributes |
| Headless / SPA | `import { createTryOn } from '@merfee/tryon-client'` |

---

## 6. Contract rules

- Every request body and callback is validated with a zod schema from
  `packages/contracts`. Handlers do not parse ad hoc.
- Additive fields are allowed without a version bump; removing or renaming a
  field requires `/v2`.
- Errors always have `{ error: string, …detail }`; never a bare string.
- Idempotency is required on job creation and video trigger.
- No endpoint returns a permanent media URL.
