"""Modal GPU worker for Merfee v2.

Commands (from v2/services/gpu):

    pip install modal && modal token new
    modal deploy app.py
    modal run app.py::download_weights
    modal run smoke.py --fixture ../../evals/fixtures/pair-001

The worker is stateless with respect to the product database. It receives
presigned URLs and a job token, writes only to the URLs it was given, and
reports the result back with an HMAC callback.
"""

from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request

import modal

from comfy_client import ComfyServer
from pipeline import run_image, run_video
from security import TokenError, sign_callback, verify_job_token
from validate_runtime import validate_against_runtime
from weights import ensure_weights, link_models, weights_present

COMFY_DIR = "/opt/ComfyUI"
MAX_INPUT_BYTES = 25 * 1024 * 1024

app = modal.App("merfee-gpu")

gpu_image = modal.Image.from_dockerfile("Dockerfile")
weights_volume = modal.Volume.from_name("merfee-weights", create_if_missing=True)
download_image = modal.Image.debian_slim().pip_install("huggingface_hub")


def start_server() -> ComfyServer:
    """Start ComfyUI with the volume mounted. Shared by the worker and smoke."""
    if not weights_present():
        raise RuntimeError(
            "model weights are missing: run `modal run app.py::download_weights` first"
        )
    link_models(COMFY_DIR)
    server = ComfyServer(COMFY_DIR)
    server.start()
    validate_against_runtime(server)
    return server


def _require(payload: dict, *keys: str) -> None:
    for key in keys:
        if not payload.get(key):
            raise ValueError(f"payload is missing {key}")


def _download(server: ComfyServer, url: str, folder: str, name: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("input URL must be http(s)")
    request = urllib.request.Request(url)
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read(MAX_INPUT_BYTES + 1)
        if len(data) > MAX_INPUT_BYTES:
            raise ValueError(f"{name} is larger than {MAX_INPUT_BYTES} bytes")
        mime = (response.headers.get("Content-Type") or "").split(";")[0]
    extension = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}.get(
        mime, ".png"
    )
    return server.write_input(f"{folder}/{name}{extension}", data)


