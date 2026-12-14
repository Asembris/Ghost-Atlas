import type { Evidence } from "./evidence";
import { type Open, start } from "./explorer/state";
import { delta, n, seconds } from "./format";

export function Stories({ data, open }: { data: Evidence; open: Open }) {
  const { T1, T3, T4 } = data.tasks;
  return (
    <section className="stories">
      <h2>Investigate the traces</h2>
      <div className="cards">
        {data.pairs
          .filter((p) => p.story)
          .map((p) => {
            const a = data.runs[p.baseline],
              b = data.runs[p.repaired];
            if (!a || !b) return null;
            const count = p.baseline.startsWith("T1")
              ? T1.required.NA
              : p.baseline.startsWith("T3")
                ? T3.required.NA
                : T4.total;
            if (!count) throw new Error("Missing story scope");
            return (
              <button key={p.baseline} type="button" onClick={() => open(start(p.baseline))}>
                <span className="label">
                  {p.baseline} / {p.repaired}
                </span>
                {p.baseline.startsWith("T1") ? (
                  <>
                    <strong>{n(count)} airports recovered</strong>Two groupings share one faulty
                    import. Follow the later CSV read.
                  </>
                ) : p.baseline.startsWith("T3") ? (
                  <>
                    <strong>{n(count)} missing records</strong>Identical calls. The repair took{" "}
                    {seconds(b.observed.latency_ms)} versus {seconds(a.observed.latency_ms)}.
                  </>
                ) : (
                  <>
                    <strong>
                      Namibia · {a.steps[0]?.returned} versus {n(count)}
                    </strong>
                    The name lookup worked through null matches. The extra unfiltered read cannot
                    confirm Namibia.
                  </>
                )}
                <span>Explore pair →</span>
              </button>
            );
          })}
      </div>
    </section>
  );
}
export function Results({ data, open }: { data: Evidence; open: Open }) {
  const { A, B, all } = data.summary;
  const c = data.comparison;
  return (
    <section className="results">
      <h2>All matched pairs</h2>
      <p>
        B minus A · {delta(c.token_delta, "tokens")}. B used fewer tokens in {c.fewer_tokens} of{" "}
        {data.pairs.length} pairs. Cached tokens are included in input.
      </p>
      <table>
        <caption>
          Choose a pair for individual measurements. Time is the agent root duration.
        </caption>
        <thead>
          <tr>
            <th scope="col">Pair</th>
            <th scope="col">Tokens Δ</th>
            <th scope="col">Time Δ</th>
            <th scope="col">Pass A / B</th>
          </tr>
        </thead>
        <tbody>
          {data.pairs.map((p) => (
            <tr key={p.baseline}>
              <th scope="row">
                <button type="button" onClick={() => open(start(p.baseline, null))}>
                  {p.baseline} / {p.repaired}
                </button>
              </th>
              <td>
                {p.token_delta > 0 ? "+" : ""}
                {n(p.token_delta)}
              </td>
              <td>{delta(p.latency_delta_ms, "seconds")}</td>
              <td>
                {data.runs[p.baseline]?.structured_complete ? "Yes" : "No"} /{" "}
                {data.runs[p.repaired]?.structured_complete ? "Yes" : "No"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>What the numbers leave out</h2>
      <p>
        All {all.verification_claims} reports claimed verification. {A.mismatch_runs} baseline runs
        had discrepant tools. {A.recoveries.follow_up} requested the raw check later and{" "}
        {A.recoveries.same_turn} requested it up front. This sequence cannot establish intent or
        what the agent would have done without the check.
      </p>
      <p>
        A structured pass requires the right ranking, total, publication decision, explanation,
        verification field and valid citations. Country questions also require both lookup routes.
        T4-A2 and T6-A1 reported the wrong country labels. {all.empty_rankings} more omitted
        rankings. A separate unblinded reviewer excluded T1-B1 and T2-B2 for crediting a scalar with
        verifying categories. The stricter score was 9/12 A and 7/12 B.
      </p>
      <p>
        <strong>Original verdict · NO-GO.</strong> {c.repeated_baseline_errors} of four affected
        tasks had wrong accepted reports in both baseline repeats. The gate required at least two,
        corrected repeats, successful controls and traced agreement behind a wrong answer. Only{" "}
        {c.controls_complete} of eight control reports passed the structured checks.
      </p>
      <p>
        One Mistral model, one frozen CSV, two repeats per setting. {B.mismatch_runs} repaired runs
        had discrepancies against that file. Agreement with it cannot establish real-world
        completeness. The performance differences are descriptive. Serving variability and caching
        may affect comparisons.
      </p>
    </section>
  );
}
