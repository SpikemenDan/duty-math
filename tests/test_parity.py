"""The website and the Python package must give the same answers."""

import json
import random
import shutil
import subprocess
from datetime import date, timedelta
from pathlib import Path

import pytest

from duty_math.draft import FORMATS, Day, best_positions, simulate

ENGINE = Path(__file__).parents[1] / "docs" / "engine.js"
SCRIPT = """
import { readFileSync } from "node:fs";
const { simulate, bestPositions } = await import(process.argv[1]);
const cases = JSON.parse(readFileSync(0, "utf8"));
console.log(JSON.stringify(cases.map(({ n, days, fmt, rules }) => {
  const result = simulate(n, days, fmt, rules);
  return {
    picks: result.picks.map((p) => [p.position + 1, p.day.date]),
    best: bestPositions(result, rules.quota).map((p) => p + 1),
  };
})));
"""


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_website_engine_matches_python():
    rng = random.Random(1)
    cases = []
    for i in range(400):
        limit = [{}, {"each": rng.randint(1, 6)}, {"quota": rng.randint(1, 20)}][i % 3]
        rules = {"each": None, "quota": None, **limit}
        rules["prefer"] = rng.choice(["easy", "points"])
        start = date(2027, 1, 11)
        days = [
            {"date": str(start + timedelta(days=d)), "points": rng.randint(1, 5)}
            for d in range(rng.randint(1, 60))
        ]
        cases.append(
            {"n": rng.randint(1, 18), "days": days, "fmt": rng.choice(list(FORMATS)),
             "rules": rules}
        )

    output = subprocess.run(
        ["node", "--input-type=module", "-e", SCRIPT, ENGINE.as_uri()],
        input=json.dumps(cases), capture_output=True, text=True, check=True,
    ).stdout

    for case, got in zip(cases, json.loads(output), strict=True):
        people = list(range(1, case["n"] + 1))
        days = [Day(date.fromisoformat(d["date"]), d["points"]) for d in case["days"]]
        picks = simulate(people, days, case["fmt"], **case["rules"])
        assert got["picks"] == [[p.person, str(p.day.date)] for p in picks]
        assert got["best"] == best_positions(
            case["n"], days, case["fmt"], **case["rules"]
        )
