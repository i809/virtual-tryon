# Stack — Merfee VTON v2

Every entry states why it is here and whether its licence was checked. Model
licences were verified from the model card or `LICENSE` file; the date and
source are recorded in `DECISIONS.md`.

---

## 1. Application stack

| Layer | Choice | Version target | Licence | Why |
|---|---|---|---|---|
| Storefront | React | 18.3 | MIT | Already in repo; no reason to migrate |
| Build | Vite | 5.x | MIT | Already in repo |
| Styling | Tailwind CSS | 3.4 | MIT | Already in repo; brand theming via CSS variables |
| Routing | react-router-dom | 6.x | MIT | Already in repo |
| Embed widget | Preact + Shadow DOM | 10.x | MIT | Same core as React client, ~4 KB, no style leakage into host page |
| API | Express | 4.19 | MIT | Already in repo; v2 keeps it, adds structure |
| Validation | zod | 3.x | MIT | One schema source for HTTP bodies, callbacks, and shared types |
| Jobs DB | PostgreSQL | 16 | PostgreSQL | Transactions, `FOR UPDATE SKIP LOCKED`, JSONB |
| DB client | `pg` | 8.x | MIT | Already in repo |
| Catalogue/users | MongoDB | 7 | SSPL (server) | Already in repo; catalogue documents are schemaless-ish per brand |
| ODM | Mongoose | 8.x | MIT | Already in repo |
| Media | Cloudflare R2 | — | commercial service | S3 API, no egress fee, private buckets |
| Auth | JWT (`jsonwebtoken`) + opaque shopper sessions | 9.x | MIT | Already in repo |
| Logging | pino | 9.x | MIT | Structured JSON, redaction built in |
| Metrics | prom-client | 15.x | Apache-2.0 | `/metrics` per deployment |
| Tracing | OpenTelemetry SDK | 1.x | Apache-2.0 | Optional export; off by default in dev |

New dependencies are limited to `zod`, `pino`, `prom-client`, `preact`, and the
OTel SDKs. Everything else already exists in the repository.

---

## 2. Compute stack

| Layer | Choice | Notes |
|---|---|---|
| GPU host | Modal | $30 credit; scale-to-zero; per-second billing |
| GPU class (image) | L40S 48 GB | Qwen-Image-Edit at fp8 fits comfortably; A10G works for dev |
| GPU class (video) | L40S 48 GB dev / A100 80 GB for 14B | 5B runs on 24 GB |
| Inference host | ComfyUI (pinned commit) | Graph JSON is versioned in `services/gpu/graphs/` |
| Runtime | Python 3.11 + PyTorch 2.x (CUDA 12.x) | Pinned in the Modal image |
| Serving | FastAPI + uvicorn inside the container | Thin wrapper; ComfyUI runs as a subprocess |
| Weight cache | Modal Volume | Avoids re-downloading 20–60 GB per cold start |

ComfyUI is used because the models we chose ship ComfyUI-first: the multi-garment
try-on LoRA, Wan 2.2, and Wan Animate 2 all have native nodes. Reimplementing
those graphs in raw diffusers would be maintenance with no accuracy gain.

The container is the unit of versioning. `services/gpu/IMAGE_TAG` records the
image digest; each job stores the tag it ran on.

---

## 3. Models

### 3.1 Image (try-on anchor)

| Model | Role | Params | Licence | Status |
|---|---|---|---|---|
| **Qwen-Image-Edit-2511** | Base editing model; receives person + garment and produces the try-on | ~20B | **Apache-2.0** | ✅ verified |
| **FoxBaze/Try_On_Qwen_Edit_Lora_Alpha** | Multi-garment try-on behaviour on top of Qwen-Edit | LoRA | **Apache-2.0** (`license: apache-2.0` in model README) | ✅ verified |
| FASHN VTON v1.5 | Fast baseline / fallback | ~1B | Apache-2.0 | ✅ verified; quality rejected as primary |

Notes:

- Qwen-Image-Edit-2511 at bf16 is ~40 GB of weights; fp8 brings it to ~20 GB,
  which is why L40S 48 GB is the target. GGUF variants exist but degrade
  garment text and fine detail, so they are a fallback for local dev only.
- The LoRA is trained for multi-garment composition; it is the piece that makes
  "shirt + trousers in one pass" work. Without it the base model edits one
  region well and drifts on the second.
- Licence obligation: keep the Apache-2.0 `NOTICE` and `LICENSE` alongside the
  weights and in the model manifest we ship. No attribution is required in the
  shopper UI.

### 3.2 Video

| Model | Role | Params | Licence | Status |
|---|---|---|---|---|
| **Wan 2.2 TI2V-5B** | Development and low-cost I2V | 5B | **Apache-2.0** | ✅ verified; **chosen for dev** |
| **Wan 2.2 I2V-A14B** | Accuracy challenger | 2×14B MoE | **Apache-2.0** | ✅ verified |
| **Wan Animate 2** | Identity-preserving motion transfer from the try-on image | — | **Apache-2.0** (raw `LICENSE`) | ✅ verified; candidate for production |
| HunyuanVideo 1.5 | Challenger | 8.3B | Tencent Community Licence | ⚠️ **not licensed for EU / UK / South Korea** |
| LTX-2.5 | Challenger | 22B | LTX Community Licence | ⚠️ paid licence at ≥ $10M annual revenue |
| MiniMax H3 | External quality reference only | — | H3 Community Licence | ⚠️ excluded: EU, UK, South Korea, **USA**; written authorisation above $20M revenue; UI attribution required |

