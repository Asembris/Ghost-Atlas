import { describe, expect, it } from "vitest";
import { parseEvidence } from "../src/evidence";

describe("the frozen v1 exhibit", () => {
  it("keeps both incomplete reports and discrepancies in the source data", () => {
    const data = parseEvidence(__PUBLIC_EXHIBIT__);
    expect(data.pairs.filter((p) => p.story).map((p) => p.baseline)).toEqual([
      "T1-A1",
      "T3-A2",
      "T4-A1",
    ]);
    expect(data.runs["T2-A1"]?.recovery).toBe("same_turn");
    expect(data.runs["T4-A1"]?.recovery_step).toBe(3);
    expect(data.runs["T4-B2"]?.ranking).toEqual([]);
    expect(data.runs["T6-A1"]?.steps[1]?.join_null_matches).toBe(303);
  });
  it.each([
    ["malformed", "{"],
    ["empty", "{}"],
    ["unsupported version", '{"version":2}'],
  ])("rejects %s input", (_, input) => {
    expect(() => parseEvidence(input)).toThrow();
  });
  it("rejects unrecognized fields, mismatched pairs, wrong counters and false recoveries", () => {
    const original = JSON.parse(__PUBLIC_EXHIBIT__);
    const a = original.runs["T1-A1"];
    const first = a.steps[0];
    for (const patch of [
      { version: 2 },
      { message: "unexpected" },
      { pairs: original.pairs.slice(1) },
      {
        pairs: original.pairs.map((p: object, i: number) => (i ? p : { ...p, repaired: "T1-B2" })),
      },
      { summary: { ...original.summary, all: { ...original.summary.all, n: 25 } } },
    ])
      expect(() => parseEvidence(JSON.stringify({ ...original, ...patch }))).toThrow();
    for (const patch of [
      { recovery_step: 2 },
      { recovery: "same_turn" },
      { tokens: a.tokens + 1 },
      { observed: { ...a.observed, cached: -1 } },
      { observed: { ...a.observed, batch_sizes: [1, 1, 2] } },
      ...[
        { turn: 2 },
        { missing: 0 },
        { source: "csv" },
        { args: { scope: "anything" } },
        { continents: { NA: 1 } },
        { extra: true },
      ].map((change) => ({ steps: [{ ...first, ...change }, ...a.steps.slice(1)] })),
    ]) {
      const runs = { ...original.runs, "T1-A1": { ...a, ...patch } };
      expect(() => parseEvidence(JSON.stringify({ ...original, runs }))).toThrow();
    }
  });
});
