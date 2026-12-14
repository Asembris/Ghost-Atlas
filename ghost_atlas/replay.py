"""Reproduce pilot calculations without provider messages or trace exports."""

import hashlib
import json
from collections import Counter

from .analysis_tools import ORDER, Dataset, dump, sha
from .oracle import rank_matches, reference
from .paths import EVIDENCE, ROOT
from .reconcile import raw_result
from .run import read

# Complete snapshot inventory, including local-only files, before this migration.
MANIFEST = "39d7c0f1e943032f67c29cb1544de809a814f4cbdf6e82787b80e922f4ec0cbc"
SHARED = {
    "data/airports.csv",
    "data/countries.csv",
    "evidence/registration.json",
    "evidence/frozen.json",
    "evidence/PILOT.md",
    "evidence/PROTOCOL.md",
    "evidence/data-check.txt",
    "evidence/probe-output.txt",
    "evidence/metrics.json",
}


def verify_snapshot():
    path = EVIDENCE / "SHA256.json"
    assert sha(path) == MANIFEST, "Original evidence inventory changed"
    inventory = read(path)
    for name in SHARED:
        assert sha(ROOT / name) == inventory[name], name
    return inventory


def digest(results):
    payload = json.dumps(results, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode()).hexdigest()


def main():
    if not __debug__:
        raise SystemExit("Replay requires Python assertions")
    verify_snapshot()
    assert sha(EVIDENCE / "replay.json") == (
        "f79853d88a96db0dc6bd2c62d2af11e30f3c10a6b97a972643f0b52074f32028"
    ), "Pilot projection changed"
    cases = read(EVIDENCE / "replay.json")
    assert list(cases) == ORDER
    expected = read(EVIDENCE / "metrics.json")
    truth = reference()
    frames = {arm: Dataset(arm) for arm in "AB"}
    totals = {arm: Counter() for arm in frames}
    for label, case in cases.items():
        task, arm = label[1], label[3]
        stats = totals[arm]
        results = []
        for name, args in case["calls"]:
            result, _ = frames[arm].execute(name, args)
            assert "error" not in result, label
            results.append(result)
            stats["tools"] += 1
            stats["raw_calls"] += name == "raw_counts"
            stats["mismatches"] += result != raw_result(name, dump(args))
        assert digest(results) == case["results_sha256"], label
        stats["n"] += 1
        stats["rank_ok"] += rank_matches(case["ranking"], truth[task])
        stats["total_ok"] += case["total"] == truth[task]["total"]
    for arm, stats in totals.items():
        for key in ("n", "tools", "raw_calls", "rank_ok", "total_ok"):
            assert stats[key] == expected[arm][key], (arm, key)
        assert stats["mismatches"] == {"A": 9, "B": 0}[arm]
        print(
            f"{arm} · {stats['n']} cases, {stats['tools']} calls, "
            f"{stats['mismatches']} differences from raw CSV"
        )
    print("Verified the recorded tool outputs and numerical scores.")


if __name__ == "__main__":
    main()
