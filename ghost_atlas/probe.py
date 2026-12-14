"""Offline, deterministic data-layer check. No API calls or model inference."""

import csv
import hashlib
from collections import Counter

import pandas as pd

from .paths import DATA

AIR = DATA / "airports.csv"
COUNTRIES = DATA / "countries.csv"
TYPES = {"small_airport", "medium_airport", "large_airport"}


def ensure(ok, what):
    if not ok:
        raise ValueError(what)


def check_files():
    for file, digest in [
        (AIR, "771c112cabb4802415ee9616771b6ab870069d7d602cd45fb5b10c39289e4e19"),
        (COUNTRIES, "2a9dbee691125b0cdb8ceb5fe227c48c903f99c488963b8e53e2ab366521c639"),
    ]:
        ensure(
            hashlib.sha256(file.read_bytes()).hexdigest() == digest,
            "Snapshot changed: " + file.name,
        )


def raw_groups():
    with AIR.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    ensure(
        len({r["id"] for r in rows}) == len(rows) == 86529,
        "Record count or duplicate ID",
    )
    return [
        rows,
        [r for r in rows if r["type"] in TYPES],
        [r for r in rows if r["scheduled_service"] == "yes"],
    ]


def evidence():
    check_files()
    oracle = raw_groups()
    cases = ["all records", "airport types only", "scheduled service"]
    for parser, options in [
        ("defaults", {}),
        ("dtype=str", {"dtype": str}),
        ("schema-aware", {"keep_default_na": False, "na_values": [""]}),
    ]:
        frame = pd.read_csv(AIR, **options)
        lookup = pd.read_csv(COUNTRIES, **options)
        print(
            "\n" + parser + "   missing continent keys =", frame.continent.isna().sum()
        )
        for label, raw, f in zip(
            cases,
            oracle,
            [
                frame,
                frame[frame.type.isin(TYPES)],
                frame[frame.scheduled_service == "yes"],
            ],
        ):
            check = Counter(r["continent"] for r in raw)
            a = f.continent.value_counts().to_dict()
            b = (
                f.groupby(["continent", "type"])
                .size()
                .groupby(level="continent")
                .sum()
                .to_dict()
            )
            ensure(len(raw) == len(f) and a == b, "Aggregation mismatch")
            direct = set(f.loc[f.iso_country.eq("NA"), "id"].astype(str))
            joined = f.merge(
                lookup[["code", "name"]],
                how="left",
                left_on="iso_country",
                right_on="code",
                validate="m:1",
            )
            via_join = set(joined.loc[joined.name.eq("Namibia"), "id"].astype(str))
            expected = {r["id"] for r in raw if r["iso_country"] == "NA"}
            ensure(via_join == expected, "Join differed from raw reference")
            if parser == "schema-aware":
                ensure(
                    a == check and sum(a.values()) == len(raw) and direct == expected,
                    "Corrected view failed",
                )
                ensure(
                    set(f.id.astype(str)) == {r["id"] for r in raw}, "Record IDs differ"
                )
            else:
                ensure(
                    a == {k: v for k, v in check.items() if k != "NA"} and not direct,
                    "Different parser behavior",
                )
            print(
                f"{label:20s} both rank {max(a, key=a.get)} first | reported {sum(a.values()):5d}/{len(raw):5d} | Namibia filter/join {len(direct)}/{len(via_join)}"
            )
            print(" " * 21, "aggregate", a, "  raw", dict(check))
    print(
        "\nPASS: default behavior reproduced and corrected counts match csv.DictReader."
    )


if __name__ == "__main__":
    print("Ghost Atlas | pandas", pd.__version__)
    evidence()
