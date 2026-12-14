import { useState } from "react";
import type { Investigation, Stage } from "../investigation";
import { WorldMap } from "./WorldMap";

export function GuideMap({
  data,
  stage,
}: {
  data: Investigation;
  stage: Exclude<Stage, "Results">;
}) {
  const { a, group, types, raw, fixed } = data.opening;
  const choices = {
    answer: {
      name: "Final report",
      counts: Object.fromEntries(a.ranking.map((r) => [r.label, r.count])),
    },
    grouped: { name: "R1 · Continent", counts: group.continents },
    types: { name: "R3 · Type", counts: types.continents },
    csv: { name: "R4 · Raw CSV", counts: raw.continents },
    fixed: { name: "B · Repaired R1", counts: fixed.continents },
    baseline: { name: "A · Default R1", counts: group.continents },
  };
  const [options, initial] = (
    {
      Answer: [["answer", "grouped"], "answer"],
      Omission: [["answer", "grouped"], "grouped"],
      "Shared load": [["grouped", "types"], "types"],
      Recovery: [["grouped", "csv"], "csv"],
      Repair: [["baseline", "fixed"], "fixed"],
    } as const satisfies Record<
      Exclude<Stage, "Results">,
      readonly [readonly (keyof typeof choices)[], keyof typeof choices]
    >
  )[stage];
  const [key, select] = useState<keyof typeof choices>(initial);
  return (
    <section aria-label="Compare geographic coverage" className="atlas">
      <div className="switches" data-count={options.length}>
        {options.map((o) => (
          <button type="button" key={o} aria-pressed={key === o} onClick={() => select(o)}>
            {choices[o].name}
          </button>
        ))}
      </div>
      {stage === "Shared load" && (
        <p className="hint">
          {key === "types"
            ? "R3 added site type to the grouping."
            : "R1 grouped by continent alone."}{" "}
          R1 and R3 share the default import. Both omit the same group.
        </p>
      )}
      <WorldMap
        key={key}
        data={data.evidence}
        scope="T1"
        shown={choices[key].counts}
        label={choices[key].name}
      />
    </section>
  );
}
