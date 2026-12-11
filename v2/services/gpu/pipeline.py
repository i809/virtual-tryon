"""Graph assembly and one-job execution.

The graphs are ComfyUI API-format JSON with named slots. This module is the
only place that knows which node id holds which slot, so a graph change is one
edit here plus the JSON. Assembly is pure and testable without a GPU; execution
needs a running ComfyServer.
"""

from __future__ import annotations

import json
import os

from comfy_client import ComfyError


GRAPH_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "graphs")

# Development presets trade quality for iterations; demo presets are the same
# graphs at presentation quality. Values are GPU-validated in the smoke runs.
IMAGE_PRESETS = {
    "dev": {"steps": 20, "cfg": 4.0},
    "demo": {"steps": 40, "cfg": 4.0}
}
VIDEO_PRESETS = {
    "dev": {"width": 480, "height": 832, "length": 49, "steps": 8, "cfg": 5.0, "fps": 24},
    "demo": {"width": 704, "height": 1280, "length": 121, "steps": 20, "cfg": 5.0, "fps": 24}
}


def image_preset(name: str = "dev") -> dict:
    if name not in IMAGE_PRESETS:
        raise ValueError(f"unknown image preset {name}; use {sorted(IMAGE_PRESETS)}")
    return dict(IMAGE_PRESETS[name])


def video_preset(name: str = "dev") -> dict:
    if name not in VIDEO_PRESETS:
        raise ValueError(f"unknown video preset {name}; use {sorted(VIDEO_PRESETS)}")
    return dict(VIDEO_PRESETS[name])


def load_graph(name: str) -> dict:
    with open(os.path.join(GRAPH_DIR, name), encoding="utf-8") as handle:
        return json.load(handle)


def _set(graph: dict, node: str, key: str, value) -> None:
    graph[node]["inputs"][key] = value


def _drop(graph: dict, node: str, key: str) -> None:
    graph[node]["inputs"].pop(key, None)


def _assert_filled(graph: dict) -> None:
    for node_id, node in graph.items():
        for key, value in node["inputs"].items():
            if isinstance(value, str) and value.startswith("__") and value.endswith("__"):
                raise ValueError(f"unfilled placeholder {value} at node {node_id}.{key}")


# --------------------------------------------------------------------- image
def build_image_graph(
    *,
    person: str,
    garments: list[str],
    prompt: str,
    negative: str,
    seed: int = 0,
    steps: int = 40,
    cfg: float = 4.0,
    job_id: str = "job",
    lora_strength: float = 1.0,
) -> dict:
    """One editing pass: the person plus one or two isolated garments."""
    if not person:
        raise ValueError("person image is required")
    if not 1 <= len(garments) <= 2:
        raise ValueError("one or two garments per pass; the plan splits the rest")

    graph = load_graph("image_edit.json")
    _set(graph, "7", "image", person)
    _set(graph, "8", "image", garments[0])
    if len(garments) == 2:
        _set(graph, "9", "image", garments[1])
    else:
        graph.pop("9", None)
        _drop(graph, "12", "image3")
        _drop(graph, "13", "image3")

    _set(graph, "3", "strength_model", lora_strength)
    _set(graph, "12", "prompt", prompt)
    _set(graph, "13", "prompt", negative)
    _set(graph, "14", "seed", seed)
    _set(graph, "14", "steps", steps)
    _set(graph, "14", "cfg", cfg)
    _set(graph, "16", "filename_prefix", f"tryon/{job_id}")
    _assert_filled(graph)
    return graph


# --------------------------------------------------------------------- video
def build_video_graph(
    *,
    start_image: str,
    prompt: str,
    negative: str,
    seed: int = 0,
    steps: int = 20,
    cfg: float = 5.0,
    width: int = 704,
    height: int = 1280,
    length: int = 49,
    fps: int = 24,
    job_id: str = "job",
) -> dict:
    graph = load_graph("video_wan5b.json")
    _set(graph, "5", "image", start_image)
    _set(graph, "6", "text", prompt)
    _set(graph, "7", "text", negative)
    _set(graph, "8", "width", width)
    _set(graph, "8", "height", height)
    _set(graph, "8", "length", length)
    _set(graph, "9", "seed", seed)
    _set(graph, "9", "steps", steps)
    _set(graph, "9", "cfg", cfg)
    _set(graph, "11", "fps", fps)
    _set(graph, "12", "filename_prefix", f"tryon/{job_id}")
    _assert_filled(graph)
    return graph


# ----------------------------------------------------------------- execution
def _first_output(server, history_entry: dict) -> tuple[bytes, dict]:
    files = server.output_files(history_entry)
    if not files:
        raise ComfyError("the graph finished but saved no output file")
    item = files[0]
    return server.fetch(item), item


def run_graph(server, graph: dict, timeout: int = 900) -> tuple[bytes, dict]:
    """Queue one already-assembled graph and return its first saved output.

    Used by the Colab notebook to patch loader nodes (GGUF) without duplicating
    the graph builder.
    """
    prompt_id = server.queue_prompt(graph)
    history = server.wait(prompt_id, timeout=timeout)
    return _first_output(server, history)


def run_image(server, **kwargs) -> tuple[bytes, dict]:
    return run_graph(server, build_image_graph(**kwargs))


def run_video(server, **kwargs) -> tuple[bytes, dict]:
    return run_graph(server, build_video_graph(**kwargs), timeout=1800)
