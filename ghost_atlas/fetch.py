"""Retrieve only the registered traces with the authenticated CLI."""

import json
import shutil
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .analysis_tools import ORDER
from .paths import RUNS, TRACES, sentry_project
from .run import read, save

CLI = shutil.which("sentry") or str(Path.home() / ".local/bin/sentry.exe")


def flatten(nodes):
    for s in nodes:
        yield s
        yield from flatten(s.get("children", []))


def fetch(job):
    label, trace, expected = job
    path = TRACES / (label + ".json")
    if path.exists():
        return True
    project = sentry_project()
    cmd = [
        CLI,
        "trace",
        "view",
        project + "/" + trace,
        "--json",
        "--fresh",
        "--log-level",
        "error",
    ]
    for pause in (0, 8, 20, 40):
        time.sleep(pause)
        resp = subprocess.run(cmd, capture_output=True, timeout=90, check=False)
        if resp.returncode:
            continue
        obj = json.loads(resp.stdout)
        assert obj["traceId"] == trace and obj["projects"] == [project.split("/")[1]]
        spans = [
            {
                "id": s["span_id"],
                "op": s["op"],
                "parent": s["parent_span_id"],
                "ms": s["duration"],
                "start": s["start_timestamp"],
                "data": {
                    k: v
                    for k, v in s["data"].items()
                    if k.startswith(("gen_ai.", "atlas."))
                    or k in ["error.type", "environment", "sentry.environment"]
                },
            }
            for s in flatten(obj["spans"])
        ]
        if {s["id"] for s in spans} != expected:
            continue
        save(path, {"trace": trace, "spans": spans})
        print(label, len(spans), flush=True)
        return True
    print("Missing", label)
    return False


def jobs():
    for label in ["health", *ORDER]:
        path = RUNS / (label + ".json")
        if not path.exists():
            continue
        r = read(path)
        ids = {r["root"], *[s["span"] for s in r["steps"]]}
        if "load_span" in r:
            ids.add(r["load_span"])
        yield label, r["trace"], ids
        if "check" in r:
            yield label + "-check", r["audit_trace"], {r["check"]}


if __name__ == "__main__":
    TRACES.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        done = list(pool.map(fetch, jobs()))
        print(sum(done), len(done))
        assert all(done)
