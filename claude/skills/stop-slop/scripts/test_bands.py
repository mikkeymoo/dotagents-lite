"""Checks on the business-register band files and the vendored evaluate.py."""

import json
import os
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
BANDS = ("bands-email.json", "bands-report.json")


def load(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return json.load(f)


class BandFiles(unittest.TestCase):
    def test_same_rate_keys_as_blog_band(self):
        blog = {k for k in load("bands.json") if not k.startswith("_")}
        self.assertEqual(len(blog), 23)
        for name in BANDS:
            with self.subTest(name):
                self.assertEqual({k for k in load(name) if not k.startswith("_")}, blog)

    def test_percentiles_ordered(self):
        # zero-width bands (p10 = p90 = 0) are real: no human text in the corpus used the feature
        for name in BANDS:
            for key, band in load(name).items():
                if key.startswith("_"):
                    continue
                with self.subTest(name=name, key=key):
                    self.assertLessEqual(band["p10"], band["p50"])
                    self.assertLessEqual(band["p50"], band["p90"])

    def test_corpus_sizes(self):
        for name in BANDS:
            with self.subTest(name):
                meta = load(name)
                self.assertGreaterEqual(meta["_texts"], 100)
                self.assertGreaterEqual(meta["_ai_texts"], 20)


class Evaluate(unittest.TestCase):
    def test_help_prints_usage(self):
        r = subprocess.run(
            [sys.executable, os.path.join(HERE, "evaluate.py"), "--help"],
            capture_output=True, text=True, encoding="utf-8",
        )
        self.assertNotIn("Traceback", r.stderr)
        self.assertIn("Usage:", r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
