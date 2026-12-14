"""Pack source-order coordinates and scope flags for the offline world map."""

import argparse
import csv
from collections import Counter
from math import isfinite

from .analysis_tools import AIR, TYPES
from .export import PUBLIC
from .paths import ROOT
from .replay import verify_snapshot
from .run import read

DEST = ROOT / "frontend/src/map/airports.bin"
REGIONS = ("AF", "AN", "AS", "EU", "NA", "OC", "SA")
MAX = (1 << 24) - 1


def coordinate(value, bound):
    number = float(value)
    if not isfinite(number) or abs(number) > bound:
        raise ValueError("Invalid source coordinate")
    return round((number + bound) / (2 * bound) * MAX).to_bytes(3, "big")


def generate():
    verify_snapshot()
    result = bytearray()
    counts = {task: Counter() for task in read(PUBLIC)["tasks"]}
    with AIR.open(encoding="utf8", newline="") as file:
        for row in csv.DictReader(file):
            region, country = row["continent"], row["iso_country"]
            airport = row["type"] in TYPES
            scheduled = row["scheduled_service"] == "yes"
            # Bits 0–2 continent, 3 airport, 4 scheduled, 5 Namibia, 6 Canada.
            flags = REGIONS.index(region) | (airport << 3) | (scheduled << 4)
            flags |= (country == "NA") << 5 | (country == "CA") << 6
            result.extend(coordinate(row["longitude_deg"], 180))
            result.extend(coordinate(row["latitude_deg"], 90))
            result.append(flags)
            counts["T3"][region] += 1
            if airport:
                counts["T1"][region] += 1
                if region in {"EU", "AS"}:
                    counts["T5"][region] += 1
            if scheduled:
                counts["T2"][region] += 1
            if country in {"NA", "CA"}:
                counts["T4" if country == "NA" else "T6"][country] += 1
    for key, task in read(PUBLIC)["tasks"].items():
        if counts[key] != task["counts"] or counts[key].total() != task["total"]:
            raise ValueError(f"Scope drift in {key}")
    return bytes(result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if not __debug__:
        raise SystemExit("Source verification requires assertions")
    packed = generate()
    if args.write:
        DEST.parent.mkdir(exist_ok=True, parents=True)
        DEST.write_bytes(packed)
    if DEST.read_bytes() != packed:
        raise SystemExit("Map asset differs from the frozen source")
    print(f"Verified {len(packed) // 7:,} positions and all six task scopes.")


if __name__ == "__main__":
    main()
