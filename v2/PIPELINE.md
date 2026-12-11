# Pipeline — Merfee VTON v2

The pipeline turns three inputs into two outputs, in a fixed order:

```
inputs    face photo (optional) · full-body photo (required) · garment(s) · reference look (optional)
outputs   try-on image  →  video generated from that image
```

Every stage below has one owner, an explicit input and output, and a defined
failure. Stages do not reach into each other's data; they pass artifacts.

---

## 1. Stage map

```
S0  Ingest        validate, normalise, store private, mint asset keys
S1  Understand    person segmentation · pose · garment analysis · reference analysis
S2  Decide        look-override · companion requirement · single vs multi-garment plan
S3  Prepare       person canvas, garment crops/masks, conditioning, prompt build
S4  Generate      Qwen-Image-Edit-2511 + try-on LoRA, sequential garment passes
S5  Refine        garment-region second pass, face/hand composite, colour & light match
S6  QA            garment, silhouette, face, artifact scores → pass / retry / fail
S7  Publish       upload image, state → image_ready, signed URL to storefront
S8  Video         Wan 5B (dev) / Animate 2 (prod candidate) from the accepted image
S9  Temporal QA   per-frame drift → trim or regenerate
S10 Publish       upload video, state → video_ready
```

S0–S3 run on CPU (in the API or the Modal container's CPU stage). S4–S6 and
S8–S9 run on GPU. S7 and S10 are control-plane actions.

---

## 2. S0 — Ingest

Validation, before any GPU time is spent:

| Check | Rule | Failure |
|---|---|---|
| Format | JPEG/PNG/HEIC/WebP, ≤ 15 MB each | 415 |
| Body photo | Exactly one person detected, ≥ 60% of frame height, head and feet visible or recoverable | 422 `body_not_full` |
| Body photo quality | Laplacian variance above threshold; not a screenshot of a screenshot | 422 `body_blurry` |
| Face photo | Exactly one face, ≥ 200 px between eyes | 422 `face_unusable` (or drop face and continue) |
| Garment | At least one image; flat shot preferred | 422 |
| Consent | Explicit accept recorded with timestamp and policy version | 403 |

A face photo is optional. When absent, the face comes from the body photo and
the face-QA gate is skipped rather than failed.

Assets are stored under the brand's prefix with server-generated keys:

```
t/{brand_id}/inputs/{job_id}/body.{ext}
t/{brand_id}/inputs/{job_id}/face.{ext}
t/{brand_id}/inputs/{job_id}/garment-{n}.{ext}
t/{brand_id}/inputs/{job_id}/reference.{ext}
t/{brand_id}/outputs/{job_id}/image.png
t/{brand_id}/outputs/{job_id}/video.mp4
```

---

## 3. S1 — Understand

| Task | Method | Output |
|---|---|---|
| Person segmentation | SAM 2 | person mask, background removal for the canvas |
| Pose + body landmarks | DWPose / MediaPipe (CPU fallback) | keypoints, body box, height estimate |
| Existing garment segmentation | SAM 2 with text prompts, then category classify | list of `{category, mask, confidence}` already worn |
| Garment analysis | category, colour (Lab), pattern, sleeve length, fit | `GarmentAttrs` |
| Garment isolation | background removal + bounding crop + optional straighten | clean garment reference for conditioning |
| Reference analysis (if supplied) | person + garment segmentation on the reference | `{look: true, categories: [top, bottom, shoes…]}` |

Garment isolation matters. The current pipeline sends the full product photo —
model, pose, background and all — and the model copies the reference pose. v2
conditions on the garment only: masked crop, neutral background, straight-on or
mannequin shot.

The pipeline receives garments already resolved by the API from the per-item
union (`catalog` | `upload`): a catalogue item carries its product images and
metadata, an upload carries its R2 key and declared category. There is no
separate product list and no precedence rule at this layer.

If a flat image is unavailable, the product photo is segmented, the person is
removed, and the garment is warped to a front-facing template. The job records
which path was used (`garment_source: flat | segmented | raw`).

---

## 4. S2 — Decide

This stage is pure logic; it must be testable without a GPU.

```
if reference is a person wearing a look:
    plan = replace every visible category in the reference
    ignore the shopper's existing clothing entirely
    if the reference's categories do not match the catalogue selection → use the reference
elif every selected garment is one-piece (dress, jumpsuit, coat-dress):
    plan = single-pass full-body try-on
elif the selection covers top and bottom:
    plan = multi-garment: bottoms, then top, then outer layer
else (flat shirt only, or flat trousers only):
    require a companion from the catalogue
    → 409 { action: "needs_companion", suggestions: [...] }
```

Rules, stated plainly:

1. **Reference look wins.** If the reference shows a model in a full outfit, all
   visible garment categories are replaced by that outfit. We never mix the
   reference's top with the shopper's own trousers.
2. **Flat garment needs a companion.** A shirt alone, or trousers alone, prompts
   the shopper to pick the other half. Suggestions come from `CatalogProvider.match`
   using colour, pattern, formality and category.
3. **One-piece needs no companion.** Dresses and jumpsuits go straight to
   generation.
4. **Outer wear is last.** Overshirts, jackets and coats are applied after the
   base layer so they occlude correctly.
5. **Bottoms before tops.** Trousers establish the waist line; shirts can then be
   tucked or left out consistently.

Each decision is recorded on the job (`plan`, `decided_reason`) so a failed
result can be explained.

---

## 5. S3 — Prepare

Outputs consumed by S4:

- `person_canvas` — background removed, padded to the model's aspect, inpainting
  mask covering the regions to be replaced.
- `garment_refs[]` — isolated garment images with optional masks.
- `prompt` — constructed from attributes, not free text from the shopper.
- `negative_prompt` — fixed list (extra limbs, distorted hands, warped text,
  logo scrambling, changed skin tone, altered background).

Prompt skeleton (one pass per garment):

```
positive: "{category}, {colour}, {pattern}, {fit} fit, worn by the person,
           natural drape and folds, correct occlusion, photorealistic fabric
           texture, matching scene lighting, same pose and body proportions"
negative: "extra fingers, deformed hands, warped collar, melted buttons,
           changed face, changed hairstyle, different person, cartoon, cgi,
           text artifacts, logo distortion, mismatched lighting, colour cast"
```

The shopper's attributes are inserted from structured fields. Raw shopper text
never reaches the prompt, which removes a prompt-injection surface and keeps
outputs consistent.

---

## 6. S4 — Generate

Base: Qwen-Image-Edit-2511, fp8, 20–28 steps, CFG ~4.0, resolution chosen so the
target garment region is at least 768 px on its long edge.

Sequential passes, each conditioned on the previous result:

```
pass 1  bottoms   (if planned)
pass 2  top       (if planned)
pass 3  outer     (if planned)
pass 4  dress     (single-pass instead of 1–3 for one-piece)
```

Multi-garment drift compounds, so each pass runs S6's garment checks on its own
region before the next pass starts. A pass that fails twice aborts the job with
the failing region named; it does not silently continue.

Colour fidelity is handled explicitly: the prompt names the garment colour from
the Lab sample, and S5 corrects residual cast by matching the garment region's
chrominance to the reference crop.

---

## 7. S5 — Refine

| Step | Purpose |
|---|---|
| Garment-region second pass | Re-run at higher resolution on the garment bounding box only (inpaint, low denoise) to restore seams, buttons, text |
| Face composite | Paste the original face (and hair silhouette) back with feathered blending when the generated face drifts; re-light to match |
| Hand repair | Local inpaint when hands are in frame and scored poorly |
| Colour match | Histogram/chrominance transfer from garment reference to garment region |
| Grain/lighting match | Global tone curve to the input body photo |

The face composite is the strongest identity safeguard and is cheap. It is
skipped only when the generated face already passes the identity threshold.

---

## 8. S6 — QA gates

Scores are computed on the accepted candidate, stored on the job, and used for
evals whether the job passes or fails.

| Metric | What it measures | Default threshold | Gate |
|---|---|---|---|
| Garment DINO similarity | Does the output garment look like the product | ≥ 0.75 | yes |
| Garment CLIP similarity | Category + colour + pattern agreement | ≥ 0.85 | yes |
| Silhouette IoU | Output garment mask vs expected shape from size/fit | ≥ 0.80 | yes |
| Face identity | Output face vs input face | ≥ 0.55 (ArcFace cosine, development) | yes in dev; production threshold set after the licence-clean model swap |
| LPIPS vs input body | Person preserved outside the garment region | ≤ 0.25 | yes |
| Artifact score | Hand/face/text detector heuristics | pass/fail | yes |

Outcomes:

- **pass** → S7.
- **soft fail** (one metric just outside threshold) → one retry with the fallback
  configuration (higher steps, stronger garment conditioning, face composite on).
- **hard fail** (garment wrong category, person changed, artifacts) → `failed`
  with `failure_reason` and scores attached; quota refunded.

Thresholds live in `pipeline_config`, versioned with `workflow_version`, so a
change is measurable against the eval set rather than a guess. The values above
are the documented defaults; the config row is the runtime source.

**Suite acceptance (end-to-end goal).** On the golden set, ≥ 80% of cases pass
all gates and no case has a hard failure (person changed, wrong category). This
is the number that says "the product works", as opposed to "this metric is above
its threshold". It is versioned with the thresholds and raised deliberately as
quality improves.

---

## 9. S7 — Publish image

Upload `image.png`, write `assets`, transition `qa → image_ready`, emit
`job.image_ready`, and return a signed URL valid for 15 minutes. The storefront
shows the image immediately, and only then offers video.

---

## 10. S8 — Video

Input: the **accepted try-on image**, never the raw body photo. This is what keeps
the video consistent with the image the shopper already approved.

| Mode | Model | Use |
|---|---|---|
| `i2v` | Wan 2.2 TI2V-5B | development, budget runs, short clips |
| `i2v-hq` | Wan 2.2 I2V-A14B | accuracy candidate for production |
| `animate` | Wan Animate 2 | identity-preserving motion from a driving clip |

Defaults: 3–5 s, 24 fps, 480p while developing, 720p for demos and production.
Motion comes from a small library of neutral driver clips (turn, step, fabric
movement) rather than a free-form prompt, because unconstrained I2V invents
camera motion and drifts the face.

When the job's mode is `image+video`, the control plane enqueues S8 automatically
as soon as the image reaches `image_ready`. `POST /v1/jobs/:id/video` is the
retry path and the way to add video to an `image` job later; the idempotency key
prevents a manual trigger from racing the automatic one.

Prompt skeleton:

```
"{person} wearing {garment description}, subtle natural movement,
 fabric shifting with the body, stable camera, consistent face and hair,
 consistent garment colour and pattern, studio lighting"
```

Video is optional and independently retryable. `POST /v1/jobs/:id/video`
re-runs S8 from a stored accepted image.

---

## 11. S9 — Temporal QA

Per-frame, sampled every 4th frame plus the first and last:

| Check | Rule |
|---|---|
| Face drift | identity score vs the anchor image must not drop more than 0.10 below the anchor's score |
| Garment drift | CLIP garment similarity must stay above its threshold across frames |
| Flicker | frame-to-frame LPIPS must stay below a flicker ceiling |
| Anatomy | hand/limb detector per frame |

Remedies, in order: trim the clip to the stable segment; regenerate with a lower
motion preset; switch to Animate 2 with the neutral driver; fail the video but
keep the image.

---

## 12. State machine

```
queued
  → preprocessing
  → generating
  → qa
  → image_ready
  → video_queued
  → video_generating
  → video_qa
  → video_ready

any active state → failed
image_ready      → video_failed      (image stays available)
```

Rules:

- Forward only. A duplicate callback records an event and changes nothing.
- The control plane performs every transition. The dispatcher moves
  `queued → preprocessing` on claim and `image_ready → video_queued` when it
  enqueues video; Modal only reports results and never writes a state.
- Every transition carries `stage`, `reason`, `workflow_version`, `duration_ms`.
- `failed` and `video_failed` are terminal for that artifact; the other artifact
  is unaffected.
- `image_ready → video_queued` is automatic for `image+video` jobs and manual
  otherwise.

---

## 13. Cost and time budget (development, $30 credit)

| Stage | GPU time | Notes |
|---|---|---|
| Preprocess (S1–S3) | ~5 s CPU | Inside the container; no extra billing |
| Image, single garment | 25–45 s on L40S | 20 steps, fp8 |
| Image, two garments | 45–80 s | Two passes plus refine |
| Video, 5 s, 480p, 5B | 60–120 s | Steps 4–8 while iterating |
| QA | 3–6 s | CPU/GPU mixed |

At L40S pricing this is roughly 15–25 image jobs per dollar. That is enough for a
few hundred development runs on the credit, provided `min_containers = 0`.

---

## 14. What is deliberately left out

- Background replacement or scene generation — not requested, and it changes the
  privacy story.
- Body reshaping or slimming — accuracy means the shopper's real body.
- Size recommendation beyond using the catalogue size chart in S3.
- Free-text style prompts from shoppers.
- Streaming video progress; polling is sufficient at this volume.
