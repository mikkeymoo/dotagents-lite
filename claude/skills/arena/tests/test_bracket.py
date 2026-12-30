"""Tests for skills/arena/bracket.py. Standard library only.

    python -m unittest discover -s skills/arena/tests -v

The headline test drives a full 16-agent tournament (the cap) through the real
command line with random winners and checks it ends with exactly one survivor.
"""
import collections
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
BRACKET = os.path.join(SKILL, "bracket.py")
sys.path.insert(0, SKILL)

import bracket as B  # noqa: E402

EM_DASH, EN_DASH = chr(0x2014), chr(0x2013)


def cli(*args):
    return subprocess.run([sys.executable, BRACKET] + [str(a) for a in args],
                          capture_output=True, text=True)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def load(d):
    with open(os.path.join(d, "arena.json"), encoding="utf-8") as fh:
        return json.load(fh)


def scores(c, m, s, r, cl, fatal=False):
    return {"correctness": c, "completeness": m, "specificity": s, "robustness": r, "clarity": cl, "fatal": fatal}


def flat(n, fatal=False):
    return scores(n, n, n, n, n, fatal)


def verdict(a, b, sa, sb, winner=None, standing=None, survived=None, reason="r"):
    v = {"scores": {a: sa, b: sb}, "reason": reason, "survived": survived or []}
    if winner:
        v["winner"] = winner
    if standing is not None:
        v["standing"] = standing
    return v


class TempDir(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="arena-test-")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def ok(self, *args):
        r = cli(*args)
        self.assertEqual(r.returncode, 0, "bracket.py %s failed:\n%s%s" % (" ".join(map(str, args)), r.stdout, r.stderr))
        return r.stdout


class SimulatedTournament(TempDir):
    """Random winners, driven only through the CLI: init, pairings, record, advance, status, winner."""

    def run_tournament(self, n, seed):
        d = os.path.join(self.tmp, "run-%d" % n)
        self.ok("init", "--agents", n, "--seed", seed, "--task", "Simulated task.", "--dir", d)
        rng = random.Random(seed)
        alive_at_start = []
        while True:
            state = load(d)
            if state["champion"]:
                break
            rd = state["rounds"][-1]
            alive_at_start.append(len(rd["alive"]))
            out = self.ok("pairings", "--dir", d)
            self.assertIn("round %d:" % rd["n"], out)
            in_round = [x for m in rd["matches"] for x in (m["a"], m["b"])] + ([rd["bye"]] if rd["bye"] else [])
            self.assertEqual(sorted(in_round), sorted(rd["alive"]), "everyone alive plays once or gets the bye")
            self.assertEqual(len(in_round), len(set(in_round)))
            for m in rd["matches"]:
                self.ok("record", m["id"], rng.choice([m["a"], m["b"]]), "--reason", "simulated", "--dir", d)
            self.ok("advance", "--dir", d)
        alive_at_start.append(1)
        return d, load(d), alive_at_start

    def test_16_agents_reach_exactly_one_survivor(self):
        d, state, sizes = self.run_tournament(16, 7)
        self.assertEqual(sizes, [16, 8, 4, 2, 1])
        self.assertEqual(len(state["rounds"]), 4)
        alive = [a for a, v in state["agents"].items() if v["alive"]]
        self.assertEqual(alive, [state["champion"]])
        dead = [v for v in state["agents"].values() if not v["alive"]]
        self.assertEqual(len(dead), 15)
        self.assertTrue(all(v["eliminated_in"] and v["eliminated_by"] for v in dead))
        self.assertEqual(sum(len(rd["matches"]) for rd in state["rounds"]), 15)
        self.assertTrue(all(rd["bye"] is None for rd in state["rounds"]))
        self.assertTrue(all(v["byes"] <= 1 for v in state["agents"].values()), "no agent gets two byes")
        status = self.ok("status", "--dir", d)
        self.assertIn("now: 1 alive, 15 eliminated, champion %s" % state["champion"], status)
        self.assertNotIn("judges split", status, "hand-recorded matches were not judged")
        won = self.ok("winner", "--dir", d)
        self.assertIn("CHAMPION  %s" % state["champion"], won)
        self.assertIn("4 played, 16 agents in, 1 left", won)
        self.assertIn("last one standing", self.ok("pairings", "--dir", d))

    def test_7_agents_with_a_bye(self):
        _, state, sizes = self.run_tournament(7, 11)
        self.assertEqual(sizes, [7, 4, 2, 1])
        self.assertEqual(len(state["rounds"]), 3)
        self.assertIsNotNone(state["rounds"][0]["bye"])
        self.assertEqual(sum(v["alive"] for v in state["agents"].values()), 1)

    def test_1_agent_is_already_the_winner(self):
        d, state, sizes = self.run_tournament(1, 1)
        self.assertEqual(sizes, [1])
        self.assertEqual(state["rounds"], [])
        self.assertEqual(state["champion"], "a001")
        self.assertIn("0 played, 1 agents in, 1 left", self.ok("winner", "--dir", d))
        self.assertIn("last one standing", self.ok("pairings", "--dir", d))

    def test_many_sizes_and_seeds_always_end_with_one(self):
        data = B.load_strategies()
        for n in (2, 3, 5, 9, 13, 16):
            for seed in range(3):
                st = B.new_state(n, seed, data, os.path.join(self.tmp, "api"))
                rng = random.Random(seed)
                sizes = []
                while not st["champion"]:
                    rd = B.current_round(st)
                    sizes.append(len(rd["alive"]))
                    for m in rd["matches"]:
                        B.record(st, m["id"], rng.choice([m["a"], m["b"]]))
                    B.advance(st)
                self.assertEqual(sizes + [1], B.bracket_sizes(n))
                self.assertEqual(len(B.alive_ids(st)), 1)