def _upload(url: str, data: bytes, mime: str) -> None:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("output URL must be http(s)")
    request = urllib.request.Request(
        url, data=data, method="PUT", headers={"Content-Type": mime}
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        if response.status >= 300:
            raise RuntimeError(f"upload failed with {response.status}")


def _callback(url: str, secret: str, payload: dict) -> None:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    timestamp = str(int(time.time()))
    headers = {
        "Content-Type": "application/json",
        "X-Merfee-Timestamp": timestamp,
        "X-Merfee-Signature": sign_callback(secret, timestamp, body),
    }
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(request, timeout=15):
                return
        except Exception:  # noqa: BLE001 - retried, then surfaced to the watchdog
            if attempt == 2:
                raise
            time.sleep(2**attempt)


@app.function(image=download_image, volumes={"/weights": weights_volume}, timeout=3600)
def download_weights() -> None:
    """Populate the weights volume once, outside the GPU path."""
    ensure_weights()
    weights_volume.commit()


@app.cls(
    gpu="L40S",
    image=gpu_image,
    volumes={"/weights": weights_volume},
    secrets=[modal.Secret.from_name("merfee-compute")],
    timeout=1800,
    scaledown_window=120,
)
class ComfyWorker:
    @modal.enter()
    def start(self) -> None:
        self.secret = os.environ["COMPUTE_SECRET"]
        self.server = start_server()

    @modal.exit()
    def stop(self) -> None:
        if getattr(self, "server", None) is not None:
            self.server.stop()

    @modal.method()
    def image(self, payload: dict, token: str) -> dict:
        """Render one try-on image and report it back.

        payload:
          { job_id, brand_id, workflow_version,
            inputs:  { person_url, garment_urls: [..1-2..] },
            outputs: { image: { key, put_url } },
            params:  { prompt, negative_prompt, seed, steps, cfg, lora_strength },
            callback: { url } }
        """
        started = time.monotonic()
        _require(payload, "job_id", "brand_id")
        verify_job_token(
            token, self.secret, brand_id=payload["brand_id"], job_id=payload["job_id"]
        )
        inputs = payload.get("inputs") or {}
        outputs = payload.get("outputs") or {}
        params = payload.get("params") or {}
        _require(inputs, "person_url")
        _require(outputs, "image")
        _require(params, "prompt")

        job_id = payload["job_id"]
        try:
            person = _download(self.server, inputs["person_url"], job_id, "person")
            garments = [
                _download(self.server, url, job_id, f"garment-{index}")
                for index, url in enumerate(inputs.get("garment_urls") or [], start=1)
            ]
            data, item = run_image(
                self.server,
                person=person,
                garments=garments,
                prompt=params["prompt"],
                negative=params.get("negative_prompt", ""),
                seed=int(params.get("seed", 0)),
                steps=int(params.get("steps", 40)),
                cfg=float(params.get("cfg", 4.0)),
                job_id=job_id,
                lora_strength=float(params.get("lora_strength", 1.0)),
            )
            _upload(outputs["image"]["put_url"], data, "image/png")
            result = {
                "stage": "image",
                "ok": True,
                "assets": {"image_key": outputs["image"]["key"]},
                "scores": {},
                "timings": {"total_ms": int((time.monotonic() - started) * 1000)},
                "workflow_version": payload.get("workflow_version"),
                "comfy_output": item.get("filename"),
            }
            _callback(payload["callback"]["url"], self.secret, result)
            return {"ok": True, "bytes": len(data)}
        except Exception as exc:  # noqa: BLE001 - reported, then re-raised
            try:
                _callback(
                    payload["callback"]["url"],
                    self.secret,
                    {
                        "stage": "image",
                        "ok": False,
                        "reason": "compute_error",
                        "detail": {"error": type(exc).__name__},
                        "retryable": True,
                    },
                )
            except Exception:  # noqa: BLE001 - never mask the original failure
                pass
            raise

    @modal.method()
    def video(self, payload: dict, token: str) -> dict:
        """Render video from an accepted try-on image.

        payload:
          { job_id, brand_id, workflow_version,
            inputs:  { start_image_url },
            outputs: { video: { key, put_url } },
            params:  { prompt, negative_prompt, seed, steps, cfg,
                       width, height, length, fps },
            callback: { url } }
        """
        started = time.monotonic()
        _require(payload, "job_id", "brand_id")
        verify_job_token(
            token, self.secret, brand_id=payload["brand_id"], job_id=payload["job_id"]
        )
        inputs = payload.get("inputs") or {}
        outputs = payload.get("outputs") or {}
        params = payload.get("params") or {}
        _require(inputs, "start_image_url")
        _require(outputs, "video")
        _require(params, "prompt")

        job_id = payload["job_id"]
        try:
            start_image = _download(
                self.server, inputs["start_image_url"], job_id, "start"
            )
            data, item = run_video(
                self.server,
                start_image=start_image,
                prompt=params["prompt"],
                negative=params.get("negative_prompt", ""),
                seed=int(params.get("seed", 0)),
                steps=int(params.get("steps", 20)),
                cfg=float(params.get("cfg", 5.0)),
                width=int(params.get("width", 704)),
                height=int(params.get("height", 1280)),
                length=int(params.get("length", 49)),
                fps=int(params.get("fps", 24)),
                job_id=job_id,
            )
            _upload(outputs["video"]["put_url"], data, "video/mp4")
            result = {
                "stage": "video",
                "ok": True,
                "assets": {"video_key": outputs["video"]["key"]},
                "scores": {},
                "timings": {"total_ms": int((time.monotonic() - started) * 1000)},
                "workflow_version": payload.get("workflow_version"),
                "comfy_output": item.get("filename"),
            }
            _callback(payload["callback"]["url"], self.secret, result)
            return {"ok": True, "bytes": len(data)}
        except Exception as exc:  # noqa: BLE001 - reported, then re-raised
            try:
                _callback(
                    payload["callback"]["url"],
                    self.secret,
                    {
                        "stage": "video",
                        "ok": False,
                        "reason": "compute_error",
                        "detail": {"error": type(exc).__name__},
                        "retryable": True,
                    },
                )
            except Exception:  # noqa: BLE001 - never mask the original failure
                pass
            raise
