"""Validate the ComfyUI graph files in this directory.

    python3 graphs/validate_graphs.py

Two formats live here:
  - API format ({"<id>": {"class_type": ..., "inputs": ...}}) used by pipeline.py
  - UI format  ({"nodes": [...], "links": [...]}) loaded by the ComfyUI canvas

Checks are structural only (node references, link shape, required placeholders).
No ComfyUI and no GPU needed.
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


def validate_api(path: pathlib.Path, graph: dict) -> int:
    assert graph, f"{path.name}: graph must be a non-empty object"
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
    print(f"PASS {path.name} (API): {len(graph)} nodes, {links} links")
    return len(graph)


def validate_ui(path: pathlib.Path, workflow: dict) -> int:
    nodes = workflow.get("nodes") or []
    links = workflow.get("links") or []
    assert nodes, f"{path.name}: UI workflow has no nodes"
    by_id = {node["id"]: node for node in nodes}
    for link in links:
        link_id, from_node, from_slot, to_node, to_slot = link[:5]
        assert from_node in by_id, f"{path.name}: link {link_id} from missing node {from_node}"
        assert to_node in by_id, f"{path.name}: link {link_id} to missing node {to_node}"
        source = by_id[from_node]["outputs"][from_slot]
        assert link_id in (source.get("links") or []), (
            f"{path.name}: link {link_id} not listed on {from_node}[{from_slot}]"
        )
        target = by_id[to_node]["inputs"][to_slot]
        assert target.get("link") == link_id, (
            f"{path.name}: link {link_id} not wired to {to_node}.{target.get('name')}"
        )
    print(f"PASS {path.name} (UI): {len(nodes)} nodes, {len(links)} links")
    return len(nodes)


def validate(path: pathlib.Path) -> int:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict) and "nodes" in data and "links" in data:
        return validate_ui(path, data)
    return validate_api(path, data)


def main() -> int:
    total = 0
    for path in sorted(HERE.glob("*.json")):
        total += validate(path)
    print(f"PASS all graphs ({total} nodes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
