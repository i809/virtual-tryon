# Deployment — Merfee VTON v2

One brand = one deployment. The deployment is reproducible from a manifest plus
secrets; nothing is configured by hand in a dashboard without being recorded.

All paths in this document are relative to `v2/`, the project root for the v2
codebase (`DECISIONS.md` D31).

```
Brand manifest (infra/brands/<slug>/brand.yaml)
        │
        ├── Vercel project      storefront + embed CDN
        ├── Railway service     API + worker + cleanup
        ├── Postgres            jobs, quotas, events
        ├── MongoDB Atlas       catalogue, brand config
        ├── Cloudflare R2       private media bucket
        └── Modal               shared workspace, brand prefix + secret
```

Development uses a single brand (`merfee`) with `LocalProvider`. A second brand
is added by copying the manifest and running the provisioning script — not by
branching the code.

---

## 1. Manifests

`infra/brands/merfee/brand.yaml`

```yaml
slug: merfee
display_name: Merfee
domain: merfee.in
territory: IN                 # gates model licences that are territory-limited
revenue_band: lt_10m          # lt_10m | gte_10m_lt_20m | gte_20m; gates LTX-2.5 and H3
tier: dedicated               # dedicated | shared-compute

api:
  region: bom1
  instance: starter
  min_replicas: 1
  max_replicas: 2

database:
  provider: railway           # or neon
  region: ap-south-1

storage:
  provider: r2
  bucket: merfee-tryon
  prefix: t/merfee/

catalog:
  source: local               # local | shopify | feed
  path: catalog/collection_merfee   # relative to v2/

models:
  image: qwen-image-edit-2511
  lora: foxbaze-try-on-qwen-edit-lora-alpha
  video: wan2.2-ti2v-5b       # dev pin; changed only by release

retention:
  inputs_hours: 168
  outputs_days: 90
  logs_days: 90

features:
  video: true
  reference_look: true
  companion_prompt: true
```

The manifest is the source of truth for brand differences. Provisioning is the
only writer of the `brand_config` document in MongoDB; the API reads that
projection and never writes it. Environment variables carry secrets, not
behaviour. `brand:check` diffs the manifest against the stored projection and
fails on drift, so a hand-edited database row cannot silently diverge from what
is deployed.

---

## 2. Environments

| Environment | Storefront | API | DB | Modal |
|---|---|---|---|---|
| Local | Vite dev server | `node server.js` | Docker Postgres + local Mongo | none (fixtures) |
| Preview | Vercel preview | Railway preview | branch DB | shared, dev prefix |
| Production | Vercel | Railway | dedicated | shared workspace |

Local development never calls Modal by default. `GPU_MODE=fixtures` replays
recorded outputs so the UI work does not burn credit. `GPU_MODE=modal` is opt-in.

---

## 3. Environment variables

Secrets live in Railway and Vercel project settings. `.env` files are local only
and git-ignored (the current repo tracks seven of them — see `SECURITY.md`).

| Variable | Where | Purpose |
|---|---|---|
| `NODE_ENV` | API | runtime mode |
| `PORT` | API | server port |
| `DATABASE_URL` | API | Postgres |
| `MONGO_URI` | API | Atlas |
| `JWT_SECRET` | API | shopper sessions |
| `API_KEY_PEPPER` | API | hashing brand keys |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | API | signing + reads |
| `R2_BUCKET`, `R2_PREFIX` | API | storage scope |
| `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` | API | dispatch |
| `COMPUTE_SECRET` | API + Modal | HMAC for job tokens and callbacks |
| `WEBHOOK_SECRET` | API | signing brand webhooks |
| `BRAND_ID` | API | this deployment's identity |
| `BRAND_CONFIG_PATH` | API | manifest path |
| `GPU_MODE` | API | `fixtures` \| `modal` |
| `RETENTION_INPUT_HOURS`, `RETENTION_OUTPUT_DAYS` | API | cleanup job |
| `METRICS_TOKEN` | API | protects `/metrics` |
| `VITE_API_URL`, `VITE_BRAND` | Storefront | build-time API base |
| `PLATFORM_KEY` | API | platform metrics pull |

Validation runs at boot: a missing or malformed variable exits with a non-zero
status and a message naming the variable. The process must never start in a
half-configured state.

---

## 4. Railway (API)

- Build: `npm ci && npm run build --workspace @merfee/api`, start: `node dist/server.js`.
- Healthcheck: `GET /healthz`, 30 s interval, 3 failures.
- Graceful shutdown: on `SIGTERM`, stop accepting connections, finish in-flight
  HTTP requests, release queue claims (mark `pending` again), close the PG pool,
  then exit. Hard timeout 25 s.
- `trust proxy` enabled; rate limiting keys on the forwarded client IP.
- Request timeout: 30 s for normal routes; job creation is fast because it does
  not wait on GPU.
- A separate `worker` process runs the dispatcher and the cleanup job. It scales
  independently of the API and can be paused without affecting reads.
- Migrations run as a release step, once, before the new version starts
  (`npm run migrate`), and are idempotent.

Two Railway services per brand: `api` and `worker`. They share the image and the
database, and nothing else.

