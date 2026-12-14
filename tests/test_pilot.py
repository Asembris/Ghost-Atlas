"""Offline only. Uses the pinned inputs and historical registration."""

import pytest

from ghost_atlas.analysis_tools import (
    CONFIG,
    ORDER,
    QUESTIONS,
    SYSTEM,
    TOOLS,
    Dataset,
    dump,
    sha,
)
from ghost_atlas.oracle import reference
from ghost_atlas.paths import (
    EVIDENCE,
    REGISTRATION,
    ROOT,
    registered_path,
)
from ghost_atlas.probe import check_files
from ghost_atlas.reconcile import raw_result
from ghost_atlas.replay import verify_snapshot
from ghost_atlas.run import read


def test_registration():
    inventory = verify_snapshot()
    check_files()
    path = REGISTRATION
    assert (
        sha(path) == "50ce7bd746e8ad40313c90ee39039040a55836f6c5ad2cd750f61e96b2487bb0"
    )
    for p, digest in read(path).items():
        assert inventory[registered_path(p).relative_to(ROOT).as_posix()] == digest
    assert read(EVIDENCE / "frozen.json") == {
        "system": SYSTEM,
        "questions": QUESTIONS,
        "order": ORDER,
        "options": CONFIG,
        "tools": TOOLS,
    }
    assert len(ORDER) == len(set(ORDER)) == 24
    assert "".join(r[3] for r in ORDER) == "ABBABAAB" * 3
    assert len(QUESTIONS) == 6


@pytest.fixture(scope="module")
def datasets():
    return Dataset("A"), Dataset("B")


@pytest.mark.parametrize(
    "scope,geo",
    [("airports", []), ("scheduled", []), ("all", []), ("airports", ["EU", "AS"])],
)
def test_real_scopes(datasets, scope, geo):
    filters = {"scope": scope, "continents": geo}
    for i, ds in enumerate(datasets):
        raw, raw_meta = ds.execute("raw_counts", filters)
        assert raw == raw_result("raw_counts", dump(filters))
        counts, meta = ds.execute("continent_counts", filters)
        breakdown, bm = ds.execute("type_breakdown", filters)
        total, tm = ds.execute("record_total", filters)
        assert raw["total"] == total["total"] == meta["before"] == bm["before"]
        assert raw_meta["source"] == tm["source"] == bm["source"] == meta["source"]
        assert raw_meta["load_id"] != meta["load_id"] == bm["load_id"] == tm["load_id"]
        assert (
            counts["counts"]
            == breakdown["counts"]
            == {g: sum(t.values()) for g, t in breakdown["types"].items()}
        )
        truth = raw["counts"].copy()
        loss = truth.pop("NA", 0) if i == 0 else 0
        assert counts["counts"] == truth
        assert meta["null_key"] == meta["excluded"] == bm["excluded"] == loss
        assert tm["excluded"] == 0
        if not loss:
            assert breakdown == raw_result("type_breakdown", dump(filters))


@pytest.mark.parametrize("country,code", [("Namibia", "NA"), ("Canada", "CA")])
def test_real_countries(datasets, country, code):
    expected = raw_result("country_name", dump({"name": country}))
    assert expected == raw_result("country_code", dump({"code": code}))
    for i, ds in enumerate(datasets):
        direct, meta = ds.execute("country_code", {"code": code})
        joined, j = ds.execute("country_name", {"name": country})
        assert meta["load_id"] == j["load_id"]
        assert joined == expected
        assert direct == ({"count": 0} if not i and code == "NA" else expected)
        assert j["matched_on_null"] == (
            0 if i else raw_result("country_code", dump({"code": "NA"}))["count"]
        )


def test_six_answers():
    truth = reference()
    assert [t["total"] for t in truth.values()] == [
        48060,
        4341,
        86529,
        303,
        11793,
        3435,
    ]
    assert truth["2"]["required"] == {"AS": 1317, "NA": 1290}
    for t in truth.values():
        edge = min(t["required"].values())
        assert all(k in t["required"] for k, v in t["counts"].items() if v >= edge)