class Dealer(unittest.TestCase):
    def setUp(self):
        self.data = B.load_strategies()

    def test_card_count(self):
        self.assertEqual(len(self.data["reasoning"]), 15)
        self.assertEqual(len(self.data["workflows"]), 12)
        self.assertEqual(len(self.data["strategies"]), 12)
        self.assertEqual(B.combo_count(self.data), 2160)

    def check(self, n, seed):
        cards = B.deal(n, seed, self.data)
        self.assertEqual(len(cards), n)
        self.assertEqual(len(set(cards)), n, "no card is dealt twice")
        for dim, size in enumerate((15, 12, 12)):
            count = collections.Counter(c[dim] for c in cards)
            per = [count.get(i, 0) for i in range(size)]
            self.assertLessEqual(max(per) - min(per), 1, "balanced: n=%d seed=%d dim=%d %s" % (n, seed, dim, per))
        if n <= 144:
            for a, b in ((0, 1), (0, 2), (1, 2)):
                pairs = collections.Counter((c[a], c[b]) for c in cards)
                self.assertEqual(max(pairs.values()), 1, "two agents share two parts: n=%d seed=%d" % (n, seed))
        return cards

    def test_16_agents_unique_balanced(self):
        cards = self.check(16, 7)
        self.assertEqual(len({c[0] for c in cards}), 15)
        self.assertEqual(len({c[1] for c in cards}), 12)
        self.assertEqual(len({c[2] for c in cards}), 12)

    def test_guarantees_hold_across_sizes_and_seeds(self):
        for n in (1, 2, 4, 7, 15, 16):
            for seed in range(25):
                self.check(n, seed)

    def test_deterministic_for_a_seed(self):
        self.assertEqual(B.deal(16, 42, self.data), B.deal(16, 42, self.data))
        self.assertNotEqual(B.deal(16, 42, self.data), B.deal(16, 43, self.data))

    def test_out_of_range(self):
        with self.assertRaises(B.ArenaError):
            B.deal(0, 1, self.data)
        with self.assertRaises(B.ArenaError):
            B.deal(2161, 1, self.data)

    def test_pairing_prefers_different_reasoning_modes(self):
        for seed in range(50):
            st = B.new_state(16, seed, self.data, os.path.join(tempfile.gettempdir(), "arena-unused"))
            same = 0
            for m in st["rounds"][0]["matches"]:
                a, b = st["agents"][m["a"]], st["agents"][m["b"]]
                same += a["card"]["reasoning"]["id"] == b["card"]["reasoning"]["id"]
            self.assertLessEqual(same, 1, "at most one forced same-mode match in an 8-match round")


class Plan(unittest.TestCase):
    def test_numbers(self):
        self.assertEqual(B.bracket_sizes(16), [16, 8, 4, 2, 1])
        t = B.plan_totals(16)
        self.assertEqual((t["rounds"], t["calls"], t["waves"]), (4, 106, 17))
        self.assertEqual(B.plan_totals(8)["calls"], 50)

    def test_calls_count_two_judges_per_match(self):
        self.assertEqual(B.CALLS_PER_MATCH, 2 + 2 + 2)
        t = B.plan_totals(4)
        self.assertEqual([r["calls"] for r in t["rows"]], [12, 6])
        self.assertEqual(t["calls"], 4 + 2 * (2 + 2 + 2) + 1 * (2 + 2 + 2))
        self.assertEqual(t["calls"], 22)
        self.assertEqual(B.FINAL_CALLS, 2)

    def test_cli_plan(self):
        r = cli("plan", "--agents", 4)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertRegex(r.stdout, r"total\s+22\s+7")
        self.assertIn("plus 2 calls for the final check", r.stdout)


