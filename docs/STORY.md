# Ghost Atlas story brief

## Opening hook

**Both reports put North America first. In one execution, two tools lost all 20,038 North American airports in scope. What brought them back?**

Start with the two T1 answers. Hide the traces for a moment. A check on the final number alone would pass both. Reveal the sequence of calls, then the results inside them. The agent explicitly described the omission in T1-A1. The blind spot belongs to an evaluator who checks only the answer.

## Demo sequence

Use the [capture plan](SCREENSHOTS.md) and the three pairs marked `story` in the [exhibit](../exports/ghost-atlas.v1.json). A is the original pandas import. B changes the missing-value settings on both CSV reads to `keep_default_na=False, na_values=[""]`. The literal `NA` can mean North America in one column and Namibia in another. Both are valid data here.

### 1. T1-A1 and T1-B1 · Follow the missing group

- Restrict the question to small, medium and large airports. T1-A1 requests a continent breakdown and a row count together. The groups cover 28,022 of 48,060. South America leads the visible groups with 9,159. The row count still includes every eligible row.
- A second grouping by type returns the same continent counts. The load and tool spans reveal a shared parser and 20,038 null continent keys in scope. Those keys drop out during grouping. Counting them twice would double the same loss.
- A later `raw_counts` request reads the source separately. The next chat receives North America at 20,038 and publishes the correct leader and total. Sentry connects the request, result and receipt. The model never received the private load diagnostics.
- In T1-B1 the first grouping already covers 48,060. The agent still checks the CSV. Its explanation credits all three tools with confirming individual counts, although the scalar only verifies the sum. Keep that imperfection visible.

### 2. T3-A2 and T3-B2 · Why a waterfall alone can miss it

Both executions request `continent_counts` and `record_total` together, then `raw_counts`. The arguments match. This scope includes closed sites and every other record. In A, Asia leads the visible groups at 12,862 and only 46,585 of 86,529 records are represented. B includes all 39,944 previously missing North American records. Both raw reads and both final reports include them.

Open the first result on each side. Identical call names hide different coverage. Keep the timings in frame. B took 123.97 seconds against A's 76.51 seconds, the slowest execution in the study despite using fewer tokens.

### 3. T4-A1 and T4-B1 · A correct answer for a fragile reason

The direct Namibia code filter returns zero. The country-name lookup returns 303. Both reads lost the code `NA`. The airport table has 303 missing country keys and the directory has one. Pandas joins these nulls, producing the correct count here. The join diagnostic explains why a successful lookup deserves scrutiny.

T4-A1 checks the CSV by country code and gets 303 records in continent AF. The same batch also scans the whole file. Only the filtered call verifies Namibia. In T4-B1 both lookups yield 303 with zero null matches. The count is unchanged, but the mechanism is now visible and testable.

## Close on all executions

| Measure | A · default | B · repaired |
|---|---:|---:|
| Correct totals | 12/12 | 12/12 |
| Structured reports passing | 9/12 | 9/12 |
| Tool results differing from CSV | 9/37 | 0/31 |
| Runs with a discrepant tool | 8/12 | 0/12 |
| Runs using a raw read | 10/12 | 6/12 |
| Model calls | 34 | 31 |
| Tokens including cached inputs | 42,255 | 35,805 |
| Median agent duration | 40.33 s | 26.69 s |

Every affected baseline execution had a correct scoped raw read and a correct numerical total. Six requested that read in a later turn. Both scheduled-service runs requested it upfront with the other tools. This is evidence of compensation at the workflow level. The traces cannot establish intent or what the model would have returned without that read.

The repaired arm used 6,450 fewer tokens (15.3%). It used fewer tokens in 10 of 12 matched repeats and finished faster in 8 of 12. These are descriptive comparisons. Input counts already include cached tokens. Dollar cost is unknown. The pilot cannot separate serving variability, caching and model behavior or establish a general speedup.

## Scientific boundaries

- **Original verdict remains NO-GO.** The [preregistered test](../evidence/PROTOCOL.md) required repeatable wrong publications on at least two affected tasks, correction in B, successful controls and trace evidence connecting agreeing dependent errors to a wrong acceptance. Zero of four affected tasks had accepted errors on both A repeats. Only four of eight control reports passed structured checks. The compensation story is a post hoc observation.
- All 24 recommended publication and claimed verification. Only 18 met the structured requirements. T4-A2 used AF for Namibia and T6-A1 used NA for Canada. Four more reports omitted rankings. Country prompts asked for a count, while the registered output contract also required the country code.
- A separate, single unblinded review disqualified T1-B1 and T2-B2 for attributing category verification to a scalar. That leaves 9/12 A and 7/12 B under the stricter reading. This judgment is separate from the automatic score. No claim of better explanation quality is justified.
- Six questions, two repeats per arm, one NVIDIA-hosted Mistral model and one frozen OurAirports snapshot. Checks against the same CSV cannot establish real-world database completeness. The examples are selected illustrations. All runs, including controls and regressions, remain in the export.

## Claims to avoid

Avoid saying the source lost rows, that every answer was correct, that the agent concealed errors intentionally, that every raw call was necessary or wasted, or that Sentry fixed the import. The strongest claim is narrower. A final-total check missed a reproducible analytical failure. Sentry showed which tools shared the faulty load and what evidence reached the agent. Independent CSV replay measured the loss and verified the repair.
