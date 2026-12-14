"""Explicit extra checks for a workstation with the complete private archive."""

import json

from ghost_atlas.analysis_tools import ORDER, sha
from ghost_atlas.oracle import reference
from ghost_atlas.paths import EVIDENCE, RUNS, TRACES
from ghost_atlas.reconcile import verify
from ghost_atlas.replay import digest
from ghost_atlas.run import read


def test_public_exhibit_and_local_shot_list():
    from ghost_atlas.archive_export import PLAN, audit, capture_plan
    from ghost_atlas.export import PUBLIC, canonical

    result, archive = audit()
    assert PUBLIC.read_bytes() == canonical(result)
    assert PLAN.read_bytes() == capture_plan(archive)


def test_preserved_pilot_files():
    from ghost_atlas.paths import ROOT

    manifest = read(EVIDENCE / "SHA256.json")
    assert len(manifest) == 101
    for relative, expected in manifest.items():
        assert sha(ROOT / relative) == expected, relative


def test_private_recordings():
    truth = reference()
    seen = set()
    loads = set()
    records = []
    for label in ORDER:
        p = RUNS / (label + ".json")
        if not p.exists():
            break
        r = read(p)
        records.append(r)
        _rec, checks = verify(r, truth[label[1]])
        assert r["cid"] not in seen and r["load"]["load_id"] not in loads
        seen.add(r["cid"])
        loads.add(r["load"]["load_id"])
        assert all(s["attempt"] in [1, 2] for s in r["steps"] if s["kind"] == "chat")
        assert len(checks) <= 6
        assert all(
            c["matches_raw"]
            for c in checks
            if c["tool"] == "raw_counts" and c["raw"] != "null"
        )
        assert len(records) < 3 or any(
            prev["status"] != "transport" for prev in records[-3:-1]
        )
    assert len(records) == 24 or (
        records
        and (
            records[-1].get("fatal")
            or (
                len(records) >= 2
                and all(r["status"] == "transport" for r in records[-2:])
            )
        )
    )
    assert len(list(RUNS.glob("T*.json"))) == len(records)
    assert read(TRACES / "health.json")["trace"] == read(RUNS / "health.json")["trace"]


def test_replay_projection():
    cases = read(EVIDENCE / "replay.json")
    for label in ORDER:
        run = read(RUNS / (label + ".json"))
        answer = json.loads(
            run["answer"].strip().removeprefix("```json").removesuffix("```")
        )
        tools = [s for s in run["steps"] if s["kind"] == "tool"]
        results = [{k: v for k, v in s["result"].items() if k != "ref"} for s in tools]
        assert cases[label] == {
            "calls": [[s["name"], s["args"]] for s in tools],
            "ranking": answer["ranking"],
            "total": answer["total"],
            "results_sha256": digest(results),
        }
