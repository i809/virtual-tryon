"""Validate the ComfyUI API-format graph templates.

    python3 graphs/validate_graphs.py

Checks structural integrity only (node references, link shape, required
placeholders). It does not need ComfyUI or a GPU.
"""

from __future__ import annotations

import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent

# Placeholders the pipeline fills. If one disappears from a template, assembly
# would silently leave a stale value in the graph.
REQUIRED_PLACEHOLDERS = {
    "image_edit.json": ("__PERSON__", "__GARMENT1__", "__PROMPT__", "__NEGATIVE__", "__JOB__"),
    "video_wan5b.json": ("__START__", "__PROMPT__", "__NEGATIVE__", "__JOB__"),
}


def validate(path: pathlib.Path) -> int:
    graph = json.loads(path.read_text(encoding="utf-8"))
    assert isinstance(graph, dict) and graph, f"{path.name}: graph must be a non-empty object"
    ids = set(graph)
    links = 0
    for node_id, node in graph.items():
        assert isinstance(node, dict), f"{path.name}: node {node_id} is not an object"
        assert "class_type" in node, f"{path.name}: node {node_id} has no class_type"
        inputs = node.get("inputs")
        assert isinstance(inputs, dict), f"{path.name}: node {node_id} has no inputs"
        for name, value in inputs.items():
            if isinstance(value, list):
                assert len(value) == 2, f"{path.name}: node {node_id}.{name} is not [source, slot]"
                source, slot = value
                assert str(source) in ids, (
                    f"{path.name}: node {node_id}.{name} links to missing node {source}"
                )
                assert isinstance(slot, int) and slot >= 0, (
                    f"{path.name}: node {node_id}.{name} has a bad output slot"
                )
                links += 1
    text = path.read_text(encoding="utf-8")
    for placeholder in REQUIRED_PLACEHOLDERS.get(path.name, ()):
        assert placeholder in text, f"{path.name}: missing placeholder {placeholder}"
    print(f"PASS {path.name}: {len(graph)} nodes, {links} links")
    return len(graph)


def main() -> int:
    total = 0
    for path in sorted(HERE.glob("*.json")):
        total += validate(path)
    print(f"PASS all graphs ({total} nodes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
