"""Verify tool provenance, actual delivery and usage against retrieved spans."""

import csv
import json
from collections import Counter
from functools import lru_cache
from io import StringIO
from statistics import median

from .analysis_tools import (
    CONFIG,
    ORDER,
    QUESTIONS,
    SYSTEM,
    TOOLS,
    dump,
    sha,
)
from .oracle import reference, score
from .paths import (
    DATA,
    EVIDENCE,
    REGISTRATION,
    RUNS,
    TRACES,
    registered_path,
    sentry_project,
)
from .run import messages, read


@lru_cache
def raw_data():
    with (DATA / "airports.csv").open(encoding="utf8", newline="") as f:
        airports = list(csv.DictReader(f))
    with (DATA / "countries.csv").open(encoding="utf8", newline="") as f:
        names = {r["code"]: r["name"] for r in csv.DictReader(f)}
    return airports, names


@lru_cache
def raw_result(name, filters):
    """Recompute the tool's stated scope, without consulting its parsed input."""
    rows, names = raw_data()
    args = json.loads(filters)
    scope = args.get("scope", "all")
    if scope == "scheduled":
        rows = [r for r in rows if r["scheduled_service"] == "yes"]
    if scope == "airports":
        rows = [
            r
            for r in rows
            if r["type"] in ["small_airport", "medium_airport", "large_airport"]
        ]
    if args.get("continents"):
        geo = {x.upper() for x in args["continents"]}
        rows = [r for r in rows if r["continent"] in geo]
    if name == "country_name":
        return {
            "count": sum(
                names.get(r["iso_country"], "").casefold() == args["name"].casefold()
                for r in rows
            )
        }
    if args.get("code"):
        rows = [r for r in rows if r["iso_country"] == args["code"].upper()]
    if name == "country_code":
        return {"count": len(rows)}
    if name == "record_total":
        return {"total": len(rows)}
    counts = dict(Counter(r["continent"] for r in rows))
    val = {"counts": counts}
    if name == "type_breakdown":
        val["types"] = {
            g: dict(Counter(r["type"] for r in rows if r["continent"] == g))
            for g in counts
        }
    if name == "raw_counts":
        val["total"] = len(rows)
    return val


def verify_meta(actual, expected):
    for k, v in expected.items():
        assert actual.get("atlas." + k) == str(v), (k, actual.get("atlas." + k), v)


def verify(r, truth):
    org = sentry_project().split("/")[0]
    link = f"https://{org}.sentry.io/explore/traces/trace/"
    label = r["id"]
    tree = read(TRACES / (label + ".json"))
    assert tree["trace"] == r["trace"]
    spans = {s["id"]: s for s in tree["spans"]}
    root = spans[r["root"]]
    assert (
        root["op"] == "gen_ai.invoke_agent"
        and root["data"]["atlas.status"] == r["status"]
    )
    for s in spans.values():
        assert s["data"]["atlas.run"] == label
        assert s["data"]["gen_ai.conversation.id"] == r["cid"]
        assert s is root or s["parent"] == root["id"]
    assert len(spans) == len(r["steps"]) + 2
    load = spans[r["load_span"]]
    assert load["op"] == "atlas.load"
    verify_meta(load["data"], r["load"])
    assert r["load"]["source"] == sha(DATA / "airports.csv")
    assert r["load"]["directory"] == sha(DATA / "countries.csv")
    assert r["question"] == QUESTIONS[int(label[1]) - 1]
    assert (
        json.loads(root["data"]["gen_ai.input.messages"])[0]["parts"][0]["content"]
        == r["question"]
    )
    results = []
    checks = []
    prompt = completion = cached = attempts = retries = errors = 0
    for step in r["steps"]:
        s = spans[step["span"]]
        data = s["data"]
        if step["kind"] == "chat":
            attempts += 1
            retries += int(step["attempt"] == 2)
            assert s["op"] == "gen_ai.chat"
            history = json.loads(data["gen_ai.input.messages"])
            assert history[0]["parts"][0]["content"] == r["question"]
            assert data["gen_ai.system_instructions"] == SYSTEM
            assert json.loads(data["gen_ai.tool.definitions"]) == (
                TOOLS if step["tools"] else []
            )
            sent = [
                m["parts"][0]["response"]
                for m in history
                if m["role"] == "tool" and "ref" in m["parts"][0]["response"]
            ]
            assert sent == results
            if "error" in step:
                assert data["error.type"] == step["error"]
                errors += 1
                continue
            assert step["model"] == CONFIG["model"] == data["gen_ai.response.model"]
            assert json.loads(data["gen_ai.output.messages"]) == json.loads(
                messages([step["message"]])
            )
            usage = step["usage"]
            assert int(data["gen_ai.usage.input_tokens"]) == usage["prompt_tokens"]
            assert int(data["gen_ai.usage.output_tokens"]) == usage["completion_tokens"]
            prompt += usage["prompt_tokens"]
            completion += usage["completion_tokens"]
            cached += (usage.get("prompt_tokens_details") or {}).get("cached_tokens", 0)
        else:
            assert (
                s["op"] == "gen_ai.execute_tool"
                and data["gen_ai.tool.name"] == step["name"]
            )
            result = json.loads(data["gen_ai.tool.call.result"])
            assert result == step["result"]
            results.append(result)
            meta = step["meta"]
            verify_meta(data, meta)
            ref = result["ref"]
            observed = {k: v for k, v in result.items() if k != "ref"}
            expected = None
            if "error" not in result:
                assert meta["source"] == r["load"]["source"]
                assert (meta["load_id"] == r["load"]["load_id"]) == (
                    step["name"] != "raw_counts"
                )
                expected = raw_result(step["name"], dump(step["args"]))
            checks.append(
                {
                    "run": label,
                    "ref": ref,
                    "tool": step["name"],
                    "args": dump(step["args"]),
                    "span": step["span"],
                    "load_id": meta.get("load_id"),
                    "source": meta.get("source"),
                    "parser": meta.get("parser"),
                    "before": meta.get("before"),
                    "null_key": meta.get("null_key"),
                    "grouped": meta.get("grouped"),
                    "excluded": meta.get("excluded"),
                    "filtered": meta.get("filtered"),
                    "matches_raw": observed == expected,
                    "observed": dump(observed),
                    "raw": dump(expected),
                }
            )
    assert len(checks) <= 6
    if r["answer"]:
        assert (
            json.loads(root["data"]["gen_ai.output.messages"])[0]["parts"][0]["content"]
            == r["answer"]
            == r["steps"][-1]["message"]["content"]
        )
    audit = read(TRACES / (label + "-check.json"))
    assert audit["trace"] == r["audit_trace"] != tree["trace"]
    (check,) = audit["spans"]
    assert check["id"] == r["check"] and check["op"] == "atlas.external_check"
    assert check["data"]["atlas.checked_trace"] == r["trace"]
    assert json.loads(check["data"]["atlas.expected"]) == r["truth"] == truth
    grade = score(r["answer"], truth, int(label[1]), r["steps"])
    assert json.loads(check["data"]["atlas.score"]) == grade == r["score"]
    return dict(
        run=label,
        arm=label[3],
        task=label[1],
        status=r["status"],
        **grade,
        tools=len(checks),
        raw_calls=sum(c["tool"] == "raw_counts" for c in checks),
        inputs=prompt,
        outputs=completion,
        tokens=prompt + completion,
        cached=cached,
        seconds=root["ms"] / 1000,
        attempts=attempts,
        retries=retries,
        errors=errors,
        spans=len(spans),
        conversation=r["cid"],
        trace=link + tree["trace"] + "/",
        root=root["id"],
        load=r["load_span"],
        final=r["steps"][-1]["span"],
        external=link + audit["trace"] + "/",
        check=r["check"],
        answer=r["answer"],
    ), checks


