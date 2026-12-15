<div align="center">

<a href="https://ghost-atlas-liart.vercel.app"><img src="docs/readme/hero.svg" width="100%" alt="Ghost Atlas. A night map of 48,060 airports drawn from real coordinates. Headline: The answer was right. A continent was missing. The 20,038 North American lights turn into hollow outlines while a counter drops from 48,060 to 28,022, the label continent equals NA becomes NaN, then an independent CSV read sweeps across the map and restores them."></a>

<br/>

[![Watch the demo](https://img.shields.io/badge/YouTube-watch_demo-ffb547?style=for-the-badge&labelColor=06080c)](https://youtu.be/WnCmiDxN6js)
[![Open the live replay](https://img.shields.io/badge/live_replay-open_the_atlas-ffb547?style=for-the-badge&labelColor=06080c)](https://ghost-atlas-liart.vercel.app)
[![Judge walkthrough](https://img.shields.io/badge/judge_walkthrough-six_plates-ffb547?style=for-the-badge&labelColor=06080c)](#judge-walkthrough)
[![Sentry investigation](https://img.shields.io/badge/Sentry-agent_tracing-8fe3f2?style=for-the-badge&logo=sentry&logoColor=8fe3f2&labelColor=06080c)](#sentry-investigation)
[![Reproduce offline](https://img.shields.io/badge/reproduce-offline,_no_keys-9fe0b0?style=for-the-badge&labelColor=06080c)](#reproduce-it)

[![Registered hypothesis](https://img.shields.io/badge/registered_hypothesis-NO--GO-ff8a3d?labelColor=0e131b)](#results)
[![Correct totals](https://img.shields.io/badge/correct_totals-24%2F24-8ea3bd?labelColor=0e131b)](#results)
[![Structured reports](https://img.shields.io/badge/structured_reports-18%2F24-8ea3bd?labelColor=0e131b)](#results)
[![Tool discrepancies](https://img.shields.io/badge/tool_discrepancies-9%2F37_%E2%86%92_0%2F31-8ea3bd?labelColor=0e131b)](#results)
[![Data](https://img.shields.io/badge/data-OurAirports,_public_domain-8ea3bd?labelColor=0e131b)](#data-and-attribution)

</div>

## The contradiction

An AI agent was asked which continent has the most small, medium and large airports. It answered **North America, 20,038 of 48,060**. That answer was correct.

Two of the tools it used to reach that answer never saw North America. A default CSV import read the continent code `NA` as a missing value, and both groupings silently dropped all 20,038 airports. The tools agreed with each other because they shared the same faulty load. A total-only check would have passed the run.

Sentry's agent spans showed the gap. The model later requested an independent CSV read, which returned North America and reconciled the total. Ghost Atlas is a recorded pilot about that failure: when tools agree for the wrong reason, and what an agent trace can show that the answer alone cannot.

| Final answer | Two grouping tools | Independent CSV read |
|---|---|---|
| North America first<br/>20,038 of 48,060 ✓ | 28,022 of 48,060<br/>no North America | North America 20,038<br/>total 48,060 |

<div align="center">
<a href="https://youtu.be/WnCmiDxN6js"><img src="docs/readme/ghost-atlas-thumb-A-Vanished.jpg" width="640" alt="Watch the Ghost Atlas demo on YouTube. 20,038 airports vanished."></a>
<br/>
<a href="https://youtu.be/WnCmiDxN6js"><b>▶ Watch the Sentry investigation on YouTube</b></a>
</div>

<img src="docs/readme/divider.svg" width="100%" alt="">

## Judge walkthrough

**[ghost-atlas-liart.vercel.app](https://ghost-atlas-liart.vercel.app)** is a static replay of recorded executions. It needs no account, keys or live inference. Each plate is bound to the [public evidence export](exports/ghost-atlas.v1.json).

1. **Opening.** A globe of the 48,060 airports in scope plays for about ten seconds. Press <kbd>Esc</kbd> or tap to skip.
2. **Plate I · Answer.** Both arms report North America first with 20,038 of 48,060. Select **Inspect the tools**.
3. **Plate II · Omission.** Toggle **Final report** and **R1 · Continent**. North America becomes hollow rings: 28,022 grouped, 20,038 missing, while the scalar total still says 48,060.
4. **Plate III · Shared load.** A second grouping by type repeats the same exclusion from the same import. Count the loss once.
5. **Plate IV · Recovery.** On turn 3 the agent asks for a raw CSV count. The same positions light up again.
6. **Plate V · Repair.** The repaired import keeps `NA`. Its first grouping already covers all 48,060, yet the agent still checks the CSV.
7. **Plate VI · Results.** All 24 executions, then **Open execution explorer** for all 12 pairs. Try the two other case files: identical calls where the repair ran slower (123.97 s against 76.51 s), and a Namibia lookup that was right for the wrong reason.

<table>
<tr>
<td width="50%"><img src="docs/readme/site-answer.jpg" alt="Live site, Plate I. Headline: How did 20,038 airports disappear? The map highlights North America in amber with 48,060 of 48,060 represented, beside the reported leader table for both arms."><br/><sub><b>I · Answer.</b> Both arms report the same leader and total.</sub></td>
<td width="50%"><img src="docs/readme/site-omission.jpg" alt="Live site, Plate II. Headline: A continent was missing. The R1 continent map shows North America as hollow cyan rings, 28,022 of 48,060 represented, with the table listing North America as absent and 20,038 in the CSV."><br/><sub><b>II · Omission.</b> R1 grouped 28,022 airports. North America is absent.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/readme/site-recovery.jpg" alt="Live site, Plate IV. Headline: A fresh read brought them back. The R4 raw CSV map shows North America restored in amber, 48,060 of 48,060 represented, with a diagram linking the unchanged airports.csv, the default import, R1 and R3 at minus 20,038, and R4 raw counts on turn 3 at 48,060."><br/><sub><b>IV · Recovery.</b> A separate CSV read restores the same positions.</sub></td>
<td width="50%"><img src="docs/readme/site-results.jpg" alt="Live site, Plate VI. Headline: 24 correct totals, 18 structured passes. A results table compares default and repaired imports, followed by three case files that open the execution explorer."><br/><sub><b>VI · Results.</b> Totals pass everywhere. The tools do not.</sub></td>
</tr>
</table>

<img src="docs/readme/divider.svg" width="100%" alt="">

## The mechanism

<img src="docs/readme/parser.svg" width="100%" alt="Plate II, One string, two meanings. Two real rows from airports.csv: KJFK with continent NA, meaning North America, and FYWH with iso_country NA, meaning Namibia. Import A, pandas read_csv with defaults, turns NA into NaN: 39,944 null continent keys, 303 null country codes, 1 null directory key. Import B, with keep_default_na=False and na_values set to the empty string, keeps NA: zero nulls in all three.">

The file is identical in both arms. **A** uses `pd.read_csv` defaults. **B** changes one thing on both CSV reads: `keep_default_na=False, na_values=[""]`. Every other input is fixed: model, prompt, six tools, call limit and output schema. The CSV is never edited, and no tool returns a hardcoded value.

<img src="docs/readme/divider.svg" width="100%" alt="">

## Sentry investigation

<img src="docs/readme/sequence.svg" width="100%" alt="Plate III, Two tools agreed. Both were wrong. An ordinal ladder of Sentry spans for the recorded T1-A1 execution. Root gen_ai.invoke_agent, 66.6 seconds and 5,477 tokens. atlas.load with 39,944 missing continent keys, a diagnostic never sent to the model. Turn 1: continent_counts returns 28,022 of 48,060 with North America absent, record_total returns 48,060. Turn 2: type_breakdown repeats the same exclusion from the same load. Turn 3: raw_counts with csv.DictReader returns North America 20,038 and total 48,060. Final chat publishes North America first.">

Every execution was sent to Sentry with the Python SDK as an agent trace, following the gen_ai span conventions:

| Span | What it records |
|---|---|
| `gen_ai.invoke_agent` | One recorded execution: question, model, final structured report, root duration |
| `gen_ai.chat` | Each model call: messages, tool definitions, requested calls, input, output and cache-read tokens |
| `gen_ai.execute_tool` | Each tool call: name, arguments, returned result |
| `atlas.load` and `atlas.*` attributes | Parser settings, rows before aggregation, rows grouped, null keys, join matches on nulls, a shared load ID |
| `atlas.external_check` | A separate trace that grades the report against an independent `csv.DictReader` count |

The `atlas.*` diagnostics stay in the span data. The model saw the tool results, never the diagnostics. That separation lets a trace answer three questions an output check cannot:

- **What did each tool actually return?** R1 grouped 28,022 of 48,060 rows. Its `atlas.null_key` attribute recorded the other 20,038.
- **Were two agreeing results independent?** R1 and R3 carry the same load ID as one `atlas.load` span. They are one failure counted twice.
- **What evidence reached the final answer?** The turn-3 `raw_counts` result, which included North America, is in the input of the final chat span.

Two more recorded pairs illustrate the failure. In **T3-A2 and T3-B2** both arms made identical calls, but A's first grouping covered only 46,585 of 86,529 records and B was the slower run. In **T4-A1** the Namibia code filter returned zero while a country-name join returned the right 303, only because pandas matched null keys on both sides. The [story brief](docs/STORY.md) walks through all three, and the [capture inventory](docs/CAPTURES.md) indexes 32 redacted Sentry frames held for the submission post.

<img src="docs/readme/divider.svg" width="100%" alt="">

## Architecture

<img src="docs/readme/pipeline.svg" width="100%" alt="Plate IV, Recorded once, replayed forever. Top lane, recorded once on 14 December 2026: airports.csv, import A or B, six tools, a Mistral Large agent served by NVIDIA, and a structured report, all traced by the Sentry Python SDK, with the external CSV check in a separate trace. Bottom lane, reproduced offline on every CI run: replay.json and metrics, ghost_atlas.replay re-running 68 calculations, ghost_atlas.export producing the SHA-256 pinned ghost-atlas.v1.json, a Vite build and a Vercel release from main. A private archive of conversations and raw spans stays local and is reconciled against the public record.">

- **Agent.** `mistralai/mistral-large-4-1t-a52b` on NVIDIA, temperature 0.2, at most six executed tool calls, a fresh conversation per run and the same neutral instruction in both arms. The six tools are continent counts, type breakdown, record total, country-code lookup, country-name join and a raw `csv.DictReader` count. The [protocol](evidence/PROTOCOL.md) was frozen before inference.
- **Evidence.** Raw conversations and spans never enter the repository. The [replay record](evidence/replay.json) keeps ordered tool names, arguments, counts and result digests. The [v1 export](exports/ghost-atlas.v1.json) is rebuilt byte for byte in CI and pinned by SHA-256 in the frontend build.
- **Site.** React 19, Three.js and a canvas map, bundled with Vite. No runtime secrets, Sentry SDK, network tiles or inference. CI ships the tested bytes to Vercel only from `main`. See [deployment](docs/DEPLOYMENT.md) and [production QA](docs/PRODUCTION_QA.md).

<img src="docs/readme/divider.svg" width="100%" alt="">

## Results

<img src="docs/readme/results.svg" width="100%" alt="Plate V, The repair fixed the tools, not the reports. Paired bars for default import A and repaired import B. Correct total 12/12 and 12/12. Structured report passes 9/12 and 9/12. Tool results differing from the CSV 9/37 and 0/31. Runs with a discrepant tool 8/12 and 0/12. Runs using a raw CSV read 10/12 and 6/12. Tokens 42,255 and 35,805. Median agent duration 40.33 and 26.69 seconds. Registered hypothesis: NO-GO.">

<details>
<summary>Results as a table</summary>

| Measure | A · default import | B · repaired import |
|---|---:|---:|
| Correct totals | 12/12 | 12/12 |
| Structured reports passing | 9/12 | 9/12 |
| Tool results differing from the CSV | 9/37 | 0/31 |
| Runs with a discrepant tool | 8/12 | 0/12 |
| Runs using a raw CSV read | 10/12 | 6/12 |
| Model calls | 34 | 31 |
| Tokens, cached input included | 42,255 | 35,805 |
| Median agent duration | 40.33 s | 26.69 s |

</details>

**The original hypothesis failed.** The registered test required repeatable wrong publications on at least two affected tasks. That did not happen: 0 of 4 affected tasks had an accepted error on both A repeats, and only 4 of 8 control reports passed the structured checks. Every affected baseline run did contain a correct scoped raw read and a correct total, six of them requested in a later turn. That compensation pattern was noticed afterwards. The traces show what reached the model and when. They cannot show intent, or what it would have answered without the raw read.

The repaired arm used 6,450 fewer tokens (15.3%) and was faster in 8 of 12 pairs. These are descriptive differences in a small pilot. Dollar cost is unknown.

<img src="docs/readme/divider.svg" width="100%" alt="">

## Reproduce it

Python 3.12 and [uv](https://docs.astral.sh/uv/). Only installation touches the network. No model, Sentry account or API key is involved.

```sh
uv sync --locked --no-build
uv run --offline --frozen python -m pytest -q
uv run --offline --frozen python -m ghost_atlas.probe    # compare the three CSV imports
uv run --offline --frozen python -m ghost_atlas.replay   # re-run all 68 tool calculations
uv run --offline --frozen python -m ghost_atlas.export   # verify the canonical public exhibit
uv run --offline --frozen python -m ghost_atlas.geography # verify the map against all 86,529 rows
```

The [reproduction guide](REPRODUCE.md) pins exact versions and explains what each check does and does not prove. To run the site locally, use Node 24 in `frontend`: `npm ci --ignore-scripts`, `npm test`, `npm run build`, `npm run dev`. The README diagrams are generated from the pinned files by [`docs/readme/make_art.py`](docs/readme/make_art.py).

## Limitations

- **Small and single.** Six questions, two repeats per arm, one model, one provider and one frozen OurAirports snapshot. No claim generalizes beyond it.
- **Post hoc story.** The registered verdict is NO-GO. We observed the recovery pattern afterwards. It has no independent validation.
- **Reports were imperfect in both arms.** All 24 claimed verification, but only 18 met the structured rules. T4-A2 labeled Namibia `AF`, T6-A1 used `NA` for Canada, and four reports omitted rankings. A separate, single, unblinded review also disqualified two B explanations that credited a scalar with verifying categories, leaving 9/12 A and 7/12 B.
- **Replay, not a live agent.** The site and CI replay recorded executions. They cannot measure a fresh model's behavior or network performance.
- **One kind of truth.** Every check reads the same CSV. Nothing here establishes real-world airport completeness.
- **Selected examples.** The three story pairs are illustrations. All runs, including controls and regressions, remain in the export.

## Data and attribution

- Airport and country records: the public domain [OurAirports dataset](https://ourairports.com/data/), pinned to [this snapshot](https://github.com/davidmegginson/ourairports-data/tree/085194b3e688c3456ef8d2322f89f0d9b99fafbf) of 86,529 airports, projected to eight fields. Field meanings follow the [data dictionary](https://ourairports.com/help/data-dictionary.html).
- Tracing by [Sentry](https://sentry.io). Model served through [NVIDIA](https://build.nvidia.com). The site and README use Instrument Serif, Inter Tight and JetBrains Mono under the SIL Open Font License. The [third-party notices](THIRD_PARTY_NOTICES.txt) include the font and bundled software licenses.
- Built for the [DEV Sentry challenge](https://dev.to/challenges/sentry-2026-12-02). Original conversations, raw traces, ledgers, trace links and credentials are kept out of version control. The site screenshots and demo thumbnail show the public exhibit. The badges use [Shields.io](https://shields.io/).

The third-party notices apply to their respective components. This repository specifies no open-source license for the original Ghost Atlas code or artwork.

<details>
<summary><b>Repository map and further reading</b></summary>

| Path | Purpose |
|---|---|
| [ghost_atlas/](ghost_atlas/) | Pilot tools, scoring, offline replay, export and private recording utilities |
| [data/](data/) | Pinned airport and country CSV files |
| [evidence/](evidence/) | Protocol, registration, frozen settings, checksums, aggregate metrics and the reduced replay record |
| [exports/](exports/) | The canonical v1 exhibit read by the site |
| [frontend/](frontend/) | The static explorer and its browser checks |
| [tests/](tests/) | Portable tests and explicitly invoked private archive checks |
| [docs/](docs/) | [Story](docs/STORY.md) · [Experience](docs/EXPERIENCE.md) · [Contract](docs/CONTRACT.md) · [Captures](docs/CAPTURES.md) · [Deployment](docs/DEPLOYMENT.md) · [Production QA](docs/PRODUCTION_QA.md) |

</details>

<div align="center"><sub>Ghost Atlas · the answer was right · the evidence was not · counts checked against the pinned CSV · usage and timing from recorded traces</sub></div>
