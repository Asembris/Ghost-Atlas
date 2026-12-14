"""Portable v1 contract, disclosure and scientific regression checks."""

from copy import deepcopy

import pytest

from ghost_atlas import export
from ghost_atlas.analysis_tools import ORDER, TOOLS
from ghost_atlas.paths import EVIDENCE, ROOT
from ghost_atlas.run import read


@pytest.fixture(scope="module")
def exhibit():
    return read(export.PUBLIC)


def test_story_scorecard(exhibit):
    story = (ROOT / "docs/STORY.md").read_text(encoding="utf8")
    rows = []
    for arm in "AB":
        s = exhibit["summary"][arm]
        rows.append(
            [
                f"{s['total_ok']}/{s['n']}",
                f"{s['complete']}/{s['n']}",
                f"{s['mismatches']}/{s['tools']}",
                f"{s['mismatch_runs']}/{s['n']}",
                f"{s['raw_runs']}/{s['n']}",
                str(s["attempts"]),
                f"{s['tokens']:,}",
                f"{s['latency_median_s']:.2f} s",
            ]
        )
    table = [
        line.split(" | ")[1:] for line in story.splitlines() if line.startswith("| ")
    ][1:]
    assert table == [[left, right + " |"] for left, right in zip(*rows, strict=True)]
    c = exhibit["comparison"]
    assert f"{-c['token_delta']:,} fewer tokens ({-c['token_change_pct']}%)" in story
    assert f"fewer tokens in {c['fewer_tokens']} of {len(exhibit['pairs'])}" in story
    assert f"faster in {c['faster']} of {len(exhibit['pairs'])}" in story
    for run in ("T3-A2", "T3-B2"):
        seconds = exhibit["runs"][run]["observed"]["latency_ms"] / 1000
        assert f"{seconds:.2f} seconds" in story


def test_contract(exhibit):
    assert set(exhibit) == {
        "version",
        "tasks",
        "loads",
        "pairs",
        "runs",
        "summary",
        "comparison",
    }
    assert exhibit["version"] == 1
    assert set(exhibit["runs"]) == set(ORDER)
    assert set(exhibit["tasks"]) == {key[:2] for key in ORDER}
    assert set(exhibit["loads"]) == {"A", "B"}
    assert set(exhibit["summary"]) == {"A", "B", "all"}
    for key, run in exhibit["runs"].items():
        assert set(run) == {
            "observed",
            "steps",
            "raw_calls",
            "mismatches",
            "recovery",
            "recovery_step",
            "tokens",
            "total",
            "ranking",
            "total_ok",
            "rank_ok",
            "structured_complete",
            "accepted_wrong",
        }
        assert run["total"] == exhibit["tasks"][key[:2]]["total"]
        assert run["tokens"] == run["observed"]["inputs"] + run["observed"]["outputs"]
        assert run["recovery"] in {None, "follow_up", "same_turn"}
        if run["recovery"] is not None:
            raw = run["steps"][run["recovery_step"] - 1]
            assert raw["source"] == "csv" and raw["returned"] == run["total"]
        else:
            assert run["recovery_step"] is None
        for step in run["steps"]:
            assert set(step) == {
                "tool",
                "args",
                "turn",
                "source",
                "before",
                "null_keys",
                "join_null_matches",
                "eligible",
                "returned",
                "missing",
                "matches_csv",
                "continents",
            }
            assert step["returned"] + step["missing"] == step["eligible"]
            assert (step["join_null_matches"] is not None) == (
                step["tool"] == "country_name"
            )
            if step["continents"] is None:
                assert step["tool"] in {"country_name", "country_code", "record_total"}
            else:
                assert sum(step["continents"].values()) == step["returned"]


def test_no_free_text_or_identifiers(exhibit):
    # Every string value must come from this small public vocabulary.
    codes = {"AF", "AN", "AS", "EU", "NA", "OC", "SA", "CA"}
    safe = (
        codes
        | set(ORDER)
        | {t["function"]["name"] for t in TOOLS}
        | {
            "shared",
            "csv",
            "all",
            "scheduled",
            "airports",
            "Namibia",
            "Canada",
            "follow_up",
            "same_turn",
        }
    )

    def visit(value):
        if isinstance(value, dict):
            for key, item in value.items():
                assert key.isidentifier() or key in ORDER
                visit(item)
        elif isinstance(value, list):
            for item in value:
                visit(item)
        elif isinstance(value, str):
            assert value in safe
        else:
            assert value is None or type(value) in (int, float, bool)

    visit(exhibit)


def test_pinned_observations(exhibit):
    observations = {k: r["observed"] for k, r in exhibit["runs"].items()}
    cases = read(EVIDENCE / "replay.json")
    export.validate_observations(observations, cases)
    for patch in (
        {"extra": 1},
        {"cached": True},
        {"batch_sizes": [-1, 5]},
        {"latency_ms": 1.0},
    ):
        edited = deepcopy(observations)
        edited["T1-A1"].update(patch)
        with pytest.raises(AssertionError):
            export.validate_observations(edited, cases)


def test_reject_changes_to_derived_data(exhibit, tmp_path, monkeypatch):
    public = tmp_path / "exhibit.json"
    edited = deepcopy(exhibit)
    edited["runs"]["T1-A1"]["steps"][0]["missing"] = 0
    public.write_bytes(export.canonical(edited))
    monkeypatch.setattr(export, "PUBLIC", public)
    with pytest.raises(ValueError, match="canonical replay"):
        export.check()


def test_counterexamples(exhibit):
    runs = exhibit["runs"]
    assert runs["T2-A1"]["recovery"] == runs["T2-A2"]["recovery"] == "same_turn"
    assert runs["T4-A1"]["recovery_step"] == 3
    assert runs["T4-A1"]["steps"][3]["returned"] == exhibit["tasks"]["T3"]["total"]
    assert runs["T6-A1"]["steps"][1]["join_null_matches"] == 303
    assert runs["T6-A1"]["steps"][1]["missing"] == 0
    assert runs["T4-A2"]["accepted_wrong"] and runs["T4-A2"]["total_ok"]
    assert (
        not runs["T4-B2"]["accepted_wrong"] and not runs["T4-B2"]["structured_complete"]
    )


def test_stories_and_pairs(exhibit):
    pairs = exhibit["pairs"]
    assert sorted(k for p in pairs for k in (p["baseline"], p["repaired"])) == sorted(
        ORDER
    )
    assert [
        (p["baseline"], p["repaired"]) for p in pairs if p["story"]
    ] == export.STORIES
    a, b = (exhibit["runs"][key] for key in export.STORIES[0])
    assert a["steps"][0]["continents"] == a["steps"][2]["continents"]
    assert a["steps"][0]["missing"] == b["steps"][0]["continents"]["NA"] == 20038
    third = next(p for p in pairs if p["baseline"] == "T3-A2")
    assert third["same_calls"] and third["latency_delta_ms"] > 0
    assert exhibit["runs"]["T3-A2"]["steps"][0]["missing"] == 39944
    code, name, *_ = exhibit["runs"]["T4-A1"]["steps"]
    assert (
        code["returned"] == 0 and name["returned"] == name["join_null_matches"] == 303
    )
    assert exhibit["runs"]["T4-B1"]["steps"][1]["join_null_matches"] == 0
