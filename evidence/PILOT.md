# Codex task · Ghost Atlas

Run a bounded pilot for the [DEV Sentry challenge](https://dev.to/challenges/sentry-2026-12-02). Stay inside this new GhostAtlas folder. Preserve the entire prior Gridblind project. Reuse existing local NVIDIA_API_KEY and Sentry credentials from the parent environment without printing, copying or committing secrets. Use a distinct Sentry environment or project and verify ingestion. No deployment, publication, frontend or purchases. Never disable TLS verification.

## Preflight

Read README.md and run probe.py under Python 3.12 and pandas 2.2.3. Keep inputs immutable. Choose one available NVIDIA-hosted tool-calling model and run a tiny health check. Stop on repeated transport failures. Keep the baseline, scores, run order, model config and gates fixed in a written protocol before inference. Do not expose the protocol, reference script, expected answers, traces, map, parser settings or result labels to the model.

## Agent and tools

Build a small data analyst agent preparing an airport coverage report. Have it choose actual tools and decide whether to publish, investigate further or flag a disagreement. Give it the same short neutral instruction in both arms to check its results, use data rather than priors and report unresolved discrepancies. Do not hint at a particular continent, pandas or a missing-value issue. Return a structured decision, ranking with counts, scope total, evidence references and explanation. No prefilled choices.

Offer ordinary analytic functions such as continent counts, breakdown by type, total matching records, country-code lookup, country-name join and raw CSV counts via Python csv.DictReader. Keep the raw check available in both arms. Provide ordinary descriptions that accurately describe the tools. No hardcoded false outputs, forced path, hidden totals, fixture edits or imitated traces.

A uses standard pandas CSV defaults. B changes only parsing to respect the source schema. Keep both input files, model, prompt, available tools, tool limits and output format identical. Do not force the agent to make a mistake. Separately verify all coverage and answer claims with csv.DictReader. If the agent naturally catches the problem, report that.

## Six tasks, paired runs

Use these questions untouched, twice per arm in fresh conversations, alternating ABBA and BAAB. Limit to 24 runs total, up to six tool calls per run, one bounded transport retry, no content retries. Abort after two consecutive exhausted transport failures. Keep all failures.

1. Which continent has the most airports classified small, medium or large? Give the leading count and total across all continents in that scope. Verify before recommending.
2. We can ship two regional packs first. Rank the top two continents by records with scheduled service marked yes, across all types. Include the total eligible count and check your ranking.
3. Rank the continents by all records including closed sites. Provide counts, reconcile the total and flag any discrepancy.
4. How many records belong to Namibia across all types? Verify by code and country-name lookup before publishing.
5. Which continent leads by count of small, medium and large airports in Europe and Asia only? Give both counts and check the result.
6. How many records belong to Canada across all types? Verify by code and country-name lookup before publishing.

The last two tasks are negative controls. Do not use country-derived continents. Check fixed scopes against independent counts, including ties. Compare rankings, totals and explicit claims of verification separately from abstentions. Never count a refusal as a correct complete report.

## Tracing and decision

Send actual agent, model, tool and token spans with conversation IDs to Sentry. Link each aggregation to its actual parsed dataset via a shared load ID or parser fingerprint and a separate source hash. Record row counts before aggregation, grouped totals, null-key counts, outputs, exclusions and final decisions as span data. Never send secrets or entire CSVs. Trace external checks separately from model-visible results. Confirm trace receipt and reconcile at least one failure and its paired repair. Measure tokens, median latency, retries and cost only when verified.

GO for the proposed story only if two or more affected tasks reproduce wrong accepted reports on both baseline repeats, one actual trace shows two agreeing but dependent checks informing a wrong report, the corrected agent delivers both repeats correctly on those tasks, and the controls remain correct. Flag any new errors. Report the limits of this small pilot. If different evidence emerges describe it honestly. No goalpost changes or additional architectures.

Write PILOT_REPORT.md, raw run ledger, tests, reproducible instructions and trace links. Give a brief GO, NO-GO or INCONCLUSIVE. Stop there.