class Verdicts(unittest.TestCase):
    def scores(self, c, m, s, r, cl, fatal=False):
        return scores(c, m, s, r, cl, fatal)

    def test_weights_match_the_rubric(self):
        with open(os.path.join(SKILL, "rubric.md"), encoding="utf-8") as fh:
            rows = re.findall(r"^\| (\w+) \| (\d+) \|", fh.read(), re.M)
        self.assertEqual([(k.lower(), int(w)) for k, w in rows], list(B.WEIGHTS))
        self.assertEqual(sum(w for _, w in B.WEIGHTS), 100)

    def test_total(self):
        self.assertEqual(B.weighted_total(self.scores(10, 10, 10, 10, 10)), 100.0)
        self.assertEqual(B.weighted_total(self.scores(8, 6, 7, 5, 9)), 68.5)
        self.assertIsNone(B.weighted_total({"correctness": 8}))

    def test_scores_beat_the_judges_pick(self):
        v = {"scores": {"a001": self.scores(5, 5, 5, 5, 5), "a002": self.scores(8, 8, 8, 8, 8)}, "winner": "a001"}
        w, totals, note = B.decide(v, "a001", "a002")
        self.assertEqual(w, "a002")
        self.assertIn("scores win", note)

    def test_fatal_rule(self):
        v = {"scores": {"a001": self.scores(9, 9, 9, 9, 9, fatal=True), "a002": self.scores(4, 4, 4, 4, 4)}}
        self.assertEqual(B.decide(v, "a001", "a002")[0], "a002")

    def test_tie_goes_to_fewer_standing_attacks(self):
        v = {"scores": {"a001": self.scores(7, 7, 7, 7, 7), "a002": self.scores(7, 7, 7, 7, 7)},
             "standing": {"a001": ["x", "y"], "a002": ["z"]}}
        self.assertEqual(B.decide(v, "a001", "a002")[0], "a002")

    def test_incomplete_scores_fall_back_to_the_pick(self):
        v = {"scores": {"a001": {"correctness": 3}}, "winner": "a001"}
        self.assertEqual(B.decide(v, "a001", "a002")[0], "a001")
        with self.assertRaises(B.ArenaError):
            B.decide({"scores": {}}, "a001", "a002")

    def test_json_inside_a_code_fence(self):
        self.assertEqual(B.extract_json('```json\n{"winner": "a001"}\n```'), {"winner": "a001"})
        self.assertIsNone(B.extract_json("no json here"))


