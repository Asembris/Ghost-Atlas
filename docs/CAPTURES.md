# Sentry evidence selection

Captured December 14, 2026 from Sentry's Agent Activity and Waterfall views. The [shot list](SCREENSHOTS.md) is broader than the retained selection. The [story brief](STORY.md) supplies denominators and scientific limits. The [QA audit](PRODUCTION_QA.md) covers submission requirements.

## Suggested cuts

- **DEV** — lead with 01. Use 04 and 07 for the repeated exclusion, 05 and 11 for the import change, 10 and 13 for recovery versus first-pass coverage. Keep 02 for model usage and the paired requests. If space permits, show 28 and 32 with the unchanged name count. Include the trace sequence in text so readers can follow it without reading tiny labels.
- **Demo** — use 01 → 02 → 03 → 04 → 05 → 07 → 08 → 09 → 10. Compare 11 → 13 → 15 → 18. Use 21 and 22 for the identical call path with different coverage, then 26–32 for Namibia. End on the exhibit's full results table, including the unchanged structured score. These are recorded executions. Keep run labels on screen when switching traces.
- **Legibility** — show the whole timeline for orientation, then zoom into the original detail pane. Keep the field, number and unit together. Use the claim column below as the basis for alt text. Keep any commentary outside the capture.

## Frame index

Use the two-digit filename prefix. Each file also carries the run, step and view. A is the default import and B the repair. C marks a model call and R a tool execution. The load and attribute rows are diagnostic information unavailable to the model. Tool outputs and the model's own messages are a separate evidence layer.

| Frame | Run and step | What the frame supports |
|---|---|---|
| 01 | T1-A1 C4 | Final response reports North America first at 20,038 and 48,060 total. The model explicitly mentions the omission. |
| 02 | T1-A1 C1 | Two requests in one model output. The first chat shows 919 input and 84 output tokens alongside the duration. |
| 03 | T1-A1 R1 | Six returned groups omit North America. South America leads the displayed groups. |
| 04 | T1-A1 R1 attributes | 48,060 eligible, 28,022 grouped and 20,038 null keys. |
| 05 | T1-A1 load | The waterfall shows one pandas import with default arguments and 39,944 missing continent keys across the entire file. |
| 06 | T1-A1 C2 | The next request asks for the type breakdown on the airport scope. |
| 07 | T1-A1 R3 attributes | The same 20,038 exclusions through another tool. The private load ID matches R1 and the import. Count this loss once. |
| 08 | T1-A1 C3 | The agent then asks for a raw count with the airport filter. |
| 09 | T1-A1 R4 attributes | A separate `csv.DictReader` pass groups all 48,060 eligible rows. |
| 10 | T1-A1 R4 | The tool returns NA 20,038 and a total of 48,060. Follow with 01. |
| 11 | T1-B1 load | The import preserves literal NA and treats empty strings as missing. All three displayed null counters are zero. |
| 12 | T1-B1 C1 | Matching initial request pair and scope, with the repaired run's chat usage. |
| 13 | T1-B1 R1 | NA 20,038 already appears in the first grouping. |
| 14 | T1-B1 R1 attributes | 48,060 grouped, zero excluded. |
| 15 | T1-B1 R2 | The scalar result supplies only the total and reference. |
| 16 | T1-B1 C2 | The model still requests the independent CSV read. |
| 17 | T1-B1 R3 | The independent result includes the same group and total. |
| 18 | T1-B1 C3 | Correct leader and total. The explanation overstates what the scalar verified, as 15 shows. |
| 19 | T3-A2 R1 | All-record scope, no NA group. The timeline shows the tool order and elapsed time. |
| 20 | T3-B2 R1 | Same sequence, NA present at 39,944. The repaired run was slower. |
| 21 | T3-A2 R1 attributes | Only 46,585 of 86,529 rows grouped. |
| 22 | T3-B2 R1 attributes | All 86,529 rows grouped after repair. |
| 23 | T3-A2 R3 | Independent read includes NA 39,944 and 86,529 total. |
| 24 | T3-B2 R3 | Independent read agrees across arms. This count includes sites outside the T1 scope. |
| 25 | T4-A1 load | 303 missing country codes and one missing directory key. Country NA means Namibia. |
| 26 | T4-A1 R1 | Direct code lookup returns zero. |
| 27 | T4-A1 R2 | Name lookup returns 303. |
| 28 | T4-A1 R2 attributes | 303 matches on null keys in the join. The plausible name result hides a dependency on missing values. |
| 29 | T4-A1 R3 | The country-filtered CSV result reports 303 in Africa. R4 is unfiltered and cannot verify this count. |
| 30 | T4-B1 R1 | The repaired code lookup now returns 303. |
| 31 | T4-B1 R2 | The name lookup still returns 303. |
| 32 | T4-B1 R2 attributes | Null matches fall to zero. Pair with 28 and preserve both results. |

## Provenance and boundaries

The private capture index maps each run and step to a trace and span. A fresh Sentry read matched all 55 spans across the six agent traces and six separate checks to the archive by identity, parent, operation, duration and archived fields. Use the private manifest to verify shared load identity, chat receipts, batches, exact token counts and grades. Screenshots alone cannot establish those links. The original T1-A1 R2 detail was still loading and was excluded. Its 48,060 scalar was verified in the archive. Frame 15 belongs to **B**. No external grade or cache breakdown is claimed as a screenshot.

The 32 PNGs retain native pixels from 1920 × 1080 captures. Crops remove browser and account chrome. Opaque masks remove identifiers and private attributes. Original files, crop coordinates, hashes, OCR and exact trace links remain local. Never share the private index or whole capture directory. Recheck final framing after any layout changes.

Sentry rounds timeline labels. Use the exhibit for exact arm totals and root durations. Inline comparisons against Sentry averages describe a different reference population. Avoid using them as pilot comparisons. Cached input is included in input tokens. Dollar cost is unknown.
