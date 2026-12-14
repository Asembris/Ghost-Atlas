# Ghost Atlas · M4B handoff for Claude Code

## Start with the contradiction

The agent ranked North America first. Two tools omitted all 20,038 North American airports in the requested scope. The final total passed. A later read helped reconcile the discrepancy. The original answer explicitly described the omission.

Open the app and try **Inspect the tools**. Switch between Final report and R1. Follow the second grouping, direct CSV read and repaired import. In Results, open the all-records example to see identical tool sequences with different coverage and a slower repaired run. Then inspect Namibia R1, R2, R3 and the unfiltered R4.

The ten-second goal is a comprehension target. Ask a new visitor what was correct, what was missing and where they would click. Browser automation cannot answer that question.

## Run and check

From the repository root, use Node 24, Python 3.12 and uv. Install dependencies once. No application credentials or model endpoint are needed.

```sh
uv sync --locked --no-build
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend run dev
```

Stop the development server when finished. Check the built product separately.

```sh
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend run browser
uv run --offline --frozen ruff check .
uv run --offline --frozen ruff format --check .
uv run --offline --frozen python -m pytest -q
uv run --offline --frozen python -m ghost_atlas.replay
uv run --offline --frozen python -m ghost_atlas.export
uv run --offline --frozen python -m ghost_atlas.geography
```

The browser script uses installed Edge on Windows and Chrome elsewhere. It intercepts requests and serves only the built files locally. It checks five viewport widths, keyboard navigation, accessibility snapshots, axe at two widths, zoom, recovery from a delayed or corrupt map, the 12 pairs and all 68 tool calls. For a manual production check use `npm --prefix frontend run preview` after building. Use localhost or HTTPS for browser integrity verification.

## Component boundaries

Paths below are relative to [frontend/src](../frontend/src/).

| Module | Responsibility and extension point |
|---|---|
| `App.tsx` and `investigation.ts` | Guided stage reducer, jump, previous, next, restart and focus. Opening the native explorer dialog retains the current stage. Closing or pressing Escape restores the invoking control. |
| `Exhibit.tsx` and `Results.tsx` | Evidence-backed scenes, comparison tables, three story entry points and all-pair results. Preserve the task scopes, grades and limitations when revising hierarchy. |
| `map/GuideMap.tsx` | Stage-specific choices for the visible grouping. R1 and R3 share an import. The later R4 uses the original CSV separately. Keep the world frame fixed across comparisons. |
| `map/WorldMap.tsx` | Responsive canvas, grid, weighted dots, selection, loading, retry and synchronized HTML table. Pointer selection has equivalent table buttons. On failure the table and guide still work. The paint function and surrounding layout can change independently. |
| `map/layer.ts` and `map/geometry.ts` | Single cached, digest-checked asset, scope membership, normalized equirectangular projection and deterministic clustering. Keep the numerical methods stable. |
| `explorer/state.ts` | Public pair label, arm and one-based call selection. Pair changes clear the call. Arm changes follow a matching name and arguments or show the report. No fabricated matching calls. |
| `explorer/Explorer.tsx` and `explorer/Inspector.tsx` | Native modal, requesting turns, provenance, submitted ranking, correctness and usage. Small screens move focus to details and offer Back to calls. The three evidence layers must stay distinct. |
| `styles.css` and `investigation.css` | Replaceable base, layout, state styles and breakpoints. The canvas reads `--points`, `--highlight` and `--grid` from the plot. Keep contrast meaningful without color. |

## Creative freedom

Typography, art direction, icons, composition, map treatment and transition design are open. Consider holding camera position while the missing continent drops out, visually joining the two dependent groupings to the import, then restoring the same points on the independent read. Use a visible distinction between a missing group and a measured zero.

- Keep the opening count, scope, recorded status and first action obvious. Keep the explorer reachable from every stage. Preserve a clear way back to the same point in the investigation.
- Keep timing illustrative and interruptible. Call order and batch membership are measured. Per-call durations, per-call tokens, model text and live progress are unavailable. Never imply a proportional waterfall or live run.
- Preserve manual progression, reduced motion, native headings and table relationships, visible focus, keyboard controls, modal focus return and readable reflow at 320 CSS pixels and 200% zoom. Verify manually with a screen reader before release.
- [Browser checks](../frontend/browser/check.mjs) use semantic labels, a few class selectors and a raster check for the current warm highlight. Update these intentionally if changing presentation. Preserve the disappearance and restoration assertion. Test transitions in their settled state with reduced motion.
- Keep the app static. There are no third-party tiles, remote fonts, analytics, SDK calls or login. The core compressed budget is 150 KiB. The map layer is limited to 600 KiB raw. The optional Three.js opening is a separate lazy chunk limited to 160 KiB compressed and never appears in the entry HTML. Four self-hosted Latin font files are limited to 140 KiB together. The output checker enforces every budget, keeps Three.js out of the core and rejects unexpected files. Review any new local assets explicitly.

## Immutable evidence

The [contract](CONTRACT.md), [story brief](STORY.md) and [capture boundaries](SCREENSHOTS.md) govern interpretation. Keep the original data, experiment, reports, traces, public export, pins and measurements unchanged. Never add private links, identifiers, messages, credentials or real trace screenshots to the app. Use the public execution labels. This is a reconstruction of archived evidence.

The [offline generator](../ghost_atlas/geography.py) preserves all 86,529 records in CSV order. Each seven-byte record contains two unsigned 24-bit big-endian coordinates normalized from longitude and latitude, then one membership byte. Bits 0–2 select the continent, 3 indicates airport type, 4 scheduled service, 5 Namibia and 6 Canada. Quantization error is at most half a unit per axis. The canvas groups nearby points by viewport cell and continent and draws the mean position. Overlap retains multiplicity. The table supplies exact counts. Never jitter, sample or infer individual trace rows.

A country code of NA identifies Namibia. In a continent field NA means North America. A scalar lookup has no group breakdown. Its map shows CSV reference geography only. Null matches describe the entire join before name filtering. Never sum repeated tool omissions. Preserve empty rankings and wrong labels. The original gate failed, the recovery finding was post hoc, the strict explanation review was unblinded and the small pilot supports descriptive comparisons only. Cached usage belongs inside input and no verified dollar cost exists.
