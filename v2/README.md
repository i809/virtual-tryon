# Merfee VTON v2

Self-hosted virtual try-on for fashion brands. A shopper uploads a full-body photo
(and optionally a face photo), picks garments, and gets a try-on image followed by
a short video generated from that image.

**Status:** implementation started. The design docs are complete and authoritative. What exists: `packages/job-state` (state machine + plan rules, tested), `packages/catalog` (local catalogue adapter, tested), `services/gpu` (Modal app, pinned ComfyUI image, Qwen-Edit and Wan 2.2 graphs, CPU-validated), and `apps/api` (control plane core against Postgres with a fixture compute backend, tested). What has not run: the GPU smoke test (needs Modal credentials and weights) and any real R2 upload. Everything else in `ROADMAP.md` is still ahead.

---

## What v2 is

- **Self-hosted models.** Qwen-Image-Edit-2511 with a multi-garment try-on LoRA
  for the image; Wan 2.2 for video. No paid inference APIs.
- **Accuracy first.** Face and body preserved, garment reproduced faithfully;
  speed is optimised only after those hold.
- **One deployment per brand.** Same codebase, separate Railway service,
  Postgres, Mongo, R2 bucket, Vercel project and secrets. Shared GPU compute with
  per-brand scoping.
- **Works on any site.** A shared client library and embed widget; the local
  catalogue is only a development source.

It replaces the n8n + fal.ai/Kling pipeline in the repository root.

---

## Read in this order

| Document | Answers |
|---|---|
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Planes, per-brand isolation, request lifecycle, invariants, failures |
| [`STACK.md`](STACK.md) | Every runtime, model, licence and why it is there |
| [`PIPELINE.md`](PIPELINE.md) | The ten stages, decision rules, prompts, QA gates |
| [`DATA_MODEL.md`](DATA_MODEL.md) | Tables, states, R2 layout, retention, migration |
| [`API.md`](API.md) | Endpoints, errors, webhooks, embed contract |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Manifests, env vars, Railway/Vercel/Modal/R2, provisioning |
| [`SECURITY.md`](SECURITY.md) | Threat model, tenant isolation, privacy, secrets, licence gates |
| [`OBSERVABILITY.md`](OBSERVABILITY.md) | Metrics, dashboards, eval suites, bake-off protocol, alerts |
| [`DECISIONS.md`](DECISIONS.md) | Why each choice was made, and what it rules out |
| [`ROADMAP.md`](ROADMAP.md) | Phases 0–8 with acceptance checks |
| [`AGENTS.md`](AGENTS.md) | Working rules for agents editing this codebase |

---

## The short version

```
Shopper → storefront / embed
        → brand API (Express, Postgres queue)
        → shared Modal GPU (Qwen try-on → QA → image)
        → Wan video from the accepted image (→ temporal QA)
        → signed URLs back to the storefront
```

Rules that shape everything:

1. Reference look replaces all visible garment categories. Never mix.
2. Flat garment → ask for a companion from the catalogue. Dress/one-piece → no ask.
3. The control plane is the only writer of job state.
4. Video is optional and derived from the accepted image.
5. No image data in logs, no public media URLs, no cross-brand access.

---

## Development setup (target)

This section describes the layout the code will have. It does not run yet.

```bash
# install
npm install

# local services
docker compose up -d postgres mongo

# api + storefront
npm run dev

# evals (CPU only)
npm run test:rules
```

`GPU_MODE=fixtures` replays recorded outputs so UI work does not spend Modal
credit. `GPU_MODE=modal` requires `modal token new` and the secrets listed in
`DEPLOYMENT.md` §3.

---

## Historical documents

These describe the previous pipeline. They are kept for provenance and are **not**
authoritative:

- `../merfee_pipeline.md`
- `../DEPLOYMENT_PLAN.md`
- `../CHANGELOG_v0.1.md`
- `../docs/PROJECT.md`
- `../workflows/` (n8n definitions)
