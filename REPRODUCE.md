# Reproduce the pilot

Run commands from the project root. CI uses Python 3.12.12, uv 0.9.18 and the committed lockfile. Install Python and dependencies before the offline steps. The only required services for a clean installation are the Python and package download sources.

```sh
uv python install 3.12.12
uv sync --locked --python 3.12.12 --no-build
uv pip check
uv run --offline --frozen ruff check .
uv run --offline --frozen ruff format --check .
uv run --offline --frozen python -m pytest -q
uv run --offline --frozen python -m ghost_atlas.probe
uv run --offline --frozen python -m ghost_atlas.replay
uv run --offline --frozen python -m ghost_atlas.export
```

## What the checks establish

* The tests check the pinned input bytes, the [registration](evidence/registration.json), [frozen settings](evidence/frozen.json), tool scopes and both country lookup routes. The [checksum inventory](evidence/SHA256.json) covers the original 101 files. In a clean checkout, only the shared subset is present. For private files, the registration can be compared with the recorded digest, but the original bytes require the local archive.
* The probe compares the default, string-typed and schema-aware imports against the Python CSV reader. CI compares the printed result with [the recorded output](evidence/probe-output.txt), allowing for platform line endings.
* The [replay record](evidence/replay.json) retains the ordered tool names and arguments, numerical ranking entries, totals and a digest of each case's ordered tool results. The digest covers the returned values without reference IDs, serialized as compact JSON with sorted object keys. No message text, provider IDs, span IDs, private URLs or timings are needed.
* Replay runs all 68 calculations on the original inputs, checks each output digest, compares the results with direct CSV counts and reconciles numerical scores with [the aggregates](evidence/metrics.json). The nine default-import differences and zero repaired-import differences are expected. Replaying the calculations cannot measure a fresh model's behavior or reproduce network performance.

The export check reads the pinned per-run observations in the [public exhibit](exports/ghost-atlas.v1.json), rebuilds the other fields from the replay and CSV files, verifies aggregate agreement and compares canonical bytes. The [contract](docs/CONTRACT.md) defines what can be reproduced without the original traces.

## Additional checks with the local archive

Only a workstation holding the original untracked evidence and local Sentry project slug can run this second layer. These commands also operate offline. On first setup, run the archive export with `--write` to generate the ignored `.private/SENTRY_CAPTURE.md` and regenerate the sanitized exhibit. This writes only those two files. Omit the option for read-only verification.

```sh
uv run --offline --frozen python -m ghost_atlas.archive_export
uv run --offline --frozen python -m pytest -q tests/private_archive.py
uv run --offline --frozen python -m ghost_atlas.reconcile
```

The private tests verify all 101 original files and the exact projection from recorded decisions to the shared replay record. Reconciliation checks the original agent and audit spans, model-visible evidence, scores and token counts. It recreates both ledgers and the trace index in memory and checks them against the stored originals. The trace project slug lives in the ignored `.private/sentry-project` file.

The recording and trace retrieval modules remain separate from the CI commands. Neither CI nor the offline checks should run them. The historical protocol, including its original paths, is retained for provenance.
