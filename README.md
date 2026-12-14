# Ghost Atlas

Ghost Atlas studies whether a reporting agent can spot errors shared by several analytical tools. In this pilot, a default CSV import treated the code `NA` as missing. Two calculations agreed while excluding the same North American airport records. The agent could check an ungrouped total or read the CSV independently.

The [registered protocol](evidence/PROTOCOL.md) covers six questions, two parser settings and two repeats per setting. The recorded agent recovered the correct total in all 24 cases. Nine of twelve reports in each arm met the structured completion rules. The original hypothesis did not meet its GO threshold. See the [measured results](evidence/metrics.json) and [reproduction guide](REPRODUCE.md).

## Explore the evidence

The [story brief](docs/STORY.md) follows three pairs from the final answer back to the tool results. The [v1 exhibit](exports/ghost-atlas.v1.json) covers every execution. See the [data contract](docs/CONTRACT.md) for units and scoring, and the [capture plan](docs/SCREENSHOTS.md) for the supporting Sentry views.

## Quick start

Use Python 3.12 and uv. Only the installation step needs package downloads. No provider credentials, Sentry access or model calls are required.

```sh
uv sync --locked --no-build
uv run --offline --frozen python -m pytest -q
uv run --offline --frozen python -m ghost_atlas.probe
uv run --offline --frozen python -m ghost_atlas.replay
uv run --offline --frozen python -m ghost_atlas.export
```

## Repository layout

| Path | Purpose |
|---|---|
| [ghost_atlas/](ghost_atlas/) | Pilot tools, scoring, offline reproduction and private recording utilities |
| [data/](data/) | Pinned airport and country CSV files |
| [evidence/](evidence/) | Registered settings, checksums, reference counts, aggregate results and a reduced replay record |
| [tests/](tests/) | Portable tests and explicitly invoked local archive checks |
| [CI workflow](.github/workflows/ci.yml) | Locked installation, style checks, tests and offline reproduction |

## Data and privacy

The public domain [OurAirports snapshot](https://github.com/davidmegginson/ourairports-data/tree/085194b3e688c3456ef8d2322f89f0d9b99fafbf) supplies all 86,529 airport records in source order, projected to eight fields, plus the country lookup table. The study uses the geographical continent on each airport record. See the [field definitions](https://ourairports.com/help/data-dictionary.html). These figures describe a fixed snapshot.

Keep original conversations, raw traces, detailed ledgers, trace-linked reports, local settings and credentials outside version control. The evidence allowlist is intentionally narrow. Never force-add the private archive.
