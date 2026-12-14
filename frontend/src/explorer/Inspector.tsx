import type { CSSProperties } from "react";
import type { Evidence, Run, Step } from "../evidence";
import { n, scopes } from "../format";
import { expected, type Scope, scopeOf } from "../map/geometry";
import { WorldMap } from "../map/WorldMap";

export function Report({ run, task, data }: { run: Run; task: Scope; data: Evidence }) {
  const truth = data.tasks[task];
  return (
    <section className="report">
      <h3>Submitted report</h3>
      <p>
        {run.observed.published ? "Publish recommended" : "No publication recommended"} ·{" "}
        {run.observed.verified ? "Agent claimed verification" : "No verification claim"}
      </p>
      <p>
        Total <strong>{n(run.total)}</strong> · {run.total_ok ? "Correct total" : "Incorrect total"}{" "}
        · {run.structured_complete ? "Structured pass" : "Incomplete report"}
      </p>
      <p>
        Submitted ranking ·{" "}
        {run.ranking.map((r) => `${r.label} ${n(r.count)}`).join(", ") || "Empty ranking"}
      </p>
      <h4>Independent CSV check</h4>
      <p>
        Expected total {n(truth.total)} · Required{" "}
        {task === "T4" || task === "T6" ? "country" : "continent"} codes{" "}
        {Object.entries(truth.required)
          .map(([k, v]) => `${k} ${n(v)}`)
          .join(", ")}
      </p>
      <p>
        {run.accepted_wrong
          ? "Publication recommended despite a substantive error."
          : run.rank_ok
            ? "Required entries and order passed."
            : "Missing ranking entries. An empty ranking fails completion."}
      </p>
    </section>
  );
}

export function Inspector({
  data,
  step,
  load,
  refNumber,
  task,
}: {
  data: Evidence;
  step: Step;
  load: "A" | "B";
  refNumber: number;
  task: Scope;
}) {
  const scope = scopeOf(step);
  const shared = step.source === "shared";
  const grouped = step.continents !== null;
  const country = step.tool === "country_name" || step.tool === "country_code";
  const argLabel = Object.entries(step.args)
    .map(([k, v]) => `${k}=${v}`)
    .join(" · ");
  const totals = step.tool === "record_total" || step.tool === "raw_counts";
  return (
    <section className="inspector">
      <h3>
        R{refNumber} · {step.tool}
      </h3>
      <p className="hint">
        Turn {step.turn} · {argLabel}
      </p>
      {scope !== task && (
        <p className="warning">
          Unfiltered read across the whole file. It cannot confirm the requested country count.
        </p>
      )}
      <div className="layers">
        <div>
          <h4>
            <span aria-hidden="true">1</span> Agent-visible result
          </h4>
          {grouped ? (
            <p>
              {Object.entries(step.continents)
                .map(([k, v]) => `${k} ${n(v)}`)
                .join(" · ")}
            </p>
          ) : null}
          {(!grouped || totals) && (
            <p>
              {totals ? "Total" : "Count"} <strong>{n(step.returned)}</strong>
            </p>
          )}
          {!grouped && <p>Scalar only. No geographic breakdown.</p>}
          {step.tool === "type_breakdown" && (
            <p>Continent subtotals shown. Type details omitted in the public exhibit.</p>
          )}
        </div>
        <div>
          <h4>
            <span aria-hidden="true">2</span> Sentry diagnostics
          </h4>
          <p>
            {shared
              ? `Shared import ${load} · ${load === "A" ? "pandas defaults" : "empty fields only"}`
              : "Independent CSV read · same file"}
          </p>
          <p>
            {n(step.before)} rows before {country ? "lookup" : "counting"} · {n(step.null_keys)}{" "}
            null {country ? "country" : "continent"} keys
          </p>
          {step.join_null_matches !== null && (
            <p>
              {n(step.join_null_matches)} matches on null keys across the entire join, before name
              selection. Directory null keys · {data.loads[load].null_directory}.
            </p>
          )}
        </div>
        <div>
          <h4>
            <span aria-hidden="true">3</span> Independent CSV check
          </h4>
          <span
            className="coverage"
            aria-hidden="true"
            style={{ "--cover": step.returned / step.eligible } as CSSProperties}
          />
          <p>
            {scopes[scope]} · {n(step.returned)} of {n(step.eligible)} covered (
            {((100 * step.returned) / step.eligible).toFixed(1)}%)
          </p>
          <p>
            <strong>{step.matches_csv ? "Matches CSV" : "Differs from CSV"}</strong> ·{" "}
            {n(step.missing)} missing
          </p>
        </div>
      </div>
      <WorldMap
        data={data}
        reference={!grouped}
        scope={scope}
        shown={step.continents ?? expected(data, scope)}
        label={grouped ? `R${refNumber} · Returned groups` : "CSV reference only"}
      />
    </section>
  );
}
