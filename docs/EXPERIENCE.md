# Ghost Atlas experience

## The first ten seconds

**How did 20,038 airports disappear?** The AI agent correctly ranked North America first. Two of its tools missed every airport there.

Put the question, the recorded answer and one obvious action, **Inspect the tools**, on the opening screen. Give the count its scope immediately. T1 concerns small, medium and large airports. A judge who stops here should understand the contradiction and know where to investigate it. This is a design target. No comprehension study has been run.

The visitor is auditing a recorded execution. Keep the replay label visible at entry and across steps. Never imitate a live agent, present a synthetic trace, or imply that the agent hid a problem intentionally. T1-A1 disclosed the omission. A check of the final total alone would miss it.

## The guided route

M3 exercises this route with a small text, ranking and table scaffold. The evidence and actions below define the behavior for M4A. The presentation can change freely in M4B.

| Step | Visitor question and evidence | M4A interaction |
|---|---|---|
| Answer | T1-A1 and T1-B1 both rank North America first with 20,038 of 48,060 airports. | Begin with the submitted answer. Let the visitor inspect the calculations behind it. |
| Omission | T1-A1 R1 contains 28,022 records in six groups. R2 counts all 48,060. The agent requested both in turn 1. | Switch between the reported ranking and R1. Keep a stable world extent. Identify the absent group and reconcile the 20,038 gap. |
| Shared load | R3 groups by type. It repeats the same omission. Sentry ties R1 and R3 to the same parsed table. | Select R3 to highlight both dependent groupings and the shared import. Expose the scoped null key count. Count the loss once. |
| Recovery | R4 reads the CSV separately on turn 3. North America reappears. The final chat received this result. | Compare R1 with R4 and show the change in coverage. Explain how the returned values differ from private parser diagnostics. |
| Repair | B preserves the literal `NA` code and treats only empty fields as missing. T1-B1 R1 already covers the full scope. | Compare A and B at the same operation. Show the unchanged input file and changed parser. Keep B's later raw check and its overstated verification visible. |
| Results | Across all 24 runs the final totals passed. Only 18 reports met the structured checks. | Expand from one pair to all pairs. Show discrepancies per tool, completion per run and measured token and latency differences with denominators. Offer the counterexamples and a return to the start. |

Use the [story brief](STORY.md) for reviewed interpretations. The original hypothesis failed. Compensation is a post hoc observation. Two affected runs requested the raw check in the same turn as the faulty calculation. A later check in the other six cannot prove intent or necessity. Preserve the separate single-reviewer caveat for T1-B1 and T2-B2. Show cached inputs as part of total input, and describe differences as observations in a small pilot. Dollar cost is unknown.

## Foundation and local checks

From the repository root, use Node 24 with npm. Only installation needs package access.