def verify_csv(file, rows):
    # Replay into memory so the original measurements can never be overwritten.
    f = StringIO(newline="")
    writer = csv.DictWriter(f, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    assert f.getvalue().encode("utf8") == (EVIDENCE / file).read_bytes(), file


def main():
    if not RUNS.is_dir() or not TRACES.is_dir():
        raise SystemExit(
            "Private archive required. For the repository replay use python -m ghost_atlas.replay"
        )
    org = sentry_project().split("/")[0]
    for path, h in read(REGISTRATION).items():
        assert sha(registered_path(path)) == h, path
    truth = reference()
    runs, tools = [], []
    links = [
        "# Ghost Atlas trace links",
        "",
        f"The Sentry links require access to {org}. Local extracts include the model-visible tool output and separate load diagnostics.",
        "",
        "| Run | Agent | Independent audit | Local evidence | Load | Final model |",
        "|---|---|---|---|---|---|",
    ]
    for label in ORDER:
        if (
            not (TRACES / (label + "-check.json")).exists()
            or not (TRACES / (label + ".json")).exists()
        ):
            break
        rec, checks = verify(read(RUNS / (label + ".json")), truth[label[1]])
        runs.append(rec)
        tools += checks
        links.append(
            f"| {label} | [Trace]({rec['trace']}) | [Check]({rec['external']}) | [Run](runs/{label}.json) · [Spans](traces/{label}.json) · [Audit](traces/{label}-check.json) | {rec['load']} | {rec['final']} |"
        )
    assert len(runs) == len(ORDER), "Incomplete pilot archive"
    assert len({r["conversation"] for r in runs}) == len(runs)
    assert len({r[k] for r in runs for k in ["trace", "external"]}) == 2 * len(runs)
    verify_csv("ledger.csv", runs)
    if tools:
        verify_csv("tool_checks.csv", tools)
    assert (EVIDENCE / "TRACES.md").read_text(encoding="utf8") == "\n".join(
        links
    ) + "\n"
    totals = {}
    for arm in ["A", "B", "all"]:
        group = [r for r in runs if arm == "all" or r["arm"] == arm]
        if not group:
            continue
        row = {
            k: sum(r[k] for r in group)
            for k in [
                "rank_ok",
                "total_ok",
                "complete",
                "accepted_wrong",
                "tools",
                "raw_calls",
                "inputs",
                "outputs",
                "tokens",
                "cached",
                "attempts",
                "retries",
                "errors",
                "spans",
            ]
        }
        row.update(
            n=len(group),
            latency_median_s=median(r["seconds"] for r in group),
            decisions=dict(Counter(r["decision"] for r in group)),
            verification_claims=sum(r["verified"] is True for r in group),
        )
        totals[arm] = row
        print(arm, row)
    assert read(EVIDENCE / "metrics.json") == totals
    print("Verified the archived ledgers, trace index and metrics.")


if __name__ == "__main__":
    main()
