import type { ReactNode } from "react";
import type { Run } from "./evidence";
import type { Investigation, Stage } from "./investigation";

const format = new Intl.NumberFormat("en-US");
const n = format.format;
const names = {
  AF: "Africa",
  AN: "Antarctica",
  AS: "Asia",
  EU: "Europe",
  NA: "North America",
  OC: "Oceania",
  SA: "South America",
  CA: "Canada",
};

function Ranking({ ranking }: { ranking: Run["ranking"] }) {
  const max = Math.max(...ranking.map((r) => r.count));
  return (
    <ol className="ranking">
      {ranking.map(({ label, count }) => (
        <li key={label}>
          <span>{names[label]}</span>
          <span className="track" aria-hidden="true">
            <span style={{ width: `${(100 * count) / max}%` }} />
          </span>
          <strong>{n(count)}</strong>
        </li>
      ))}
    </ol>
  );
}

type Row = [string, number | string, number | string];
function Comparison({ headings, rows }: { headings: [string, string, string]; rows: Row[] }) {
  return (
    <table>
      <thead>
        <tr>
          {headings.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([key, a, b]) => (
          <tr key={key}>
            <th scope="row">{key}</th>
            <td>{a}</td>
            <td>{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Scene = {
  heading: string;
  description: ReactNode;
  source: string;
  caption: string;
  content: ReactNode;
  note: string;
};
export function scene(stage: Stage, { opening, evidence }: Investigation): Scene {
  const { pair, a, leader, group, total, types, raw, fixed } = opening;
  const { A, B, all } = evidence.summary;
  const { token_change_pct, faster } = evidence.comparison;
  const scope = `${n(a.total)} small, medium and large airports`;
  const coverage = (value: number) => `${n(value)} of ${n(group.eligible)}`;
  switch (stage) {
    case "Answer":
      return {
        heading: `How did ${n(leader.count)} airports disappear?`,
        description: (
          <>
            The AI agent correctly ranked North America first. Two of its tools missed every airport
            there.
          </>
        ),
        source: `${pair.baseline} · Final report`,
        caption: "Airports by continent",
        content: <Ranking ranking={a.ranking} />,
        note: `${scope}. Both runs reported the same leader and total.`,
      };
    case "Omission":
      return {
        heading: "A continent was missing.",
        description: (
          <>
            The agent asked for a breakdown and a total in the same turn. The total was right. North
            America was absent from the groups.
          </>
        ),
        source: `${pair.baseline} · Turn ${group.turn} · R1 + R2`,
        caption: "One turn, two counts",
        content: (
          <Comparison
            headings={["Check", "Counted", "Missing"]}
            rows={[
              ["By continent", n(group.returned), n(group.missing)],
              ["All rows", n(total.returned), n(total.missing)],
            ]}
          />
        ),
        note: `The groups covered ${coverage(group.returned)} airports. The total alone could not verify the ranking.`,
      };
    case "Shared load":
      return {
        heading: "Two tools, one blind spot.",
        description: (
          <>
            The agent tried a second breakdown. Both tools used the same import. The parser read the
            continent code <code>NA</code> as a missing value.
          </>
        ),
        source: `${pair.baseline} · R1 + R3 · Sentry diagnostics`,
        caption: "Shared import",
        content: (
          <Comparison
            headings={["Grouping", "Turn", "Null keys"]}
            rows={[
              ["Continent", group.turn, n(group.null_keys)],
              ["Continent and type", types.turn, n(types.null_keys)],
            ]}
          />
        ),
        note: "Both omitted the same records. The trace exposed the shared load. The agent saw only the tool results.",
      };
    case "Recovery":
      return {
        heading: "A fresh read brought them back.",
        description: (
          <>
            On turn {raw.turn}, the agent requested a separate CSV count. It found all{" "}
            {n(leader.count)} North American airports and reconciled the total.
          </>
        ),
        source: `${pair.baseline} · R1 + R${a.recovery_step}`,
        caption: "Records represented",
        content: (
          <Comparison
            headings={["Read", "Counted", "Missing"]}
            rows={[
              ["Shared import", n(group.returned), n(group.missing)],
              ["Direct CSV", n(raw.returned), n(raw.missing)],
            ]}
          />
        ),
        note: "The agent reported the discrepancy. An evaluation based only on the final total would have missed it.",
      };
    case "Repair":
      return {
        heading: "Keep the code intact.",
        description: (
          <>
            The repaired parser treats only empty fields as missing. With <code>NA</code> preserved,
            the first grouping already includes North America.
          </>
        ),
        source: `${pair.baseline} / ${pair.repaired} · R1`,
        caption: "First grouping",
        content: (
          <Comparison
            headings={["Import", "Counted", "Missing"]}
            rows={[
              ["Default", n(group.returned), n(group.missing)],
              ["Repaired", n(fixed.returned), n(fixed.missing)],
            ]}
          />
        ),
        note: "The repaired run still checked the CSV. Its explanation overstated what the scalar total could verify.",
      };
    case "Results":
      return {
        heading: `${all.total_ok} correct totals. ${all.complete} complete reports.`,
        description: (
          <>
            The repair eliminated the observed tool discrepancies. Structured completion stayed
            flat. The repaired runs used {Math.abs(token_change_pct)}% fewer tokens and finished
            faster in {faster} of {evidence.pairs.length} pairs.
          </>
        ),
        source: `${all.n} runs · ${Object.keys(evidence.tasks).length} questions`,
        caption: "Pilot results",
        content: (
          <Comparison
            headings={["Measure", "Default", "Repaired"]}
            rows={[
              ["Tool mismatches", `${A.mismatches}/${A.tools}`, `${B.mismatches}/${B.tools}`],
              ["Structured passes", `${A.complete}/${A.n}`, `${B.complete}/${B.n}`],
              ["Tokens", n(A.tokens), n(B.tokens)],
              [
                "Median time",
                `${A.latency_median_s.toFixed(2)} s`,
                `${B.latency_median_s.toFixed(2)} s`,
              ],
            ]}
          />
        ),
        note: "The original hypothesis failed. Recovery was a later observation. This small pilot cannot establish a general speedup. Dollar cost is unknown.",
      };
  }
}
