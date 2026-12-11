"""GPU smoke test: one fixture through the real graph, no R2 and no control plane.

    cd v2/services/gpu
    modal run smoke.py --fixture ../../evals/fixtures/pair-001 --mode image
    modal run smoke.py --fixture ../../evals/fixtures/pair-001 --mode video

The image fixture needs `person.jpg` and `garment.png`; the video fixture needs
`start.png` (an accepted try-on image). Output is written next to where you run
the command as `smoke-output.png` or `smoke-output.mp4`.
"""

from __future__ import annotations

import base64
import pathlib

import modal

from app import app, gpu_image, start_server, weights_volume
from pipeline import image_preset, run_image, run_video, video_preset

IMAGE_PROMPT = (
    "the person wearing the garment, photorealistic, same pose and background"
)
VIDEO_PROMPT = (
    "the person wearing the outfit, subtle natural movement, fabric shifting "
    "with the body, stable camera, consistent face and hair, studio lighting"
)
NEGATIVE = "deformed, extra limbs, changed face, wrong colour, text artifacts"


@app.function(
    gpu="L40S",
    image=gpu_image,
    volumes={"/weights": weights_volume},
    timeout=1200,
)
def smoke(payload: dict) -> dict:
    server = start_server()
    try:
        if payload["mode"] == "image":
            person = server.write_input("smoke/person.jpg", payload["person"])
            garment = server.write_input("smoke/garment.png", payload["garment"])
            data, _ = run_image(
                server,
                person=person,
                garments=[garment],
                prompt=payload["prompt"],
                negative=payload["negative"],
                seed=0,
                job_id="smoke",
                **image_preset(payload["preset"]),
            )
            return {"kind": "image", "data": base64.b64encode(data).decode("ascii")}

        start = server.write_input("smoke/start.png", payload["start"])
        data, _ = run_video(
            server,
            start_image=start,
            prompt=payload["prompt"],
            negative=payload["negative"],
            seed=0,
            job_id="smoke",
            **video_preset(payload["preset"]),
        )
        return {"kind": "video", "data": base64.b64encode(data).decode("ascii")}
    finally:
        server.stop()


@app.local_entrypoint()
def main(
    fixture: str,
    mode: str = "image",
    preset: str = "dev",
    prompt: str = "",
    negative: str = NEGATIVE,
) -> None:
    folder = pathlib.Path(fixture)
    if mode == "image":
        payload = {
            "mode": "image",
            "person": (folder / "person.jpg").read_bytes(),
            "garment": (folder / "garment.png").read_bytes(),
            "prompt": prompt or IMAGE_PROMPT,
            "negative": negative,
            "preset": preset,
        }
    elif mode == "video":
        payload = {
            "mode": "video",
            "start": (folder / "start.png").read_bytes(),
            "prompt": prompt or VIDEO_PROMPT,
            "negative": negative,
            "preset": preset,
        }
    else:
        raise SystemExit(f"unknown mode {mode}; use image or video")

    result = smoke.remote(payload)
    output = pathlib.Path("smoke-output.png" if result["kind"] == "image" else "smoke-output.mp4")
    output.write_bytes(base64.b64decode(result["data"]))
    print(f"wrote {output} ({output.stat().st_size} bytes)")
