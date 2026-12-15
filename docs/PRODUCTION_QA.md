# Production QA and submission audit

December 14, 2026 · [Ghost Atlas](https://ghost-atlas-liart.vercel.app/) · main at `dfbdbcd`

**Production passed the tested paths.** No user-facing defect required a runtime change. The working site is a replay of archived agent executions. The challenge entry still needs a submission post and a demo that clearly demonstrates an actual execution.

**December 15 update.** The [YouTube demo](https://youtu.be/WnCmiDxN6js) is now linked from the README. The recorded replay and Sentry captures remain archival material. The results and readiness notes below describe the December 14 audit.

## Production verification

From `frontend` with the locked dependencies and supported browser installed, run `npm run build` and `npm run browser` for the local build. Run `npm run browser -- --production` for a separate read-only audit of the fixed public origin. Use the matching release checkout because browser assertions compare the site to the local evidence export. CI keeps using the local build. See [deployment checks](DEPLOYMENT.md) for the package and smoke tests.

| Check | Observed result |
|---|---|
| Release integrity | Public HTML and all eight assets matched the rebuilt files. MIME, cache, security policies and the missing-route response passed. |
| Guide and map | Passed all six steps at 320, 390, 768, 900 and 1440 CSS pixels wide. Selection, layer changes, disappearance, recovery, repair, reversal and resizing worked. |
| Opening | Captions, automatic handoff, tap and keyboard exits, focus, reduced motion, offscreen pause and graphics fallback passed. |
| Explorer | At **each** of 375 and 1280 pixels, exercised 12 pairs, 24 reports and 68 tool inspections against the exhibit. No page errors or outside requests observed. |
| Accessibility | Keyboard traversal, heading focus, dialog return, reflow and zoom checks passed. axe reported zero violations under the configured WCAG tags at 390 and 1440 across the six stages and open explorer. |
| Recovery | Exercised delayed and damaged map data, retry, scene interruption, missing WebGL and context loss. Faults were simulated inside the browser. Production files remained unchanged. |
| Touch | A separate 390 × 844 touch session at device scale 2 completed the opening and guide and reached the Namibia null-match detail. |

### Size and timing

Build checks measured 99,945 bytes gzip for the core against a 150 KiB limit and 133,780 bytes gzip for the lazy opening against 160 KiB. Fonts totaled 128,436 bytes against 140 KiB. The map occupied 605,703 raw bytes. Vite warns about the opening chunk exceeding 500 kB minified. It loads separately and passed the compressed budget.

One fresh Edge context per viewport, normal motion, no deliberate throttling. Times in milliseconds from navigation start, except the final column measured by the harness from just before navigation until the opening detached and the map was ready.

| Viewport | Response start | First contentful paint | Load event end | Through opening |
|---|---:|---:|---:|---:|
| Desktop 1440 × 900 | 143 | 1,204 | 576 | 10,124 |
| Emulated mobile 390 × 844 | 405 | 696 | 561 | 9,433 |

Each session reported 951,258 encoded body bytes across the document and eight resources, with no horizontal overflow. The last column includes the cinematic and screenshot overhead. The opening takes most of the first ten seconds, so a short demo should get to the first discrepancy early. These are spot observations. There is no field performance distribution, physical handset, Safari, Firefox or manual screen-reader assessment here.

### Evidence fidelity

Offline replay, private reconciliation, canonical export and geography checks covered all 24 runs and 86,529 positions. The [capture inventory](CAPTURES.md) covers three selected pairs. A correct total in **24/24** coexists with **18/24** structured passes and **16/24** under a separate unblinded review. Tool differences against the same CSV fell from 9/37 to 0/31. The original registered hypothesis failed. The recovery finding is post hoc. The traces establish which results reached the model and when. They cannot establish intent or the answer without the raw read.

## Challenge readiness

Reviewed the [DEV challenge and linked template](https://dev.to/challenges/sentry-2026-12-02), [specific contest rules](https://dev.to/page/sentry-2026-12-02-contest-rules) and [general rules](https://dev.to/page/official-hackathon-rules).

| Requirement | Status and remaining work |
|---|---|
| Sentry Agent Tracing | Verified agent, chat and tool spans with usage and duration. In the post explain the Python SDK instrumentation, NVIDIA-hosted Mistral agent, tool loop and separate evaluator. Include an actual trace sequence and legible Sentry screenshots inline. Keep private links and identifiers local. |
| Performance, failure and repair | Use the [full pilot comparisons](STORY.md). Input plus output fell from 42,255 to 35,805 tokens, with cached inputs counted once. Median durations were 40.33 and 26.69 seconds. Include the slower repaired T3 example. Dollar cost was unavailable. Treat these differences as descriptive. The broken-tool bonus is supported. Avoid claims of proven waste. |
| Demo | The public link works without credentials. The rules ask for a video or working link showing the agent running. Replay alone may leave that unclear. Show the real recorded model request, tool outputs, follow-up and final response with their Sentry timeline. Label the replay explicitly and resolve any doubt with the organizer before relying on it alone. No public code repository is required. |
| Entry | Pending. Use the official template, include `#sentrychallenge` and write in English for prize consideration. One entry per participant. For a team of up to four, publish one post listing all DEV handles. Deadline **December 27, 2026 at 11:59 pm PST** (December 28 at 08:59 in Paris). |
| Eligibility and credit | Confirm age 18+, general eligibility, rights, originality and that development began in the entry period starting December 9 at 9 am PST. The [protocol](../evidence/PROTOCOL.md) and first repository commit are dated December 14. They cannot establish all prior work. Credit OurAirports and substantive reused work, check licenses and include any required attribution. AI assistance is allowed. |

**Competitive assessment.** Meaningful Sentry use is the strongest criterion. A successful tool span can still omit a continent, and the Namibia name lookup can return the same number through a faulty join. For clarity, show the first discrepancy and independent recovery before expanding to all runs. For originality, the paired parser change and the unchanged report score are stronger than the map alone. A top-three case is plausible if the post lets a judge verify the mechanism quickly. The small pilot, failed initial prediction and demo ambiguity limit confidence. Positive reactions break judging ties.