Decision: **develop on Wan 2.2 5B**. Wan alone is not sufficient for identity
stability over a clip — plain I2V drifts face and garment. Production therefore
adds Wan Animate 2 (motion transfer instead of free-form I2V) and temporal QA.
The final model is picked by bake-off on the metrics in `OBSERVABILITY.md`, not
by reputation.

Wan Animate 2's parameter count and VRAM are left blank on purpose: they are
measured when the model is integrated (Phase 7 pre-task) and recorded here then,
rather than guessed now.

HunyuanVideo 1.5, LTX-2.5 and MiniMax H3 are excluded from the default build
because of territory or revenue conditions. They can be enabled per brand only
when the brand's territory and revenue band qualify (`brand_config.territory`,
`brand_config.revenueBand`) — those fields exist precisely so the check is
possible and auditable.

### 3.3 QA models

| Purpose | Choice | Licence | Status |
|---|---|---|---|
| Garment similarity | DINOv2 (ViT-S/14) | Apache-2.0 | ✅ |
| Garment/text semantic similarity | CLIP ViT-B/32 | MIT | ✅ |
| Perceptual distance | LPIPS (AlexNet) | BSD-2-Clause | ✅ |
| Silhouette agreement | SAM 2 (SegAnything v2) masks | Apache-2.0 | ✅ |
| Face similarity | ArcFace embedding (development) | ⚠️ **model weights are non-commercial** in the common InsightFace zoo | **DEV ONLY — production swap required, see below** |

**Face verification: ArcFace in development, open-licence model in production.**
The ArcFace *code* is permissively licensed, but the widely copied InsightFace
pretrained weights (`buffalo_l` and friends) are released for non-commercial
research use. Development keeps the current ArcFace setup unchanged so the
pipeline and thresholds can be built and evaluated now; it is never enabled in a
production deployment.

Before production:

1. Choose a face-embedding model whose licence permits commercial use and is
   self-hostable (an open-licence model, or one we train on licensed data).
2. Record it in `packages/contracts/models.json` with its licence and source.
3. Swap it behind the same `faceSimilarity(faceA, faceB) → number` interface.
4. **Recalibrate the threshold.** Embedding spaces are not comparable across
   models; the 0.55 cosine default is valid only for ArcFace.
5. Re-run the identity eval cases and record the new baseline.

The CI licence check rejects a production config that still points at the
non-commercial ArcFace weights. Development config is allowed to use them.
`DECISIONS.md` D20 records the path.

---

## 4. Catalogue adapter

One interface, three implementations. The pipeline only ever sees the
normalised shape.

```ts
interface CatalogProvider {
  list(query: { category?: string; cursor?: string }): Promise<Page<Product>>;
  get(externalId: string): Promise<Product | null>;
  match(attrs: GarmentAttrs): Promise<Product[]>;   // used for companion suggestions
}

type Product = {
  externalId: string;
  name: string;
  category: string;            // Shirt | Trousers | Dress | …
  productType: string;         // shirt | t-shirt | trousers | overshirt | dress
  color: string | null;
  pattern: string | null;
  formality: 'casual' | 'smart' | 'formal' | null;
  images: string[];            // front, back, detail
  flatImage: string | null;    // isolated garment shot when available
  sizeChart: Record<string, Record<string, number>>;
  variants: { size: string; available: boolean }[];
};
```

| Adapter | Used for | Source |
|---|---|---|
| `LocalProvider` | Development | `v2/catalog/collection_merfee/` (product JSON + images) |
| `ShopifyProvider` | Brand deployments | Shopify Admin GraphQL API |
| `FeedProvider` | Any other site | JSON/CSV sync into MongoDB |

The normaliser also fills the fields the current catalogue lacks — `color`,
`pattern`, `formality` — because companion selection needs them. Missing values
are inferred once at sync time and stored, never guessed per request.

---

## 5. Deliberately not used

| Rejected | Why |
|---|---|
| n8n for orchestration | Unauthenticated webhooks, no typed contracts, SQL built by string interpolation, hard to test |
| fal.ai / Kling | Paid API; violates the self-hosted constraint |
| FASHN hosted API | Same |
| FLUX.1 Kontext dev | Non-commercial licence |
| Serverless GPU with cold weights per call | Cold-start dominates cost; a volume plus scale-to-zero is cheaper |
| A microservice per stage | The pipeline is one container's job; splitting adds network hops for no isolation benefit |
| Shared multi-tenant database | Contradicts the per-brand isolation promise; `brand_id` is kept for future consolidation only |

---

## 6. Verification commands

Checks that must pass before a release:

```bash
# Licences: every model manifest entry has a licence and a source URL
node packages/contracts/scripts/verify-model-licences.mjs

# API and shared types agree
npm -w packages/contracts test

# Job state machine has no illegal transitions
npm -w packages/job-state test

# GPU graph smoke test on a fixed pair (one image, one 2 s video)
modal run services/gpu/smoke.py --fixture evals/fixtures/pair-001

# Eval regression against the pinned baseline
npm -w evals run compare -- --against baseline.json
```
