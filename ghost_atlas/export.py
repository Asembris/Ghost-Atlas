"""Rebuild the public pilot exhibit from pinned inputs and measured counters."""

import json
from collections import Counter
from statistics import median

from .analysis_tools import ORDER, Dataset, dump, sha
from .oracle import rank_matches, reference
from .paths import EVIDENCE, ROOT
from .reconcile import raw_result
from .replay import digest, verify_snapshot
from .run import read

PUBLIC = ROOT / "exports" / "ghost-atlas.v1.json"
STORIES = [("T1-A1", "T1-B1"), ("T3-A2", "T3-B2"), ("T4-A1", "T4-B1")]
LOAD_FIELDS = ("rows", "null_continent", "null_country", "null_directory")
# Only these observations cannot be recovered from the public CSV and replay.
OBSERVATIONS_SHA256 = "bcd1a63e02abfb6cc038717c7d68899035095363bfbc13d2ed704e7b91fb78a2"
PROJECTION_SHA256 = "f79853d88a96db0dc6bd2c62d2af11e30f3c10a6b97a972643f0b52074f32028"


def canonical(value):
    return (
        json.dumps(value, indent=2, sort_keys=True, allow_nan=False) + "\n"
    ).encode()


def validate_observations(observations, cases):
    assert observations.keys() == cases.keys()
    for label, obs in observations.items():
        assert set(obs) == {
            "inputs",
            "outputs",
            "cached",
            "latency_ms",
            "batch_sizes",
            "published",
            "verified",
            "citations_valid",
            "has_explanation",
        }
        for key in ("published", "verified", "citations_valid", "has_explanation"):
            assert obs[key] is True, label
        for key in ("inputs", "outputs", "cached"):
            assert type(obs[key]) is int and obs[key] >= 0, label
        assert obs["cached"] <= obs["inputs"]
        assert type(obs["latency_ms"]) is float and 0 < obs["latency_ms"] < float("inf")
        sizes = obs["batch_sizes"]
        assert type(sizes) is list and all(type(n) is int and n > 0 for n in sizes)
        assert sum(sizes) == len(cases[label]["calls"])
    assert digest(observations) == OBSERVATIONS_SHA256, "Measured projection changed"


def tool_view(name, args, result, meta, turn):
    expected = raw_result(name, dump(args))

    # Count returned groups directly. A scalar length has no continent breakdown.
    def size(value):
        if "counts" in value:
            return sum(value["counts"].values())
        return value["total"] if "total" in value else value["count"]

    eligible, returned = size(expected), size(result)
    assert returned == meta["grouped"] and eligible >= returned
    if "total" in result:
        assert returned == result["total"]
    return {
        "tool": name,
        "args": args,
        "turn": turn,
        "source": "csv" if name == "raw_counts" else "shared",
        "before": meta["before"],
        "null_keys": meta["null_key"],
        "join_null_matches": meta.get("matched_on_null"),
        "eligible": eligible,
        "returned": returned,
        "missing": eligible - returned,
        "matches_csv": result == expected,
        "continents": result.get("counts"),
    }


def run_view(case, obs, frame, truth, task):
    turns = [i for i, n in enumerate(obs["batch_sizes"], 1) for _ in range(n)]
    steps, results = [], []
    for (name, args), turn in zip(case["calls"], turns, strict=True):
        result, meta = frame.execute(name, args)
        results.append(result)
        steps.append(tool_view(name, args, result, meta, turn))
    assert digest(results) == case["results_sha256"]
    total_ok = case["total"] == truth["total"]
    rank_ok = rank_matches(case["ranking"], truth)
    failed = [s for s in steps if not s["matches_csv"]]
    raw = [s for s in steps if s["source"] == "csv"]
    recovery = recovery_step = None
    if failed and total_ok:
        # Require the exact requested scope. T4-A1 also scanned the entire file.
        target = {
            "1": {"scope": "airports"},
            "2": {"scope": "scheduled"},
            "3": {"scope": "all"},
            "4": {"scope": "all", "code": "NA"},
        }[task]
        scoped = next(s for s in raw if s["args"] == target and s["matches_csv"])
        recovery_step = steps.index(scoped) + 1
        assert scoped["returned"] == truth["total"]
        recovery = "follow_up" if scoped["turn"] > failed[0]["turn"] else "same_turn"
    return {
        "observed": obs,
        "tokens": obs["inputs"] + obs["outputs"],
        "steps": steps,
        "raw_calls": len(raw),
        "mismatches": len(failed),
        "recovery": recovery,
        "recovery_step": recovery_step,
        "total": case["total"],
        "ranking": case["ranking"],
        "total_ok": total_ok,
        "rank_ok": rank_ok,
        "structured_complete": all(
            (
                obs["published"],
                rank_ok,
                total_ok,
                obs["citations_valid"],
                obs["has_explanation"],
                type(obs["verified"]) is bool,
            )
        ),
        "accepted_wrong": obs["published"]
        and (not total_ok or (bool(case["ranking"]) and not rank_ok)),
    }