class Combine(unittest.TestCase):
    A, X = "a001", "a002"

    def test_two_agreeing_verdicts(self):
        v1 = verdict(self.A, self.X, flat(8), flat(6), survived=["s1", "s2"], reason="first")
        v2 = verdict(self.A, self.X, flat(7), flat(5), survived=["s2", "s3"], reason="second")
        c = B.combine(v1, v2, self.A, self.X, 1, "r1-m01")
        self.assertEqual(c["winner"], self.A)
        self.assertEqual(c["totals"], {self.A: 75.0, self.X: 55.0})
        self.assertFalse(c["split"])
        self.assertEqual(c["reason"], "first")
        self.assertEqual(B._union(c["verdicts"], "survived"), ["s1", "s2", "s3"])

    def test_split_is_decided_by_averaged_totals(self):
        v1 = verdict(self.A, self.X, flat(8), flat(7))
        v2 = verdict(self.A, self.X, flat(5), flat(9), reason="second")
        c = B.combine(v1, v2, self.A, self.X, 1, "r1-m01")
        self.assertEqual(c["winner"], self.X)
        self.assertEqual(c["totals"], {self.A: 65.0, self.X: 80.0})
        self.assertTrue(c["split"])
        self.assertEqual(c["reason"], "second", "the reason comes from the verdict that agrees with the winner")
        self.assertIn("judges split", c["notes"])
        v1 = verdict(self.A, self.X, flat(9), flat(5))
        v2 = verdict(self.A, self.X, flat(3), flat(4))
        c = B.combine(v1, v2, self.A, self.X, 1, "r1-m01")
        self.assertEqual((c["winner"], c["split"]), (self.A, True))
        self.assertEqual(c["totals"], {self.A: 60.0, self.X: 45.0})
        v2 = verdict(self.A, self.X, flat(5), flat(9))
        c = B.combine(v1, v2, self.A, self.X, 1, "k")
        self.assertEqual(c["totals"][self.A], c["totals"][self.X])
        self.assertTrue(c["split"])

    def test_fatal_only_if_both_judges_say_so(self):
        one = B.combine(verdict(self.A, self.X, flat(9, fatal=True), flat(4)),
                        verdict(self.A, self.X, flat(9), flat(4)), self.A, self.X, 1, "k")
        self.assertEqual(one["winner"], self.A, "fatal in one verdict only does not count")
        both = B.combine(verdict(self.A, self.X, flat(9, fatal=True), flat(4)),
                         verdict(self.A, self.X, flat(9, fatal=True), flat(4)), self.A, self.X, 1, "k")
        self.assertEqual(both["winner"], self.X, "fatal in both cannot beat a non-fatal one")
        neither = B.combine(verdict(self.A, self.X, flat(9, fatal=True), flat(4, fatal=True)),
                            verdict(self.A, self.X, flat(9, fatal=True), flat(4, fatal=True)), self.A, self.X, 1, "k")
        self.assertEqual(neither["winner"], self.A, "both fatal in both falls back to the totals")

    def test_tie_breaks_on_standing_attacks_then_correctness(self):
        st = lambda a, b: {self.A: ["x"] * a, self.X: ["x"] * b}
        v1 = verdict(self.A, self.X, flat(7), flat(7), standing=st(1, 0))
        v2 = verdict(self.A, self.X, flat(7), flat(7), standing=st(2, 0))
        self.assertEqual(B.combine(v1, v2, self.A, self.X, 1, "k")["winner"], self.X)
        hi = scores(8, 2, 8, 8, 8)
        lo = scores(3, 8, 8, 8, 8)
        self.assertEqual(B.weighted_total(hi), B.weighted_total(lo))
        v1 = verdict(self.A, self.X, hi, lo, standing=st(0, 0))
        v2 = verdict(self.A, self.X, hi, lo, standing=st(0, 0))
        self.assertEqual(B.combine(v1, v2, self.A, self.X, 1, "k")["winner"], self.A)

    def test_exact_tie_is_deterministic_and_ignores_position(self):
        v = verdict(self.A, self.X, flat(7), flat(7))
        swapped = verdict(self.X, self.A, flat(7), flat(7))
        picks = set()
        for key in ("r1-m%02d" % i for i in range(40)):
            first = B.combine(v, v, self.A, self.X, 5, key)
            again = B.combine(v, v, self.A, self.X, 5, key)
            flipped = B.combine(swapped, swapped, self.X, self.A, 5, key)
            self.assertEqual(first["winner"], again["winner"])
            self.assertEqual(first["winner"], flipped["winner"], "the pick does not depend on which side is first")
            picks.add(first["winner"])
        self.assertEqual(picks, {self.A, self.X}, "over many matches the coin lands on both sides")
        self.assertIn("exact tie, decided by the seed", B.combine(v, v, self.A, self.X, 5, "k")["notes"])

    def test_tie_with_no_pick_is_not_unreadable(self):
        v = verdict(self.A, self.X, flat(7), flat(7))
        self.assertIsNone(B.decide(v, self.A, self.X, allow_tie=True)[0])
        with self.assertRaises(B.ArenaError):
            B.decide(v, self.A, self.X)

    def test_incomplete_scores_average_only_what_exists(self):
        v1 = verdict(self.A, self.X, flat(8), flat(7), winner=self.A)
        v2 = {"scores": {self.A: {"correctness": 8}}, "winner": self.A}
        c = B.combine(v1, v2, self.A, self.X, 1, "k")
        self.assertEqual(c["winner"], self.A)
        self.assertEqual(c["totals"], {self.A: 80.0, self.X: 70.0})
        v2 = {"scores": {self.A: {"correctness": 8}}, "winner": self.X}
        with self.assertRaises(B.ArenaError):
            B.combine(v1, v2, self.A, self.X, 1, "k")

    def test_final_swap_relabels_the_second_verdict(self):
        v = {"scores": {"X": flat(4), "Y": flat(8)}, "winner": "Y", "reason": "Y is right and X is not",
             "standing": {"X": ["a"], "Y": []}}
        s = B._swap_xy(v)
        self.assertEqual(s["scores"]["x"], flat(8))
        self.assertEqual(s["scores"]["y"], flat(4))
        self.assertEqual(s["winner"], "X")
        self.assertEqual(s["standing"], {"x": [], "y": ["a"]})
        self.assertEqual(s["reason"], "X is right and Y is not")


