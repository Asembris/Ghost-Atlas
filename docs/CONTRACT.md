# Ghost Atlas evidence v1

Consume [ghost-atlas.v1.json](../exports/ghost-atlas.v1.json) as one immutable JSON document. This is a replay of a fixed pilot. It has no service dependency. Do not infer display order from object keys. Use array order for steps and rankings. Reject unknown versions. Breaking changes to field names, units, types, nullability or meaning require a new file and version. No optional fields in v1 except the explicitly variable maps and tool arguments below.

## Reading a pair

Choose an entry in `pairs` with `story` true. Resolve its `baseline` and `repaired` keys in `runs`. The first two characters select a `tasks` entry. In `T1-A1`, `T1` identifies the question, `A` the default import and `1` the first repeat within that arm. B uses the repaired import. Match repeats within task, irrespective of chronological order. See the [questions](../evidence/PILOT.md) and [protocol](../evidence/PROTOCOL.md).

All counts, indices and tokens are nonnegative integers. Latencies are numbers. Deltas and percentage changes are signed. Flags are booleans. Two-letter codes are strings, including the literal `NA`. Only JSON `null` means unavailable.

| Root field | Meaning |
|---|---|
| `version` | Integer 1 |
| `tasks` | T1–T6 → `total`, `counts` and `required`. Both maps associate codes with record counts. Required includes ties at the requested boundary. Country keys for T4/T6, continent keys elsewhere. |
| `loads` | A/B → `rows` in the airport file, `null_continent` and `null_country` in that table and `null_directory` in the country lookup. Identical diagnostics within each arm, fresh load per run. |
| `runs` | All 24 executions keyed by public run label |
| `pairs` | 12 objects sorted by baseline label. `story` selects three editorial examples. `same_calls` compares ordered tool names and arguments, ignoring JSON key order and turn boundaries. `token_delta` and `latency_delta_ms` are B minus A, the latter rounded to six decimals. |
| `summary` | `A`, `B` and `all` aggregates |
| `comparison` | `fewer_tokens` and `faster` count pairs with negative deltas. `token_delta` sums paired deltas. `token_change_pct` is the change relative to total A tokens, rounded to one decimal. `repeated_baseline_errors` counts T1–T4 tasks with accepted errors in both A repeats. `controls_complete` counts structured successes across T5–T6 in both arms. |

## Each execution

- `observed` contains the only inputs to the portable rebuild beyond the frozen data and M1 replay. `inputs` and `outputs` sum usage across chats. `cached` is a subset of inputs. `latency_ms` is the agent root duration in milliseconds, including the import and excluding the separate grade. `batch_sizes` lists tool counts for successive requesting chats. A final response chat follows. No retries or errors occurred.
- `observed.published` is the model's publish recommendation. `verified` is its assertion. `citations_valid` means resolvable tool references with both lookup routes cited on country tasks. `has_explanation` means nonempty text. All four are true in this pilot. No generated prose is distributed.
- `tokens` adds input and output once. `total` and `ranking` are the actual submitted integer and ordered array of `{label, count}` entries. Empty arrays and incorrect codes are retained.
- `total_ok` checks the task total. `rank_ok` checks required entries, order, uniqueness and all extra entries. `structured_complete` also requires publication, a verification boolean, valid citations and an explanation. `accepted_wrong` marks a published wrong total or nonempty wrong ranking. Empty rankings alone fail completion without counting as accepted errors. Manual explanation review is separate.
- `steps` contains executed calls. `raw_calls` counts CSV calls. `mismatches` counts full tool results differing from independent CSV calculations, including any type subtotals even though these are omitted from the display.
- `recovery` marks a tool mismatch, a correct raw check for the requested scope and a correct final total. `same_turn` means the model requested both checks together. `follow_up` means the raw request came in a later chat. `recovery_step` identifies the one-based raw call in `steps`. Both fields are null outside that pattern. This operational definition establishes co-occurrence and ordering only. It allows an incorrect ranking.

## Each step

`turn` is the one-based requesting chat. Consecutive calls with the same turn were requested before the model saw any result from that batch. The one-based array position gives R1, R2 and so on. `source` is `shared` for tools over the run's pandas load or `csv` for a fresh DictReader scan of the same source file.

| `tool` | `args` in this pilot | `continents` |
|---|---|---|
| `continent_counts`, `type_breakdown` | `scope` of `airports`, `scheduled` or `all`, optionally `continents` array for Europe and Asia | Returned continent → count |
| `record_total` | Same scope format | null |
| `country_code`, `country_name` | `code` (NA or CA) or `name` (Namibia or Canada), respectively | null |
| `raw_counts` | Scope format, optionally restricted by `code` | Continent → count even for a country filter |

`eligible` counts matching CSV records for this call's exact filters. `returned` sums returned continent groups or gives the scalar count. Coverage is `returned / eligible`. `missing` is their difference. Never add omissions across calls. `matches_csv` compares the whole result. A scalar can be correct while every continent key of interest is null.

`before` counts rows entering grouping or scalar counting, after scope filters. For country lookups it counts the entire airport table before lookup. `null_keys` counts missing continent keys in that input, or missing country codes for lookups. `join_null_matches` is null except for `country_name`, where it counts matches on null keys across the **whole join**, before name selection. The Canada lookup can therefore show null matches belonging to Namibia.

## Aggregates and trust boundary

`n` counts runs. `rank_ok`, `total_ok`, `complete` (structured), `accepted_wrong`, `verification_claims`, `empty_rankings`, `raw_runs` and `mismatch_runs` count runs meeting each condition. `decisions` maps publish to the number of such recommendations. `recoveries` maps observed non-null recovery categories to frequencies, with absent categories meaning zero. `tools`, `raw_calls`, `mismatches` and `attempts` count tool calls, raw calls, discrepant calls and model calls. `spans` adds one root and one load per run to tool and model spans. `inputs`, `outputs`, `cached` and `tokens` are sums. `latency_median_s` is the median of root durations in **seconds**.

CI verifies canonical UTF-8 bytes (sorted keys, two-space indent, final LF), regenerating derived fields from pinned observations, the frozen replay and both source files. An observation digest protects the assignment of counters to executions even when aggregate totals would still match. This cannot authenticate private recordings from a clean clone.

The [local audit](../ghost_atlas/archive_export.py) verifies the full archive inventory, requesting chats, arguments, returned results, subsequent receipts, final reports, usage and separate grades. It compares the projection against retrieved Sentry spans without contacting the service. Only the [reproduction commands](../REPRODUCE.md) for archive holders require those files. Never populate this contract by serializing entire spans or passing through arbitrary strings.
