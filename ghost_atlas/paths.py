"""Paths for the working package and the immutable pilot snapshot."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
EVIDENCE = ROOT / "evidence"
RUNS = EVIDENCE / "runs"
TRACES = EVIDENCE / "traces"
REGISTRATION = EVIDENCE / "registration.json"


def sentry_project() -> str:
    """Only the private trace audit needs the original organization and project."""
    slug = (ROOT / ".private/sentry-project").read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[a-z0-9_-]+/[a-z0-9_-]+", slug):
        raise ValueError("Expected an organization/project slug")
    return slug


def registered_path(name: str) -> Path:
    """Resolve original paths without altering the registration or its hashes."""
    if name.startswith("data/"):
        return ROOT / name
    if name.endswith(".py") or name == "uv.lock":
        return EVIDENCE / "registered" / name
    return EVIDENCE / name