class FullPipelineWithFakeAgents(TempDir):
    """Every phase, through the CLI, with fake sub-agents writing the files real ones would."""

    TASK = "Write a haiku about the sea.\nIt must mention salt.\nLiteral braces stay: {{name}} and {not_a_placeholder}."

    def fake_outputs(self, state, phase, jobs, rng):
        for j in jobs:
            for path in j["outputs"]:
                os.makedirs(os.path.dirname(path), exist_ok=True)
            if phase == "spawn":
                body = "Salt on the wind, from %s." % j["agent"]
                write(j["outputs"][0], body)
            elif phase == "attack":
                write(j["outputs"][0], "ATTACK 1 [MINOR] too short\nWhere: line 1\nProblem: it is short.\n")
            elif phase == "defend":
                write(j["outputs"][0], "ATTACK 1: CONCEDE. Made it longer.\n")
                write(j["outputs"][1], "Salt on the long wind, revised by %s." % j["agent"])
            elif phase == "judge":
                a, b = j["a"], j["b"]
                s = lambda: {k: rng.randint(3, 10) for k, _ in B.WEIGHTS}
                v = {"match": j["match"], "scores": {a: s(), b: s()}, "winner": a, "reason": "fake",
                     "survived": ["too short"], "standing": {a: [], b: []}}
                write(j["outputs"][0], json.dumps(v))
            elif phase == "final":
                hi, lo = ("Y", "X") if j["swap"] else ("X", "Y")
                v = {"scores": {hi: {k: 8 for k, _ in B.WEIGHTS}, lo: {k: 4 for k, _ in B.WEIGHTS}},
                     "winner": hi, "reason": "fake", "fixed": ["salt"]}
                write(j["outputs"][0], json.dumps(v))

    def test_every_phase_to_done(self):
        d = os.path.join(self.tmp, "run")
        task_file = os.path.join(self.tmp, "task.md")
        base_file = os.path.join(self.tmp, "baseline.md")
        write(task_file, self.TASK)
        write(base_file, "The sea is big.")
        init = self.ok("init", "--agents", 5, "--seed", 9, "--task-file", task_file, "--baseline-file", base_file, "--dir", d)
        self.assertIn("including the final check", init)
        self.assertTrue(os.path.isfile(os.path.join(d, "rubric.md")), "the run has its own rubric copy")
        rng = random.Random(9)
        seen = []
        for _ in range(200):
            out = self.ok("next", "--dir", d)
            phase = re.search(r"^(NEXT: (\w+)|DONE)", out, re.M)
            phase = "done" if phase.group(0) == "DONE" else phase.group(2)
            seen.append(phase)
            if phase == "done":
                break
            if phase in ("collect", "advance"):
                self.ok(phase, "--dir", d)
                continue
            listing = self.ok("prompts", phase, "--dir", d)
            state = load(d)
            jobs = B.phase_jobs(state, phase)
            if phase == "judge":
                self.assertEqual(len(jobs), 2 * len(B.current_round(state)["matches"]))
            if phase == "final":
                self.assertEqual(len(jobs), 2)
            if phase in ("judge", "final"):
                self.assertEqual(len({j["id"] for j in jobs}), len(jobs), "every job has its own id")
                self.assertEqual(len({j["outputs"][0] for j in jobs}), len(jobs), "and its own output file")
            for j in jobs:
                self.assertIn(j["prompt"], listing)
                with open(j["prompt"], encoding="utf-8") as fh:
                    brief = fh.read()
                self.assertNotIn("{{agent", brief)
                self.assertNotIn("{{out", brief)
                self.assertNotRegex(brief.replace("{{name}}", ""), r"\{\{\w+\}\}", "unfilled placeholder")
                if phase == "spawn":
                    task_block = brief.split("=== THE TASK (identical for every competitor) ===\n")[1]
                    task_block = task_block.split("\n=== END OF THE TASK ===")[0]
                    self.assertEqual(task_block, self.TASK)
                    card = state["agents"][j["agent"]]["card"]
                    self.assertIn("Reasoning mode: %s." % card["reasoning"]["name"], brief)
                    self.assertIn("NOT satisfied", brief)
                if phase == "judge":
                    self.assertNotIn("Reasoning mode", brief, "judges never see the cards")
            self.fake_outputs(state, phase, jobs, rng)
            self.ok("check", phase, "--dir", d)
        self.assertEqual(seen[-1], "done")
        self.assertIn("spawn", seen)
        self.assertIn("final", seen)
        self.assertEqual(seen.count("advance"), 3, "5 agents take 3 rounds")
        state = load(d)
        champ = state["agents"][state["champion"]]
        self.assertIn(".solution.md", champ["solution"], "the champion carries its revised solution")
        self.assertIn("revised by %s" % state["champion"], read(champ["solution"]))
        pair = {read(os.path.join(d, "final", "X.md")).strip(), read(os.path.join(d, "final", "Y.md")).strip()}
        self.assertIn("The sea is big.", pair)
        rep = json.loads(self.ok("winner", "--json", "--dir", d))
        self.assertEqual(rep["rounds"], 3)
        self.assertEqual(rep["final"]["better"], state["final"]["X"])
        self.assertFalse(rep["final"]["split"])
        self.assertTrue(rep["attacks_survived"])
        self.assertEqual(rep["judged"], 4)
        self.assertIn("judges split on %d of 4 matches" % rep["judges_split"], self.ok("winner", "--dir", d))
        self.assertIn("judges split on %d of 4 matches" % rep["judges_split"], self.ok("status", "--dir", d))

    def test_spawn_briefs_share_one_task_and_differ_in_card(self):
        d = os.path.join(self.tmp, "run16")
        self.ok("init", "--agents", 16, "--seed", 4, "--task", self.TASK, "--dir", d)
        self.ok("prompts", "spawn", "--dir", d)
        blocks, cards = set(), set()
        for name in sorted(os.listdir(os.path.join(d, "prompts", "r0"))):
            brief = read(os.path.join(d, "prompts", "r0", name))
            blocks.add(brief.split("=== THE TASK (identical for every competitor) ===\n")[1].split("\n=== END")[0])
            cards.add(brief.split("=== YOUR STRATEGY CARD ===")[1].split("=== END OF THE CARD ===")[0])
        self.assertEqual(len(os.listdir(os.path.join(d, "prompts", "r0"))), 16)
        self.assertEqual(blocks, {self.TASK}, "every competitor gets the exact same task text")
        self.assertEqual(len(cards), 16, "every competitor gets a different card")

    def test_unreadable_verdict_is_set_aside_and_rerun(self):
        d = os.path.join(self.tmp, "bad")
        self.ok("init", "--agents", 2, "--seed", 1, "--task", "t", "--dir", d)
        state = load(d)
        m = state["rounds"][0]["matches"][0]
        path = B.verdict_out(d, 1, m["id"])
        write(path, "the judge rambled and wrote no json")
        r = cli("collect", "--dir", d)
        self.assertEqual(r.returncode, 1)
        self.assertIn("unreadable", r.stdout)
        self.assertFalse(os.path.exists(path))
        self.assertTrue(os.path.exists(path + ".unreadable"))


