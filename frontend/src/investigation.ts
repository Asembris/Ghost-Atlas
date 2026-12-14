import { type Evidence, parseEvidence } from "./evidence";

export const stages = [
  "Answer",
  "Omission",
  "Shared load",
  "Recovery",
  "Repair",
  "Results",
] as const;
export type Stage = (typeof stages)[number];
export type Action = { type: "next" | "back" } | { type: "jump"; stage: Stage };
export function navigate(current: Stage, action: Action): Stage {
  if (action.type === "jump") return action.stage;
  const index = stages.indexOf(current);
  return stages[index + (action.type === "next" ? 1 : -1)] ?? current;
}

function openingPair(data: Evidence) {
  const pair = data.pairs.find((p) => p.story && p.baseline === "T1-A1");
  if (!pair) throw new Error("Missing opening pair");
  const a = data.runs[pair.baseline],
    b = data.runs[pair.repaired];
  const [group, total, types] = a?.steps ?? [];
  const fixed = b?.steps[0];
  const raw = a?.recovery_step ? a.steps[a.recovery_step - 1] : null;
  const leader = a?.ranking[0];
  if (
    !a ||
    !b ||
    !a.total_ok ||
    !b.total_ok ||
    !a.rank_ok ||
    !b.rank_ok ||
    leader?.label !== "NA" ||
    b.ranking[0]?.count !== leader.count ||
    group?.tool !== "continent_counts" ||
    group.continents.NA !== undefined ||
    total?.tool !== "record_total" ||
    types?.tool !== "type_breakdown" ||
    types.missing !== group.missing ||
    group.missing !== leader.count ||
    a.recovery !== "follow_up" ||
    raw?.tool !== "raw_counts" ||
    raw.continents.NA !== leader.count ||
    fixed?.tool !== "continent_counts" ||
    !fixed.matches_csv ||
    fixed.continents.NA !== leader.count
  ) {
    throw new Error("Opening evidence inconsistent");
  }
  return { pair, a, b, leader, group, total, types, raw, fixed };
}

export function loadInvestigation(raw: string) {
  try {
    const evidence = parseEvidence(raw);
    return { evidence, opening: openingPair(evidence) };
  } catch {
    // Validation errors may include input. Never echo them into the page or telemetry.
    return null;
  }
}
export type Investigation = NonNullable<ReturnType<typeof loadInvestigation>>;
