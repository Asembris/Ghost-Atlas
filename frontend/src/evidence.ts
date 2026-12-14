import * as v from "valibot";

const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const positive = v.pipe(count, v.minValue(1));
const finite = v.pipe(v.number(), v.finite());
const integer = v.pipe(v.number(), v.safeInteger());
const flag = v.boolean();
const code = v.picklist(["NA", "SA", "EU", "AS", "OC", "AF", "AN", "CA"]);
const counts = v.record(code, count);
const task = v.strictObject({ counts, required: counts, total: positive });
const load = v.strictObject({
  rows: positive,
  null_continent: count,
  null_country: count,
  null_directory: count,
});
const country = v.picklist(["CA", "NA"]);
const scope = {
  scope: v.picklist(["airports", "scheduled", "all"]),
  continents: v.optional(v.array(v.picklist(["EU", "AS"]))),
};
const common = {
  before: count,
  eligible: positive,
  returned: count,
  missing: count,
  null_keys: count,
  turn: positive,
  matches_csv: flag,
};
const shared = { ...common, source: v.literal("shared"), join_null_matches: v.null() };
const step = v.variant("tool", [
  v.strictObject({
    ...shared,
    tool: v.picklist(["continent_counts", "type_breakdown"]),
    args: v.strictObject(scope),
    continents: counts,
  }),
  v.strictObject({
    ...shared,
    tool: v.literal("record_total"),
    args: v.strictObject(scope),
    continents: v.null(),
  }),
  v.strictObject({
    ...shared,
    tool: v.literal("country_code"),
    args: v.strictObject({ code: country }),
    continents: v.null(),
  }),
  v.strictObject({
    ...shared,
    tool: v.literal("country_name"),
    args: v.strictObject({ name: v.picklist(["Canada", "Namibia"]) }),
    continents: v.null(),
    join_null_matches: count,
  }),
  v.strictObject({
    ...common,
    tool: v.literal("raw_counts"),
    source: v.literal("csv"),
    args: v.strictObject({ ...scope, code: v.optional(country) }),
    continents: counts,
    join_null_matches: v.null(),
  }),
]);
const observed = v.strictObject({
  batch_sizes: v.array(positive),
  inputs: count,
  outputs: count,
  cached: count,
  latency_ms: v.pipe(finite, v.gtValue(0)),
  published: flag,
  verified: flag,
  citations_valid: flag,
  has_explanation: flag,
});
const run = v.strictObject({
  observed,
  steps: v.pipe(v.array(step), v.minLength(1), v.maxLength(6)),
  total: count,
  ranking: v.array(v.strictObject({ label: code, count })),
  rank_ok: flag,
  total_ok: flag,
  structured_complete: flag,
  accepted_wrong: flag,
  recovery: v.nullable(v.picklist(["follow_up", "same_turn"])),
  recovery_step: v.nullable(positive),
  tokens: count,
  raw_calls: count,
  mismatches: count,
});
const summary = v.strictObject({
  n: positive,
  attempts: count,
  spans: count,
  tools: count,
  tokens: count,
  inputs: count,
  outputs: count,
  cached: count,
  rank_ok: count,
  total_ok: count,
  complete: count,
  accepted_wrong: count,
  empty_rankings: count,
  mismatches: count,
  mismatch_runs: count,
  raw_calls: count,
  raw_runs: count,
  verification_claims: count,
  decisions: v.strictObject({ publish: count }),
  recoveries: v.strictObject({ follow_up: v.optional(count), same_turn: v.optional(count) }),
  latency_median_s: v.pipe(finite, v.gtValue(0)),
});
const pair = v.strictObject({
  baseline: v.pipe(v.string(), v.regex(/^T[1-6]-A[12]$/)),
  repaired: v.pipe(v.string(), v.regex(/^T[1-6]-B[12]$/)),
  same_calls: flag,
  story: flag,
  token_delta: integer,
  latency_delta_ms: finite,
});
const schema = v.strictObject({
  version: v.literal(1),
  loads: v.strictObject({ A: load, B: load }),
  tasks: v.strictObject({ T1: task, T2: task, T3: task, T4: task, T5: task, T6: task }),
  runs: v.record(v.pipe(v.string(), v.regex(/^T[1-6]-[AB][12]$/)), run),
  summary: v.strictObject({ A: summary, B: summary, all: summary }),
  pairs: v.pipe(v.array(pair), v.length(12)),
  comparison: v.strictObject({
    controls_complete: count,
    faster: count,
    fewer_tokens: count,
    repeated_baseline_errors: count,
    token_change_pct: finite,
    token_delta: integer,
  }),
});

export type Evidence = v.InferOutput<typeof schema>;
export type Run = v.InferOutput<typeof run>;
export type Step = v.InferOutput<typeof step>;

function requireFact(ok: unknown): asserts ok {
  if (!ok) throw new Error("Inconsistent pilot evidence");
}

function validateRun(r: Run) {
  const { inputs, outputs, cached, batch_sizes } = r.observed;
  requireFact(inputs + outputs === r.tokens && cached <= inputs);
  requireFact(batch_sizes.reduce((a, b) => a + b, 0) === r.steps.length);
  const turns = batch_sizes.flatMap((size, i) => Array(size).fill(i + 1));
  for (const [index, s] of r.steps.entries()) {
    requireFact(s.turn === turns[index] && s.returned + s.missing === s.eligible);
    if (s.continents)
      requireFact(Object.values(s.continents).reduce((a, b) => a + b, 0) === s.returned);
  }
  const failed = r.steps.filter((s) => !s.matches_csv);
  requireFact(
    failed.length === r.mismatches &&
      r.raw_calls === r.steps.filter((s) => s.source === "csv").length,
  );
  if (r.recovery_step === null) return requireFact(r.recovery === null);
  const raw = r.steps[r.recovery_step - 1];
  const first = failed[0];
  requireFact(
    first &&
      raw?.tool === "raw_counts" &&
      raw.matches_csv &&
      r.total_ok &&
      raw.returned === r.total,
  );
  requireFact(
    raw.turn === first.turn
      ? r.recovery === "same_turn"
      : raw.turn > first.turn && r.recovery === "follow_up",
  );
}

export function parseEvidence(raw: string): Evidence {
  const data = v.parse(schema, JSON.parse(raw));
  const seen = new Set<string>();
  for (const p of data.pairs) {
    const a = data.runs[p.baseline],
      b = data.runs[p.repaired];
    requireFact(a && b && p.baseline.replace("-A", "-B") === p.repaired);
    requireFact(b.tokens - a.tokens === p.token_delta);
    requireFact(
      Math.abs(b.observed.latency_ms - a.observed.latency_ms - p.latency_delta_ms) < 0.000001,
    );
    seen.add(p.baseline).add(p.repaired);
  }
  requireFact(seen.size === 24 && Object.keys(data.runs).length === seen.size);
  for (const r of Object.values(data.runs)) validateRun(r);
  const { A, B, all } = data.summary;
  requireFact(
    A.n === 12 && B.n === 12 && all.n === seen.size && A.tokens + B.tokens === all.tokens,
  );
  requireFact(B.tokens - A.tokens === data.comparison.token_delta);
  return data;
}
