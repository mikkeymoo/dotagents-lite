"""Regression tests for the stop-slop skill; run from the repo root with
python -m unittest discover -s skills/stop-slop/scripts"""

import os
import re
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
FIX = os.path.join(HERE, "fixtures")
sys.path.insert(0, HERE)

import aimeter
import audit


def skill_md():
    with open(os.path.join(SKILL, "SKILL.md"), encoding="utf-8") as f:
        return f.read()


def lexicon(name):
    with open(os.path.join(HERE, "lexicons", name), encoding="utf-8") as f:
        lines = [l.split("#")[0].split() for l in f.read().splitlines()]
    return {w for words in lines for w in words}


def run_script(script, *args):
    return subprocess.run(
        [sys.executable, os.path.join(HERE, script), *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


class SkillFile(unittest.TestCase):
    def test_size_under_ceiling(self):
        size = os.path.getsize(os.path.join(SKILL, "SKILL.md"))
        self.assertLessEqual(size, 20480)

    def test_description(self):
        m = re.search(r'^description: "(.*)"$', skill_md(), re.M)
        self.assertIsNotNone(m)
        desc = m.group(1)
        self.assertLessEqual(len(desc), 1024)
        for word in ("Word", "PowerPoint", "email", "proposal"):
            self.assertIn(word, desc)

    def test_plain_word_sentence(self):
        m = re.search(
            r"plain words that are missing:\*\*(.*?)Models reach", skill_md(), re.S
        )
        self.assertIsNotNone(m)
        for word in ("really", "actually"):
            self.assertNotIn(word, m.group(1))

    def test_attribution_points_at_licence_and_decisions(self):
        m = re.search(r"## Attribution\n(.*)", skill_md(), re.S)
        self.assertIsNotNone(m)
        for word in ("LICENSE", "NOTICE", "DECISIONS.md"):
            self.assertIn(word, m.group(1))


class Lexicons(unittest.TestCase):
    def test_genuinely_in_ai_lean(self):
        self.assertIn("genuinely", lexicon("ai-lean.txt"))

    def test_function_words_out_of_claude_lean(self):
        words = lexicon("claude-lean.txt")
        self.assertNotIn("through", words)
        self.assertNotIn("across", words)


class Apostrophes(unittest.TestCase):
    def test_prose_maps_curly_apostrophe(self):
        self.assertIn("It's", aimeter.prose("It’s a test"))

    def test_quote_marks_stay_off_the_word(self):
        words = aimeter.PROFILES["en"]["word"].findall(
            aimeter.prose("He said ‘utilize’ twice.")
        )
        self.assertIn("utilize", words)

    def test_contraction_stays_one_word(self):
        with open(os.path.join(FIX, "curly.md"), encoding="utf-8") as f:
            text = f.read()
        self.assertIn("’", text)
        words = aimeter.PROFILES["en"]["word"].findall(aimeter.prose(text))
        self.assertIn("don't", words)
        self.assertEqual(
            [w for w in words if len(w) == 1 and w.lower() not in "ai"], []
        )


class A10(unittest.TestCase):
    def pattern(self):
        for check in audit.CHECKS:
            if check[0] == "A10":
                return re.compile(check[3], re.I)
        self.fail("A10 missing")

    def test_third_party_not_flagged(self):
        self.assertIsNone(self.pattern().search("The library is third-party."))

    def test_high_quality_flagged(self):
        self.assertIsNotNone(self.pattern().search("The output is high-quality."))


class ScriptsRun(unittest.TestCase):
    def test_audit_brief_on_clean(self):
        r = run_script("audit.py", "--brief", os.path.join(FIX, "clean.md"))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("Traceback", r.stderr)
        self.assertIn("0 fail", r.stdout)

    def test_aimeter_on_clean(self):
        r = run_script("aimeter.py", os.path.join(FIX, "clean.md"))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("Traceback", r.stderr)
        self.assertIn("sentence-length CV", r.stdout)


if __name__ == "__main__":
    unittest.main()
