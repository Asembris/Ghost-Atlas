import csv

import pytest

from ghost_atlas.geography import AIR, DEST, MAX, REGIONS, coordinate, generate


@pytest.mark.parametrize("value", ["nan", "inf", "-180.01", "181", ""])
def test_invalid_coordinates(value):
    with pytest.raises(ValueError):
        coordinate(value, 180)


def test_public_positions_and_membership_round_trip():
    packed = DEST.read_bytes()
    assert generate() == packed
    assert len(packed) == 86529 * 7
    with AIR.open(encoding="utf8", newline="") as file:
        for i, row in enumerate(csv.DictReader(file)):
            x, y, flags = (
                packed[i * 7 : i * 7 + 3],
                packed[i * 7 + 3 : i * 7 + 6],
                packed[i * 7 + 6],
            )
            for word, column, bound in [
                (x, "longitude_deg", 180),
                (y, "latitude_deg", 90),
            ]:
                value = int.from_bytes(word, "big") / MAX * 2 * bound - bound
                assert abs(value - float(row[column])) <= bound / MAX + 1e-12
            assert REGIONS[flags & 7] == row["continent"]
            assert bool(flags & 8) == (
                row["type"] in {"small_airport", "medium_airport", "large_airport"}
            )
            assert bool(flags & 16) == (row["scheduled_service"] == "yes")
            assert bool(flags & 32) == (row["iso_country"] == "NA")
            assert bool(flags & 64) == (row["iso_country"] == "CA")
            assert flags < 128
