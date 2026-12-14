import { expect, it } from "vitest";
import { parseEvidence } from "../src/evidence";
import { choose, lookup, start, turns } from "../src/explorer/state";
import { delta } from "../src/format";

const data = parseEvidence(__PUBLIC_EXHIBIT__);
it("keeps all 24 runs, original ranks, requesting batches and ordinal step numbers", () => {
  const ids = new Set<string>();
  for (const pair of data.pairs) {
    for (const arm of ["baseline", "repaired"] as const) {
      const { id, selected } = lookup(data, start(pair.baseline, 1, arm));
      ids.add(id);
      const groups = turns(selected);
      expect(groups.map(([, calls]) => calls.length)).toEqual(selected.observed.batch_sizes);
      expect(groups.flatMap(([, calls]) => calls.map((c) => c.ref))).toEqual(
        selected.steps.map((_, i) => i + 1),
      );
    }
  }
  expect(ids.size).toBe(24);
  expect(lookup(data, start("T4-A2")).selected.ranking[0]?.label).toBe("AF");
  expect(lookup(data, start("T6-A1", null, "repaired")).selected.ranking).toEqual([]);
});
it("matches by operation and filters, never by ordinal alone", () => {
  const swap = { type: "arm", arm: "repaired" } as const;
  expect(choose(data, start("T1-A1", 4), swap).call).toBe(3);
  expect(choose(data, start("T1-A1", 3), swap).call).toBeNull();
  expect(choose(data, start("T4-A1", 4), swap).call).toBeNull();
  expect(choose(data, start("T3-A2", 1), { type: "pair", id: "T4-A1" }).call).toBeNull();
  expect(choose(data, start("T3-A2", 1), { type: "call", call: 100 }).call).toBe(1);
});
it("shows the slower repaired counterexample and signed changes", () => {
  const { pair } = lookup(data, start("T3-A2"));
  expect(pair.same_calls).toBe(true);
  expect(delta(pair.latency_delta_ms, "seconds")).toBe("+47.45 s");
  expect(delta(pair.token_delta, "tokens")).toBe("−150 tokens");
});