## 5. Vercel (storefront + embed)

- Storefront: SPA build, `apps/storefront/vercel.json` with a real SPA fallback
  (`{"rewrites":[{"source":"/(.*)","destination":"/index.html"}]}`). The legacy
  storefront config is gone with v1 (D30) and is not carried into v2.
- Embed: `v1/tryon.js` published to a versioned CDN path. The file name includes
  the major version, so an old embed keeps working.
- Runtime config: because Vite bakes env at build time, brand values are injected
  at runtime via `/config.js` generated by an edge function from `BRAND_ID`, or
  by reading `data-*` attributes on the script tag. One build serves every brand.
- No `/api` proxy in production. The storefront calls the brand API by absolute
  URL from `/config.js`.

## 6. Cloudflare R2

- Private bucket per brand, created by the provisioning script.
- CORS: `PUT` allowed only from the brand's registered origins; `GET` not needed
  because reads are signed.
- Lifecycle rules: abort incomplete multipart uploads after 1 day; expire
  `t/{brand}/tmp/` after 1 day; expire objects per retention as a backstop.
- One API token per brand, scoped to that bucket. The GPU container gets a
  separate token scoped to `t/{brand}/`.

## 7. Modal (shared workspace)

```
services/gpu/
├── app.py              # Modal app: image() and video() functions
├── Dockerfile          # ComfyUI + nodes + python deps, pinned
├── graphs/
│   ├── image_single.json
│   ├── image_multi.json
│   └── video_wan5b.json
├── weights.py          # download + checksum into a Modal volume
└── smoke.py            # fixed fixture, asserts output exists and scores pass
```

- One Modal workspace for the platform. Per-brand isolation is by job token and
  storage prefix, not by workspace.
- `min_containers = 0` in development; a warm pool is a per-environment flag.
- Volumes: `weights-v1` (read-mostly), `tmp-<brand>` only if a graph needs local
  scratch larger than container disk.
- Timeouts: image 10 min, video 30 min. Anything longer is a bug, not a slow job.
  The watchdog margin is 2 minutes on top of these (`OBSERVABILITY.md` §4).
- The image digest is recorded in `services/gpu/IMAGE_TAG` and written directly
  to `tryon_jobs.image_digest` at job creation; the graph hash goes to
  `tryon_jobs.graph_hash`. `workflow_version` stays the `pipeline_config`
  version. No field is derived "indirectly".

Deploy:

```bash
modal deploy services/gpu/app.py
modal run services/gpu/smoke.py --fixture evals/fixtures/pair-001
```

A release is not promoted to a brand until the smoke test and the eval
regression both pass.

## 8. Provisioning a new brand

```bash
./infra/scripts/provision-brand.sh infra/brands/client-b/brand.yaml
```

The script, in order:

1. Creates the Railway project and the two services from the shared image.
2. Creates the Postgres database and runs migrations.
3. Creates the Atlas database, the catalogue collections, and syncs
   `brand_config` from the manifest (the only writer).
4. Creates the R2 bucket, CORS, lifecycle rules, and two scoped tokens, then
   applies the manifest's retention values and verifies the lifecycle rules.
5. Creates the Vercel project and wires the domain.
6. Creates the Shopify app, app proxy and theme app extension for the brand,
   storing the credentials in the brand's secret set. If the Partner API cannot
   automate a step, the script prints the exact manual step and records it in
   the manifest as `shopify.manual_step_done: true` rather than pretending.
7. Generates secrets (`JWT_SECRET`, `COMPUTE_SECRET`, `WEBHOOK_SECRET`,
   `API_KEY_PEPPER`) and writes them to the platform secret store, never to disk.
8. Runs `brand:check` (manifest vs `brand_config` projection).
9. Registers the brand in the platform fleet registry.
10. Runs `GET /healthz` and one fixture job end to end.
11. Prints the brand's API URL, embed snippet, and admin key (once).

It is idempotent: re-running it converges, and it refuses to overwrite an
existing secret.

## 9. Rollout and rollback

| Change | Rollout |
|---|---|
| API code | Deploy to `merfee` first; if health and error rate are clean for 30 min, deploy the fleet |
| Model or graph version | New `pipeline_config` row, `active = false`; run eval; flip the flag for one brand; then fleet |
| Schema | Expand (add columns/tables) → deploy code that writes both paths if needed → verify → contract in a later release |
| Prompt or threshold change | Same as model version: it is a versioned config row, not a code edit |

Rollback is always a flag or a redeploy of the previous image; no data migration
runs backwards. A model rollback keeps the old config row and re-activates it.

## 10. Operational checks

Run before declaring a deployment healthy:

```bash
curl -fsS $API/healthz
curl -fsS -H "X-Api-Key: $KEY" $API/v1/usage
curl -fsS -H "X-Platform-Key: $PKEY" $API/metrics | head
# one fixture job
curl -fsS -X POST $API/v1/tryon -H "Idempotency-Key: $(uuidgen)" … 
# then poll to image_ready
```

Expected: `healthz` 200, usage matches the manifest limits, a fixture job reaches
`image_ready`, the signed image URL opens, and one video reaches `video_ready`
or `video_failed` with a recorded reason.