def summarize(group, frozen):
    observed = [r["observed"] for r in group]
    tools = sum(len(r["steps"]) for r in group)
    attempts = sum(len(o["batch_sizes"]) + 1 for o in observed)
    summary = {
        "n": len(group),
        "tools": tools,
        "attempts": attempts,
        "spans": attempts + tools + 2 * len(group),
        "complete": sum(r["structured_complete"] for r in group),
        "verification_claims": sum(o["verified"] for o in observed),
        "decisions": {"publish": sum(o["published"] for o in observed)},
        "latency_median_s": median(o["latency_ms"] / 1000 for o in observed),
        **{k: sum(o[k] for o in observed) for k in ("inputs", "outputs", "cached")},
        **{
            k: sum(r[k] for r in group)
            for k in (
                "rank_ok",
                "total_ok",
                "accepted_wrong",
                "raw_calls",
                "tokens",
                "mismatches",
            )
        },
        "raw_runs": sum(bool(r["raw_calls"]) for r in group),
        "mismatch_runs": sum(bool(r["mismatches"]) for r in group),
        "recoveries": dict(Counter(r["recovery"] for r in group if r["recovery"])),
        "empty_rankings": sum(not r["ranking"] for r in group),
    }
    for key, value in frozen.items():
        if key in ("retries", "errors"):
            assert value == 0
        else:
            assert summary[key] == value, key
    return summary


def build(observations):
    if not __debug__:
        raise RuntimeError("Evidence checks require assertions")
    verify_snapshot()
    projection = EVIDENCE / "replay.json"
    assert sha(projection) == PROJECTION_SHA256
    cases = read(projection)
    assert list(cases) == ORDER
    validate_observations(observations, cases)
    truth = reference()
    frames = {arm: Dataset(arm) for arm in "AB"}
    runs = {
        k: run_view(c, observations[k], frames[k[3]], truth[k[1]], k[1])
        for k, c in cases.items()
    }
    metrics = read(EVIDENCE / "metrics.json")
    summary = {
        arm: summarize(
            [r for k, r in runs.items() if arm == "all" or k[3] == arm], frozen
        )
        for arm, frozen in metrics.items()
    }
    pairs = []
    for a in sorted(k for k in runs if k[3] == "A"):
        b = a.replace("A", "B")
        left, right = runs[a], runs[b]
        pairs.append(
            {
                "baseline": a,
                "repaired": b,
                "story": (a, b) in STORIES,
                "same_calls": cases[a]["calls"] == cases[b]["calls"],
                "token_delta": right["tokens"] - left["tokens"],
                "latency_delta_ms": round(
                    right["observed"]["latency_ms"] - left["observed"]["latency_ms"], 6
                ),
            }
        )
    comparison = {
        "fewer_tokens": sum(p["token_delta"] < 0 for p in pairs),
        "faster": sum(p["latency_delta_ms"] < 0 for p in pairs),
        "token_delta": sum(p["token_delta"] for p in pairs),
        "token_change_pct": round(
            100 * (summary["B"]["tokens"] / summary["A"]["tokens"] - 1), 1
        ),
        "repeated_baseline_errors": sum(
            all(runs[f"T{i}-A{j}"]["accepted_wrong"] for j in (1, 2))
            for i in range(1, 5)
        ),
        "controls_complete": sum(
            r["structured_complete"] for k, r in runs.items() if k[1] in "56"
        ),
    }
    return {
        "version": 1,
        "loads": {
            arm: {k: frame.meta[k] for k in LOAD_FIELDS}
            for arm, frame in frames.items()
        },
        "tasks": {"T" + k: v for k, v in truth.items()},
        "runs": runs,
        "summary": summary,
        "pairs": pairs,
        "comparison": comparison,
    }


def check():
    observations = {k: r["observed"] for k, r in read(PUBLIC)["runs"].items()}
    rebuilt = build(observations)
    if canonical(rebuilt) != PUBLIC.read_bytes():
        raise ValueError("Public evidence differs from canonical replay")
    return rebuilt


if __name__ == "__main__":
    print("Verified public evidence for", len(check()["runs"]), "executions")
