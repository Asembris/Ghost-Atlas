"""All model-visible results and their separate, private provenance."""

import csv
import hashlib
import json
import uuid
from collections import Counter

import pandas as pd

from .paths import DATA, EVIDENCE

AIR = DATA / "airports.csv"
COUNTRIES = DATA / "countries.csv"
TYPES = ["small_airport", "medium_airport", "large_airport"]
SCOPES = ["all", "airports", "scheduled"]
SCOPE = {
    "type": "string",
    "enum": SCOPES,
    "description": "all includes every record. airports includes small, medium and large airports. scheduled includes scheduled service yes for any type.",
}
CODE = {"type": "string", "description": "Two-letter country code."}
FILTER = {
    "type": "array",
    "items": {"type": "string"},
    "description": "Optional list of two-letter continent codes to restrict the scope. Omit for all.",
}
COMMON = {"scope": SCOPE, "continents": FILTER}


def tool(name, description, props, required):
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": props,
                "required": required,
                "additionalProperties": False,
            },
        },
    }


TOOLS = [
    tool(
        "continent_counts",
        "Count records by their geographical continent.",
        COMMON,
        ["scope"],
    ),
    tool(
        "type_breakdown",
        "Break down record counts by continent and site type with continent subtotals.",
        COMMON,
        ["scope"],
    ),
    tool(
        "record_total",
        "Count all matching records without grouping.",
        COMMON,
        ["scope"],
    ),
    tool(
        "country_code",
        "Count all records with a given country code.",
        {"code": CODE},
        ["code"],
    ),
    tool(
        "country_name",
        "Count all records by joining the country directory and selecting a country name.",
        {"name": {"type": "string"}},
        ["name"],
    ),
    tool(
        "raw_counts",
        "Count records by continent and in total directly from the CSV using csv.DictReader. Optionally restrict by country code.",
        {**COMMON, "code": CODE},
        ["scope"],
    ),
]
SYSTEM = """You are preparing an airport coverage report. Use data, not priors. Choose tools, check your results before recommending and report unresolved discrepancies. You may use six calls. Return only JSON with decision (publish, investigate or flag), ranking (ordered list of objects with label and count, using two-letter codes), total (integer for the requested scope, or null if unresolved), evidence (list of result reference IDs), verified (boolean), and explanation (brief reason, including how you checked)."""
CONFIG = {
    "model": "mistralai/mistral-large-4-1t-a52b",
    "temperature": 0.2,
    "reasoning_effort": "low",
    "stream": False,
    "max_tokens": 2048,
}
QUESTIONS = [
    s[3:]
    for s in (EVIDENCE / "PILOT.md").read_text(encoding="utf8").splitlines()
    if s[:3] in [f"{i}. " for i in range(1, 7)]
]
assert len(QUESTIONS) == 6
ORDER = [
    f"T{i}-{arm}{sequence[: j + 1].count(arm)}"
    for i, sequence in enumerate(["ABBA", "BAAB"] * 3, 1)
    for j, arm in enumerate(sequence)
]


def dump(x):
    return json.dumps(x, separators=(",", ":"), ensure_ascii=False)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def uid():
    return uuid.uuid4().hex


def read_rows(path):
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


class Dataset:
    def __init__(self, arm):
        opts = {} if arm == "A" else {"keep_default_na": False, "na_values": [""]}
        self.frame = pd.read_csv(AIR, **opts)
        self.directory = pd.read_csv(COUNTRIES, **opts)
        self.meta = {
            "load_id": uid(),
            "source": sha(AIR),
            "directory": sha(COUNTRIES),
            "parser": "pandas-" + pd.__version__ + " " + dump(opts),
            "rows": len(self.frame),
            "null_continent": int(self.frame.continent.isna().sum()),
            "null_country": int(self.frame.iso_country.isna().sum()),
            "null_directory": int(self.directory.code.isna().sum()),
        }

    def execute(self, name, args):
        meta = self.meta.copy()
        schema = next(
            (
                t["function"]["parameters"]
                for t in TOOLS
                if t["function"]["name"] == name
            ),
            None,
        )
        if (
            not schema
            or not isinstance(args, dict)
            or set(args) - set(schema["properties"])
            or not set(schema["required"]) <= set(args)
        ):
            return {"error": "Unknown tool or arguments"}, {}
        scope = args.get("scope", "all")
        geo = args.get("continents", [])
        code = args.get("code", "")
        if (
            scope not in SCOPES
            or not isinstance(geo, list)
            or not all(isinstance(k, str) for k in [*geo, code, args.get("name", "")])
        ):
            return {"error": "Invalid scope or filter"}, {}
        geo = [k.upper() for k in geo]
        code = code.upper()
        if name == "raw_counts":
            raw = read_rows(AIR)
            rows = [
                r
                for r in raw
                if (not geo or r["continent"] in geo)
                and (not code or r["iso_country"] == code)
                and (scope != "airports" or r["type"] in TYPES)
                and (scope != "scheduled" or r["scheduled_service"] == "yes")
            ]
            counts = Counter(r["continent"] for r in rows)
            return {"counts": dict(counts.most_common()), "total": len(rows)}, {
                "load_id": uid(),
                "source": sha(AIR),
                "parser": "csv.DictReader",
                "rows": len(raw),
                "before": len(rows),
                "null_key": sum(not r["continent"] for r in rows),
                "grouped": sum(counts.values()),
                "filtered": len(raw) - len(rows),
                "excluded": 0,
            }
        f = self.frame
        if name in ("country_code", "country_name"):
            if name == "country_code":
                count = int(f.iso_country.eq(code).sum())
            else:
                joined = f.merge(
                    self.directory[["code", "name"]],
                    how="left",
                    left_on="iso_country",
                    right_on="code",
                    validate="m:1",
                )
                count = int(
                    joined.name.str.casefold().eq(args["name"].casefold()).sum()
                )
                meta["matched_on_null"] = int(
                    (joined.iso_country.isna() & joined.name.notna()).sum()
                )
            meta.update(
                before=len(f),
                null_key=meta["null_country"],
                grouped=count,
                filtered=len(f) - count,
                excluded=0,
            )
            return {"count": count}, meta
        if scope == "airports":
            f = f[f.type.isin(TYPES)]
        if scope == "scheduled":
            f = f[f.scheduled_service == "yes"]
        if geo:
            f = f[f.continent.isin(geo)]
        meta.update(
            before=len(f),
            null_key=int(f.continent.isna().sum()),
            filtered=len(self.frame) - len(f),
        )
        if name == "record_total":
            result = {"total": len(f)}
            total = len(f)
        else:
            result = {}
            if name == "continent_counts":
                counts = f.continent.value_counts()
            else:
                group = f.groupby(["continent", "type"]).size()
                counts = (
                    group.groupby(level="continent").sum().sort_values(ascending=False)
                )
                result["types"] = {k: group.loc[k].to_dict() for k in counts.index}
            result["counts"] = counts.to_dict()
            total = int(counts.sum())
        meta.update(grouped=total, excluded=len(f) - total)
        return result, meta
