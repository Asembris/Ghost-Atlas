import type { Evidence, Run, Step } from "../evidence";
import type { Scope } from "../map/geometry";

export type Arm = "baseline" | "repaired";
export type Selection = { pair: string; arm: Arm; call: number | null };
export type Open = (selection: Selection) => void;
export type Choice =
  { type: "pair"; id: string } | { type: "arm"; arm: Arm } | { type: "call"; call: number | null };
export function start(pair: string, call: number | null = 1, arm: Arm = "baseline"): Selection {
  return { pair, call, arm };
}
function run(data: Evidence, key: string): Run {
  const r = data.runs[key];
  if (!r) throw new Error("Unknown execution");
  return r;
}
export function lookup(data: Evidence, state: Selection) {
  const pair = data.pairs.find((p) => p.baseline === state.pair);
  if (!pair) throw new Error("Unknown pair");
  const id = pair[state.arm];
  const task = id.slice(0, 2) as Scope;
  const selected = run(data, id);
  const step = state.call === null ? undefined : selected.steps[state.call - 1];
  return {
    id,
    pair,
    task,
    selected,
    step,
    a: run(data, pair.baseline),
    b: run(data, pair.repaired),
  };
}
function signature(s: Step) {
  return JSON.stringify([s.tool, Object.entries(s.args).sort(([a], [b]) => a.localeCompare(b))]);
}
export function choose(data: Evidence, state: Selection, action: Choice): Selection {
  const { selected, step } = lookup(data, state);
  switch (action.type) {
    case "pair":
      return data.pairs.some((p) => p.baseline === action.id)
        ? start(action.id, null, state.arm)
        : state;
    case "arm": {
      const next = { ...state, arm: action.arm };
      const match = step
        ? lookup(data, next).selected.steps.findIndex(
            (other) => signature(other) === signature(step),
          )
        : -1;
      return { ...next, call: match < 0 ? null : match + 1 };
    }
    case "call":
      return action.call === null || selected.steps[action.call - 1]
        ? { ...state, call: action.call }
        : state;
  }
}
export function turns(r: Run) {
  const calls = r.steps.map((step, index) => ({ step, ref: index + 1 }));
  return r.observed.batch_sizes.map(
    (_, i) => [i + 1, calls.filter((c) => c.step.turn === i + 1)] as const,
  );
}
