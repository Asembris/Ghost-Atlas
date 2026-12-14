import type { CSSProperties } from "react";
import type { Evidence } from "./evidence";
import { type Open, start } from "./explorer/state";
import { delta, n, seconds } from "./format";

export function Stories({ data, open }: { data: Evidence; open: Open }) {
  const { T1, T3, T4 } = data.tasks;
  return (
    <section className="stories" aria-labelledby="stories-heading">
      <div className="section-head">
        <div>
          <p className="label">Case files · three recorded pairs</p>
          <h2 id="stories-heading">Investigate the traces</h2>
        </div>
        <p>
          Each file opens the execution explorer on a matched pair. Default import on one side,
          repaired import on the other.
        </p>
      </div>
      <div className="cards">
        {data.pairs
          .filter((p) => p.story)
          .map((p, i) => {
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
                <span className="case" aria-hidden="true">
                  {["i", "ii", "iii"][i]}
                </span>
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
// Signed paired difference, drawn from the centre. Text carries the exact value.
function Bar({ value, scale }: { value: number; scale: number }) {
  return (
    <span
      className="bar"
      aria-hidden="true"
      data-sign={Math.sign(value)}
      style={{ "--v": Math.abs(value) / scale } as CSSProperties}
    >
      <i />
    </span>
  );
}

export function Results({ data, open }: { data: Evidence; open: Open }) {
  const { A, B, all } = data.summary;
  const c = data.comparison;
  const tokenScale = Math.max(...data.pairs.map((p) => Math.abs(p.token_delta)));
  const timeScale = Math.max(...data.pairs.map((p) => Math.abs(p.latency_delta_ms)));
  return (
    <section className="results" aria-labelledby="pairs-heading">
      <div className="scoreboard">
        <div>
          <b>
            {all.total_ok}
            <small>/{all.n}</small>
          </b>
          <span>Final totals correct. A check on the number alone passes every run.</span>
        </div>
        <div>
          <b>
            {A.mismatch_runs}
            <small>/{A.n}</small>
          </b>
          <span>
            Default runs with a tool that disagreed with the CSV. Repaired · {B.mismatch_runs}/{B.n}
            .
          </span>
        </div>
        <div>
          <b>
            {all.complete}
            <small>/{all.n}</small>
          </b>
          <span>Reports meeting every structured check.</span>
        </div>
      </div>
      <div className="section-head">
        <div>
          <p className="label">Twelve matched pairs · B minus A</p>
          <h2 id="pairs-heading">All matched pairs</h2>
        </div>
        <p>
          B minus A · {delta(c.token_delta, "tokens")}. B used fewer tokens in {c.fewer_tokens} of{" "}
          {data.pairs.length} pairs. Cached tokens are included in input.
        </p>
      </div>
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
                <span className="delta">
                  <Bar value={p.token_delta} scale={tokenScale} />
                  <span>
                    {p.token_delta > 0 ? "+" : ""}
                    {n(p.token_delta)}
                  </span>
                </span>
              </td>
              <td>
                <span className="delta">
                  <Bar value={p.latency_delta_ms} scale={timeScale} />
                  <span>{delta(p.latency_delta_ms, "seconds")}</span>
                </span>
              </td>
              <td>
                {data.runs[p.baseline]?.structured_complete ? "Yes" : "No"} /{" "}
                {data.runs[p.repaired]?.structured_complete ? "Yes" : "No"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="prose">
        <h2>What the numbers leave out</h2>
        <p>
          All {all.verification_claims} reports claimed verification. {A.mismatch_runs} baseline
          runs had discrepant tools. {A.recoveries.follow_up} requested the raw check later and{" "}
          {A.recoveries.same_turn} requested it up front. This sequence cannot establish intent or
          what the agent would have done without the check.
        </p>
        <p>
          A structured pass requires the right ranking, total, publication decision, explanation,
          verification field and valid citations. Country questions also require both lookup routes.
          T4-A2 and T6-A1 reported the wrong country labels. {all.empty_rankings} more omitted
          rankings. A separate unblinded reviewer excluded T1-B1 and T2-B2 for crediting a scalar
          with verifying categories. The stricter score was 9/12 A and 7/12 B.
        </p>
        <p className="verdict">
          <strong>Original verdict · NO-GO.</strong> {c.repeated_baseline_errors} of four affected
          tasks had wrong accepted reports in both baseline repeats. The gate required at least two,
          corrected repeats, successful controls and traced agreement behind a wrong answer. Only{" "}
          {c.controls_complete} of eight control reports passed the structured checks.
        </p>
        <p>
          One Mistral model, one frozen CSV, two repeats per setting. {B.mismatch_runs} repaired
          runs had discrepancies against that file. Agreement with it cannot establish real-world
          completeness. The performance differences are descriptive. Serving variability and caching
          may affect comparisons.
        </p>
      </div>
    </section>
  );
}
