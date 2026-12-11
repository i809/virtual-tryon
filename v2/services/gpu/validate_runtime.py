"""Validate API-format graphs against the running ComfyUI's /object_info.

The static validator (graphs/validate_graphs.py) proves the JSON is internally
coherent. This proves the node types and required inputs exist in the exact
ComfyUI build that will execute the graph, which is the only check that catches
version drift.
"""

from __future__ import annotations

import json
import urllib.request

GRAPH_NAMES = ("image_edit.json", "video_wan5b.json")


class GraphValidationError(ValueError):
    """A graph uses a node or a required input the running ComfyUI does not have."""


def fetch_object_info(base_url: str, timeout: int = 30) -> dict:
    with urllib.request.urlopen(f"{base_url}/object_info", timeout=timeout) as response:
        return json.load(response)


def validate_graph(graph: dict, object_info: dict) -> None:
    errors: list[str] = []
    for node_id, node in graph.items():
        class_type = node.get("class_type")
        info = object_info.get(class_type)
        if info is None:
            errors.append(f"node {node_id}: unknown class_type {class_type}")
            continue
        required = (info.get("input") or {}).get("required") or {}
        inputs = node.get("inputs") or {}
        for name in required:
            if name not in inputs:
                errors.append(
                    f"node {node_id} ({class_type}): missing required input {name}"
                )
    if errors:
        raise GraphValidationError("; ".join(errors))


def validate_against_runtime(server, graph_names=GRAPH_NAMES) -> None:
    """Fetch /object_info once and check every named graph. Raises on mismatch."""
    from pipeline import load_graph

    object_info = fetch_object_info(server.base_url)
    for name in graph_names:
        try:
            validate_graph(load_graph(name), object_info)
        except GraphValidationError as exc:
            raise GraphValidationError(f"{name}: {exc}") from exc
