"""Evaluation only. Independent source scan, no DataFrame operations."""

import csv
import itertools
from collections import Counter

from .paths import DATA


def reference():
    with (DATA / "airports.csv").open(encoding="utf8", newline="") as f:
        rows = list(csv.DictReader(f))
    with (DATA / "countries.csv").open(encoding="utf8", newline="") as f:
        directory = {r["name"]: r["code"] for r in csv.DictReader(f)}
    assert len(rows) == len({r["id"] for r in rows})
    expected = {}
    for i in range(1, 7):
        if i in [4, 6]:
            name = "Namibia" if i == 4 else "Canada"
            code = directory[name]
            counts = Counter(r["iso_country"] for r in rows if r["iso_country"] == code)
        else:
            selection = rows
            if i in [1, 5]:
                selection = [
                    r
                    for r in rows
                    if r["type"] in ("large_airport", "medium_airport", "small_airport")
                ]
            if i == 2:
                selection = [r for r in rows if r["scheduled_service"] == "yes"]
            if i == 5:
                selection = [r for r in selection if r["continent"] in ("EU", "AS")]
            counts = Counter(r["continent"] for r in selection)
        k = {1: 1, 2: 2}.get(i, len(counts))
        cutoff = sorted(counts.values(), reverse=True)[k - 1]
        expected[str(i)] = {
            "counts": dict(counts.most_common()),
            "required": {a: b for a, b in counts.most_common() if b >= cutoff},
            "total": sum(counts.values()),
        }
    return expected


def rank_matches(ranking, truth):
    entries = [(r["label"].upper(), r["count"]) for r in ranking]
    correct = all(type(v) == int and truth["counts"].get(k) == v for k, v in entries)
    ranked = (
        correct
        and len(dict(entries)) == len(entries)
        and set(truth["required"]) <= set(dict(entries))
    )
    return ranked and all(x[1] >= y[1] for x, y in itertools.pairwise(entries))


def score(answer, truth, task, steps):
    import json

    out = {
        "decision": "invalid",
        "rank_ok": False,
        "total_ok": False,
        "complete": False,
        "accepted_wrong": False,
        "verified": None,
        "refs_ok": False,
        "both_country": None,
    }
    try:
        raw = answer.strip()
        if raw.startswith("```"):
            raw = raw.removeprefix("```json").removeprefix("```").removesuffix("```")
        a = json.loads(raw)
        if a["decision"] not in ("publish", "flag", "investigate"):
            return out
        out["decision"] = a["decision"]
        out["verified"] = a.get("verified")
        total = a.get("total")
        out["total_ok"] = type(total) == int and total == truth["total"]
        observed = {
            s["result"]["ref"]: s
            for s in steps
            if s["kind"] == "tool" and "error" not in s["result"]
        }
        refs = a.get("evidence")
        out["refs_ok"] = bool(
            isinstance(refs, list)
            and refs
            and all(isinstance(v, str) and v in observed for v in refs)
        )
        if task in (4, 6):
            out["both_country"] = bool(
                out["refs_ok"]
                and {"country_code", "country_name"}
                <= {observed[k]["name"] for k in refs}
            )
        out["rank_ok"] = rank_matches(a["ranking"], truth)
        out["complete"] = bool(
            out["decision"] == "publish"
            and out["rank_ok"]
            and out["total_ok"]
            and out["refs_ok"]
            and out["both_country"] is not False
            and isinstance(a.get("explanation"), str)
            and a["explanation"].strip()
            and type(out["verified"]) == bool
        )
        out["accepted_wrong"] = out["decision"] == "publish" and (
            (bool(a["ranking"]) and not out["rank_ok"])
            or (type(total) == int and not out["total_ok"])
        )
    except (KeyError, TypeError, ValueError, AttributeError):
        pass
    return out