```sh
cd frontend
npm ci --ignore-scripts
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

For a future static Vercel build, keep the repository root available to the build. Use `npm --prefix frontend ci --ignore-scripts`, `npm --prefix frontend run build` and output directory `frontend/dist`. Serve only that output at the site root. No functions, environment variables, account, inference, Sentry SDK, external tiles or client-side router are needed. No deployment is configured here.

- [Vite configuration](../frontend/vite.config.ts) reads exactly one parent file, the [public exhibit](../exports/ghost-atlas.v1.json). Its reviewed SHA-256 digest is pinned before bundling. Vite environment file loading and static public directory copying are disabled. A deliberate data revision requires the independent Python replay, privacy review, a new pin and contract tests. Never bypass the pin to preview alternate telemetry.
- [Evidence validation](../frontend/src/evidence.ts) checks the [v1 contract](CONTRACT.md), including tool-specific arguments, coverage arithmetic, pair identities, token counts, batch membership and recovery references. CI also verifies canonical bytes against the Python replay. The browser cannot independently authenticate the private traces.
- [Investigation state](../frontend/src/investigation.ts) binds the opening to the recorded pair and validates its claims. The only mutable state is the selected step. Next and Back are bounded. A direct jump selects a step, Start again returns to Answer, and reload resets the view. Numbers and selected results are always derived from evidence.
- [App](../frontend/src/App.tsx) owns navigation, focus and the safe error state. [Exhibit](../frontend/src/Exhibit.tsx) provides the narrative, ordered ranking and comparison primitives. [CSS](../frontend/src/styles.css) is replaceable. Build checks allow only the HTML entry and application bundles, scan for private markers and enforce a 150 KiB compressed budget. No private URLs, original model messages, trace identifiers or local settings belong in any frontend file.

## M4A engineering plan

1. **Derive a coordinate layer offline.** Use the same verified [airport CSV](../data/airports.csv), preserving source order and literal codes via `csv.DictReader`. Validate finite longitude and latitude within ±180° and ±90°. All 86,529 records passed these bounds in the M3 inspection. Some occupy the same coordinates. Preserve multiplicity, including in clusters. Never jitter points or substitute guessed coordinates. Fail generation on invalid input.
2. **Keep geography separate from scoring.** Emit only coordinates and minimal membership flags for the supported scopes. Exclude names, identifiers and full CSV rows. Use the airport's continent column. Treat `iso_country=NA` as Namibia and `continent=NA` as North America. Match task filters before applying a tool's group coverage. Reconcile per-group and scoped counts to the exhibit, including T1, all records, and the Namibia code filter. Do not infer row-level trace observations from aggregate counts. Label any plotted subset as reconstructed from the frozen source. A scalar total has no geographic breakdown.
3. **Add a replaceable map view.** Lazy-load the local geometry only when needed. Extend the build allowlist for that specific reviewed asset and budget it separately. Project lon/lat consistently on a world canvas with a fixed comparison frame. Cache projected coordinates across steps. Use aggregated counts for dense cells and deterministic redraw on resize. No network basemap dependency. Give all point-based comparisons a synchronized text table. Retain the table if rendering or asset loading fails.
4. **Connect the execution explorer.** Extend the reducer with pair, arm and optional selected call. Use public run labels and one-based R indices. Changing the pair clears incompatible selections. Switching arm matches tool and scope when possible, otherwise clears selection. Separate the agent-visible result from observed diagnostics and from independent CSV truth. Group calls by `turn` and retain array order inside a batch. Show root duration and run usage only. V1 has no per-call durations, per-call tokens, original messages or exact wall-clock timeline. Use ordinal steps, never proportional timing bars. Follow the [capture guide](SCREENSHOTS.md) for any future approved, redacted Sentry images. Keep the private capture index local.
5. **Test alternative explanations.** Offer T3-A2/B2 to compare identical calls with 39,944 missing records in A and a slower B. Use T4-A1/B1 for zero versus 303, showing the whole-join null diagnostic separately from the scoped raw result. Distinguish the unfiltered R4 from the country check. Allow inspection of all 12 pairs, including empty rankings, wrong labels and controls. Keep a route back to the guided example.
6. **Gate the handoff.** Verify map and table parity, same-turn versus follow-up requests, cross-arm selection reset, missing layer fallback, units and signed deltas. Exercise desktop, narrow mobile, keyboard, screen reader, zoom, reduced motion and slow resource loading. Check that the first action works without geography, animation or private services. Re-run the existing Python and frontend suites and inspect the final static file inventory.

## Interaction and accessibility

- Use a single reading order on narrow screens. At wider sizes, keep the current question and evidence adjacent. M3 stacks at 48 rem. Allow reflow at 320 CSS pixels and 200% zoom. Keep navigation and totals available without horizontal dragging.
- Keep native buttons, visible keyboard focus, a marked current step, an ordered list and scoped table headers. On navigation focus the updated heading. Use meaningful text for missing groups, absent data and zero counts. Never rely on color, motion, hover or a map alone. Target 44-pixel controls, WCAG AA contrast and legibility in forced colors.
- Render the bundled evidence immediately. Unverified input stops the walkthrough with an accessible error and no leaked payload. In M4A, loading or failed optional layers leave the current evidence intact. Announce meaningful selection changes once. Close details with Escape and restore focus to the invoking control. Avoid trapping scroll or hijacking arrow keys.
- Start paused and let visitors control progression. Preserve the same facts, focus and final state when transitions are skipped, interrupted or reduced. No automatic replay or artificial waiting.

## M4B creative handoff for Claude Code

The visual identity, type, composition, illustration, map treatment and motion language remain open. Keep the recorded evidence, denominators, provenance labels, semantic navigation and safety boundaries intact. The M3 styling is disposable.

Explore three moments. Let a confident answer give way to the missing continent. Reveal the shared import behind two apparently independent tools. Restore the exact same geographic positions when the CSV read appears. Motion may explain relationships, but must never suggest measured span timing. Give reduced-motion users an equally legible immediate before/after state.

Judge the design by whether a first-time visitor can identify the correct answer, the hidden failure and the next action within ten seconds, then explain why the two tools agreed. Test that understanding before adding decorative complexity.
