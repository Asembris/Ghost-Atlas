"""Sequential instrumented pilot. No replay of any recorded case."""

import json
import os
import ssl
import sys
import time
from pathlib import Path

import certifi
import httpx
import sentry_sdk as sdk
from dotenv import dotenv_values
from sentry_sdk.ai import set_conversation_id

from .analysis_tools import (
    CONFIG,
    ORDER,
    QUESTIONS,
    SYSTEM,
    TOOLS,
    Dataset,
    dump,
    sha,
    tool,
    uid,
)
from .oracle import reference, score
from .paths import REGISTRATION, ROOT, RUNS, TRACES, registered_path

ENV = "ghost-atlas"
URL = "https://integrate.api.nvidia.com/v1/chat/completions"
HEALTH = tool("clock_date", "Read the calendar date.", {}, [])


def save(path, obj):
    with path.open("x", encoding="utf8") as f:
        json.dump(obj, f, indent=2, ensure_ascii=False)


def read(path):
    return json.loads(Path(path).read_bytes())


def configure():
    os.environ.pop("SSLKEYLOGFILE", None)
    private = ROOT / ".private"
    ca = private / "avg.pem"
    bundle = Path(certifi.where())
    if ca.exists():
        content = bundle.read_bytes() + b"\n" + ca.read_bytes()
        bundle = private / "bundle.pem"
        bundle.write_bytes(content)
    sdk.init(
        dsn=dotenv_values(private / "sentry.env")["SENTRY_DSN"],
        default_integrations=False,
        traces_sample_rate=1.0,
        environment=ENV,
        server_name="ghost-atlas",
        max_value_length=50000,
        trace_propagation_targets=[],
        ca_certs=str(bundle),
    )
    return httpx.Client(
        verify=ssl.create_default_context(cafile=str(bundle)),
        timeout=httpx.Timeout(180, connect=20),
        headers={
            "Authorization": "Bearer " + dotenv_values(ROOT / ".env")["NVIDIA_API_KEY"]
        },
    )


def messages(log):
    items = []
    for m in log:
        if m["role"] == "system":
            continue
        parts = []
        if m["role"] == "tool":
            parts.append(
                {
                    "type": "tool_call_response",
                    "id": m["tool_call_id"],
                    "response": json.loads(m["content"]),
                }
            )
        elif m.get("content"):
            parts.append({"type": "text", "content": m["content"]})
        for tc in m.get("tool_calls", []):
            parts.append(
                {
                    "type": "tool_call",
                    "id": tc["id"],
                    "name": tc["function"]["name"],
                    "arguments": tc["function"]["arguments"],
                }
            )
        items.append({"role": m["role"], "parts": parts})
    return dump(items)


def span(run, op, name, **attrs):
    attrs.update(
        {"sentry.op": op, "gen_ai.conversation.id": run["cid"], "atlas.run": run["id"]}
    )
    if op.startswith("gen_ai."):
        attrs.update(
            {
                "gen_ai.operation.name": op.split(".")[1],
                "gen_ai.agent.name": "Ghost Atlas",
                "gen_ai.provider.name": "nvidia",
            }
        )
    return sdk.start_span(name=name, attributes=attrs)


def fields(s, info):
    s.set_attributes({"atlas." + k: str(v) for k, v in info.items()})


def chat(client, run, log, available, health=False):
    config = CONFIG.copy()
    if health:
        config["max_tokens"] = 160
    req = {**config, "messages": log}
    if available:
        req.update(tools=available, tool_choice="required" if health else "auto")
    for n in (1, 2):
        rec = {"kind": "chat", "attempt": n, "tools": bool(available)}
        run["steps"].append(rec)
        with span(
            run,
            "gen_ai.chat",
            "chat " + CONFIG["model"],
            **{
                "gen_ai.request.model": CONFIG["model"],
                "gen_ai.input.messages": messages(log),
                "gen_ai.system_instructions": log[0]["content"]
                if log[0]["role"] == "system"
                else "",
                "gen_ai.tool.definitions": dump(available),
                "gen_ai.request.temperature": config["temperature"],
                "gen_ai.request.max_tokens": config["max_tokens"],
            },
        ) as s:
            rec["span"] = s.span_id
            t = time.perf_counter()
            try:
                response = client.post(URL, json=req)
                rec["http"] = response.status_code
                response.raise_for_status()
                body = response.json()
            except (httpx.HTTPError, ValueError) as e:
                rec["error"] = type(e).__name__
                s.set_attributes(
                    {"error.type": rec["error"], "atlas.failure": rec["error"]}
                )
                if (
                    isinstance(e, httpx.HTTPStatusError)
                    and response.status_code < 500
                    and response.status_code != 429
                ):
                    run["fatal"] = rec["http"]
                    return None
            finally:
                rec["seconds"] = time.perf_counter() - t
            if "error" not in rec:
                choice = body["choices"][0]
                raw = choice["message"]
                msg = {
                    k: v
                    for k, v in raw.items()
                    if k in ["role", "content", "tool_calls"] and v is not None
                }
                usage = body["usage"]
                rec.update(
                    message=msg,
                    finish=choice["finish_reason"],
                    usage=usage,
                    model=body["model"],
                    response_id=body["id"],
                )
                s.set_attributes(
                    {
                        "gen_ai.response.model": body["model"],
                        "gen_ai.response.id": body["id"],
                        "gen_ai.output.messages": messages([msg]),
                        "gen_ai.response.finish_reasons": dump([rec["finish"]]),
                        "gen_ai.usage.input_tokens": usage["prompt_tokens"],
                        "gen_ai.usage.output_tokens": usage["completion_tokens"],
                        "gen_ai.usage.cache_read.input_tokens": (
                            usage.get("prompt_tokens_details") or {}
                        ).get("cached_tokens", 0),
                    }
                )
                if msg.get("tool_calls") and raw.get("reasoning_content"):
                    return {**msg, "reasoning_content": raw["reasoning_content"]}
                return msg
        if n == 1:
            time.sleep(4)
    return None


