"""Local-only verification and extraction. Never copy messages or IDs into the export."""

import argparse
import json
from collections import deque

from .analysis_tools import ORDER, sha
from .export import PUBLIC, STORIES, build, canonical
from .oracle import reference
from .paths import EVIDENCE, ROOT, RUNS, TRACES
from .reconcile import verify
from .replay import verify_snapshot
from .run import read

PLAN = ROOT / ".private" / "SENTRY_CAPTURE.md"


def measure(record, spans, row):
    """Cross-check the requesting chat, executed arguments, counters and receipt."""
    pending = deque()
    batches = []
    inputs = outputs = cached = 0
    tools = []
    for step in record["steps"]:
        data = spans[step["span"]]["data"]
        if step["kind"] == "chat":
            assert not pending and step["attempt"] == 1
            calls = [
                p
                for p in json.loads(data["gen_ai.output.messages"])[0]["parts"]
                if p["type"] == "tool_call"
            ]
            if calls:
                batches.append(len(calls))
                pending.extend(calls)
            usage = "gen_ai.usage."
            prompt = int(data[usage + "input_tokens"])
            completion = int(data[usage + "output_tokens"])
            assert prompt + completion == int(data[usage + "total_tokens"])
            inputs += prompt
            outputs += completion
            cached += int(data[usage + "cache_read.input_tokens"])
        else:
            call = pending.popleft()
            assert call["name"] == step["name"]
            assert call["id"] == data["gen_ai.tool.call.id"]
            assert (
                json.loads(call["arguments"])
                == step["args"]
                == json.loads(data["gen_ai.tool.call.arguments"])
            )
            tools.append(step)
    assert not pending and len(batches) + 1 == row["attempts"]
    assert (inputs, outputs, cached) == (row["inputs"], row["outputs"], row["cached"])
    root = spans[record["root"]]
    content = json.loads(root["data"]["gen_ai.output.messages"])[0]["parts"][0][
        "content"
    ]
    answer = json.loads(content.strip().removeprefix("```json").removesuffix("```"))
    assert answer["decision"] == root["data"]["atlas.decision"]
    assert set(answer["evidence"]) == {s["result"]["ref"] for s in tools}
    case = read(EVIDENCE / "replay.json")[record["id"]]
    assert case["calls"] == [[s["name"], s["args"]] for s in tools]
    assert case["ranking"] == answer["ranking"] and case["total"] == answer["total"]
    return {
        "inputs": inputs,
        "outputs": outputs,
        "cached": cached,
        "latency_ms": root["ms"],
        "batch_sizes": batches,
        "published": answer["decision"] == "publish",
        "verified": answer["verified"],
        "has_explanation": isinstance(answer["explanation"], str)
        and bool(answer["explanation"].strip()),
        "citations_valid": row["refs_ok"] and row["both_country"] is not False,
    }


def compare(run, row, record, checks):
    for key in ("total_ok", "rank_ok", "accepted_wrong", "raw_calls", "tokens"):
        assert run[key] == row[key], key
    assert run["structured_complete"] == row["complete"]
    assert run["observed"]["latency_ms"] / 1000 == row["seconds"]
    for i, (view, check) in enumerate(zip(run["steps"], checks, strict=True), 1):
        assert check["ref"] == f"R{i}"
        assert view["matches_csv"] == check["matches_raw"]
        meta = next(s["meta"] for s in record["steps"] if s["span"] == check["span"])
        assert view["before"] == meta["before"]
        assert view["null_keys"] == meta["null_key"]
        assert view["join_null_matches"] == meta.get("matched_on_null")
        assert view["returned"] == meta["grouped"]
        assert view["continents"] == json.loads(check["observed"]).get("counts")
        if view["tool"] in ("continent_counts", "type_breakdown"):
            assert view["missing"] == meta["excluded"]


def audit():
    if not __debug__:
        raise RuntimeError("Evidence checks require assertions")
    for path, expected in verify_snapshot().items():
        assert sha(ROOT / path) == expected, path
    truth = reference()
    observations, archive = {}, {}
    for label in ORDER:
        record = read(RUNS / f"{label}.json")
        row, checks = verify(record, truth[label[1]])
        tree = read(TRACES / f"{label}.json")
        spans = {s["id"]: s for s in tree["spans"]}
        observations[label] = measure(record, spans, row)
        archive[label] = (row, record, checks)
    result = build(observations)
    for label, run in result["runs"].items():
        compare(run, *archive[label])
        for key, value in result["loads"][label[3]].items():
            assert archive[label][1]["load"][key] == value
    return result, archive


def capture_plan(archive):
    lines = [
        "# Private capture index",
        "",
        "Keep this file local. Follow docs/SCREENSHOTS.md for the shot list, field requirements and masking. Never publish uncropped Sentry views.",
        "R numbers follow execution order. C numbers are requesting chat spans. Compare the last chat with the root and the separate external grade.",
        "",
    ]
    for pair in STORIES:
        for label in pair:
            row, record, _ = archive[label]
            lines.extend(
                [
                    f"## {label}",
                    "",
                    f"[Agent]({row['trace']}) · root `{row['root']}` · load `{row['load']}`",
                    f"[Independent check]({row['external']}) · atlas.external_check `{row['check']}`",
                    "",
                    "| Step | Span | Inspect |",
                    "|---|---|---|",
                ]
            )
            chat = 0
            for step in record["steps"]:
                if step["kind"] == "chat":
                    chat += 1
                    name = f"C{chat}"
                    detail = (
                        "Requests and token usage"
                        if step["span"] != row["final"]
                        else "Final tool receipts, answer and usage"
                    )
                else:
                    name = step["result"]["ref"]
                    detail = (
                        step["name"] + " " + json.dumps(step["args"], sort_keys=True)
                    )
                lines.append(f"| {name} | `{step['span']}` | {detail} |")
            lines.append("")
    return "\n".join(lines).encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--write",
        action="store_true",
        help="Refresh the exhibit and ignored capture index",
    )
    args = parser.parse_args()
    result, archive = audit()
    if args.write:
        PUBLIC.parent.mkdir(exist_ok=True)
        PUBLIC.write_bytes(canonical(result))
        PLAN.write_bytes(capture_plan(archive))
    assert PUBLIC.read_bytes() == canonical(result)
    assert PLAN.read_bytes() == capture_plan(archive)
    print("Verified exhibit and private capture index against the archived traces.")


if __name__ == "__main__":
    main()