class SwapJudging(TempDir):
    def start(self, agents=2, baseline=False):
        d = os.path.join(self.tmp, "run")
        args = ["init", "--agents", agents, "--seed", 5, "--task", "Do the thing.", "--dir", d]
        if baseline:
            base = os.path.join(self.tmp, "baseline.md")
            write(base, "old answer")
            args += ["--baseline-file", base]
        self.ok(*args)
        return d

    def judge_briefs(self, d):
        self.ok("prompts", "judge", "--dir", d)
        state = load(d)
        return state, {j["id"]: read(j["prompt"]) for j in B.phase_jobs(state, "judge")}

    def test_cap_refuses_17_and_allows_16(self):
        d = os.path.join(self.tmp, "cap")
        self.assertEqual(B.MAX_AGENTS, 16)
        r = cli("init", "--agents", 17, "--task", "t", "--dir", d)
        self.assertEqual(r.returncode, 2)
        self.assertIn("capped at 16", r.stderr)
        self.assertFalse(os.path.exists(d), "a refused init writes nothing")
        r = cli("plan", "--agents", 17)
        self.assertEqual(r.returncode, 2)
        self.assertIn("capped at 16", r.stderr)
        self.assertEqual(cli("plan", "--agents", 16).returncode, 0)
        self.ok("init", "--agents", 16, "--task", "t", "--dir", d)

    def test_swapped_brief_reverses_first_and_second(self):
        d = self.start()
        state, briefs = self.judge_briefs(d)
        m = state["rounds"][0]["matches"][0]
        a, b = m["a"], m["b"]
        normal, swapped = briefs[m["id"] + ".judge"], briefs[m["id"] + ".judge-swap"]
        block = re.compile(r"^Solution (\w+)\n- revised solution: (\S+)\n- attacks it received: (\S+)\n- its defense: (\S+)$", re.M)
        n, s = block.findall(normal), block.findall(swapped)
        self.assertEqual([x[0] for x in n], [a, b])
        self.assertEqual([x[0] for x in s], [b, a])
        self.assertEqual(n[::-1], s, "same paths per solution, only the order changes")
        self.assertEqual(n[0][1], B.revised_out(d, 1, m["id"], a))
        self.assertEqual(n[0][2], B.attack_out(d, 1, m["id"], b))
        self.assertEqual(n[0][3], B.defense_out(d, 1, m["id"], a))
        self.assertIn('"winner": "%s or %s"' % (a, b), normal)
        self.assertIn('"winner": "%s or %s"' % (b, a), swapped)
        self.assertIn(B.verdict_out(d, 1, m["id"]), normal)
        self.assertIn(B.verdict_swap_out(d, 1, m["id"]), swapped)
        self.assertNotIn(B.verdict_swap_out(d, 1, m["id"]), normal)

    def test_swapped_final_brief_reverses_x_and_y(self):
        d = self.start(baseline=True)
        state = load(d)
        state["champion"] = "a001"
        state["final"] = {"X": "champion", "Y": "baseline", "result": None}
        jobs = B.phase_jobs(state, "final")
        self.assertEqual([j["id"] for j in jobs], ["final.judge", "final.judge-swap"])
        templates = B.load_templates()
        normal = B.render_job(state, jobs[0], templates, "t")
        swapped = B.render_job(state, jobs[1], templates, "t")
        x, y = os.path.join(d, "final", "X.md"), os.path.join(d, "final", "Y.md")
        self.assertIn("Solution X: %s\nSolution Y: %s" % (x, y), normal)
        self.assertIn("Solution X: %s\nSolution Y: %s" % (y, x), swapped)

    def test_templates_use_first_and_second_for_the_order(self):
        judge = B.load_templates()["judge"]
        for name in ("first", "second", "first_solution", "second_solution", "first_attacks",
                     "second_attacks", "first_defense", "second_defense"):
            self.assertIn("{{%s}}" % name, judge)

    def write_pair(self, d, m, v1, v2):
        write(B.verdict_out(d, 1, m["id"]), json.dumps(v1))
        if v2 is not None:
            write(B.verdict_swap_out(d, 1, m["id"]), json.dumps(v2))

    def test_collect_needs_both_verdicts(self):
        d = self.start()
        m = load(d)["rounds"][0]["matches"][0]
        a, b = m["a"], m["b"]
        self.write_pair(d, m, verdict(a, b, flat(8), flat(6)), None)
        r = cli("collect", "--dir", d)
        self.assertEqual(r.returncode, 1)
        self.assertIn("missing", r.stdout)
        self.assertIn("swapped verdict", r.stdout)
        self.assertIsNone(load(d)["rounds"][0]["matches"][0]["winner"], "the orchestrator never decides on one verdict")
        self.assertEqual(cli("check", "judge", "--dir", d).returncode, 1)
        self.assertIn("judge: 1 of 2 job(s) done", cli("check", "judge", "--dir", d).stdout)
        self.assertIn("%s.judge-swap" % m["id"], cli("check", "judge", "--dir", d).stdout)

    def test_bad_swapped_verdict_is_set_aside_alone(self):
        d = self.start()
        m = load(d)["rounds"][0]["matches"][0]
        a, b = m["a"], m["b"]
        self.write_pair(d, m, verdict(a, b, flat(8), flat(6)), None)
        write(B.verdict_swap_out(d, 1, m["id"]), "no json at all")
        r = cli("collect", "--dir", d)
        self.assertEqual(r.returncode, 1)
        self.assertIn("unreadable", r.stdout)
        self.assertTrue(os.path.exists(B.verdict_out(d, 1, m["id"])), "the good verdict stays")
        self.assertTrue(os.path.exists(B.verdict_swap_out(d, 1, m["id"]) + ".unreadable"))
        self.assertFalse(os.path.exists(B.verdict_swap_out(d, 1, m["id"])))

    def test_collect_records_the_combined_verdict(self):
        d = self.start()
        m = load(d)["rounds"][0]["matches"][0]
        a, b = m["a"], m["b"]
        self.write_pair(d, m, verdict(a, b, flat(8), flat(6), survived=["s1"]),
                        verdict(b, a, flat(5), flat(7), survived=["s2"]))
        out = self.ok("collect", "--dir", d)
        self.assertIn("%s beat %s, 75 to 55" % (a, b), out)
        rec = load(d)["rounds"][0]["matches"][0]
        self.assertEqual((rec["winner"], rec["loser"], rec["source"], rec["split"]), (a, b, "judge", False))
        self.assertEqual(rec["scores"], {a: 75.0, b: 55.0})
        self.assertEqual(rec["survived"], ["s1", "s2"])
        self.assertIn("judges split on 0 of 1 matches", self.ok("status", "--dir", d))

    def test_split_count_reaches_status_and_winner(self):
        d = self.start(agents=4)
        rd = load(d)["rounds"][0]
        first, second = rd["matches"]
        self.write_pair(d, first, verdict(first["a"], first["b"], flat(8), flat(7)),
                        verdict(first["a"], first["b"], flat(5), flat(9)))
        self.write_pair(d, second, verdict(second["a"], second["b"], flat(8), flat(6)),
                        verdict(second["a"], second["b"], flat(8), flat(6)))
        out = self.ok("collect", "--dir", d)
        self.assertIn("judges split", out)
        rec = load(d)["rounds"][0]["matches"]
        self.assertEqual(rec[0]["winner"], first["b"], "the averaged totals decide a split")
        self.assertEqual([x["split"] for x in rec], [True, False])
        self.assertIn("judges split on 1 of 2 matches", self.ok("status", "--dir", d))
        self.assertEqual(json.loads(self.ok("status", "--json", "--dir", d))["judges_split"], 1)
        self.ok("advance", "--dir", d)
        rd = load(d)["rounds"][1]
        m = rd["matches"][0]
        write(B.verdict_out(d, 2, m["id"]), json.dumps(verdict(m["a"], m["b"], flat(8), flat(6))))
        write(B.verdict_swap_out(d, 2, m["id"]), json.dumps(verdict(m["a"], m["b"], flat(8), flat(6))))
        self.ok("collect", "--dir", d)
        self.ok("advance", "--dir", d)
        self.assertIn("judges split on 1 of 3 matches", self.ok("winner", "--dir", d))

    def test_final_check_combines_two_swapped_verdicts(self):
        d = self.start(baseline=True)
        state = load(d)
        state["champion"] = "a001"
        state["final"] = {"X": "baseline", "Y": "champion", "result": None}
        B.save_state(state)
        write(B.final_out(d), json.dumps({"scores": {"X": flat(4), "Y": flat(8)}, "winner": "Y",
                                          "reason": "Y wins", "fixed": ["f1"]}))
        write(B.final_swap_out(d), json.dumps({"scores": {"X": flat(6), "Y": flat(5)}, "winner": "X",
                                               "reason": "X wins", "fixed": ["f2"]}))
        out = self.ok("collect", "--dir", d)
        self.assertIn("champion is better", out)
        res = load(d)["final"]["result"]
        self.assertEqual(res["better"], "champion")
        self.assertEqual((res["champion_total"], res["baseline_total"]), (70.0, 45.0))
        self.assertTrue(res["split"] is False)
        self.assertEqual(res["reason"], "Y wins")

    def test_final_check_split_is_recorded(self):
        d = self.start(baseline=True)
        state = load(d)
        state["champion"] = "a001"
        state["final"] = {"X": "champion", "Y": "baseline", "result": None}
        B.save_state(state)
        write(B.final_out(d), json.dumps({"scores": {"X": flat(9), "Y": flat(5)}, "winner": "X"}))
        write(B.final_swap_out(d), json.dumps({"scores": {"X": flat(9), "Y": flat(5)}, "winner": "X"}))
        self.ok("collect", "--dir", d)
        res = load(d)["final"]["result"]
        self.assertTrue(res["split"])
        self.assertEqual((res["champion_total"], res["baseline_total"]), (70.0, 70.0))
        self.assertIn(res["better"], ("champion", "baseline"))