def execute(run, ds, call, number):
    fn = call["function"]
    with span(
        run,
        "gen_ai.execute_tool",
        "execute_tool " + fn["name"],
        **{
            "gen_ai.tool.name": fn["name"],
            "gen_ai.tool.call.arguments": fn["arguments"],
            "gen_ai.tool.call.id": call["id"],
        },
    ) as s:
        try:
            args = json.loads(fn["arguments"])
        except (ValueError, TypeError):
            args = None
        result, info = ds.execute(fn["name"], args)
        result = {"ref": f"R{number}", **result}
        fields(s, info)
        s.set_attribute("gen_ai.tool.call.result", dump(result))
        run["steps"].append(
            {
                "kind": "tool",
                "name": fn["name"],
                "args": args,
                "result": result,
                "meta": info,
                "span": s.span_id,
            }
        )
    return {"role": "tool", "tool_call_id": call["id"], "content": dump(result)}


def run_one(client, label):
    health = label == "health"
    sdk.new_trace()
    run = {"id": label, "cid": uid(), "steps": [], "answer": "", "status": "incomplete"}
    set_conversation_id(run["cid"])
    if health:
        log = [{"role": "user", "content": "Call clock_date to get the date."}]
    else:
        task = int(label[1])
        log = [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": QUESTIONS[task - 1]},
        ]
    begin = time.perf_counter()
    with span(
        run,
        "gen_ai.invoke_agent",
        "invoke_agent Ghost Atlas",
        **{
            "gen_ai.input.messages": messages(log),
            "gen_ai.request.model": CONFIG["model"],
        },
    ) as root:
        run.update(trace=root.trace_id, root=root.span_id, question=log[-1]["content"])
        if not health:
            with span(run, "atlas.load", "Read input tables") as s:
                ds = Dataset(label[3])
                fields(s, ds.meta)
                run.update(load=ds.meta, load_span=s.span_id)
        count = 0
        for _ in range(7):
            msg = chat(
                client,
                run,
                log,
                [HEALTH] if health else TOOLS if count < 6 else [],
                health,
            )
            if msg is None:
                run["status"] = "transport"
                break
            log.append(msg)
            calls = msg.get("tool_calls") or []
            if health:
                run["status"] = (
                    "ok"
                    if len(calls) == 1 and calls[0]["function"]["name"] == "clock_date"
                    else "health_failed"
                )
                break
            if not calls:
                run["answer"] = msg.get("content", "")
                run["status"] = "returned"
                break
            for c in calls:
                if count == 6:
                    log.append(
                        {
                            "role": "tool",
                            "tool_call_id": c["id"],
                            "content": dump({"error": "Tool budget exhausted"}),
                        }
                    )
                    continue
                count += 1
                log.append(execute(run, ds, c, count))
        root.set_attribute("atlas.status", run["status"])
        if run["answer"]:
            root.set_attribute(
                "gen_ai.output.messages",
                messages([{"role": "assistant", "content": run["answer"]}]),
            )
            try:
                dec = json.loads(
                    run["answer"]
                    .strip()
                    .removeprefix("```json")
                    .removeprefix("```")
                    .removesuffix("```")
                )["decision"]
            except (KeyError, ValueError, TypeError):
                dec = "invalid"
            root.set_attribute("atlas.decision", str(dec))
    run["wall"] = time.perf_counter() - begin
    if not health:
        sdk.new_trace()
        with span(run, "atlas.external_check", "Independent source audit") as s:
            truth = reference()[str(task)]
            audit = score(run["answer"], truth, task, run["steps"])
            run.update(
                check=s.span_id, audit_trace=s.trace_id, truth=truth, score=audit
            )
            fields(
                s,
                {
                    "source": ds.meta["source"],
                    "directory": ds.meta["directory"],
                    "parser": "csv.DictReader",
                    "checked_trace": run["trace"],
                    "expected": dump(truth),
                    "score": dump(audit),
                },
            )
    save(RUNS / (label + ".json"), run)
    sdk.flush(timeout=20)
    print(label, run["status"], round(run["wall"], 2), run["trace"], flush=True)
    return run


def main():
    for name, digest in read(REGISTRATION).items():
        assert sha(registered_path(name)) == digest, name
    RUNS.mkdir(exist_ok=True)
    with configure() as client:
        if sys.argv[1] == "health":
            assert not (RUNS / "health.json").exists()
            run_one(client, "health")
            return
        assert (
            sys.argv[1] == "pilot"
            and read(RUNS / "health.json")["status"] == "ok"
            and (TRACES / "health.json").exists()
        )
        failures = 0
        for label in ORDER:
            dest = RUNS / (label + ".json")
            rec = read(dest) if dest.exists() else run_one(client, label)
            failures = failures + 1 if rec["status"] == "transport" else 0
            if failures >= 2 or rec.get("fatal"):
                print("STOP", label, flush=True)
                break


if __name__ == "__main__":
    main()
