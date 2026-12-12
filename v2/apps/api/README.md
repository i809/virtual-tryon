# Control plane API

Express service that owns job state, quotas and the dispatch queue for one brand.
This is the first slice: it runs end to end with a real Postgres and a fixture
compute backend, so the job lifecycle is provable without a GPU.

Paths are relative to `v2/`.

---

## What is implemented

```
POST /v1/session               issue a shopper session (dev: any external id)
POST /v1/tryon                validate, decide the plan, consume quota, enqueue
GET  /v1/jobs/:id             job state, products, asset keys, scores
POST /v1/jobs/:id/video       idempotent video retry / upgrade
GET  /v1/history              the shopper's jobs
POST /internal/jobs/:id/result  HMAC callback from the GPU worker
GET  /healthz
```

- Postgres schema: users, quotas, pipeline config, jobs, events, dispatch queue
  (`src/migrations/001_init.sql`).
- Queue claim with `FOR UPDATE SKIP LOCKED` (`src/dispatch.js`).
- Forward-only state machine and plan rules from `@merfee/job-state`.
- Idempotent job creation and video trigger; quota consumption in the same
  transaction; evented refunds.
- Local catalogue from `v2/catalog/collection_merfee/` via `@merfee/catalog`.
- `FixtureCompute` completes a dispatched job in-process by calling the same
  result handler the HTTP callback uses.

## What is deliberately not here yet

| Gap | Why |
|---|---|
| R2 presigning, uploads, signed media URLs | Needs real R2 credentials; next slice |
| Modal compute dispatch | `GPU_MODE=modal` refuses to start until presigning exists |
| Brand API keys / admin auth | Shopper sessions only for now |
| Webhooks to brand systems | Needs the delivery table + worker |
| Retention cleanup, watchdog | Planned in `ROADMAP.md` Phase 0/5 |
| Metrics endpoint | Planned Phase 7 |

## Run it locally

```bash
# a Postgres you can throw away
initdb -D /tmp/merfee-pg -U postgres --auth=trust
pg_ctl -D /tmp/merfee-pg -o "-p 55432" start
createdb -h 127.0.0.1 -p 55432 -U postgres merfee

export DATABASE_URL=postgres://postgres@127.0.0.1:55432/merfee
export SESSION_SECRET=$(openssl rand -hex 32)
export COMPUTE_SECRET=$(openssl rand -hex 32)

npm -w @merfee/api run migrate
npm -w @merfee/api start        # terminal 1
npm -w @merfee/api run worker   # terminal 2
```

`GPU_MODE` defaults to `fixtures`. The worker claims queue rows and completes
them through `FixtureCompute`, so a created job reaches `image_ready` (and
`video_ready` for `image+video`) without Modal.

## Test

```bash
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/merfee npm -w @merfee/api test
```

Each test file creates its own schema, runs the migration there, and drops it.
Without `TEST_DATABASE_URL` the API tests cannot run; they do not silently pass.

The tests cover: job creation, quota consumption, idempotency (same key, same
body vs different body), companion prompt, quota exhaustion, cross-shopper 404,
callback signature rejection, duplicate callbacks, auto video enqueue, video
idempotency, queue claim under concurrency, and dispatch failure → dead-letter →
refund.
