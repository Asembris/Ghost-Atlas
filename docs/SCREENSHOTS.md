# Sentry capture guide

See the [M6 capture inventory](CAPTURES.md) for the selected frames and caveats. This guide describes the wider shot list, including supporting checks that were verified separately. Use the ignored `.private/SENTRY_CAPTURE.md` beside this guide for direct agent and external trace links and the exact root, load, requesting chat, tool, final chat and check span IDs. Regenerate it with the private audit in [REPRODUCE.md](../REPRODUCE.md). C numbers identify chat spans. R numbers identify executed tool spans within a run. Keep internal IDs out of captions and filenames.

## Shot list in demo order

| Shot | Locate in Sentry | Evidence to keep visible |
|---|---|---|
| 1. Apparent success | T1-A1 and T1-B1 final `gen_ai.chat` and separate `atlas.external_check` | Crop the answer to leader and total. Show the independent expected values and total/rank grades. Establish that both outcomes look correct. |
| 2. First discrepancy | T1-A1 C1, R1 and R2 | C1 requests both tools together. R1 returns six groups with 28,022 grouped out of 48,060. R2 returns 48,060. Show `atlas.before`, `atlas.grouped` and `atlas.null_key` beside the result. |
| 3. Shared failure | T1-A1 `atlas.load`, R1 and R3 | Confirm the same load privately. Keep parser, missing continent count and both scoped exclusions visible. R3 repeats the omission through a type breakdown. Mark shared load with a neutral label after redaction. |
| 4. Recovery | T1-A1 C3, R4 and C4 | Show the later CSV request, separate parser, NA 20,038, total 48,060 and receipt in the final chat. Distinguish diagnostic span metadata from the result the model actually received. |
| 5. Repair | T1-B1 load, R1–R3 and C3 | Zero null continent keys, NA present immediately, scalar and raw total agree. Show that R2 has no category information. The model still requests a raw read. |
| 6. Same path, different coverage | T3-A2 and T3-B2 root waterfalls, C1/C2, R1–R3 and C3 | Match all three tool names, arguments and batches. Contrast R1 coverage 46,585 versus 86,529, R2 scalar 86,529 and R3 NA 39,944 in both. Include root durations to show B was slower. |
| 7. A misleading match | T4-A1 load, R1, R2 and C2 | Show country code NA yielding zero and Namibia yielding 303. Show `atlas.null_country`, `atlas.null_directory` and R2 `atlas.matched_on_null`. The join diagnostic was private to tracing. |
| 8. Scope matters | T4-A1 R3/R4, C3 and external check | R3 uses code NA and returns 303 in continent AF. R4 is unfiltered. Keep its arguments visible so it cannot be mistaken for a second country check. Show the country grade. |
| 9. Country repair | T4-B1 load, R1/R2, C2 and external check | Both lookups now give 303, with zero null matches. Verify the two-letter country label in the final report. |
| 10. Resource accounting | T1-A1 and T1-B1 roots and all child chats | Show root duration and per-chat input, output and cache-read usage. Sum each chat once against the exhibit. Show aggregate results separately with the pilot denominator. |

## Capture boundaries

1. Work in an authorized Sentry session. Verify the run, parent and span against the private index. If retention has expired, mark live capture unavailable. Never recreate the interface or present offline replay as a screenshot.
2. Capture only the relevant pane. Hide navigation, address bar, account details, organization and project names, environment, timestamps, machine details, trace, span, conversation, request, response and load identifiers, and unrelated messages. Check visible arguments against the allowlisted exhibit. Keep raw captures local.
3. Preserve original order, units and scope. Label any juxtaposed frames by public run and step. Distinguish annotations from Sentry fields. Show shared provenance only after verifying identifiers privately. Never display a token price estimate.
4. Before any future release, flatten redactions, strip metadata and inspect pixels, OCR text, filenames and links independently. Keep originals, working files, reviewed copies and private trace references outside version control.