class Guards(TempDir):
    def test_init_refuses_to_overwrite_and_bad_sizes(self):
        d = os.path.join(self.tmp, "run")
        self.ok("init", "--agents", 4, "--task", "t", "--dir", d)
        self.assertEqual(cli("init", "--agents", 4, "--task", "t", "--dir", d).returncode, 2)
        self.assertEqual(cli("init", "--agents", 0, "--task", "t", "--dir", d + "2").returncode, 2)
        self.assertEqual(cli("init", "--agents", 17, "--task", "t", "--dir", d + "3").returncode, 2)
        self.assertEqual(cli("init", "--quick", "--agents", 8, "--task", "t", "--dir", d + "4").returncode, 2)
        self.assertEqual(cli("init", "--agents", 4, "--task", "   ", "--dir", d + "5").returncode, 2)

    def test_default_and_quick_are_4(self):
        d = os.path.join(self.tmp, "quick")
        self.ok("init", "--quick", "--task", "t", "--dir", d)
        self.assertEqual(load(d)["agents_n"], 4)
        d = os.path.join(self.tmp, "default")
        self.ok("init", "--task", "t", "--dir", d)
        self.assertEqual(load(d)["agents_n"], 4)

    def test_record_rejects_an_outsider(self):
        d = os.path.join(self.tmp, "rec")
        self.ok("init", "--agents", 4, "--seed", 2, "--task", "t", "--dir", d)
        m = load(d)["rounds"][0]["matches"][0]
        outsider = next(a for a in load(d)["agents"] if a not in (m["a"], m["b"]))
        self.assertEqual(cli("record", m["id"], outsider, "--dir", d).returncode, 2)
        self.assertEqual(cli("advance", "--dir", d).returncode, 2, "cannot advance with open matches")

    def test_plan_rejects_a_zero_wave(self):
        r = cli("plan", "--agents", 4, "--wave", 0)
        self.assertEqual(r.returncode, 2, r.stderr)
        self.assertIn("--wave must be at least 1", r.stderr)

    def test_a_no_output_stub_never_replaces_a_solution(self):
        d = os.path.join(self.tmp, "stub")
        self.ok("init", "--agents", 4, "--seed", 3, "--task", "t", "--dir", d)
        state = load(d)
        m = state["rounds"][0]["matches"][0]
        before = state["agents"][m["a"]]["solution"]
        write(B.revised_out(state["dir"], 1, m["id"], m["a"]), "NO OUTPUT" + chr(10))
        write(B.revised_out(state["dir"], 1, m["id"], m["b"]), "a real revision" + chr(10))
        for x in state["rounds"][0]["matches"]:
            self.ok("record", x["id"], x["a"], "--dir", d)
        self.ok("advance", "--dir", d)
        after = load(d)["agents"]
        self.assertEqual(after[m["a"]]["solution"], before)
        self.assertEqual(after[m["b"]]["solution"], B.revised_out(state["dir"], 1, m["id"], m["b"]))

    def test_templates_are_all_in_skill_md(self):
        self.assertEqual(sorted(B.load_templates()), sorted(B.TEMPLATES))

    def test_no_em_dashes_in_the_skill(self):
        for root, dirs, files in os.walk(SKILL):
            dirs[:] = [x for x in dirs if x not in (".git", "__pycache__")]
            for name in files:
                path = os.path.join(root, name)
                with open(path, encoding="utf-8", errors="ignore") as fh:
                    text = fh.read()
                self.assertNotIn(EM_DASH, text, "em dash in %s" % os.path.relpath(path, SKILL))
                self.assertNotIn(EN_DASH, text, "en dash in %s" % os.path.relpath(path, SKILL))


if __name__ == "__main__":
    unittest.main(verbosity=2)
