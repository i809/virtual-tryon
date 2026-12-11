"""CPU-only tests for the GPU service's pure pieces.

    cd v2/services/gpu
    python3 -m unittest discover -s . -p 'test_*.py'
"""

from __future__ import annotations

import unittest

from pipeline import build_image_graph, build_video_graph, image_preset, video_preset
from security import TokenError, mint_job_token, sign_callback, verify_job_token
from validate_runtime import GraphValidationError, validate_graph

SECRET = "test-secret"
NOW = 1_800_000_000


class JobTokenTests(unittest.TestCase):
    def test_round_trip(self):
        token = mint_job_token(brand_id="merfee", job_id="j1", secret=SECRET, now=NOW)
        claims = verify_job_token(token, SECRET, brand_id="merfee", job_id="j1", now=NOW + 10)
        self.assertEqual(claims["brand_id"], "merfee")
        self.assertEqual(claims["job_id"], "j1")

    def test_another_brand_is_rejected(self):
        token = mint_job_token(brand_id="merfee", job_id="j1", secret=SECRET, now=NOW)
        with self.assertRaises(TokenError):
            verify_job_token(token, SECRET, brand_id="client-b", now=NOW)

    def test_tampering_is_rejected(self):
        token = mint_job_token(brand_id="merfee", job_id="j1", secret=SECRET, now=NOW)
        raw, signature = token.split(".")
        with self.assertRaises(TokenError):
            verify_job_token(f"{raw}x.{signature}", SECRET, now=NOW)

    def test_expiry(self):
        token = mint_job_token(brand_id="merfee", job_id="j1", secret=SECRET, ttl_seconds=60, now=NOW)
        with self.assertRaises(TokenError):
            verify_job_token(token, SECRET, now=NOW + 61)

    def test_callback_signature_is_stable(self):
        first = sign_callback(SECRET, "123", b'{"ok":true}')
        second = sign_callback(SECRET, "123", b'{"ok":true}')
        self.assertEqual(first, second)
        self.assertTrue(first.startswith("sha256="))
        self.assertNotEqual(first, sign_callback(SECRET, "124", b'{"ok":true}'))


class GraphAssemblyTests(unittest.TestCase):
    def test_single_garment_drops_the_second_slot(self):
        graph = build_image_graph(
            person="job/person.png", garments=["job/g1.png"], prompt="p", negative="n", job_id="j"
        )
        self.assertNotIn("9", graph)
        self.assertNotIn("image3", graph["12"]["inputs"])
        self.assertEqual(graph["8"]["inputs"]["image"], "job/g1.png")

    def test_two_garments_wire_both(self):
        graph = build_image_graph(
            person="job/person.png",
            garments=["job/g1.png", "job/g2.png"],
            prompt="p",
            negative="n",
        )
        self.assertEqual(graph["9"]["inputs"]["image"], "job/g2.png")
        self.assertEqual(graph["12"]["inputs"]["image3"], ["9", 0])

    def test_more_than_two_garments_is_rejected(self):
        with self.assertRaises(ValueError):
            build_image_graph(
                person="p.png", garments=["a", "b", "c"], prompt="p", negative="n"
            )

    def test_video_defaults(self):
        graph = build_video_graph(start_image="job/start.png", prompt="p", negative="n")
        self.assertEqual(graph["8"]["inputs"]["length"], 49)
        self.assertEqual(graph["11"]["inputs"]["fps"], 24)
        self.assertEqual(graph["12"]["inputs"]["format"], "mp4")


class RuntimeValidationTests(unittest.TestCase):
    def test_unknown_node_is_rejected(self):
        with self.assertRaises(GraphValidationError):
            validate_graph({"1": {"class_type": "Nope", "inputs": {}}}, {})

    def test_missing_required_input_is_rejected(self):
        object_info = {
            "KSampler": {"input": {"required": {"model": ["MODEL"], "seed": ["INT"]}}}
        }
        with self.assertRaises(GraphValidationError):
            validate_graph(
                {"1": {"class_type": "KSampler", "inputs": {"model": ["2", 0]}}},
                object_info,
            )

    def test_valid_graph_passes(self):
        object_info = {
            "KSampler": {"input": {"required": {"model": ["MODEL"], "seed": ["INT"]}}}
        }
        validate_graph(
            {"1": {"class_type": "KSampler", "inputs": {"model": ["2", 0], "seed": 1}}},
            object_info,
        )

    def test_presets(self):
        self.assertEqual(video_preset("dev")["length"], 49)
        self.assertEqual(image_preset("demo")["steps"], 40)
        with self.assertRaises(ValueError):
            video_preset("nope")


if __name__ == "__main__":
    unittest.main()
