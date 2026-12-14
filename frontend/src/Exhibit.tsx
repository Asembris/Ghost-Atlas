import type { ReactNode } from "react";
import { n } from "./format";
import type { Investigation, Stage } from "./investigation";

type Row = [string, number | string, number | string];
export function Comparison({
  headings,
  rows,
}: {
  headings: [string, string, string];
  rows: Row[];
}) {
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

type Branch = { ref: string; tool: string; note: string; state: "lost" | "kept" | "quiet" };
// Data lineage: which reads share one parsed table, and which reads the file again.
export function Lineage({
  load,
  branches,
  label,
}: {
  load: { name: string; rule: string; state: "lost" | "kept" };
  branches: Branch[];
  label: string;
}) {
  return (
    <div className="lineage">
      <p className="sr">{label}</p>
      <p className="node file">
        <b>airports.csv</b>
        <span>unchanged source</span>
      </p>
      <div className="flows">
        <div className="via" data-state={load.state}>
          <p className="node import">
            <b>{load.name}</b>
            <span>{load.rule}</span>
          </p>
          <ul>
            {branches
              .filter((b) => b.ref !== "R4")
              .map((b) => (
                <li key={b.ref} data-state={b.state}>
                  <b>{b.ref}</b> <code>{b.tool}</code> <span>{b.note}</span>
                </li>
              ))}
          </ul>
        </div>
        {branches
          .filter((b) => b.ref === "R4")
          .map((b) => (
            <ul key={b.ref} className="direct">
              <li data-state={b.state}>
                <b>{b.ref}</b> <code>{b.tool}</code> <span>{b.note}</span>
              </li>
            </ul>
          ))}
      </div>
    </div>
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
            The agent correctly ranked North America first among {n(a.total)} airports. Two of its
            tools missed every airport there.
          </>
        ),
        source: `${pair.baseline} / ${pair.repaired} · Final reports`,
        caption: "Reported leader",
        content: (
          <Comparison
            headings={["Continent", "Default", "Repaired"]}
            rows={[
              ["North America", n(leader.count), n(leader.count)],
              ["All airports", n(a.total), n(opening.b.total)],
            ]}
          />
        ),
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
          <>
            <Lineage
              label="R1 and R3 both read the default import, which turned the code NA into null"
              load={{ name: "Import A", rule: "pandas defaults · NA → null", state: "lost" }}
              branches={[
                { ref: "R1", tool: group.tool, note: `−${n(group.missing)}`, state: "lost" },
                { ref: "R3", tool: types.tool, note: `−${n(types.missing)}`, state: "lost" },
              ]}
            />
            <Comparison
              headings={["Grouping", "Turn", "Null keys"]}
              rows={[
                ["Continent", group.turn, n(group.null_keys)],
                ["Continent and type", types.turn, n(types.null_keys)],
              ]}
            />
          </>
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
          <>
            <Lineage
              label="R4 read the CSV file directly and recovered North America"
              load={{ name: "Import A", rule: "pandas defaults · NA → null", state: "lost" }}
              branches={[
                { ref: "R1", tool: group.tool, note: `−${n(group.missing)}`, state: "quiet" },
                { ref: "R3", tool: types.tool, note: `−${n(types.missing)}`, state: "quiet" },
                {
                  ref: "R4",
                  tool: raw.tool,
                  note: `turn ${raw.turn} · ${n(raw.returned)}`,
                  state: "kept",
                },
              ]}
            />
            <Comparison
              headings={["Read", "Counted", "Missing"]}
              rows={[
                ["Shared import", n(group.returned), n(group.missing)],
                ["Direct CSV", n(raw.returned), n(raw.missing)],
              ]}
            />
          </>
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
          <>
            <Lineage
              label="The repaired import keeps the code NA, so the first grouping is complete"
              load={{ name: "Import B", rule: "empty fields only · NA kept", state: "kept" }}
              branches={[
                {
                  ref: "R1",
                  tool: fixed.tool,
                  note: `${n(fixed.returned)} of ${n(fixed.eligible)}`,
                  state: "kept",
                },
              ]}
            />
            <Comparison
              headings={["Import", "Counted", "Missing"]}
              rows={[
                ["Default", n(group.returned), n(group.missing)],
                ["Repaired", n(fixed.returned), n(fixed.missing)],
              ]}
            />
          </>
        ),
        note: "The repaired run still checked the CSV. Its explanation overstated what the scalar total could verify.",
      };
    case "Results":
      return {
        heading: `${all.total_ok} correct totals. ${all.complete} structured passes.`,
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
