# GPU service

Modal + ComfyUI workers for the image anchor and video stages. One GPU
container runs one job at a time. The container never touches the product
database: it gets presigned URLs and a brand-scoped job token, and reports the
result with an HMAC callback.

All paths are relative to `v2/services/gpu/` unless stated otherwise.

---

## Layout

```
Dockerfile              ComfyUI v0.47.0, pinned; weights are not in the image
weights.py              model manifest + Modal volume download/link
security.py             job tokens, callback HMAC
comfy_client.py         HTTP client for the local ComfyUI server
pipeline.py             graph assembly (pure) + one-job execution
app.py                  Modal app: ComfyWorker.image / .video, weight download
smoke.py                GPU smoke test with inline fixture bytes
graphs/
├── image_edit.json      Qwen-Image-Edit-2511 + try-on LoRA (API format)
├── video_wan5b.json     Wan 2.2 TI2V-5B (API format)
├── wan5b_colab_ui.json  Wan 5B for the ComfyUI UI, GGUF loaders, T4 settings
└── validate_graphs.py   structural check, no GPU needed
```

---

## One-time setup

```bash
pip install modal
modal token new

modal secret create merfee-compute COMPUTE_SECRET="$(openssl rand -hex 32)"
modal volume create merfee-weights      # or let the app create it

modal deploy app.py
modal run app.py::download_weights      # ~70 GB, runs on CPU, not GPU
```

The same `COMPUTE_SECRET` must be set in the brand's control plane (Railway) so
it can mint job tokens and verify callbacks.

## Smoke test

```bash
# image fixture: person.jpg + garment.png
modal run smoke.py --fixture ../../evals/fixtures/pair-001 --mode image

# video fixture: start.png (an accepted try-on image)
modal run smoke.py --fixture ../../evals/fixtures/pair-001 --mode video
```

Expect `smoke-output.png` / `smoke-output.mp4`. `--preset dev` (default) keeps
resolution and steps low; `--preset demo` runs presentation quality.

On container start the worker fetches ComfyUI's `/object_info` and validates every
node type and required input in both graphs (`validate_runtime.py`). If a node is
unknown, the pinned ComfyUI tag is behind the graph: bump `COMFYUI_REF` in the
Dockerfile, rebuild, retry. Static graph validation alone is not proof; only the
runtime validation and the smoke run are.

```bash
python3 graphs/validate_graphs.py      # structural check, seconds, no GPU
python3 -m unittest discover -s . -p 'test_*.py'
python3 -m py_compile *.py graphs/*.py
```

---

## Worker payload contract

`ComfyWorker.image(payload, token)`

```json
{
  "job_id": "uuid",
  "brand_id": "merfee",
  "workflow_version": "img-2026-12-a",
  "inputs": {
    "person_url": "https://…presigned GET…",
    "garment_urls": ["https://…presigned GET…"]
  },
  "outputs": {
    "image": { "key": "t/merfee/outputs/<job>/image.png",
               "put_url": "https://…presigned PUT…" }
  },
  "params": {
    "prompt": "…",
    "negative_prompt": "…",
    "seed": 0, "steps": 40, "cfg": 4.0, "lora_strength": 1.0
  },
  "callback": { "url": "https://api.brand.tld/internal/jobs/<job>/result" }
}
```

`ComfyWorker.video(payload, token)` is the same shape with
`inputs.start_image_url`, `outputs.video`, and `params` including
`width, height, length, fps`.

The token is `mint_job_token(brand_id, job_id, secret)` from `security.py`. The
worker rejects a token whose brand or job does not match the payload.

Callback body: `{ stage, ok, assets, scores, timings, workflow_version }`,
signed as `sha256=HMAC(secret, timestamp + "." + body)` with headers
`X-Merfee-Timestamp` and `X-Merfee-Signature`.

---

## Weights and licences

| File | Licence |
|---|---|
| `qwen_image_edit_2511_fp8mixed` | Apache-2.0 |
| `qwen_2.5_vl_7b_fp8_scaled` | Apache-2.0 |
| `qwen_image_vae` | Apache-2.0 |
| `Try_On_Qwen_Edit_Lora` | Apache-2.0 (declared in the model README) |
| `wan2.2_ti2v_5B_fp16` | Apache-2.0 |
| `umt5_xxl_fp8_e4m3fn_scaled` | Apache-2.0 |
| `wan2.2_vae` | Apache-2.0 |

Every model entry must exist in `packages/contracts/models.json` with its
licence and source URL; CI fails otherwise.

---

## Deliberate gaps

- No R2 SDK: the control plane mints presigned URLs, so the container holds no
  storage credentials.
- No QA metrics in the container yet: they run in the control plane or a later
  CPU stage (`PIPELINE.md` S6).
- No per-brand Modal secret selection: the shared workspace uses one
  `COMPUTE_SECRET` per brand deployment, passed by the caller. A brand whose
  contract requires a separate Modal environment gets its own deployment.
- fp8mixed is the development choice for Qwen 2511; the bake-off decides the
  production precision.
