"""Cases for guard.py, run from the repo root with fixtures under scripts/fixtures."""

import codecs
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, "fixtures")


def guard(name, *sources):
    args = [
        sys.executable,
        os.path.join(HERE, "guard.py"),
        "--json",
        os.path.join(FIX, name),
    ]
    for s in sources:
        args += ["--source", os.path.join(FIX, s)]
    out = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
    data = json.loads(out.stdout)
    assert out.returncode == data["fails"], (out.returncode, data["fails"])
    return {i["id"]: i for i in data["items"]}, data["fails"]


class GuardCases(unittest.TestCase):
    def test_residue_fixture_fails_each_rule(self):
        items, fails = guard("residue.md")
        self.assertEqual(fails, 4)
        for rid in ("R1", "R2", "R3", "R4"):
            self.assertEqual(items[rid]["state"], "FAIL", rid)
        self.assertIn("pre-send", items["R2"]["detail"])

    def test_clean_prose_passes(self):
        items, fails = guard("clean.md")
        self.assertEqual(fails, 0)
        self.assertTrue(all(i["state"] == "PASS" for i in items.values()))

    def test_added_commitment_and_quote_fail_scope_word_is_read(self):
        items, fails = guard("rewrite.md", "source.md")
        self.assertEqual(fails, 2)
        self.assertEqual(items["F2"]["state"], "FAIL")
        self.assertEqual(items["F5"]["state"], "FAIL")
        self.assertEqual(items["F4"]["state"], "READ")
        self.assertIn("only", items["F4"]["detail"])
        self.assertEqual(items["F1"]["state"], "PASS")

    def test_nothing_added_when_rewrite_is_the_source(self):
        items, fails = guard("source.md", "source.md")
        self.assertEqual(fails, 0)
        self.assertTrue(all(i["state"] == "PASS" for i in items.values()))

    def test_short_rewrite_is_a_large_length_tell(self):
        items, fails = guard("ratio-rewrite.md", "ratio-source.md")
        self.assertEqual(fails, 0)
        self.assertEqual(items["F1"]["state"], "TELL")
        self.assertIn("large", items["F1"]["detail"])

    def test_length_ratio_ignores_notes_after_the_draft(self):
        items, _ = guard("source.md", "source.md", "ratio-source.md")
        self.assertEqual(items["F1"]["state"], "PASS")


class ResidueEdges(unittest.TestCase):
    def state(self, raw, rule):
        sys.path.insert(0, HERE)
        import guard as g

        return {r[0]: r[2] for r in g.residue(raw)}[rule]

    def test_greek_math_is_not_a_homoglyph(self):
        self.assertEqual(self.state("Area is 2πr and sinθ is small.", "R4"), "PASS")

    def test_cyrillic_lookalike_fails(self):
        self.assertEqual(self.state("Please pаy the invoice.", "R4"), "FAIL")

    def test_placeholder_in_code_and_inside_words_passes(self):
        raw = "Use `{{name}}` in the template. The TODOs list and ATBDX codes stay."
        self.assertEqual(self.state(raw, "R2"), "PASS")

    def test_bare_tbd_fails(self):
        self.assertEqual(self.state("Launch date: TBD.", "R2"), "FAIL")

    def test_directional_mark_fails(self):
        self.assertEqual(self.state("Total\u200e due.", "R3"), "FAIL")

    def test_stray_inch_mark_does_not_pair_quotes(self):
        sys.path.insert(0, HERE)
        import guard as g

        text = 'He is 5" tall and said hello there my friend now and 6 more.'
        f5 = {r[0]: r[2] for r in g.fidelity(text, ["He is tall."])}["F5"]
        self.assertEqual(f5, "PASS")


class Encodings(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)
        with open(os.path.join(FIX, "clean.md"), encoding="utf-8") as fh:
            self.text = fh.read() + chr(10) + "Caf" + chr(233) + " prices are fixed."

    def write(self, name, data):
        path = os.path.join(self.dir, name)
        with open(path, "wb") as fh:
            fh.write(data)
        return path

    def run_tool(self, script, *args):
        return subprocess.run(
            [sys.executable, os.path.join(HERE, script), *args],
            capture_output=True,
            text=True,
            encoding="utf-8",
        )

    def test_guard_reads_utf16_bom(self):
        path = self.write("u16.md", codecs.BOM_UTF16_LE + self.text.encode("utf-16-le"))
        out = self.run_tool("guard.py", "--json", path)
        self.assertEqual(json.loads(out.stdout)["fails"], 0)
        self.assertIn("read as utf-16", out.stderr)

    def test_guard_reads_cp1252(self):
        path = self.write("cp.md", self.text.encode("cp1252"))
        out = self.run_tool("guard.py", "--json", path)
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("read as cp1252", out.stderr)

    def test_guard_plain_utf8_is_silent(self):
        path = self.write("u8.md", self.text.encode("utf-8"))
        out = self.run_tool("guard.py", "--json", path)
        self.assertEqual(out.stderr, "")

    def test_audit_reads_cp1252_and_utf16(self):
        for name, data in (
            ("cp.md", self.text.encode("cp1252")),
            ("u16.md", codecs.BOM_UTF16_LE + self.text.encode("utf-16-le")),
        ):
            out = self.run_tool("audit.py", "--json", self.write(name, data))
            self.assertNotIn("Traceback", out.stderr)
            self.assertEqual(json.loads(out.stdout)["file"].endswith(name), True)

    def test_aimeter_reads_cp1252_and_utf16(self):
        for name, data in (
            ("cp.md", self.text.encode("cp1252")),
            ("u16.md", codecs.BOM_UTF16_LE + self.text.encode("utf-16-le")),
        ):
            out = self.run_tool("aimeter.py", "--json", self.write(name, data))
            self.assertNotIn("Traceback", out.stderr)
            self.assertIn("read as", out.stderr)

    def test_empty_input_fails_in_guard_and_audit(self):
        for script in ("guard.py", "audit.py"):
            for name, data in (("e.md", b""), ("w.md", b"  " + bytes([10, 10]))):
                out = self.run_tool(script, self.write(name, data))
                self.assertNotEqual(out.returncode, 0, script)
                self.assertIn("empty input", out.stderr, script)


if __name__ == "__main__":
    unittest.main()
