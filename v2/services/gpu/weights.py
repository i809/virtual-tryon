"""Model weights for the GPU worker.

Weights live on the `merfee-weights` Modal volume, not in the image. Each file
is downloaded once from Hugging Face, then moved into the ComfyUI model layout
as a symlink. `weights_present()` lets a GPU container fail fast instead of
downloading 70 GB while the meter runs.

Update this manifest (and the licence record in packages/contracts/models.json)
whenever a model changes.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


WEIGHTS_ROOT = os.environ.get("MERFEE_WEIGHTS", "/weights")


@dataclass(frozen=True)
class Weight:
    repo: str
    filename: str
    target: str  # relative to WEIGHTS_ROOT, in ComfyUI's model layout


WEIGHTS: tuple[Weight, ...] = (
    # Image anchor: Qwen-Image-Edit-2511 + try-on LoRA.
    Weight(
        "Comfy-Org/Qwen-Image-Edit_ComfyUI",
        "split_files/diffusion_models/qwen_image_edit_2511_fp8mixed.safetensors",
        "diffusion_models/qwen_image_edit_2511_fp8mixed.safetensors",
    ),
    Weight(
        "Comfy-Org/Qwen-Image_ComfyUI",
        "split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors",
        "text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors",
    ),
    Weight(
        "Comfy-Org/Qwen-Image_ComfyUI",
        "split_files/vae/qwen_image_vae.safetensors",
        "vae/qwen_image_vae.safetensors",
    ),
    Weight(
        "FoxBaze/Try_On_Qwen_Edit_Lora_Alpha",
        "Try_On_Qwen_Edit_Lora.safetensors",
        "loras/Try_On_Qwen_Edit_Lora.safetensors",
    ),
    # Video: Wan 2.2 TI2V-5B (development pin).
    Weight(
        "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "split_files/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors",
        "diffusion_models/wan2.2_ti2v_5B_fp16.safetensors",
    ),
    Weight(
        "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
        "text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    ),
    Weight(
        "Comfy-Org/Wan_2.2_ComfyUI_Repackaged",
        "split_files/vae/wan2.2_vae.safetensors",
        "vae/wan2.2_vae.safetensors",
    ),
)

MODEL_DIRS = ("diffusion_models", "text_encoders", "vae", "loras")


def _target(root: str, weight: Weight) -> str:
    return os.path.join(root, weight.target)


def weights_present(root: str = WEIGHTS_ROOT) -> bool:
    """True when every manifest file exists and is non-empty."""
    return all(
        os.path.isfile(_target(root, w)) and os.path.getsize(_target(root, w)) > 0
        for w in WEIGHTS
    )


def ensure_weights(root: str = WEIGHTS_ROOT, log=print) -> None:
    """Download missing weights into the volume. Idempotent."""
    from huggingface_hub import hf_hub_download

    staging = os.path.join(root, ".staging")
    for weight in WEIGHTS:
        target = _target(root, weight)
        if os.path.isfile(target) and os.path.getsize(target) > 0:
            continue
        os.makedirs(os.path.dirname(target), exist_ok=True)
        log(f"downloading {weight.repo}/{weight.filename}")
        downloaded = hf_hub_download(
            repo_id=weight.repo,
            filename=weight.filename,
            local_dir=staging,
        )
        os.replace(downloaded, target)
    log("weights ready")


def link_models(comfy_dir: str, root: str = WEIGHTS_ROOT) -> None:
    """Expose the volume's files inside ComfyUI's models/ tree.

    ComfyUI ships empty model directories, so files are linked individually
    rather than replacing the directory. `clip/` is linked too because older
    ComfyUI loaders still look there.
    """
    models = os.path.join(comfy_dir, "models")
    for sub in MODEL_DIRS:
        source_dir = os.path.join(root, sub)
        os.makedirs(source_dir, exist_ok=True)
        for dest_sub in (sub, "clip") if sub == "text_encoders" else (sub,):
            dest_dir = os.path.join(models, dest_sub)
            os.makedirs(dest_dir, exist_ok=True)
            for name in os.listdir(source_dir):
                source = os.path.join(source_dir, name)
                dest = os.path.join(dest_dir, name)
                if not os.path.lexists(dest):
                    os.symlink(source, dest)
