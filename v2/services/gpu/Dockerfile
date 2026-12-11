# ComfyUI runtime for Modal.
#
# The ComfyUI tag is pinned; bump it deliberately and re-run the smoke test.
# Model weights are NOT in this image: they live on the `merfee-weights` Modal
# volume (weights.py) so the image stays small and cold starts stay cheap.

FROM nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    COMFYUI_DIR=/opt/ComfyUI

RUN apt-get update && apt-get install -y --no-install-recommends \
      git python3 python3-pip python3-venv ffmpeg libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

ARG COMFYUI_REF=v0.47.0
RUN git clone --depth 1 --branch "${COMFYUI_REF}" \
      https://github.com/comfyanonymous/ComfyUI "${COMFYUI_DIR}"

RUN python3 -m pip install --upgrade pip wheel

# Torch from PyPI ships CUDA-enabled Linux wheels; Modal provides the driver.
# Pin the exact version after the first successful build.
RUN python3 -m pip install torch torchvision torchaudio

RUN python3 -m pip install -r "${COMFYUI_DIR}/requirements.txt" \
    && python3 -m pip install huggingface_hub

WORKDIR ${COMFYUI_DIR}
EXPOSE 8188
CMD ["python3", "main.py", "--listen", "0.0.0.0", "--port", "8188"]
